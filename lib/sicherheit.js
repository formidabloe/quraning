// Sicherheit: HTTP-Header, Herkunftsprüfung (CSRF), einfache Ratenbegrenzung, Fehlerbehandlung.
// Bewusst ohne zusätzliche Bibliotheken; alles hier ist klein und testbar.

// ---------- Erlaubte Herkünfte ----------
// ERLAUBTE_ORIGINS="https://quraning.at,https://www.quraning.at" (Komma-getrennt).
// Ohne Angabe gilt nur die eigene Adresse (Host-Header) als erlaubt.
function erlaubteOrigins() {
  return (process.env.ERLAUBTE_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
}

function originErlaubt(origin, host) {
  if (!origin) return true; // Nicht-Browser-Clients (curl, Tests, Kalender-Apps) senden keinen Origin
  if (origin === 'null') return false;
  const liste = erlaubteOrigins();
  if (liste.length) return liste.includes(origin);
  try { return new URL(origin).host === host; } catch { return false; }
}

// Für zustandsändernde Anfragen: fremde Herkunft ablehnen (Schutz vor CSRF zusätzlich zu SameSite=Lax)
function herkunftPruefen(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!originErlaubt(req.headers.origin, req.headers.host)) {
    return res.status(403).json({ fehler: 'Anfrage von einer fremden Seite abgelehnt.' });
  }
  next();
}

// ---------- Sicherheits-Header ----------
const AUDIO_QUELLEN = ['https://everyayah.com', 'https://cdn.islamic.network'];
function header(req, res, next) {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    // Inline-Styles werden in den Vorlagen (style="…") genutzt; Skripte bleiben streng.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `media-src 'self' blob: ${AUDIO_QUELLEN.join(' ')}`,
    "connect-src 'self' ws: wss:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()');
  if (process.env.COOKIE_SECURE === '1') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  // Kontobezogene API-Antworten nie in gemeinsamen Caches ablegen
  if (req.path.startsWith('/api/') || req.path.startsWith('/kalender/')) res.setHeader('Cache-Control', 'no-store');
  next();
}

// ---------- Ratenbegrenzung (im Speicher, pro Schlüssel) ----------
// Reicht für eine einzelne Server-Instanz. Bei mehreren Instanzen: gemeinsamer Speicher nötig (siehe docs/SECURITY_PRIVACY.md).
function begrenzer({ fenster_ms, max, schluessel, text = 'Zu viele Versuche. Bitte warte kurz und versuche es dann noch einmal.' }) {
  const zaehler = new Map(); // key -> { n, bis }
  const aufraeumen = setInterval(() => {
    const jetzt = Date.now();
    for (const [k, v] of zaehler) if (v.bis <= jetzt) zaehler.delete(k);
  }, Math.max(fenster_ms, 60000));
  aufraeumen.unref();
  const mw = (req, res, next) => {
    const k = schluessel(req);
    const jetzt = Date.now();
    let e = zaehler.get(k);
    if (!e || e.bis <= jetzt) { e = { n: 0, bis: jetzt + fenster_ms }; zaehler.set(k, e); }
    e.n++;
    if (e.n > max) {
      res.setHeader('Retry-After', Math.ceil((e.bis - jetzt) / 1000));
      return res.status(429).json({ fehler: text });
    }
    next();
  };
  mw.zuruecksetzen = () => zaehler.clear();
  return mw;
}

const ip = (req) => req.ip || req.socket?.remoteAddress || '?';

// ---------- Fehlerbehandlung: nie Stacktraces an den Browser ----------
function fehlerBehandlung(err, req, res, _next) {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('Serverfehler:', req.method, req.path, err);
  if (res.headersSent) return;
  const text = status === 400 && err.type === 'entity.parse.failed' ? 'Die Anfrage konnte nicht gelesen werden.'
    : status === 413 ? 'Die Daten sind zu groß.'
    : status < 500 ? 'Ungültige Anfrage.' : 'Da ist etwas schiefgelaufen. Bitte versuche es noch einmal.';
  res.status(status).json({ fehler: text });
}

module.exports = { header, herkunftPruefen, originErlaubt, begrenzer, ip, fehlerBehandlung, AUDIO_QUELLEN };
