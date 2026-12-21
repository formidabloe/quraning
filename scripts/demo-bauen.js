// Baut eine Vorführ-Version (Demo) der App als statische Dateien, z. B. für GitHub Pages.
//   npm run demo:bauen            → Ordner demo-build/
//   node scripts/demo-bauen.js ZIEL
//
// So funktioniert es:
// 1. Die echte App startet mit einer leeren Datenbank in einem Temp-Ordner und bekommt erfundene Beispieldaten
//    (Namen, Termine, Hifz). Echte Nutzerdaten werden nie gelesen.
// 2. Alle Antworten, die die Oberfläche braucht, werden je Rolle (Lehrerin, Schüler, ohne Anmeldung) als JSON gespeichert.
// 3. public/ wird kopiert, Pfade werden relativ gemacht, demo.js kommt dazu. demo.js beantwortet im Browser
//    die Anfragen an /api aus diesen Dateien. Nichts wird an einen Server geschickt oder dort gespeichert.
// Online-Unterricht (Video) und Push-Nachrichten brauchen den echten Server und gehen in der Demo nicht.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const WURZEL = path.join(__dirname, '..');
const ZIEL = path.resolve(process.argv[2] || path.join(WURZEL, 'demo-build'));
const ZZ = 'Europe/Vienna';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'quraning-demo-'));
process.env.ADMIN_EMAILS = 'amina@example.com';
process.env.LEHRER_CODE = 'DEMO-CODE';
process.env.LEHRER_REGISTRIERUNG = 'freischaltung';
const { server, BREMSEN } = require('../server');
const { db } = require('../lib/db');

const ROLLEN = {
  lehrerin: { email: 'amina@example.com' },
  schueler: { email: 'yusuf@example.com' },
};

