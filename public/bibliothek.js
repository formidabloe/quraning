/* Quraning – Lesezeichen, Wiedergabeliste, Gelernt-Tracking, Suche, Schriftgröße
   Wird vor app.js geladen; nutzt dessen Hilfen erst beim Aufruf. */
'use strict';

// ---------- Persönliche Daten: liegen im Konto auf dem Server (Kontopflicht, docs/DECISIONS.md E-001) ----------
// Auf dem Gerät wird nichts Persönliches dauerhaft gespeichert; der Cache lebt nur im Speicher der Seite.
const DATEN = {
  cache: {},
  leer: { lesezeichen: [], playlist: [], gelernt: {} },
  async get(key) {
    if (key in this.cache) return this.cache[key];
    if (!ICH) return structuredClone(this.leer[key]);
    let wert;
    try { wert = (await api(`/api/daten/${key}`)).wert; }
    catch (e) {
      // Offline: leer anzeigen. Speichern ist offline gesperrt (set), und beim Wieder-online wird der Cache verworfen.
      if (e.offline) return (this.cache[key] = structuredClone(this.leer[key]));
      throw e;
    }
    if (!ICH) return structuredClone(this.leer[key]);
    this.cache[key] = wert ?? structuredClone(this.leer[key]);
    return this.cache[key];
  },
  async set(key, wert) {
    if (!ICH) throw new Error('Bitte melde dich an.');
    if (ICH.offline) throw new Error('Offline – Änderungen werden erst mit Internetverbindung gespeichert.');
    this.cache[key] = wert;
    await api(`/api/daten/${key}`, { method: 'PUT', body: { wert } });
  },
  // Ältere Versionen speicherten ohne Konto auf dem Gerät (qc-…). Nach dem Anmelden wird gefragt, ob diese Daten
  // übernommen werden sollen. Nie still übernehmen: auf gemeinsam genutzten Geräten können sie jemand anderem gehören.
  geraeteDaten() {
    const d = {};
    for (const key of Object.keys(this.leer)) {
      let lokal = null;
      try { lokal = JSON.parse(localStorage.getItem(`qc-${key}`)); } catch {}
      if (lokal && typeof lokal === 'object' && (Array.isArray(lokal) ? lokal.length : Object.keys(lokal).length)) d[key] = lokal;
    }
    return d;
  },
  async geraeteDatenAnbieten() {
    const d = this.geraeteDaten();
    if (!Object.keys(d).length || sessionStorage.getItem('geraetedaten-gefragt')) return;
    sessionStorage.setItem('geraetedaten-gefragt', '1');
    const teile = [d.lesezeichen && `${d.lesezeichen.length} Lesezeichen`, d.playlist && `${d.playlist.length} Einträge der Wiedergabeliste`,
      d.gelernt && `${Object.values(d.gelernt).reduce((a, v) => a + (Array.isArray(v) ? v.length : 0), 0)} als gelernt markierte Verse`].filter(Boolean).join(', ');
    if (confirm(`Auf diesem Gerät sind noch Daten ohne Konto gespeichert (${teile}).\n\nIn dein Konto übernehmen?\nOK = übernehmen · Abbrechen = auf dem Gerät lassen`)) {
      await this.uebernehmen(d);
      toast('Übernommen');
    }
  },
  async uebernehmen(d) {
    this.cache = {};
    for (const [key, lokal] of Object.entries(d)) {
      const server = await this.get(key);
      let neu;
      if (key === 'gelernt') {
        neu = { ...server };
        for (const [s, v] of Object.entries(lokal)) if (Array.isArray(v)) neu[s] = [...new Set([...(neu[s] || []), ...v])].sort((a, b) => a - b);
      } else {
        if (!Array.isArray(lokal)) continue;
        const schon = new Set(server.map((x) => `${x.sura}:${x.von ?? x.ayah}:${x.bis ?? ''}`));
        neu = [...server, ...lokal.filter((x) => !schon.has(`${x.sura}:${x.von ?? x.ayah}:${x.bis ?? ''}`))];
      }
      await this.set(key, neu);
      localStorage.removeItem(`qc-${key}`);
    }
  },
};

