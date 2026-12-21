# Quraning

Web-App zum Quranlernen mit Lehrer: Online-Unterricht mit Video, automatische Anwesenheit,
Hifz-Fortschritt, Erinnerungen, Quran auf Arabisch und Deutsch, Quran-Player, islamischer Kalender.
Läuft im Browser und lässt sich auf dem Handy wie eine App installieren. Alle Funktionen setzen ein Konto voraus.

**Demo zum Ausprobieren:** https://formidabloe.github.io/quraning/ – mit erfundenen Beispieldaten, oben als Lehrerin
oder Schüler ansehen. Online-Unterricht mit Video und Push-Nachrichten gehen nur in der echten App.

## Was die App kann

**Für alle mit Konto (Lernende, Schüler, Lehrer)**
- **Quran lesen**: alle 114 Suren auf Arabisch, dazu Deutsch in der Übersetzung von Frank Bubenheim und Nadeem Elyas (siehe unten). Schriftgröße für Arabisch und Deutsch getrennt einstellbar.
- **Suche** im ganzen Quran: Arabisch (auch ohne Vokalzeichen), Deutsch, Surennamen, Stellen wie `2:255`.
- **Quran-Player** mit 10 bekannten Rezitatoren (Alafasy, Abdul Basit, Al-Husary, Al-Minshawi, As-Sudais, Ash-Shuraim, Maher Al-Muaiqly, Ash-Shatri, Al-Hudhaify, Al-Ghamdi): Vers für Vers mit Markierung, jeden Vers wiederholen (zum Auswendiglernen), Bereich in Schleife, Tempo. Läuft beim Seitenwechsel weiter und lässt sich auf dem Sperrbildschirm steuern.
- **Wiedergabeliste** und **Lesezeichen**: Verse und Abschnitte sammeln und am Stück abspielen.
- **Auswendig Gelerntes abhaken**: einzelne Verse, Abschnitte oder ganze Suren. Mit Fortschritt je Sure.
- **Heute**: motivierender Vers des Tages und Bittgebet des Tages (aus Quran und Sunnah, mit Quelle).
- **Islamischer Kalender** (Umm al-Qura) mit wichtigen Tagen und **Ramadan-Countdown**.
- **Sperrbildschirm-Bild**: Vers des Tages oder eigener Lernvers als Handy-Hintergrundbild.

Lesezeichen, Liste und Gelerntes liegen im Konto und sind auf allen Geräten gleich. Bereits geöffnete Suren lassen
sich auch offline lesen.

**Lehrer**
- Registrieren als Lehrer mit dem Freischaltcode der Schule (`LEHRER_CODE`) oder mit Freischaltung durch einen Administrator. Danach gibt es einen **Lehrer-Code** bzw. Einladungslink für die Schüler.
- **Online-Termine erstellen** (einmalig oder wöchentlich), Schüler auswählen, verschieben, absagen.
- **Online-Unterricht in der App**: Video und Ton, Bildschirm teilen, Chat, gemeinsamer Quran-Reiter (die vom Lehrer gewählte Stelle erscheint bei allen).
- **Anwesenheitsliste, automatisch**: Wer den Unterricht über die App betritt, wird sofort als *anwesend* eingetragen (oder *verspätet*, ab 10 Minuten nach Beginn). Wer bis zum Ende nicht kommt, wird *abwesend* eingetragen. Der Lehrer sieht live, wer im Raum ist, und kann jeden Eintrag ändern (z. B. *entschuldigt*). Übersicht über alle Termine mit Quote.
- **Hifz**: für jeden Schüler eintragen, bei welcher Sure und welchem Vers er gerade ist, neuer Abschnitt oder Wiederholung, Bewertung und Notiz. Die aktuelle Stelle rückt automatisch weiter. Was der Schüler selbst abgehakt hat, fließt in den Fortschritt ein.

**Schüler**
- Registrieren mit dem Code des Lehrers. Wer ohne Lehrer lernt, kann sich später mit demselben Konto verbinden.
- Nächster Termin mit Countdown und Knopf „Unterricht beitreten“.
- Eigener Hifz-Fortschritt (alle 114 Suren im Überblick).

