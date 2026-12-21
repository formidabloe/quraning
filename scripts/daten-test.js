// Integritätstest für den Quran-Text und die mitgelieferte Übersetzung.
// Prüft Struktur, Verszahlen, Prüfsummen und dass die App den Text unverändert ausliefert.
// Aufruf: npm run test:daten
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'quraning-daten-'));
const DATEN = path.join(__dirname, '..', 'data');
const sha = (d) => crypto.createHash('sha256').update(fs.readFileSync(path.join(DATEN, d))).digest('hex');

// Verszahlen nach der Kufi-Zählung (Hafs), 6236 Verse.
const KUFI = [7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
  112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37,
  35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28,
  28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8,
  8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6];

function test(name, f) {
  try { f(); console.log('✓ ' + name); } catch (e) { console.error('✗ ' + name); throw e; }
}

const quran = require('../lib/quran');
const ar = JSON.parse(fs.readFileSync(path.join(DATEN, 'quran-ar.json'), 'utf8'));
const de = JSON.parse(fs.readFileSync(path.join(DATEN, 'uebersetzung-bubenheim.json'), 'utf8'));

test('Prüfsummen der mitgelieferten Dateien stimmen', () => {
  for (const [datei, soll] of Object.entries(quran.PRUEFSUMMEN)) assert.equal(sha(datei), soll, datei);
  assert.deepEqual(Object.values(quran.datenPruefen()), [true, true]);
});

test('Arabischer Text: 114 Suren, 6236 Verse, Kufi-Zählung', () => {
  assert.equal(KUFI.length, 114);
  assert.equal(KUFI.reduce((a, b) => a + b), 6236);
  assert.equal(ar.length, 114);
  ar.forEach((s, i) => {
    assert.equal(s.id, i + 1);
    assert.equal(s.total_verses, KUFI[i], `Sure ${i + 1}: Anzahl`);
    assert.equal(s.verses.length, KUFI[i], `Sure ${i + 1}: Verse`);
    s.verses.forEach((v, j) => assert.equal(v.id, j + 1, `${i + 1}:${j + 1} Nummer`));
  });
  assert.deepEqual(quran.VERSE_ANZAHL, KUFI);
});

test('Arabischer Text: kein Vers leer, keine lateinischen Zeichen oder Markup', () => {
  for (const s of ar) {
    for (const v of s.verses) {
      const ort = `${s.id}:${v.id}`;
      assert.equal(typeof v.text, 'string', ort);
      assert.ok(v.text.trim().length > 0, `${ort} leer`);
      assert.ok(!/[A-Za-z<>{}]/.test(v.text), `${ort} enthält fremde Zeichen`);
      assert.ok(/[؀-ۿ]/.test(v.text), `${ort} ohne arabische Schrift`);
    }
  }
});

test('Basmala: nur als 1:1 im Text, nicht am Anfang anderer Suren', () => {
  // Vergleich ohne Vokal- und Lesezeichen (Reihenfolge von Schadda/Vokal ist im Datensatz uneinheitlich)
  const ohneZeichen = (t) => t.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/ٱ/g, 'ا');
  const basmala = 'بسم الله الرحمن الرحيم';
  assert.equal(ohneZeichen(ar[0].verses[0].text), basmala);
  for (const s of ar.slice(1)) assert.ok(!ohneZeichen(s.verses[0].text).startsWith('بسم الله'), `Sure ${s.id} beginnt mit Basmala`);
  // 27:30 enthält die Basmala als Teil des Verses
  assert.ok(ohneZeichen(ar[26].verses[29].text).includes(basmala), '27:30');
});

test('Übersetzung: vollständig, passend zur Verszählung, ohne Markup', () => {
  assert.equal(de.quelle, quran.STANDARD_QUELLE);
  assert.equal(de.verse.length, 114);
  de.verse.forEach((l, i) => {
    assert.equal(l.length, KUFI[i], `Sure ${i + 1}: Übersetzung`);
    l.forEach((t, j) => {
      assert.ok(typeof t === 'string' && t.trim().length > 0, `${i + 1}:${j + 1} leer`);
      assert.ok(!/<[a-z/]/i.test(t), `${i + 1}:${j + 1} enthält HTML`);
    });
  });
  assert.ok(quran.uebersetzungGueltig(de));
});

test('Die App liefert Text und Übersetzung unverändert aus', () => {
  for (let nr = 1; nr <= 114; nr++) {
    const s = quran.sure(nr);
    assert.equal(s.verse.length, KUFI[nr - 1]);
    assert.equal(s.uebersetzung, quran.STANDARD_QUELLE);
    s.verse.forEach((v, j) => {
      assert.equal(v.ar, ar[nr - 1].verses[j].text, `${nr}:${j + 1} arabisch`);
      assert.equal(v.de, de.verse[nr - 1][j], `${nr}:${j + 1} deutsch`);
    });
  }
  assert.equal(quran.sure(0), null);
  assert.equal(quran.sure(115), null);
});

test('Unvollständige Übersetzung wird abgelehnt', () => {
  const zeilen = [];
  for (let s = 1; s <= 114; s++) for (let a = 1; a <= KUFI[s - 1]; a++) zeilen.push(`${s}|${a}|Text ${s}:${a}`);
  assert.throws(() => quran.speichereUebersetzung(zeilen.slice(1).join('\n'), 'Test'), /1 Verse fehlen/);
  assert.equal(quran.status().eigene, false, 'nichts gespeichert');
  assert.equal(quran.uebersetzungGueltig({ quelle: 'x', verse: de.verse.slice(1) }), false);
  assert.equal(quran.uebersetzungGueltig({ quelle: 'x', verse: de.verse.map((l, i) => (i === 1 ? l.slice(1) : l)) }), false);
});

test('Beschädigte hochgeladene Übersetzung verdrängt die Standardübersetzung nicht', () => {
  const fehler = console.error;
  for (const inhalt of [JSON.stringify({ quelle: 'Kaputt', verse: [['nur ein Vers']] }), '{kein json']) {
    fs.writeFileSync(path.join(process.env.DATA_DIR, 'uebersetzung-de.json'), inhalt);
    delete require.cache[require.resolve('../lib/quran')];
    console.error = () => {};
    let q2;
    try { q2 = require('../lib/quran'); } finally { console.error = fehler; }
    assert.equal(q2.status().deutsch, quran.STANDARD_QUELLE);
    assert.equal(q2.sure(1).verse[1].de, de.verse[0][1]);
  }
});

fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log('\nAlle Datentests bestanden.');
