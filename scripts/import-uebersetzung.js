// Spielt eine deutsche Quran-Übersetzung ein.
// Aufruf: npm run import-uebersetzung -- <datei> ["Name der Übersetzung"]
// Datei: eine Zeile pro Vers "Sure|Vers|Text" (Tanzil-Format) oder JSON.
const fs = require('node:fs');
const quran = require('../lib/quran');

const [datei, quelle = 'Max Henning'] = process.argv.slice(2);
if (!datei) {
  console.error('Aufruf: npm run import-uebersetzung -- <datei> ["Name der Übersetzung"]');
  process.exit(1);
}
try {
  const r = quran.speichereUebersetzung(fs.readFileSync(datei, 'utf8'), quelle);
  console.log(`Fertig: ${r.verse} Verse von „${quelle}“ eingespielt.`);
} catch (e) {
  console.error('Fehler:', e.message);
  process.exit(1);
}