**Erinnerungen**
- Push-Nachricht **24 Stunden** und **15 Minuten** vor jedem Termin (auch wenn die App zu ist).
- Optional **jeden Tag ein Vers auf dem Sperrbildschirm** zur gewählten Uhrzeit: der Vers des Tages oder der Vers, den man gerade lernt.
- **Kalender-Abo** (ICS) für Google-/Apple-Kalender, mit Erinnerung 15 Minuten vorher.
- Banner in der App, wenn ein Termin gleich beginnt.

## Starten

Du brauchst [Node.js](https://nodejs.org) ab Version 22.13.

```bash
npm install
npm start
```

Dann im Browser `http://localhost:3000` öffnen. In der Entwicklung ist die Lehrer-Registrierung offen.

Tests: `npm test` (Daten, Funktionen, Sicherheit). Browser-Test: `npm run test:e2e` (braucht Playwright).

Demo zum Vorzeigen: `npm run demo:bauen` erzeugt `demo-build/` – eine statische Version mit erfundenen Beispieldaten,
ohne Server (siehe `docs/DECISIONS.md`, E-023).
Details in [docs/TESTING.md](docs/TESTING.md).

### Deutsche Übersetzung (Bubenheim & Elyas) – schon dabei

Die deutsche Übersetzung von **Frank Bubenheim und Nadeem Elyas** ist fest in der App enthalten
(`data/uebersetzung-bubenheim.json`, alle 6236 Verse). Sie funktioniert ohne Internet, man muss nichts einspielen.

Sie stammt vom König-Fahd-Komplex zum Druck des Qur'an (Medina) und ist dort für nicht-kommerzielle Nutzung
mit Quellenangabe freigegeben. Wer die App verkaufen oder mit Werbung betreiben will, sollte das vorher klären.

Eine **andere** Übersetzung (z. B. Max Henning oder Ibn Rassoul) kann ein **Administrator** unter
**Einstellungen → Deutsche Quran-Übersetzung** hochladen (eine Zeile pro Vers `Sure|Vers|Text`) oder auf dem Server:
`npm run import-uebersetzung -- datei.txt "Max Henning"`. Mit „Zurück zu Bubenheim & Elyas“ wird wieder die
mitgelieferte aktiv. Ibn Rassoul ist urheberrechtlich geschützt (Verlag Islamische Bibliothek).

## Online stellen

Eine ausführliche Schritt-für-Schritt-Anleitung (Server, HTTPS, TURN, Test mit zwei Handys) steht in [ONLINE-STELLEN.md](ONLINE-STELLEN.md).

- **HTTPS ist Pflicht**, sonst gehen Kamera, Mikrofon und Push-Erinnerungen nicht (außer auf `localhost`). Zum Beispiel hinter Caddy oder nginx mit Let's Encrypt.
- Video läuft direkt zwischen den Teilnehmern (WebRTC). Das passt für kleine Gruppen bis etwa 6–8 Personen. In manchen Netzen (Firmen, Schulen, Mobilfunk) braucht es einen **TURN-Server** (z. B. coturn), siehe `TURN_URL`.
- Die Daten liegen in `data/app.db` (SQLite). Diese Datei regelmäßig sichern.

| Variable | Bedeutung | Standard |
|---|---|---|
| `PORT` | Port | `3000` |
| `DATA_DIR` | Ordner für Datenbank und Übersetzung | `./data` |
| `NODE_ENV` | `production` im Betrieb: Lehrer-Registrierung nur mit Code oder Freischaltung | – |
| `ADMIN_EMAILS` | Konten mit Admin-Rechten (Komma-getrennt): Lehrer freischalten, Übersetzung | – |
| `LEHRER_CODE` | Mit diesem Code ist ein Lehrerkonto sofort freigeschaltet. Ohne Code wartet es auf einen Admin | – |
| `LEHRER_REGISTRIERUNG` | `freischaltung`: auch in der Entwicklung nur mit Code oder Admin | – |
| `TRUST_PROXY` | hinter Caddy/nginx `loopback`, damit die Ratenbegrenzung die echte IP sieht | – |
| `ERLAUBTE_ORIGINS` | weitere erlaubte Adressen (Komma-getrennt), falls die App unter mehreren Domains läuft | eigene Adresse |
| `SITZUNG_TAGE` / `SITZUNG_MAX_TAGE` | Abmeldung nach so vielen Tagen ohne Nutzung / spätestens | `30` / `180` |
| `BASIS_URL` | Öffentliche Adresse (für Links im Kalender) | aus der Anfrage |
| `COOKIE_SECURE` | `1` setzen, wenn die App über HTTPS läuft | – |
| `ZEITZONE` | Zeitzone für die Uhrzeit in Termin-Erinnerungen | `Europe/Berlin` |
| `SPAET_MINUTEN` | ab wann ein Schüler als verspätet gilt | `10` |
| `VORLAUF_MINUTEN` | so viele Minuten vor Beginn öffnet der Raum | `15` |
| `NACHLAUF_MINUTEN` | so lange bleibt der Raum nach dem Ende offen | `30` |
| `STUN_URLS` | STUN-Server, mit Komma getrennt | Google STUN |
| `TURN_URL` | TURN-Server für schwierige Netze | – |
| `TURN_SECRET` | gemeinsames Geheimnis mit coturn (`static-auth-secret`): kurzlebige Zugangsdaten je Nutzer. Empfohlen | – |
| `TURN_GUELTIG_SEK` | Gültigkeit der TURN-Zugangsdaten | `14400` |
| `TURN_USER`, `TURN_PASS` | feste TURN-Zugangsdaten (nur wenn kein `TURN_SECRET`) | – |
| `VAPID_SUBJECT` | Kontakt für Push (`mailto:…`) | `mailto:admin@example.org` |

## Grenzen

- **Sperrbildschirm-Widget**: Eine Web-App kann kein echtes Widget auf dem Sperr- oder Startbildschirm anlegen. Das geht nur mit einer nativen iOS- oder Android-App. Die App bietet deshalb zwei Wege: die tägliche Vers-Nachricht (erscheint auf dem Sperrbildschirm) und das Vers-Bild als Hintergrund. Ein echtes Widget wäre der nächste Schritt, z. B. die App mit Capacitor verpacken und ein natives Widget ergänzen.
- **iPhone**: Push-Nachrichten kommen nur, wenn die App über „Zum Home-Bildschirm“ installiert wurde (iOS 16.4 oder neuer).
- **Audio** kommt von everyayah.com, als Ersatz von cdn.islamic.network. Die Liste der Rezitatoren steht in `public/rezitatoren.json` und lässt sich dort erweitern.
- **Kalender**: berechnet nach Umm al-Qura. Je nach Mondsichtung kann der Beginn eines Monats um einen Tag abweichen.
- Bittgebete: der arabische Quran-Text kommt aus der Datei, die deutschen Texte sind sinngemäße Bedeutungen.
- **E-Mail**: Es gibt noch keine E-Mail-Bestätigung und kein „Passwort vergessen“ (siehe docs/ROADMAP.md).

## Aufbau

```
server.js              Server, alle API-Adressen
lib/db.js              Datenbank (SQLite, in Node eingebaut)
lib/auth.js            Anmeldung, Passwörter, Sitzungen, Rollen
lib/sicherheit.js      Sicherheits-Header, Herkunftsprüfung, Ratenbegrenzung
lib/zeit.js            Zeitzonen (wöchentliche Termine)
lib/raum.js            Unterrichtsraum: WebSocket für Video, Chat, Quran-Anzeige und Anwesenheit
lib/anwesenheit.js     automatische Anwesenheit
lib/erinnerung.js      Push: Termin-Erinnerungen und täglicher Vers
lib/quran.js           Quran-Text, Suche, Übersetzung einspielen
lib/inhalte.js         Vers des Tages, Bittgebete
public/                Oberfläche (app.js, extras.js, bibliothek.js), Service Worker, Icons
data/quran-ar.json     arabischer Quran-Text
scripts/               Übersetzung importieren, Tests
docs/                  Vision, Audit, Roadmap, Architektur, Sicherheit, Quellen, Tests, Entscheidungen
```

## Quellen und Lizenzen

- Deutsche Übersetzung: Frank Bubenheim und Nadeem Elyas, König-Fahd-Komplex (Medina), bezogen über [alquran.cloud](https://alquran.cloud).
- Mehr zu Quellen, Prüfsummen und offenen Fragen: [docs/QURAN_CONTENT_SOURCES.md](docs/QURAN_CONTENT_SOURCES.md).
- Arabischer Text (Uthmani): aus dem Paket [quran-json](https://github.com/risan/quran-json) (CC BY-SA 4.0), Text von [The Noble Qur'an Encyclopedia](https://quranenc.com).
- Schrift: Amiri Quran (SIL Open Font License).
- Audio: [EveryAyah](https://everyayah.com), [Islamic Network CDN](https://alquran.cloud).
