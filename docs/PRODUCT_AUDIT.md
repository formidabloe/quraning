# Produkt-Audit

Stand: 2026-12-11. Grundlage:
- Code-Durchsicht
- Playwright-Rundgang mit 44 Bildschirmfotos (360, 390, 768, 1280 px; Gast, Schüler, Lehrer; vier Themes; offline; Slow 3G)
- axe-core 4.14.1
- Glyphenprüfung der Schriften
- `npm test`

Legende: 🔴 kritisch · 🟠 wichtig · 🟡 sollte · ✅ behoben (in diesem Durchgang) · 👁 sichtbar, braucht Vorschau/Freigabe (E-010)

## 1. Sicherheit und Rechte

| | Befund | Ort | Stand |
|---|---|---|---|
| 🔴 | Jeder konnte sich als Lehrer registrieren, wenn `LEHRER_CODE` fehlte (Standard) | `server.js` `/api/registrieren` | ✅ Code oder Admin-Freischaltung (E-004) |
| 🔴 | Jeder Lehrer konnte die Übersetzung für alle ersetzen/zurücksetzen | `server.js` `/api/quran/uebersetzung` | ✅ nur Admins (E-005) |
| 🔴 | Statische TURN-Zugangsdaten an alle ausgeliefert | `server.js` `/api/ice` | ✅ kurzlebig mit `TURN_SECRET` |
| 🔴 | Sitzungs-Token im Klartext in der DB, ohne Ablauf, kein Widerruf | `lib/auth.js` | ✅ Hash, Ablauf, Sitzungsliste (E-006) |
| 🟠 | Keine Sicherheits-Header, keine CSP, Inline-Skript in `index.html` | `public/index.html` | ✅ `lib/sicherheit.js`, `public/thema.js` |
| 🟠 | Kein CSRF-/CSWSH-Schutz (keine Origin-Prüfung) | API, `/ws` | ✅ |
| 🟠 | Kein Schutz gegen Passwort-Raten | `/api/anmelden` | ✅ Ratenbegrenzung |
| 🟠 | Ungültiges JSON → Express-HTML mit Stacktrace | global | ✅ JSON-Fehler |
| 🟠 | WebSocket-Nachrichten ungeprüft weitergeleitet (beliebige Felder, Größe) | `lib/raum.js` | ✅ Schema je Typ, Bremse |
| 🟠 | Fremde Geräte-Daten wurden nach Anmeldung still ins Konto gemischt | `public/bibliothek.js` | ✅ Rückfrage |
| 🟠 | Kein Export, keine Kontolöschung, kein Passwortwechsel | – | ✅ API und Konto-Seite (E-013) |
| 🟠 | Keine E-Mail-Bestätigung, kein Passwort-Zurücksetzen | – | offen, braucht E-Mail-Dienst (Freigabe) |
| 🟡 | Kalender-Token nicht erneuerbar | `/kalender/:token` | ✅ |
| 🟡 | Ratenbegrenzung im Speicher (pro Prozess) | `lib/sicherheit.js` | bewusst (E-009) |

## 2. Datenintegrität und Inhalte

| | Befund | Ort | Stand |
|---|---|---|---|
| 🔴 | **Offenes Tanwīn falsch dargestellt:** 6643 Zeichen in KFGQPC-Kodierung (U+0656/0657/065E), die Amiri Quran als andere Zeichen bzw. gar nicht zeigt. Beispiele 2:2, 2:7, 2:17 | `data/quran-ar.json`, `public/app.js` | ✅ Anzeige-Abbildung nach Freigabe (E-012) |
| 🟠 | Keine Prüfung, ob Quran-Datei verändert ist | `lib/quran.js` | ✅ Prüfsummen + `scripts/daten-test.js` |
| 🟠 | Kaputte hochgeladene Übersetzung legte die Anzeige lahm | `lib/quran.js` `ladeDeutsch` | ✅ wird ignoriert |
| 🟠 | Hadith-Wortlaut an drei Stellen abweichend, eine Einstufung strittig | `lib/inhalte.js` | Vorschläge, Freigabe nötig (QURAN_CONTENT_SOURCES.md §4) |
| 🟡 | Basmala-Überschrift von Hand getippt (andere Sukun-Form als der Quran-Text) | `public/app.js` `BASMALA` | 👁 aus 1:1 übernehmen |
| 🟡 | Arabisch außerhalb des Quran (Bittgebete, Sure-Namen) ohne arabische Amiri | `public/style.css` @font-face | 👁 |
| 🟡 | Audio-Lizenzen nicht dokumentiert | `public/rezitatoren.json` | offen, klären |

## 3. Zuverlässigkeit