// ---------- Schriftgröße ----------
const SCHRIFT = {
  ar: Number(localStorage.getItem('schrift-ar') || 1.85),
  de: Number(localStorage.getItem('schrift-de') || 1),
  anwenden() {
    document.documentElement.style.setProperty('--ar-groesse', `${this.ar}rem`);
    document.documentElement.style.setProperty('--de-groesse', `${this.de}rem`);
  },
  aendern(art, schritt) {
    const [min, max] = art === 'ar' ? [1.2, 3.6] : [0.8, 1.8];
    this[art] = Math.min(max, Math.max(min, Math.round((this[art] + schritt) * 100) / 100));
    localStorage.setItem(`schrift-${art}`, this[art]);
    this.anwenden();
  },
};
SCHRIFT.anwenden();

function schriftRegler() {
  return `<span class="schrift-regler" role="group" aria-label="Schriftgröße">
    <button type="button" class="knopf zweit klein" data-schrift="ar:-0.15" aria-label="Arabische Schrift kleiner">ع−</button>
    <button type="button" class="knopf zweit klein" data-schrift="ar:0.15" aria-label="Arabische Schrift größer">ع+</button>
    <button type="button" class="knopf zweit klein" data-schrift="de:-0.1" aria-label="Deutsche Schrift kleiner">A−</button>
    <button type="button" class="knopf zweit klein" data-schrift="de:0.1" aria-label="Deutsche Schrift größer">A+</button></span>`;
}
function schriftReglerBinden(el = document) {
  for (const b of $$('[data-schrift]', el)) b.onclick = () => { const [a, s] = b.dataset.schrift.split(':'); SCHRIFT.aendern(a, Number(s)); };
}

// ---------- Lesezeichen ----------
async function istLesezeichen(sura, ayah) {
  return (await DATEN.get('lesezeichen')).some((l) => l.sura === sura && l.ayah === ayah);
}
async function lesezeichenUmschalten(sura, ayah) {
  const liste = await DATEN.get('lesezeichen');
  const i = liste.findIndex((l) => l.sura === sura && l.ayah === ayah);
  if (i >= 0) liste.splice(i, 1);
  else liste.unshift({ sura, ayah, zeit: new Date().toISOString() });
  await DATEN.set('lesezeichen', liste);
  toast(i >= 0 ? 'Lesezeichen entfernt' : `Lesezeichen bei ${SUREN[sura - 1].name_lat} ${sura}:${ayah}`);
  return i < 0;
}

// ---------- Auswendig gelernt (selbst markiert) ----------
async function gelerntSetzen(sura, von, bis, an) {
  const g = await DATEN.get('gelernt');
  const set = new Set(g[sura] || []);
  for (let a = von; a <= bis; a++) { if (an) set.add(a); else set.delete(a); }
  if (set.size) g[sura] = [...set].sort((a, b) => a - b); else delete g[sura];
  await DATEN.set('gelernt', g);
}
async function gelerntStatistik() {
  const g = await DATEN.get('gelernt');
  const verse = Object.values(g).reduce((a, v) => a + v.length, 0);
  const suren = Object.entries(g).filter(([s, v]) => v.length >= SUREN[s - 1].verse).length;
  return { verse, suren, g };
}

// ---------- Aktionen an jedem Vers (Leser, Suche) ----------
function versAktionen(sura, ayah, { lz, gel }) {
  return `<div class="vers-aktionen" data-s="${sura}" data-a="${ayah}">
    <button type="button" data-akt="spielen" title="Abspielen" aria-label="Vers ${ayah} abspielen">${ico('play', 'klein')}</button>
    <button type="button" data-akt="lesezeichen" class="${lz ? 'an' : ''}" title="Lesezeichen" aria-label="Lesezeichen" aria-pressed="${lz}">${ico('lesezeichen', 'klein')}</button>
    <button type="button" data-akt="gelernt" class="${gel ? 'an' : ''}" title="Auswendig gelernt" aria-label="Auswendig gelernt" aria-pressed="${gel}">${ico('haken', 'klein')}Gelernt</button>
    <button type="button" data-akt="playlist" title="Zur Wiedergabeliste" aria-label="Zur Wiedergabeliste">${ico('plus', 'klein')}Liste</button>
  </div>`;
}
function versAktionenBinden(container, nachher) {
  container.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-akt]');
    if (!b) return;
    const box = b.closest('[data-s]');
    const sura = Number(box.dataset.s), ayah = Number(box.dataset.a);
    if (b.dataset.akt === 'spielen') PLAYER.spielen(sura, ayah);
    else if (b.dataset.akt === 'lesezeichen') { const an = await lesezeichenUmschalten(sura, ayah); b.classList.toggle('an', an); b.setAttribute('aria-pressed', an); b.closest('.vers')?.classList.toggle('lz', an); }
    else if (b.dataset.akt === 'gelernt') {
      const an = !b.classList.contains('an');
      await gelerntSetzen(sura, ayah, ayah, an);
      b.classList.toggle('an', an); b.setAttribute('aria-pressed', an);
      b.closest('.vers')?.classList.toggle('gelernt', an);
      toast(an ? `${sura}:${ayah} als auswendig gelernt markiert` : 'Markierung entfernt');
    } else if (b.dataset.akt === 'playlist') await playlistHinzu({ sura, von: ayah, bis: ayah });
    nachher?.();
  });
}

