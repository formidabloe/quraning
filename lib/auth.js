// Anmeldung: Passwörter mit scrypt, Sitzung über ein Cookie.
// Sitzungen werden serverseitig nur als SHA-256-Hash gespeichert, laufen ab und sind widerrufbar.
const crypto = require('node:crypto');
const { db } = require('./db');

const COOKIE = 'quran_sitzung';
const SITZUNG_TAGE = Number(process.env.SITZUNG_TAGE || 30);        // ohne Nutzung läuft eine Sitzung nach so vielen Tagen ab
const SITZUNG_MAX_TAGE = Number(process.env.SITZUNG_MAX_TAGE || 180); // spätestens dann muss man sich neu anmelden
const TAG_MS = 86400000;

function hashPasswort(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}
function pruefePasswort(pw, gespeichert) {
  const [saltHex, hashHex] = String(gespeichert || '').split(':');
  if (!saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  const soll = Buffer.from(hashHex, 'hex');
  return soll.length === hash.length && crypto.timingSafeEqual(hash, soll);
}
// Gleich lange Rechenzeit, auch wenn es die E-Mail nicht gibt (erschwert das Ausprobieren von Adressen)
const DUMMY_HASH = hashPasswort(crypto.randomBytes(12).toString('hex'));

function zufallsCode(laenge = 6) {
  const zeichen = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne verwechselbare Zeichen
  const out = [];
  while (out.length < laenge) {
    const b = crypto.randomBytes(1)[0];
    if (b < 256 - (256 % zeichen.length)) out.push(zeichen[b % zeichen.length]); // ohne Verzerrung
  }
  return out.join('');
}
const token = (n = 32) => crypto.randomBytes(n).toString('base64url');
const tokenHash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

// ---------- Administratoren ----------
// ADMIN_EMAILS="a@example.org,b@example.org": diese Konten sind Administratoren (z. B. für Übersetzungen, Lehrer-Freischaltung).
function adminEmails() {
  return (process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}
const istAdmin = (user) => !!user && adminEmails().includes(String(user.email).toLowerCase());

// ---------- Sitzungen ----------
function neueSitzung(userId, geraet = '') {
  const t = token();
  db.prepare('INSERT INTO sessions (token, user_id, last_seen, device) VALUES (?, ?, ?, ?)')
    .run(tokenHash(t), userId, new Date().toISOString(), String(geraet).slice(0, 120));
  return t;
}

function cookieLesen(header, name) {
  if (!header) return null;
  for (const teil of header.split(';')) {
    const [k, ...v] = teil.trim().split('=');
    if (k === name) { try { return decodeURIComponent(v.join('=')); } catch { return null; } }
  }
  return null;
}

function sitzungGueltig(s, jetzt = Date.now()) {
  const erstellt = Date.parse(s.created_at);
  const zuletzt = Date.parse(s.last_seen || s.created_at);
  return jetzt - zuletzt < SITZUNG_TAGE * TAG_MS && jetzt - erstellt < SITZUNG_MAX_TAGE * TAG_MS;
}

const USER_FELDER = 'u.id, u.name, u.email, u.role, u.invite_code, u.cal_token, u.teacher_status';
function userAusToken(t) {
  if (!t || t.length > 200) return null;
  let s = db.prepare('SELECT token, user_id, created_at, last_seen FROM sessions WHERE token = ?').get(tokenHash(t));
  if (!s) {
    // Sitzungen aus älteren Versionen lagen im Klartext: einmalig auf den Hash umstellen
    const alt = db.prepare('SELECT token, user_id, created_at, last_seen FROM sessions WHERE token = ?').get(t);
    if (!alt) return null;
    db.prepare('UPDATE sessions SET token = ? WHERE token = ?').run(tokenHash(t), t);
    s = { ...alt, token: tokenHash(t) };
  }
  if (!sitzungGueltig(s)) { db.prepare('DELETE FROM sessions WHERE token = ?').run(s.token); return null; }
  // "Zuletzt genutzt" höchstens alle 10 Minuten schreiben
  const jetzt = new Date();
  if (jetzt - Date.parse(s.last_seen || s.created_at) > 10 * 60000) {
    db.prepare('UPDATE sessions SET last_seen = ? WHERE token = ?').run(jetzt.toISOString(), s.token);
  }
  const u = db.prepare(`SELECT ${USER_FELDER} FROM users u WHERE u.id = ?`).get(s.user_id);
  if (!u) return null;
  return { ...u, is_admin: istAdmin(u), sitzung: s.token };
}
const userAusCookie = (cookieHeader) => userAusToken(cookieLesen(cookieHeader, COOKIE));

function sitzungBeenden(t) {
  if (t) db.prepare('DELETE FROM sessions WHERE token = ? OR token = ?').run(tokenHash(t), t);
}
function alleSitzungenBeenden(userId, ausserHash = null) {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token IS NOT ?').run(userId, ausserHash);
}
function abgelaufeneLoeschen(jetzt = Date.now()) {
  const grenzeIdle = new Date(jetzt - SITZUNG_TAGE * TAG_MS).toISOString();
  const grenzeMax = new Date(jetzt - SITZUNG_MAX_TAGE * TAG_MS).toISOString();
  return db.prepare('DELETE FROM sessions WHERE COALESCE(last_seen, created_at) < ? OR created_at < ?').run(grenzeIdle, grenzeMax).changes;
}

function setzeCookie(res, wert, maxAgeSek) {
  const sicher = process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  res.append('Set-Cookie', `${COOKIE}=${encodeURIComponent(wert)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSek}${sicher}`);
}
const COOKIE_SEK = SITZUNG_MAX_TAGE * 86400;

// ---------- Express-Middleware ----------
function anmeldung(req, _res, next) {
  req.user = userAusCookie(req.headers.cookie);
  next();
}
function nurAngemeldet(req, res, next) {
  if (!req.user) return res.status(401).json({ fehler: 'Bitte melde dich an.' });
  next();
}
function nurLehrer(req, res, next) {
  if (!req.user) return res.status(401).json({ fehler: 'Bitte melde dich an.' });
  if (req.user.role !== 'lehrer') return res.status(403).json({ fehler: 'Nur für Lehrer.' });
  if (req.user.teacher_status !== 'freigeschaltet') return res.status(403).json({ fehler: 'Dein Lehrerkonto ist noch nicht freigeschaltet.' });
  next();
}
function nurAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ fehler: 'Bitte melde dich an.' });
  if (!req.user.is_admin) return res.status(403).json({ fehler: 'Nur für Administratoren.' });
  next();
}

module.exports = {
  COOKIE, COOKIE_SEK, SITZUNG_TAGE, SITZUNG_MAX_TAGE, DUMMY_HASH,
  hashPasswort, pruefePasswort, zufallsCode, token, tokenHash, neueSitzung, cookieLesen,
  userAusCookie, userAusToken, sitzungBeenden, alleSitzungenBeenden, abgelaufeneLoeschen,
  setzeCookie, anmeldung, nurAngemeldet, nurLehrer, nurAdmin, istAdmin,
};
