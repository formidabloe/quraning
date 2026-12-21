// Quraning – Server
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const { db, tx } = require('./lib/db');
const auth = require('./lib/auth');
const quran = require('./lib/quran');
const anw = require('./lib/anwesenheit');
const raum = require('./lib/raum');
const erinnerung = require('./lib/erinnerung');
const inhalte = require('./lib/inhalte');
const sicherheit = require('./lib/sicherheit');
const zeit = require('./lib/zeit');
const wiederholung = require('./lib/wiederholung');

const app = express();
app.disable('x-powered-by');
// Hinter einem Reverse-Proxy (Caddy, nginx): TRUST_PROXY=1, damit die echte Client-IP für die Ratenbegrenzung zählt
if (process.env.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY);
app.use(sicherheit.header);
app.use('/api', sicherheit.herkunftPruefen);
app.use(express.json({ limit: '1mb' }));
app.use(auth.anmeldung);

const PRODUKTION = process.env.NODE_ENV === 'production';
// Lehrerkonten: mit LEHRER_CODE sofort freigeschaltet. Ohne Code wartet ein neues Lehrerkonto in der Produktion
// auf die Freischaltung durch einen Administrator (ADMIN_EMAILS). Nur in der Entwicklung ist die Lehrer-Registrierung offen.
const LEHRER_OFFEN = !PRODUKTION && !process.env.LEHRER_CODE && process.env.LEHRER_REGISTRIERUNG !== 'freischaltung';

const anmeldeBremse = sicherheit.begrenzer({ fenster_ms: 15 * 60000, max: 10, schluessel: (req) => `${sicherheit.ip(req)}|${String(req.body?.email || '').toLowerCase()}` });
const anmeldeBremseIp = sicherheit.begrenzer({ fenster_ms: 15 * 60000, max: 40, schluessel: sicherheit.ip });
const registrierBremse = sicherheit.begrenzer({ fenster_ms: 60 * 60000, max: 10, schluessel: sicherheit.ip });
const codeBremse = sicherheit.begrenzer({ fenster_ms: 15 * 60000, max: 20, schluessel: (req) => `${sicherheit.ip(req)}|${req.user?.id || ''}` });
const BREMSEN = [anmeldeBremse, anmeldeBremseIp, registrierBremse, codeBremse];

const fehler = (res, code, text) => res.status(code).json({ fehler: text });
const istEmail = (e) => typeof e === 'string' && e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
const geraet = (req) => String(req.headers['user-agent'] || '').slice(0, 120);
const zahl = (x) => Number.parseInt(x, 10);

function lehrerHatSchueler(lehrerId, schuelerId) {
  return !!db.prepare('SELECT 1 FROM teacher_students WHERE teacher_id = ? AND student_id = ?').get(lehrerId, schuelerId);
}
function eigenerTermin(req, res) {
  const l = db.prepare('SELECT * FROM lessons WHERE id = ?').get(zahl(req.params.id));
  if (!l || l.teacher_id !== req.user.id) { fehler(res, 404, 'Termin nicht gefunden.'); return null; }
  return l;
}

// ---------- Konto ----------
app.post('/api/registrieren', registrierBremse, (req, res) => {
  const { name, email, passwort, rolle, lehrer_code, einladung } = req.body || {};
  if (!name || !String(name).trim()) return fehler(res, 400, 'Bitte gib deinen Namen ein.');
  if (!istEmail(email)) return fehler(res, 400, 'Bitte gib eine gültige E-Mail-Adresse ein.');
  if (typeof passwort !== 'string' || passwort.length < 8) return fehler(res, 400, 'Das Passwort braucht mindestens 8 Zeichen.');
  if (passwort.length > 200) return fehler(res, 400, 'Das Passwort ist zu lang.');
  if (!['lehrer', 'schueler'].includes(rolle)) return fehler(res, 400, 'Bitte wähle: Lehrer oder Schüler.');
  let lehrerStatus = 'freigeschaltet';
  if (rolle === 'lehrer') {
    const codeOk = !!process.env.LEHRER_CODE && typeof lehrer_code === 'string' && lehrer_code.length === process.env.LEHRER_CODE.length
      && crypto.timingSafeEqual(Buffer.from(lehrer_code), Buffer.from(process.env.LEHRER_CODE));
    if (lehrer_code && process.env.LEHRER_CODE && !codeOk) return fehler(res, 403, 'Der Lehrer-Freischaltcode stimmt nicht.');
    if (!codeOk && !LEHRER_OFFEN) lehrerStatus = 'wartend';
  }
  const mail = email.trim().toLowerCase();
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(mail)) return fehler(res, 409, 'Diese E-Mail ist schon registriert.');

  let lehrer = null;
  if (rolle === 'schueler' && einladung) {
    lehrer = db.prepare("SELECT id FROM users WHERE role = 'lehrer' AND invite_code = ?").get(String(einladung).trim().toUpperCase());
    if (!lehrer) return fehler(res, 400, 'Diesen Lehrer-Code gibt es nicht.');
  }
  const id = tx(() => {
    const r = db.prepare('INSERT INTO users (name, email, pass_hash, role, invite_code, cal_token, teacher_status) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(String(name).trim().slice(0, 80), mail, auth.hashPasswort(passwort), rolle,
        rolle === 'lehrer' ? auth.zufallsCode() : null, auth.token(18), lehrerStatus);
    if (lehrer) db.prepare('INSERT INTO teacher_students (teacher_id, student_id) VALUES (?, ?)').run(lehrer.id, r.lastInsertRowid);
    return Number(r.lastInsertRowid);
  });
  auth.setzeCookie(res, auth.neueSitzung(id, geraet(req)), auth.COOKIE_SEK);
  res.json({ ok: true, lehrer_status: rolle === 'lehrer' ? lehrerStatus : undefined });
});

app.post('/api/anmelden', anmeldeBremseIp, anmeldeBremse, (req, res) => {
  const { email, passwort } = req.body || {};
  const pw = typeof passwort === 'string' ? passwort.slice(0, 200) : '';
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim().toLowerCase().slice(0, 200));
  // Auch ohne passendes Konto einmal rechnen, damit die Antwortzeit nichts verrät
  const ok = auth.pruefePasswort(pw, u ? u.pass_hash : auth.DUMMY_HASH);
  if (!u || !ok) return fehler(res, 401, 'E-Mail oder Passwort falsch.');
  auth.setzeCookie(res, auth.neueSitzung(u.id, geraet(req)), auth.COOKIE_SEK);
  res.json({ ok: true });
});

app.post('/api/abmelden', (req, res) => {
  auth.sitzungBeenden(auth.cookieLesen(req.headers.cookie, auth.COOKIE));
  auth.setzeCookie(res, '', 0);
  res.json({ ok: true });
});

