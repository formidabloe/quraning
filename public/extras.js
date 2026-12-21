/* Quraning – Heute, islamischer Kalender, Quran-Player, Sperrbildschirm-Bild
   Wird vor app.js geladen; nutzt dessen Hilfen ($, esc, api, …) erst beim Aufruf. */
'use strict';

// ---------- Islamischer Kalender (Umm al-Qura) ----------
const HIJRI_MONATE = ['Muharram', 'Safar', 'Rabīʿ al-awwal', 'Rabīʿ ath-thānī', 'Dschumādā al-ūlā', 'Dschumādā al-āchira',
  'Radschab', 'Schaʿbān', 'Ramadan', 'Schawwāl', 'Dhū l-Qaʿda', 'Dhū l-Hiddscha'];
const HIJRI_MONATE_AR = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
const HIJRI_FORMAT = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });

// Datum (lokaler Kalendertag) -> { d, m, y } im Hijri-Kalender
function hijri(datum) {
  const t = new Date(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate(), 12));
  const teile = Object.fromEntries(HIJRI_FORMAT.formatToParts(t).map((p) => [p.type, p.value]));
  return { d: Number(teile.day), m: Number(teile.month), y: Number(String(teile.year).replace(/\D/g, '')) };
}
const hijriText = (h) => `${h.d}. ${HIJRI_MONATE[h.m - 1]} ${h.y} n. H.`;
const tagStart = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const plusTage = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const tageZwischen = (a, b) => Math.round((tagStart(b) - tagStart(a)) / 86400000);

// Wichtige Tage im islamischen Jahr
const BESONDERE_TAGE = [
  { m: 1, d: 1, name: 'Islamisches Neujahr', icon: '🌙' },
  { m: 1, d: 10, name: 'Aschura', icon: '🤲', info: 'Fasten am 9. und 10. Muharram ist Sunnah.' },
  { m: 9, d: 1, name: 'Beginn des Ramadan', icon: '🌙' },
  { m: 9, d: 21, name: 'Beginn der letzten 10 Nächte', icon: '✨', info: 'In einer der ungeraden Nächte liegt Laylat al-Qadr.' },
  { m: 9, d: 27, name: 'Nacht zum 27. Ramadan', icon: '✨', info: 'Eine der Nächte, in denen Laylat al-Qadr erhofft wird.' },
  { m: 10, d: 1, name: 'Eid al-Fitr (Ramadanfest)', icon: '🎉' },
  { m: 12, d: 1, name: 'Beginn der 10 besten Tage (Dhū l-Hiddscha)', icon: '✨' },
  { m: 12, d: 9, name: 'Tag von Arafat', icon: '🤲', info: 'Fasten an diesem Tag ist Sunnah (für Nicht-Pilger).' },
  { m: 12, d: 10, name: 'Eid al-Adha (Opferfest)', icon: '🎉' },
];
const besondererTag = (h) => BESONDERE_TAGE.find((b) => b.m === h.m && b.d === h.d);

// Nächstes Vorkommen eines Hijri-Tages ab heute
function naechsterHijriTag(m, d, ab = tagStart()) {
  for (let i = 0; i < 400; i++) {
    const t = plusTage(ab, i);
    const h = hijri(t);
    if (h.m === m && h.d === d) return t;
  }
  return null;
}

function ramadanInfo() {
  const heute = tagStart();
  const h = hijri(heute);
  if (h.m === 9) {
    const eid = naechsterHijriTag(10, 1);
    return { imRamadan: true, tag: h.d, bisEid: tageZwischen(heute, eid), eid };
  }
  const beginn = naechsterHijriTag(9, 1);
  return { imRamadan: false, beginn, tage: tageZwischen(heute, beginn), jahr: hijri(beginn).y };
}

function ramadanKarte(klasse = '') {
  const r = ramadanInfo();
  if (r.imRamadan) {
    return `<div class="karte ramadan ${klasse}"><div class="leise">Ramadan Mubarak 🌙</div>
      <p class="ramadan-zahl">Tag ${r.tag}</p>
      <p style="margin:0">Noch ${r.bisEid} Tag${r.bisEid === 1 ? '' : 'e'} bis Eid al-Fitr (${r.eid.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })})</p></div>`;
  }
  return `<div class="karte ramadan ${klasse}" aria-label="Countdown bis Ramadan"><div class="leise">Countdown bis Ramadan ${r.jahr}</div>
    <p class="ramadan-zahl" id="ramadan-countdown">${r.tage} Tage</p>
    <p style="margin:0">voraussichtlich ab ${r.beginn.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
    <p class="leise" style="margin:.3rem 0 0">Nach dem Umm-al-Qura-Kalender. Je nach Mondsichtung kann es einen Tag abweichen.</p></div>`;
}

function ramadanCountdownStarten() {
  const el = $('#ramadan-countdown');
  const r = ramadanInfo();
  if (!el || r.imRamadan) return;
  // Beginn: Abend vorher (Maghrib, ca. 18 Uhr) ist der Ramadan-Beginn – wir zählen bis 0 Uhr des ersten Fastentags
  const ziel = r.beginn;
  const tick = () => {
    let s = Math.max(0, Math.round((ziel - Date.now()) / 1000));
    const t = Math.floor(s / 86400); s %= 86400;
    const h = Math.floor(s / 3600); s %= 3600;
    const m = Math.floor(s / 60); s %= 60;
    el.innerHTML = `${t}<small> Tage </small>${String(h).padStart(2, '0')}<small> Std </small>${String(m).padStart(2, '0')}<small> Min </small>${String(s).padStart(2, '0')}<small> Sek</small>`;
  };
  tick();
  const iv = setInterval(tick, 1000);
  aufraeumen.push(() => clearInterval(iv));
}

// ---------- Heute: Datum, Vers und Bittgebet des Tages ----------
let HEUTE = null;
async function heuteLaden() {
  const tag = new Date().toDateString();
  if (!HEUTE || HEUTE.tag !== tag) HEUTE = { tag, ...(await api(`/api/heute?zz=${encodeURIComponent(ZEITZONE)}`)) };
  return HEUTE;
}

function stelleName(v) {
  return `${v.name} ${v.sura}:${v.von}${v.bis !== v.von ? `–${v.bis}` : ''}`;
}

function versKarte(v, titel, extra = '') {
  return `<div class="karte vers-karte">
    <div class="leise">${titel} · <a href="#/quran/${v.sura}/${v.von}">${esc(stelleName(v))}</a></div>
    <p class="vers-ar" style="margin:.4rem 0">${esc(arQuran(v.ar))}</p>
    ${v.de ? `<p class="vers-de" style="margin:0">${esc(v.de)}</p><p class="leise" style="margin:.3rem 0 0">Übersetzung: ${esc(v.uebersetzung)}</p>`
      : ''}
    <div class="knopfreihe" style="margin-top:.6rem">
      <button class="knopf zweit klein" data-hoeren="${v.sura}:${v.von}:${v.bis}">${ico('play', 'klein')}Anhören</button>${extra}</div>
  </div>`;
}

