// Online-Unterricht: WebSocket für Video-Signale (WebRTC), Chat, gemeinsamen Quran-Vers
// und automatische Anwesenheit.
const { WebSocketServer } = require('ws');
const crypto = require('node:crypto');
const { db } = require('./db');
const { userAusCookie } = require('./auth');
const anw = require('./anwesenheit');
const { originErlaubt } = require('./sicherheit');
const { VERSE_ANZAHL } = require('./quran');

// ---------- Prüfung eingehender Nachrichten ----------
const istText = (x, max) => typeof x === 'string' && x.length <= max;
const ganz = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
// SDP und ICE-Kandidaten werden nur weitergereicht, aber auf Form und Größe geprüft
function pruefeSignal(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  if (d.sdp !== undefined) {
    return typeof d.sdp === 'object' && d.sdp !== null && ['offer', 'answer'].includes(d.sdp.type) && istText(d.sdp.sdp, 100000);
  }
  if (d.cand !== undefined) {
    const c = d.cand;
    return typeof c === 'object' && c !== null && istText(c.candidate, 2000)
      && (c.sdpMid === undefined || c.sdpMid === null || istText(c.sdpMid, 64))
      && (c.sdpMLineIndex === undefined || c.sdpMLineIndex === null || ganz(c.sdpMLineIndex, 0, 64))
      && (c.usernameFragment === undefined || c.usernameFragment === null || istText(c.usernameFragment, 256));
  }
  return false;
}
function pruefeNachricht(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string') return null;
  switch (m.t) {
    case 'join': return ganz(m.lesson, 1, Number.MAX_SAFE_INTEGER) ? m : null;
    case 'signal': return istText(m.to, 64) && pruefeSignal(m.data) ? m : null;
    case 'chat': return istText(m.text, 1000) && m.text.trim() ? m : null;
    case 'quran': return ganz(m.sura, 1, 114) && ganz(m.ayah, 1, VERSE_ANZAHL[m.sura - 1]) ? m : null;
    case 'status': return typeof m.mic === 'boolean' && typeof m.cam === 'boolean' ? m : null;
    default: return null;
  }
}
const CHAT_PRO_MINUTE = 20;
const NACHRICHTEN_PRO_10S = 400; // Signalisierung erzeugt kurz viele Nachrichten (ICE-Kandidaten)

// lessonId -> { conns: Map(connId -> {ws, user}), aufenthalt: Map(userId -> {anzahl, seit}), quran }
const raeume = new Map();

function raumVon(lessonId) {
  if (!raeume.has(lessonId)) raeume.set(lessonId, { conns: new Map(), aufenthalt: new Map(), quran: null });
  return raeume.get(lessonId);
}

function imRaum(lessonId) {
  const r = raeume.get(lessonId);
  return new Set(r ? [...r.aufenthalt.keys()] : []);
}

const senden = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };

function anAlle(raum, msg, ausser) {
  for (const [id, c] of raum.conns) if (id !== ausser) senden(c.ws, msg);
}

function anwesenheitAnLehrer(lessonId) {
  const raum = raeume.get(lessonId);
  if (!raum) return;
  const liste = anw.liste(lessonId, imRaum(lessonId));
  for (const c of raum.conns.values()) if (c.user.role === 'lehrer') senden(c.ws, { t: 'anwesenheit', liste });
}

function darfRein(user, lesson) {
  if (user.role === 'lehrer') return lesson.teacher_id === user.id;
  return anw.istEingeladen(lesson.id, user.id);
}