async function beispieldaten(basis) {
  const client = () => {
    let cookie = '';
    const f = async (p, o = {}) => {
      const r = await fetch(basis + p, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', cookie, Origin: basis, 'User-Agent': 'Demo' }, body: o.body && JSON.stringify(o.body) });
      const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
      const j = await r.json();
      if (!r.ok) throw new Error(`${p}: ${r.status} ${JSON.stringify(j)}`);
      return j;
    };
    f.cookie = () => cookie;
    return f;
  };
  const bremsenLoesen = () => { for (const b of BREMSEN || []) b?.zuruecksetzen?.(); };
  const id = (mail) => db.prepare('SELECT id FROM users WHERE email = ?').get(mail).id;
  const reg = async (c, name, email, rolle, extra = {}) => { bremsenLoesen(); await c('/api/registrieren', { method: 'POST', body: { name, email, passwort: 'demo-passwort-123', rolle, ...extra } }); };

  // Lehrerinnen (Amina ist auch Administratorin), eine wartet auf Freischaltung
  const amina = client(); await reg(amina, 'Amina Hodžić', 'amina@example.com', 'lehrer', { lehrer_code: 'DEMO-CODE' });
  const selma = client(); await reg(selma, 'Selma Mujić', 'selma@example.com', 'lehrer', { lehrer_code: 'DEMO-CODE' });
  await reg(client(), 'Hatice Yılmaz', 'hatice@example.com', 'lehrer');
  const codeA = (await amina('/api/ich')).user.invite_code, codeS = (await selma('/api/ich')).user.invite_code;

  // Schülerinnen und Schüler
  const yusuf = client(); await reg(yusuf, 'Yusuf Demir', 'yusuf@example.com', 'schueler', { einladung: codeA });
  await reg(client(), 'Lea Sadiković', 'lea@example.com', 'schueler', { einladung: codeA });
  await reg(client(), 'Emir Kovačević', 'emir@example.com', 'schueler', { einladung: codeA });
  await reg(client(), 'Mariam Begić', 'mariam@example.com', 'schueler', { einladung: codeS });
  await reg(client(), 'Omar Hasanović', 'omar@example.com', 'schueler', { einladung: codeS });
  await reg(client(), 'Zeynep Arslan', 'zeynep@example.com', 'schueler');
  const [iA, iS, iY, iL, iE, iM, iO] = ['amina', 'selma', 'yusuf', 'lea', 'emir', 'mariam', 'omar'].map((n) => id(`${n}@example.com`));

  // Kommende Termine (wöchentlich), der nächste in 90 Minuten
  const beginn = new Date(Date.now() + 90 * 60000); beginn.setMinutes(Math.ceil(beginn.getMinutes() / 15) * 15, 0, 0);
  await amina('/api/termine', { method: 'POST', body: { titel: 'Hifz: Sure Al-Mulk', beginn: beginn.toISOString(), dauer: 45, schueler: [iY, iL, iE], wochen: 4, zeitzone: ZZ } });
  const spaeter = new Date(beginn.getTime() + 2 * 86400000 + 60 * 60000);
  await selma('/api/termine', { method: 'POST', body: { titel: 'Tajwid-Gruppe', beginn: spaeter.toISOString(), dauer: 60, schueler: [iM, iO], wochen: 4, zeitzone: ZZ } });

  // Vergangene Termine mit Anwesenheit
  let n = 0;
  const termin = (lehrer, tageHer, titel, abgesagt, status) => {
    const t = new Date(beginn.getTime() - tageHer * 86400000);
    const lid = db.prepare('INSERT INTO lessons (teacher_id, title, starts_at, duration_min, room, cancelled, closed) VALUES (?, ?, ?, 45, ?, ?, 1)')
      .run(lehrer, titel, t.toISOString(), `demo-${n++}`, abgesagt ? 1 : 0).lastInsertRowid;
    for (const [sid, st] of Object.entries(status)) {
      db.prepare('INSERT INTO lesson_students (lesson_id, student_id) VALUES (?, ?)').run(lid, sid);
      if (!abgesagt) db.prepare('INSERT INTO attendance (lesson_id, student_id, status) VALUES (?, ?, ?)').run(lid, sid, st);
    }
  };
  termin(iA, 28, 'Hifz: Sure An-Naba', false, { [iY]: 'anwesend', [iL]: 'anwesend', [iE]: 'anwesend' });
  termin(iA, 21, 'Hifz: Sure An-Naba', true, { [iY]: '', [iL]: '', [iE]: '' });
  termin(iA, 14, 'Hifz: Sure Al-Mulk', false, { [iY]: 'verspaetet', [iL]: 'abwesend', [iE]: 'anwesend' });
  termin(iA, 7, 'Hifz: Sure Al-Mulk', false, { [iY]: 'anwesend', [iL]: 'abwesend', [iE]: 'entschuldigt' });
  termin(iS, 19, 'Tajwid-Gruppe', false, { [iM]: 'anwesend', [iO]: 'entschuldigt' });

  // Hifz-Einträge der Lehrerinnen
  const hifz = (c, sid, sura, von, bis, art, bewertung, notiz) => c('/api/hifz', { method: 'POST', body: { schueler: sid, sura, von, bis, art, bewertung, notiz } });
  await hifz(amina, iY, 78, 1, 20, 'neu', 'Gut');
  await hifz(amina, iY, 78, 21, 40, 'neu', 'Sehr gut');
  await hifz(amina, iY, 78, 1, 40, 'wiederholung', 'Sehr gut', 'Madd in Vers 4 noch üben');
  await hifz(amina, iY, 67, 1, 12, 'neu', 'Gut');
  await hifz(amina, iE, 112, 1, 4, 'neu', 'Sehr gut');
  await hifz(amina, iE, 113, 1, 5, 'neu', 'Gut');
  await amina('/api/hifz-aktuell', { method: 'PUT', body: { schueler: iL, sura: 114, vers: 1 } });
  await hifz(selma, iM, 36, 1, 11, 'neu', 'Gut');

  // Was Yusuf selbst abgehakt hat, Lesezeichen, Wiedergabeliste
  const alle = (k) => Array.from({ length: k }, (_, i) => i + 1);
  await yusuf('/api/daten/gelernt', { method: 'PUT', body: { wert: { 1: alle(7), 112: alle(4), 113: alle(5), 114: alle(6), 78: alle(40), 67: alle(12) } } });
  await yusuf('/api/daten/lesezeichen', { method: 'PUT', body: { wert: [{ sura: 2, ayah: 255, zeit: new Date().toISOString() }, { sura: 18, ayah: 10, zeit: new Date().toISOString() }] } });
  await yusuf('/api/daten/playlist', { method: 'PUT', body: { wert: [{ sura: 67, von: 1, bis: 12 }, { sura: 78, von: 1, bis: 40 }] } }).catch(() => {});

  // Wiederholungsplan: eine überfällig, eine heute, zwei demnächst
  const tag = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return d.toISOString().slice(0, 10); };
  const w = db.prepare('INSERT INTO wiederholung (user_id, sura, block, stufe, faellig, zuletzt, bewertung) VALUES (?, ?, ?, ?, ?, ?, ?)');
  w.run(iY, 1, 0, 3, tag(-2), new Date().toISOString(), 'sicher');
  w.run(iY, 112, 0, 2, tag(0), new Date().toISOString(), 'sicher');
  w.run(iY, 113, 0, 2, tag(2), new Date().toISOString(), 'sicher');
  w.run(iY, 114, 0, 4, tag(5), new Date().toISOString(), 'unsicher');

  return { lehrerin: amina, schueler: yusuf, gast: client(), ids: { iY } };
}

