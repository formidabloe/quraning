# Quraning – Hinweise für die Arbeit an dieser App

Gilt für das ganze Repository.

## Kurz
- Node ≥ 22.13, Express 5, `node:sqlite`, Vanilla JS ohne Build-Schritt. Kein Framework einführen.
- Starten: `npm start` (Port 3000). Tests: `npm test` vor und nach jeder Änderung. Browser: `npm run test:e2e`.
- Sprache der Oberfläche, Kommentare und Doku: Deutsch, einfach und klar.

## Verbindliche Regeln
- **Kontopflicht (E-001):** Neue Inhalte und Endpunkte nur mit `auth.nurAngemeldet`, `nurLehrer` oder `nurAdmin`.
  Kein Gastmodus. Öffentlich: Willkommen, Anmelden, Registrieren (später Hilfe, Rechtliches).
- **Religiöse Inhalte (E-011):** Quran-Text (`data/quran-ar.json`), Übersetzung und Bittgebete nie eigenmächtig
  ändern. Nichts erfinden, keine KI als Quelle. Befunde → `docs/QURAN_CONTENT_SOURCES.md` als Vorschlag.
- **Sichtbare Änderungen (E-010):** zuerst Vorher-Nachher-Vorschau zeigen, erst nach Freigabe umsetzen.
- **Freigabe nötig für:**
  - destruktive DB-Migrationen
  - religiöse Inhalte
  - kostenpflichtige Dienste
  - Datenschutz-Grundsätze
  - öffentliches Deployment
  - Monetarisierung
  - Löschen von Nutzerdaten
- **Migrationen nur additiv** (`spaltenNachruesten` in `lib/db.js`, `schema_info` hochzählen).
- **Rechte testen:** Jeder neue Endpunkt bekommt in `scripts/sicherheit-test.js` einen Test, wer darf und wer nicht.
- **Keine persönlichen Daten im Browser** außer `offline-konto` (id, Name, Rolle). Keine persönlichen API-Antworten
  im Service-Worker-Cache.
- **CSP:** keine Inline-Skripte, kein `eval`. Neue externe Hosts nur bewusst in `lib/sicherheit.js` eintragen.
- Nie behaupten, ein Test sei bestanden, wenn er nicht gelaufen ist.

## Wo was liegt
Siehe `docs/ARCHITECTURE.md`. Entscheidungen: `docs/DECISIONS.md`. Offene Arbeit: `docs/ROADMAP.md`.
