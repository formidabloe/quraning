// Automatische Anwesenheit: Wer den Unterrichtsraum in der App betritt, wird eingetragen.
const { db, tx } = require('./db');

const SPAET_MINUTEN = Number(process.env.SPAET_MINUTEN || 10);  // ab wann "verspätet"
const VORLAUF_MINUTEN = Number(process.env.VORLAUF_MINUTEN || 15); // Raum öffnet so früh vor Beginn
const NACHLAUF_MINUTEN = Number(process.env.NACHLAUF_MINUTEN || 30); // Raum bleibt so lange nach Ende offen

const endeVon = (l) => new Date(new Date(l.starts_at).getTime() + l.duration_min * 60000);

function raumOffen(l, jetzt = new Date()) {
  if (l.cancelled) return { offen: false, grund: 'Der Termin wurde abgesagt.' };
  const start = new Date(l.starts_at).getTime();
  const auf = start - VORLAUF_MINUTEN * 60000;
  const zu = endeVon(l).getTime() + NACHLAUF_MINUTEN * 60000;
  if (jetzt.getTime() < auf) return { offen: false, grund: `Der Raum öffnet ${VORLAUF_MINUTEN} Minuten vor Beginn.`, oeffnetUm: new Date(auf).toISOString() };
  if (jetzt.getTime() > zu) return { offen: false, grund: 'Der Termin ist vorbei.' };
  return { offen: true };
}

function istEingeladen(lessonId, studentId) {
  return !!db.prepare('SELECT 1 FROM lesson_students WHERE lesson_id = ? AND student_id = ?').get(lessonId, studentId);
}

// Schüler hat den Raum betreten
function beitritt(lesson, studentId, jetzt = new Date()) {
  if (!istEingeladen(lesson.id, studentId)) return;
  const zeit = jetzt.toISOString();
  const spaet = jetzt.getTime() > new Date(lesson.starts_at).getTime() + SPAET_MINUTEN * 60000;
  const neuerStatus = spaet ? 'verspaetet' : 'anwesend';
  const alt = db.prepare('SELECT * FROM attendance WHERE lesson_id = ? AND student_id = ?').get(lesson.id, studentId);
  if (!alt) {
    db.prepare(`INSERT INTO attendance (lesson_id, student_id, status, first_join, auto) VALUES (?, ?, ?, ?, 1)`)
      .run(lesson.id, studentId, neuerStatus, zeit);
  } else if (!alt.first_join) {
    // z. B. nach Ende schon als "abwesend" eingetragen, kommt aber noch in der Nachlaufzeit
    const status = alt.auto ? neuerStatus : alt.status;
    db.prepare('UPDATE attendance SET first_join = ?, status = ? WHERE lesson_id = ? AND student_id = ?')
      .run(zeit, status, lesson.id, studentId);
  }
}

// Schüler hat den Raum verlassen (Sekunden = Dauer dieses Aufenthalts)
function verlassen(lessonId, studentId, sekunden, jetzt = new Date()) {
  db.prepare('UPDATE attendance SET seconds = seconds + ?, last_leave = ? WHERE lesson_id = ? AND student_id = ?')
    .run(Math.max(0, Math.round(sekunden)), jetzt.toISOString(), lessonId, studentId);
}

// Nach dem Ende eines Termins: alle, die nicht da waren, als "abwesend" eintragen
function beendeteAbschliessen(jetzt = new Date()) {
  const offen = db.prepare('SELECT * FROM lessons WHERE closed = 0 AND cancelled = 0').all();
  let anzahl = 0;
  for (const l of offen) {
    if (endeVon(l) > jetzt) continue;
    tx(() => {
      db.prepare(`INSERT OR IGNORE INTO attendance (lesson_id, student_id, status, auto)
        SELECT lesson_id, student_id, 'abwesend', 1 FROM lesson_students WHERE lesson_id = ?`).run(l.id);
      db.prepare('UPDATE lessons SET closed = 1 WHERE id = ?').run(l.id);
    });
    anzahl++;
  }
  return anzahl;
}

// Liste für den Lehrer: alle eingeladenen Schüler mit Status
function liste(lessonId, imRaum = new Set()) {
  const l = db.prepare('SELECT * FROM lessons WHERE id = ?').get(lessonId);
  if (!l) return [];
  const vorbei = endeVon(l) <= new Date();
  return db.prepare(`SELECT u.id, u.name, a.status, a.first_join, a.last_leave, a.seconds, a.auto, a.note
      FROM lesson_students ls JOIN users u ON u.id = ls.student_id
      LEFT JOIN attendance a ON a.lesson_id = ls.lesson_id AND a.student_id = ls.student_id
      WHERE ls.lesson_id = ? ORDER BY u.name COLLATE NOCASE`).all(lessonId)
    .map((r) => ({
      ...r,
      status: r.status || (vorbei ? 'abwesend' : 'offen'),
      im_raum: imRaum.has(r.id),
    }));
}

module.exports = { SPAET_MINUTEN, VORLAUF_MINUTEN, NACHLAUF_MINUTEN, endeVon, raumOffen, istEingeladen, beitritt, verlassen, beendeteAbschliessen, liste };