// ---------- Antworten aufzeichnen ----------
async function aufzeichnen(c, rolle) {
  const antworten = {};
  const holen = async (pfad, schluessel = pfad) => {
    try { antworten[schluessel] = { s: 200, b: await c(pfad) }; } catch (e) {
      const m = /: (\d{3}) (.*)$/s.exec(e.message);
      antworten[schluessel] = { s: m ? Number(m[1]) : 500, b: m ? JSON.parse(m[2]) : { fehler: 'Fehler' } };
    }
  };
  await holen('/api/ich');
  if (rolle === 'gast') return antworten;
  const ich = antworten['/api/ich'].b.user;
  for (const p of ['/api/quran/status', '/api/bittgebete', '/api/einstellungen', '/api/daten/lesezeichen', '/api/daten/playlist',
    '/api/daten/gelernt', '/api/konto/sitzungen', '/api/meine-lehrer', '/api/termine', '/api/termine?zeit=vergangen']) await holen(p);
  await holen(`/api/heute?zz=${ZZ}`, '/api/heute');
  await holen(`/api/wiederholung?zz=${ZZ}`, '/api/wiederholung');
  const termine = [...antworten['/api/termine'].b, ...antworten['/api/termine?zeit=vergangen'].b];
  for (const t of termine) await holen(`/api/termine/${t.id}`);
  if (ich.role === 'lehrer') {
    for (const p of ['/api/schueler', '/api/anwesenheit']) await holen(p);
    for (const t of termine) await holen(`/api/anwesenheit/${t.id}`);
    for (const s of antworten['/api/schueler'].b) await holen(`/api/hifz/${s.id}`);
  } else await holen(`/api/hifz/${ich.id}`);
  if (ich.is_admin) for (const p of ['/api/admin/lehrer', '/api/admin/lehrer?status=wartend', '/api/admin/uebersicht']) await holen(p);
  return antworten;
}

