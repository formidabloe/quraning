/* Quraning – Oberfläche */
'use strict';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
// Quran-Text für die Anzeige: Der Datensatz kodiert das offene Tanwīn wie der King-Fahd-Komplex (U+0657, U+065E,
// U+0656). Die Schrift folgt dem Unicode-Standard (U+08F0–U+08F2). Nur die Anzeige wird umgesetzt, die Daten bleiben
// unverändert (docs/QURAN_CONTENT_SOURCES.md, Freigabe 2026-12-11).
const TANWIN_OFFEN = { '\u0657': '\u08F0', '\u065E': '\u08F1', '\u0656': '\u08F2' };
const arQuran = (t) => String(t ?? '').replace(/[\u0656\u0657\u065E]/g, (c) => TANWIN_OFFEN[c]);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');

let ICH = null;          // angemeldeter Nutzer
let INFO = {};           // Einstellungen vom Server
let SUREN = null;        // Liste der 114 Suren
let aufraeumen = [];     // wird beim Seitenwechsel ausgeführt

const STATUS_TEXT = { anwesend: 'Anwesend', verspaetet: 'Verspätet', abwesend: 'Abwesend', entschuldigt: 'Entschuldigt', offen: 'Noch offen' };
const STATUS_KURZ = { anwesend: '✓', verspaetet: 'V', abwesend: '✗', entschuldigt: 'E', offen: '·' };
const statusMarke = (s) => `<span class="marke-s s-${esc(s)}">${esc(STATUS_TEXT[s] || s)}</span>`;

// ---------- Hilfen ----------
async function api(pfad, opt = {}) {
  const o = { method: 'GET', headers: {}, ...opt };
  if (o.body && typeof o.body !== 'string') { o.body = JSON.stringify(o.body); o.headers['Content-Type'] = 'application/json'; }
  let r;
  const offlineFehler = () => Object.assign(new Error('Keine Verbindung zum Server. Bitte prüfe deine Internetverbindung.'), { offline: true });
  try { r = await fetch(pfad, o); }
  catch { throw offlineFehler(); }
  const json = (r.headers.get('content-type') || '').includes('application/json');
  const daten = json ? await r.json().catch(() => null) : null;
  if (r.status === 503 && daten?.offline) throw offlineFehler(); // Antwort des Service Workers ohne Netz
  if (r.status === 401 && ICH && !pfad.startsWith('/api/anmelden')) {
    // Sitzung abgelaufen oder auf einem anderen Gerät beendet
    // Adresse behalten: Nach der erneuten Anmeldung geht es zur selben Seite zurück. Erst nach dem Fehler der
    // aufrufenden Seite neu zeichnen, damit das Anmeldeformular deren Fehlermeldung ersetzt.
    ICH = null; lokaleDatenEntfernen(); navAufbauen();
    setTimeout(() => zeigen(), 0);
  }
  if (!r.ok) throw new Error(daten?.fehler || `Fehler ${r.status}`);
  if (!json || daten === null) throw new Error('Unerwartete Antwort vom Server.');
  return daten;
}

function toast(text) {
  const t = $('#toast');
  t.textContent = text; t.classList.add('zeigen');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('zeigen'), 3500);
}

const fmtDatum = (d) => new Date(d).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtZeit = (d) => new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const fmtKurz = (d) => new Date(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
function datumKachel(d) {
  const t = new Date(d);
  return `<div class="datum">${t.getDate()}<small>${t.toLocaleDateString('de-DE', { month: 'short' })}</small></div>`;
}
function bisDahin(ziel) {
  let s = Math.round((new Date(ziel) - Date.now()) / 1000);
  if (s <= 0) return 'jetzt';
  const t = Math.floor(s / 86400); s %= 86400;
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  if (t > 0) return `${t} Tag${t > 1 ? 'e' : ''} ${h} Std.`;
  if (h > 0) return `${h} Std. ${m} Min.`;
  return `${m}:${String(s).padStart(2, '0')} Min.`;
}
const lokaleEingabe = (d) => { const t = new Date(d); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 16); };

async function suren() {
  if (!SUREN) SUREN = await api('/api/suren');
  return SUREN;
}
const sureOptionen = (gewaehlt) => SUREN.map((s) => `<option value="${s.nr}" ${s.nr === gewaehlt ? 'selected' : ''}>${s.nr}. ${esc(s.name_lat)} – ${esc(s.name_de)}</option>`).join('');

function formDaten(form) {
  const d = {};
  for (const [k, v] of new FormData(form)) {
    if (k in d) d[k] = [].concat(d[k], v); else d[k] = v;
  }
  return d;
}

// ---------- Navigation ----------
// Beim Abmelden oder Ablauf der Sitzung: nichts Persönliches auf dem Gerät zurücklassen.
// Geräte-Einstellungen (Farbwelt, Schriftgröße, Ansicht) bleiben, sie sind nicht personenbezogen.
// Offline-Modus: Für das Öffnen ohne Netz merkt sich das Gerät nur Name, Rolle und ID (keine E-Mail, kein Token).
// Damit lassen sich bereits geladene Suren weiterlesen; persönliche Daten kommen weiterhin nur vom Server.
const OFFLINE_KONTO = 'offline-konto';
function offlineKontoMerken(u) {
  try { localStorage.setItem(OFFLINE_KONTO, JSON.stringify({ id: u.id, name: u.name, role: u.role })); } catch {}
}
function offlineKonto() {
  try {
    const k = JSON.parse(localStorage.getItem(OFFLINE_KONTO));
    return k && typeof k.name === 'string' && ['schueler', 'lehrer'].includes(k.role) ? { ...k, offline: true } : null;
  } catch { return null; }
}

function lokaleDatenEntfernen() {
  try { localStorage.removeItem(OFFLINE_KONTO); } catch {}
  DATEN.cache = {};
  bannerTermine = [];
  try { PLAYER.stopp(); } catch {}
}