// ---------- Wiedergabeliste ----------
const eintragName = (x) => `${SUREN[x.sura - 1].name_lat} ${x.sura}:${x.von}${x.bis !== x.von ? `–${x.bis}` : ''}`;
async function playlistHinzu(eintrag) {
  const liste = await DATEN.get('playlist');
  liste.push({ ...eintrag, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) });
  await DATEN.set('playlist', liste);
  toast(`＋ ${eintragName(eintrag)} zur Wiedergabeliste`);
}

// ---------- Seite: Lesezeichen ----------
async function seiteLesezeichen() {
  await suren();
  const liste = await DATEN.get('lesezeichen');
  const texte = await Promise.all([...new Set(liste.map((l) => l.sura))].map((s) => api(`/api/suren/${s}`)));
  const text = (s, a) => texte.find((t) => t.nr === s)?.verse[a - 1];
  app.innerHTML = `
    <div class="knopfreihe" style="justify-content:space-between"><h1>Lesezeichen</h1>
      ${liste.length ? '<button class="knopf" id="lz-alle">▶ Alle abspielen</button>' : ''}</div>
    ${liste.length ? liste.map((l) => { const v = text(l.sura, l.ayah); return `
      <div class="vers" data-vers="${l.ayah}">
        <div class="leise"><a href="#/quran/${l.sura}/${l.ayah}"><b>${esc(SUREN[l.sura - 1].name_lat)} ${l.sura}:${l.ayah}</b></a> · gesetzt am ${fmtKurz(l.zeit)}</div>
        <div class="vers-ar">${esc(arQuran(v?.ar))}</div>
        ${v?.de ? `<div class="vers-de">${esc(v.de)}</div>` : ''}
        ${versAktionen(l.sura, l.ayah, { lz: true, gel: false })}
      </div>`; }).join('')
      : '<div class="karte"><p>Noch keine Lesezeichen. Tippe beim Lesen auf die drei Punkte neben einem Vers und wähle „Lesezeichen“.</p><a class="knopf" href="#/quran">Quran öffnen</a></div>'}`;
  versAktionenBinden(app, () => { if (location.hash === '#/lesezeichen') setTimeout(seiteLesezeichen, 300); });
  // Gelernt-Status nachtragen
  const g = await DATEN.get('gelernt');
  for (const box of $$('.vers-aktionen')) {
    const an = (g[box.dataset.s] || []).includes(Number(box.dataset.a));
    $('[data-akt=gelernt]', box).classList.toggle('an', an);
  }
  if ($('#lz-alle')) $('#lz-alle').onclick = () => PLAYER.listeSpielen(liste.map((l) => ({ sura: l.sura, von: l.ayah, bis: l.ayah })), 0, 'Lesezeichen');
}