function duaInhalt(d) {
  return `<div class="leise">Bittgebet des Tages · ${esc(d.quelle)}</div>
    <p class="vers-ar" lang="ar" dir="rtl" style="margin:.4rem 0">${esc(arQuran(d.ar))}</p>
    <p style="margin:0">${esc(d.de)}</p>
    <p class="leise" style="margin:.3rem 0 0">Deutsch: sinngemäße Bedeutung</p>`;
}
function duaKarte(d) {
  return `<div class="karte dua-karte">${duaInhalt(d)}</div>`;
}

function hoerenKnoepfe(el) {
  for (const b of $$('[data-hoeren]', el)) b.onclick = () => {
    const [s, von, bis] = b.dataset.hoeren.split(':').map(Number);
    PLAYER.spielen(s, von, { bis });
  };
}

// Startseite: Lernvers (oder Vers des Tages) und Bittgebet des Tages in ihre Plätze füllen
async function startHeute(lehrer) {
  const h = await heuteLaden();
  const v = !lehrer && h.lernvers ? h.lernvers : h.vers;
  const art = v === h.lernvers ? 'hifz' : 'motivation';
  const el = $('#lernvers');
  if (el) {
    el.innerHTML = `
      <div class="titelzeile"><h3>${art === 'hifz' ? 'Dein Lernvers' : 'Vers des Tages'}</h3><a class="etikett" href="#/quran/${v.sura}/${v.von}">${esc(stelleName(v))}</a></div>
      <p class="vers-ar" lang="ar" dir="rtl">${esc(arQuran(v.ar))}</p>
      ${v.de ? `<p class="vers-de" style="margin:0">${esc(v.de)}</p>` : ''}
      <div class="neben-aktionen">
        <button type="button" class="knopf-text" data-hoeren="${v.sura}:${v.von}:${v.bis}">${ico('play', 'klein')}Anhören</button>
        <button type="button" class="knopf-text" data-bild="${art}">${ico('handy', 'klein')}Als Sperrbild</button></div>`;
    el.hidden = false;
    hoerenKnoepfe(el);
    $('[data-bild]', el).onclick = () => sperrbildErstellen(art);
  }
  const d = $('#dua');
  if (d && h.dua) { d.innerHTML = duaInhalt(h.dua); d.hidden = false; }
}

async function seiteHeute(start) {
  const h = await heuteLaden();
  const heute = new Date();
  const hj = hijri(heute);
  const tagBesonders = besondererTag(hj);
  app.innerHTML = `
    <p class="arabisch" style="font-size:1.8rem;text-align:center;color:var(--haupt);margin:.2rem 0">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</p>
    <h1 style="text-align:center;margin-bottom:.2rem;font-size:2rem" class="titel-verlauf">Quraning</h1>
    <p style="text-align:center" class="leise">${heute.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}<br>
      <b style="color:var(--haupt)">${hijriText(hj)}</b> · <span class="arabisch">${hj.d} ${HIJRI_MONATE_AR[hj.m - 1]} ${hj.y}</span></p>
    ${tagBesonders ? `<div class="karte hervor">${tagBesonders.icon} Heute: <b>${esc(tagBesonders.name)}</b> ${tagBesonders.info ? `– ${esc(tagBesonders.info)}` : ''}</div>` : ''}
    ${start && !ICH ? `<div class="karte" style="text-align:center"><p style="margin-top:0">Lerne den Quran mit deinem Lehrer – online, mit Hifz-Fortschritt und Erinnerungen.</p>
      <div class="knopfreihe" style="justify-content:center"><a class="knopf" href="#/anmelden">Anmelden</a><a class="knopf zweit" href="#/registrieren">Registrieren</a></div></div>` : ''}
    <div class="raster">${ramadanKarte()}${versKarte(h.vers, 'Vers des Tages', `<button class="knopf zweit klein" data-bild="motivation">${ico('handy', 'klein')}Als Sperrbild</button>`)}</div>
    ${h.lernvers ? versKarte(h.lernvers, 'Dein Lernvers', `<button class="knopf zweit klein" data-bild="hifz">${ico('handy', 'klein')}Als Sperrbild</button>`) : ''}
    ${duaKarte(h.dua)}
    <div class="karte" id="motivation"></div>
    <div class="karte"><h3 class="mit-symbol" style="margin-top:0">${ico('handy')}Jeden Tag auf dem Sperrbildschirm</h3>
      <p>Lass dir jeden Morgen den Vers des Tages oder deinen aktuellen Lernvers als Nachricht auf den Sperrbildschirm schicken – oder speichere ihn als Hintergrundbild.</p>
      ${ICH ? '<a class="knopf" href="#/einstellungen">Einrichten</a>' : '<a class="knopf" href="#/registrieren">Kostenlos registrieren</a>'}</div>`;
  hoerenKnoepfe(app);
  for (const b of $$('[data-bild]')) b.onclick = () => sperrbildErstellen(b.dataset.bild);
  ramadanCountdownStarten();
  motivationKarte($('#motivation')).catch(() => {});
}

