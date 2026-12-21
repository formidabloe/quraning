// Sicherheits- und Berechtigungstests: startet den Server mit leerer Test-Datenbank.
// Aufruf: npm run test:sicherheit (läuft auch in npm test mit)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-sicher-'));
Object.assign(process.env, {
  DATA_DIR: ordner, PORT: '0',
  ADMIN_EMAILS: 'admin@test.at',
  LEHRER_CODE: 'SCHULE-2027',
  LEHRER_REGISTRIERUNG: 'freischaltung',
  TURN_URL: 'turn:turn.example.org:3478', TURN_SECRET: 'test-geheimnis',
});
const WebSocket = require('ws');
const { server, BREMSEN } = require('../server');
const { db } = require('../lib/db');
const auth = require('../lib/auth');

let basis;
function client(origin) {
  let cookie = '';
  const f = async (pfad, opt = {}) => {
    const headers = { 'Content-Type': opt.typ || 'application/json', cookie };
    if (opt.origin !== undefined ? opt.origin : origin) headers.Origin = opt.origin !== undefined ? opt.origin : origin;
    const r = await fetch(basis + pfad, {
      method: opt.method || 'GET', headers,
      body: opt.roh !== undefined ? opt.roh : opt.body ? JSON.stringify(opt.body) : undefined,
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const text = await r.text();
    let daten; try { daten = JSON.parse(text); } catch { daten = text; }
    return { status: r.status, daten, headers: r.headers };
  };
  f.cookie = () => cookie;
  f.setzeCookie = (c) => { cookie = c; };
  return f;
}
const reg = (c, body) => c('/api/registrieren', { method: 'POST', body: { passwort: 'geheim123', ...body } });
const ok = (r, text) => assert.equal(r.status, 200, `${text}: ${r.status} ${JSON.stringify(r.daten)}`);

function ws(c, { origin } = {}) {
  const headers = { cookie: c.cookie() };
  if (origin) headers.Origin = origin;
  const sock = new WebSocket(basis.replace('http', 'ws') + '/ws', { headers });
  sock.nachrichten = [];
  sock.on('message', (m) => sock.nachrichten.push(JSON.parse(m)));
  return new Promise((weiter) => {
    sock.on('open', () => weiter(sock));
    sock.on('close', () => weiter(sock));
    sock.on('error', () => weiter(sock));
  });
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function warteAuf(sock, test, ms = 2000) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { const m = sock.nachrichten.find(test); if (m) return m; await pause(20); }
  return null;
}
const bremsenLoesen = () => BREMSEN.forEach((b) => b.zuruecksetzen());

(async () => {
  await new Promise((r) => server.listen(0, r));
  basis = `http://127.0.0.1:${server.address().port}`;

  // ---------- Lehrer-Freischaltung ----------
  const lehrerA = client(), lehrerB = client(), offen = client(), admin = client();
  ok(await reg(lehrerA, { name: 'Lehrerin A', email: 'a@test.at', rolle: 'lehrer', lehrer_code: 'SCHULE-2027' }), 'Lehrer mit Code');
  assert.equal((await lehrerA('/api/ich')).daten.user.teacher_status, 'freigeschaltet');
  assert.equal((await reg(client(), { name: 'X', email: 'x@test.at', rolle: 'lehrer', lehrer_code: 'FALSCH' })).status, 403, 'falscher Lehrer-Code');
  const r0 = await reg(offen, { name: 'Ohne Code', email: 'ohne@test.at', rolle: 'lehrer' });
  ok(r0, 'Lehrer ohne Code'); assert.equal(r0.daten.lehrer_status, 'wartend');
  assert.equal((await offen('/api/termine', { method: 'POST', body: { titel: 'T', beginn: new Date().toISOString(), dauer: 30, schueler: [1] } })).status, 403, 'wartender Lehrer darf nichts anlegen');
  assert.equal((await offen('/api/schueler')).status, 403);
  ok(await reg(admin, { name: 'Admin', email: 'admin@test.at', rolle: 'schueler' }), 'Admin');
  assert.equal((await lehrerA('/api/admin/lehrer')).status, 403, 'Lehrer ist kein Admin');
  const wartend = (await admin('/api/admin/lehrer?status=wartend')).daten;
  assert.equal(wartend.length, 1);
  ok(await admin(`/api/admin/lehrer/${wartend[0].id}`, { method: 'PUT', body: { status: 'freigeschaltet' } }), 'freischalten');
  ok(await offen('/api/schueler'), 'nach Freischaltung');
  ok(await reg(lehrerB, { name: 'Lehrer B', email: 'b@test.at', rolle: 'lehrer', lehrer_code: 'SCHULE-2027' }), 'Lehrer B');
  console.log('✓ Lehrerkonten: Code, Wartestatus, Freischaltung durch Admin');

  // ---------- Kontopflicht ----------
  const gast = client();
  for (const p of ['/api/suren', '/api/suren/1', '/api/suche?q=Allah', '/api/heute', '/api/quran/status', '/api/bittgebete', '/api/daten/lesezeichen', '/api/termine']) {
    assert.equal((await gast(p)).status, 401, `ohne Anmeldung: ${p}`);
  }
  assert.equal((await gast('/api/ich')).daten.user, null);
  console.log('✓ Kontopflicht: Quran-Inhalte und Daten nur mit Anmeldung');

  // ---------- Lehrer A darf nicht auf Schüler von Lehrer B zugreifen ----------
  const codeA = (await lehrerA('/api/ich')).daten.user.invite_code;
  const codeB = (await lehrerB('/api/ich')).daten.user.invite_code;
  const ali = client(), bea = client(), cem = client();
  ok(await reg(ali, { name: 'Ali', email: 'ali@test.at', rolle: 'schueler', einladung: codeA }), 'Ali');
  ok(await reg(bea, { name: 'Bea', email: 'bea@test.at', rolle: 'schueler', einladung: codeB }), 'Bea');
  ok(await reg(cem, { name: 'Cem', email: 'cem@test.at', rolle: 'schueler', einladung: codeA }), 'Cem');
  ok(await cem('/api/lehrer/beitreten', { method: 'POST', body: { code: codeB } }), 'Cem hat zwei Lehrer');
  const id = async (c) => (await c('/api/ich')).daten.user.id;
  const aliId = await id(ali), beaId = await id(bea), cemId = await id(cem);

  const tB = await lehrerB('/api/termine', { method: 'POST', body: { titel: 'B-Unterricht', beginn: new Date(Date.now() + 60000).toISOString(), dauer: 30, schueler: [beaId, cemId] } });
  ok(tB, 'Termin B'); const lessonB = tB.daten.ids[0];
  ok(await lehrerB('/api/hifz', { method: 'POST', body: { schueler: beaId, sura: 67, von: 1, bis: 5, art: 'neu', notiz: 'privat B' } }), 'Hifz B');
  ok(await lehrerB('/api/hifz', { method: 'POST', body: { schueler: cemId, sura: 78, von: 1, bis: 10, art: 'neu', notiz: 'Cem bei B' } }), 'Hifz Cem bei B');
  ok(await lehrerA('/api/hifz', { method: 'POST', body: { schueler: cemId, sura: 112, von: 1, bis: 4, art: 'neu', notiz: 'Cem bei A' } }), 'Hifz Cem bei A');
  const hifzB = db.prepare('SELECT id FROM hifz WHERE teacher_id = (SELECT id FROM users WHERE email = ?)').all('b@test.at')[0].id;

  assert.equal((await lehrerA(`/api/hifz/${beaId}`)).status, 404, 'A sieht Beas Hifz nicht');
  assert.equal((await lehrerA('/api/hifz', { method: 'POST', body: { schueler: beaId, sura: 1, von: 1, bis: 7 } })).status, 400, 'A trägt bei Bea nichts ein');
  assert.equal((await lehrerA('/api/hifz-aktuell', { method: 'PUT', body: { schueler: beaId, sura: 1, vers: 1 } })).status, 400);
  assert.equal((await lehrerA('/api/termine', { method: 'POST', body: { titel: 'X', beginn: new Date().toISOString(), dauer: 30, schueler: [beaId] } })).status, 400, 'A lädt Bea nicht ein');
  assert.equal((await lehrerA(`/api/termine/${lessonB}`)).status, 404, 'A sieht B-Termin nicht');
  assert.equal((await lehrerA(`/api/termine/${lessonB}`, { method: 'PATCH', body: { abgesagt: true } })).status, 404);
  assert.equal((await lehrerA(`/api/termine/${lessonB}`, { method: 'DELETE' })).status, 404);
  assert.equal((await lehrerA(`/api/anwesenheit/${lessonB}`)).status, 404);
  assert.equal((await lehrerA(`/api/anwesenheit/${lessonB}/${beaId}`, { method: 'PUT', body: { status: 'abwesend' } })).status, 404);
  await lehrerA(`/api/hifz/${hifzB}`, { method: 'DELETE' });
  assert.ok(db.prepare('SELECT 1 FROM hifz WHERE id = ?').get(hifzB), 'A kann B-Eintrag nicht löschen');
  await lehrerA(`/api/schueler/${beaId}`, { method: 'DELETE' });
  assert.ok(db.prepare('SELECT 1 FROM teacher_students WHERE student_id = ?').get(beaId), 'A kann Bea nicht von B lösen');
  assert.ok(!(await lehrerA('/api/schueler')).daten.some((s) => s.id === beaId), 'Bea nicht in A-Liste');
  assert.ok(!(await lehrerA('/api/anwesenheit')).daten.schueler.some((s) => s.id === beaId));
  assert.equal((await lehrerA('/api/termine')).daten.length, 0, 'A sieht keine B-Termine');
  // Gemeinsamer Schüler: jeder Lehrer sieht nur die eigenen Einträge
  const cemBeiA = (await lehrerA(`/api/hifz/${cemId}`)).daten;
  assert.ok(cemBeiA.verlauf.every((v) => v.note !== 'Cem bei B'), 'A sieht nur eigene Hifz-Einträge bei Cem');
  assert.deepEqual(cemBeiA.aktuell.map((a) => a.sura), [112]);
  const cemSelbst = (await cem(`/api/hifz/${cemId}`)).daten;
  assert.equal(cemSelbst.verlauf.length, 2, 'Cem sieht beide Lehrer');
  console.log('✓ Lehrer A hat keinen Zugriff auf Schüler, Termine, Hifz und Anwesenheit von Lehrer B');

  // ---------- Schüler-Grenzen ----------
  assert.equal((await ali(`/api/hifz/${beaId}`)).status, 404, 'Schüler sieht fremden Hifz nicht');
  assert.equal((await ali(`/api/termine/${lessonB}`)).status, 404, 'Schüler sieht fremden Termin nicht');
  assert.equal((await ali('/api/schueler')).status, 403);
  assert.equal((await ali('/api/hifz', { method: 'POST', body: { schueler: aliId, sura: 1, von: 1, bis: 7 } })).status, 403, 'Schüler trägt Hifz nicht selbst als Lehrer ein');
  assert.equal((await ali('/api/termine', { method: 'POST', body: {} })).status, 403);
  assert.equal((await ali('/api/admin/lehrer')).status, 403);
  ok(await bea('/api/daten/lesezeichen', { method: 'PUT', body: { wert: [{ sura: 1, ayah: 1 }] } }), 'Bea Lesezeichen');
  assert.equal((await ali('/api/daten/lesezeichen')).daten.wert, null, 'eigene Daten getrennt');
  assert.equal((await ali('/api/daten/fremd')).status, 404);
  assert.equal((await ali('/api/daten/gelernt', { method: 'PUT', body: { wert: { 1: [8] } } })).status, 400, 'ungültiger Vers');
  assert.equal((await ali('/api/daten/gelernt', { method: 'PUT', body: { wert: { 999: [1] } } })).status, 400, 'ungültige Sure');
  console.log('✓ Schüler sehen nur eigene Daten und haben keine Lehrer- oder Admin-Rechte');

  // ---------- Globale Übersetzung nur für Admins ----------
  assert.equal((await lehrerA('/api/quran/uebersetzung', { method: 'POST', typ: 'text/plain', roh: '1|1|x' })).status, 403);
  assert.equal((await lehrerA('/api/quran/uebersetzung', { method: 'DELETE' })).status, 403);
  assert.equal((await admin('/api/quran/uebersetzung', { method: 'POST', typ: 'text/plain', roh: '1|1|x' })).status, 400, 'Admin: unvollständige Datei wird abgelehnt');
  console.log('✓ Übersetzung importieren/zurücksetzen nur für Administratoren');

  // ---------- Übersicht für Admins (nur lesen) ----------
  assert.equal((await client()('/api/admin/uebersicht')).status, 401, 'ohne Anmeldung');
  assert.equal((await ali('/api/admin/uebersicht')).status, 403, 'Schüler');
  assert.equal((await lehrerA('/api/admin/uebersicht')).status, 403, 'Lehrer ohne Admin-Recht');
  const ueb = await admin('/api/admin/uebersicht'); ok(ueb, 'Admin sieht Übersicht');
  const gruppe = (name) => ueb.daten.gruppen.find((g) => g.name === name);
  assert.deepEqual(gruppe('Lehrerin A').schueler.map((s) => s.name), ['Ali', 'Cem'], 'Gruppe A');
  assert.deepEqual(gruppe('Lehrer B').schueler.map((s) => s.name), ['Bea', 'Cem'], 'Gruppe B');
  assert.equal(gruppe('Lehrer B').schueler.find((s) => s.name === 'Bea').verse, 5, 'gelernte Verse gezählt');
  const uebText = JSON.stringify(ueb.daten);
  assert.ok(!uebText.includes('@test.at') && !uebText.includes('privat B'), 'keine E-Mails und keine Notizen');
  assert.equal((await admin('/api/admin/uebersicht', { method: 'POST', body: {} })).status, 404, 'nur lesen');
  console.log('✓ Übersicht nur für Admins, ohne E-Mails und Notizen');

  // ---------- Sitzungen ----------
  const roh = ali.cookie().split('=')[1];
  assert.ok(!db.prepare('SELECT 1 FROM sessions WHERE token = ?').get(decodeURIComponent(roh)), 'Token nicht im Klartext gespeichert');
  assert.ok(db.prepare('SELECT 1 FROM sessions WHERE token = ?').get(auth.tokenHash(decodeURIComponent(roh))), 'nur als Hash');
  // Abgelaufen nach Inaktivität
  const alt = new Date(Date.now() - (auth.SITZUNG_TAGE + 1) * 86400000).toISOString();
  db.prepare('UPDATE sessions SET last_seen = ? WHERE token = ?').run(alt, auth.tokenHash(decodeURIComponent(roh)));
  assert.equal((await ali('/api/daten/lesezeichen')).status, 401, 'abgelaufene Sitzung');
  bremsenLoesen();
  ok(await ali('/api/anmelden', { method: 'POST', body: { email: 'ali@test.at', passwort: 'geheim123' } }), 'neu anmelden');
  // Zweites Gerät, Passwortwechsel meldet andere Geräte ab
  const aliHandy = client();
  ok(await aliHandy('/api/anmelden', { method: 'POST', body: { email: 'ali@test.at', passwort: 'geheim123' } }), 'Handy');
  assert.equal((await ali('/api/konto/sitzungen')).daten.length, 2);
  assert.equal((await ali('/api/konto/passwort', { method: 'PUT', body: { alt: 'falsch', neu: 'neuesPasswort1' } })).status, 403);
  ok(await ali('/api/konto/passwort', { method: 'PUT', body: { alt: 'geheim123', neu: 'neuesPasswort1' } }), 'Passwort ändern');
  assert.equal((await aliHandy('/api/daten/lesezeichen')).status, 401, 'anderes Gerät abgemeldet');
  ok(await ali('/api/daten/lesezeichen'), 'dieses Gerät bleibt angemeldet');
  // Abmelden widerruft serverseitig
  const vorher = ali.cookie();
  ok(await ali('/api/abmelden', { method: 'POST' }), 'abmelden');
  const dieb = client(); dieb.setzeCookie(vorher);
  assert.equal((await dieb('/api/daten/lesezeichen')).status, 401, 'altes Cookie ist ungültig');
  ok(await ali('/api/anmelden', { method: 'POST', body: { email: 'ali@test.at', passwort: 'neuesPasswort1' } }), 'mit neuem Passwort');
  // Alte Klartext-Sitzung (vor dieser Version) wird beim ersten Gebrauch auf den Hash umgestellt
  const altToken = 'altes-token-im-klartext';
  db.prepare('INSERT INTO sessions (token, user_id, last_seen) VALUES (?, ?, ?)').run(altToken, aliId, new Date().toISOString());
  const altGeraet = client(); altGeraet.setzeCookie(`${auth.COOKIE}=${altToken}`);
  ok(await altGeraet('/api/daten/lesezeichen'), 'alte Sitzung gilt weiter');
  assert.ok(!db.prepare('SELECT 1 FROM sessions WHERE token = ?').get(altToken), 'und liegt danach nur noch als Hash vor');
  console.log('✓ Sitzungen: Hash, Ablauf, Abmelden, Passwortwechsel, Migration alter Sitzungen');

  // ---------- Ratenbegrenzung ----------
  bremsenLoesen();
  const rate = client();
  let letzter;
  for (let i = 0; i < 11; i++) letzter = await rate('/api/anmelden', { method: 'POST', body: { email: 'ali@test.at', passwort: `falsch${i}` } });
  assert.equal(letzter.status, 429, 'nach 10 Fehlversuchen gebremst');
  assert.ok(letzter.headers.get('retry-after'));
  bremsenLoesen();
  console.log('✓ Ratenbegrenzung bei der Anmeldung');

  // ---------- CSRF, Header, Fehler ----------
  const r1 = await ali('/api/daten/lesezeichen', { method: 'PUT', body: { wert: [] }, origin: 'https://boese.example' });
  assert.equal(r1.status, 403, 'fremde Herkunft abgelehnt');
  ok(await ali('/api/daten/lesezeichen', { method: 'PUT', body: { wert: [] }, origin: basis }), 'eigene Herkunft erlaubt');
  const r2 = await ali('/api/anmelden', { method: 'POST', roh: '{kaputt' });
  assert.equal(r2.status, 400);
  assert.equal(typeof r2.daten, 'object', 'Fehler als JSON');
  assert.ok(!JSON.stringify(r2.daten).includes('node_modules'), 'kein Stacktrace');
  const seite = await gast('/');
  assert.match(seite.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(seite.headers.get('x-frame-options'), 'DENY');
  assert.ok(!String(seite.daten).includes('<script>'), 'keine Inline-Skripte (CSP)');
  assert.equal((await ali('/api/daten/lesezeichen')).headers.get('cache-control'), 'no-store', 'persönliche Daten nie zwischenspeichern');
  assert.equal((await ali('/api/suren/1')).headers.get('cache-control'), 'private, no-cache', 'Quran-Text nur privat (für offline)');
  assert.equal((await gast('/api/gibtsnicht')).status, 404);
  console.log('✓ CSRF-Schutz, Sicherheits-Header, Fehler ohne Stacktrace');

  // ---------- TURN: kurzlebige Zugangsdaten ----------
  const ice = (await ali('/api/ice')).daten;
  const turn = ice.find((s) => s.username);
  const [ablauf, uid] = turn.username.split(':');
  assert.equal(Number(uid), aliId);
  assert.ok(Number(ablauf) > Date.now() / 1000 && Number(ablauf) < Date.now() / 1000 + 5 * 3600, 'läuft in wenigen Stunden ab');
  assert.notEqual(turn.credential, 'test-geheimnis', 'Geheimnis wird nicht herausgegeben');
  assert.equal((await gast('/api/ice')).status, 401);
  console.log('✓ TURN-Zugangsdaten sind kurzlebig und an den Nutzer gebunden');

  // ---------- Kalender-Link erneuern ----------
  const kalAlt = (await ali('/api/ich')).daten.user.kalender;
  assert.equal((await gast(kalAlt)).status, 200);
  const kalNeu = (await ali('/api/konto/kalender-neu', { method: 'POST' })).daten.kalender;
  assert.equal((await gast(kalAlt)).status, 404, 'alter Link gesperrt');
  assert.equal((await gast(kalNeu)).status, 200);
  assert.equal((await gast('/kalender/raten.ics')).status, 404);
  console.log('✓ Privater Kalender-Link lässt sich erneuern');

  // ---------- Konto: einzelne Geräte, Name, E-Mail ----------
  bremsenLoesen();
  const aliTablet = client();
  ok(await aliTablet('/api/anmelden', { method: 'POST', body: { email: 'ali@test.at', passwort: 'neuesPasswort1' } }), 'Tablet');
  const tabletId = (await aliTablet('/api/konto/sitzungen')).daten.find((g) => g.diese).id;
  const eigeneId = (await ali('/api/konto/sitzungen')).daten.find((g) => g.diese).id;
  assert.ok(Number.isInteger(tabletId) && tabletId !== eigeneId, 'Geräte haben eine Kennung');
  assert.ok(!JSON.stringify((await ali('/api/konto/sitzungen')).daten).includes('token'), 'keine Tokens in der Geräteliste');
  assert.equal((await ali(`/api/konto/sitzungen/${eigeneId}`, { method: 'DELETE' })).status, 400, 'eigenes Gerät nur über Abmelden');
  assert.equal((await bea(`/api/konto/sitzungen/${tabletId}`, { method: 'DELETE' })).status, 404, 'fremdes Gerät nicht abmeldbar');
  ok(await aliTablet('/api/daten/lesezeichen'), 'Tablet noch angemeldet');
  assert.equal((await gast(`/api/konto/sitzungen/${tabletId}`, { method: 'DELETE' })).status, 401);
  ok(await ali(`/api/konto/sitzungen/${tabletId}`, { method: 'DELETE' }), 'Tablet abmelden');
  assert.equal((await aliTablet('/api/daten/lesezeichen')).status, 401, 'Tablet ist abgemeldet');
  ok(await ali('/api/daten/lesezeichen'), 'dieses Gerät bleibt angemeldet');
  // Name
  assert.equal((await ali('/api/konto/name', { method: 'PUT', body: { name: '   ' } })).status, 400);
  assert.equal((await ali('/api/konto/name', { method: 'PUT', body: { name: 'x'.repeat(81) } })).status, 400);
  assert.equal((await gast('/api/konto/name', { method: 'PUT', body: { name: 'Fremd' } })).status, 401);
  ok(await ali('/api/konto/name', { method: 'PUT', body: { name: '  Ali Kaya ' } }), 'Name ändern');
  assert.equal((await ali('/api/ich')).daten.user.name, 'Ali Kaya');
  assert.equal((await bea('/api/ich')).daten.user.name, 'Bea', 'nur der eigene Name');
  // E-Mail: Passwort nötig, Adresse frei und gültig
  assert.equal((await ali('/api/konto/email', { method: 'PUT', body: { email: 'ali.neu@test.at', passwort: 'falsch' } })).status, 403);
  assert.equal((await ali('/api/konto/email', { method: 'PUT', body: { email: 'BEA@test.at', passwort: 'neuesPasswort1' } })).status, 409, 'vergebene Adresse');
  assert.equal((await ali('/api/konto/email', { method: 'PUT', body: { email: 'keine-mail', passwort: 'neuesPasswort1' } })).status, 400);
  ok(await ali('/api/konto/email', { method: 'PUT', body: { email: ' Ali.Neu@Test.at ', passwort: 'neuesPasswort1' } }), 'E-Mail ändern');
  assert.equal((await ali('/api/ich')).daten.user.email, 'ali.neu@test.at');
  bremsenLoesen();
  assert.equal((await client()('/api/anmelden', { method: 'POST', body: { email: 'ali@test.at', passwort: 'neuesPasswort1' } })).status, 401, 'alte Adresse gilt nicht mehr');
  ok(await client()('/api/anmelden', { method: 'POST', body: { email: 'ali.neu@test.at', passwort: 'neuesPasswort1' } }), 'Anmelden mit neuer Adresse');
  ok(await ali('/api/konto/email', { method: 'PUT', body: { email: 'ali@test.at', passwort: 'neuesPasswort1' } }), 'zurück zur alten Adresse');
  bremsenLoesen();
  console.log('✓ Konto: einzelne Geräte abmelden, Name und E-Mail ändern');

  // ---------- Wiederholungsplan ----------
  const wpCem = (await cem('/api/wiederholung?zz=Europe/Vienna')).daten;
  assert.deepEqual(wpCem.heute.map((a) => `${a.sura}:${a.block}`).sort(), ['112:0', '78:0'], 'Hifz beider Lehrer');
  assert.ok(wpCem.heute.every((a) => a.neu && a.vorschau.sicher), 'neu und mit Vorschau');
  const wb = await cem('/api/wiederholung?zz=Europe/Vienna', { method: 'POST', body: { sura: 112, block: 0, bewertung: 'sicher' } });
  ok(wb, 'Wiederholung speichern');
  assert.equal(wb.daten.stufe, 1);
  assert.equal(wb.daten.faellig, wpCem.heute.find((a) => a.sura === 112).vorschau.sicher);
  const wpCem2 = (await cem('/api/wiederholung?zz=Europe/Vienna')).daten;
  assert.deepEqual(wpCem2.heute.map((a) => a.sura), [78]);
  assert.deepEqual(wpCem2.bald.map((a) => a.sura), [112]);
  for (const body of [{ sura: 999, block: 0, bewertung: 'sicher' }, { sura: '112', block: 0, bewertung: 'sicher' },
    { sura: 112, block: 1, bewertung: 'sicher' }, { sura: 112, block: -1, bewertung: 'sicher' }, { sura: 112, block: 0, bewertung: 'super' }]) {
    assert.equal((await cem('/api/wiederholung', { method: 'POST', body })).status, 400, JSON.stringify(body));
  }
  assert.equal((await gast('/api/wiederholung')).status, 401);
  assert.equal((await gast('/api/wiederholung', { method: 'POST', body: { sura: 1, block: 0, bewertung: 'sicher' } })).status, 401);
  assert.deepEqual((await bea('/api/wiederholung')).daten.heute.map((a) => a.sura), [67], 'Bea sieht nur ihren eigenen Plan');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM wiederholung WHERE user_id = ?').get(beaId).n, 0, 'Cems Bewertung landet nicht bei Bea');
  console.log('✓ Wiederholungsplan: nur eigene Verse, Bewertung, Eingaben geprüft');

  // ---------- Erinnerungen abbestellen ----------
  const aboBea = { endpoint: 'https://push.example.org/bea', keys: { p256dh: 'x', auth: 'y' } };
  ok(await bea('/api/push/abo', { method: 'POST', body: aboBea }), 'Bea abonniert');
  const aboZahl = () => db.prepare('SELECT COUNT(*) AS n FROM push_subs WHERE endpoint = ?').get(aboBea.endpoint).n;
  assert.equal((await gast('/api/push/abo', { method: 'DELETE', body: { endpoint: aboBea.endpoint } })).status, 401);
  ok(await cem('/api/push/abo', { method: 'DELETE', body: { endpoint: aboBea.endpoint } }), 'fremdes Abo: Antwort ok, aber nichts gelöscht');
  assert.equal(aboZahl(), 1, 'Cem kann Beas Abo nicht löschen');
  assert.equal((await bea('/api/push/abo', { method: 'DELETE', body: { endpoint: 42 } })).status, 400);
  ok(await bea('/api/push/abo', { method: 'DELETE', body: { endpoint: aboBea.endpoint } }), 'eigenes Abo löschen');
  assert.equal(aboZahl(), 0, 'Beas Abo ist weg');
  console.log('✓ Erinnerungen abbestellen: nur das eigene Abo');

  // ---------- WebSocket ----------
  const tA = await lehrerA('/api/termine', { method: 'POST', body: { titel: 'A-Unterricht', beginn: new Date(Date.now() + 60000).toISOString(), dauer: 30, schueler: [aliId] } });
  const lessonA = tA.daten.ids[0];
  const fremd = await ws(ali, { origin: 'https://boese.example' });
  assert.ok(await warteAuf(fremd, (m) => m.t === 'fehler'), 'fremde Herkunft');
  await pause(100);
  assert.ok([WebSocket.CLOSING, WebSocket.CLOSED].includes(fremd.readyState), 'Verbindung wird geschlossen');
  const ohne = await ws(gast);
  const fOhne = await warteAuf(ohne, (m) => m.t === 'fehler' && /melde dich an/.test(m.text));
  assert.ok(fOhne, 'ohne Anmeldung kein Raumzugang');
  // Ali darf nicht in den B-Raum
  const aliFalsch = await ws(ali, { origin: basis });
  aliFalsch.send(JSON.stringify({ t: 'join', lesson: lessonB }));
  assert.ok(await warteAuf(aliFalsch, (m) => m.t === 'fehler' && /Kein Zugang/.test(m.text)), 'fremder Raum');
  // Lehrer A darf nicht in den B-Raum
  const aFalsch = await ws(lehrerA, { origin: basis });
  aFalsch.send(JSON.stringify({ t: 'join', lesson: lessonB }));
  assert.ok(await warteAuf(aFalsch, (m) => m.t === 'fehler' && /Kein Zugang/.test(m.text)), 'Lehrer A nicht in B-Raum');
  // Gültiger Raum, ungültige Nachrichten werden verworfen
  const lehrerWs = await ws(lehrerA, { origin: basis });
  lehrerWs.send(JSON.stringify({ t: 'join', lesson: lessonA }));
  assert.ok(await warteAuf(lehrerWs, (m) => m.t === 'willkommen'));
  const aliWs = await ws(ali, { origin: basis });
  aliWs.send(JSON.stringify({ t: 'join', lesson: lessonA }));
  const willkommen = await warteAuf(aliWs, (m) => m.t === 'willkommen');
  assert.ok(willkommen);
  lehrerWs.send(JSON.stringify({ t: 'quran', sura: 999, ayah: 1 }));
  lehrerWs.send(JSON.stringify({ t: 'quran', sura: 1, ayah: 8 }));
  lehrerWs.send('kein json');
  lehrerWs.send(JSON.stringify({ t: 'chat', text: 'x'.repeat(1001) }));
  lehrerWs.send(JSON.stringify({ t: 'signal', to: willkommen.ich.id, data: { boese: true } }));
  aliWs.send(JSON.stringify({ t: 'quran', sura: 2, ayah: 1 })); // Schüler darf die Stelle nicht setzen
  await pause(200);
  assert.ok(!aliWs.nachrichten.some((m) => m.t === 'quran'), 'ungültige oder unberechtigte Quran-Nachrichten nicht verteilt');
  assert.ok(!aliWs.nachrichten.some((m) => m.t === 'chat' || m.t === 'signal'), 'ungültige Nachrichten verworfen');
  lehrerWs.send(JSON.stringify({ t: 'quran', sura: 67, ayah: 30 }));
  assert.ok(await warteAuf(aliWs, (m) => m.t === 'quran' && m.sura === 67 && m.ayah === 30), 'gültige Stelle kommt an');
  lehrerWs.send(JSON.stringify({ t: 'signal', to: willkommen.ich.id, data: { cand: { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host', sdpMid: '0', sdpMLineIndex: 0, extra: 'weg' } } }));
  const sig = await warteAuf(aliWs, (m) => m.t === 'signal');
  assert.ok(sig && !('extra' in sig.data.cand), 'Signal wird geprüft und bereinigt weitergereicht');
  for (let i = 0; i < 25; i++) aliWs.send(JSON.stringify({ t: 'chat', text: `Nachricht ${i}` }));
  await pause(300);
  assert.ok(lehrerWs.nachrichten.filter((m) => m.t === 'chat').length <= 20, 'Chat wird gebremst');
  // Kurze Unterbrechung: Status bleibt "anwesend"
  aliWs.close(); await pause(100);
  const aliWs2 = await ws(ali, { origin: basis });
  aliWs2.send(JSON.stringify({ t: 'join', lesson: lessonA }));
  assert.ok(await warteAuf(aliWs2, (m) => m.t === 'willkommen'));
  assert.equal(db.prepare('SELECT status FROM attendance WHERE lesson_id = ? AND student_id = ?').get(lessonA, aliId).status, 'anwesend', 'Wiederverbindung ändert den Status nicht');
  for (const s of [fremd, ohne, aliFalsch, aFalsch, lehrerWs, aliWs2]) s.close();
  console.log('✓ WebSocket: Herkunft, Zugang, Nachrichtenprüfung, Chat-Bremse, Wiederverbindung');

  // ---------- Datenexport und Kontolöschung ----------
  const ex = await cem('/api/konto/export');
  ok(ex, 'Export');
  assert.equal(ex.daten.konto.email, 'cem@test.at');
  assert.ok(!JSON.stringify(ex.daten).includes('pass_hash') && !JSON.stringify(ex.daten).includes(':'.repeat(0) + 'scrypt'), 'kein Passwort-Hash');
  assert.equal(ex.daten.lehrer.length, 2);
  assert.equal(ex.daten.wiederholung.length, 1, 'Wiederholungsplan im Export');
  assert.ok(!JSON.stringify(ex.daten).includes('privat B'), 'keine Daten anderer Schüler');
  assert.equal((await cem('/api/konto', { method: 'DELETE', body: { passwort: 'falsch' } })).status, 403);
  ok(await cem('/api/konto', { method: 'DELETE', body: { passwort: 'geheim123' } }), 'Konto löschen');
  assert.ok(!db.prepare('SELECT 1 FROM users WHERE id = ?').get(cemId));
  assert.ok(!db.prepare('SELECT 1 FROM wiederholung WHERE user_id = ?').get(cemId), 'wiederholung gelöscht');
  for (const t of ['teacher_students', 'hifz', 'sessions', 'lesson_students']) {
    const spalte = t === 'teacher_students' || t === 'hifz' || t === 'lesson_students' ? 'student_id' : 'user_id';
    assert.ok(!db.prepare(`SELECT 1 FROM ${t} WHERE ${spalte} = ?`).get(cemId), `${t} gelöscht`);
  }
  bremsenLoesen();
  assert.equal((await client()('/api/anmelden', { method: 'POST', body: { email: 'cem@test.at', passwort: 'geheim123' } })).status, 401);
  console.log('✓ Datenexport (nur eigene Daten) und Kontolöschung');

  // ---------- Terminserie über die Zeitumstellung ----------
  const serie = await lehrerA('/api/termine', { method: 'POST', body: { titel: 'Serie', beginn: '2027-03-21T16:00:00.000Z', dauer: 45, schueler: [aliId], wochen: 3, zeitzone: 'Europe/Vienna' } });
  ok(serie, 'Serie');
  const zeiten = serie.daten.ids.map((i) => db.prepare('SELECT starts_at FROM lessons WHERE id = ?').get(i).starts_at);
  const ortszeit = zeiten.map((z) => new Date(z).toLocaleTimeString('de-AT', { timeZone: 'Europe/Vienna', hour: '2-digit', minute: '2-digit' }));
  assert.deepEqual(ortszeit, ['17:00', '17:00', '17:00'], 'gleiche Ortszeit nach Beginn der Sommerzeit');
  assert.equal(zeiten[1], '2027-03-28T15:00:00.000Z');
  console.log('✓ Wöchentliche Serie behält die Ortszeit über die Zeitumstellung');

  server.close();
  fs.rmSync(ordner, { recursive: true, force: true });
  console.log('\nAlle Sicherheitstests bestanden.');
  process.exit(0);
})().catch((e) => { console.error('✗', e); process.exit(1); });