// ---------- Seite: Wiedergabeliste ----------
async function seitePlaylist() {
  const [liste] = await Promise.all([DATEN.get('playlist'), suren(), rezitatoren()]);
  const aktuellerIndex = PLAYER.liste === liste ? PLAYER.listenIndex : -1;
  app.innerHTML = `
    <div class="knopfreihe" style="justify-content:space-between"><h1>Wiedergabeliste</h1>
      ${liste.length ? '<button class="knopf" id="pl-alle">▶ Alles abspielen</button>' : ''}</div>
    <div class="karte">
      <h3 style="margin-top:0">Hinzufügen</h3>
      <form id="pl-neu" class="pl-neu">
        <select name="sura" aria-label="Sure">${sureOptionen(1)}</select>
        <input name="von" type="number" min="1" value="1" aria-label="von Vers">
        <input name="bis" type="number" min="1" value="7" aria-label="bis Vers">
        <button class="knopf">＋ Hinzufügen</button>
      </form>
      <p class="leise" style="margin-bottom:0">Ganze Sure, einzelne Verse oder Abschnitte – zum Beispiel die Verse, die du gerade auswendig lernst.</p>
    </div>
    <div class="karte">
      ${liste.length ? `<ul class="liste">${liste.map((x, i) => `
        <li class="${i === aktuellerIndex ? 'spielt-jetzt' : ''}"><span class="sure-nr">${i + 1}</span>
          <div class="wachsen"><b>${esc(eintragName(x))}</b><div class="leise">${esc(SUREN[x.sura - 1].name_de)} · ${x.bis - x.von + 1} Vers${x.bis !== x.von ? 'e' : ''}</div></div>
          <button class="knopf klein" data-pl-akt="ab" data-i="${i}" aria-label="Ab hier abspielen">▶</button>
          <button class="knopf zweit klein" data-pl-akt="hoch" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Nach oben">↑</button>
          <button class="knopf zweit klein" data-pl-akt="runter" data-i="${i}" ${i === liste.length - 1 ? 'disabled' : ''} aria-label="Nach unten">↓</button>
          <button class="knopf zweit klein" data-pl-akt="weg" data-i="${i}" aria-label="Entfernen">${ico('schliessen', 'klein')}</button></li>`).join('')}</ul>
        <p class="leise" style="margin-bottom:0">Rezitator: ${esc(PLAYER.r().name)} (im <a href="#/player">Player</a> änderbar) · Die Liste läuft am Stück durch, auch auf dem Sperrbildschirm.</p>`
      : '<p class="leise">Die Wiedergabeliste ist leer.</p>'}
    </div>`;
  const form = $('#pl-neu');
  const grenzen = () => { const n = SUREN[form.sura.value - 1].verse; form.von.max = form.bis.max = n; form.bis.value = n; form.von.value = 1; };
  form.sura.onchange = grenzen; grenzen();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const sura = Number(form.sura.value), n = SUREN[sura - 1].verse;
    const von = Math.min(Math.max(1, Number(form.von.value)), n), bis = Math.min(Math.max(von, Number(form.bis.value)), n);
    await playlistHinzu({ sura, von, bis });
    seitePlaylist();
  };
  for (const b of $$('[data-pl-akt]')) b.onclick = async () => {
    const i = Number(b.dataset.i);
    if (b.dataset.plAkt === 'ab') return PLAYER.listeSpielen(liste, i, 'Wiedergabeliste');
    if (b.dataset.plAkt === 'hoch') [liste[i - 1], liste[i]] = [liste[i], liste[i - 1]];
    if (b.dataset.plAkt === 'runter') [liste[i + 1], liste[i]] = [liste[i], liste[i + 1]];
    if (b.dataset.plAkt === 'weg') liste.splice(i, 1);
    await DATEN.set('playlist', liste);
    seitePlaylist();
  };
  if ($('#pl-alle')) $('#pl-alle').onclick = () => PLAYER.listeSpielen(liste, 0, 'Wiedergabeliste');
}

