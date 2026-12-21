// Tests für den Wiederholungsplan (lib/wiederholung.js): Abschnitte, Stufen, Datumsrechnung, Tagesliste.
// Aufruf: npm run test:wiederholung (läuft auch in npm test mit)
const assert = require('node:assert/strict');
const w = require('../lib/wiederholung');

// Abschnitte: feste Blöcke zu 10 Versen, nur gelernte Verse zählen
const ab = w.abschnitte({ 67: new Set([1, 2, 3, 11, 12, 30]), 112: [1, 2, 3, 4] });
assert.deepEqual(ab.map((a) => [a.sura, a.block, a.von, a.bis, a.anzahl]), [
  [67, 0, 1, 3, 3], [67, 1, 11, 12, 2], [67, 2, 30, 30, 1], [112, 0, 1, 4, 4],
]);
assert.deepEqual(w.abschnitte({}), []);
console.log('✓ Abschnitte: feste Blöcke, nur gelernte Verse');

// Stufen: sicher → länger, unsicher → kürzer, vergessen → wieder ab morgen
assert.equal(w.naechsteStufe(0, 'sicher'), 1);
assert.equal(w.naechsteStufe(6, 'sicher'), 6, 'höchste Stufe bleibt');
assert.equal(w.naechsteStufe(3, 'unsicher'), 2);
assert.equal(w.naechsteStufe(0, 'unsicher'), 0);
assert.equal(w.naechsteStufe(5, 'vergessen'), 0);
assert.deepEqual(w.INTERVALLE, [1, 2, 4, 7, 14, 30, 60]);
console.log('✓ Stufen und Abstände');

// Datumsrechnung über Monats-, Jahres- und Zeitumstellungsgrenzen
assert.equal(w.plusTage('2026-12-30', 2), '2027-01-01');
assert.equal(w.plusTage('2027-03-27', 1), '2027-03-28');
assert.equal(w.plusTage('2027-03-28', 1), '2027-03-29');
assert.equal(w.plusTage('2028-02-28', 1), '2028-02-29', 'Schaltjahr');
assert.deepEqual(w.bewerten(2, 'sicher', '2026-12-11'), { stufe: 3, faellig: '2026-12-18' });
assert.deepEqual(w.bewerten(undefined, 'vergessen', '2026-12-11'), { stufe: 0, faellig: '2026-12-12' });
assert.deepEqual(w.vorschau(1, '2026-12-11'), { sicher: '2026-12-15', unsicher: '2026-12-12', vergessen: '2026-12-12' });
console.log('✓ Datumsrechnung und Vorschau');

// Plan: neue Abschnitte sind heute fällig, Reihenfolge nach Fälligkeit, Tageslimit, „bald“ in 7 Tagen
const heute = '2026-12-11';
const liste = w.abschnitte({ 1: [1, 2, 3, 4, 5, 6, 7], 67: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 112: [1, 2, 3, 4], 113: [1, 2, 3, 4, 5] });
const p = w.plan(liste, {
  '67:0': { stufe: 2, faellig: '2026-12-09', zuletzt: '2026-12-05T10:00:00Z' }, // überfällig → zuerst
  '112:0': { stufe: 3, faellig: '2026-12-14', zuletzt: '2026-12-07T10:00:00Z' }, // bald
  '113:0': { stufe: 6, faellig: '2027-01-30', zuletzt: '2026-12-01T10:00:00Z' }, // später
}, heute);
assert.deepEqual(p.heute.map((a) => `${a.sura}:${a.block}`), ['67:0', '1:0']);
assert.equal(p.heute[1].neu, true);
assert.deepEqual(p.heute[0].vorschau, { sicher: '2026-12-18', unsicher: '2026-12-13', vergessen: '2026-12-12' });
assert.deepEqual(p.bald.map((a) => `${a.sura}:${a.faellig}`), ['112:2026-12-14']);
assert.equal(p.naechstes, '2026-12-14');
assert.equal(p.gesamt, 4);
assert.equal(p.weitere, 0);
const viele = w.abschnitte({ 2: Array.from({ length: 150 }, (_, i) => i + 1) });
const pv = w.plan(viele, {}, heute);
assert.equal(pv.heute.length, w.PRO_TAG);
assert.equal(pv.weitere, 15 - w.PRO_TAG);
assert.equal(w.plan([], {}, heute).naechstes, null);
console.log('✓ Tagesplan: Reihenfolge, Tageslimit, demnächst');

console.log('\nAlle Wiederholungstests bestanden.');
