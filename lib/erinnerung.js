// Erinnerungen per Web-Push: 24 Stunden und 15 Minuten vor jedem Termin.
const webpush = require('web-push');
const { db, getSetting, setSetting } = require('./db');
const anw = require('./anwesenheit');
const inhalte = require('./inhalte');

const STUFEN = [
  { kind: '24h', minuten: 24 * 60, text: (l, z) => `Morgen um ${z} Uhr: ${l.title}` },
  { kind: '15min', minuten: 15, text: (l, z) => `In 15 Minuten (${z} Uhr) beginnt: ${l.title}. Jetzt beitreten!` },
];
const ZEITZONE = process.env.ZEITZONE || 'Europe/Berlin';

function vapid() {
  let pub = getSetting('vapid_public');
  let priv = getSetting('vapid_private');
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    pub = k.publicKey; priv = k.privateKey;
    setSetting('vapid_public', pub); setSetting('vapid_private', priv);
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.org', pub, priv);
  return pub;
}
const PUBLIC_KEY = vapid();

async function anUser(userId, nachricht) {
  const abos = db.prepare('SELECT endpoint, sub FROM push_subs WHERE user_id = ?').all(userId);
  for (const a of abos) {
    try {
      await webpush.sendNotification(JSON.parse(a.sub), JSON.stringify(nachricht), { TTL: 3600 });
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) db.prepare('DELETE FROM push_subs WHERE endpoint = ?').run(a.endpoint);
      else console.warn('Push fehlgeschlagen:', e.statusCode || e.message);
    }
  }
}

async function pruefen(jetzt = new Date()) {
  anw.beendeteAbschliessen(jetzt);
  await taeglicheVerse(jetzt);
  for (const s of STUFEN) {
    const bis = new Date(jetzt.getTime() + s.minuten * 60000).toISOString();
    const faellig = db.prepare(`SELECT l.* FROM lessons l
      WHERE l.cancelled = 0 AND l.starts_at > ? AND l.starts_at <= ?
      AND NOT EXISTS (SELECT 1 FROM reminders_sent r WHERE r.lesson_id = l.id AND r.kind = ?)`)
      .all(jetzt.toISOString(), bis, s.kind);
    for (const l of faellig) {
      db.prepare('INSERT OR IGNORE INTO reminders_sent (lesson_id, kind) VALUES (?, ?)').run(l.id, s.kind);
      // Die 24h-Erinnerung nur, wenn der Termin auch wirklich noch weit genug weg ist
      if (s.kind === '24h' && new Date(l.starts_at) - jetzt < 60 * 60000) continue;
      const empfaenger = db.prepare(`SELECT u.id, u.zeitzone FROM users u WHERE u.id = ?
        UNION SELECT u.id, u.zeitzone FROM lesson_students ls JOIN users u ON u.id = ls.student_id WHERE ls.lesson_id = ?`).all(l.teacher_id, l.id);
      for (const e of empfaenger) {
        // Uhrzeit in der Zeitzone des Empfängers (Unterricht über Zeitzonengrenzen)
        let zeit;
        try { zeit = new Date(l.starts_at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: e.zeitzone || ZEITZONE }); }
        catch { zeit = new Date(l.starts_at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: ZEITZONE }); }
        await anUser(e.id, { title: 'Quraning · Unterricht', body: s.text(l, zeit), url: `/#/raum/${l.id}`, tag: `termin-${l.id}` });
      }
    }
  }
}

// Täglicher Vers als Nachricht (erscheint auf dem Sperrbildschirm)
function hifzVers(userId) {
  const h = db.prepare('SELECT sura, ayah FROM hifz_current WHERE student_id = ? ORDER BY updated_at DESC LIMIT 1').get(userId);
  return h ? inhalte.stelleText(h.sura, h.ayah, h.ayah) : null;
}
function versFuer(user, jetzt = new Date()) {
  const hifz = user.vers_art === 'hifz' ? hifzVers(user.id) : null;
  return { art: hifz ? 'hifz' : 'motivation', vers: hifz || inhalte.versDesTages(jetzt, user.zeitzone) };
}

async function taeglicheVerse(jetzt = new Date()) {
  const nutzer = db.prepare('SELECT id, vers_zeit, vers_art, zeitzone, vers_gesendet FROM users WHERE vers_zeit IS NOT NULL').all();
  for (const u of nutzer) {
    let heute, uhrzeit;
    try {
      heute = jetzt.toLocaleDateString('en-CA', { timeZone: u.zeitzone });
      uhrzeit = jetzt.toLocaleTimeString('en-GB', { timeZone: u.zeitzone, hour: '2-digit', minute: '2-digit', hour12: false });
    } catch { continue; } // unbekannte Zeitzone
    if (u.vers_gesendet === heute || uhrzeit < u.vers_zeit) continue;
    db.prepare('UPDATE users SET vers_gesendet = ? WHERE id = ?').run(heute, u.id);
    const { art, vers } = versFuer(u, jetzt);
    const stelle = `${vers.name} ${vers.sura}:${vers.von}${vers.bis !== vers.von ? `–${vers.bis}` : ''}`;
    await anUser(u.id, {
      title: art === 'hifz' ? `Dein Lernvers · ${stelle}` : `Vers des Tages · ${stelle}`,
      body: vers.de ? `${vers.ar}\n\n${vers.de}` : vers.ar,
      url: art === 'hifz' ? `/#/quran/${vers.sura}/${vers.von}` : '/#/heute',
      tag: 'vers-des-tages',
    });
  }
}

function starte() {
  const lauf = () => pruefen().catch((e) => console.error('Erinnerungen:', e));
  lauf();
  return setInterval(lauf, 30000);
}

module.exports = { PUBLIC_KEY, starte, pruefen, anUser, ZEITZONE, versFuer };