// ---------- Seite: Suche ----------
async function seiteSuche() {
  await suren();
  const q = decodeURIComponent((location.hash.split('?q=')[1] || '').replace(/\+/g, ' '));
  app.innerHTML = `
    <h1>Suche im Quran</h1>
    <form id="such-form" class="knopfreihe" role="search">
      <input id="such-q" name="q" type="search" value="${esc(q)}" placeholder="Wort auf Deutsch oder Arabisch, Surenname oder Stelle wie 2:255" style="flex:1" autofocus>
      <button class="knopf">Suchen</button>
    </form>
    <p class="leise">Arabisch kann ohne Vokalzeichen eingegeben werden. Eine Stelle wie <b>36:58</b> öffnet den Vers direkt.</p>
    <div id="such-ergebnis"></div>`;
  $('#such-form').onsubmit = (e) => { e.preventDefault(); location.hash = `#/suche?q=${encodeURIComponent($('#such-q').value.trim())}`; };
  if (!q) return;

  const stelle = q.match(/^(\d{1,3})\s*[:.,\s]\s*(\d{1,3})$/);
  if (stelle && SUREN[stelle[1] - 1] && Number(stelle[2]) <= SUREN[stelle[1] - 1].verse) { location.hash = `#/quran/${Number(stelle[1])}/${Number(stelle[2])}`; return; }

  const ql = q.toLowerCase();
  const surenTreffer = SUREN.filter((s) => String(s.nr) === q || s.name_lat.toLowerCase().includes(ql) || s.name_de.toLowerCase().includes(ql) || s.name_ar.includes(q));
  const r = await api(`/api/suche?q=${encodeURIComponent(q)}`);
  const arabisch = /[؀-ۿ]/.test(q);
  const markiere = (t) => {
    if (arabisch || !t) return esc(t);
    const i = t.toLowerCase().indexOf(ql);
    return i < 0 ? esc(t) : `${esc(t.slice(0, i))}<mark>${esc(t.slice(i, i + q.length))}</mark>${esc(t.slice(i + q.length))}`;
  };
  const [lz, g] = await Promise.all([DATEN.get('lesezeichen'), DATEN.get('gelernt')]);
  $('#such-ergebnis').innerHTML = `
    ${surenTreffer.length ? `<h2>Suren</h2><div class="suren">${surenTreffer.map((s) => `
      <a class="sure-kachel" href="#/quran/${s.nr}"><span class="sure-nr">${s.nr}</span>
      <span><b>${esc(s.name_lat)}</b><br><span class="leise">${esc(s.name_de)} · ${s.verse} Verse</span></span><span class="arabisch">${esc(s.name_ar)}</span></a>`).join('')}</div>` : ''}
    <h2>Verse <span class="leise" style="font-weight:400">– ${r.gesamt} Treffer${r.gesamt > r.treffer.length ? `, die ersten ${r.treffer.length} werden gezeigt` : ''}</span></h2>
    ${!arabisch && !r.deutschDa ? '<div class="karte hervor">Keine deutsche Übersetzung vorhanden – Arabisch suchen geht.</div>' : ''}
    ${r.treffer.map((t) => `<div class="vers ${(g[t.sura] || []).includes(t.ayah) ? 'gelernt' : ''}" data-vers="${t.ayah}">
      <div class="leise"><a href="#/quran/${t.sura}/${t.ayah}"><b>${esc(SUREN[t.sura - 1].name_lat)} ${t.sura}:${t.ayah}</b></a></div>
      <div class="vers-ar">${esc(arQuran(t.ar))}</div>
      ${t.de ? `<div class="vers-de">${markiere(t.de)}</div>` : ''}
      ${versAktionen(t.sura, t.ayah, { lz: lz.some((l) => l.sura === t.sura && l.ayah === t.ayah), gel: (g[t.sura] || []).includes(t.ayah) })}
    </div>`).join('')}
    ${!r.gesamt && !surenTreffer.length ? '<p>Nichts gefunden.</p>' : ''}`;
  versAktionenBinden($('#such-ergebnis'));
}

// ---------- Selbst-Tracking auf der Hifz-Seite ----------
async function gelerntKarte(el, nachher) {
  const st = await gelerntStatistik();
  el.innerHTML = `
    <h2 class="mit-symbol" style="margin-top:0">${ico('haken')}Selbst als auswendig gelernt markieren</h2>
    <p class="leise">Markiere ganze Suren oder Abschnitte, die du auswendig kannst. Dein Lehrer sieht das in deinem Fortschritt. Einzelne Verse kannst du auch beim Lesen mit „✓ Gelernt“ abhaken.</p>
    <form id="gel-form" class="pl-neu">
      <select name="sura" aria-label="Sure">${sureOptionen(114)}</select>
      <input name="von" type="number" min="1" value="1" aria-label="von Vers">
      <input name="bis" type="number" min="1" value="6" aria-label="bis Vers">
      <button class="knopf" name="an" value="1">${ico('haken', 'klein')}Gelernt</button>
      <button class="knopf zweit" name="an" value="0">Entfernen</button>
    </form>
    <p class="leise" style="margin-bottom:0">Selbst markiert: <b>${st.verse}</b> Verse, <b>${st.suren}</b> ganze Suren.</p>`;
  const form = $('#gel-form', el);
  const grenzen = () => { const n = SUREN[form.sura.value - 1].verse; form.von.max = form.bis.max = n; form.von.value = 1; form.bis.value = n; };
  form.sura.onchange = grenzen; grenzen();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const an = e.submitter?.value !== '0';
    const sura = Number(form.sura.value), n = SUREN[sura - 1].verse;
    const von = Math.min(Math.max(1, Number(form.von.value)), n), bis = Math.min(Math.max(von, Number(form.bis.value)), n);
    await gelerntSetzen(sura, von, bis, an);
    toast(an ? `${SUREN[sura - 1].name_lat} ${von}–${bis} als gelernt markiert` : 'Markierung entfernt');
    nachher?.();
  };
}

