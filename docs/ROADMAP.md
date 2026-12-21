# Roadmap

Stand: 2026-12-12. Reihenfolge nach Phasen. Innerhalb einer Phase nach Priorität.
👁 = sichtbar, braucht Vorschau und Freigabe (E-010) · 💶 = Kosten oder Vertrag, braucht Freigabe

## Phase 1: Stabilität und Vertrauen *(läuft)*

Erledigt:
- [x] Lehrer nur mit Code oder Freischaltung, Admins über `ADMIN_EMAILS`
- [x] Übersetzung nur für Admins
- [x] Sitzungen als Hash mit Ablauf, Sitzungsliste, Passwortwechsel beendet andere Geräte
- [x] Sicherheits-Header, CSP, Origin-Prüfung, Ratenbegrenzung, JSON-Fehler
- [x] WebSocket-Schema-Prüfung und Bremse
- [x] kurzlebige TURN-Zugangsdaten
- [x] Kontopflicht in API und Oberfläche
- [x] Export und Kontolöschung (API)
- [x] Service Worker neu, Offline-Lesen
- [x] Zeitzonen-Fehler bei Serien und Erinnerungen behoben
- [x] Tests: Daten, Sicherheit (Lehrer A/B), Browser
- [x] Offenes Tanwīn richtig anzeigen (E-012)
- [x] Konto-Seite: Passwort, Geräte, Kalender-Link, Datenexport, Abmelden, Konto löschen (E-013)
- [x] Name und E-Mail ändern, einzelne Geräte abmelden (E-015)
- [x] Verwaltung: wartende Lehrer freischalten, Hinweis für wartende Lehrer (E-017)
- [x] Erinnerungen selbst ausschalten, beim Abmelden automatisch (E-019)

Offen:
1. **Religiöse Korrekturen** an den Bittgebeten (Liste in QURAN_CONTENT_SOURCES.md), nach fachlicher Prüfung.
2. 💶 **E-Mail:** Bestätigung, Passwort vergessen, Einladung. Braucht einen E-Mail-Dienst mit AVV.
3. 👁 **Rechtliches:** Impressum, Datenschutzerklärung (Inhalt vom Betreiber), Seite „Hilfe“.

## Phase 2: Bedienung und Gestaltung 👁

Erledigt (E-013): SVG-Symbole in Leiste, Startseite, Leseansicht und Konto; Leiste je Rolle; Startseite mit der
nächsten Handlung oben; Leseansicht mit Aktionsmenü und `lang="ar"` am Vers; kein Überlauf auf 360 px bei Start,
Sure und Konto.

1. Design-System weiterführen (DESIGN_SYSTEM.md): Abstände als Variablen. ~~Emojis auf den übrigen Seiten ersetzen~~
   erledigt (E-022); Abzeichen und Festtage im Kalender behalten ihre Emojis bewusst.
2. Basmala aus dem Datensatz statt fest im Code.
3. ~~Überlauf auf 360 px bei Kalender und Hifz-Tabellen~~ erledigt (E-019).
4. ~~Termin verschieben mit Datums-/Zeitfeld~~ erledigt (E-019).
5. Lehreransicht ohne Abzeichen, Fortschritt nach Quelle getrennt (Lehrer / selbst).
6. Übersetzungsausgaben: mehrere, versioniert, wählbar (E-005).

## Phase 3: Hifz und Wiederholung

1. ~~Wiederholungsplan (Spaced Repetition)~~ erledigt (E-016). Offen: Erinnerung, wenn Wiederholung fällig ist
   (Phase 5, Punkt 4).
2. Hifz-Modus beim Lesen: Wörter ausblenden, Vers für Vers prüfen, mit Audio wiederholen.
3. Gemeinsamer Plan Lehrer ↔ Schüler (Ziel, Tempo, Wiederholungsanteil).
4. Pädagogische Prüfung der Motivation (keine Ranglisten, wenig Gamification).

## Phase 4: Unterricht und Schülerverwaltung

1. Raum: automatische Wiederverbindung, Gerätetest vor dem Beitritt, Nur-Ton-Modus, Hand heben.
2. Gruppen/Klassen, mehrere Lehrer je Schüler sauber getrennt (Rechte bereits getestet).
3. Elternzugang (lesend) – rechtlich klären.
4. 💶 SFU für größere Gruppen (falls nötig).
5. ~~Übersicht für Admins: wer mit wem lernt, Hifz-Stand, Fehlzeiten~~ erledigt (E-021). Offen: Bericht per
   E-Mail (wartet auf den E-Mail-Dienst), Verlauf über mehr als 4 Wochen.

## Phase 5: Offline, Audio, Erinnerungen, Synchronisation

1. Ganze Suren gezielt offline speichern (mit Speicheranzeige).
2. Audio: Lizenz klären, ggf. selbst hosten, offline speichern.
3. Offline-Änderungen sammeln und später synchronisieren (Konflikte lösen).
4. Erinnerungen feiner: Wiederholung fällig, Lernzeit.

## Phase 6: Reife

1. Modularisierung (ARCHITECTURE.md), CSP ohne `unsafe-inline`.
2. Mehrsprachigkeit der Oberfläche (Türkisch, Bosnisch, Englisch …).
3. Mandanten (Schulen/Vereine), Audit-Log, Admin-Rollen in der Datenbank.
4. 💶 Native Hülle (Capacitor) für Widgets, falls gewünscht.
5. Externer Sicherheits-Test vor großem Rollout.
