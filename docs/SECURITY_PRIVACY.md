# Sicherheit und Datenschutz

Stand: 2026-12-11. Beschreibt, was umgesetzt ist, was offen ist und was der Betreiber tun muss.
**Dies ist keine Rechtsberatung und keine Bestätigung der DSGVO-Konformität.** Vor dem öffentlichen Betrieb
mit echten Schülerdaten sollte eine fachkundige Person (Datenschutz, ggf. Schulrecht) prüfen.

## 1. Bedrohungsmodell (kurz)

| Wer | Was könnte passieren | Schutz |
|---|---|---|
| Fremde im Internet | Konten erraten, Lehrer werden, Daten abgreifen | Ratenbegrenzung, Lehrer-Freischaltung, Kontopflicht |
| Angemeldete Schüler | Daten anderer sehen, Lehrerrechte nutzen, Raum stören | Rollenprüfung je Endpunkt, Schema-Prüfung im Raum |
| Lehrer A | Schüler oder Termine von Lehrer B sehen/ändern | Zugriff nur über `teacher_students` bzw. `teacher_id` |
| Fremde Webseiten | Aktionen im Namen eingeloggter Nutzer (CSRF, CSWSH) | Origin-Prüfung, `SameSite=Lax`, kein CORS |
| Gemeinsam genutzte Geräte | Daten der vorherigen Person | Keine persönlichen Daten im Browser, Abmelden räumt auf |
| Schadcode im Inhalt | XSS über Namen, Chat, Notizen | `esc()` in der Oberfläche, CSP ohne Inline-Skripte |

## 2. Umgesetzte Maßnahmen

**Konten und Sitzungen** (`lib/auth.js`)
- Passwörter mit scrypt und Salt, Vergleich in konstanter Zeit. Unbekannte E-Mail kostet gleich viel Zeit (Dummy-Hash).
- Passwort 8–200 Zeichen.
- Sitzungs-Token nur im Cookie (`HttpOnly`, `SameSite=Lax`, `Secure` mit `COOKIE_SECURE=1`). In der Datenbank liegt nur
  der SHA-256-Hash.
- Ablauf nach Inaktivität (`SITZUNG_TAGE`, Standard 30) und absolut (`SITZUNG_MAX_TAGE`, Standard 180).
- Sitzungsübersicht und Abmelden anderer Geräte (`GET/DELETE /api/konto/sitzungen`).
- Passwortwechsel beendet alle anderen Sitzungen.

**Rollen**
- `nurAngemeldet`, `nurLehrer` (nur freigeschaltete Lehrer), `nurAdmin` (`ADMIN_EMAILS`).
- Lehrerkonten nur mit `LEHRER_CODE` oder nach Freischaltung (E-004).
- Übersetzung ändern nur Admins (E-005).
- Übersicht über alle Gruppen nur für Admins, nur lesen (E-021): Namen, Lehrer–Schüler-Zuordnung, aktuelle Sure,
  Anzahl gelernter Verse, Anwesenheit der letzten 4 Wochen. Keine E-Mail-Adressen, keine Notizen, keine einzelnen
  Hifz-Einträge. Muss in der Datenschutzerklärung stehen (Admins sehen den Lernstand aller Schüler).
- Tests beweisen, dass Lehrer A keine Daten von Lehrer B lesen oder ändern kann (`scripts/sicherheit-test.js`).

**HTTP** (`lib/sicherheit.js`)
- Content-Security-Policy: Skripte nur von der eigenen Adresse, keine Frames, kein `<object>`. Audio nur von der eigenen
  Adresse, `everyayah.com` und `cdn.islamic.network`.
