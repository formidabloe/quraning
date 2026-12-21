// Datenbank (SQLite, in Node eingebaut). Die Datei liegt in data/app.db.
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(process.env.DB_FILE || path.join(DATA_DIR, 'app.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('lehrer','schueler')),
  invite_code TEXT UNIQUE,
  cal_token TEXT NOT NULL UNIQUE,
  vers_zeit TEXT,                       -- HH:MM für den täglichen Vers auf dem Sperrbildschirm, NULL = aus
  vers_art TEXT NOT NULL DEFAULT 'motivation' CHECK (vers_art IN ('motivation','hifz')),
  zeitzone TEXT NOT NULL DEFAULT 'Europe/Berlin',
  vers_gesendet TEXT,                   -- Datum (JJJJ-MM-TT), an dem der Vers zuletzt geschickt wurde
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS teacher_students (
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (teacher_id, student_id)
);
CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,           -- ISO-Zeit in UTC
  duration_min INTEGER NOT NULL,
  room TEXT NOT NULL UNIQUE,
  series_id TEXT,
  cancelled INTEGER NOT NULL DEFAULT 0,
  closed INTEGER NOT NULL DEFAULT 0,  -- 1 = nach Ende: Abwesende eingetragen
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS lessons_start ON lessons(starts_at);
CREATE TABLE IF NOT EXISTS lesson_students (
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (lesson_id, student_id)
);
CREATE TABLE IF NOT EXISTS attendance (
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('anwesend','verspaetet','abwesend','entschuldigt')),
  first_join TEXT,
  last_leave TEXT,
  seconds INTEGER NOT NULL DEFAULT 0,
  auto INTEGER NOT NULL DEFAULT 1,     -- 1 = automatisch, 0 = vom Lehrer geändert
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (lesson_id, student_id)
);
CREATE TABLE IF NOT EXISTS hifz (
  id INTEGER PRIMARY KEY,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sura INTEGER NOT NULL CHECK (sura BETWEEN 1 AND 114),
  ayah_from INTEGER NOT NULL,
  ayah_to INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('neu','wiederholung')),
  rating TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  lesson_id INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS hifz_student ON hifz(student_id, created_at);
CREATE TABLE IF NOT EXISTS hifz_current (
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sura INTEGER NOT NULL,
  ayah INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (teacher_id, student_id)
);
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sub TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reminders_sent (
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  PRIMARY KEY (lesson_id, kind)
);
CREATE TABLE IF NOT EXISTS user_daten (   -- Lesezeichen, Wiedergabeliste, selbst markierte gelernte Verse
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, key)
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

// Spalten nachrüsten, falls die Datenbank von einer älteren Version stammt.
// Nur additive Änderungen (ADD COLUMN mit Standardwert): bestehende Daten bleiben unverändert.
function spaltenNachruesten(tabelle, liste) {
  const da = db.prepare(`PRAGMA table_info(${tabelle})`).all().map((c) => c.name);
  for (const [name, def] of liste) if (!da.includes(name)) db.exec(`ALTER TABLE ${tabelle} ADD COLUMN ${name} ${def}`);
}
spaltenNachruesten('users', [
  ['vers_zeit', 'TEXT'], ['vers_art', "TEXT NOT NULL DEFAULT 'motivation'"],
  ['zeitzone', "TEXT NOT NULL DEFAULT 'Europe/Berlin'"], ['vers_gesendet', 'TEXT'],
  // Lehrerkonten: 'freigeschaltet' oder 'wartend' (wartet auf Freischaltung durch einen Administrator).
  // Bestehende Lehrer bleiben freigeschaltet (Standardwert).
  ['teacher_status', "TEXT NOT NULL DEFAULT 'freigeschaltet'"],
]);
spaltenNachruesten('sessions', [
  ['last_seen', 'TEXT'],   // zuletzt genutzt (für den Ablauf nach Inaktivität)
  ['device', "TEXT NOT NULL DEFAULT ''"], // Browser-Kennung, damit man Sitzungen erkennen kann
]);
db.exec('CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)');
// Wiederholungsplan: Stand je Abschnitt (Block von 10 Versen) und Nutzer. Neue Tabelle, ändert keine bestehenden Daten.
db.exec(`CREATE TABLE IF NOT EXISTS wiederholung (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sura INTEGER NOT NULL,
  block INTEGER NOT NULL,
  stufe INTEGER NOT NULL DEFAULT 0,
  faellig TEXT NOT NULL,      -- JJJJ-MM-TT (Ortszeit des Nutzers)
  zuletzt TEXT,               -- Zeitpunkt der letzten Wiederholung (ISO)
  bewertung TEXT,             -- letzte Bewertung: sicher, unsicher, vergessen
  PRIMARY KEY (user_id, sura, block)
)`);

// Protokoll der Schema-Version (nur zur Nachvollziehbarkeit; Migrationen oben sind idempotent)
db.exec('CREATE TABLE IF NOT EXISTS schema_info (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
db.prepare("INSERT INTO schema_info (key, value) VALUES ('version', '3') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();

function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : null;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

// Kleine Transaktions-Hilfe
function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { db, DATA_DIR, getSetting, setSetting, tx };
