// Schneller Gesamttest: startet den Server mit einer leeren Test-Datenbank und spielt die
// wichtigsten Abläufe durch. Aufruf: npm test
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-test-'));
process.env.DATA_DIR = ordner;
process.env.PORT = '0';
process.env.ADMIN_EMAILS = 'admin@test.de';
const WebSocket = require('ws');
const { server } = require('../server');
const anw = require('../lib/anwesenheit');
const erinnerung = require('../lib/erinnerung');
const { db } = require('../lib/db');

let basis;
function client() {
  let cookie = '';
  const f = async (pfad, opt = {}) => {
    const r = await fetch(basis + pfad, {
      method: opt.method || 'GET',
      headers: { 'Content-Type': 'application/json', cookie },
      body: opt.body ? JSON.stringify(opt.body) : undefined,
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const text = await r.text();
    let daten; try { daten = JSON.parse(text); } catch { daten = text; }
    return { status: r.status, daten };
  };
  f.cookie = () => cookie;
  return f;
}
function raumBetreten(c, lessonId) {
  return new Promise((ok, fehler) => {
    const ws = new WebSocket(basis.replace('http', 'ws') + '/ws', { headers: { cookie: c.cookie() } });
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', lesson: lessonId })));
    ws.on('message', (m) => { const d = JSON.parse(m); if (d.t === 'willkommen') ok(ws); if (d.t === 'fehler') fehler(new Error(d.text)); });
    ws.on('error', fehler);
  });
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await new Promise((r) => server.listen(0, r));
  basis = `http://127.0.0.1:${server.address().port}`;
  const lehrer = client(), ali = client(), sara = client();

  // Registrieren
  let r = await lehrer('/api/registrieren', { method: 'POST', body: { name: 'Ustadh Yusuf', email: 'lehrer@test.de', passwort: 'geheim123', rolle: 'lehrer' } });
  assert.equal(r.status, 200);
  const code = (await lehrer('/api/ich')).daten.user.invite_code;
  assert.match(code, /^[A-Z2-9]{6}$/);
  r = await ali('/api/registrieren', { method: 'POST', body: { name: 'Ali', email: 'ali@test.de', passwort: 'geheim123', rolle: 'schueler', einladung: code } });
  assert.equal(r.status, 200);
  r = await sara('/api/registrieren', { method: 'POST', body: { name: 'Sara', email: 'sara@test.de', passwort: 'geheim123', rolle: 'schueler' } });
  assert.equal(r.status, 200);
  r = await sara('/api/lehrer/beitreten', { method: 'POST', body: { code } });
  assert.equal(r.daten.lehrer, 'Ustadh Yusuf');
  r = await ali('/api/registrieren', { method: 'POST', body: { name: 'X', email: 'ali@test.de', passwort: 'geheim123', rolle: 'schueler' } });
  assert.equal(r.status, 409, 'doppelte E-Mail');
  const schueler = (await lehrer('/api/schueler')).daten;
  assert.equal(schueler.length, 2);
  const aliId = schueler.find((s) => s.name === 'Ali').id, saraId = schueler.find((s) => s.name === 'Sara').id;
  console.log('✓ Registrierung, Lehrer-Code');

  // Termin, der gerade läuft (vor 12 Minuten begonnen → Ali kommt verspätet)
  const beginn = new Date(Date.now() - 12 * 60000).toISOString();
  r = await lehrer('/api/termine', { method: 'POST', body: { titel: 'Hifz-Klasse', beginn, dauer: 45, schueler: [aliId, saraId], wochen: 4 } });
  assert.equal(r.daten.ids.length, 4, 'wöchentliche Serie');
  const tid = r.daten.ids[0];
  assert.equal((await ali('/api/termine')).daten.length, 4);
  r = await ali('/api/termine', { method: 'POST', body: { titel: 'x', beginn, dauer: 30, schueler: [aliId] } });
  assert.equal(r.status, 403, 'Schüler darf keinen Termin anlegen');
  console.log('✓ Termine (Serie) erstellen');

  // Automatische Anwesenheit über den Raum
  const wsLehrer = await raumBetreten(lehrer, tid);
  const wsAli = await raumBetreten(ali, tid);
  await pause(100);
  let liste = (await lehrer(`/api/anwesenheit/${tid}`)).daten;
  const a = liste.find((s) => s.name === 'Ali');
  assert.equal(a.status, 'verspaetet');
  assert.equal(a.im_raum, true);
  assert.equal(liste.find((s) => s.name === 'Sara').status, 'offen');
  await assert.rejects(raumBetreten(sara, r.daten?.ids?.[3] ?? tid + 3), /öffnet/, 'Raum für spätere Termine noch zu');
  wsAli.close(); wsLehrer.close();
  await pause(150);
  // Termin beenden → Sara automatisch abwesend
  db.prepare("UPDATE lessons SET starts_at = ? WHERE id = ?").run(new Date(Date.now() - 2 * 3600000).toISOString(), tid);
  anw.beendeteAbschliessen();
  liste = (await lehrer(`/api/anwesenheit/${tid}`)).daten;
  assert.equal(liste.find((s) => s.name === 'Sara').status, 'abwesend');
  assert.equal(liste.find((s) => s.name === 'Ali').im_raum, false);
  r = await lehrer(`/api/anwesenheit/${tid}/${saraId}`, { method: 'PUT', body: { status: 'entschuldigt' } });
  assert.equal(r.status, 200);
  assert.equal((await lehrer('/api/anwesenheit')).daten.status[`${tid}:${saraId}`], 'entschuldigt');
  console.log('✓ Anwesenheit automatisch (verspätet, abwesend) und von Hand änderbar');

  // Hifz
  r = await lehrer('/api/hifz', { method: 'POST', body: { schueler: aliId, sura: 67, von: 1, bis: 10, art: 'neu', bewertung: 'Gut' } });
  assert.equal(r.status, 200);
  r = await lehrer('/api/hifz', { method: 'POST', body: { schueler: aliId, sura: 67, von: 1, bis: 99, art: 'neu' } });
  assert.equal(r.status, 400, 'Vers außerhalb der Sure');
  let h = (await ali(`/api/hifz/${aliId}`)).daten;
  assert.deepEqual([h.aktuell[0].sura, h.aktuell[0].ayah], [67, 11]);
  assert.equal(Math.round(h.fortschritt[67] * 30), 10);
  assert.equal((await sara(`/api/hifz/${aliId}`)).status, 404, 'fremder Hifz nicht sichtbar');
  // Selbst markiert
  r = await ali('/api/daten/gelernt', { method: 'PUT', body: { wert: { 112: [1, 2, 3, 4], 67: [11, 12] } } });
  assert.equal(r.status, 200);
  h = (await lehrer(`/api/hifz/${aliId}`)).daten;
  assert.equal(h.fortschritt[112], 1);
  assert.equal(Math.round(h.fortschritt[67] * 30), 12);
  assert.equal((await ali('/api/daten/gelernt', { method: 'PUT', body: { wert: { 112: [9] } } })).status, 400);
  console.log('✓ Hifz: Lehrer-Einträge, aktuelle Stelle, selbst markierte Verse');

  // Lesezeichen und Wiedergabeliste
  await ali('/api/daten/lesezeichen', { method: 'PUT', body: { wert: [{ sura: 2, ayah: 255, zeit: new Date().toISOString() }] } });
  assert.equal((await ali('/api/daten/lesezeichen')).daten.wert[0].ayah, 255);
  await ali('/api/daten/playlist', { method: 'PUT', body: { wert: [{ sura: 36, von: 1, bis: 83 }] } });
  assert.equal((await ali('/api/daten/playlist')).daten.wert.length, 1);
  assert.equal((await sara('/api/daten/lesezeichen')).daten.wert, null, 'Daten sind getrennt');
  console.log('✓ Lesezeichen und Wiedergabeliste');

  // Quran, Suche, Heute
  const fatiha = (await ali('/api/suren/1')).daten;
  assert.equal(fatiha.verse.length, 7);
  r = (await ali(`/api/suche?q=${encodeURIComponent('قل هو الله احد')}`)).daten;
  assert.equal(r.treffer[0].sura, 112);
  const heute = (await ali('/api/heute?zz=Europe/Berlin')).daten;
  assert.ok(heute.vers.ar && heute.dua.ar && heute.lernvers.sura === 67);
  console.log('✓ Quran, Suche, Vers und Bittgebet des Tages');

  // Mitgelieferte Übersetzung (Bubenheim & Elyas), ohne Internet
  const quran = require('../lib/quran');
  const fatihaDe = (await ali('/api/suren/1')).daten;
  assert.equal(fatihaDe.uebersetzung, 'Frank Bubenheim und Nadeem Elyas');
  assert.equal(fatihaDe.verse[0].de, 'Im Namen Allahs, des Allerbarmers, des Barmherzigen.');
  assert.equal((await ali('/api/suren/112')).daten.verse[0].de, 'Sag: Er ist Allah, ein Einer,');
  assert.ok((await ali(`/api/suche?q=${encodeURIComponent('Geduld')}`)).daten.gesamt > 10);
  console.log('✓ Bubenheim-Übersetzung ist in der App enthalten');

  // Andere Übersetzung von Hand einspielen (Testdaten im richtigen Format)
  const zeilen = quran.VERSE_ANZAHL.flatMap((n, si) => Array.from({ length: n }, (_, ai) => `${si + 1}|${ai + 1}|Testvers ${si + 1}:${ai + 1}`));
  assert.throws(() => quran.speichereUebersetzung(zeilen.slice(1).join('\n'), 'Test'), /fehlen/);
  quran.speichereUebersetzung(zeilen.join('\n'), 'Test');
  assert.equal((await ali('/api/suren/2')).daten.verse[254].de, 'Testvers 2:255');
  assert.equal((await ali('/api/suche?q=testvers 112:')).daten.gesamt, 4);
  assert.equal((await lehrer('/api/quran/uebersetzung', { method: 'DELETE' })).status, 403, 'Lehrer dürfen die globale Übersetzung nicht ändern');
  const admin = client();
  await admin('/api/registrieren', { method: 'POST', body: { name: 'Admin', email: 'admin@test.de', passwort: 'geheim123', rolle: 'schueler' } });
  assert.equal((await admin('/api/quran/uebersetzung', { method: 'DELETE' })).status, 200);
  assert.equal((await ali('/api/suren/112')).daten.verse[0].de, 'Sag: Er ist Allah, ein Einer,', 'zurück zu Bubenheim');
  console.log('✓ Übersetzung importieren und deutsch suchen');

  // Kalender-Abo und Erinnerungen
  const ich = (await ali('/api/ich')).daten.user;
  const ics = (await ali(ich.kalender)).daten;
  assert.match(ics, /BEGIN:VEVENT[\s\S]*TRIGGER:-PT15M/);
  r = await ali('/api/einstellungen', { method: 'PUT', body: { vers_zeit: '00:00', vers_art: 'hifz', zeitzone: 'Europe/Berlin' } });
  assert.equal(r.status, 200);
  r = await lehrer('/api/termine', { method: 'POST', body: { titel: 'Gleich', beginn: new Date(Date.now() + 10 * 60000).toISOString(), dauer: 30, schueler: [aliId] } });
  await erinnerung.pruefen();
  assert.ok(db.prepare("SELECT 1 FROM reminders_sent WHERE lesson_id = ? AND kind = '15min'").get(r.daten.ids[0]), '15-Minuten-Erinnerung');
  assert.ok(db.prepare("SELECT vers_gesendet FROM users WHERE id = ?").get(aliId).vers_gesendet, 'täglicher Vers wurde verschickt');
  console.log('✓ Kalender-Abo (ICS) und Erinnerungen');

  server.close();
  fs.rmSync(ordner, { recursive: true, force: true });
  console.log('\nAlle Tests bestanden.');
  process.exit(0);
})().catch((e) => { console.error('✗', e); process.exit(1); });