app.get('/api/ich', (req, res) => {
  if (!req.user) return res.json({ user: null, spaet_minuten: anw.SPAET_MINUTEN, vorlauf_minuten: anw.VORLAUF_MINUTEN });
  const { cal_token, sitzung, ...u } = req.user;
  res.json({ user: { ...u, kalender: `/kalender/${cal_token}.ics` }, spaet_minuten: anw.SPAET_MINUTEN, vorlauf_minuten: anw.VORLAUF_MINUTEN });
});

// ---------- Konto: Sitzungen, Passwort, Kalender-Link, Datenexport, Löschung ----------
app.get('/api/konto/sitzungen', auth.nurAngemeldet, (req, res) => {
  res.json(db.prepare('SELECT rowid AS id, token, device, created_at, last_seen FROM sessions WHERE user_id = ? ORDER BY COALESCE(last_seen, created_at) DESC')
    .all(req.user.id).map((s) => ({ id: s.id, geraet: s.device, seit: s.created_at, zuletzt: s.last_seen || s.created_at, diese: s.token === req.user.sitzung })));
});
// Ein anderes Gerät abmelden (die eigene Sitzung beendet man mit „Abmelden“)
app.delete('/api/konto/sitzungen/:id', auth.nurAngemeldet, (req, res) => {
  const s = db.prepare('SELECT token FROM sessions WHERE rowid = ? AND user_id = ?').get(zahl(req.params.id), req.user.id);
  if (!s) return fehler(res, 404, 'Dieses Gerät ist nicht (mehr) angemeldet.');
  if (s.token === req.user.sitzung) return fehler(res, 400, 'Dieses Gerät meldest du mit „Abmelden“ ab.');
  db.prepare('DELETE FROM sessions WHERE rowid = ? AND user_id = ?').run(zahl(req.params.id), req.user.id);
  res.json({ ok: true });
});

app.put('/api/konto/name', auth.nurAngemeldet, (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name) return fehler(res, 400, 'Bitte gib deinen Namen ein.');
  if (name.length > 80) return fehler(res, 400, 'Der Name ist zu lang (höchstens 80 Zeichen).');
  db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, req.user.id);
  res.json({ ok: true, name });
});

// E-Mail ändern: mit Passwort bestätigen, Adresse darf noch nicht vergeben sein
app.put('/api/konto/email', auth.nurAngemeldet, anmeldeBremseIp, (req, res) => {
  const { email, passwort } = req.body || {};
  const u = db.prepare('SELECT pass_hash FROM users WHERE id = ?').get(req.user.id);
  if (typeof passwort !== 'string' || !auth.pruefePasswort(passwort.slice(0, 200), u.pass_hash)) return fehler(res, 403, 'Das Passwort stimmt nicht.');
  if (!istEmail(email)) return fehler(res, 400, 'Bitte gib eine gültige E-Mail-Adresse ein.');
  const mail = email.trim().toLowerCase();
  const da = db.prepare('SELECT id FROM users WHERE email = ?').get(mail);
  if (da && da.id !== req.user.id) return fehler(res, 409, 'Diese E-Mail ist schon registriert.');
  db.prepare('UPDATE users SET email = ? WHERE id = ?').run(mail, req.user.id);
  res.json({ ok: true, email: mail });
});
// Alle anderen Geräte abmelden
app.delete('/api/konto/sitzungen', auth.nurAngemeldet, (req, res) => {
  auth.alleSitzungenBeenden(req.user.id, req.user.sitzung);
  res.json({ ok: true });
});

app.put('/api/konto/passwort', auth.nurAngemeldet, anmeldeBremseIp, (req, res) => {
  const { alt, neu } = req.body || {};
  const u = db.prepare('SELECT pass_hash FROM users WHERE id = ?').get(req.user.id);
  if (typeof alt !== 'string' || !auth.pruefePasswort(alt.slice(0, 200), u.pass_hash)) return fehler(res, 403, 'Das bisherige Passwort stimmt nicht.');
  if (typeof neu !== 'string' || neu.length < 8) return fehler(res, 400, 'Das neue Passwort braucht mindestens 8 Zeichen.');
  if (neu.length > 200) return fehler(res, 400, 'Das Passwort ist zu lang.');
  db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(auth.hashPasswort(neu), req.user.id);
  auth.alleSitzungenBeenden(req.user.id, req.user.sitzung); // andere Geräte abmelden
  res.json({ ok: true });
});

// Neuer geheimer Kalender-Link (der alte funktioniert danach nicht mehr)
app.post('/api/konto/kalender-neu', auth.nurAngemeldet, (req, res) => {
  const neu = auth.token(18);
  db.prepare('UPDATE users SET cal_token = ? WHERE id = ?').run(neu, req.user.id);
  res.json({ ok: true, kalender: `/kalender/${neu}.ics` });
});

// Alle eigenen Daten als JSON (Art. 15 und 20 DSGVO)
app.get('/api/konto/export', auth.nurAngemeldet, (req, res) => {
  const id = req.user.id;
  const alle = (sql, ...a) => db.prepare(sql).all(...a);
  const export_ = {
    erstellt: new Date().toISOString(),
    hinweis: 'Alle Daten, die Quraning zu deinem Konto speichert.',
    konto: db.prepare('SELECT id, name, email, role, invite_code, teacher_status, vers_zeit, vers_art, zeitzone, created_at FROM users WHERE id = ?').get(id),
    sitzungen: alle('SELECT device, created_at, last_seen FROM sessions WHERE user_id = ?', id),
    eigene_daten: Object.fromEntries(alle('SELECT key, value, updated_at FROM user_daten WHERE user_id = ?', id).map((r) => [r.key, { wert: JSON.parse(r.value), geaendert: r.updated_at }])),
    lehrer: alle('SELECT u.name, ts.created_at AS seit FROM teacher_students ts JOIN users u ON u.id = ts.teacher_id WHERE ts.student_id = ?', id),
    schueler: alle('SELECT u.name, ts.created_at AS seit FROM teacher_students ts JOIN users u ON u.id = ts.student_id WHERE ts.teacher_id = ?', id),
    termine_als_lehrer: alle('SELECT id, title, description, starts_at, duration_min, cancelled, series_id FROM lessons WHERE teacher_id = ?', id),
    termine_als_schueler: alle('SELECT l.id, l.title, l.starts_at, l.duration_min, l.cancelled FROM lesson_students ls JOIN lessons l ON l.id = ls.lesson_id WHERE ls.student_id = ?', id),
    anwesenheit: alle('SELECT lesson_id, status, first_join, last_leave, seconds, auto, note FROM attendance WHERE student_id = ?', id),
    hifz_als_schueler: alle('SELECT sura, ayah_from, ayah_to, kind, rating, note, created_at FROM hifz WHERE student_id = ?', id),
    hifz_eintraege_als_lehrer: alle('SELECT student_id, sura, ayah_from, ayah_to, kind, rating, note, created_at FROM hifz WHERE teacher_id = ?', id),
    hifz_aktuell: alle('SELECT sura, ayah, updated_at FROM hifz_current WHERE student_id = ?', id),
    wiederholung: alle('SELECT sura, block, stufe, faellig, zuletzt, bewertung FROM wiederholung WHERE user_id = ?', id),
    push_abos: db.prepare('SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?').get(id).n,
  };
  res.setHeader('Content-Disposition', 'attachment; filename="quraning-meine-daten.json"');
  res.json(export_);
});

