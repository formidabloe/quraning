// Zeitzonen-Hilfen ohne zusätzliche Bibliothek (Intl reicht dafür aus).
// Wichtig für Terminserien: "jeden Freitag um 17:00" bleibt auch nach der Umstellung auf Sommer-/Winterzeit 17:00 Ortszeit.

function zeitzoneGueltig(zz) {
  if (typeof zz !== 'string' || !zz || zz.length > 64) return false;
  try { new Intl.DateTimeFormat('de', { timeZone: zz }); return true; } catch { return false; }
}

const formate = new Map();
function teile(datum, zz) {
  let f = formate.get(zz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: zz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    formate.set(zz, f);
  }
  const o = {};
  for (const p of f.formatToParts(datum)) if (p.type !== 'literal') o[p.type] = Number(p.value);
  return o; // { year, month, day, hour, minute, second }
}

// Versatz der Zeitzone zu UTC in Millisekunden zu einem Zeitpunkt
function versatz(ms, zz) {
  const t = teile(new Date(ms), zz);
  return Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second) - Math.floor(ms / 1000) * 1000;
}

// Ortszeit (Jahr, Monat 1–12, Tag, Stunde, Minute) in einer Zeitzone -> UTC-Date.
// Bei nicht existierenden Zeiten (Sprung vorwärts) wird die Zeit danach genommen.
function ortszeitZuUtc(j, mo, t, h, mi, zz) {
  const naiv = Date.UTC(j, mo - 1, t, h, mi);
  let ms = naiv - versatz(naiv, zz);
  const v2 = versatz(ms, zz);
  if (naiv - v2 !== ms) ms = naiv - v2;
  return new Date(ms);
}

// Wöchentliche Serie: gleiche Wanduhrzeit in der Zeitzone, jeweils +7 Kalendertage
function wochenSerie(start, anzahl, zz) {
  const s = teile(start, zz);
  const liste = [];
  for (let w = 0; w < anzahl; w++) liste.push(ortszeitZuUtc(s.year, s.month, s.day + 7 * w, s.hour, s.minute, zz));
  return liste;
}

module.exports = { zeitzoneGueltig, teile, versatz, ortszeitZuUtc, wochenSerie };
