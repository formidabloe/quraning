# Tests

## Befehle

```bash
npm test                 # Daten + Funktionen + Sicherheit (ohne Browser), ca. 20 s
npm run test:daten       # nur Quran-Text und Übersetzung
npm run test:sicherheit  # nur Sicherheit
npm run test:wiederholung # nur Wiederholungsplan (Rechenregeln)
npm run test:e2e         # Browser-Test, braucht Playwright mit Chromium
```

Jeder Test startet den Server im selben Prozess mit einer frischen Datenbank in einem temporären Ordner. Echte Daten
werden nie berührt.

Browser-Test mit Barrierefreiheitsprüfung und Bildschirmfotos:

```bash
AXE=/pfad/zu/axe.min.js SCREENS=/tmp/fotos npm run test:e2e
```

Mit `AXE` schaltet der Test die CSP ab, um axe einzuschleusen. CSP-Verstöße prüft deshalb nur der Lauf **ohne** `AXE`.

## Was abgedeckt ist

**`scripts/daten-test.js`**: Datenintegrität
- Prüfsummen beider Dateien
- 114 Suren, 6236 Verse, Verszahlen je Sure gegen die Kufi-Zählung
- kein leerer Vers, keine lateinischen Zeichen oder Markup im arabischen Text
- Basmala nur als 1:1 (und in 27:30)
- Übersetzung vollständig, passend zur Verszählung, ohne HTML
- `quran.sure()` liefert Text und Übersetzung zeichengenau unverändert
- unvollständige Übersetzung wird abgelehnt; kaputte hochgeladene Übersetzung verdrängt die Standardübersetzung nicht

**`scripts/wiederholung-test.js`**: Wiederholungsplan (E-016)
- Zehnerblöcke aus gelernten Versen, Stufen bei sicher/unsicher/vergessen, Grenzen 0 und 6
- Datumsrechnung über Jahreswechsel, Schaltjahr und Zeitumstellung
- Vorschau der nächsten Termine, Reihenfolge (überfällig zuerst), höchstens 10 pro Tag, „bald“ für 7 Tage

**`scripts/smoke-test.js`**: Funktionen
- Registrierung, Lehrer-Code, Termine (Serie), automatische Anwesenheit, Hifz, Lesezeichen, Suche, Vers des Tages,
  Übersetzung importieren (als Admin), Kalender-Abo, Erinnerungen

**`scripts/sicherheit-test.js`**: Sicherheit
- Lehrer-Freischaltung (Code, Wartestatus, Admin)
- Kontopflicht (401 ohne Anmeldung auf allen Inhalts-Endpunkten)
- Konto: fremde Sitzung nicht abmeldbar, aktuelle nicht über die Geräteliste; Name 1–80 Zeichen; E-Mail nur mit
  Passwort, gültig und nicht vergeben
- Erinnerungen abbestellen: ohne Anmeldung 401, fremdes Abo bleibt, eigenes wird gelöscht
- Wiederholungsplan: nur eigene gelernte Verse, Bewertung landet nur beim eigenen Konto, Eingaben geprüft, im Export,
  beim Löschen entfernt
- Lehrer A sieht und ändert nichts von Lehrer B (Schüler, Termine, Hifz, Anwesenheit). Ein Schüler mit zwei
  Lehrern bleibt getrennt
- Schüler ohne Lehrer- oder Admin-Rechte
- Übersetzung nur für Admins
- Sitzungen: Hash in der Datenbank, Ablauf, Abmelden, Passwortwechsel beendet andere Geräte, Umstellung alter
  Sitzungen
- Ratenbegrenzung (429)
- CSRF (fremde Herkunft 403), Sicherheits-Header, JSON-Fehler ohne Stacktrace, Cache-Header
- TURN-Zugangsdaten kurzlebig und an den Nutzer gebunden
- Kalender-Link erneuern
- WebSocket: fremde Herkunft, ohne Anmeldung, fremder Raum, ungültige Nachrichten, Schüler darf Quran-Stelle nicht
  setzen, Signal-Bereinigung, Chat-Bremse, Wiederverbindung behält „anwesend“