// ---------- Kalender-Seite ----------
let kalenderMonat = null; // { m, y } (Hijri)
async function seiteKalender() {
  const heute = tagStart();
  const hHeute = hijri(heute);
  if (!kalenderMonat) kalenderMonat = { m: hHeute.m, y: hHeute.y };

  // Ersten Tag des angezeigten Hijri-Monats finden (vom heutigen Tag aus suchen)
  const diffMonate = (kalenderMonat.y - hHeute.y) * 12 + (kalenderMonat.m - hHeute.m);
  let t = plusTage(heute, Math.round(diffMonate * 29.53) - hHeute.d + 1);
  for (let i = 0; i < 40; i++) {
    const h = hijri(t);
    if (h.m === kalenderMonat.m && h.y === kalenderMonat.y && h.d === 1) break;
    const vorne = h.y > kalenderMonat.y || (h.y === kalenderMonat.y && h.m > kalenderMonat.m) || (h.y === kalenderMonat.y && h.m === kalenderMonat.m);
    t = plusTage(t, vorne ? -1 : 1);
  }
  const tage = [];
  for (let i = 0; i < 31; i++) {
    const d = plusTage(t, i);
    const h = hijri(d);
    if (h.m !== kalenderMonat.m) break;
    tage.push({ d, h });
  }
  const leer = (t.getDay() + 6) % 7; // Montag = 0
  const termine = ICH ? await api('/api/termine').catch(() => []) : [];
  const terminTage = new Set(termine.filter((x) => !x.abgesagt).map((x) => tagStart(new Date(x.beginn)).getTime()));

  // Liste der nächsten besonderen Tage
  const kommende = BESONDERE_TAGE.map((b) => ({ ...b, datum: naechsterHijriTag(b.m, b.d) }))
    .filter((b) => b.datum).sort((a, b) => a.datum - b.datum);

  const gMonate = [...new Set(tage.map((x) => x.d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })))].join(' / ');
  app.innerHTML = `
    <h1>Islamischer Kalender</h1>
    <p class="leise">Heute ist der <b>${hijriText(hHeute)}</b></p>
    ${ramadanKarte()}
    <div class="karte">
      <div class="k-monat">
        <button class="knopf zweit klein" id="k-zurueck" aria-label="Vorheriger Monat">←</button>
        <div style="text-align:center"><b style="font-size:1.15rem">${HIJRI_MONATE[kalenderMonat.m - 1]} ${kalenderMonat.y}</b>
          <span class="arabisch" style="font-size:1.2rem;color:var(--haupt)"> ${HIJRI_MONATE_AR[kalenderMonat.m - 1]}</span><br><span class="leise">${gMonate}</span></div>
        <button class="knopf zweit klein" id="k-vor" aria-label="Nächster Monat">→</button>
      </div>
      <div class="kalender">
        ${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((w) => `<div class="k-kopf">${w}</div>`).join('')}
        ${'<div></div>'.repeat(leer)}
        ${tage.map(({ d, h }) => {
          const b = besondererTag(h);
          const weiss = h.d >= 13 && h.d <= 15;
          const klassen = ['k-tag', d.getTime() === heute.getTime() ? 'heute' : '', b ? 'fest' : '', d.getDay() === 5 ? 'freitag' : ''].join(' ');
          return `<div class="${klassen}" title="${esc([b?.name, weiss ? 'Weißer Tag (Sunnah-Fasten)' : '', terminTage.has(d.getTime()) ? 'Unterricht' : ''].filter(Boolean).join(' · '))}">
            <b>${h.d}</b><small>${d.getDate()}.${d.getMonth() + 1}.</small>
            <span class="k-punkte">${b ? b.icon : ''}${weiss ? '<i class="p-weiss"></i>' : ''}${terminTage.has(d.getTime()) ? '<i class="p-termin"></i>' : ''}</span></div>`;
        }).join('')}
      </div>
      <p class="leise" style="margin-bottom:0">Große Zahl: islamischer Tag · klein: Datum · <i class="p-weiss"></i> Weiße Tage (13.–15., Sunnah-Fasten)${ICH ? ' · <i class="p-termin"></i> Unterricht' : ''} · Freitag hervorgehoben.
        Ein islamischer Tag beginnt schon am Abend davor (Maghrib).</p>
    </div>
    <h2>Wichtige Tage</h2>
    <div class="karte"><ul class="liste">${kommende.map((b) => `<li><span style="font-size:1.4rem">${b.icon}</span>
      <div class="wachsen"><b>${esc(b.name)}</b><div class="leise">${b.d}. ${HIJRI_MONATE[b.m - 1]} · ${b.datum.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}${b.info ? ` · ${esc(b.info)}` : ''}</div></div>
      <span class="marke-s s-offen">${tageZwischen(heute, b.datum) === 0 ? 'heute' : `in ${tageZwischen(heute, b.datum)} T.`}</span></li>`).join('')}</ul>
      <p class="leise" style="margin-bottom:0">Berechnet nach dem Umm-al-Qura-Kalender. Der tatsächliche Beginn kann je nach Mondsichtung in deiner Gemeinde um einen Tag abweichen.</p></div>`;
  const wechsel = (n) => {
    let m = kalenderMonat.m + n, y = kalenderMonat.y;
    if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
    kalenderMonat = { m, y }; seiteKalender();
  };
  $('#k-zurueck').onclick = () => wechsel(-1);
  $('#k-vor').onclick = () => wechsel(1);
  ramadanCountdownStarten();
}

// ---------- Quran-Player ----------
let REZITATOREN = null;
async function rezitatoren() {
  if (!REZITATOREN) REZITATOREN = (await (await fetch('/rezitatoren.json')).json()).rezitatoren;
  return REZITATOREN;
}
const drei = (n) => String(n).padStart(3, '0');

