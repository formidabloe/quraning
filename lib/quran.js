// Quran-Text: Arabisch (fest dabei) und deutsche Übersetzung (wird einmal importiert).
const path = require('node:path');
const fs = require('node:fs');
const { DATA_DIR } = require('./db');

const AR_FILE = path.join(__dirname, '..', 'data', 'quran-ar.json');
// Mitgeliefert: Bubenheim & Elyas. Eine hochgeladene Übersetzung (data/uebersetzung-de.json) hat Vorrang.
const DE_MITGELIEFERT = path.join(__dirname, '..', 'data', 'uebersetzung-bubenheim.json');
const DE_FILE = path.join(DATA_DIR, 'uebersetzung-de.json');

// Deutsche Bedeutung der Sure-Namen (allgemein übliche Übersetzungen)
const NAMEN_DE = [
  'Die Eröffnung', 'Die Kuh', 'Die Sippe Imrans', 'Die Frauen', 'Der Tisch', 'Das Vieh', 'Die Höhen',
  'Die Beute', 'Die Reue', 'Jona', 'Hud', 'Josef', 'Der Donner', 'Abraham', 'Al-Hidschr', 'Die Bienen',
  'Die Nachtreise', 'Die Höhle', 'Maria', 'Ta-Ha', 'Die Propheten', 'Die Pilgerfahrt', 'Die Gläubigen',
  'Das Licht', 'Die Unterscheidung', 'Die Dichter', 'Die Ameisen', 'Die Geschichten', 'Die Spinne',
  'Die Römer', 'Luqman', 'Die Niederwerfung', 'Die Verbündeten', 'Saba', 'Der Erschaffer', 'Ya-Sin',
  'Die sich Reihenden', 'Sad', 'Die Scharen', 'Der Vergebende', 'Ausführlich dargelegt', 'Die Beratung',
  'Der Goldschmuck', 'Der Rauch', 'Die Kniende', 'Die Sanddünen', 'Muhammad', 'Der Sieg', 'Die Gemächer',
  'Qaf', 'Die Aufwirbelnden', 'Der Berg', 'Der Stern', 'Der Mond', 'Der Allerbarmer', 'Das Ereignis',
  'Das Eisen', 'Die Streitende', 'Die Versammlung', 'Die Geprüfte', 'Die Reihe', 'Der Freitag',
  'Die Heuchler', 'Die Übervorteilung', 'Die Scheidung', 'Das Verbot', 'Die Herrschaft', 'Das Schreibrohr',
  'Die Unausweichliche', 'Die Aufstiegswege', 'Noah', 'Die Dschinn', 'Der Eingehüllte', 'Der Zugedeckte',
  'Die Auferstehung', 'Der Mensch', 'Die Entsandten', 'Die Kunde', 'Die Entreißenden', 'Er runzelte die Stirn',
  'Das Einhüllen', 'Das Zerbrechen', 'Die das Maß Verkürzenden', 'Das Zerreißen', 'Die Türme',
  'Der Nachtstern', 'Der Höchste', 'Die Überdeckende', 'Die Morgendämmerung', 'Die Stadt', 'Die Sonne',
  'Die Nacht', 'Der Vormittag', 'Das Weiten', 'Die Feige', 'Das Anhängsel', 'Die Bestimmung',
  'Der klare Beweis', 'Das Beben', 'Die Rennenden', 'Das Verhängnis', 'Die Vermehrung', 'Die Zeit',
  'Der Stichler', 'Der Elefant', 'Quraisch', 'Die Hilfeleistung', 'Die Fülle', 'Die Ungläubigen',
  'Die Hilfe', 'Die Palmfasern', 'Die Aufrichtigkeit', 'Das Frühlicht', 'Die Menschen',
];

const ar = JSON.parse(fs.readFileSync(AR_FILE, 'utf8'));
const SUREN = ar.map((s, i) => ({
  nr: s.id,
  name_ar: s.name,
  name_lat: s.transliteration,
  name_de: NAMEN_DE[i],
  ort: s.type === 'meccan' ? 'mekkanisch' : 'medinensisch',
  verse: s.total_verses,
}));
const VERSE_ANZAHL = SUREN.map((s) => s.verse);

// Prüfsummen der mitgelieferten Dateien (siehe docs/QURAN_CONTENT_SOURCES.md).
// Weicht eine Datei ab, startet die App trotzdem, meldet es aber deutlich im Log.
const PRUEFSUMMEN = {
  'quran-ar.json': 'd8a8adff387f60ce3ff7dbe3238dd9b27120bfe29d8fcb07ad2e89cad37cefd4',
  'uebersetzung-bubenheim.json': '73bc62c2f7c53dcfc2540d75d31be59d40560781d415cfb2d9e20f8c18d35707',
};
function pruefsumme(datei) {
  return require('node:crypto').createHash('sha256').update(fs.readFileSync(datei)).digest('hex');
}
function datenPruefen() {
  const ergebnis = {};
  for (const [name, soll] of Object.entries(PRUEFSUMMEN)) {
    try { ergebnis[name] = pruefsumme(path.join(__dirname, '..', 'data', name)) === soll; } catch { ergebnis[name] = false; }
  }
  return ergebnis;
}

// Eine Übersetzung wird nur verwendet, wenn sie vollständig ist und zur Verszählung passt.
function uebersetzungGueltig(d) {
  return !!d && typeof d.quelle === 'string' && Array.isArray(d.verse) && d.verse.length === 114
    && d.verse.every((l, i) => Array.isArray(l) && l.length === VERSE_ANZAHL[i] && l.every((t) => typeof t === 'string'));
}