// Konto endgültig löschen (mit Passwort bestätigen). Verbundene Daten werden über ON DELETE CASCADE mitgelöscht.
app.delete('/api/konto', auth.nurAngemeldet, anmeldeBremseIp, (req, res) => {
  const u = db.prepare('SELECT pass_hash FROM users WHERE id = ?').get(req.user.id);
  const pw = req.body?.passwort;
  if (typeof pw !== 'string' || !auth.pruefePasswort(pw.slice(0, 200), u.pass_hash)) return fehler(res, 403, 'Das Passwort stimmt nicht.');
  db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
  auth.setzeCookie(res, '', 0);
  res.json({ ok: true });
});

// ---------- Administration ----------
app.get('/api/admin/lehrer', auth.nurAdmin, (req, res) => {
  const status = req.query.status === 'wartend' ? 'wartend' : null;
  res.json(db.prepare(`SELECT id, name, email, teacher_status AS status, created_at FROM users WHERE role = 'lehrer' ${status ? 'AND teacher_status = ?' : ''} ORDER BY created_at DESC`)
    .all(...(status ? [status] : [])));
});
app.put('/api/admin/lehrer/:id', auth.nurAdmin, (req, res) => {
  const status = req.body?.status;
  if (!['freigeschaltet', 'wartend'].includes(status)) return fehler(res, 400, 'Ungültiger Status.');
  const r = db.prepare("UPDATE users SET teacher_status = ? WHERE id = ? AND role = 'lehrer'").run(status, zahl(req.params.id));
  if (!r.changes) return fehler(res, 404, 'Lehrer nicht gefunden.');
  res.json({ ok: true });
});

// Übersicht für Admins (E-021): nur lesen. Keine E-Mail-Adressen, keine Notizen, keine Hifz-Einträge im Einzelnen.
app.get('/api/admin/uebersicht', auth.nurAdmin, (req, res) => {
  anw.beendeteAbschliessen();
  const jetzt = new Date();
  const iso = (tage) => new Date(jetzt.getTime() - tage * 86400000).toISOString();
  const nun = jetzt.toISOString(), vor4w = iso(28), vor2w = iso(14);
  const lehrer = db.prepare("SELECT id, name, teacher_status AS status FROM users WHERE role = 'lehrer' ORDER BY name COLLATE NOCASE").all();
  const termine = db.prepare(`SELECT
      (SELECT MAX(starts_at) FROM lessons WHERE teacher_id = :t AND cancelled = 0 AND starts_at <= :nun) AS letzter,
      (SELECT MIN(starts_at) FROM lessons WHERE teacher_id = :t AND cancelled = 0 AND starts_at > :nun) AS naechster,
      (SELECT COUNT(*) FROM lessons WHERE teacher_id = :t AND cancelled = 0 AND starts_at > :vor4w AND starts_at <= :nun) AS gehalten,
      (SELECT COUNT(*) FROM lessons WHERE teacher_id = :t AND cancelled = 1 AND starts_at > :vor4w AND starts_at <= :nun) AS abgesagt`);
  const schuelerVon = db.prepare(`SELECT u.id, u.name, hc.sura, hc.ayah, hc.updated_at AS seit
    FROM teacher_students ts JOIN users u ON u.id = ts.student_id
    LEFT JOIN hifz_current hc ON hc.teacher_id = ts.teacher_id AND hc.student_id = u.id
    WHERE ts.teacher_id = ? ORDER BY u.name COLLATE NOCASE`);
  const anwesenheit = db.prepare(`SELECT a.status, l.starts_at FROM attendance a JOIN lessons l ON l.id = a.lesson_id
    WHERE a.student_id = ? AND l.teacher_id = ? AND l.cancelled = 0 AND l.starts_at <= ? ORDER BY l.starts_at DESC LIMIT 60`);
  const hifzVon = db.prepare("SELECT sura, ayah_from, ayah_to, kind FROM hifz WHERE student_id = ? AND kind = 'neu'");
  const verseGezaehlt = new Map();
  const verse = (sid) => {
    if (!verseGezaehlt.has(sid)) {
      const g = gelernteVerse(hifzVon.all(sid), nutzerDaten(sid, 'gelernt') || {});
      verseGezaehlt.set(sid, Object.values(g).reduce((n, s) => n + s.size, 0));
    }
    return verseGezaehlt.get(sid);
  };
  const aufmerksamkeit = [];
  const gruppen = lehrer.map((l) => {
    const t = termine.get({ t: l.id, nun, vor4w });
    const schueler = schuelerVon.all(l.id).map((s) => {
      const liste = anwesenheit.all(s.id, l.id, nun);
      const letzte4w = liste.filter((a) => a.starts_at > vor4w);
      let fehltInFolge = 0;
      for (const a of liste) { if (a.status !== 'abwesend') break; fehltInFolge++; }
      if (fehltInFolge >= 2) aufmerksamkeit.push({ art: 'fehlt', lehrer_id: l.id, lehrer: l.name, schueler_id: s.id, schueler: s.name, anzahl: fehltInFolge, zuletzt: liste[0].starts_at });
      return {
        id: s.id, name: s.name, sura: s.sura ?? null, ayah: s.ayah ?? null, seit: s.seit ?? null, verse: verse(s.id),
        da_4w: letzte4w.filter((a) => a.status === 'anwesend' || a.status === 'verspaetet').length, termine_4w: letzte4w.length,
      };
    });
    if (l.status === 'freigeschaltet' && schueler.length && (!t.letzter || t.letzter < vor2w)) {
      aufmerksamkeit.push({ art: 'kein_unterricht', lehrer_id: l.id, lehrer: l.name, letzter: t.letzter, naechster: t.naechster });
    }
    return { id: l.id, name: l.name, status: l.status, ...t, schueler };
  });
  const ohneLehrer = db.prepare(`SELECT id, name FROM users WHERE role = 'schueler'
    AND id NOT IN (SELECT student_id FROM teacher_students) ORDER BY name COLLATE NOCASE`).all();
  res.json({ stand: nun, aufmerksamkeit, gruppen, ohne_lehrer: ohneLehrer });
});