- Datenexport (nur eigene Daten), Konto löschen
- Wöchentliche Serie über die Zeitumstellung

**`scripts/e2e.js`**: Browser (360, 390, 768, 1280 px)
- ohne Konto nur Anmeldung, kein Quran-Text, keine Navigation
- Registrieren, Startseite (Leiste Start/Termine/Quran/Player/Mehr, Countdown, Bittgebet, kein Überlauf), Sure 2 lesen
- Vers-Menü: öffnen, Lesezeichen setzen, Escape schließt; Ansicht-Optionen ausklappen
- Konto-Seite: Profil, dieses Gerät, Datenexport, „Mehr“ in der Leiste markiert
- Wiederholen: leer, nach „gelernt“ fällig, „Sicher“ verschiebt den Abschnitt in „Demnächst“, Hinweis auf der Startseite
- nach Anmelden zurück zur aufgerufenen Seite
- offline: App startet, gelesene Sure aus dem Cache, ungeladene Sure mit klarer Meldung, keine E-Mail auf dem Gerät
- Abmelden entfernt den Offline-Eintrag
- keine Skript- oder CSP-Fehler in der Konsole
- optional axe (WCAG 2.0/2.1/2.2 A/AA): keine schweren Verstöße
- kein horizontaler Überlauf auf Start, Sure und Konto

## Letzter Stand (2026-12-11)

| Suite | Ergebnis |
|---|---|
| `npm test` (Daten 8, Funktionen 9, Sicherheit 13 Abschnitte) | bestanden |
| `npm run test:e2e` ohne AXE | 18 Schritte bestanden (nach E-016/E-017) |
| `npm run test:e2e` mit axe-core 4.14.1 | 21 Schritte bestanden, 0 schwere Verstöße auf Start und Sure |
| Zusatzprüfung E-019 (Playwright, Beispieldaten, 360 px) | alle Seiten als Schüler und Lehrer: 0 px Überlauf; Schülerliste, Hifz-Verlauf, Anwesenheit ohne seitliches Wischen; Verschieben und Erinnerungen-Ausschalten geklickt; axe ohne Befund, keine Konsolenfehler |
| Zusatzprüfung E-015–E-017 (Playwright, Beispieldaten) | Konto mit Formularen und zweitem Gerät, wartender Lehrer, Admin-Start, Verwaltung (Freischalten geklickt), Wiederholen (Bewertung geklickt), leerer Plan, Farbwelten Lapis/Nacht/Smaragd bei 360 und 390 px: 0 px Überlauf, axe ohne Befund, keine Konsolenfehler |
| Zusatzprüfung E-013 (Playwright, Beispieldaten) | Start, Sure mit offenem Menü, Konto, Einstellungen, Mehr bei 360 und 390 px, Lehrer-Start, alle vier Farbwelten: 0 px Überlauf, axe ohne Befund, keine Konsolenfehler |

## Was (noch) nicht automatisch getestet wird

- Echter Videocall zwischen zwei Geräten (WebRTC, TURN). Anleitung: ONLINE-STELLEN.md, Schritt 9.
- Push-Nachrichten auf echten Geräten (iOS nur als installierte App).
- Audio-Wiedergabe (externe Hosts).
- Langsames Netz (einmal im Audit mit Playwright-Drosselung gemessen: Sure 2 nach etwa 4,8 s bei „Slow 3G“).
- Alle vier Themes mit axe im Testskript (bei E-013 einmal für Start und Sure geprüft, nicht in `npm run test:e2e`).
- Bildschirmleser (VoiceOver, TalkBack) von Hand.
- Verwaltung und wartender Lehrer im `npm run test:e2e` (braucht `ADMIN_EMAILS`/`LEHRER_CODE`); Rechte dafür prüft `sicherheit-test.js`.

## Regeln

- Vor und nach jeder Änderung `npm test`. Nie behaupten, ein Test sei bestanden, wenn er nicht gelaufen ist.
- Ein Fehler wird zuerst mit einem Test nachgestellt, dann behoben.
- Neue Endpunkte bekommen einen Rechte-Test (wer darf, wer nicht) in `sicherheit-test.js`.