const PLAYER = {
  audio: new Audio(),
  sure: null,           // { nr, verse: [...] } (Text für die Anzeige)
  sura: 1, vers: 1, von: 1, bis: 7,
  wiederholen: 1,       // wie oft jeder Vers
  schleife: false,      // Bereich immer wieder von vorn
  runde: 1,
  quelle: 0,            // 0 = everyayah, 1 = islamic.network 128, 2 = islamic.network 64
  rezitator: localStorage.getItem('rezitator') || 'alafasy',
  tempo: Number(localStorage.getItem('tempo') || 1),
  beimWechsel: [],
  liste: null,          // Wiedergabeliste [{sura, von, bis}]
  listenIndex: 0,
  listenName: '',

  async listeSpielen(liste, start = 0, name = 'Wiedergabeliste') {
    if (!liste.length) return;
    const x = liste[start];
    await this.spielen(x.sura, x.von, { bis: x.bis, ausListe: true });
    this.liste = liste; this.listenIndex = start; this.listenName = name;
    toast(`▶ ${name}: ${liste.length} Einträge`);
    this.melden();
  },

  r() { return (REZITATOREN || []).find((x) => x.id === this.rezitator) || REZITATOREN?.[0]; },
  url() {
    const r = this.r();
    if (this.quelle === 0 && r.everyayah) return `https://everyayah.com/data/${r.everyayah}/${drei(this.sura)}${drei(this.vers)}.mp3`;
    const global = SUREN.slice(0, this.sura - 1).reduce((a, s) => a + s.verse, 0) + this.vers;
    if (r.islamicnetwork) return `https://cdn.islamic.network/quran/audio/${this.quelle === 2 ? 64 : 128}/${r.islamicnetwork}/${global}.mp3`;
    return null;
  },
  async spielen(sura, von = 1, opt = {}) {
    await Promise.all([rezitatoren(), suren()]);
    if (!opt.ausListe) this.liste = null;
    this.sura = Number(sura);
    this.von = Number(von);
    this.bis = Math.min(Number(opt.bis || SUREN[this.sura - 1].verse), SUREN[this.sura - 1].verse);
    if (opt.wiederholen) this.wiederholen = opt.wiederholen;
    if (opt.schleife !== undefined) this.schleife = opt.schleife;
    this.vers = this.von;
    this.runde = 1;
    if (!this.sure || this.sure.nr !== this.sura) this.sure = await api(`/api/suren/${this.sura}`);
    this.laden(true);
  },
  laden(abspielen) {
    this.quelle = this.r().everyayah ? 0 : 1;
    this.audio.src = this.url();
    this.audio.playbackRate = this.tempo;
    if (abspielen) this.audio.play().catch(() => {});
    this.melden();
  },
  weiter() {
    if (this.runde < this.wiederholen) { this.runde++; this.audio.currentTime = 0; this.audio.play().catch(() => {}); this.melden(); return; }
    this.runde = 1;
    if (this.vers < this.bis) { this.vers++; this.laden(true); return; }
    if (this.liste) {
      // Nächster Eintrag der Wiedergabeliste
      let i = this.listenIndex + 1;
      if (i >= this.liste.length) { if (!this.schleife) { this.melden(); return; } i = 0; }
      const x = this.liste[i], liste = this.liste;
      this.spielen(x.sura, x.von, { bis: x.bis, ausListe: true }).then(() => { this.liste = liste; this.listenIndex = i; this.melden(); });
      return;
    }
    if (this.schleife) { this.vers = this.von; this.laden(true); return; }
    this.melden();
  },
  zurueck() { if (this.vers > 1) { this.vers--; this.runde = 1; this.laden(true); } },
  vor() { if (this.vers < SUREN[this.sura - 1].verse) { this.vers++; this.bis = Math.max(this.bis, this.vers); this.runde = 1; this.laden(true); } },
  umschalten() { if (!this.audio.src) return this.spielen(this.sura, 1); if (this.audio.paused) this.audio.play().catch(() => {}); else this.audio.pause(); },
  stopp() { this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load(); this.sure = null; this.melden(); },
  melden() {
    const r = this.r();
    if ('mediaSession' in navigator && this.sure) {
      // Anzeige auf dem Sperrbildschirm (Steuerung wie bei Musik)
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${SUREN[this.sura - 1].name_lat} – Vers ${this.vers}`,
        artist: r?.name || '', album: 'Quraning',
        artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
    }
    this.beimWechsel.forEach((f) => f());
    playerLeisteZeichnen();
  },
};
PLAYER.audio.preload = 'auto';
PLAYER.audio.addEventListener('ended', () => PLAYER.weiter());
PLAYER.audio.addEventListener('play', () => PLAYER.melden());
PLAYER.audio.addEventListener('pause', () => PLAYER.melden());
PLAYER.audio.addEventListener('error', () => {
  if (!PLAYER.audio.getAttribute('src')) return;
  // Ersatzquelle versuchen
  const r = PLAYER.r();
  if (PLAYER.quelle < 2 && r.islamicnetwork) {
    PLAYER.quelle++;
    PLAYER.audio.src = PLAYER.url();
    PLAYER.audio.playbackRate = PLAYER.tempo;
    PLAYER.audio.play().catch(() => {});
  } else {
    toast('Audio konnte nicht geladen werden. Bitte Internetverbindung prüfen oder anderen Rezitator wählen.');
  }
});
if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('play', () => PLAYER.audio.play());
  navigator.mediaSession.setActionHandler('pause', () => PLAYER.audio.pause());
  navigator.mediaSession.setActionHandler('previoustrack', () => PLAYER.zurueck());
  navigator.mediaSession.setActionHandler('nexttrack', () => PLAYER.vor());
}

// Kleine Player-Leiste, die beim Seitenwechsel weiterläuft
function playerLeisteZeichnen() {
  let el = document.getElementById('player-leiste');
  if (!el) {
    el = document.createElement('div');
    el.id = 'player-leiste';
    el.className = 'player-leiste';
    document.body.appendChild(el);
  }
  const aktiv = !!PLAYER.sure && !!PLAYER.audio.getAttribute('src');
  el.hidden = !aktiv || location.hash.startsWith('#/player');
  document.body.classList.toggle('mit-player', !el.hidden);
  if (!aktiv) return;
  const s = SUREN[PLAYER.sura - 1];
  el.innerHTML = `
    <button class="pl-knopf" data-pl="zurueck" aria-label="Vorheriger Vers">${ico('zurueck_vers')}</button>
    <button class="pl-knopf gross" data-pl="umschalten" aria-label="${PLAYER.audio.paused ? 'Abspielen' : 'Pause'}">${ico(PLAYER.audio.paused ? 'play' : 'pause')}</button>
    <button class="pl-knopf" data-pl="vor" aria-label="Nächster Vers">${ico('vor_vers')}</button>
    <a href="${PLAYER.liste ? '#/playlist' : `#/player/${PLAYER.sura}`}" class="pl-text"><b>${esc(s.name_lat)} · Vers ${PLAYER.vers}</b><br><span>${PLAYER.liste ? `${esc(PLAYER.listenName)} ${PLAYER.listenIndex + 1}/${PLAYER.liste.length} · ` : ''}${esc(PLAYER.r().name)}${PLAYER.wiederholen > 1 ? ` · ${PLAYER.runde}/${PLAYER.wiederholen}×` : ''}</span></a>
    <button class="pl-knopf" data-pl="stopp" aria-label="Schließen">${ico('schliessen')}</button>`;
  for (const b of $$('[data-pl]', el)) b.onclick = () => PLAYER[b.dataset.pl]();
}

async function seitePlayer(nr) {
  const [liste] = await Promise.all([rezitatoren(), suren()]);
  const sura = Number(nr) || PLAYER.sura || 1;
  const s = SUREN[sura - 1];
  app.innerHTML = `
    <div class="knopfreihe" style="justify-content:space-between"><h1>Quran-Player</h1>
      <span class="knopfreihe"><a class="knopf zweit klein" href="#/playlist">${ico('liste', 'klein')}Wiedergabeliste</a><a class="knopf zweit klein" href="#/lesezeichen">${ico('lesezeichen', 'klein')}Lesezeichen</a></span></div>
    <div class="karte player">
      <div class="feld"><label for="pl-rez">Rezitator</label>
        <select id="pl-rez">${liste.map((r) => `<option value="${r.id}" ${r.id === PLAYER.rezitator ? 'selected' : ''}>${esc(r.name)} – ${esc(r.name_ar)}</option>`).join('')}</select></div>
      <div class="feld"><label for="pl-sure">Sure</label><select id="pl-sure">${sureOptionen(sura)}</select></div>
      <div class="zweispaltig">
        <div class="feld"><label for="pl-von">von Vers</label><input id="pl-von" type="number" min="1" max="${s.verse}" value="${PLAYER.sura === sura ? PLAYER.von : 1}"></div>
        <div class="feld"><label for="pl-bis">bis Vers</label><input id="pl-bis" type="number" min="1" max="${s.verse}" value="${PLAYER.sura === sura ? PLAYER.bis : s.verse}"></div>
      </div>
      <div class="zweispaltig">
        <div class="feld"><label for="pl-wdh">Jeden Vers wiederholen <span class="leise">(zum Auswendiglernen)</span></label>
          <select id="pl-wdh">${[1, 2, 3, 5, 7, 10, 20].map((n) => `<option value="${n}" ${n === PLAYER.wiederholen ? 'selected' : ''}>${n === 1 ? 'einmal' : `${n}×`}</option>`).join('')}</select></div>
        <div class="feld"><label for="pl-tempo">Tempo</label>
          <select id="pl-tempo">${[0.75, 0.9, 1, 1.25, 1.5].map((n) => `<option value="${n}" ${n === PLAYER.tempo ? 'selected' : ''}>${String(n).replace('.', ',')}×</option>`).join('')}</select></div>
      </div>
      <label style="font-weight:500"><input type="checkbox" id="pl-schleife" ${PLAYER.schleife ? 'checked' : ''}> Bereich (bzw. Wiedergabeliste) in Dauerschleife wiederholen</label>
      <p style="margin:.6rem 0 0"><button type="button" class="knopf zweit klein" id="pl-zur-liste">${ico('plus', 'klein')}Diesen Bereich zur Wiedergabeliste</button></p>
      <div class="player-steuerung">
        <button class="knopf zweit" id="pl-zurueck" aria-label="Vorheriger Vers">${ico('zurueck_vers')}</button>
        <button class="knopf gross" id="pl-start">${ico('play')}Abspielen</button>
        <button class="knopf zweit" id="pl-vor" aria-label="Nächster Vers">${ico('vor_vers')}</button>
      </div>
      <p class="leise" id="pl-status" style="text-align:center;margin:0"></p>
    </div>
    <div id="pl-verse"></div>
    <p class="leise">Audio: everyayah.com, Ersatzquelle cdn.islamic.network. Die Wiedergabe läuft weiter, wenn du die Seite wechselst, und lässt sich auf dem Sperrbildschirm steuern.</p>`;

  const text = PLAYER.sure?.nr === sura ? PLAYER.sure : await api(`/api/suren/${sura}`);
  $('#pl-verse').innerHTML = `<div class="sure-kopf"><div class="arabisch">سورة ${esc(text.name_ar)}</div><b>${text.nr}. ${esc(text.name_lat)}</b> – ${esc(text.name_de)}</div>`
    + text.verse.map((v) => versHtml(text, v, true)).join('');

  const status = () => {
    if (!$('#pl-status')) return;
    const laeuft = PLAYER.sure?.nr === sura && !PLAYER.audio.paused;
    $('#pl-start').innerHTML = laeuft ? `${ico('pause')}Pause` : `${ico('play')}Abspielen`;
    $('#pl-status').textContent = PLAYER.sure?.nr === sura && PLAYER.audio.getAttribute('src')
      ? `Vers ${PLAYER.vers} von ${SUREN[sura - 1].verse}${PLAYER.wiederholen > 1 ? ` · Wiederholung ${PLAYER.runde} von ${PLAYER.wiederholen}` : ''}` : '';
    $$('#pl-verse .vers').forEach((el) => el.classList.toggle('markiert', PLAYER.sure?.nr === sura && Number(el.dataset.vers) === PLAYER.vers));
    const m = $('#pl-verse .vers.markiert');
    if (m && !PLAYER.audio.paused) m.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  PLAYER.beimWechsel.push(status);
  aufraeumen.push(() => { PLAYER.beimWechsel = PLAYER.beimWechsel.filter((f) => f !== status); playerLeisteZeichnen(); });
  playerLeisteZeichnen();

  const einstellungen = () => ({ bis: Number($('#pl-bis').value), wiederholen: Number($('#pl-wdh').value), schleife: $('#pl-schleife').checked });
  $('#pl-start').onclick = () => {
    if (PLAYER.sure?.nr === sura && PLAYER.audio.getAttribute('src')) return PLAYER.umschalten();
    PLAYER.spielen(sura, Number($('#pl-von').value) || 1, einstellungen());
  };
  $('#pl-zurueck').onclick = () => PLAYER.zurueck();
  $('#pl-zur-liste').onclick = () => { const e = einstellungen(); playlistHinzu({ sura, von: Number($('#pl-von').value) || 1, bis: Math.max(e.bis, Number($('#pl-von').value) || 1) }); };
  $('#pl-vor').onclick = () => PLAYER.vor();
  $('#pl-sure').onchange = (e) => { location.hash = `#/player/${e.target.value}`; };
  $('#pl-rez').onchange = (e) => {
    PLAYER.rezitator = e.target.value; localStorage.setItem('rezitator', PLAYER.rezitator);
    if (PLAYER.audio.getAttribute('src')) PLAYER.laden(!PLAYER.audio.paused);
  };
  $('#pl-tempo').onchange = (e) => { PLAYER.tempo = Number(e.target.value); localStorage.setItem('tempo', PLAYER.tempo); PLAYER.audio.playbackRate = PLAYER.tempo; };
  for (const id of ['#pl-wdh', '#pl-schleife', '#pl-bis']) $(id).onchange = () => {
    if (PLAYER.sure?.nr === sura) { const e = einstellungen(); PLAYER.wiederholen = e.wiederholen; PLAYER.schleife = e.schleife; PLAYER.bis = Math.max(e.bis, PLAYER.vers); }
  };
  $('#pl-verse').onclick = (e) => {
    const v = e.target.closest('.vers');
    if (!v) return;
    $('#pl-von').value = v.dataset.vers;
    PLAYER.spielen(sura, Number(v.dataset.vers), einstellungen());
  };
  status();
}

// ---------- Mehr ----------
function seiteMehr() {
  const lehrer = ICH?.role === 'lehrer';
  const punkte = [
    ['Lernen', [
      ['#/quran', 'quran', 'Quran lesen', 'Arabisch und Deutsch'],
      ICH && !lehrer ? ['#/hifz', 'lernen', 'Mein Hifz', 'Fortschritt und Gelerntes abhaken'] : null,
      ICH && !lehrer ? ['#/wiederholen', 'wiederholen', 'Wiederholen', 'Gelernte Abschnitte im richtigen Abstand'] : null,
      ['#/lesezeichen', 'lesezeichen', 'Lesezeichen', 'Gemerkte Verse'],
      ['#/suche', 'suche', 'Suche', 'Im ganzen Quran suchen'],
    ]],
    ['Hören', [
      ['#/player', 'player', 'Quran-Player', 'Rezitationen hören und wiederholen'],
      ['#/playlist', 'liste', 'Wiedergabeliste', 'Eigene Liste zum Hören'],
    ]],
    ICH && lehrer ? ['Unterricht', [
      ['#/schueler', 'schueler', 'Meine Schüler', 'Hifz eintragen'],
      ['#/anwesenheit', 'haken', 'Anwesenheit', 'Alle Termine im Überblick'],
    ]] : null,
    ['Tag und Kalender', [
      ['#/heute', 'stern', 'Heute', 'Vers und Bittgebet des Tages'],
      ['#/kalender', 'mond', 'Islamischer Kalender', 'Hijri-Datum, wichtige Tage, Ramadan'],
    ]],
    ICH?.is_admin ? ['Verwaltung', [
      ['#/uebersicht', 'diagramm', 'Übersicht', 'Wer mit wem lernt, Hifz-Stand, Fehlzeiten'],
      ['#/admin', 'schild', 'Lehrerkonten', 'Neue Lehrer freischalten'],
    ]] : null,
    ['Konto', [
      ICH ? ['#/konto', 'person', 'Konto', 'Passwort, Geräte, Daten, Abmelden'] : ['#/anmelden', 'schluessel', 'Anmelden', 'oder registrieren'],
      ICH ? ['#/einstellungen', 'einstellungen', 'Einstellungen', 'Erinnerungen, Schrift, Farbwelt'] : null,
    ]],
  ].filter(Boolean);
  app.innerHTML = `<h1>Mehr</h1>${punkte.map(([titel, liste]) => `
    <h2 class="abschnitt">${titel}</h2>
    <nav class="karte liste-karte" aria-label="${titel}">${liste.filter(Boolean).map(([h, i, t, u]) => `
      <a class="zeile" href="${h}">${ico(i)}<span class="txt">${t}<small>${u}</small></span>${ico('rechts', 'klein pfeil')}</a>`).join('')}</nav>`).join('')}`;
}

// ---------- Sperrbildschirm-Bild ----------
function zeilenUmbruch(ctx, text, breite) {
  const woerter = text.split(/\s+/);
  const zeilen = [];
  let z = '';
  for (const w of woerter) {
    const probe = z ? `${z} ${w}` : w;
    if (ctx.measureText(probe).width > breite && z) { zeilen.push(z); z = w; } else z = probe;
  }
  if (z) zeilen.push(z);
  return zeilen;
}

async function sperrbildErstellen(art) {
  const h = await heuteLaden();
  const v = art === 'hifz' ? h.lernvers : h.vers;
  if (!v) return toast(ICH ? 'Dein Lehrer hat noch keinen Lernvers eingetragen.' : 'Melde dich an, um deinen Lernvers zu sehen.');
  await document.fonts.load('60px "Amiri Quran"').catch(() => {});
  const B = 1179, H = 2556; // Handy hochkant
  const c = document.createElement('canvas');
  c.width = B; c.height = H;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, H);
  const th = THEMEN[document.documentElement.dataset.thema] || THEMEN.lapis;
  g.addColorStop(0, th.bild[0]); g.addColorStop(0.55, th.bild[1]); g.addColorStop(1, th.bild[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, B, H);
  // dezentes Muster
  ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 2;
  for (let y = 0; y < H; y += 120) for (let x = (y / 120) % 2 ? 60 : 0; x < B; x += 120) {
    ctx.beginPath(); ctx.moveTo(x, y - 40); ctx.lineTo(x + 40, y); ctx.lineTo(x, y + 40); ctx.lineTo(x - 40, y); ctx.closePath(); ctx.stroke();
  }
  // Text beginnt unter der Uhr (oberes Drittel bleibt frei)
  let y = H * 0.38;
  const rand = 110, breite = B - 2 * rand;
  ctx.textAlign = 'center';
  ctx.fillStyle = th.gold;
  ctx.font = '600 40px system-ui, sans-serif';
  ctx.fillText(art === 'hifz' ? 'MEIN LERNVERS' : 'VERS DES TAGES', B / 2, y);
  y += 90;
  ctx.direction = 'rtl';
  ctx.fillStyle = '#ffffff';
  let groesse = 72;
  ctx.font = `${groesse}px "Amiri Quran", serif`;
  const arText = arQuran(v.ar);
  let zeilen = zeilenUmbruch(ctx, arText, breite);
  while (zeilen.length > 7 && groesse > 44) { groesse -= 6; ctx.font = `${groesse}px "Amiri Quran", serif`; zeilen = zeilenUmbruch(ctx, arText, breite); }
  for (const z of zeilen) { y += groesse * 1.75; ctx.fillText(z, B / 2, y); }
  y += groesse * 0.9; // Platz für Unterlängen und Zeichen unter der Zeile
  ctx.direction = 'ltr';
  if (v.de) {
    y += 40;
    let dg = 40;
    ctx.font = `${dg}px Georgia, serif`;
    let dz = zeilenUmbruch(ctx, v.de, breite);
    while (dz.length > 8 && dg > 30) { dg -= 3; ctx.font = `${dg}px Georgia, serif`; dz = zeilenUmbruch(ctx, v.de, breite); }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const z of dz.slice(0, 10)) { ctx.fillText(z, B / 2, y); y += dg * 1.45; }
  }
  y += 50;
  ctx.fillStyle = th.gold;
  ctx.font = '600 38px system-ui, sans-serif';
  ctx.fillText(`${stelleName(v)}`, B / 2, Math.min(y, H - 260));
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '32px system-ui, sans-serif';
  ctx.fillText('Quraning', B / 2, H - 150);

  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const datei = new File([blob], `quraning-${art}-${new Date().toISOString().slice(0, 10)}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [datei] })) {
    try { await navigator.share({ files: [datei], title: 'Sperrbildschirm' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = datei.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Bild gespeichert – jetzt in den Handy-Einstellungen als Sperrbildschirm wählen');
}


// ---------- Wartendes Lehrerkonto (E-017) ----------
async function seiteStartWartend() {
  const heute = new Date();
  const hj = hijri(heute);
  app.innerHTML = `
    <h1 class="gruss">As-salamu alaikum, ${esc(ICH.name.split(' ')[0])}</h1>
    <p class="datum-zeile">${heute.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })} · ${hj.d}. ${HIJRI_MONATE[hj.m - 1]} ${hj.y}</p>
    <section class="karte haupt-karte warte-karte" aria-labelledby="warte-titel">
      <div class="warte-kopf">${ico('schild')}<h2 id="warte-titel">Dein Lehrerkonto wird geprüft</h2></div>
      <p>Damit nur echte Lehrer Schüler und Termine verwalten, schaltet ein Administrator neue Lehrerkonten frei.
        Danach siehst du hier deinen Lehrer-Code, deine Schüler und deine Termine.</p>
      <p class="leise" style="margin-bottom:0">Bis dahin kannst du den Quran lesen, hören und den Kalender nutzen.</p>
      <div class="zeile-knoepfe"><a class="knopf" href="#/quran">${ico('quran', 'klein')}Lesen</a><a class="knopf zweit" href="#/player">${ico('player', 'klein')}Hören</a></div>
    </section>
    <section class="karte vers-kompakt" id="lernvers" aria-label="Vers des Tages" hidden></section>
    ${ramadanKarte('kompakt')}
    <section class="karte dua-karte kompakt" id="dua" aria-label="Bittgebet des Tages" hidden></section>`;
  ramadanCountdownStarten();
  startHeute(true).catch(() => {});
}

// ---------- Verwaltung: Lehrer freischalten (nur Admins) ----------
async function adminHinweis(el) {
  const wartend = await api('/api/admin/lehrer?status=wartend');
  if (!wartend.length || !el.isConnected) return;
  el.innerHTML = `<a class="karte hinweis-zeile" href="#/admin">${ico('schild')}<span class="txt"><b>${wartend.length === 1 ? '1 Lehrerkonto wartet' : `${wartend.length} Lehrerkonten warten`}</b> auf Freischaltung</span>${ico('rechts', 'klein pfeil')}</a>`;
}

async function seiteAdmin() {
  if (!ICH.is_admin) { app.innerHTML = '<h1>Verwaltung</h1><div class="karte">Nur für Administratoren.</div>'; return; }
  const alle = await api('/api/admin/lehrer');
  const wartend = alle.filter((l) => l.status === 'wartend');
  const frei = alle.filter((l) => l.status !== 'wartend');
  const seit = (d) => new Date(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' });
  const zeile = (l, knopf) => `
    <div class="zeile admin-zeile">${ico('person')}<div class="txt"><b>${esc(l.name)}</b><small class="umbruch">${esc(l.email)}</small><small>registriert am ${seit(l.created_at)}</small></div>${knopf}</div>`;
  app.innerHTML = `
    <h1>Verwaltung</h1>
    <p class="leise">Neue Lehrerkonten ohne Freischaltcode warten hier. Erst nach der Freischaltung können sie Schüler, Termine und Hifz verwalten.</p>
    <a class="karte zeile-link" href="#/uebersicht">${ico('schueler')}<span class="txt"><b>Übersicht</b><small>Wer mit wem lernt, Hifz-Stand, Fehlzeiten</small></span>${ico('rechts', 'klein pfeil')}</a>
    <h2 class="abschnitt">Wartet auf Freischaltung · ${wartend.length}</h2>
    <section class="karte liste-karte">
      ${wartend.length ? wartend.map((l) => zeile(l, `<button type="button" class="knopf klein" data-frei="${l.id}" aria-label="${esc(l.name)} freischalten">${ico('haken', 'klein')}Freischalten</button>`)).join('')
        : `<div class="zeile">${ico('haken')}<div class="txt">Niemand wartet gerade.</div></div>`}
    </section>
    <h2 class="abschnitt">Freigeschaltete Lehrer · ${frei.length}</h2>
    <section class="karte liste-karte">
      ${frei.length ? frei.map((l) => zeile(l, l.id === ICH.id ? '<span class="leise" style="font-size:.85rem">Du</span>'
        : `<button type="button" class="knopf-text" data-zurueck="${l.id}" aria-label="Freischaltung von ${esc(l.name)} zurücknehmen">Zurücknehmen</button>`)).join('')
        : `<div class="zeile"><div class="txt leise">Noch keine.</div></div>`}
    </section>`;
  const setzen = async (id, status, text) => {
    try { await api(`/api/admin/lehrer/${id}`, { method: 'PUT', body: { status } }); toast(text); zeigen(); }
    catch (err) { toast(err.message); }
  };
  for (const b of $$('[data-frei]')) b.onclick = () => setzen(b.dataset.frei, 'freigeschaltet', 'Freigeschaltet');
  for (const b of $$('[data-zurueck]')) b.onclick = () => {
    if (confirm('Freischaltung zurücknehmen? Das Konto kann dann keine Schüler, Termine und Hifz mehr verwalten. Daten bleiben erhalten.'))
      setzen(b.dataset.zurueck, 'wartend', 'Freischaltung zurückgenommen');
  };
}

// ---------- Übersicht für Admins (E-021, nur lesen) ----------
async function seiteUebersicht() {
  if (!ICH.is_admin) { app.innerHTML = '<h1>Übersicht</h1><div class="karte">Nur für Administratoren.</div>'; return; }
  await suren();
  const u = await api('/api/admin/uebersicht');
  const tag = (d) => new Date(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  const tageHer = (d) => Math.floor((Date.now() - new Date(d)) / 86400000);
  const stelle = (s) => s.sura ? `${esc(SUREN[s.sura - 1].name_lat)} ${s.sura}:${s.ayah}` : 'noch kein Stand';
  const aktiv = u.gruppen.filter((g) => g.status === 'freigeschaltet');
  const alleSchueler = new Set(u.gruppen.flatMap((g) => g.schueler.map((s) => s.id)));
  const gehalten = aktiv.reduce((n, g) => n + g.gehalten, 0);

  const hinweis = (a) => a.art === 'fehlt'
    ? `<div class="zeile">${ico('person')}<div class="txt"><b>${esc(a.schueler)}</b> hat ${a.anzahl}× in Folge gefehlt<small>bei ${esc(a.lehrer)} · zuletzt ${tag(a.zuletzt)}</small></div></div>`
    : `<div class="zeile">${ico('kalender')}<div class="txt"><b>${esc(a.lehrer)}</b>: ${a.letzter ? `seit ${tageHer(a.letzter)} Tagen kein Unterricht` : 'noch kein Unterricht'}<small>${a.naechster ? `nächster Termin ${tag(a.naechster)}` : 'kein Termin geplant'}</small></div></div>`;

  const schuelerZeile = (s) => `
    <div class="zeile ue-schueler"><div class="txt"><b>${esc(s.name)}</b><small>${stelle(s)} · ${s.verse} Verse auswendig</small></div>
      <span class="ue-da" title="anwesend in den letzten 4 Wochen">${s.termine_4w ? `${s.da_4w}/${s.termine_4w} da` : '–'}</span></div>`;
  const gruppe = (g) => `
    <section class="karte liste-karte ue-gruppe" aria-labelledby="ue-${g.id}">
      <div class="ue-kopf">
        <div class="titelzeile"><h3 id="ue-${g.id}">${esc(g.name)}</h3>${g.status === 'freigeschaltet' ? `<span class="etikett">${g.schueler.length} Schüler</span>` : '<span class="marke-s s-verspaetet">wartet auf Freischaltung</span>'}</div>
        <p class="leise ue-meta">${g.letzter ? `Letzter Unterricht ${tag(g.letzter)}` : 'Noch kein Unterricht'}${g.naechster ? ` · nächster ${tag(g.naechster)}` : ''}<br>
          Letzte 4 Wochen: ${g.gehalten} gehalten${g.abgesagt ? `, ${g.abgesagt} abgesagt` : ''}</p>
      </div>
      ${g.schueler.length ? g.schueler.map(schuelerZeile).join('') : '<div class="zeile"><div class="txt leise">Noch keine Schüler.</div></div>'}
    </section>`;

  app.innerHTML = `
    <h1>Übersicht</h1>
    <p class="leise">Nur zum Ansehen. Eintragen und ändern können die Lehrer selbst.</p>
    <div class="ue-zahlen">
      <div><b>${aktiv.length}</b><small>Lehrer</small></div>
      <div><b>${alleSchueler.size}</b><small>Schüler</small></div>
      <div><b>${gehalten}</b><small>Termine in 4 Wochen</small></div>
    </div>
    <h2 class="abschnitt">Braucht Aufmerksamkeit · ${u.aufmerksamkeit.length}</h2>
    <section class="karte liste-karte">
      ${u.aufmerksamkeit.length ? u.aufmerksamkeit.map(hinweis).join('') : `<div class="zeile">${ico('haken')}<div class="txt">Alles in Ordnung.</div></div>`}
    </section>
    <h2 class="abschnitt">Gruppen</h2>
    ${u.gruppen.filter((g) => g.status === 'freigeschaltet' || g.schueler.length).map(gruppe).join('') || '<div class="karte leise">Noch keine Lehrer.</div>'}
    ${u.ohne_lehrer.length ? `
      <h2 class="abschnitt">Ohne Lehrer · ${u.ohne_lehrer.length}</h2>
      <section class="karte liste-karte">${u.ohne_lehrer.map((s) => `<div class="zeile">${ico('person')}<div class="txt">${esc(s.name)}</div></div>`).join('')}</section>` : ''}
    <p class="leise" style="font-size:.85rem">„Da“ zählt anwesend und verspätet. Gefehlt heißt unentschuldigt abwesend. Stand ${new Date(u.stand).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr.</p>`;
}

// ---------- Wiederholen (Spaced Repetition, E-016) ----------
const wDatum = (iso, heute) => {
  if (iso === heute) return 'heute';
  const t = new Date(`${iso}T12:00:00Z`), h = new Date(`${heute}T12:00:00Z`);
  const diff = Math.round((t - h) / 86400000);
  if (diff === 1) return 'morgen';
  return t.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
};
const wPlan = () => api(`/api/wiederholung?zz=${encodeURIComponent(ZEITZONE)}`);

async function wiederholenZeile(el) {
  const p = await wPlan();
  if (!p.gesamt || !el.isConnected) return;
  const n = p.heute.length;
  el.innerHTML = `<div class="trenn"></div>
    <a class="wiederholen-zeile" href="#/wiederholen">${ico('wiederholen')}<span class="txt">${n
      ? `<b>Heute wiederholen: ${n} ${n === 1 ? 'Abschnitt' : 'Abschnitte'}</b><small>${esc([...new Set(p.heute.map((a) => SUREN[a.sura - 1]?.name_lat).filter(Boolean))].slice(0, 3).join(', '))}${new Set(p.heute.map((a) => a.sura)).size > 3 ? ' …' : ''}</small>`
      : `<b>Für heute alles wiederholt</b><small>Nächstes Mal ${wDatum(p.naechstes, p.heute_datum)}</small>`}</span>${ico('rechts', 'klein pfeil')}</a>`;
}

async function seiteWiederholen() {
  const [p] = await Promise.all([wPlan(), suren()]);
  const name = (s) => SUREN[s - 1];
  const titel = (a) => `${esc(name(a.sura).name_lat)} <span class="leise">(${a.sura})</span>`;
  const verse = (a) => (a.von === a.bis ? `Vers ${a.von}` : `Verse ${a.von}–${a.bis}`);
  const status = (a) => a.neu ? '<span class="marke-s s-entschuldigt">neu</span>'
    : a.faellig < p.heute_datum ? `<span class="marke-s s-verspaetet">seit ${wDatum(a.faellig, p.heute_datum)}</span>`
    : '';
  const karte = (a) => `
    <section class="karte w-karte" aria-labelledby="w-${a.sura}-${a.block}">
      <div class="titelzeile"><h3 id="w-${a.sura}-${a.block}">${titel(a)}</h3>${status(a)}</div>
      <div class="sure-zeile"><span>${verse(a)}</span><span class="arabisch" lang="ar" dir="rtl">${esc(name(a.sura).name_ar)}</span></div>
      <div class="neben-aktionen"><a class="knopf-text" href="#/quran/${a.sura}/${a.von}">${ico('quran', 'klein')}Lesen</a><button type="button" class="knopf-text" data-hoeren="${a.sura}:${a.von}:${a.bis}">${ico('player', 'klein')}Anhören</button></div>
      <p class="w-frage">Wie gut konntest du es auswendig?</p>
      <div class="w-bewertung" role="group" aria-label="Bewertung für ${esc(name(a.sura).name_lat)}, ${verse(a)}">
        <button type="button" class="w-knopf sicher" data-w="${a.sura}:${a.block}:sicher">Sicher<small>wieder ${wDatum(a.vorschau.sicher, p.heute_datum)}</small></button>
        <button type="button" class="w-knopf unsicher" data-w="${a.sura}:${a.block}:unsicher">Unsicher<small>wieder ${wDatum(a.vorschau.unsicher, p.heute_datum)}</small></button>
        <button type="button" class="w-knopf vergessen" data-w="${a.sura}:${a.block}:vergessen">Vergessen<small>wieder ${wDatum(a.vorschau.vergessen, p.heute_datum)}</small></button>
      </div>
    </section>`;
  const leer = !p.gesamt
    ? `<section class="karte leer-karte">${ico('wiederholen')}<h2>Noch nichts zu wiederholen</h2>
        <p class="leise">Sobald du Verse als gelernt markierst oder dein Lehrer Hifz einträgt, erscheinen sie hier in Abschnitten zu 10 Versen.</p>
        <a class="knopf" href="#/hifz">Zu meinem Hifz</a></section>`
    : !p.heute.length
      ? `<section class="karte leer-karte fertig">${ico('haken')}<h2>Für heute alles wiederholt</h2>
          <p class="leise">Nächster Abschnitt: ${wDatum(p.naechstes, p.heute_datum)}</p></section>` : '';
  app.innerHTML = `
    <h1>Wiederholen</h1>
    ${p.heute.length ? `<p class="leise">Heute ${p.heute.length === 1 ? 'ist 1 Abschnitt' : `sind ${p.heute.length} Abschnitte`} dran. Sag jeden zuerst auswendig auf, schau dann nach und bewerte ehrlich, wie es ging.</p>` : ''}
    ${leer}
    ${p.heute.map(karte).join('')}
    ${p.weitere ? `<p class="leise">Noch ${p.weitere} weitere ${p.weitere === 1 ? 'Abschnitt ist' : 'Abschnitte sind'} fällig. Sie kommen morgen dran, damit es pro Tag nicht zu viel wird.</p>` : ''}
    ${p.bald.length ? `<h2 class="abschnitt">Demnächst</h2>
      <section class="karte liste-karte">${p.bald.map((a) => `
        <div class="zeile"><span class="w-tag">${wDatum(a.faellig, p.heute_datum)}</span><div class="txt">${esc(name(a.sura).name_lat)} (${a.sura})<small>${verse(a)}</small></div></div>`).join('')}</section>` : ''}
    <details class="karte w-erklaerung">
      <summary>So funktioniert der Plan</summary>
      <p>Jede Sure ist in Abschnitte zu 10 Versen geteilt. Ein Abschnitt kommt dran, sobald du darin etwas gelernt hast.</p>
      <ul>
        <li><b>Sicher:</b> der Abstand wird länger – 1, 2, 4, 7, 14, 30, dann 60 Tage.</li>
        <li><b>Unsicher:</b> der Abstand wird wieder kürzer.</li>
        <li><b>Vergessen:</b> morgen noch einmal, dann von vorn.</li>
      </ul>
      <p class="leise" style="margin-bottom:0">Höchstens 10 Abschnitte pro Tag. Dein Lehrer sieht diese Bewertungen nicht.</p>
    </details>`;
  hoerenKnoepfe(app);
  for (const b of $$('[data-w]')) b.onclick = async () => {
    const [sura, block, bewertung] = b.dataset.w.split(':');
    $$(`[data-w^="${sura}:${block}:"]`).forEach((x) => { x.disabled = true; });
    try {
      const r = await api(`/api/wiederholung?zz=${encodeURIComponent(ZEITZONE)}`, { method: 'POST', body: { sura: Number(sura), block: Number(block), bewertung } });
      toast(`Gespeichert · wieder ${wDatum(r.faellig, p.heute_datum)}`);
      zeigen();
    } catch (err) { toast(err.message); $$(`[data-w^="${sura}:${block}:"]`).forEach((x) => { x.disabled = false; }); }
  };
}