// ---------- Statische Dateien ----------
function ersetzen(text, alt, neu, datei) {
  if (!text.includes(alt)) throw new Error(`demo-bauen: „${alt}“ nicht gefunden in ${datei}. Hat sich die App geändert?`);
  return text.split(alt).join(neu);
}
function statischKopieren() {
  fs.rmSync(ZIEL, { recursive: true, force: true });
  fs.mkdirSync(path.join(ZIEL, 'demo-daten', 'suren'), { recursive: true });
  const pub = path.join(WURZEL, 'public');
  for (const f of fs.readdirSync(pub)) if (f !== 'sw.js') fs.copyFileSync(path.join(pub, f), path.join(ZIEL, f));
  const lesen = (f) => fs.readFileSync(path.join(ZIEL, f), 'utf8');
  const schreiben = (f, t) => fs.writeFileSync(path.join(ZIEL, f), t);

  let html = lesen('index.html');
  html = html.replace(/(href|src)="\//g, '$1="./');
  html = ersetzen(html, '<script src="./thema.js"></script>', '<script src="./thema.js"></script>\n  <script src="./demo.js"></script>\n  <link rel="stylesheet" href="./demo.css">', 'index.html');
  html = ersetzen(html, '<title>Quraning</title>', '<title>Quraning – Demo</title>\n  <meta name="robots" content="noindex">', 'index.html');
  schreiben('index.html', html);

  schreiben('style.css', lesen('style.css').replace(/url\('\/(schrift[^']*)'\)/g, "url('$1')"));
  const m = JSON.parse(lesen('manifest.json'));
  m.name = 'Quraning – Demo'; m.start_url = './'; m.scope = './';
  for (const i of m.icons) i.src = i.src.replace(/^\//, '');
  schreiben('manifest.json', JSON.stringify(m, null, 2));

  let app = lesen('app.js');
  app = ersetzen(app, "navigator.serviceWorker.register('/sw.js')", "Promise.reject(new Error('Demo ohne Service Worker'))", 'app.js');
  app = ersetzen(app, "history.replaceState(null, '', '/' + ziel)", "history.replaceState(null, '', location.pathname + ziel)", 'app.js');
  app = ersetzen(app, "history.replaceState(null, '', `/${location.hash}`)", "history.replaceState(null, '', location.pathname + location.hash)", 'app.js');
  app = ersetzen(app, '${location.origin}/?lehrer=', '${location.origin}${location.pathname}?lehrer=', 'app.js');
  schreiben('app.js', app);
  let extras = lesen('extras.js');
  extras = ersetzen(extras, "fetch('/rezitatoren.json')", "fetch('rezitatoren.json')", 'extras.js');
  extras = ersetzen(extras, "src: '/icon-512.png'", "src: 'icon-512.png'", 'extras.js');
  schreiben('extras.js', extras);

  for (const f of ['demo.js', 'demo.css']) fs.copyFileSync(path.join(__dirname, 'demo', f), path.join(ZIEL, f));
  const schrift = (paket, datei, ordner) => {
    fs.mkdirSync(path.join(ZIEL, ordner), { recursive: true });
    fs.copyFileSync(path.join(WURZEL, 'node_modules', '@fontsource', paket, 'files', datei), path.join(ZIEL, ordner, datei));
  };
  schrift('amiri-quran', 'amiri-quran-arabic-400-normal.woff2', 'schrift');
  schrift('amiri', 'amiri-latin-400-normal.woff2', 'schrift-amiri');
  schrift('amiri', 'amiri-latin-700-normal.woff2', 'schrift-amiri');
  fs.writeFileSync(path.join(ZIEL, '.nojekyll'), '');
}

async function main() {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const basis = `http://localhost:${server.address().port}`;
  try {
    const c = await beispieldaten(basis);
    statischKopieren();
    const aufgenommen = new Date().toISOString();
    const rollen = {};
    for (const rolle of ['gast', 'lehrerin', 'schueler']) {
      rollen[rolle] = await aufzeichnen(c[rolle], rolle);
      fs.writeFileSync(path.join(ZIEL, 'demo-daten', `${rolle}.json`), JSON.stringify(rollen[rolle]));
    }
    // Quran-Text und Übersetzung: für alle gleich, je Sure eine Datei
    fs.writeFileSync(path.join(ZIEL, 'demo-daten', 'suren.json'), JSON.stringify(await c.schueler('/api/suren')));
    for (let nr = 1; nr <= 114; nr++) fs.writeFileSync(path.join(ZIEL, 'demo-daten', 'suren', `${nr}.json`), JSON.stringify(await c.schueler(`/api/suren/${nr}`)));
    fs.writeFileSync(path.join(ZIEL, 'demo-daten', 'info.json'), JSON.stringify({ aufgenommen, zeitzone: ZZ, rollen: Object.fromEntries(Object.entries(ROLLEN).map(([k, v]) => [k, v.email])) }));
    const anzahl = Object.values(rollen).reduce((s, r) => s + Object.keys(r).length, 0);
    console.log(`Demo gebaut: ${ZIEL} (${anzahl} Antworten, 114 Suren)`);
  } finally {
    server.close();
    fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
