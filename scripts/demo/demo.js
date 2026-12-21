/* Quraning – Demo-Modus (nur in der statischen Vorführ-Version, siehe scripts/demo-bauen.js)
   Beantwortet Anfragen an /api im Browser aus vorbereiteten Beispieldaten. Es gibt keinen Server:
   Nichts wird verschickt, Änderungen leben nur bis zum Neuladen der Seite. */
'use strict';
(() => {
  const echtesFetch = window.fetch.bind(window);
  const BASIS = location.pathname.replace(/[^/]*$/, '');
  const ROLLE_KEY = 'demo-rolle';
  const ROLLEN_TEXT = { lehrerin: 'Lehrerin', schueler: 'Schüler' };
  const NICHT_IN_DER_DEMO = 'Das geht nur in der echten App, nicht in der Demo.';

  const rolle = () => { try { return localStorage.getItem(ROLLE_KEY); } catch { return null; } };
  const rolleSetzen = (r) => { try { r ? localStorage.setItem(ROLLE_KEY, r) : localStorage.removeItem(ROLLE_KEY); } catch {} };

  const json = (p) => echtesFetch(BASIS + 'demo-daten/' + p).then((r) => { if (!r.ok) throw new Error(p); return r.json(); });
  const info = json('info.json');
  const rollenDaten = {};
  const daten = (r) => (rollenDaten[r] ||= json(r + '.json'));
  const suren = {};
  const sure = (nr) => (suren[nr] ||= json(`suren/${nr}.json`));
  const aenderungen = {}; // im Speicher: { rolle: { schlüssel: antwort } }

  // Beispieldaten wurden zu einem festen Zeitpunkt aufgenommen. Alle Zeitangaben rücken so weit vor, dass
  // der Abstand zu „jetzt“ gleich bleibt (der nächste Termin ist immer bald, der letzte vor einer Woche).
  let versatz = 0;
  const datumZeit = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z?)?$/;
  const zweistellig = (n) => String(n).padStart(2, '0');
  function verschieben(s) {
    if (!datumZeit.test(s)) return s;
    if (s.length === 10) {
      const d = new Date(s + 'T12:00:00'); d.setTime(d.getTime() + versatz);
      return `${d.getFullYear()}-${zweistellig(d.getMonth() + 1)}-${zweistellig(d.getDate())}`;
    }
    const sql = s[10] === ' ';
    const d = new Date(sql ? s.replace(' ', 'T') + 'Z' : s);
    if (Number.isNaN(d.getTime())) return s;
    const neu = new Date(d.getTime() + versatz).toISOString();
    return sql ? neu.slice(0, 19).replace('T', ' ') : neu;
  }
  function zeitenAnpassen(x) {
    if (typeof x === 'string') return verschieben(x);
    if (Array.isArray(x)) return x.map(zeitenAnpassen);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, zeitenAnpassen(v)]));
    return x;
  }
  const bereit = info.then((i) => {
    const v = Date.now() - new Date(i.aufgenommen).getTime();
    versatz = Math.round(v / (15 * 60000)) * 15 * 60000;
    return i;
  });

  const antwort = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fehler = (status, text) => antwort(status, { fehler: text });

  async function bodyLesen(init) {
    if (!init?.body || typeof init.body !== 'string') return {};
    try { return JSON.parse(init.body); } catch { return {}; }
  }

  async function api(url, init) {
    const i = await bereit;
    const methode = (init?.method || 'GET').toUpperCase();
    const p = url.pathname.slice(url.pathname.indexOf('/api/'));
    const q = new URLSearchParams(url.search); q.delete('zz');
    const schluessel = p + (q.toString() ? '?' + q.toString() : '');
    const r = rolle();
    const body = await bodyLesen(init);

    // Anmelden: nur mit den Beispielkonten
    if (p === '/api/anmelden' && methode === 'POST') {
      const e = String(body.email || '').trim().toLowerCase();
      const gefunden = Object.keys(i.rollen).find((k) => i.rollen[k] === e);
      if (!gefunden) return fehler(400, 'In der Demo meldest du dich oben über „Lehrerin“ oder „Schüler“ an.');
      rolleSetzen(gefunden); leisteZeichnen();
      return antwort(200, { ok: true });
    }
    if (p === '/api/registrieren') return fehler(400, 'In der Demo gibt es keine neuen Konten. Wähle oben „Lehrerin“ oder „Schüler“.');
    if (p === '/api/abmelden') { rolleSetzen(null); leisteZeichnen(); return antwort(200, { ok: true }); }

    if (!r) {
      if (p === '/api/ich') return antwort(200, (await daten('gast'))['/api/ich'].b);
      return fehler(401, 'Bitte melde dich an.');
    }

    // Quran: für alle Rollen gleich
    if (methode === 'GET' && p === '/api/suren') return antwort(200, await json('suren.json'));
    const sm = /^\/api\/suren\/(\d+)$/.exec(p);
    if (methode === 'GET' && sm) {
      const nr = Number(sm[1]);
      return nr >= 1 && nr <= 114 ? antwort(200, await sure(nr)) : fehler(404, 'Sure nicht gefunden.');
    }
    // Online-Unterricht braucht den echten Server (Video-Verbindung)
    if (p === '/api/ice') return fehler(400, 'Der Online-Unterricht mit Video geht nur in der echten App, nicht in der Demo.');
    if (methode === 'GET' && p === '/api/suche') return antwort(200, await suche(q.get('q') || ''));

    const meine = (aenderungen[r] ||= {});
    const d = await daten(r);
    if (methode === 'GET') {
      if (schluessel in meine) return antwort(200, meine[schluessel]);
      const e = d[schluessel];
      if (!e) return fehler(404, 'In der Demo nicht vorhanden.');
      return antwort(e.s, zeitenAnpassen(e.b));
    }

    // Änderungen: einige bleiben bis zum Neuladen erhalten, der Rest wird nur bestätigt
    const dm = /^\/api\/daten\/(lesezeichen|playlist|gelernt)$/.exec(p);
    if (dm && methode === 'PUT') { meine[p] = { wert: body.wert }; return antwort(200, { ok: true }); }
    if (p === '/api/einstellungen' && methode === 'PUT') {
      const alt = meine[p] || d[p]?.b || {};
      meine[p] = { ...alt, ...Object.fromEntries(Object.entries(body).filter(([k]) => ['vers_zeit', 'vers_art', 'zeitzone'].includes(k))) };
      return antwort(200, { ok: true });
    }
    if (p === '/api/konto/name' && methode === 'PUT') return antwort(200, { name: String(body.name || '').slice(0, 80) });
    if (p === '/api/termine' && methode === 'POST') return antwort(200, { ids: [0] });
    if (p === '/api/wiederholung' && methode === 'POST') {
      const tage = { sicher: 7, unsicher: 2, vergessen: 1 }[body.bewertung] || 1;
      const f = new Date(); f.setDate(f.getDate() + tage);
      return antwort(200, { faellig: `${f.getFullYear()}-${zweistellig(f.getMonth() + 1)}-${zweistellig(f.getDate())}` });
    }
    if (/^\/api\/(hifz|hifz-aktuell|anwesenheit|termine)(\/|$)/.test(p) || p.startsWith('/api/admin/lehrer/')) return antwort(200, { ok: true });
    return fehler(400, NICHT_IN_DER_DEMO);
  }

  // Suche wie auf dem Server (lib/quran.js): Arabisch ohne Vokalzeichen, Deutsch ohne Groß/Klein
  function normArabisch(t) {
    return t.normalize('NFC')
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[ٱأإآٲٳ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/\s+/g, ' ').trim();
  }
  let alleSuren = null;
  async function suche(q, max = 100) {
    q = String(q || '').trim();
    if (q.length < 2) return { treffer: [], gesamt: 0 };
    alleSuren ||= Promise.all(Array.from({ length: 114 }, (_, i) => sure(i + 1))).then((l) => l.map((s) => ({ s, norm: s.verse.map((v) => normArabisch(v.ar)) })));
    const liste = await alleSuren;
    const arabisch = /[\u0600-\u06FF]/.test(q);
    const nq = arabisch ? normArabisch(q) : q.toLowerCase().normalize('NFC');
    const treffer = []; let gesamt = 0;
    for (const { s, norm } of liste) {
      s.verse.forEach((v, ai) => {
        const text = arabisch ? norm[ai] : (v.de || '').toLowerCase().normalize('NFC');
        if (!text.includes(nq)) return;
        gesamt++;
        if (treffer.length < max) treffer.push({ sura: s.nr, ayah: v.nr, ar: v.ar, de: v.de });
      });
    }
    return { treffer, gesamt, deutschDa: true };
  }

  window.fetch = async (eingabe, init) => {
    const roh = typeof eingabe === 'string' ? eingabe : eingabe.url;
    const url = new URL(roh, location.href);
    if (url.origin === location.origin && url.pathname.includes('/api/')) {
      try { return await api(url, init); } catch { return fehler(500, 'Die Beispieldaten konnten nicht geladen werden.'); }
    }
    if (typeof eingabe === 'string' && eingabe.startsWith('/') && !eingabe.startsWith('//')) return echtesFetch(BASIS + eingabe.slice(1), init);
    return echtesFetch(eingabe, init);
  };

  // ---------- Leiste oben: Demo-Hinweis und Rolle wählen ----------
  function wechseln(r) {
    rolleSetzen(r);
    location.replace(location.pathname + '#/');
    location.reload();
  }
  function leisteZeichnen() {
    let el = document.getElementById('demo-leiste');
    if (!el) {
      if (!document.body) return;
      el = document.createElement('div');
      el.id = 'demo-leiste'; el.className = 'demo-leiste';
      el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Demo');
      document.body.prepend(el);
    }
    const r = rolle();
    el.innerHTML = '';
    const text = document.createElement('p');
    text.innerHTML = '<strong>Demo</strong> mit erfundenen Beispieldaten. Änderungen werden nicht gespeichert.';
    const knoepfe = document.createElement('div');
    knoepfe.className = 'demo-rollen';
    const beschriftung = document.createElement('span');
    beschriftung.textContent = 'Ansehen als:';
    knoepfe.append(beschriftung);
    for (const [k, t] of Object.entries(ROLLEN_TEXT)) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = t;
      b.setAttribute('aria-pressed', String(r === k));
      b.onclick = () => wechseln(k);
      knoepfe.append(b);
    }
    el.append(text, knoepfe);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', leisteZeichnen);
  else leisteZeichnen();
})();