// ---------- Lehrer & Schüler verbinden ----------
app.post('/api/lehrer/beitreten', auth.nurAngemeldet, codeBremse, (req, res) => {
  if (req.user.role !== 'schueler') return fehler(res, 400, 'Nur Schüler können einem Lehrer beitreten.');
  const l = db.prepare("SELECT id, name FROM users WHERE role = 'lehrer' AND invite_code = ?").get(String(req.body?.code || '').trim().toUpperCase());
  if (!l) return fehler(res, 404, 'Diesen Lehrer-Code gibt es nicht.');
  db.prepare('INSERT OR IGNORE INTO teacher_students (teacher_id, student_id) VALUES (?, ?)').run(l.id, req.user.id);
  res.json({ ok: true, lehrer: l.name });
});

app.get('/api/meine-lehrer', auth.nurAngemeldet, (req, res) => {
  res.json(db.prepare(`SELECT u.id, u.name FROM teacher_students ts JOIN users u ON u.id = ts.teacher_id
    WHERE ts.student_id = ? ORDER BY u.name COLLATE NOCASE`).all(req.user.id));
});

app.get('/api/schueler', auth.nurLehrer, (req, res) => {
  const liste = db.prepare(`SELECT u.id, u.name, u.email, hc.sura AS hifz_sura, hc.ayah AS hifz_ayah, hc.updated_at AS hifz_seit,
      (SELECT COUNT(*) FROM attendance a JOIN lessons l ON l.id = a.lesson_id
        WHERE a.student_id = u.id AND l.teacher_id = ts.teacher_id AND a.status IN ('anwesend','verspaetet')) AS da,
      (SELECT COUNT(*) FROM attendance a JOIN lessons l ON l.id = a.lesson_id
        WHERE a.student_id = u.id AND l.teacher_id = ts.teacher_id) AS gesamt
    FROM teacher_students ts JOIN users u ON u.id = ts.student_id
    LEFT JOIN hifz_current hc ON hc.teacher_id = ts.teacher_id AND hc.student_id = u.id
    WHERE ts.teacher_id = ? ORDER BY u.name COLLATE NOCASE`).all(req.user.id);
  res.json(liste);
});

app.delete('/api/schueler/:id', auth.nurLehrer, (req, res) => {
  db.prepare('DELETE FROM teacher_students WHERE teacher_id = ? AND student_id = ?').run(req.user.id, zahl(req.params.id));
  res.json({ ok: true });
});

// ---------- Termine ----------
function terminZeile(l, user) {
  const ende = anw.endeVon(l);
  return {
    id: l.id, titel: l.title, beschreibung: l.description, beginn: l.starts_at, dauer: l.duration_min,
    ende: ende.toISOString(), abgesagt: !!l.cancelled, serie: l.series_id, lehrer: l.lehrer_name,
    raum_offen: anw.raumOffen(l).offen,
    schueler: user.role === 'lehrer'
      ? db.prepare('SELECT u.id, u.name FROM lesson_students ls JOIN users u ON u.id = ls.student_id WHERE ls.lesson_id = ? ORDER BY u.name COLLATE NOCASE').all(l.id)
      : undefined,
    meine_anwesenheit: user.role === 'schueler'
      ? (db.prepare('SELECT status FROM attendance WHERE lesson_id = ? AND student_id = ?').get(l.id, user.id) || {}).status || null
      : undefined,
  };
}

app.get('/api/termine', auth.nurAngemeldet, (req, res) => {
  const vergangen = req.query.zeit === 'vergangen';
  // "kommend" = noch nicht zu Ende
  const grenze = new Date().toISOString();
  const bedingung = vergangen
    ? "datetime(l.starts_at, '+' || l.duration_min || ' minutes') <= datetime(?)"
    : "datetime(l.starts_at, '+' || l.duration_min || ' minutes') > datetime(?)";
  const ordnung = vergangen ? 'DESC' : 'ASC';
  const sql = req.user.role === 'lehrer'
    ? `SELECT l.*, u.name AS lehrer_name FROM lessons l JOIN users u ON u.id = l.teacher_id WHERE l.teacher_id = ? AND ${bedingung} ORDER BY l.starts_at ${ordnung} LIMIT 100`
    : `SELECT l.*, u.name AS lehrer_name FROM lessons l JOIN users u ON u.id = l.teacher_id JOIN lesson_students ls ON ls.lesson_id = l.id
       WHERE ls.student_id = ? AND ${bedingung} ORDER BY l.starts_at ${ordnung} LIMIT 100`;
  res.json(db.prepare(sql).all(req.user.id, grenze).map((l) => terminZeile(l, req.user)));
});

app.get('/api/termine/:id', auth.nurAngemeldet, (req, res) => {
  const l = db.prepare('SELECT l.*, u.name AS lehrer_name FROM lessons l JOIN users u ON u.id = l.teacher_id WHERE l.id = ?').get(zahl(req.params.id));
  const darf = l && (req.user.role === 'lehrer' ? l.teacher_id === req.user.id : anw.istEingeladen(l.id, req.user.id));
  if (!darf) return fehler(res, 404, 'Termin nicht gefunden.');
  const r = terminZeile(l, req.user);
  r.raum = anw.raumOffen(l);
  if (req.user.role === 'lehrer') r.anwesenheit = anw.liste(l.id, raum.imRaum(l.id));
  res.json(r);
});

