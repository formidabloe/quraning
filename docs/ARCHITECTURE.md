# Architektur

Stand: 2026-12-11.

## Überblick

```
Browser (PWA, Vanilla JS, Hash-Routen)
  │  HTTPS: JSON-API /api/…, statische Dateien, ICS /kalender/…
  │  WSS:   /ws  (Signalisierung, Chat, Quran-Stelle, Anwesenheit)
  │  WebRTC: Video/Ton direkt zwischen Teilnehmern (STUN/TURN)
  ▼
Node 22 · Express 5 · ws · web-push
  │
  ▼
SQLite (node:sqlite, eine Datei in DATA_DIR) + data/*.json (Quran, Übersetzung)
```

Ein Prozess, keine Build-Schritte, keine Frameworks. Ziel: leicht zu betreiben, leicht zu prüfen.

## Server

| Datei | Aufgabe |
|---|---|
| `server.js` | Express-App, alle API-Routen, statische Dateien, Start |
| `lib/sicherheit.js` | Header/CSP, Origin-Prüfung, Ratenbegrenzung, Fehlerbehandlung |
| `lib/auth.js` | Passwörter, Sitzungen (Hash, Ablauf), Rollen-Middleware, Admins |
| `lib/db.js` | Schema, additive Migrationen (`spaltenNachruesten`), `schema_info` |
| `lib/raum.js` | WebSocket: Zugang, Schema-Prüfung, Weiterleitung, Anwesenheit |
| `lib/anwesenheit.js` | automatische Anwesenheit |
| `lib/erinnerung.js` | Push: Terminerinnerungen, täglicher Vers (je Empfänger in seiner Zeitzone) |
| `lib/zeit.js` | Zeitzonen-Rechnung (Ortszeit → UTC, wöchentliche Serien) |
| `lib/quran.js` | Quran-Text, Übersetzung, Suche, Prüfsummen |
| `lib/inhalte.js` | Vers des Tages, Bittgebete |
| `lib/wiederholung.js` | Wiederholungsplan: Blöcke, Stufen, fällige Abschnitte (ohne Datenbank, E-016) |

**Rechte:** Jede Route nutzt genau eine der Middlewares `nurAngemeldet`, `nurLehrer`, `nurAdmin`. Daten anderer
werden immer über eine Beziehung geprüft (`teacher_students`, `lessons.teacher_id`, `lesson_students`).

**Datenbank-Migrationen:** Nur additiv (`ADD COLUMN` mit Standardwert, neue Tabellen). `schema_info.version` zählt
mit (aktuell 2). Destruktive Änderungen nur mit Freigabe und Sicherung.

## Oberfläche

| Datei | Aufgabe | Zeilen |
|---|---|---|
| `public/index.html` | Hülle | 27 |
| `public/thema.js` | Theme vor dem ersten Zeichnen setzen (wegen CSP eigene Datei) | 10 |
| `public/icons.js` | SVG-Symbole (`ico()`) | 36 |
| `public/app.js` | API-Hilfe, Router, fast alle Seiten (Start, Termine, Quran, Konto, Einstellungen), Raum | ~1370 |
| `public/bibliothek.js` | persönliche Daten (`DATEN`), Lesezeichen, Wiedergabeliste, Suche, Schriftgröße | ~390 |
| `public/extras.js` | Kalender, Player, Mehr-Seite, Sperrbild | ~550 |
| `public/style.css` | alle Styles, vier Themes | ~590 |
| `public/sw.js` | Service Worker | ~120 |

### Service Worker: Cache-Strategien

| Anfrage | Strategie | Cache |
|---|---|---|
| Navigation (HTML) | Netz mit 4 s Zeitlimit, sonst `/index.html` aus dem Cache, sonst Offline-Seite | `quraning-app-v9` |
| App-Dateien (JS, CSS, Icons) | Netz mit 4 s Zeitlimit, sonst Cache | `quraning-app-v9` |
| `/schrift…` | Cache zuerst | `quraning-schrift-v1` |
| `/api/suren`, `/api/suren/:nr`, `/api/quran/status` | Stale-while-revalidate | `quraning-quran-v1` |
| andere `/api/…` | nur Netz. Offline JSON `503 {offline: true}`, nie HTML | – |
| `/kalender/…`, `/sw.js` | durchreichen | – |

Beim Update werden Quran-Einträge aus alten `quraning-*`-Caches übernommen, dann werden die alten Caches gelöscht.
Gelesene Suren bleiben also offline verfügbar.

### Offline-Start

`start()` in `app.js`: Schlägt `/api/ich` mit einem Offline-Fehler fehl und gibt es `localStorage['offline-konto']`,
startet die App im Offline-Modus (E-008). `DATEN` liefert dann leere Werte und sperrt das Speichern. Beim Ereignis
`online` startet die App neu.

## Modularisierung (Plan, schrittweise)

`app.js` ist mit ~1150 Zeilen zu groß. Vorschlag ohne Framework und ohne Build-Schritt:

1. **Native ES-Module** (`<script type="module">`), die von allen Zielbrowsern unterstützt werden. Schritt für Schritt:
   `api.js`, `router.js`, dann je Bereich eine Datei (`seiten/quran.js`, `seiten/termine.js`, `seiten/raum.js` …).
2. **Server:** Routen nach Bereich in `routes/*.js` auslagern (Konto, Unterricht, Hifz, Quran, Admin).
   `server.js` setzt nur noch zusammen.
3. **Inline-Styles** in Klassen überführen. Danach kann `style-src 'unsafe-inline'` aus der CSP entfallen.

Jeder Schritt einzeln, mit vollem Testlauf. Keine Verhaltensänderung in denselben Commits.

## Skalierung (Grenzen heute)

- Ein Prozess: Ratenbegrenzung und Raum-Zustand liegen im Speicher. Für mehrere Instanzen braucht es einen
  gemeinsamen Speicher (z. B. Redis) oder Sticky Sessions.
- WebRTC-Mesh: gut bis etwa 6–8 Teilnehmer. Größere Gruppen brauchen eine SFU (z. B. LiveKit, mediasoup). Das wäre
  eine Architekturentscheidung mit Kostenfolgen, also Freigabe nötig.
- SQLite: für Hunderte gleichzeitige Nutzer ausreichend (WAL). Sicherung über Dateikopie (`ONLINE-STELLEN.md`).