// ---------- Farbwelten ----------
const THEMEN = {
  lapis: { name: 'Lapis & Gold', text: 'Osmanisch: Lapislazuli und Blattgold', farbe: '#1d3b72', vorschau: 'linear-gradient(120deg,#0c1a3d,#1d3b72 60%,#2a4f8f)', bild: ['#0c1a3d', '#1d3b72', '#2a4f8f'], gold: '#d9b45a', rand: '#a87a22' },
  smaragd: { name: 'Smaragd', text: 'Mamlukisch: Smaragdgrün und Gold', farbe: '#0f5a46', vorschau: 'linear-gradient(120deg,#062e24,#0f5a46 60%,#17765d)', bild: ['#062e24', '#0f5a46', '#17765d'], gold: '#d8b45c', rand: '#9a7420' },
  isfahan: { name: 'Isfahan', text: 'Persische Fliesen: Kobalt und Türkis', farbe: '#1f4e9c', vorschau: 'linear-gradient(120deg,#0f2a5c,#1f4e9c 60%,#1a8f96)', bild: ['#0f2a5c', '#1f4e9c', '#1a8f96'], gold: '#5cc8c9', rand: '#16858a' },
  nacht: { name: 'Nacht', text: 'Dunkel mit Gold, schont die Augen', farbe: '#070b1c', vorschau: 'linear-gradient(120deg,#070b1c,#122046 60%,#1d3b72)', bild: ['#070b1c', '#122046', '#1d3b72'], gold: '#f0d48e', rand: '#d9b45a' },
};
function themaSetzen(id) {
  if (!THEMEN[id]) return;
  localStorage.setItem('thema', id);
  document.documentElement.dataset.thema = id;
  document.querySelector('meta[name=theme-color]').content = THEMEN[id].farbe;
}
function themenWahl(el) {
  if (!el) return;
  const aktuell = document.documentElement.dataset.thema || 'lapis';
  el.innerHTML = `<div class="themen">${Object.entries(THEMEN).map(([id, t]) => `
    <button type="button" class="thema-wahl ${id === aktuell ? 'an' : ''}" data-thema-id="${id}" aria-pressed="${id === aktuell}">
      <i style="background:${t.vorschau};box-shadow:inset 0 0 0 3px ${t.rand}"></i><b>${t.name}</b><small>${t.text}</small></button>`).join('')}</div>`;
  for (const b of $$('[data-thema-id]', el)) b.onclick = () => { themaSetzen(b.dataset.themaId); themenWahl(el); toast(`Farbwelt „${THEMEN[b.dataset.themaId].name}“`); };
}

// ---------- Motivation: Fortschrittsring, Spruch, Abzeichen ----------
const SPRUECHE = [
  { text: 'Die Taten, die Allah am meisten liebt, sind die beständigen – auch wenn sie wenig sind.', quelle: 'al-Buchārī 6464, Muslim 783' },
  { text: 'Der Beste von euch ist, wer den Quran lernt und ihn lehrt.', quelle: 'al-Buchārī 5027' },
  { text: 'Ein Vers am Tag ist mehr als keiner. Bleib dran!' },
  { text: 'Wiederholen ist das Geheimnis des Hifz – heute schon wiederholt?' },
  { text: 'Kleine Schritte, jeden Tag – so wächst dein Hifz.' },
  { text: 'Jeder gelernte Vers bleibt bei dir. Weiter so!' },
];
const ABZEICHEN = [
  { name: 'Erster Vers', icon: '🌱', ok: (v) => v.gesamt >= 1 },
  { name: 'Al-Fātiha', icon: '📖', ok: (v) => v.voll(1) },
  { name: '50 Verse', icon: '⭐', ok: (v) => v.gesamt >= 50 },
  { name: '3 Quls', icon: '🛡️', ok: (v) => v.voll(112) && v.voll(113) && v.voll(114) },
  { name: '100 Verse', icon: '🌟', ok: (v) => v.gesamt >= 100 },
  { name: 'Al-Mulk', icon: '👑', ok: (v) => v.voll(67) },
  { name: 'Juz ʿAmma', icon: '🏅', ok: (v) => Array.from({ length: 37 }, (_, i) => 78 + i).every((s) => v.voll(s)) },
  { name: '1000 Verse', icon: '🏆', ok: (v) => v.gesamt >= 1000 },
  { name: 'Hāfiz', icon: '💎', ok: (v) => v.gesamt >= 6236 },
];