| | Befund | Ort | Stand |
|---|---|---|---|
| 🔴 | Service Worker lieferte `index.html` für ungecachte API-Anfragen → offline Absturz „Cannot read properties of undefined“ | `public/sw.js` | ✅ neu geschrieben |
| 🟠 | Wöchentliche Termine verschoben sich bei Zeitumstellung um 1 Stunde | `server.js` `/api/termine` | ✅ `lib/zeit.js` |
| 🟠 | Erinnerungen nannten die Uhrzeit in der Server-Zeitzone | `lib/erinnerung.js` | ✅ je Empfänger |
| 🟠 | Abgelaufene Sitzung → Fehler auf jeder Seite statt Anmeldung | `public/app.js` `api()` | ✅ führt zur Anmeldung |
| 🟡 | Nach Anmeldung immer Startseite, auch bei Unterrichtslink | `public/app.js` | ✅ zurück zur Seite |
| 🟡 | Abgelaufene Sitzung sprang auf `#/anmelden`, die aufgerufene Seite ging verloren | `public/app.js` `api()` | ✅ Adresse bleibt |
| 🟡 | Karten der Startseite (Heute, Motivation, Erinnerung) warfen unbehandelte Fehler bei Netz- oder Sitzungsproblemen | `public/app.js`, `public/extras.js` | ✅ abgefangen |
| 🟡 | Raum: keine automatische Wiederverbindung, kein Gerätetest, kein Nur-Ton | `seiteRaum` | offen (Phase 4) |

## 4. Bedienung und Gestaltung (alle 👁)

**Startseite Schüler** (`seiteStart`, `public/app.js:227`)
- Sehr lang. Motivation doppelt, Hifz-Karte zweimal, der Ramadan-Countdown dominiert ganzjährig.
- Die nächste Handlung (Unterricht beitreten, weiterlernen) geht unter.
- ✅ E-013: nächster Unterricht oben, jede Karte einmal, Seite 2,3 statt 3,9 Bildschirme (390 px, Beispieldaten).
  Countdown und Bittgebet bleiben als eigene Karten (Wunsch der Auftraggeberin).

**Fortschritt und Motivation** (`public/bibliothek.js:336ff.`)
- Abzeichen bis „Hāfiz“ und Prozent-Ringe erscheinen auch in der **Lehreransicht** eines Schülers. Das passt dort
  nicht.
- Pädagogisch heikel: Gamification bei Hifz sollte zurückhaltend sein.
- Der Fortschritt mischt Lehrer-Einträge und selbst markierte Verse ohne Unterscheidung.

**Lesen** (`versHtml`, `public/app.js:619`)
- Zu viele Knöpfe pro Vers. Bei langen Suren unruhig. ✅ E-013: Drei-Punkte-Menü je Vers.
- Arabischer Text ohne `lang="ar"`/`dir="rtl"`: Bildschirmleser lesen Arabisch mit deutscher Stimme.
  axe meldet das nicht. ✅ E-013: Verstext, Sure-Kopf, Lernvers und Bittgebet haben `lang="ar"` (Suche und
  Lesezeichen noch nicht).

**Navigation** (`navAufbauen`, `public/app.js:101`)
- Emojis als Icons: uneinheitlich je Gerät, schlecht für Bildschirmleser. ✅ E-013 in der Leiste: SVG-Symbole.
- Rollen-Navigation ist nur teilweise getrennt. ✅ E-013: eigene Leiste für Lehrer.
- Die untere Leiste überdeckt am Seitenende Inhalt (in ganzseitigen Fotos sichtbar).

**Termine** (`public/app.js:427`)
- Verschieben per `prompt()` mit Datumsformat zum Eintippen. Fehleranfällig, auf Handys unpraktisch.

**Horizontaler Überlauf** (gemessen)

| Breite | Stelle | Überlauf |
|---|---|---|
| 360/390 | Sure-Auswahl `select#sure-wahl` | ✅ behoben (E-013), im Browser-Test geprüft |
| 360 | Kalender `.k-kopf`, `.k-tag` | 2 px |
| 360/390 | Hifz-Tabellen | 434–480 px |

**Barrierefreiheit:** axe ergab 0 Verstöße auf den geprüften Seiten. Das deckt aber nicht alles ab, z. B. die Sprache
des arabischen Textes, die Bedienung per Tastatur im Raum, Emoji-Icons und Fokusreihenfolge. Eine manuelle Prüfung
steht aus.

**Leistung:** Keine Kompression (app.js 62 KB, style.css 43 KB, extras.js 31 KB, bibliothek.js 22 KB unkomprimiert).
Bei Slow 3G erscheint Sure 2 nach etwa 4,8 s. Empfehlung: `encode zstd gzip` im Caddyfile (ONLINE-STELLEN.md).

## 5. Was gut ist

- Klare, kleine Codebasis ohne Build-Schritt. Leicht zu betreiben.
- Automatische Anwesenheit ist durchdacht. Eine kurze Unterbrechung ändert den Status nicht (getestet).
- Die Suche ignoriert Vokalzeichen und Alif-Formen.
- Vier liebevoll gestaltete Themes, keine Konsolenfehler.
- Quellen der Inhalte sind angegeben.