let de = null; // { quelle, verse: [[...], ...] }
function ladeDeutsch() {
  de = null;
  for (const datei of [DE_FILE, DE_MITGELIEFERT]) {
    let d = null;
    try { d = JSON.parse(fs.readFileSync(datei, 'utf8')); } catch { continue; }
    if (uebersetzungGueltig(d)) { de = d; return; }
    console.error(`Übersetzung ${path.basename(datei)} ist unvollständig oder beschädigt und wird nicht verwendet.`);
  }
}
ladeDeutsch();

// ---------- Suche ----------
// Arabisch ohne Vokal- und Lesezeichen vergleichen, Alif-Formen vereinheitlichen
function normArabisch(t) {
  return t.normalize('NFC')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[ٱأإآٲٳ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ').trim();
}
const normDeutsch = (t) => t.toLowerCase().normalize('NFC');
let suchIndexAr = null;
function suche(q, max = 100) {
  q = String(q || '').trim();
  if (q.length < 2) return { treffer: [], gesamt: 0 };
  if (!suchIndexAr) suchIndexAr = ar.map((s) => s.verses.map((v) => normArabisch(v.text)));
  const arabisch = /[\u0600-\u06FF]/.test(q);
  const nq = arabisch ? normArabisch(q) : normDeutsch(q);
  const treffer = [];
  let gesamt = 0;
  for (let si = 0; si < 114; si++) {
    for (let ai = 0; ai < ar[si].verses.length; ai++) {
      const text = arabisch ? suchIndexAr[si][ai] : (de ? normDeutsch(de.verse[si][ai] || '') : '');
      if (!text.includes(nq)) continue;
      gesamt++;
      if (treffer.length < max) treffer.push({ sura: si + 1, ayah: ai + 1, ar: ar[si].verses[ai].text, de: de ? de.verse[si][ai] : null });
    }
  }
  return { treffer, gesamt, deutschDa: !!de };
}

function sure(nr) {
  const s = ar[nr - 1];
  if (!s) return null;
  const deVerse = de ? de.verse[nr - 1] : null;
  return {
    ...SUREN[nr - 1],
    uebersetzung: de ? de.quelle : null,
    verse: s.verses.map((v, i) => ({ nr: v.id, ar: v.text, de: deVerse ? deVerse[i] || '' : null })),
  };
}

// Liest eine Übersetzung ein. Erlaubte Formate:
//  1) Text, eine Zeile pro Vers: "Sure|Vers|Text" (Tanzil-Format; Zeilen mit # werden übersprungen)
//  2) JSON: [[Vers1, Vers2, ...], ...] (114 Listen) oder [{sura, aya, text}, ...]
function parseUebersetzung(inhalt) {
  const verse = VERSE_ANZAHL.map((n) => new Array(n).fill(null));
  const setze = (s, a, t) => {
    s = Number(s); a = Number(a);
    if (!(s >= 1 && s <= 114) || !(a >= 1 && a <= VERSE_ANZAHL[s - 1])) {
      throw new Error(`Ungültige Stelle: Sure ${s}, Vers ${a}`);
    }
    verse[s - 1][a - 1] = String(t).trim();
  };
  const text = inhalt.replace(/^﻿/, '').trim();
  if (text.startsWith('[') || text.startsWith('{')) {
    let j = JSON.parse(text);
    if (!Array.isArray(j) && Array.isArray(j.verse)) j = j.verse;
    if (Array.isArray(j) && Array.isArray(j[0])) {
      j.forEach((liste, si) => liste.forEach((t, ai) => setze(si + 1, ai + 1, t)));
    } else if (Array.isArray(j)) {
      j.forEach((o) => setze(o.sura ?? o.sure ?? o.chapter, o.aya ?? o.vers ?? o.verse, o.text));
    } else throw new Error('Unbekanntes JSON-Format');
  } else {
    for (const zeile of text.split(/\r?\n/)) {
      if (!zeile.trim() || zeile.startsWith('#')) continue;
      const teile = zeile.split('|');
      if (teile.length < 3) throw new Error(`Zeile nicht im Format Sure|Vers|Text: "${zeile.slice(0, 60)}"`);
      setze(teile[0], teile[1], teile.slice(2).join('|'));
    }
  }
  const fehlend = [];
  verse.forEach((l, si) => l.forEach((t, ai) => { if (t === null) fehlend.push(`${si + 1}:${ai + 1}`); }));
  return { verse, fehlend };
}

function speichereUebersetzung(inhalt, quelle) {
  const { verse, fehlend } = parseUebersetzung(inhalt);
  if (fehlend.length > 0) {
    throw new Error(`${fehlend.length} Verse fehlen, z. B. ${fehlend.slice(0, 5).join(', ')}. Es müssen alle 6236 Verse enthalten sein.`);
  }
  fs.writeFileSync(DE_FILE, JSON.stringify({ quelle, verse: verse.map((l) => l.map((t) => t || '')) }));
  ladeDeutsch();
  return { verse: 6236 };
}

// ---------- Mitgelieferte Übersetzung ----------
const STANDARD_QUELLE = 'Frank Bubenheim und Nadeem Elyas';

function uebersetzungZuruecksetzen() {
  try { fs.unlinkSync(DE_FILE); } catch {}
  ladeDeutsch();
}

function status() {
  return { arabisch: true, deutsch: de ? de.quelle : null, eigene: fs.existsSync(DE_FILE) };
}

module.exports = { SUREN, VERSE_ANZAHL, STANDARD_QUELLE, PRUEFSUMMEN, datenPruefen, uebersetzungGueltig, uebersetzungZuruecksetzen, suche, sure, speichereUebersetzung, parseUebersetzung, status };