// fortschritt: { sura: Anteil 0..1 } (vom Server, schließt Lehrer-Einträge ein) – sonst die eigenen Haken
async function motivationKarte(el, fortschritt, fremderName, kompakt = false) {
  if (!el) return;
  await suren();
  if (!fortschritt) {
    if (ICH?.role === 'schueler') fortschritt = (await api(`/api/hifz/${ICH.id}`)).fortschritt;
    else {
      const g = await DATEN.get('gelernt');
      fortschritt = Object.fromEntries(Object.entries(g).map(([s, v]) => [s, v.length / SUREN[s - 1].verse]));
    }
  }
  const verse = (s) => Math.round((fortschritt[s] || 0) * SUREN[s - 1].verse);
  const v = { gesamt: SUREN.reduce((a, s) => a + verse(s.nr), 0), voll: (s) => (fortschritt[s] || 0) >= 1 };
  const volleSuren = SUREN.filter((s) => v.voll(s.nr)).length;
  const prozent = (v.gesamt / 6236) * 100;
  const spruch = SPRUECHE[(tagNummerLokal() + (v.gesamt % 3)) % SPRUECHE.length];
  const naechstes = ABZEICHEN.find((a) => !a.ok(v));
  el.innerHTML = `
    <div class="motivation">
      ${fortschrittsRing(prozent, v.gesamt)}
      <div style="flex:1;min-width:0">
        <p class="spruch">${fremderName ? `${esc(fremderName)}: ` : ''}${v.gesamt ? `${v.gesamt} Verse · ${volleSuren} Suren auswendig` : 'Starte heute mit deinem ersten Vers!'}</p>
        ${kompakt ? '' : `<p style="margin:0">„${esc(spruch.text)}“${spruch.quelle ? ` <span class="leise">(${esc(spruch.quelle)})</span>` : ''}</p>`}
        ${naechstes && !fremderName ? `<p class="leise" style="margin:.4rem 0 0">Nächstes Ziel: ${naechstes.icon} <b>${esc(naechstes.name)}</b></p>` : ''}
      </div>
    </div>
    ${kompakt ? '' : `<div class="abzeichen">${ABZEICHEN.map((a) => `<span class="${a.ok(v) ? 'erreicht' : ''}" title="${a.ok(v) ? 'erreicht' : 'noch nicht erreicht'}">${a.ok(v) ? a.icon : '🔒'} ${esc(a.name)}</span>`).join('')}</div>`}`;
}
// Ring: Bogen mit runden Enden. Ab dem ersten Vers mindestens ein kleiner Bogen, damit Fortschritt sichtbar ist.
function fortschrittsRing(prozent, verse) {
  const bogen = verse ? Math.min(100, Math.max(prozent, 2.5)) : 0;
  const zahl = prozent > 0 && prozent < 10 ? prozent.toLocaleString('de-DE', { maximumFractionDigits: 1 }) : String(Math.round(prozent));
  return `<div class="ring" role="img" aria-label="${zahl} Prozent des Qurans auswendig">
    <svg viewBox="0 0 80 80" aria-hidden="true" focusable="false"><circle class="ring-spur" cx="40" cy="40" r="34"/>${bogen ? `<circle class="ring-wert" cx="40" cy="40" r="34" pathLength="100" stroke-dasharray="${bogen.toFixed(2)} 100" transform="rotate(-90 40 40)"/>` : ''}</svg>
    <div class="ring-text"><b>${zahl}<span>%</span></b><small>vom Quran</small></div></div>`;
}
const tagNummerLokal = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
