// Service Worker: Offline-Nutzung und Erinnerungen (Push).
//
// Cache-Strategien (siehe docs/ARCHITECTURE.md, Abschnitt „Offline“):
//   App-Dateien (HTML, JS, CSS, Icons)  Netz zuerst (mit Zeitlimit), sonst Kopie aus dem Cache
//   Quran-Daten (/api/suren…, Status)   Kopie sofort, im Hintergrund aktualisieren (stale-while-revalidate)
//   Schriftarten                        Cache zuerst (Dateien ändern sich nie)
//   Andere API-Anfragen                 nur Netz; offline eine JSON-Antwort mit Status 503 (nie HTML)
//   Kalender-Abo, Audio (fremde Server)  nicht angefasst
// Persönliche Daten (Lesezeichen, Termine, Hifz, Konto) werden nicht im Browser-Cache abgelegt.
const VERSION = 'v15';
const APP = `quraning-app-${VERSION}`;
const QURAN = 'quraning-quran-v1';   // Quran-Text: bleibt über App-Updates erhalten
const SCHRIFT = 'quraning-schrift-v1';
const BEHALTEN = [APP, QURAN, SCHRIFT];
const GRUNDDATEIEN = ['/', '/index.html', '/app.js', '/icons.js', '/extras.js', '/bibliothek.js', '/thema.js', '/rezitatoren.json',
  '/style.css', '/icon.svg', '/icon-192.png', '/manifest.json'];
const SCHRIFTEN = ['/schrift/amiri-quran-arabic-400-normal.woff2', '/schrift-amiri/amiri-latin-400-normal.woff2', '/schrift-amiri/amiri-latin-700-normal.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const app = await caches.open(APP);
    await app.addAll(GRUNDDATEIEN);
    const schrift = await caches.open(SCHRIFT);
    await Promise.all(SCHRIFTEN.map((u) => schrift.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // Alte App-Caches löschen. Gespeicherte Quran-Suren aus älteren Versionen (bis v7 lag alles in „quraning-vN“)
    // vorher in den Quran-Cache übernehmen, damit offline Gelesenes nach dem Update erhalten bleibt.
    const quran = await caches.open(QURAN);
    for (const k of await caches.keys()) {
      if (!k.startsWith('quraning-') || BEHALTEN.includes(k)) continue;
      const alt = await caches.open(k);
      for (const req of await alt.keys()) {
        if (/^\/api\/suren(\/\d+)?$/.test(new URL(req.url).pathname) && !(await quran.match(req))) {
          const r = await alt.match(req);
          if (r && r.headers.get('content-type')?.includes('application/json')) await quran.put(req, r);
        }
      }
      await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

const offlineAntwort = () => new Response(JSON.stringify({ fehler: 'Keine Internetverbindung. Dieser Inhalt ist offline nicht gespeichert.', offline: true }), {
  status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

async function netzMitZeitlimit(req, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(req, { signal: ctrl.signal }); } finally { clearTimeout(t); }
}

async function appDatei(req, istSeite) {
  const cache = await caches.open(APP);
  try {
    const r = await netzMitZeitlimit(req, 4000);
    if (r.ok && r.type === 'basic') cache.put(istSeite ? '/index.html' : req, r.clone());
    return r;
  } catch {
    const kopie = await cache.match(istSeite ? '/index.html' : req, { ignoreSearch: true });
    if (kopie) return kopie;
    if (istSeite) return new Response('<!doctype html><meta charset="utf-8"><title>Offline</title><p style="font-family:sans-serif;padding:2rem">Quraning ist gerade offline nicht verfügbar. Bitte verbinde dich einmal mit dem Internet.</p>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    return new Response('', { status: 504 });
  }
}

async function quranDaten(e) {
  const cache = await caches.open(QURAN);
  const kopie = await cache.match(e.request);
  const netz = fetch(e.request).then((r) => {
    if (r.ok) cache.put(e.request, r.clone());
    return r;
  });
  if (kopie) { e.waitUntil(netz.catch(() => {})); return kopie; }
  try { return await netz; } catch { return offlineAntwort(); }
}

async function schrift(req) {
  const cache = await caches.open(SCHRIFT);
  const kopie = await cache.match(req);
  if (kopie) return kopie;
  const r = await fetch(req);
  if (r.ok) cache.put(req, r.clone());
  return r;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Audio u. a. von fremden Servern: Browser regelt das selbst
  const p = url.pathname;
  if (req.mode === 'navigate') return e.respondWith(appDatei(req, true));
  if (p.startsWith('/schrift')) return e.respondWith(schrift(req));
  if (p === '/api/suren' || /^\/api\/suren\/\d+$/.test(p) || p === '/api/quran/status') return e.respondWith(quranDaten(e));
  if (p.startsWith('/api/')) return e.respondWith(fetch(req).catch(offlineAntwort));
  if (p.startsWith('/kalender/') || p === '/sw.js') return;
  e.respondWith(appDatei(req, false));
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: 'Quraning', body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Quraning', {
    body: d.body, tag: d.tag, data: { url: typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/' }, icon: '/icon-192.png', badge: '/icon-192.png', renotify: !!d.tag,
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((liste) => {
    for (const c of liste) { if ('focus' in c) { c.postMessage({ url }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