app.post('/api/termine', auth.nurLehrer, (req, res) => {
  const { titel, beschreibung = '', beginn, dauer, schueler, wochen = 1, zeitzone } = req.body || {};
  const start = new Date(beginn);
  if (!titel || !String(titel).trim()) return fehler(res, 400, 'Bitte gib einen Titel ein.');
  if (Number.isNaN(start.getTime())) return fehler(res, 400, 'Bitte gib Datum und Uhrzeit an.');
  const minuten = zahl(dauer);
  if (!(minuten >= 5 && minuten <= 600)) return fehler(res, 400, 'Die Dauer muss zwischen 5 und 600 Minuten liegen.');
  const anzahl = Math.min(Math.max(zahl(wochen) || 1, 1), 52);
  const ids = Array.isArray(schueler) ? schueler.map(zahl) : [];
  if (ids.length === 0) return fehler(res, 400, 'Bitte wähle mindestens einen Schüler aus.');
  for (const id of ids) if (!lehrerHatSchueler(req.user.id, id)) return fehler(res, 400, 'Ein ausgewählter Schüler gehört nicht zu dir.');

  const serie = anzahl > 1 ? crypto.randomUUID() : null;
  // Serien in der Zeitzone des Lehrers: gleiche Uhrzeit auch nach der Zeitumstellung
  const zz = zeit.zeitzoneGueltig(zeitzone) ? zeitzone
    : (db.prepare('SELECT zeitzone FROM users WHERE id = ?').get(req.user.id)?.zeitzone || 'Europe/Vienna');
  const zeiten = zeit.wochenSerie(start, anzahl, zeit.zeitzoneGueltig(zz) ? zz : 'Europe/Vienna');
  const neu = tx(() => {
    const erstellt = [];
    for (let w = 0; w < anzahl; w++) {
      const t = zeiten[w];
      const r = db.prepare('INSERT INTO lessons (teacher_id, title, description, starts_at, duration_min, room, series_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(req.user.id, String(titel).trim().slice(0, 120), String(beschreibung).slice(0, 2000), t.toISOString(), minuten, auth.token(12), serie);
      for (const id of ids) db.prepare('INSERT INTO lesson_students (lesson_id, student_id) VALUES (?, ?)').run(r.lastInsertRowid, id);
      erstellt.push(Number(r.lastInsertRowid));
    }
    return erstellt;
  });
  res.json({ ok: true, ids: neu });
});

app.patch('/api/termine/:id', auth.nurLehrer, (req, res) => {
  const l = eigenerTermin(req, res); if (!l) return;
  const b = req.body || {};
  if (b.abgesagt !== undefined) db.prepare('UPDATE lessons SET cancelled = ? WHERE id = ?').run(b.abgesagt ? 1 : 0, l.id);
  if (b.titel) db.prepare('UPDATE lessons SET title = ? WHERE id = ?').run(String(b.titel).slice(0, 120), l.id);
  if (b.beschreibung !== undefined) db.prepare('UPDATE lessons SET description = ? WHERE id = ?').run(String(b.beschreibung).slice(0, 2000), l.id);
  if (b.beginn) {
    const t = new Date(b.beginn);
    if (Number.isNaN(t.getTime())) return fehler(res, 400, 'Ungültige Zeit.');
    db.prepare('UPDATE lessons SET starts_at = ?, closed = 0 WHERE id = ?').run(t.toISOString(), l.id);
    db.prepare('DELETE FROM reminders_sent WHERE lesson_id = ?').run(l.id);
  }
  if (b.dauer) db.prepare('UPDATE lessons SET duration_min = ? WHERE id = ?').run(Math.min(Math.max(zahl(b.dauer), 5), 600), l.id);
  if (Array.isArray(b.schueler)) {
    for (const id of b.schueler) if (!lehrerHatSchueler(req.user.id, zahl(id))) return fehler(res, 400, 'Ein ausgewählter Schüler gehört nicht zu dir.');
    tx(() => {
      db.prepare('DELETE FROM lesson_students WHERE lesson_id = ?').run(l.id);
      for (const id of b.schueler) db.prepare('INSERT INTO lesson_students (lesson_id, student_id) VALUES (?, ?)').run(l.id, zahl(id));
    });
  }
  res.json({ ok: true });
});

app.delete('/api/termine/:id', auth.nurLehrer, (req, res) => {
  const l = eigenerTermin(req, res); if (!l) return;
  if (req.query.serie === '1' && l.series_id) {
    // Diesen und alle folgenden Termine der Serie löschen
    db.prepare('DELETE FROM lessons WHERE series_id = ? AND teacher_id = ? AND starts_at >= ?').run(l.series_id, req.user.id, l.starts_at);
  } else {
    db.prepare('DELETE FROM lessons WHERE id = ?').run(l.id);
  }
  res.json({ ok: true });
});

// ---------- Anwesenheit ----------
app.get('/api/anwesenheit/:id', auth.nurLehrer, (req, res) => {
  const l = eigenerTermin(req, res); if (!l) return;
  res.json(anw.liste(l.id, raum.imRaum(l.id)));
});

app.put('/api/anwesenheit/:id/:schueler', auth.nurLehrer, (req, res) => {
  const l = eigenerTermin(req, res); if (!l) return;
  const sid = zahl(req.params.schueler);
  const { status, notiz = '' } = req.body || {};
  if (!['anwesend', 'verspaetet', 'abwesend', 'entschuldigt'].includes(status)) return fehler(res, 400, 'Ungültiger Status.');
  if (!anw.istEingeladen(l.id, sid)) return fehler(res, 400, 'Dieser Schüler ist nicht zum Termin eingeladen.');
  db.prepare(`INSERT INTO attendance (lesson_id, student_id, status, auto, note) VALUES (?, ?, ?, 0, ?)
    ON CONFLICT(lesson_id, student_id) DO UPDATE SET status = excluded.status, auto = 0, note = excluded.note`)
    .run(l.id, sid, status, String(notiz).slice(0, 500));
  res.json({ ok: true });
});

// Übersicht: Schüler x letzte Termine
app.get('/api/anwesenheit', auth.nurLehrer, (req, res) => {
  anw.beendeteAbschliessen();
  const termine = db.prepare(`SELECT id, title, starts_at FROM lessons WHERE teacher_id = ? AND cancelled = 0 AND starts_at <= ?
    ORDER BY starts_at DESC LIMIT 30`).all(req.user.id, new Date().toISOString()).reverse();
  const eintraege = db.prepare(`SELECT a.lesson_id, a.student_id, a.status FROM attendance a JOIN lessons l ON l.id = a.lesson_id
    WHERE l.teacher_id = ?`).all(req.user.id);
  const eingeladen = db.prepare(`SELECT ls.lesson_id, ls.student_id FROM lesson_students ls JOIN lessons l ON l.id = ls.lesson_id
    WHERE l.teacher_id = ?`).all(req.user.id);
  const schueler = db.prepare(`SELECT u.id, u.name FROM teacher_students ts JOIN users u ON u.id = ts.student_id
    WHERE ts.teacher_id = ? ORDER BY u.name COLLATE NOCASE`).all(req.user.id);
  const map = {};
  for (const e of eingeladen) map[`${e.lesson_id}:${e.student_id}`] = 'offen';
  for (const e of eintraege) map[`${e.lesson_id}:${e.student_id}`] = e.status;
  res.json({ termine, schueler, status: map });
});

// ---------- Hifz (Auswendiglernen) ----------
function darfHifzSehen(user, schuelerId) {
  return user.role === 'lehrer' ? lehrerHatSchueler(user.id, schuelerId) : user.id === schuelerId;
}

app.get('/api/hifz/:schueler', auth.nurAngemeldet, (req, res) => {
  const sid = zahl(req.params.schueler);
  if (!darfHifzSehen(req.user, sid)) return fehler(res, 404, 'Nicht gefunden.');
  const filter = req.user.role === 'lehrer' ? 'AND h.teacher_id = ?' : '';
  const args = req.user.role === 'lehrer' ? [sid, req.user.id] : [sid];
  const verlauf = db.prepare(`SELECT h.*, u.name AS lehrer FROM hifz h JOIN users u ON u.id = h.teacher_id
    WHERE h.student_id = ? ${filter} ORDER BY h.created_at DESC LIMIT 300`).all(...args);
  const aktuell = db.prepare(`SELECT hc.*, u.name AS lehrer FROM hifz_current hc JOIN users u ON u.id = hc.teacher_id
    WHERE hc.student_id = ? ${filter.replace('h.', 'hc.')}`).all(...args);
  const selbst = nutzerDaten(sid, 'gelernt') || {};
  const gelernt = gelernteVerse(verlauf, selbst);
  const fortschritt = Object.fromEntries(Object.entries(gelernt).map(([s, set]) => [s, set.size / quran.VERSE_ANZAHL[s - 1]]));
  const name = db.prepare('SELECT name FROM users WHERE id = ?').get(sid)?.name;
  res.json({ name, aktuell, verlauf, fortschritt, selbst });
});

// Gelernte Verse je Sure: Hifz-Einträge „neu“ der Lehrer plus selbst markierte Verse → { sura: Set }
function gelernteVerse(eintraege, selbst) {
  const gelernt = {};
  for (const h of eintraege) {
    if (h.kind !== 'neu') continue;
    const set = (gelernt[h.sura] ||= new Set());
    for (let a = h.ayah_from; a <= h.ayah_to; a++) set.add(a);
  }
  for (const [s, verse] of Object.entries(selbst || {})) {
    if (!Array.isArray(verse)) continue;
    const set = (gelernt[s] ||= new Set());
    for (const a of verse) set.add(a);
  }
  return gelernt;
}

// ---------- Wiederholungsplan (eigene gelernte Verse) ----------
function heuteFuer(req) {
  const gespeichert = db.prepare('SELECT zeitzone FROM users WHERE id = ?').get(req.user.id)?.zeitzone;
  const zz = [req.query.zz, gespeichert].find((z) => typeof z === 'string' && zeit.zeitzoneGueltig(z)) || 'Europe/Berlin';
  const t = zeit.teile(new Date(), zz);
  return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
}
function wiederholungsPlan(userId, heute) {
  const eintraege = db.prepare('SELECT sura, ayah_from, ayah_to, kind FROM hifz WHERE student_id = ?').all(userId);
  const liste = wiederholung.abschnitte(gelernteVerse(eintraege, nutzerDaten(userId, 'gelernt')));
  const zustand = Object.fromEntries(db.prepare('SELECT sura, block, stufe, faellig, zuletzt FROM wiederholung WHERE user_id = ?')
    .all(userId).map((z) => [`${z.sura}:${z.block}`, z]));
  return { ...wiederholung.plan(liste, zustand, heute), heute_datum: heute, intervalle: wiederholung.INTERVALLE };
}
app.get('/api/wiederholung', auth.nurAngemeldet, (req, res) => {
  res.json(wiederholungsPlan(req.user.id, heuteFuer(req)));
});
app.post('/api/wiederholung', auth.nurAngemeldet, (req, res) => {
  const { sura, block, bewertung } = req.body || {};
  const n = quran.VERSE_ANZAHL[Number(sura) - 1];
  if (!n || !Number.isInteger(sura)) return fehler(res, 400, 'Ungültige Sure.');
  if (!Number.isInteger(block) || block < 0 || block * wiederholung.BLOCK >= n) return fehler(res, 400, 'Ungültiger Abschnitt.');
  if (!wiederholung.BEWERTUNGEN.includes(bewertung)) return fehler(res, 400, 'Bitte wähle: sicher, unsicher oder vergessen.');
  const alt = db.prepare('SELECT stufe FROM wiederholung WHERE user_id = ? AND sura = ? AND block = ?').get(req.user.id, sura, block);
  const neu = wiederholung.bewerten(alt?.stufe ?? 0, bewertung, heuteFuer(req));
  db.prepare(`INSERT INTO wiederholung (user_id, sura, block, stufe, faellig, zuletzt, bewertung) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, sura, block) DO UPDATE SET stufe = excluded.stufe, faellig = excluded.faellig, zuletzt = excluded.zuletzt, bewertung = excluded.bewertung`)
    .run(req.user.id, sura, block, neu.stufe, neu.faellig, new Date().toISOString(), bewertung);
  res.json({ ok: true, ...neu });
});

// ---------- Eigene Daten: Lesezeichen, Wiedergabeliste, gelernte Verse ----------
const DATEN_SCHLUESSEL = ['lesezeichen', 'playlist', 'gelernt'];
function nutzerDaten(userId, key) {
  const r = db.prepare('SELECT value FROM user_daten WHERE user_id = ? AND key = ?').get(userId, key);
  return r ? JSON.parse(r.value) : null;
}
function pruefeDaten(key, wert) {
  if (key === 'gelernt') {
    if (typeof wert !== 'object' || wert === null || Array.isArray(wert)) return 'Ungültige Daten.';
    for (const [s, verse] of Object.entries(wert)) {
      const n = quran.VERSE_ANZAHL[Number(s) - 1];
      if (!n || !Array.isArray(verse) || verse.some((a) => !Number.isInteger(a) || a < 1 || a > n)) return 'Ungültige Verse.';
    }
  } else if (!Array.isArray(wert) || wert.length > 2000) return 'Ungültige Liste.';
  return null;
}
app.get('/api/daten/:key', auth.nurAngemeldet, (req, res) => {
  if (!DATEN_SCHLUESSEL.includes(req.params.key)) return fehler(res, 404, 'Unbekannt.');
  res.json({ wert: nutzerDaten(req.user.id, req.params.key) });
});
app.put('/api/daten/:key', auth.nurAngemeldet, (req, res) => {
  if (!DATEN_SCHLUESSEL.includes(req.params.key)) return fehler(res, 404, 'Unbekannt.');
  const wert = req.body?.wert;
  const f = pruefeDaten(req.params.key, wert); if (f) return fehler(res, 400, f);
  const text = JSON.stringify(wert);
  if (text.length > 500000) return fehler(res, 400, 'Zu viele Daten.');
  db.prepare(`INSERT INTO user_daten (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(req.user.id, req.params.key, text, new Date().toISOString());
  res.json({ ok: true });
});

function pruefeStelle(sura, von, bis) {
  if (!(sura >= 1 && sura <= 114)) return 'Bitte wähle eine Sure.';
  const max = quran.VERSE_ANZAHL[sura - 1];
  if (!(von >= 1 && bis >= von && bis <= max)) return `Die Verse müssen zwischen 1 und ${max} liegen.`;
  return null;
}

app.post('/api/hifz', auth.nurLehrer, (req, res) => {
  const b = req.body || {};
  const sid = zahl(b.schueler), sura = zahl(b.sura), von = zahl(b.von), bis = zahl(b.bis);
  if (!lehrerHatSchueler(req.user.id, sid)) return fehler(res, 400, 'Dieser Schüler gehört nicht zu dir.');
  const f = pruefeStelle(sura, von, bis); if (f) return fehler(res, 400, f);
  const art = b.art === 'wiederholung' ? 'wiederholung' : 'neu';
  tx(() => {
    db.prepare('INSERT INTO hifz (teacher_id, student_id, sura, ayah_from, ayah_to, kind, rating, note, lesson_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(req.user.id, sid, sura, von, bis, art, String(b.bewertung || '').slice(0, 40), String(b.notiz || '').slice(0, 1000), zahl(b.termin) || null);
    if (art === 'neu' || b.aktuell_setzen) {
      // Die aktuelle Hifz-Stelle rückt automatisch weiter
      let neueSure = sura, neuerVers = bis + 1;
      if (neuerVers > quran.VERSE_ANZAHL[sura - 1]) { neuerVers = quran.VERSE_ANZAHL[sura - 1]; }
      db.prepare(`INSERT INTO hifz_current (teacher_id, student_id, sura, ayah, updated_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(teacher_id, student_id) DO UPDATE SET sura = excluded.sura, ayah = excluded.ayah, updated_at = excluded.updated_at`)
        .run(req.user.id, sid, neueSure, neuerVers, new Date().toISOString());
    }
  });
  res.json({ ok: true });
});

app.put('/api/hifz-aktuell', auth.nurLehrer, (req, res) => {
  const b = req.body || {};
  const sid = zahl(b.schueler), sura = zahl(b.sura), vers = zahl(b.vers) || 1;
  if (!lehrerHatSchueler(req.user.id, sid)) return fehler(res, 400, 'Dieser Schüler gehört nicht zu dir.');
  const f = pruefeStelle(sura, vers, vers); if (f) return fehler(res, 400, f);
  db.prepare(`INSERT INTO hifz_current (teacher_id, student_id, sura, ayah, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(teacher_id, student_id) DO UPDATE SET sura = excluded.sura, ayah = excluded.ayah, updated_at = excluded.updated_at`)
    .run(req.user.id, sid, sura, vers, new Date().toISOString());
  res.json({ ok: true });
});

app.delete('/api/hifz/:id', auth.nurLehrer, (req, res) => {
  db.prepare('DELETE FROM hifz WHERE id = ? AND teacher_id = ?').run(zahl(req.params.id), req.user.id);
  res.json({ ok: true });
});

// ---------- Quran ----------
// Kontopflicht: Quran-Inhalte nur für angemeldete Nutzer (siehe docs/DECISIONS.md, E-001)
app.get('/api/quran/status', auth.nurAngemeldet, (_req, res) => res.json(quran.status()));
app.get('/api/suren', auth.nurAngemeldet, (_req, res) => { res.set('Cache-Control', 'private, no-cache'); res.json(quran.SUREN); });
// Die Übersetzung gilt für alle Nutzer: nur Administratoren dürfen sie ändern
app.delete('/api/quran/uebersetzung', auth.nurAdmin, (_req, res) => {
  quran.uebersetzungZuruecksetzen();
  res.json({ ok: true, ...quran.status() });
});
app.get('/api/suche', auth.nurAngemeldet, (req, res) => res.json(quran.suche(String(req.query.q || '').slice(0, 200))));
app.get('/api/suren/:nr', auth.nurAngemeldet, (req, res) => {
  const s = quran.sure(zahl(req.params.nr));
  if (!s) return fehler(res, 404, 'Diese Sure gibt es nicht.');
  res.set('Cache-Control', 'private, no-cache');
  res.json(s);
});
app.post('/api/quran/uebersetzung', auth.nurAdmin, express.text({ type: 'text/plain', limit: '20mb' }), (req, res) => {
  try {
    const quelle = String(req.query.quelle || quran.STANDARD_QUELLE).slice(0, 120);
    res.json({ ok: true, ...quran.speichereUebersetzung(String(req.body || ''), quelle) });
  } catch (e) { fehler(res, 400, e.message); }
});

// ---------- Heute: Vers und Bittgebet des Tages ----------
app.get('/api/heute', auth.nurAngemeldet, (req, res) => {
  const zz = String(req.query.zz || 'Europe/Berlin');
  const zeitzone = zeit.zeitzoneGueltig(zz) ? zz : 'Europe/Berlin';
  const antwort = { vers: inhalte.versDesTages(new Date(), zeitzone), dua: inhalte.duaDesTages(new Date(), zeitzone), lernvers: null };
  if (req.user) {
    // Der Vers, den man gerade auswendig lernt (vom Lehrer eingetragen)
    const h = db.prepare('SELECT sura, ayah FROM hifz_current WHERE student_id = ? ORDER BY updated_at DESC LIMIT 1').get(req.user.id);
    if (h) antwort.lernvers = inhalte.stelleText(h.sura, h.ayah, h.ayah);
  }
  res.json(antwort);
});
app.get('/api/bittgebete', auth.nurAngemeldet, (_req, res) => res.json(inhalte.BITTGEBETE));

app.get('/api/einstellungen', auth.nurAngemeldet, (req, res) => {
  res.json(db.prepare('SELECT vers_zeit, vers_art, zeitzone FROM users WHERE id = ?').get(req.user.id));
});
app.put('/api/einstellungen', auth.nurAngemeldet, (req, res) => {
  const b = req.body || {};
  if (b.vers_zeit !== undefined) {
    if (b.vers_zeit !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.vers_zeit)) return fehler(res, 400, 'Ungültige Uhrzeit.');
    db.prepare('UPDATE users SET vers_zeit = ?, vers_gesendet = NULL WHERE id = ?').run(b.vers_zeit, req.user.id);
  }
  if (b.vers_art !== undefined) {
    if (!['motivation', 'hifz'].includes(b.vers_art)) return fehler(res, 400, 'Ungültige Auswahl.');
    db.prepare('UPDATE users SET vers_art = ? WHERE id = ?').run(b.vers_art, req.user.id);
  }
  if (b.zeitzone) {
    if (!zeit.zeitzoneGueltig(b.zeitzone)) return fehler(res, 400, 'Unbekannte Zeitzone.');
    db.prepare('UPDATE users SET zeitzone = ? WHERE id = ?').run(b.zeitzone, req.user.id);
  }
  res.json({ ok: true });
});

// ---------- Erinnerungen ----------
app.get('/api/push/schluessel', (_req, res) => res.json({ schluessel: erinnerung.PUBLIC_KEY }));
app.post('/api/push/abo', auth.nurAngemeldet, (req, res) => {
  const sub = req.body;
  if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || sub.endpoint.length > 1000
    || typeof sub.keys?.p256dh !== 'string' || typeof sub.keys?.auth !== 'string') return fehler(res, 400, 'Ungültiges Abo.');
  db.prepare(`INSERT INTO push_subs (endpoint, user_id, sub) VALUES (?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, sub = excluded.sub`).run(sub.endpoint, req.user.id, JSON.stringify(sub));
  res.json({ ok: true });
});
app.delete('/api/push/abo', auth.nurAngemeldet, (req, res) => {
  const endpoint = req.body?.endpoint;
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return fehler(res, 400, 'Ungültiges Abo.');
  db.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').run(endpoint, req.user.id);
  res.json({ ok: true });
});
app.post('/api/push/test', auth.nurAngemeldet, async (req, res) => {
  await erinnerung.anUser(req.user.id, { title: 'Quraning', body: 'So sehen deine Erinnerungen aus.', url: '/' });
  res.json({ ok: true });
});

// Kalender-Abo (ICS) mit Erinnerung 15 Minuten vorher – für Handy-Kalender
app.get('/kalender/:token.ics', (req, res) => {
  const u = db.prepare('SELECT id, role FROM users WHERE cal_token = ?').get(String(req.params.token).slice(0, 100));
  if (!u) return res.status(404).send('Nicht gefunden');
  const termine = u.role === 'lehrer'
    ? db.prepare('SELECT l.*, u.name AS lehrer_name FROM lessons l JOIN users u ON u.id = l.teacher_id WHERE l.teacher_id = ? ORDER BY starts_at').all(u.id)
    : db.prepare(`SELECT l.*, u.name AS lehrer_name FROM lessons l JOIN users u ON u.id = l.teacher_id
        JOIN lesson_students ls ON ls.lesson_id = l.id WHERE ls.student_id = ? ORDER BY starts_at`).all(u.id);
  const basis = process.env.BASIS_URL || `${req.protocol}://${req.get('host')}`;
  const ics = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, (m) => `\\${m}`).replace(/\r?\n/g, '\\n');
  const zeilen = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Quraning//DE', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Quranunterricht'];
  for (const l of termine) {
    zeilen.push('BEGIN:VEVENT', `UID:termin-${l.id}@quraning`, `DTSTAMP:${ics(l.created_at)}`,
      `DTSTART:${ics(l.starts_at)}`, `DTEND:${ics(anw.endeVon(l))}`,
      `SUMMARY:${esc((l.cancelled ? 'ABGESAGT: ' : '') + l.title)}`,
      `DESCRIPTION:${esc(`Lehrer: ${l.lehrer_name}\n${l.description}\nBeitreten: ${basis}/#/raum/${l.id}`)}`,
      `URL:${basis}/#/raum/${l.id}`, `STATUS:${l.cancelled ? 'CANCELLED' : 'CONFIRMED'}`);
    if (!l.cancelled) zeilen.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Quranunterricht beginnt gleich', 'TRIGGER:-PT15M', 'END:VALARM');
    zeilen.push('END:VEVENT');
  }
  zeilen.push('END:VCALENDAR');
  res.type('text/calendar; charset=utf-8').send(zeilen.join('\r\n'));
});

// ---------- Raum ----------
// ICE-Server für WebRTC. Mit TURN_SECRET (coturn: use-auth-secret / static-auth-secret) bekommt jeder Nutzer
// kurzlebige Zugangsdaten (TURN-REST-API). TURN_USER/TURN_PASS (statisch) bleibt nur als Notlösung.
const TURN_GUELTIG_SEK = Number(process.env.TURN_GUELTIG_SEK || 4 * 3600);
app.get('/api/ice', auth.nurAngemeldet, (req, res) => {
  const server = [{ urls: (process.env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',') }];
  if (process.env.TURN_URL) {
    const urls = process.env.TURN_URL.split(',');
    if (process.env.TURN_SECRET) {
      const username = `${Math.floor(Date.now() / 1000) + TURN_GUELTIG_SEK}:${req.user.id}`;
      const credential = crypto.createHmac('sha1', process.env.TURN_SECRET).update(username).digest('base64');
      server.push({ urls, username, credential });
    } else if (process.env.TURN_USER) {
      server.push({ urls, username: process.env.TURN_USER, credential: process.env.TURN_PASS });
    }
  }
  res.json(server);
});

// ---------- Dateien ----------
app.use('/schrift-amiri', express.static(path.join(__dirname, 'node_modules', '@fontsource', 'amiri', 'files'), { maxAge: '30d' }));
app.use('/schrift', express.static(path.join(__dirname, 'node_modules', '@fontsource', 'amiri-quran', 'files'), { maxAge: '30d' }));
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, datei) => {
    // App-Dateien immer neu prüfen (der Service Worker hält die Offline-Kopie)
    if (/\.(html|js|css|json)$/.test(datei)) res.setHeader('Cache-Control', 'no-cache');
  },
}));
app.use('/api', (_req, res) => fehler(res, 404, 'Unbekannte Adresse.'));
app.use(sicherheit.fehlerBehandlung);

const PORT = Number(process.env.PORT || 3000);
const server = http.createServer(app);
raum.starte(server);
if (require.main === module) {
  erinnerung.starte();
  setInterval(() => auth.abgelaufeneLoeschen(), 6 * 3600000).unref();
  auth.abgelaufeneLoeschen();
  for (const [datei, ok] of Object.entries(quran.datenPruefen())) {
    if (!ok) console.error(`WARNUNG: data/${datei} stimmt nicht mit der hinterlegten Prüfsumme überein. Quran-Daten prüfen!`);
  }
  if (LEHRER_OFFEN) console.warn('Hinweis: Lehrer-Registrierung ist offen (Entwicklung). In der Produktion NODE_ENV=production setzen, siehe ONLINE-STELLEN.md.');

  server.listen(PORT, () => console.log(`Quraning läuft auf http://localhost:${PORT}`));
}
module.exports = { app, server, BREMSEN };
