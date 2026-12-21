// Wiederholungsplan für gelernte Verse (verteilte Wiederholung in wachsenden Abständen).
// Ein Abschnitt ist ein fester Block von 10 Versen einer Sure (1–10, 11–20, …). Feste Blöcke halten den
// Fortschritt stabil, auch wenn später weitere Verse dazukommen. Angezeigt werden nur die gelernten Verse des Blocks.
// Reine Funktionen ohne Datenbank, damit sie sich einfach testen lassen.

const BLOCK = 10;
// Abstand in Tagen je Stufe: Stufe 0 = morgen wieder, Stufe 6 = in zwei Monaten
const INTERVALLE = [1, 2, 4, 7, 14, 30, 60];
const BEWERTUNGEN = ['sicher', 'unsicher', 'vergessen'];
const PRO_TAG = 10; // höchstens so viele Abschnitte pro Tag vorschlagen

// gelernt: { sura: Iterable<ayah> } → [{ sura, block, von, bis, anzahl }]
function abschnitte(gelernt) {
  const liste = [];
  for (const [s, verse] of Object.entries(gelernt)) {
    const bloecke = new Map();
    for (const a of verse) {
      const b = Math.floor((a - 1) / BLOCK);
      const x = bloecke.get(b) || { sura: Number(s), block: b, von: a, bis: a, anzahl: 0 };
      x.von = Math.min(x.von, a); x.bis = Math.max(x.bis, a); x.anzahl++;
      bloecke.set(b, x);
    }
    liste.push(...bloecke.values());
  }
  return liste.sort((a, b) => a.sura - b.sura || a.block - b.block);
}

function naechsteStufe(stufe, bewertung) {
  if (bewertung === 'sicher') return Math.min(stufe + 1, INTERVALLE.length - 1);
  if (bewertung === 'unsicher') return Math.max(stufe - 1, 0);
  return 0; // vergessen
}

// Datum als JJJJ-MM-TT, Tage addieren ohne Zeitzonenfehler (Rechnung in UTC auf reinen Daten)
function plusTage(datum, tage) {
  const d = new Date(`${datum}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

// Ergebnis einer Bewertung: neue Stufe und nächstes Fälligkeitsdatum
function bewerten(stufe, bewertung, heute) {
  const neu = naechsteStufe(stufe ?? 0, bewertung);
  return { stufe: neu, faellig: plusTage(heute, INTERVALLE[neu]) };
}

// Vorschau für die Knöpfe: Wann käme der Abschnitt nach jeder Bewertung wieder?
function vorschau(stufe, heute) {
  return Object.fromEntries(BEWERTUNGEN.map((b) => [b, bewerten(stufe, b, heute).faellig]));
}

// abschnitte + gespeicherter Zustand ({ 'sura:block': { stufe, faellig, zuletzt } }) → Plan für heute
function plan(liste, zustand, heute) {
  const alle = liste.map((a) => {
    const z = zustand[`${a.sura}:${a.block}`];
    // Noch nie wiederholt: ab heute fällig (Stufe 0)
    return { ...a, stufe: z?.stufe ?? 0, faellig: z?.faellig ?? heute, zuletzt: z?.zuletzt ?? null, neu: !z };
  });
  const faellig = alle.filter((a) => a.faellig <= heute)
    .sort((a, b) => a.faellig.localeCompare(b.faellig) || a.sura - b.sura || a.block - b.block);
  const bald = alle.filter((a) => a.faellig > heute && a.faellig <= plusTage(heute, 7))
    .sort((a, b) => a.faellig.localeCompare(b.faellig) || a.sura - b.sura || a.block - b.block);
  const heuteListe = faellig.slice(0, PRO_TAG).map((a) => ({ ...a, vorschau: vorschau(a.stufe, heute) }));
  const naechstes = alle.filter((a) => a.faellig > heute).map((a) => a.faellig).sort()[0] || null;
  return { heute: heuteListe, weitere: faellig.length - heuteListe.length, bald, naechstes, gesamt: alle.length };
}

module.exports = { BLOCK, INTERVALLE, BEWERTUNGEN, PRO_TAG, abschnitte, naechsteStufe, plusTage, bewerten, vorschau, plan };