- `X-Content-Type-Options`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY`, COOP, Permissions-Policy.
  HSTS bei `COOKIE_SECURE=1`.
- Origin-Prüfung für alle schreibenden API-Anfragen und für den WebSocket. Weitere erlaubte Adressen über
  `ERLAUBTE_ORIGINS`.
- `Cache-Control: no-store` für API-Antworten mit persönlichen Daten. Quran-Text: `private, no-cache`.
- Fehler als JSON ohne Stacktrace. Serverfehler werden nur im Log ausgegeben.
- Ratenbegrenzung: Anmeldung (10 pro 15 min je IP und E-Mail, 40 je IP), Registrierung (10 pro Stunde je IP),
  Code-Eingabe (20 pro 15 min). **Hinter einem Reverse-Proxy `TRUST_PROXY=loopback` setzen**, sonst teilen sich alle
  Nutzer eine Grenze.

**Unterrichtsraum** (`lib/raum.js`)
- Zugang nur für den Lehrer des Termins und eingetragene Schüler, nur im Zeitfenster.
- Jede Nachricht wird nach Typ und Schema geprüft (Größen, Felder, Sure/Vers gültig). Signalnachrichten werden aus
  erlaubten Feldern neu gebaut.
- Nur der Lehrer darf die Quran-Stelle für alle setzen.
- Bremse: 400 Nachrichten pro 10 s je Verbindung, Chat 20 pro Minute.
- Keine Aufzeichnung von Audio oder Video, weder automatisch noch auf dem Server.

**WebRTC/TURN**
- Mit `TURN_SECRET` bekommt jeder Nutzer kurzlebige TURN-Zugangsdaten (TURN REST API, HMAC-SHA1). Gültigkeit:
  `TURN_GUELTIG_SEK`, Standard 4 Stunden. Statische `TURN_USER/TURN_PASS` gehen weiter, sind aber nicht empfohlen.

**Service Worker** (`public/sw.js`)
- API-Anfragen bekommen nie HTML. Offline gibt es eine JSON-Antwort `503 {offline: true}`.
- Im Cache liegen nur App-Dateien, Schriften und Quran-Text (`/api/suren…`). Persönliche API-Antworten werden nicht
  gecacht.

**Kalender-Abo**
- Der ICS-Link enthält ein zufälliges Token. Es lässt sich erneuern (`POST /api/konto/kalender-neu`); der alte Link
  funktioniert danach nicht mehr.

## 3. Welche Daten gespeichert werden

| Ort | Daten | Zweck | Löschung |
|---|---|---|---|
| `users` | Name, E-Mail, Passwort-Hash, Rolle, Lehrer-Status, Einladungscode, Kalender-Token, Zeitzone, Einstellungen für den täglichen Vers | Konto | Konto löschen |
| `sessions` | Token-Hash, Zeitpunkte, Gerätebeschreibung (gekürzter User-Agent) | Anmeldung | Abmelden, Ablauf, Konto löschen |
| `teacher_students` | Verbindung Lehrer–Schüler | Unterricht | Konto löschen |
| `lessons`, `lesson_students` | Termine | Unterricht | Lehrer löscht Termin, Konto löschen |
| `attendance` | Anwesenheit mit Zeiten, Notiz | Anwesenheitsliste | Konto löschen |
| `hifz`, `hifz_current` | Lernstand, Bewertung, Notiz des Lehrers | Hifz-Begleitung | Konto löschen |
| `user_daten` | Lesezeichen, Wiedergabeliste, selbst gelernte Verse | persönlicher Bereich | Konto löschen |
| `push_subs` | Push-Endpunkt des Browsers | Erinnerungen | wenn der Push-Dienst das Abo als ungültig meldet, Konto löschen (eigene Abmeldung fehlt noch) |
| Browser `localStorage` | Theme, Schriftgröße, Ansicht, `offline-konto` (id, Name, Rolle) | Darstellung, Offline-Start | Abmelden löscht `offline-konto` |
| Browser Cache Storage | App-Dateien, Schriften, Quran-Text | Offline-Lesen | Browser-Daten löschen |

Eigene Daten herunterladen: `GET /api/konto/export` (ohne Passwort-Hash). Konto löschen: `DELETE /api/konto`
(mit Passwort). Dabei werden alle verbundenen Daten über `ON DELETE CASCADE` entfernt. **Achtung:** Löscht ein
Schüler sein Konto, verschwinden auch die Hifz-Einträge und die Anwesenheit, die der Lehrer zu ihm angelegt hat.
Das ist gewollt (Datenminimierung), sollte aber in der Oberfläche vorher deutlich gesagt werden.

## 4. Externe Dienste

| Dienst | Wofür | Welche Daten fließen |
|---|---|---|
| everyayah.com, cdn.islamic.network | Audio-Rezitationen | IP-Adresse und abgerufene Datei (welche Sure/Vers) |
| Google STUN (Standard) | Verbindungsaufbau WebRTC | IP-Adresse. Mit `STUN_URLS` durch eigenen Server ersetzbar |
| Push-Dienst des Browsers (Google, Apple, Mozilla) | Erinnerungen | Verschlüsselter Nachrichteninhalt, Zeitpunkt |
| Eigener TURN-Server | Video in schwierigen Netzen | Medienströme (verschlüsselt, DTLS-SRTP) |

Videos laufen Peer-to-Peer. Die Teilnehmer sehen die IP-Adressen der anderen, außer wenn alles über TURN läuft.

## 5. Hinweise für Österreich und die EU (nicht abschließend)

Diese Punkte sollte der Betreiber klären. Die App hilft bei einigen technisch, ersetzt aber keine Prüfung.

- **Verantwortlicher und Impressum:** Wer betreibt die App? Impressum nach ECG/MedienG, Datenschutzerklärung nach
  Art. 13 DSGVO. Seiten dafür fehlen noch (Roadmap Phase 1).
- **Kinder:** In Österreich können Jugendliche ab 14 selbst in die Verarbeitung einwilligen (§ 4 Abs. 4 DSG). Darunter
  braucht es die Eltern. Die App fragt das Alter derzeit nicht ab. Wenn eine Schule oder ein Verein die App einsetzt,
  ist meist nicht die Einwilligung, sondern ein Vertrag oder eine Aufgabe die Rechtsgrundlage. Das ist zu klären.
- **Besondere Kategorien:** Die Nutzung einer Quran-Lern-App kann Rückschlüsse auf die Religion zulassen
  (Art. 9 DSGVO). Das spricht für Datenminimierung, keine Tracker, keine Werbung und sorgfältige Auswahl der Dienste.
- **Auftragsverarbeitung:** Hoster, ggf. E-Mail-Dienst (später) und TURN-Anbieter brauchen einen
  Auftragsverarbeitungsvertrag (Art. 28 DSGVO). Am besten wird in der EU gehostet.
- **Drittlandübermittlung:** Google STUN, Push-Dienste und Audio-CDNs können außerhalb der EU liegen. Prüfen, ersetzen
  oder in der Datenschutzerklärung nennen.
- **Verzeichnis der Verarbeitungstätigkeiten** (Art. 30) und **Löschkonzept** anlegen. Die Tabelle oben ist ein Anfang.
- **Betroffenenrechte:** Auskunft und Datenübertragbarkeit (Export), Löschung (Konto löschen) sind technisch vorhanden.
  Berichtigung von Name und E-Mail fehlt noch (API und Oberfläche). Für Export und Löschung fehlt noch die Oberfläche
  (Design-Freigabe ausstehend).
- **Videounterricht:** Keine Aufzeichnung. Kamera und Mikrofon nur nach Zustimmung des Browsers. Hinweis an Eltern
  empfohlen.
- **Barrierefreiheit:** Das Barrierefreiheitsgesetz (BaFG) gilt für bestimmte Produkte und Dienstleistungen ab 2025.
  Ob es auf diese App zutrifft, hängt vom Betreiber und Angebot ab. Ziel ist ohnehin WCAG 2.2 AA.

## 6. Offene Punkte (priorisiert)

1. **E-Mail-Bestätigung und Passwort-Zurücksetzen** fehlen. Dafür braucht es einen E-Mail-Dienst (Kosten, AVV), also
   eine Freigabe nötig.
2. **Oberfläche** für Sitzungen, Export, Konto löschen, Passwort ändern und Lehrer-Freischaltung. Die API steht, das
   Design wartet auf Freigabe.
3. **Altersangabe/Elternzustimmung** je nach Einsatz klären.
4. **Ratenbegrenzung im Speicher** gilt pro Prozess. Bei mehreren Instanzen braucht es einen gemeinsamen Speicher.
5. **Audit-Protokoll** für Admin-Aktionen (Freischaltung, Übersetzung).
6. **Content-Security-Policy:** `style-src 'unsafe-inline'` ist noch nötig, weil die Oberfläche Inline-Styles nutzt. Das
   wird beim Design-System abgebaut.
7. **Backups verschlüsseln** und Wiederherstellung testen (`ONLINE-STELLEN.md`).
8. **Abhängigkeiten:** `npm audit` regelmäßig ausführen. Stand heute: 5 direkte Pakete.