function starte(server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });

  wss.on('connection', (ws, req) => {
    // Nur von der eigenen Seite (Schutz vor Cross-Site-WebSocket-Hijacking)
    if (!originErlaubt(req.headers.origin, req.headers.host)) { senden(ws, { t: 'fehler', text: 'Verbindung abgelehnt.' }); return ws.close(1008); }
    const user = userAusCookie(req.headers.cookie);
    if (!user) { senden(ws, { t: 'fehler', text: 'Bitte melde dich an.' }); return ws.close(1008); }
    const connId = crypto.randomUUID();
    let lessonId = null;
    let raum = null;
    const zaehler = { chat: [], alle: [] };
    const zuViel = (liste, max, fenster) => {
      const jetzt = Date.now();
      while (liste.length && liste[0] < jetzt - fenster) liste.shift();
      liste.push(jetzt);
      return liste.length > max;
    };

    ws.on('message', (daten, binaer) => {
      if (binaer) return;
      if (zuViel(zaehler.alle, NACHRICHTEN_PRO_10S, 10000)) { senden(ws, { t: 'fehler', text: 'Zu viele Nachrichten.' }); return ws.close(1008); }
      let m;
      try { m = pruefeNachricht(JSON.parse(daten)); } catch { return; }
      if (!m) return;

      if (m.t === 'join' && !raum) {
        if (user.role === 'lehrer' && user.teacher_status !== 'freigeschaltet') { senden(ws, { t: 'fehler', text: 'Dein Lehrerkonto ist noch nicht freigeschaltet.' }); return ws.close(); }
        const lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(Number(m.lesson));
        if (!lesson || !darfRein(user, lesson)) { senden(ws, { t: 'fehler', text: 'Kein Zugang zu diesem Termin.' }); return ws.close(); }
        const offen = anw.raumOffen(lesson);
        if (!offen.offen) { senden(ws, { t: 'fehler', text: offen.grund }); return ws.close(); }

        lessonId = lesson.id;
        raum = raumVon(lessonId);
        const peers = [...raum.conns].map(([id, c]) => ({ id, name: c.user.name, role: c.user.role }));
        raum.conns.set(connId, { ws, user });
        const a = raum.aufenthalt.get(user.id);
        if (a) a.anzahl++; else raum.aufenthalt.set(user.id, { anzahl: 1, seit: Date.now() });
        if (user.role === 'schueler') anw.beitritt(lesson, user.id);

        senden(ws, { t: 'willkommen', ich: { id: connId, name: user.name, role: user.role }, peers, quran: raum.quran, titel: lesson.title });
        anAlle(raum, { t: 'peer-neu', peer: { id: connId, name: user.name, role: user.role } }, connId);
        anwesenheitAnLehrer(lessonId);
        return;
      }
      if (!raum) return;

      if (m.t === 'signal' && m.to !== connId && raum.conns.has(m.to)) {
        const d = m.data.sdp ? { sdp: { type: m.data.sdp.type, sdp: m.data.sdp.sdp } }
          : { cand: { candidate: m.data.cand.candidate, sdpMid: m.data.cand.sdpMid ?? null, sdpMLineIndex: m.data.cand.sdpMLineIndex ?? null, usernameFragment: m.data.cand.usernameFragment ?? null } };
        senden(raum.conns.get(m.to).ws, { t: 'signal', from: connId, data: d });
      } else if (m.t === 'chat') {
        if (zuViel(zaehler.chat, CHAT_PRO_MINUTE, 60000)) return senden(ws, { t: 'fehler-leise', text: 'Bitte etwas langsamer schreiben.' });
        anAlle(raum, { t: 'chat', von: user.name, role: user.role, text: m.text.trim(), at: new Date().toISOString() });
      } else if (m.t === 'quran' && user.role === 'lehrer') {
        raum.quran = { sura: m.sura, ayah: m.ayah };
        anAlle(raum, { t: 'quran', ...raum.quran });
      } else if (m.t === 'status') {
        // Mikrofon/Kamera an/aus anzeigen
        anAlle(raum, { t: 'status', id: connId, mic: m.mic, cam: m.cam }, connId);
      }
    });

    ws.on('close', () => {
      if (!raum) return;
      raum.conns.delete(connId);
      const a = raum.aufenthalt.get(user.id);
      if (a && --a.anzahl <= 0) {
        raum.aufenthalt.delete(user.id);
        if (user.role === 'schueler') anw.verlassen(lessonId, user.id, (Date.now() - a.seit) / 1000);
      }
      anAlle(raum, { t: 'peer-weg', id: connId });
      anwesenheitAnLehrer(lessonId);
      if (raum.conns.size === 0) raeume.delete(lessonId);
    });
  });

  // Verbindungen lebendig halten / tote erkennen
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.tot) { ws.terminate(); continue; }
      ws.tot = true; ws.ping();
    }
  }, 30000);
  wss.on('connection', (ws) => { ws.on('pong', () => { ws.tot = false; }); });
  wss.on('close', () => clearInterval(ping));
  return wss;
}

module.exports = { starte, imRaum, pruefeNachricht };