function navAufbauen() {
  if (!ICH) { $('#nav').innerHTML = ''; $('#unten').innerHTML = ''; $('#nav').hidden = $('#unten').hidden = true; return; }
  const lehrer = ICH.role === 'lehrer';
  // Wartendes Lehrerkonto (E-017): nur Lesen, Hören, Kalender
  if (lehrer && ICH.teacher_status !== 'freigeschaltet') {
    $('#nav').innerHTML = [['#/', 'Start'], ['#/quran', 'Quran'], ['#/player', 'Player'], ['#/kalender', 'Kalender'], ['#/konto', 'Konto']].map(([h, t]) => `<a href="${h}">${t}</a>`).join('');
    $('#unten').innerHTML = [['#/', 'start', 'Start'], ['#/quran', 'quran', 'Quran'], ['#/player', 'player', 'Player'], ['#/kalender', 'kalender', 'Kalender'], ['#/mehr', 'mehr', 'Mehr']]
      .map(([h, i, t]) => `<a href="${h}">${ico(i)}<span>${t}</span></a>`).join('');
    $('#nav').hidden = $('#unten').hidden = false;
    return;
  }
  // Obere Leiste (breite Bildschirme): Textlinks
  const oben = [
    ['#/', 'Start'], ['#/termine', 'Termine'], ['#/quran', 'Quran'], ['#/player', 'Player'], ['#/kalender', 'Kalender'],
    lehrer ? ['#/schueler', 'Schüler'] : ['#/hifz', 'Mein Hifz'],
    lehrer ? ['#/anwesenheit', 'Anwesenheit'] : null,
    ['#/konto', 'Konto'],
  ].filter(Boolean);
  // Untere Leiste (Handy): fünf Punkte mit Symbol. Schüler wie bisher, Lehrer mit „Schüler“ statt „Player“.
  const unten = lehrer
    ? [['#/', 'start', 'Start'], ['#/schueler', 'schueler', 'Schüler'], ['#/termine', 'termine', 'Termine'], ['#/quran', 'quran', 'Quran'], ['#/mehr', 'mehr', 'Mehr']]
    : [['#/', 'start', 'Start'], ['#/termine', 'termine', 'Termine'], ['#/quran', 'quran', 'Quran'], ['#/player', 'player', 'Player'], ['#/mehr', 'mehr', 'Mehr']];
  $('#nav').innerHTML = oben.map(([h, t]) => `<a href="${h}">${t}</a>`).join('');
  $('#unten').innerHTML = unten.map(([h, i, t]) => `<a href="${h}">${ico(i)}<span>${t}</span></a>`).join('');
  $('#nav').hidden = $('#unten').hidden = false;
}
// Welcher Leistenpunkt gehört zur aktuellen Seite? Unterseiten zählen zu ihrem Bereich, der Rest zu „Mehr“.
function navBereich(h) {
  if (h === '#/' || h === '' || h === '#') return '#/';
  if (/^#\/(termine|termin\/|raum\/)/.test(h)) return '#/termine';
  if (/^#\/quran/.test(h)) return '#/quran';
  if (/^#\/(player|playlist)/.test(h)) return '#/player';
  if (/^#\/(schueler|anwesenheit)/.test(h)) return '#/schueler';
  return h.split('?')[0];
}
function navMarkieren() {
  const bereich = navBereich(location.hash || '#/');
  const setzen = (a, an) => { a.classList.toggle('aktiv', an); if (an) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); };
  for (const a of $$('#nav a')) setzen(a, a.getAttribute('href') === bereich);
  const unten = $$('#unten a');
  const treffer = unten.find((a) => a.getAttribute('href') === bereich) || unten.find((a) => a.getAttribute('href') === '#/mehr');
  for (const a of unten) setzen(a, a === treffer);
}

// Höhe der Kopfzeile als CSS-Variable, damit die Lese-Leiste direkt darunter klebt (die Kopfzeile kann umbrechen)
if ('ResizeObserver' in window) {
  new ResizeObserver(([e]) => document.documentElement.style.setProperty('--kopf-hoehe', `${Math.ceil(e.target.getBoundingClientRect().height)}px`))
    .observe(document.querySelector('.kopf'));
}

const ZEITZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';

const ROUTEN = [
  [/^#?\/?$/, () => (ICH ? seiteStart() : seiteWillkommen())],
  [/^#\/anmelden$/, () => seiteWillkommen()],
  [/^#\/registrieren$/, () => seiteWillkommen('registrieren')],
  [/^#\/heute$/, () => seiteHeute(false)],
  [/^#\/kalender$/, seiteKalender],
  [/^#\/player(?:\/(\d+))?$/, seitePlayer],
  [/^#\/mehr$/, seiteMehr],
  [/^#\/suche(?:\?q=.*)?$/, seiteSuche],
  [/^#\/lesezeichen$/, seiteLesezeichen],
  [/^#\/playlist$/, seitePlaylist],
  [/^#\/termine(?:\?neu)?$/, seiteTermine],
  [/^#\/termin\/(\d+)$/, seiteTermin],
  [/^#\/raum\/(\d+)$/, seiteRaum],
  [/^#\/schueler$/, seiteSchueler],
  [/^#\/schueler\/(\d+)$/, seiteHifz],
  [/^#\/hifz$/, () => seiteHifz(ICH.id)],
  [/^#\/anwesenheit$/, seiteAnwesenheit],
  [/^#\/quran$/, seiteQuran],
  [/^#\/quran\/(\d+)(?:\/(\d+))?$/, seiteSure],
  [/^#\/einstellungen$/, seiteEinstellungen],
  [/^#\/konto$/, seiteKonto],
  [/^#\/wiederholen$/, seiteWiederholen],
  [/^#\/admin$/, seiteAdmin],
  [/^#\/uebersicht$/, seiteUebersicht],
];
// Kontopflicht (docs/DECISIONS.md, E-001): ohne Anmeldung nur Anmeldung und Registrierung
const OEFFENTLICH = /^(#?\/?$|#\/(anmelden|registrieren)$)/;

async function zeigen() {
  aufraeumen.forEach((f) => { try { f(); } catch {} });
  aufraeumen = [];
  navMarkieren();
  const h = location.hash || '#/';
  if (!ICH && !OEFFENTLICH.test(h)) return seiteWillkommen();
  for (const [muster, seite] of ROUTEN) {
    const m = h.match(muster);
    if (m) {
      try { await seite(...m.slice(1)); }
      catch (e) { app.innerHTML = `<div class="meldung">${esc(e.message)}</div>`; }
      window.scrollTo(0, 0);
      return;
    }
  }
  app.innerHTML = '<h1>Seite nicht gefunden</h1><a href="#/">Zur Startseite</a>';
}

// ---------- Willkommen / Anmeldung ----------
function seiteWillkommen(modus = 'anmelden') {
  const reg = modus === 'registrieren';
  const einladung = new URLSearchParams(location.search).get('lehrer') || '';
  app.innerHTML = `
    <div class="karte" style="max-width:520px;margin:1rem auto">
      <p class="arabisch" style="font-size:1.8rem;text-align:center;color:var(--haupt);margin:.2rem 0">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</p>
      <h1 style="text-align:center">${reg ? 'Konto erstellen' : 'Willkommen bei Quraning'}</h1>
      <p class="leise" style="text-align:center">Online-Unterricht mit deinem Quranlehrer, Hifz-Fortschritt, Quran-Player und der ganze Quran auf Arabisch und Deutsch.</p>
      <form id="f">
        ${reg ? `
        <div class="feld"><label>Ich bin …</label>
          <div class="wahl">
            <label><input type="radio" name="rolle" value="schueler" checked> Schüler</label>
            <label><input type="radio" name="rolle" value="lehrer"> Lehrer</label>
          </div></div>
        <div class="feld"><label for="name">Name</label><input id="name" name="name" required autocomplete="name"></div>` : ''}
        <div class="feld"><label for="email">E-Mail</label><input id="email" name="email" type="email" required autocomplete="email"></div>
        <div class="feld"><label for="pw">Passwort</label><input id="pw" name="passwort" type="password" required minlength="${reg ? 8 : 1}" autocomplete="${reg ? 'new-password' : 'current-password'}">
          ${reg ? '<div class="leise">Mindestens 8 Zeichen.</div>' : ''}</div>
        ${reg ? `
        <div class="feld" id="feld-einladung"><label for="einl">Code deines Lehrers <span class="leise">(freiwillig)</span></label>
          <input id="einl" name="einladung" value="${esc(einladung)}" placeholder="z. B. K7M2QX" style="text-transform:uppercase"></div>
        <div class="feld" id="feld-lehrercode" hidden><label for="lc">Lehrer-Freischaltcode <span class="leise">(falls die Schule einen vergeben hat)</span></label>
          <input id="lc" name="lehrer_code"></div>` : ''}
        <div id="fehler"></div>
        <button class="knopf gross" style="width:100%">${reg ? 'Registrieren' : 'Anmelden'}</button>
      </form>
      <p style="text-align:center;margin-top:1rem">${reg
        ? 'Schon ein Konto? <a href="#" id="umschalten">Anmelden</a>'
        : 'Noch kein Konto? <a href="#" id="umschalten">Jetzt registrieren</a>'}</p>
    </div>`;
  $('#umschalten').onclick = (e) => { e.preventDefault(); location.hash = reg ? '#/anmelden' : '#/registrieren'; };
  if (reg) {
    for (const r of $$('input[name=rolle]')) r.onchange = () => {
      const lehrer = $('input[name=rolle]:checked').value === 'lehrer';
      $('#feld-einladung').hidden = lehrer; $('#feld-lehrercode').hidden = !lehrer;
    };
    if (!einladung) $('#feld-einladung input').value = '';
  }
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api(reg ? '/api/registrieren' : '/api/anmelden', { method: 'POST', body: formDaten(e.target) });
      // Nach der Anmeldung zur ursprünglich aufgerufenen Seite (z. B. Unterrichtslink), sonst zur Startseite
      const ziel = OEFFENTLICH.test(location.hash || '#/') ? '#/' : location.hash;
      history.replaceState(null, '', location.pathname + ziel);
      await start();
      await DATEN.geraeteDatenAnbieten().catch(() => {});
    } catch (err) { $('#fehler').innerHTML = `<div class="meldung">${esc(err.message)}</div>`; }
  };
}

// ---------- Start ----------
async function seiteStart() {
  const lehrer = ICH.role === 'lehrer';
  if (lehrer && ICH.teacher_status !== 'freigeschaltet') return seiteStartWartend();
  const [termine, extra, hifz] = await Promise.all([
    api('/api/termine'),
    lehrer ? api('/api/schueler') : api('/api/meine-lehrer'),
    lehrer ? null : api(`/api/hifz/${ICH.id}`),
  ]);
  await suren();
  const aktiv = termine.filter((t) => !t.abgesagt);
  const naechster = aktiv[0];
  const danach = aktiv.slice(1, 3);
  const heute = new Date();
  const hj = hijri(heute);

  const unterrichtKarte = naechster ? `
    <section class="karte hervor haupt-karte" aria-labelledby="naechster-titel">
      <div class="oben"><span>Nächster Unterricht · ${tagWort(naechster.beginn)}</span><span>${fmtZeit(naechster.beginn)}–${fmtZeit(naechster.ende)}</span></div>
      <h2 id="naechster-titel">${esc(naechster.titel)}</h2>
      ${lehrer ? `<div class="leise">${naechster.schueler?.length ? `mit ${esc(naechster.schueler.slice(0, 3).map((x) => x.name.split(' ')[0]).join(', '))}${naechster.schueler.length > 3 ? ` und ${naechster.schueler.length - 3} weiteren` : ''}` : ''}</div>` : `<div class="leise">bei ${esc(naechster.lehrer)}</div>`}
      <div class="wann" id="countdown"></div>
      <a class="knopf gross voll" id="beitreten" href="#/raum/${naechster.id}">${ico('video')}Unterricht beitreten</a>
      <p class="hinweis-klein"><span id="raum-hinweis"></span><a href="#/termin/${naechster.id}">Details</a></p>
      <div id="erinnerung-hinweis"></div>
    </section>` : `
    <section class="karte haupt-karte" aria-label="Unterricht">
      <p style="margin-top:0">Es ist gerade kein Unterricht geplant.</p>
      ${lehrer ? `<a class="knopf" href="#/termine?neu">${ico('plus', 'klein')}Termin erstellen</a>`
        : extra.length ? '' : `<p>Trage den Code deines Lehrers ein, damit er dich zu Terminen einladen kann.</p>
          <form id="beitritt" class="feld-zeile"><input name="code" placeholder="Lehrer-Code" aria-label="Lehrer-Code" required style="text-transform:uppercase"><button class="knopf">Verbinden</button></form>`}
      <div id="erinnerung-hinweis"></div>
    </section>`;

  const weiter = (hifz?.aktuell || []).map((a) => {
    const s = SUREN[a.sura - 1];
    const gelernt = Math.round((hifz.fortschritt[a.sura] || 0) * s.verse);
    return `
      <div class="trenn"></div>
      <div class="sure-zeile"><span>Weiter mit <b>${esc(s.name_lat)}</b> (${a.sura})</span><span class="arabisch" lang="ar" dir="rtl">${esc(s.name_ar)}</span></div>
      <div class="balken lern" role="img" aria-label="${gelernt} von ${s.verse} Versen auswendig"><div style="width:${Math.round((gelernt / s.verse) * 100)}%"></div></div>
      <div class="leise" style="font-size:.88rem">${gelernt} von ${s.verse} Versen · ab Vers ${a.ayah} · Hifz bei ${esc(a.lehrer.split(' ')[0])}</div>
      <div class="zeile-knoepfe"><a class="knopf" href="#/quran/${a.sura}/${a.ayah}">${ico('quran', 'klein')}Weiterlesen</a><button type="button" class="knopf zweit" data-hoeren="${a.sura}:${a.ayah}:${s.verse}">${ico('player', 'klein')}Anhören</button></div>`;
  }).join('');

  app.innerHTML = `
    <h1 class="gruss">As-salamu alaikum, ${esc(ICH.name.split(' ')[0])}</h1>
    <p class="datum-zeile">${heute.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })} · ${hj.d}. ${HIJRI_MONATE[hj.m - 1]} ${hj.y}</p>
    <div id="admin-hinweis"></div>
    ${unterrichtKarte}
    ${lehrer ? `
      <div class="raster">
        <div class="karte"><h3 style="margin-top:0">Dein Lehrer-Code</h3>
          <p><span class="code">${esc(ICH.invite_code)}</span></p>
          <p class="leise">Gib diesen Code deinen Schülern. Sie tragen ihn bei der Registrierung ein und erscheinen dann in deiner Schülerliste.</p>
          <button class="knopf zweit klein" id="link-kopieren">${ico('link', 'klein')}Einladungslink kopieren</button></div>
        <div class="karte"><h3 style="margin-top:0">Deine Schüler</h3><p style="font-size:2rem;margin:0;font-weight:700">${extra.length}</p>
          <a class="mehr-link" href="#/schueler">Schüler und Hifz ansehen ${ico('rechts', 'klein')}</a></div>
      </div>` : ''}
    ${lehrer ? '' : `
      <section class="karte hifz-karte" aria-labelledby="hifz-titel">
        <div class="titelzeile"><h3 id="hifz-titel">Dein Hifz</h3><a class="mehr-link" href="#/hifz">Alles ansehen ${ico('rechts', 'klein')}</a></div>
        <div id="motivation"></div>
        <div id="wiederholen-heute"></div>
        ${weiter}
      </section>`}
    <section class="karte vers-kompakt" id="lernvers" aria-label="${lehrer ? 'Vers des Tages' : 'Dein Lernvers'}" hidden></section>
    <section class="karte dua-karte kompakt" id="dua" aria-label="Bittgebet des Tages" hidden></section>
    ${ramadanKarte('kompakt')}
    <section class="karte" aria-labelledby="danach-titel">
      <div class="titelzeile"><h3 id="danach-titel">Danach</h3><a class="mehr-link" href="#/termine">Alle Termine ${ico('rechts', 'klein')}</a></div>
      ${danach.length ? danach.map((t) => `<p class="leise" style="margin:.4rem 0 0"><a href="#/termin/${t.id}" style="color:inherit">${new Date(t.beginn).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtZeit(t.beginn)} · ${esc(t.titel)}</a></p>`).join('')
        : '<p class="leise" style="margin:.4rem 0 0">Keine weiteren Termine.</p>'}
    </section>`;

  if (naechster) {
    const tick = () => {
      const offen = Date.now() >= new Date(naechster.beginn) - INFO.vorlauf_minuten * 60000;
      const laeuft = Date.now() >= new Date(naechster.beginn);
      $('#countdown').textContent = laeuft ? 'Der Unterricht läuft gerade' : `in ${bisDahin(naechster.beginn)}`;
      $('#beitreten').classList.toggle('zweit', !offen);
      $('#raum-hinweis').textContent = offen ? '' : `Der Raum öffnet um ${fmtZeit(new Date(naechster.beginn) - INFO.vorlauf_minuten * 60000)} · `;
    };
    tick();
    const iv = setInterval(tick, 1000);
    aufraeumen.push(() => clearInterval(iv));
  }
  if (lehrer) {
    $('#link-kopieren').onclick = async () => {
      const link = `${location.origin}${location.pathname}?lehrer=${ICH.invite_code}`;
      try { await navigator.clipboard.writeText(link); toast('Link kopiert'); } catch { prompt('Einladungslink:', link); }
    };
  } else if ($('#beitritt')) {
    $('#beitritt').onsubmit = async (e) => {
      e.preventDefault();
      try { const r = await api('/api/lehrer/beitreten', { method: 'POST', body: formDaten(e.target) }); toast(`Du bist jetzt bei ${r.lehrer}`); zeigen(); }
      catch (err) { toast(err.message); }
    };
  }
  hoerenKnoepfe(app);
  ramadanCountdownStarten();
  erinnerungHinweis($('#erinnerung-hinweis')).catch(() => {});
  startHeute(lehrer).catch(() => {});
  if (!lehrer) motivationKarte($('#motivation'), hifz.fortschritt, null, true).catch(() => {});
  if (!lehrer) wiederholenZeile($('#wiederholen-heute')).catch(() => {});
  if (ICH.is_admin) adminHinweis($('#admin-hinweis')).catch(() => {});
}
const tagWort = (d) => {
  const t = new Date(d), h = new Date();
  const tag = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((tag(t) - tag(h)) / 86400000);
  return diff === 0 ? 'heute' : diff === 1 ? 'morgen' : t.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
};

function terminListe(termine, leer = 'Keine Termine.') {
  if (!termine.length) return `<p class="leise">${leer}</p>`;
  return `<ul class="liste">${termine.map((t) => `
    <li>${datumKachel(t.beginn)}
      <div class="wachsen"><a href="#/termin/${t.id}"><b>${esc(t.titel)}</b></a>
        <div class="leise">${fmtDatum(t.beginn)}, ${fmtZeit(t.beginn)} Uhr · ${t.dauer} Min.${ICH.role === 'lehrer' ? ` · ${t.schueler.length} Schüler` : ` · ${esc(t.lehrer)}`}${t.serie ? ' · wöchentlich' : ''}</div></div>
      ${t.abgesagt ? '<span class="marke-s s-abwesend">Abgesagt</span>'
        : t.meine_anwesenheit ? statusMarke(t.meine_anwesenheit)
        : t.raum_offen ? `<a class="knopf klein" href="#/raum/${t.id}">Beitreten</a>` : ''}
    </li>`).join('')}</ul>`;
}

// ---------- Termine ----------
async function seiteTermine() {
  const lehrer = ICH.role === 'lehrer';
  const [kommend, vergangen, schueler] = await Promise.all([
    api('/api/termine'), api('/api/termine?zeit=vergangen'), lehrer ? api('/api/schueler') : [],
  ]);
  const neu = location.hash.includes('neu');
  const morgen = new Date(); morgen.setDate(morgen.getDate() + 1); morgen.setHours(17, 0, 0, 0);
  app.innerHTML = `
    <div class="knopfreihe" style="justify-content:space-between"><h1>Termine</h1>
      ${lehrer ? '<button class="knopf" id="neu-knopf">+ Neuer Termin</button>' : ''}</div>
    ${lehrer ? `
    <div class="karte" id="neu-karte" ${neu ? '' : 'hidden'}>
      <h2 style="margin-top:0">Online-Termin erstellen</h2>
      ${schueler.length ? `
      <form id="neu-form">
        <div class="feld"><label for="titel">Titel</label><input id="titel" name="titel" required value="Quranunterricht"></div>
        <div class="zweispaltig">
          <div class="feld"><label for="beginn">Datum und Uhrzeit</label><input id="beginn" name="beginn" type="datetime-local" required value="${lokaleEingabe(morgen)}"></div>
          <div class="feld"><label for="dauer">Dauer</label><select id="dauer" name="dauer">
            ${[20, 30, 45, 60, 90, 120].map((m) => `<option value="${m}" ${m === 45 ? 'selected' : ''}>${m} Minuten</option>`).join('')}</select></div>
        </div>
        <div class="feld"><label for="wochen">Wiederholen</label><select id="wochen" name="wochen">
          <option value="1">Nur einmal</option>${[4, 8, 12, 26, 52].map((w) => `<option value="${w}">Jede Woche, ${w} Termine</option>`).join('')}</select></div>
        <div class="feld"><label>Schüler <button type="button" class="knopf zweit klein" id="alle">Alle auswählen</button></label>
          <div class="haken">${schueler.map((s) => `<label><input type="checkbox" name="schueler" value="${s.id}"> ${esc(s.name)}</label>`).join('')}</div></div>
        <div class="feld"><label for="beschreibung">Notiz für die Schüler <span class="leise">(freiwillig)</span></label>
          <textarea id="beschreibung" name="beschreibung" rows="2" placeholder="z. B. Bitte Sure Al-Mulk Vers 1–10 wiederholen"></textarea></div>
        <div id="fehler"></div>
        <button class="knopf">Termin erstellen</button>
      </form>` : '<p>Du hast noch keine Schüler. Gib ihnen deinen Lehrer-Code von der Startseite.</p>'}
    </div>` : ''}
    <h2>Kommende Termine</h2><div class="karte">${terminListe(kommend, 'Keine kommenden Termine.')}</div>
    <h2>Vergangene Termine</h2><div class="karte">${terminListe(vergangen, 'Noch keine vergangenen Termine.')}</div>`;

  if (lehrer) {
    $('#neu-knopf').onclick = () => { $('#neu-karte').hidden = false; $('#neu-karte').scrollIntoView({ behavior: 'smooth' }); };
    const form = $('#neu-form');
    if (form) {
      $('#alle').onclick = () => $$('input[name=schueler]', form).forEach((c) => { c.checked = true; });
      form.onsubmit = async (e) => {
        e.preventDefault();
        const d = formDaten(form);
        d.schueler = [].concat(d.schueler || []);
        d.beginn = new Date(d.beginn).toISOString();
        d.zeitzone = ZEITZONE;
        try {
          const r = await api('/api/termine', { method: 'POST', body: d });
          toast(r.ids.length > 1 ? `${r.ids.length} Termine erstellt` : 'Termin erstellt');
          location.hash = '#/termine'; zeigen();
        } catch (err) { $('#fehler').innerHTML = `<div class="meldung">${esc(err.message)}</div>`; }
      };
    }
  }
}

async function seiteTermin(id) {
  const t = await api(`/api/termine/${id}`);
  const lehrer = ICH.role === 'lehrer';
  const vorbei = new Date(t.ende) < new Date();
  app.innerHTML = `
    <p><a href="#/termine">← Termine</a></p>
    <h1>${esc(t.titel)} ${t.abgesagt ? statusMarke('abwesend').replace('Abwesend', 'Abgesagt') : ''}</h1>
    <div class="karte">
      <p class="info-zeile" style="margin-top:0">${ico('kalender')}<span><b>${fmtDatum(t.beginn)}</b>, ${fmtZeit(t.beginn)}–${fmtZeit(t.ende)} Uhr (${t.dauer} Min.)</span></p>
      <p class="info-zeile">${ico('person')}<span>Lehrer: ${esc(t.lehrer)}</span></p>
      ${t.beschreibung ? `<p class="info-zeile">${ico('notiz')}<span>${esc(t.beschreibung)}</span></p>` : ''}
      ${!lehrer && t.meine_anwesenheit ? `<p>Deine Anwesenheit: ${statusMarke(t.meine_anwesenheit)}</p>` : ''}
      <div class="knopfreihe">
        ${t.raum.offen ? `<a class="knopf gross" href="#/raum/${t.id}">${ico('video')}Unterricht beitreten</a>`
          : `<span class="leise">${esc(t.raum.grund)}</span>`}
        ${lehrer && !vorbei ? `<button class="knopf zweit" id="absagen">${t.abgesagt ? 'Wieder ansetzen' : 'Absagen'}</button>` : ''}
        ${lehrer ? '<button class="knopf zweit" id="verschieben" aria-expanded="false" aria-controls="verschieben-form">Verschieben</button><button class="knopf rot" id="loeschen">Löschen</button>' : ''}
      </div>
      ${lehrer ? `<form id="verschieben-form" class="verschieben-form" hidden>
        <div class="feld"><label for="neu-beginn">Neuer Beginn</label><input id="neu-beginn" name="beginn" type="datetime-local" required value="${lokaleEingabe(new Date(t.beginn))}"></div>
        <p class="leise" style="margin:-.3rem 0 .7rem">Dauer bleibt ${t.dauer} Min.${t.serie ? ' Nur dieser Termin wird verschoben, nicht die ganze Serie.' : ''}</p>
        <div class="knopfreihe"><button class="knopf">Verschieben</button><button type="button" class="knopf zweit" id="verschieben-abbrechen">Abbrechen</button></div>
      </form>` : ''}
    </div>
    ${lehrer ? `
      <h2>Anwesenheitsliste</h2>
      <p class="leise" style="margin-top:-.3rem">Wird automatisch eingetragen, sobald ein Schüler den Unterricht in der App betritt.</p>
      <div class="karte tabelle-scroll" id="anw"></div>` : ''}`;

  if (!lehrer) return;
  const zeichne = (liste) => {
    $('#anw').innerHTML = `<table class="karten-tabelle">
      <tr><th>Schüler</th><th>Status</th><th>Gekommen</th><th>Dauer</th><th>Ändern</th></tr>
      ${liste.map((s) => `<tr>
        <td class="k-titel"><a href="#/schueler/${s.id}">${esc(s.name)}</a> ${s.im_raum ? '<span class="live">im Raum</span>' : ''}</td>
        <td data-label="Status">${statusMarke(s.status)} ${s.auto === 0 ? '<span class="leise" title="von dir geändert">✎</span>' : ''}</td>
        <td data-label="Gekommen">${s.first_join ? fmtZeit(s.first_join) : '–'}</td>
        <td data-label="Dauer">${s.seconds ? `${Math.round(s.seconds / 60)} Min.` : s.im_raum ? 'läuft' : '–'}</td>
        <td data-label="Ändern"><select data-schueler="${s.id}" aria-label="Status für ${esc(s.name)}">
          ${['', 'anwesend', 'verspaetet', 'abwesend', 'entschuldigt'].map((o) => `<option value="${o}">${o ? STATUS_TEXT[o] : '–'}</option>`).join('')}
        </select></td></tr>`).join('')}
    </table>${liste.length ? '' : '<p class="leise">Keine Schüler eingeladen.</p>'}`;
    for (const sel of $$('select[data-schueler]')) sel.onchange = async () => {
      if (!sel.value) return;
      try { await api(`/api/anwesenheit/${t.id}/${sel.dataset.schueler}`, { method: 'PUT', body: { status: sel.value } }); laden(); toast('Gespeichert'); }
      catch (err) { toast(err.message); }
    };
  };
  const laden = async () => zeichne(await api(`/api/anwesenheit/${t.id}`));
  zeichne(t.anwesenheit);
  const iv = setInterval(laden, 10000);
  aufraeumen.push(() => clearInterval(iv));

  if ($('#absagen')) $('#absagen').onclick = async () => { await api(`/api/termine/${t.id}`, { method: 'PATCH', body: { abgesagt: !t.abgesagt } }); zeigen(); };
  const vForm = $('#verschieben-form');
  const vUmschalten = (auf) => { vForm.hidden = !auf; $('#verschieben').setAttribute('aria-expanded', String(auf)); if (auf) $('#neu-beginn').focus(); };
  $('#verschieben').onclick = () => vUmschalten(vForm.hidden);
  $('#verschieben-abbrechen').onclick = () => { vUmschalten(false); $('#verschieben').focus(); };
  vForm.onsubmit = async (e) => {
    e.preventDefault();
    const d = new Date($('#neu-beginn').value);
    if (Number.isNaN(d.getTime())) return toast('Bitte Datum und Uhrzeit wählen');
    try { await api(`/api/termine/${t.id}`, { method: 'PATCH', body: { beginn: d.toISOString() } }); toast(`Verschoben auf ${fmtDatum(d)}, ${fmtZeit(d)} Uhr`); zeigen(); }
    catch (err) { toast(err.message); }
  };
  $('#loeschen').onclick = async () => {
    const serie = !!t.serie && confirm('Dieser Termin gehört zu einer wöchentlichen Serie.\n\nOK = diesen und alle folgenden Termine löschen\nAbbrechen = nur diesen Termin');
    if (!confirm(serie ? 'Wirklich diesen und alle folgenden Termine löschen?' : 'Diesen Termin wirklich löschen? Die Anwesenheit dazu geht verloren.')) return;
    await api(`/api/termine/${t.id}${serie ? '?serie=1' : ''}`, { method: 'DELETE' });
    toast('Gelöscht'); location.hash = '#/termine';
  };
}

// ---------- Anwesenheit (Übersicht) ----------
async function seiteAnwesenheit() {
  const d = await api('/api/anwesenheit');
  const quote = (sid) => {
    let da = 0, alle = 0;
    for (const t of d.termine) {
      const s = d.status[`${t.id}:${sid}`];
      if (!s || s === 'offen') continue;
      alle++; if (s === 'anwesend' || s === 'verspaetet') da++;
    }
    return alle ? `${Math.round((da / alle) * 100)} %` : '–';
  };
  app.innerHTML = `
    <h1>Anwesenheit</h1>
    <p class="leise">Die Anwesenheit wird automatisch eingetragen: Wer den Unterricht über die App betritt, ist <b>anwesend</b> (oder <b>verspätet</b>, wenn mehr als ${INFO.spaet_minuten} Minuten zu spät). Wer bis zum Ende nicht kommt, wird <b>abwesend</b> eingetragen. Ändern kannst du jeden Eintrag beim Termin.</p>
    <div class="karte tabelle-scroll">
      ${d.termine.length && d.schueler.length ? `<table class="matrix">
        <tr><th>Schüler</th>${d.termine.map((t) => `<th><a href="#/termin/${t.id}" title="${esc(t.title)}">${fmtKurz(t.starts_at)}</a></th>`).join('')}<th>Quote</th></tr>
        ${d.schueler.map((s) => `<tr><td><a href="#/schueler/${s.id}">${esc(s.name)}</a></td>
          ${d.termine.map((t) => { const st = d.status[`${t.id}:${s.id}`]; return `<td>${st ? `<span class="punkt s-${st}" title="${STATUS_TEXT[st]}">${STATUS_KURZ[st]}</span>` : ''}</td>`; }).join('')}
          <td><b>${quote(s.id)}</b></td></tr>`).join('')}
      </table>
      <p class="leise" style="margin-bottom:0">${Object.entries(STATUS_KURZ).filter(([k]) => k !== 'offen').map(([k, v]) => `<span class="punkt s-${k}">${v}</span> ${STATUS_TEXT[k]}`).join(' &nbsp; ')}</p>`
      : '<p class="leise">Noch keine vergangenen Termine.</p>'}
    </div>`;
}

// ---------- Schüler (Lehrer) ----------
async function seiteSchueler() {
  const [liste] = await Promise.all([api('/api/schueler'), suren()]);
  app.innerHTML = `
    <h1>Meine Schüler</h1>
    <div class="karte"><p style="margin-top:0">Neue Schüler registrieren sich mit deinem Code <span class="code" style="font-size:1rem">${esc(ICH.invite_code)}</span></p></div>
    <div class="karte tabelle-scroll">
      ${liste.length ? `<table class="karten-tabelle">
        <tr><th>Name</th><th>Hifz gerade bei</th><th>Anwesenheit</th><th></th></tr>
        ${liste.map((s) => `<tr>
          <td class="k-titel"><b>${esc(s.name)}</b><div class="leise">${esc(s.email)}</div></td>
          <td data-label="Hifz">${s.hifz_sura ? `Sure ${s.hifz_sura} <b>${esc(SUREN[s.hifz_sura - 1].name_lat)}</b>, ab Vers ${s.hifz_ayah}` : '<span class="leise">noch nicht eingetragen</span>'}</td>
          <td data-label="Anwesenheit">${s.gesamt ? `${s.da} von ${s.gesamt}` : '–'}</td>
          <td class="k-aktion"><a class="knopf klein" href="#/schueler/${s.id}" aria-label="Hifz von ${esc(s.name)}">Hifz</a></td></tr>`).join('')}
      </table>` : '<p class="leise">Noch keine Schüler.</p>'}
    </div>`;
}

// ---------- Hifz ----------
async function seiteHifz(sid) {
  sid = Number(sid);
  const lehrer = ICH.role === 'lehrer';
  const [h] = await Promise.all([api(`/api/hifz/${sid}`), suren()]);
  const aktuell = h.aktuell[0];
  const gesamtVerse = Object.entries(h.fortschritt).reduce((a, [s, f]) => a + Math.round(f * SUREN[s - 1].verse), 0);
  const fertig = Object.values(h.fortschritt).filter((f) => f >= 1).length;
  const vorschlagSure = aktuell ? aktuell.sura : 114;
  const vorschlagVers = aktuell ? aktuell.ayah : 1;

  app.innerHTML = `
    ${lehrer ? '<p><a href="#/schueler">← Schüler</a></p>' : ''}
    <h1>Hifz ${lehrer ? `– ${esc(h.name)}` : '– mein Fortschritt'}</h1>
    <div class="karte" id="motivation"></div>
    <div class="raster">
      <div class="karte hervor"><div class="leise">Lernt gerade</div>
        ${h.aktuell.length ? h.aktuell.map((a) => `
          <p style="font-size:1.25rem;margin:.3rem 0">Sure ${a.sura}: <b>${esc(SUREN[a.sura - 1].name_lat)}</b>
          <span class="arabisch" style="font-size:1.4rem">${esc(SUREN[a.sura - 1].name_ar)}</span></p>
          <p class="leise" style="margin:0">ab Vers ${a.ayah} von ${SUREN[a.sura - 1].verse}${lehrer ? '' : ` · bei ${esc(a.lehrer)}`} · seit ${fmtKurz(a.updated_at)}</p>
          <a href="#/quran/${a.sura}/${a.ayah}">Im Quran öffnen →</a>`).join('<hr>')
        : '<p>Noch nichts eingetragen.</p>'}
        ${lehrer ? '<p><button class="knopf zweit klein" id="aktuell-aendern">Aktuelle Sure ändern</button></p>' : ''}
      </div>
      <div class="karte"><div class="leise">Auswendig gelernt</div>
        <p style="font-size:2rem;font-weight:700;margin:.2rem 0">${gesamtVerse} <span style="font-size:1rem;font-weight:500">von 6236 Versen</span></p>
        <div class="balken"><div style="width:${(gesamtVerse / 6236) * 100}%"></div></div>
        <p class="leise">${fertig} Suren vollständig</p></div>
    </div>
    ${lehrer ? `
    <div class="karte" id="aktuell-karte" hidden>
      <h3 style="margin-top:0">Bei welcher Sure ist ${esc(h.name)} gerade?</h3>
      <form id="aktuell-form" class="zweispaltig">
        <div><label>Sure</label><select name="sura">${sureOptionen(vorschlagSure)}</select></div>
        <div><label>ab Vers</label><input name="vers" type="number" min="1" value="${vorschlagVers}"></div>
        <div><button class="knopf">Speichern</button></div>
      </form>
    </div>
    <div class="karte">
      <h2 style="margin-top:0">Heute abgehört / gelernt</h2>
      <form id="hifz-form">
        <div class="feld"><label>Art</label><div class="wahl">
          <label><input type="radio" name="art" value="neu" checked> Neuer Abschnitt (Sabaq)</label>
          <label><input type="radio" name="art" value="wiederholung"> Wiederholung (Muraja'a)</label></div></div>
        <div class="feld"><label for="h-sura">Sure</label><select id="h-sura" name="sura">${sureOptionen(vorschlagSure)}</select></div>
        <div class="zweispaltig">
          <div class="feld"><label for="h-von">von Vers</label><input id="h-von" name="von" type="number" min="1" value="${vorschlagVers}" required></div>
          <div class="feld"><label for="h-bis">bis Vers</label><input id="h-bis" name="bis" type="number" min="1" value="${vorschlagVers}" required></div>
        </div>
        <div class="feld"><label for="h-bew">Bewertung</label><select id="h-bew" name="bewertung">
          <option value="">–</option><option>Sehr gut (Mumtaz)</option><option>Gut (Jayyid)</option><option>Befriedigend</option><option>Nochmal wiederholen</option></select></div>
        <div class="feld"><label for="h-notiz">Notiz</label><textarea id="h-notiz" name="notiz" rows="2" placeholder="z. B. Tajwid: Ghunna bei Nun achten"></textarea></div>
        <div id="fehler"></div>
        <button class="knopf">Eintragen</button>
        <span class="leise">Bei „Neuer Abschnitt“ rückt die aktuelle Stelle automatisch weiter.</span>
      </form>
    </div>` : ''}
    ${!lehrer ? '<div class="karte" id="gelernt-karte"></div>' : (Object.keys(h.selbst || {}).length ? `<p class="leise">Davon selbst markiert von ${esc(h.name)}: ${Object.values(h.selbst).reduce((a, v) => a + v.length, 0)} Verse.</p>` : '')}
    <h2>Alle 114 Suren</h2>
    <div class="karte"><div class="hifz-raster">
      ${SUREN.map((s) => { const f = h.fortschritt[s.nr] || 0; const jetzt = h.aktuell.some((a) => a.sura === s.nr);
        return `<a class="hifz-zelle ${f >= 1 ? 'voll' : ''} ${jetzt ? 'jetzt' : ''}" href="#/quran/${s.nr}" title="${s.nr}. ${esc(s.name_lat)}: ${Math.round(f * 100)} %"><div class="fuell" style="height:${f * 100}%"></div><span>${s.nr}</span></a>`; }).join('')}
    </div><p class="leise" style="margin-bottom:0">Gefüllt = gelernt, umrandet = gerade dran.</p></div>
    <h2>Verlauf</h2>
    <div class="karte tabelle-scroll">
      ${h.verlauf.length ? `<table class="karten-tabelle"><tr><th>Datum</th><th>Art</th><th>Stelle</th><th>Bewertung</th><th>Notiz</th>${lehrer ? '<th></th>' : ''}</tr>
        ${h.verlauf.map((v) => `<tr><td class="k-titel"><span class="k-datum">${fmtKurz(v.created_at)}</span> ${v.sura}. ${esc(SUREN[v.sura - 1].name_lat)} ${v.ayah_from}–${v.ayah_to}</td>
          <td data-label="Art">${v.kind === 'neu' ? 'Neu' : 'Wiederholung'}</td>
          <td data-label="Bewertung">${esc(v.rating) || '–'}</td>
          ${v.note ? `<td data-label="Notiz">${esc(v.note)}</td>` : '<td class="k-leer"></td>'}
          ${lehrer ? `<td class="k-aktion"><button class="knopf zweit klein" data-loeschen="${v.id}" aria-label="Eintrag vom ${fmtKurz(v.created_at)} löschen">✕</button></td>` : ''}</tr>`).join('')}
      </table>` : '<p class="leise">Noch keine Einträge.</p>'}
    </div>`;

  motivationKarte($('#motivation'), h.fortschritt, lehrer ? h.name : null).catch(() => {});
  if (!lehrer) { gelerntKarte($('#gelernt-karte'), () => zeigen()); return; }
  const versGrenze = (sel, ...felder) => { const max = SUREN[sel.value - 1].verse; felder.forEach((f) => { f.max = max; }); };
  const hs = $('#h-sura');
  hs.onchange = () => { versGrenze(hs, $('#h-von'), $('#h-bis')); $('#h-von').value = 1; $('#h-bis').value = 1; };
  versGrenze(hs, $('#h-von'), $('#h-bis'));
  $('#aktuell-aendern').onclick = () => { $('#aktuell-karte').hidden = false; };
  $('#aktuell-form').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/hifz-aktuell', { method: 'PUT', body: { ...formDaten(e.target), schueler: sid } }); toast('Gespeichert'); zeigen(); }
    catch (err) { toast(err.message); }
  };
  $('#hifz-form').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/hifz', { method: 'POST', body: { ...formDaten(e.target), schueler: sid } }); toast('Eingetragen'); zeigen(); }
    catch (err) { $('#fehler').innerHTML = `<div class="meldung">${esc(err.message)}</div>`; }
  };
  for (const b of $$('[data-loeschen]')) b.onclick = async () => {
    if (!confirm('Eintrag löschen?')) return;
    await api(`/api/hifz/${b.dataset.loeschen}`, { method: 'DELETE' }); zeigen();
  };
}

// ---------- Quran ----------
async function seiteQuran() {
  const [liste, st] = await Promise.all([suren(), api('/api/quran/status')]);
  app.innerHTML = `
    <h1>Der Quran</h1>
    ${st.deutsch ? `<p class="leise">Arabischer Text mit deutscher Übersetzung von ${esc(st.deutsch)}.</p>`
      : '<div class="karte hervor">Keine deutsche Übersetzung vorhanden.</div>'}
    <div class="knopfreihe" style="margin-bottom:.6rem">
      <a class="knopf zweit" href="#/suche">${ico('suche', 'klein')}Im Quran suchen</a>
      <a class="knopf zweit" href="#/lesezeichen">${ico('lesezeichen', 'klein')}Lesezeichen</a>
      <a class="knopf zweit" href="#/playlist">${ico('liste', 'klein')}Wiedergabeliste</a>
      ${ICH && ICH.role === 'schueler' ? `<a class="knopf zweit" href="#/hifz">${ico('lernen', 'klein')}Mein Hifz</a>` : ''}
    </div>
    <div class="werkzeug"><input id="suche" type="search" placeholder="Sure filtern (Name oder Nummer) – Enter sucht im ganzen Quran" style="flex:1"></div>
    <div class="suren" id="suren">${liste.map((s) => `
      <a class="sure-kachel" href="#/quran/${s.nr}" data-suche="${esc(`${s.nr} ${s.name_lat} ${s.name_de}`.toLowerCase())}">
        <span class="sure-nr">${s.nr}</span>
        <span><b>${esc(s.name_lat)}</b><br><span class="leise">${esc(s.name_de)} · ${s.verse} Verse</span></span>
        <span class="arabisch">${esc(s.name_ar)}</span></a>`).join('')}</div>`;
  $('#suche').onkeydown = (e) => { if (e.key === 'Enter' && e.target.value.trim()) location.hash = `#/suche?q=${encodeURIComponent(e.target.value.trim())}`; };
  const gel = await DATEN.get('gelernt');
  for (const k of $$('.sure-kachel')) {
    const nrK = Number(k.getAttribute('href').split('/').pop());
    const n = (gel[nrK] || []).length;
    if (n) k.insertAdjacentHTML('beforeend', `<span class="gelernt-marke" title="${n} Verse auswendig">${n >= SUREN[nrK - 1].verse ? '✓' : `${Math.round((n / SUREN[nrK - 1].verse) * 100)}%`}</span>`);
  }
  $('#suche').oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    for (const k of $$('.sure-kachel')) k.hidden = q && !k.dataset.suche.includes(q);
  };
}

const BASMALA = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
function versHtml(s, v, deutsch, info) {
  // info = { lz: Set der Lesezeichen-Verse, gel: Set der gelernten Verse } → mit Kopfzeile und Aktionsmenü
  const lz = info?.lz.has(v.nr), gel = info?.gel.has(v.nr);
  if (!info) {
    return `<div class="vers" id="v${v.nr}" data-vers="${v.nr}">
      <div class="vers-ar" lang="ar">${esc(arQuran(v.ar))} <span class="vers-nr">${v.nr}</span></div>
      ${deutsch && v.de !== null ? `<div class="vers-de"><b>${s.nr}:${v.nr}</b> ${esc(v.de)}</div>` : ''}</div>`;
  }
  return `<article class="vers ${gel ? 'gelernt' : ''} ${lz ? 'lz' : ''}" id="v${v.nr}" data-vers="${v.nr}" aria-label="Vers ${s.nr}:${v.nr}">
    <div class="vers-kopfzeile">
      <span class="stelle">${s.nr}:${v.nr}<span class="marke-gelernt">${ico('haken', 'klein')}gelernt</span><span class="marke-lz" title="Lesezeichen">${ico('lesezeichen', 'klein')}</span></span>
      ${versMenue(s.nr, v.nr, { lz, gel })}</div>
    <div class="vers-ar" lang="ar">${esc(arQuran(v.ar))} <span class="vers-nr">${v.nr}</span></div>
    ${deutsch && v.de !== null ? `<div class="vers-de">${esc(v.de)}</div>` : ''}</article>`;
}
function versMenue(sura, ayah, { lz, gel }) {
  const id = `menue-${sura}-${ayah}`;
  return `<div class="vers-menue-wrap" data-s="${sura}" data-a="${ayah}">
    <button type="button" class="punkte" aria-expanded="false" aria-controls="${id}" aria-label="Aktionen für Vers ${ayah}">${ico('punkte')}</button>
    <div class="menue" id="${id}" hidden>
      <button type="button" data-akt="spielen">${ico('play')}Ab hier anhören</button>
      <button type="button" data-akt="lesezeichen" class="${lz ? 'an' : ''}" aria-pressed="${!!lz}">${ico('lesezeichen')}<span class="wenn-aus">Lesezeichen setzen</span><span class="wenn-an">Lesezeichen entfernen</span></button>
      <button type="button" data-akt="gelernt" class="${gel ? 'an' : ''}" aria-pressed="${!!gel}">${ico('haken')}<span class="wenn-aus">Als gelernt markieren</span><span class="wenn-an">Gelernt-Markierung entfernen</span></button>
      <button type="button" data-akt="playlist">${ico('plus')}Zur Wiedergabeliste</button>
    </div></div>`;
}
// Drei-Punkte-Menüs: öffnen, schließen (Klick daneben, Escape), nach einer Aktion zu
function versMenuesBinden(container) {
  const zu = (ausser) => {
    for (const k of $$('.punkte[aria-expanded="true"]', container)) {
      if (k === ausser) continue;
      k.setAttribute('aria-expanded', 'false');
      $('#' + k.getAttribute('aria-controls')).hidden = true;
    }
  };
  container.addEventListener('click', (e) => {
    const k = e.target.closest('.punkte');
    if (k) {
      zu(k);
      const offen = k.getAttribute('aria-expanded') === 'true';
      k.setAttribute('aria-expanded', String(!offen));
      const m = $('#' + k.getAttribute('aria-controls'));
      m.hidden = offen;
      if (!offen) $('button', m).focus();
      return;
    }
    if (e.target.closest('.menue [data-akt]')) setTimeout(() => zu(), 0);
  });
  const draussen = (e) => { if (!e.target.closest('.vers-menue-wrap')) zu(); };
  const taste = (e) => {
    if (e.key !== 'Escape') return;
    const k = $('.punkte[aria-expanded="true"]', container);
    if (k) { zu(); k.focus(); }
  };
  document.addEventListener('click', draussen);
  document.addEventListener('keydown', taste);
  aufraeumen.push(() => { document.removeEventListener('click', draussen); document.removeEventListener('keydown', taste); });
}

async function seiteSure(nr, vers) {
  nr = Number(nr);
  await suren();
  const [s, lzListe, gelAlle] = await Promise.all([api(`/api/suren/${nr}`), DATEN.get('lesezeichen'), DATEN.get('gelernt')]);
  const info = { lz: new Set(lzListe.filter((l) => l.sura === nr).map((l) => l.ayah)), gel: new Set(gelAlle[nr] || []) };
  let ansicht = localStorage.getItem('quran-ansicht') || 'beide';
  const zeichne = () => {
    info.lz = new Set(DATEN.cache.lesezeichen.filter((l) => l.sura === nr).map((l) => l.ayah));
    info.gel = new Set(DATEN.cache.gelernt[nr] || []);
    $('#verse').innerHTML = s.verse.map((v) => versHtml(s, v, ansicht !== 'arabisch', info)).join('');
    $('#verse').classList.toggle('nur-de', ansicht === 'deutsch');
    for (const el of $$('.vers-ar')) el.hidden = ansicht === 'deutsch';
  };
  app.innerHTML = `
    <div class="lese-leiste">
      <a class="rund" href="#/quran" aria-label="Zurück zu den Suren">${ico('zurueck')}</a>
      <select id="sure-wahl" class="sure-wahl-neu" aria-label="Sure wählen">${sureOptionen(nr)}</select>
      <button type="button" class="rund" id="optionen-knopf" aria-expanded="false" aria-controls="lese-optionen" aria-label="Ansicht, Schriftgröße und Sure-Optionen">${ico('schrift')}</button>
      <button type="button" class="rund voll" id="sure-hoeren" aria-label="Sure anhören">${ico('play')}</button>
    </div>
    <div class="lese-optionen" id="lese-optionen" hidden>
      <div class="feld"><label for="ansicht">Ansicht</label>
        <select id="ansicht"><option value="beide">Arabisch + Deutsch</option><option value="arabisch">Nur Arabisch</option><option value="deutsch">Nur Deutsch</option></select></div>
      <div class="knopfreihe">${schriftRegler()}</div>
      <div class="knopfreihe">
        <button type="button" class="knopf zweit klein" id="sure-alle-gelernt"></button>
        <button type="button" class="knopf zweit klein" id="sure-playlist">${ico('plus', 'klein')}Ganze Sure zur Wiedergabeliste</button></div>
    </div>
    <div class="sure-kopf kompakt"><div class="arabisch" lang="ar" dir="rtl">سورة ${esc(s.name_ar)}</div>
      <div><b>${s.nr}. ${esc(s.name_lat)}</b> – ${esc(s.name_de)}</div>
      <div class="meta">${s.verse.length} Verse · ${esc(s.ort)}</div>
      <div class="balken lern" aria-hidden="true"><div id="sure-balken"></div></div>
      <div class="meta" id="sure-gelernt"></div></div>
    ${nr !== 1 && nr !== 9 ? `<p class="basmala arabisch">${BASMALA}</p>` : ''}


    <div id="verse"></div>
    ${s.uebersetzung ? `<p class="leise">Übersetzung: ${esc(s.uebersetzung)}</p>` : ''}
    <div class="knopfreihe" style="justify-content:space-between;margin-top:1rem">
      ${nr > 1 ? `<a class="knopf zweit" href="#/quran/${nr - 1}">← ${esc(SUREN[nr - 2].name_lat)}</a>` : '<span></span>'}
      ${nr < 114 ? `<a class="knopf zweit" href="#/quran/${nr + 1}">${esc(SUREN[nr].name_lat)} →</a>` : ''}
    </div>`;
  $('#ansicht').value = ansicht;
  const gelerntKopf = () => {
    const n = (DATEN.cache.gelernt[nr] || []).length;
    $('#sure-gelernt').textContent = `${n} von ${s.verse.length} auswendig`;
    $('#sure-balken').style.width = `${Math.round((n / s.verse.length) * 100)}%`;
    $('#sure-alle-gelernt').textContent = n >= s.verse.length ? '✓ Ganze Sure gelernt – Markierung entfernen' : '✓ Ganze Sure als gelernt markieren';
  };
  zeichne(); gelerntKopf();
  schriftReglerBinden(app);
  versAktionenBinden($('#verse'), gelerntKopf);
  versMenuesBinden($('#verse'));
  $('#optionen-knopf').onclick = (e) => {
    const offen = e.currentTarget.getAttribute('aria-expanded') === 'true';
    e.currentTarget.setAttribute('aria-expanded', String(!offen));
    $('#lese-optionen').hidden = offen;
  };
  $('#sure-alle-gelernt').onclick = async () => {
    const alle = (DATEN.cache.gelernt[nr] || []).length >= s.verse.length;
    await gelerntSetzen(nr, 1, s.verse.length, !alle);
    toast(alle ? 'Markierung entfernt' : `✓ ${s.name_lat} als auswendig gelernt markiert`);
    zeichne(); gelerntKopf();
  };
  $('#sure-playlist').onclick = () => playlistHinzu({ sura: nr, von: 1, bis: s.verse.length });
  $('#ansicht').onchange = (e) => { ansicht = e.target.value; localStorage.setItem('quran-ansicht', ansicht); zeichne(); };
  $('#sure-wahl').onchange = (e) => { location.hash = `#/quran/${e.target.value}`; };
  $('#sure-hoeren').onclick = () => PLAYER.spielen(nr, Number(vers) || 1);
  $('#verse').ondblclick = (e) => { const v = e.target.closest('.vers'); if (v) PLAYER.spielen(nr, Number(v.dataset.vers)); };
  const markieren = () => $$('#verse .vers').forEach((el) => el.classList.toggle('spielt', PLAYER.sure?.nr === nr && !PLAYER.audio.paused && Number(el.dataset.vers) === PLAYER.vers));
  PLAYER.beimWechsel.push(markieren);
  aufraeumen.push(() => { PLAYER.beimWechsel = PLAYER.beimWechsel.filter((f) => f !== markieren); });
  if (vers) {
    const el = $(`#v${vers}`);
    if (el) { el.classList.add('markiert'); setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); }
  }
}

// ---------- Konto ----------
function geraetName(ua = '') {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const system = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return { name: system ? `${browser} auf ${system}` : browser === 'Browser' ? 'Unbekanntes Gerät' : browser, handy: /Android|iPhone|iPad|Mobile/.test(ua) };
}
const vorWann = (d) => {
  const t = Math.floor((Date.now() - new Date(d)) / 86400000);
  return t <= 0 ? 'heute' : t === 1 ? 'gestern' : `vor ${t} Tagen`;
};

async function seiteKonto() {
  const lehrer = ICH.role === 'lehrer';
  const [sitzungen, meineLehrer] = await Promise.all([api('/api/konto/sitzungen'), lehrer ? [] : api('/api/meine-lehrer')]);
  const kalender = () => `${location.origin}${ICH.kalender}`;
  const andere = sitzungen.filter((x) => !x.diese).length;
  app.innerHTML = `
    <h1>Konto</h1>
    <section class="karte">
      <div class="profil"><div class="avatar" aria-hidden="true">${esc((ICH.name.trim()[0] || '?').toUpperCase())}</div>
        <div><b>${esc(ICH.name)}</b><div class="leise">${esc(ICH.email)}</div>
          <div class="leise" style="font-size:.88rem">${lehrer ? 'Lehrer' : `Schüler${meineLehrer.length ? ` · bei ${esc(meineLehrer.map((l) => l.name).join(', '))}` : ''}`}</div></div></div>
      <div class="zeile-knoepfe" style="margin-top:.9rem">
        <button type="button" class="knopf zweit klein" id="name-knopf" aria-expanded="false" aria-controls="name-form">Name ändern</button>
        <button type="button" class="knopf zweit klein" id="email-knopf" aria-expanded="false" aria-controls="email-form">E-Mail ändern</button></div>
      <form id="name-form" hidden style="margin-top:.8rem">
        <div class="feld"><label for="neuer-name">Name</label><input id="neuer-name" name="name" required maxlength="80" autocomplete="name" value="${esc(ICH.name)}"></div>
        <button class="knopf">Name speichern</button></form>
      <form id="email-form" hidden style="margin-top:.8rem">
        <div class="feld"><label for="neue-email">Neue E-Mail-Adresse</label><input id="neue-email" name="email" type="email" required autocomplete="email"></div>
        <div class="feld"><label for="email-pw">Zur Bestätigung dein Passwort</label><input id="email-pw" name="passwort" type="password" required autocomplete="current-password"></div>
        <button class="knopf">E-Mail speichern</button></form>
    </section>

    ${lehrer ? `
    <h2 class="abschnitt">Schüler einladen</h2>
    <section class="karte">
      <p style="margin-top:0">Dein Lehrer-Code: <span class="code" style="font-size:1rem">${esc(ICH.invite_code)}</span></p>
      <button type="button" class="knopf zweit klein" id="link-kopieren">${ico('link', 'klein')}Einladungslink kopieren</button>
    </section>` : `
    <h2 class="abschnitt">Lehrer</h2>
    <section class="karte">
      <p style="margin:0 0 .5rem">${meineLehrer.length ? 'Mit einem weiteren Lehrer verbinden' : 'Mit deinem Lehrer verbinden'}</p>
      <form id="beitritt" class="feld-zeile"><input name="code" placeholder="Lehrer-Code" aria-label="Lehrer-Code" required style="text-transform:uppercase"><button class="knopf">Verbinden</button></form>
    </section>`}

    <h2 class="abschnitt">Sicherheit</h2>
    <section class="karte liste-karte">
      <button type="button" class="zeile" id="pw-knopf" aria-expanded="false" aria-controls="pw-form">${ico('schluessel')}<span class="txt">Passwort ändern<small>Meldet alle anderen Geräte ab</small></span>${ico('rechts', 'klein pfeil')}</button>
      <form id="pw-form" class="konto-form" hidden>
        <div class="feld"><label for="pw-alt">Bisheriges Passwort</label><input id="pw-alt" name="alt" type="password" required autocomplete="current-password"></div>
        <div class="feld"><label for="pw-neu">Neues Passwort</label><input id="pw-neu" name="neu" type="password" required minlength="8" autocomplete="new-password"><div class="leise">Mindestens 8 Zeichen.</div></div>
        <button class="knopf">Passwort speichern</button>
      </form>
      ${sitzungen.map((x) => { const g = geraetName(x.geraet); return `
        <div class="zeile">${ico(g.handy ? 'handy' : 'laptop')}<div class="txt">${esc(g.name)}<small>${x.diese ? '<span class="punkt-gruen"></span>Dieses Gerät · aktiv' : `zuletzt ${vorWann(x.zuletzt)}`}</small></div>${x.diese ? '' : `<button type="button" class="knopf-text" data-geraet="${x.id}" aria-label="${esc(g.name)} abmelden">Abmelden</button>`}</div>`; }).join('')}
      ${andere ? `<div class="zeile"><div class="txt" style="text-align:center"><button type="button" class="knopf-text" id="andere-abmelden">Auf allen anderen Geräten abmelden</button></div></div>` : ''}
    </section>

    <h2 class="abschnitt">Kalender</h2>
    <section class="karte liste-karte">
      <div class="zeile">${ico('kalender')}<div class="txt">Termine im Handy-Kalender<small>Privater Link zum Abonnieren</small></div><button type="button" class="knopf-text" id="kal-kopieren">Kopieren</button></div>
      <p class="leise konto-form" style="font-size:.83rem;margin:0;border-bottom:1px solid var(--linie)">Google Kalender: „Per URL hinzufügen“. iPhone: Einstellungen → Kalender → Accounts → Kalenderabo. Termine erscheinen dort mit Erinnerung 15 Minuten vorher.</p>
      <button type="button" class="zeile" id="kal-neu">${ico('link')}<span class="txt">Neuen Link erzeugen<small>Der alte Link funktioniert danach nicht mehr</small></span>${ico('rechts', 'klein pfeil')}</button>
    </section>

    <h2 class="abschnitt">Meine Daten</h2>
    <section class="karte liste-karte">
      <a class="zeile" href="/api/konto/export" download="quraning-meine-daten.json">${ico('download')}<span class="txt">Daten herunterladen<small>Konto, Lesezeichen, Hifz, Termine, Anwesenheit (JSON)</small></span>${ico('rechts', 'klein pfeil')}</a>
      <a class="zeile" href="#/einstellungen">${ico('einstellungen')}<span class="txt">Einstellungen<small>Erinnerungen, Sperrbildschirm, Schrift, Farbwelt</small></span>${ico('rechts', 'klein pfeil')}</a>
    </section>

    <section class="karte liste-karte gefahr-karte" style="margin-top:1.3rem">
      <button type="button" class="zeile" id="abmelden">${ico('abmelden')}<span class="txt">Abmelden</span></button>
      <button type="button" class="zeile gefahr" id="loeschen-knopf" aria-expanded="false" aria-controls="loeschen-form">${ico('muell')}<span class="txt">Konto löschen<small>${lehrer
        ? 'Löscht auch deine Termine sowie die Hifz-Einträge und Anwesenheit, die du für deine Schüler angelegt hast.'
        : 'Löscht auch Hifz-Einträge und Anwesenheit, die deine Lehrer zu dir angelegt haben.'} Nicht umkehrbar.</small></span></button>
      <form id="loeschen-form" class="konto-form" hidden>
        <p style="margin-top:0">Lade vorher deine Daten herunter, wenn du sie behalten möchtest.</p>
        <div class="feld"><label for="loeschen-pw">Zur Bestätigung dein Passwort</label><input id="loeschen-pw" name="passwort" type="password" required autocomplete="current-password"></div>
        <button class="knopf rot">Konto endgültig löschen</button>
      </form>
    </section>`;

  const aufklappen = (knopf, form) => {
    $(knopf).onclick = (e) => {
      const offen = e.currentTarget.getAttribute('aria-expanded') === 'true';
      e.currentTarget.setAttribute('aria-expanded', String(!offen));
      $(form).hidden = offen;
      if (!offen) $('input', $(form)).focus();
    };
  };
  aufklappen('#pw-knopf', '#pw-form');
  aufklappen('#name-knopf', '#name-form');
  aufklappen('#email-knopf', '#email-form');
  $('#name-form').onsubmit = async (e) => {
    e.preventDefault();
    try { const r = await api('/api/konto/name', { method: 'PUT', body: formDaten(e.target) }); ICH.name = r.name; offlineKontoMerken(ICH); toast('Name gespeichert'); zeigen(); }
    catch (err) { toast(err.message); }
  };
  $('#email-form').onsubmit = async (e) => {
    e.preventDefault();
    try { const r = await api('/api/konto/email', { method: 'PUT', body: formDaten(e.target) }); ICH.email = r.email; toast('E-Mail gespeichert. Melde dich ab jetzt damit an.'); zeigen(); }
    catch (err) { toast(err.message); }
  };
  for (const b of $$('[data-geraet]')) b.onclick = async () => {
    try { await api(`/api/konto/sitzungen/${b.dataset.geraet}`, { method: 'DELETE' }); toast('Gerät abgemeldet'); zeigen(); }
    catch (err) { toast(err.message); }
  };
  aufklappen('#loeschen-knopf', '#loeschen-form');
  if (lehrer) {
    $('#link-kopieren').onclick = async () => {
      const link = `${location.origin}${location.pathname}?lehrer=${ICH.invite_code}`;
      try { await navigator.clipboard.writeText(link); toast('Link kopiert'); } catch { prompt('Einladungslink:', link); }
    };
  } else {
    $('#beitritt').onsubmit = async (e) => {
      e.preventDefault();
      try { const r = await api('/api/lehrer/beitreten', { method: 'POST', body: formDaten(e.target) }); toast(`Du bist jetzt bei ${r.lehrer}`); zeigen(); }
      catch (err) { toast(err.message); }
    };
  }
  $('#pw-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/konto/passwort', { method: 'PUT', body: formDaten(e.target) });
      toast('Passwort geändert. Andere Geräte sind abgemeldet.');
      zeigen();
    } catch (err) { toast(err.message); }
  };
  if ($('#andere-abmelden')) $('#andere-abmelden').onclick = async () => {
    try { await api('/api/konto/sitzungen', { method: 'DELETE' }); toast('Andere Geräte sind abgemeldet.'); zeigen(); }
    catch (err) { toast(err.message); }
  };
  $('#kal-kopieren').onclick = async () => { try { await navigator.clipboard.writeText(kalender()); toast('Link kopiert'); } catch { prompt('Kalender-Link:', kalender()); } };
  $('#kal-neu').onclick = async () => {
    if (!confirm('Neuen Kalender-Link erzeugen? Kalender, die den alten Link abonniert haben, bekommen dann keine Termine mehr.')) return;
    try { const r = await api('/api/konto/kalender-neu', { method: 'POST' }); ICH.kalender = r.kalender; toast('Neuer Link erzeugt. Bitte im Kalender neu abonnieren.'); }
    catch (err) { toast(err.message); }
  };
  $('#abmelden').onclick = async () => { await erinnerungAusschalten(); await api('/api/abmelden', { method: 'POST' }).catch(() => {}); ICH = null; lokaleDatenEntfernen(); navAufbauen(); location.hash = '#/anmelden'; zeigen(); };
  $('#loeschen-form').onsubmit = async (e) => {
    e.preventDefault();
    if (!confirm('Konto wirklich endgültig löschen? Das kann nicht rückgängig gemacht werden.')) return;
    try {
      await api('/api/konto', { method: 'DELETE', body: formDaten(e.target) });
      ICH = null; lokaleDatenEntfernen(); navAufbauen(); location.hash = '#/anmelden'; zeigen();
      toast('Dein Konto wurde gelöscht.');
    } catch (err) { toast(err.message); }
  };
}

// ---------- Einstellungen ----------
async function seiteEinstellungen() {
  const st = await api('/api/quran/status');
  app.innerHTML = `
    <h1>Einstellungen</h1>
    <a class="karte zeile" href="#/konto" style="padding:.9rem 1.1rem">${ico('person')}<span class="txt"><b>Konto</b><small>${esc(ICH.name)} · Passwort, Geräte, Kalender-Link, Daten, Abmelden</small></span>${ico('rechts', 'klein pfeil')}</a>
    <div class="karte"><h2 class="mit-symbol" style="margin-top:0">${ico('glocke')}Erinnerungen</h2>
      <p>Du bekommst eine Nachricht <b>24 Stunden</b> und <b>15 Minuten</b> vor jedem Termin – auch wenn die App geschlossen ist.</p>
      <div id="erinnerung-status"></div>
      <p class="leise" style="margin-bottom:0">Termine auch im Handy-Kalender: Den privaten Link findest du unter <a href="#/konto">Konto → Kalender</a>.</p></div>
    <div class="karte"><h2 class="mit-symbol" style="margin-top:0">${ico('schrift')}Schriftgröße</h2>
      <p>Arabisch und Deutsch getrennt einstellen:</p>
      <div class="knopfreihe">${schriftRegler()}</div>
      <div class="vers" style="margin-top:.8rem"><div class="vers-ar">بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ <span class="vers-nr">1</span></div>
        <div class="vers-de">So groß erscheint der deutsche Text.</div></div></div>
    <div class="karte"><h2 class="mit-symbol" style="margin-top:0">${ico('palette')}Farbwelt</h2><div id="themen"></div></div>
    <div class="karte" id="sperr"><h2 class="mit-symbol" style="margin-top:0">${ico('handy')}Vers auf dem Sperrbildschirm</h2>
      <p>Jeden Tag zur gewählten Uhrzeit erscheint ein Vers als Nachricht auf deinem Sperrbildschirm.</p>
      <form id="sperr-form">
        <div class="feld"><label>Welcher Vers?</label><div class="wahl">
          <label><input type="radio" name="vers_art" value="motivation"> Motivierender Vers des Tages</label>
          <label><input type="radio" name="vers_art" value="hifz"> Der Vers, den ich gerade lerne</label></div></div>
        <div class="zweispaltig">
          <div class="feld"><label for="vers-zeit">Uhrzeit</label><input id="vers-zeit" name="vers_zeit" type="time" value="07:00"></div>
          <div class="feld"><label for="vers-an">Täglicher Vers</label><select id="vers-an" name="an"><option value="1">An</option><option value="0">Aus</option></select></div>
        </div>
        <button class="knopf">Speichern</button> <span class="leise">Dafür müssen die Erinnerungen oben eingeschaltet sein.</span>
      </form>
      <h3>Als Sperrbildschirm-Bild</h3>
      <p class="leise">Erzeugt ein Bild mit dem Vers in Handygröße. Speichere es und lege es in den Handy-Einstellungen als Hintergrund für den Sperrbildschirm fest.</p>
      <div class="knopfreihe"><button class="knopf zweit" data-bild="motivation">${ico('handy', 'klein')}Bild: Vers des Tages</button><button class="knopf zweit" data-bild="hifz">${ico('handy', 'klein')}Bild: mein Lernvers</button></div>
    </div>
    ${ICH.is_admin ? `
    <div class="karte"><h2 class="mit-symbol" style="margin-top:0">${ico('quran')}Deutsche Quran-Übersetzung</h2>
      <p>Aktuell: <b>${esc(st.deutsch || '–')}</b> (alle 6236 Verse, in der App enthalten – funktioniert auch ohne Internet).
        ${st.eigene ? '<button type="button" class="knopf zweit klein" id="ue-zurueck">Zurück zu Bubenheim &amp; Elyas</button>' : ''}</p>
      <p class="leise">Du musst nichts tun. Nur falls du eine <b>andere</b> Übersetzung möchtest, kannst du sie hier als Textdatei hochladen, z. B. Max Henning oder Ibn Rassoul: eine Zeile pro Vers im Format <code>Sure|Vers|Text</code> (so wie die Übersetzungsdateien von tanzil.net), oder als JSON. Die Datei muss alle 6236 Verse enthalten.</p>
      <form id="ue-form">
        <div class="feld"><label for="ue-quelle">Name der Übersetzung</label><input id="ue-quelle" list="ue-namen" value="Max Henning">
          <datalist id="ue-namen"><option value="Frank Bubenheim und Nadeem Elyas"><option value="Max Henning"><option value="Muhammad Ibn Ahmad Ibn Rassoul"></datalist></div>
        <div class="feld"><label for="ue-datei">Datei</label><input id="ue-datei" type="file" accept=".txt,.json,text/plain,application/json" required></div>
        <div id="ue-meldung"></div>
        <button class="knopf">Hochladen</button>
      </form></div>` : ''}
    <div class="karte"><h2 style="margin-top:0">Als App installieren</h2>
      <p class="leise">Android/Chrome: Menü ⋮ → „App installieren“. iPhone/Safari: Teilen → „Zum Home-Bildschirm“. Auf dem iPhone kommen Erinnerungen nur, wenn die App so installiert ist.</p>
      <button class="knopf zweit" id="installieren" hidden>App installieren</button></div>`;

  erinnerungAnzeigen($('#erinnerung-status'), true).catch(() => {});
  schriftReglerBinden(app);
  themenWahl($('#themen'));
  const e = await api('/api/einstellungen');
  const sf = $('#sperr-form');
  $(`input[name=vers_art][value=${e.vers_art}]`, sf).checked = true;
  if (e.vers_zeit) $('#vers-zeit').value = e.vers_zeit;
  $('#vers-an').value = e.vers_zeit ? '1' : '0';
  sf.onsubmit = async (ev) => {
    ev.preventDefault();
    const d = formDaten(sf);
    try {
      await api('/api/einstellungen', { method: 'PUT', body: { vers_art: d.vers_art, vers_zeit: d.an === '1' ? d.vers_zeit : null, zeitzone: ZEITZONE } });
      toast(d.an === '1' ? `Jeden Tag um ${d.vers_zeit} Uhr kommt dein Vers` : 'Täglicher Vers ist aus');
    } catch (err) { toast(err.message); }
  };
  for (const b of $$('[data-bild]')) b.onclick = () => sperrbildErstellen(b.dataset.bild);
  if (installEvent) { $('#installieren').hidden = false; $('#installieren').onclick = () => installEvent.prompt(); }
  if ($('#ue-zurueck')) $('#ue-zurueck').onclick = async () => { await api('/api/quran/uebersetzung', { method: 'DELETE' }); toast('Bubenheim & Elyas ist wieder aktiv'); zeigen(); };
  const f = $('#ue-form');
  if (f) f.onsubmit = async (e) => {
    e.preventDefault();
    const datei = $('#ue-datei').files[0];
    $('#ue-meldung').innerHTML = '<p class="leise">Wird geprüft …</p>';
    try {
      const r = await fetch(`/api/quran/uebersetzung?quelle=${encodeURIComponent($('#ue-quelle').value)}`, { method: 'POST', body: await datei.text(), headers: { 'Content-Type': 'text/plain' } });
      const d = await r.json();
      if (!r.ok) throw new Error(d.fehler);
      $('#ue-meldung').innerHTML = `<div class="meldung gut">Fertig: ${d.verse} Verse eingespielt.</div>`;
    } catch (err) { $('#ue-meldung').innerHTML = `<div class="meldung">${esc(err.message)}</div>`; }
  };
}

// ---------- Erinnerungen (Push) ----------
let swReg = null;
let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; });

function base64ZuBytes(b64) {
  const p = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function erinnerungAnzeigen(el, mitTest = false) {
  if (!el) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !swReg) {
    el.innerHTML = '<p class="leise">Dieser Browser kann keine Push-Erinnerungen. Nutze das Kalender-Abo unter „Mehr“ – dein Handy-Kalender erinnert dich dann.</p>';
    return;
  }
  const abo = await swReg.pushManager.getSubscription();
  if (Notification.permission === 'denied') {
    el.innerHTML = '<p class="leise">Benachrichtigungen sind im Browser blockiert. Erlaube sie in den Website-Einstellungen.</p>';
  } else if (abo) {
    el.innerHTML = `<p class="meldung gut" style="margin:0 0 .5rem">Erinnerungen sind auf diesem Gerät an.</p>
      <div class="knopfreihe">${mitTest ? '<button type="button" class="knopf zweit klein" id="push-test">Test-Erinnerung senden</button>' : ''}<button type="button" class="knopf zweit klein" id="push-aus">Ausschalten</button></div>`;
    await api('/api/push/abo', { method: 'POST', body: abo.toJSON() }).catch(() => {});
    if (mitTest) $('#push-test', el).onclick = () => api('/api/push/test', { method: 'POST' }).then(() => toast('Gesendet'));
    $('#push-aus', el).onclick = async () => { await erinnerungAusschalten(); toast('Erinnerungen auf diesem Gerät aus'); erinnerungAnzeigen(el, mitTest); };
  } else {
    el.innerHTML = `<p>Lass dich vor jedem Unterricht erinnern.</p><button class="knopf" id="push-an">${ico('glocke', 'klein')}Erinnerungen einschalten</button>`;
    $('#push-an', el).onclick = async () => { if (await erinnerungEinschalten()) erinnerungAnzeigen(el, mitTest); };
  }
}
async function erinnerungEinschalten() {
  try {
    const { schluessel } = await api('/api/push/schluessel');
    const neu = await swReg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ZuBytes(schluessel) });
    await api('/api/push/abo', { method: 'POST', body: neu.toJSON() });
    toast('Erinnerungen eingeschaltet');
    return true;
  } catch (e) { toast(Notification.permission === 'denied' ? 'Benachrichtigungen wurden nicht erlaubt.' : `Ging nicht: ${e.message}`); return false; }
}
// Abo dieses Geräts beim Server löschen und im Browser beenden (auch beim Abmelden, damit keine
// Erinnerungen mit Termintiteln an ein Gerät gehen, an dem niemand mehr angemeldet ist)
async function erinnerungAusschalten() {
  try {
    const abo = swReg && await swReg.pushManager.getSubscription();
    if (!abo) return;
    await api('/api/push/abo', { method: 'DELETE', body: { endpoint: abo.endpoint } }).catch(() => {});
    await abo.unsubscribe();
  } catch {}
}
// Startseite: nur ein kleiner Knopf, solange Erinnerungen noch nicht an sind (sonst nichts)
async function erinnerungHinweis(el) {
  if (!el || !swReg || !('PushManager' in window) || Notification.permission === 'denied') return;
  const abo = await swReg.pushManager.getSubscription();
  if (abo) { api('/api/push/abo', { method: 'POST', body: abo.toJSON() }).catch(() => {}); return; }
  el.innerHTML = `<button type="button" class="knopf zweit klein" style="margin-top:.7rem">${ico('glocke', 'klein')}Erinnerung vor dem Unterricht einschalten</button>`;
  $('button', el).onclick = async () => { if (await erinnerungEinschalten()) el.innerHTML = ''; };
}

// Erinnerung in der geöffneten App: Banner, wenn ein Termin bald beginnt
let bannerTermine = [];
async function bannerLaden() {
  if (!ICH) return;
  try { bannerTermine = (await api('/api/termine')).filter((t) => !t.abgesagt); } catch {}
}
function bannerPruefen() {
  const b = $('#banner');
  if (!ICH || location.hash.startsWith('#/raum/')) { b.hidden = true; return; }
  const jetzt = Date.now();
  const t = bannerTermine.find((x) => new Date(x.beginn) - jetzt < 15 * 60000 && new Date(x.ende) > jetzt);
  if (!t) { b.hidden = true; return; }
  const laeuft = new Date(t.beginn) <= jetzt;
  b.innerHTML = `<span class="info-zeile">${ico('glocke', 'klein')}<span>${esc(t.titel)} ${laeuft ? 'läuft gerade' : `beginnt in ${bisDahin(t.beginn)}`}</span></span><a class="knopf klein" href="#/raum/${t.id}">Jetzt beitreten</a>`;
  b.hidden = false;
}

// ---------- Unterrichtsraum (Video) ----------
async function seiteRaum(id) {
  id = Number(id);
  const t = await api(`/api/termine/${id}`);
  if (!t.raum.offen) {
    app.innerHTML = `<p><a href="#/termin/${id}">← Termin</a></p><h1>${esc(t.titel)}</h1>
      <div class="karte"><p>${esc(t.raum.grund)}</p>${t.raum.oeffnetUm ? `<p>Der Raum öffnet um <b>${fmtZeit(t.raum.oeffnetUm)} Uhr</b> (in <span id="cd"></span>).</p>` : ''}</div>`;
    if (t.raum.oeffnetUm) {
      const iv = setInterval(() => {
        if (new Date(t.raum.oeffnetUm) <= Date.now()) { clearInterval(iv); zeigen(); return; }
        $('#cd').textContent = bisDahin(t.raum.oeffnetUm);
      }, 1000);
      aufraeumen.push(() => clearInterval(iv));
    }
    return;
  }
  await suren();
  const lehrer = ICH.role === 'lehrer';
  app.innerHTML = `
    <div class="knopfreihe" style="justify-content:space-between"><h1 style="margin:0">${esc(t.titel)}</h1><span class="leise">bis ${fmtZeit(t.ende)} Uhr</span></div>
    <div class="raum" style="margin-top:.8rem">
      <div>
        <div id="vorschau" class="karte">
          <p>Kamera und Mikrofon werden gleich freigegeben. ${lehrer ? '' : 'Sobald du drin bist, trägt die App dich automatisch als anwesend ein.'}</p>
          <button class="knopf gross" id="rein">${ico('video')}Jetzt beitreten</button>
          <button class="knopf zweit" id="rein-ohne">Ohne Kamera beitreten</button>
          <div id="raum-fehler"></div>
        </div>
        <div class="videos" id="videos"></div>
        <div class="steuerung" id="steuerung" hidden>
          <button class="knopf" id="mic">${ico('mikro')}Mikrofon</button>
          <button class="knopf" id="cam">${ico('video')}Kamera</button>
          <button class="knopf zweit" id="teilen">${ico('bildschirm')}Bildschirm</button>
          <button class="knopf rot" id="raus">Verlassen</button>
        </div>
      </div>
      <aside class="seite">
        <div class="reiter">
          ${lehrer ? '<button data-reiter="anw" class="aktiv">Anwesend</button>' : ''}
          <button data-reiter="quran" ${lehrer ? '' : 'class="aktiv"'}>Quran</button>
          <button data-reiter="chat">Chat</button>
        </div>
        ${lehrer ? '<div class="reiter-inhalt" data-inhalt="anw"><p class="leise">Wird nach dem Beitreten angezeigt.</p></div>' : ''}
        <div class="reiter-inhalt raum-quran" data-inhalt="quran" ${lehrer ? 'hidden' : ''}>
          <div class="knopfreihe" style="margin-bottom:.6rem">
            <select id="rk-sura" style="flex:1">${sureOptionen(1)}</select>
            <input id="rk-vers" type="number" min="1" value="1" style="width:5rem" aria-label="Vers">
          </div>
          ${lehrer ? '<p class="leise" style="margin-top:0">Was du hier wählst, sehen alle Schüler.</p>' : '<p class="leise" style="margin-top:0">Der Lehrer zeigt euch hier die Stelle.</p>'}
          <div id="rk-verse"></div>
        </div>
        <div class="reiter-inhalt" data-inhalt="chat" hidden><div id="chat"></div></div>
        <form class="chat-eingabe" id="chat-form" hidden><input id="chat-text" placeholder="Nachricht …" autocomplete="off"><button class="knopf klein">Senden</button></form>
      </aside>
    </div>`;

  for (const b of $$('[data-reiter]')) b.onclick = () => {
    $$('[data-reiter]').forEach((x) => x.classList.toggle('aktiv', x === b));
    $$('[data-inhalt]').forEach((x) => { x.hidden = x.dataset.inhalt !== b.dataset.reiter; });
    $('#chat-form').hidden = b.dataset.reiter !== 'chat';
  };

  // Quran im Raum
  let rkSure = null;
  const rkZeigen = async (sura, vers, senden) => {
    sura = Number(sura); vers = Number(vers) || 1;
    $('#rk-sura').value = sura; $('#rk-vers').value = vers; $('#rk-vers').max = SUREN[sura - 1].verse;
    if (!rkSure || rkSure.nr !== sura) {
      rkSure = await api(`/api/suren/${sura}`);
      $('#rk-verse').innerHTML = rkSure.verse.map((v) => versHtml(rkSure, v, true)).join('');
    }
    $$('#rk-verse .vers').forEach((el) => el.classList.toggle('markiert', Number(el.dataset.vers) === vers));
    const el = $(`#rk-verse #v${vers}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    if (senden && lehrer && ws?.readyState === 1) ws.send(JSON.stringify({ t: 'quran', sura, ayah: vers }));
  };
  $('#rk-sura').onchange = () => rkZeigen($('#rk-sura').value, 1, true);
  $('#rk-vers').onchange = () => rkZeigen($('#rk-sura').value, $('#rk-vers').value, true);
  $('#rk-verse').onclick = (e) => { const v = e.target.closest('.vers'); if (v && lehrer) rkZeigen($('#rk-sura').value, v.dataset.vers, true); };
  rkZeigen(1, 1, false);

  // Video
  let ws = null, lokal = null, bildschirm = null, ich = null;
  const peers = new Map();
  const ice = await api('/api/ice');

  const kachel = (pid, name, role, eigen) => {
    let el = $(`#p-${pid}`);
    if (!el) {
      el = document.createElement('div');
      el.className = `video${eigen ? ' ich' : ''}${role === 'lehrer' ? ' lehrer' : ''}`;
      el.id = `p-${pid}`;
      el.innerHTML = `<video autoplay playsinline ${eigen ? 'muted' : ''}></video><div class="platzhalter">${esc((name || '?')[0].toUpperCase())}</div><div class="name">${esc(name)}${eigen ? ' (du)' : ''}${role === 'lehrer' ? ' · Lehrer' : ''}</div>`;
      $('#videos').appendChild(el);
    }
    return el;
  };
  const zeigeStream = (el, stream) => {
    const v = $('video', el);
    if (v.srcObject !== stream) v.srcObject = stream;
    const pruefe = () => { $('.platzhalter', el).hidden = stream.getVideoTracks().some((tr) => tr.enabled && tr.readyState === 'live' && !tr.muted); };
    pruefe();
    stream.getVideoTracks().forEach((tr) => { tr.onmute = pruefe; tr.onunmute = pruefe; });
    stream.onaddtrack = pruefe;
    v.play().catch(() => {});
  };
  const signal = (to, data) => ws.send(JSON.stringify({ t: 'signal', to, data }));

  function peerAnlegen(peer, anbieter) {
    const pc = new RTCPeerConnection({ iceServers: ice });
    const stream = new MediaStream();
    const p = { pc, stream, name: peer.name, kandidaten: [] };
    peers.set(peer.id, p);
    const el = kachel(peer.id, peer.name, peer.role, false);
    zeigeStream(el, stream);
    pc.ontrack = (e) => { stream.addTrack(e.track); zeigeStream(el, stream); e.track.onunmute = () => zeigeStream(el, stream); };
    pc.onicecandidate = (e) => { if (e.candidate) signal(peer.id, { cand: e.candidate }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') pc.restartIce?.(); };
    if (anbieter) {
      for (const art of ['audio', 'video']) {
        const tr = lokal?.getTracks().find((x) => x.kind === art);
        pc.addTransceiver(tr || art, { direction: 'sendrecv', streams: lokal ? [lokal] : [] });
      }
      pc.onnegotiationneeded = async () => {
        await pc.setLocalDescription(await pc.createOffer());
        signal(peer.id, { sdp: pc.localDescription });
      };
    }
    return p;
  }
  async function aufSignal(von, data) {
    const p = peers.get(von);
    if (!p) return;
    const { pc } = p;
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === 'offer') {
        for (const tr of pc.getTransceivers()) {
          const art = tr.receiver.track.kind;
          const eigen = aktuellerTrack(art);
          if (eigen) await tr.sender.replaceTrack(eigen);
          if (lokal) tr.sender.setStreams?.(lokal);
          tr.direction = 'sendrecv';
        }
        await pc.setLocalDescription(await pc.createAnswer());
        signal(von, { sdp: pc.localDescription });
      }
      for (const c of p.kandidaten.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    } else if (data.cand) {
      if (pc.remoteDescription) await pc.addIceCandidate(data.cand).catch(() => {});
      else p.kandidaten.push(data.cand);
    }
  }
  const aktuellerTrack = (art) => (art === 'video' && bildschirm ? bildschirm.getVideoTracks()[0] : lokal?.getTracks().find((x) => x.kind === art)) || null;
  const peerWeg = (pid) => { const p = peers.get(pid); if (p) { p.pc.close(); peers.delete(pid); } $(`#p-${pid}`)?.remove(); };

  function anwesenheitZeichnen(liste) {
    const el = $('[data-inhalt="anw"]');
    if (!el) return;
    const da = liste.filter((s) => s.im_raum).length;
    el.innerHTML = `<p style="margin-top:0"><b>${da} von ${liste.length}</b> Schülern im Raum</p>
      <ul class="liste">${liste.map((s) => `<li><span class="wachsen">${esc(s.name)} ${s.im_raum ? '<span class="live">da</span>' : ''}</span>${statusMarke(s.status)}</li>`).join('')}</ul>
      <p class="leise">Wird automatisch gespeichert. <a href="#/termin/${id}">Liste öffnen</a></p>`;
  }
  function chatZeile(m) {
    const c = $('#chat');
    c.insertAdjacentHTML('beforeend', `<div class="chat-zeile"><b>${esc(m.von)}</b> <span class="leise">${fmtZeit(m.at)}</span><br>${esc(m.text)}</div>`);
    c.parentElement.scrollTop = c.parentElement.scrollHeight;
  }

  async function beitreten(mitKamera) {
    $('#raum-fehler').innerHTML = '';
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        lokal = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: mitKamera ? { width: { ideal: 640 }, height: { ideal: 480 } } : false });
      } catch (e) {
        try { lokal = await navigator.mediaDevices.getUserMedia({ audio: true }); toast('Kamera nicht verfügbar – nur mit Mikrofon'); }
        catch { lokal = null; toast('Ohne Kamera und Mikrofon beigetreten'); }
      }
    }
    $('#vorschau').hidden = true;
    $('#steuerung').hidden = false;

    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', lesson: id }));
    ws.onmessage = async (ev) => {
      const m = JSON.parse(ev.data);
      if (m.t === 'willkommen') {
        ich = m.ich;
        const el = kachel('ich', ICH.name, ICH.role, true);
        if (lokal) zeigeStream(el, lokal);
        for (const p of m.peers) peerAnlegen(p, true);
        if (m.quran) rkZeigen(m.quran.sura, m.quran.ayah, false);
        if (!lehrer) toast('Du bist drin – deine Anwesenheit wurde eingetragen');
      } else if (m.t === 'peer-neu') { peerAnlegen(m.peer, false); toast(`${m.peer.name} ist beigetreten`); }
      else if (m.t === 'peer-weg') peerWeg(m.id);
      else if (m.t === 'signal') aufSignal(m.from, m.data).catch((e) => console.warn(e));
      else if (m.t === 'chat') chatZeile(m);
      else if (m.t === 'quran') rkZeigen(m.sura, m.ayah, false);
      else if (m.t === 'anwesenheit') anwesenheitZeichnen(m.liste);
      else if (m.t === 'fehler-leise') toast(m.text);
      else if (m.t === 'fehler') { toast(m.text); $('#vorschau').hidden = false; $('#raum-fehler').innerHTML = `<div class="meldung">${esc(m.text)}</div>`; }
    };
    ws.onclose = () => { if (ws) toast('Verbindung zum Raum beendet'); };
    knoepfe();
  }

  function knoepfe() {
    const mic = $('#mic'), cam = $('#cam');
    const setze = () => {
      const a = lokal?.getAudioTracks()[0], v = lokal?.getVideoTracks()[0];
      mic.classList.toggle('aus', !a?.enabled); mic.innerHTML = a?.enabled ? `${ico('mikro')}Mikrofon an` : `${ico('mikro_aus')}Mikrofon aus`; mic.disabled = !a;
      cam.classList.toggle('aus', !v?.enabled); cam.innerHTML = v?.enabled ? `${ico('video')}Kamera an` : `${ico('kamera_aus')}Kamera aus`; cam.disabled = !v;
      if ($('#p-ich') && lokal) zeigeStream($('#p-ich'), lokal);
    };
    mic.onclick = () => { const a = lokal?.getAudioTracks()[0]; if (a) a.enabled = !a.enabled; setze(); };
    cam.onclick = () => { const v = lokal?.getVideoTracks()[0]; if (v) v.enabled = !v.enabled; setze(); };
    $('#teilen').hidden = !navigator.mediaDevices?.getDisplayMedia;
    $('#teilen').onclick = async () => {
      if (bildschirm) return teilenEnde();
      try {
        bildschirm = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const tr = bildschirm.getVideoTracks()[0];
        tr.onended = teilenEnde;
        for (const p of peers.values()) for (const x of p.pc.getTransceivers()) if (x.receiver.track.kind === 'video') await x.sender.replaceTrack(tr);
        $('#teilen').innerHTML = `${ico('bildschirm')}Teilen beenden`;
      } catch { bildschirm = null; }
    };
    async function teilenEnde() {
      bildschirm?.getTracks().forEach((x) => x.stop());
      bildschirm = null;
      const v = lokal?.getVideoTracks()[0] || null;
      for (const p of peers.values()) for (const tr of p.pc.getTransceivers()) if (tr.receiver.track.kind === 'video') await tr.sender.replaceTrack(v);
      $('#teilen').innerHTML = `${ico('bildschirm')}Bildschirm`;
    }
    $('#raus').onclick = () => { location.hash = `#/termin/${id}`; };
    setze();
  }

  $('#rein').onclick = () => beitreten(true);
  $('#rein-ohne').onclick = () => beitreten(false);
  $('#chat-form').onsubmit = (e) => {
    e.preventDefault();
    const text = $('#chat-text').value.trim();
    if (text && ws?.readyState === 1) ws.send(JSON.stringify({ t: 'chat', text }));
    $('#chat-text').value = '';
  };

  aufraeumen.push(() => {
    const w = ws; ws = null; w?.close();
    for (const pid of [...peers.keys()]) peerWeg(pid);
    lokal?.getTracks().forEach((x) => x.stop());
    bildschirm?.getTracks().forEach((x) => x.stop());
  });
}

// ---------- Start ----------
async function start() {
  let d;
  try { d = await api('/api/ich'); }
  catch (e) {
    const k = e.offline && offlineKonto();
    if (!k) throw e;
    d = { user: k, offline: true };
    DATEN.cache = {};
    toast('Offline: Bereits geöffnete Suren kannst du weiterlesen.');
  }
  ICH = d.user; INFO = d;
  if (ICH && !ICH.offline) offlineKontoMerken(ICH);
  if (!ICH) { try { localStorage.removeItem(OFFLINE_KONTO); } catch {} }
  navAufbauen();
  // Zeitzone des Geräts merken, damit Erinnerungen die richtige Uhrzeit nennen
  if (ICH && sessionStorage.getItem('zz-gesendet') !== ZEITZONE) {
    api('/api/einstellungen', { method: 'PUT', body: { zeitzone: ZEITZONE } }).then(() => sessionStorage.setItem('zz-gesendet', ZEITZONE)).catch(() => {});
  }
  if (ICH && location.search.includes('lehrer=')) history.replaceState(null, '', location.pathname + location.hash);
  await bannerLaden();
  bannerPruefen();
  await zeigen();
}

// Wieder online nach einem Offline-Start: Konto und Seite neu laden
window.addEventListener('online', () => { if (ICH?.offline) { DATEN.cache = {}; start().catch(() => {}); } });
window.addEventListener('hashchange', () => { zeigen(); bannerPruefen(); playerLeisteZeichnen(); });
setInterval(bannerPruefen, 1000);
setInterval(bannerLaden, 60000);

if ('serviceWorker' in navigator) {
  Promise.reject(new Error('Demo ohne Service Worker')).then((r) => { swReg = r; const el = $('#erinnerung-status'); if (el) erinnerungAnzeigen(el, location.hash === '#/einstellungen'); }).catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { const u = e.data?.url; if (typeof u === 'string' && u.startsWith('/') && !u.startsWith('//')) location.href = u; });
}
start().catch((e) => { app.innerHTML = `<div class="meldung">Die App konnte nicht geladen werden: ${esc(e.message)}</div>`; });
