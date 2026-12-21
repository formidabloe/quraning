# Entscheidungen (Decision Log)

Jede Entscheidung mit Datum, Grund und Folgen. Neue Einträge unten anhängen, alte nicht umschreiben.
Wird eine Entscheidung ersetzt, einen neuen Eintrag anlegen und den alten als „ersetzt durch E-…“ markieren.

---

## E-001 Kontopflicht: keine Gastnutzung
**Datum:** 2026-12-11 · **Status:** umgesetzt

Die gesamte App ist auf angemeldete Nutzer ausgerichtet. Öffentlich sind nur Startseite (Willkommen),
Anmeldung und Registrierung. Später kommen Produktinfo, Hilfe und Rechtliches dazu. Alles andere, auch Quran-Text, Suche,
Vers des Tages und Bittgebete, setzt eine Anmeldung voraus (`auth.nurAngemeldet` in `server.js`).

**Grund:** Verbindliche Vorgabe der Produktleitung. Persönlicher Arbeitsbereich, Synchronisation über Geräte und die
spätere Verbindung zu Lehrern brauchen ein Konto. Ein Gastmodus würde zwei Datenwege (Gerät und Konto) erzwingen.

**Folgen:**
- Persönliche Daten (Lesezeichen, Wiedergabeliste, gelernte Verse) liegen nur im Konto (`user_daten`).
  `DATEN` in `public/bibliothek.js` hält sie nur im Speicher der Seite.
- Ältere Versionen speicherten ohne Konto im Browser (`qc-…`). Diese Daten werden nach dem Anmelden **angeboten**
  (Rückfrage) und nie still übernommen, weil Geräte geteilt sein können (`DATEN.geraeteDatenAnbieten`).
- Offline darf eine bereits angemeldete Person geladene Suren weiterlesen (siehe E-008).

## E-002 Rolle „Lernende“ ohne neue Datenbankrolle
**Datum:** 2026-12-11 · **Status:** umgesetzt (nur Datenmodell; Oberfläche folgt)

„Lernende“ sind Konten mit `role = 'schueler'`, die (noch) mit keinem Lehrer verbunden sind (`teacher_students`).
„Schüler“ sind dieselben Konten mit mindestens einem Lehrer. Ein Lernender kann sich später mit dem Code eines Lehrers
verbinden, ohne ein neues Konto anzulegen (`POST /api/lehrer/beitreten`).

**Grund:** Keine destruktive Migration, keine doppelte Logik. Der Unterschied ist eine Beziehung, keine Kontoart.

## E-003 Administratoren über `ADMIN_EMAILS`
**Datum:** 2026-12-11 · **Status:** umgesetzt

Administratoren werden über die Umgebungsvariable `ADMIN_EMAILS` (Komma-getrennt) bestimmt, nicht über die Datenbank.
Ein Administrator ist ein normales Konto mit zusätzlichen Rechten (`is_admin`).

**Grund:** Kein Weg, sich über die Oberfläche selbst zum Admin zu machen. Rechte liegen beim Betreiber des Servers.
**Später:** Eigene Rollen-Tabelle mit Protokoll, wenn es mehrere Schulen oder Mandanten gibt.

## E-004 Lehrerkonten nur mit Code oder Freischaltung
**Datum:** 2026-12-11 · **Status:** umgesetzt (Admin-Oberfläche folgt nach Design-Freigabe)

- `LEHRER_CODE` gesetzt: Wer den richtigen Code angibt, ist sofort freigeschaltet. Ein falscher Code wird abgelehnt.
- Ohne gültigen Code: Das Lehrerkonto wird angelegt, aber mit `teacher_status = 'wartend'`. Ein Administrator
  schaltet es frei (`PUT /api/admin/lehrer/:id`). Bis dahin sind alle Lehrerfunktionen gesperrt (`auth.nurLehrer`).
- Nur in der Entwicklung (`NODE_ENV` nicht `production`, kein `LEHRER_CODE`, `LEHRER_REGISTRIERUNG` nicht
  `freischaltung`) ist die Lehrer-Registrierung offen. Der Server warnt beim Start.
- Bestehende Lehrerkonten wurden bei der Migration auf `freigeschaltet` gesetzt (Spalten-Standardwert).

**Grund:** Lehrer sehen Daten von Kindern und Jugendlichen. Vorher konnte sich jeder als Lehrer registrieren.

## E-005 Übersetzung bleibt global und nur für Administratoren änderbar
**Datum:** 2026-12-11 · **Status:** umgesetzt

Hochladen und Zurücksetzen der deutschen Übersetzung ist nur Administratoren erlaubt. Vorher konnte jeder Lehrer
die Übersetzung für **alle** Nutzer ersetzen.

**Später (Roadmap Phase 2/6):** Mehrere versionierte Übersetzungsausgaben (Tabelle `uebersetzungen` mit Quelle,
Lizenz, Prüfsumme, Status). Lehrer dürfen eine Ausgabe vorschlagen, aber nie die Standardausgabe ersetzen.

## E-006 Sitzungen als Hash mit Ablauf
**Datum:** 2026-12-11 · **Status:** umgesetzt

Das Sitzungs-Token steht nur im Cookie. In der Datenbank liegt der SHA-256-Hash. Sitzungen laufen nach
`SITZUNG_TAGE` (Standard 30) Tagen ohne Nutzung und spätestens nach `SITZUNG_MAX_TAGE` (Standard 180) ab.
Passwortwechsel beendet alle anderen Sitzungen. Alte Klartext-Sitzungen werden beim ersten Zugriff umgestellt.

## E-007 Wöchentliche Termine in der Ortszeit des Lehrers
**Datum:** 2026-12-11 · **Status:** umgesetzt

Serien werden über `lib/zeit.js` (Intl) in der Zeitzone des Lehrers berechnet. Ein Termin um 17:00 Uhr bleibt auch
nach der Zeitumstellung um 17:00 Uhr. Vorher verschob er sich um eine Stunde.

## E-008 Offline-Modus mit minimalem Gerätespeicher
**Datum:** 2026-12-11 · **Status:** umgesetzt

Nach einer erfolgreichen Anmeldung merkt sich das Gerät nur `id`, `name` und `role` (`localStorage['offline-konto']`).
Ohne Netz zeigt die App damit die Navigation und bereits geladene Suren aus dem Cache. Persönliche Daten werden offline
leer angezeigt, Speichern ist offline gesperrt. Abmelden und eine abgelaufene Sitzung löschen den Eintrag.

**Grund:** Lesen ohne Netz war vorher möglich und soll es bleiben. E-Mail, Token und Lerndaten bleiben vom Gerät fern.

## E-009 Keine neuen Abhängigkeiten für Sicherheit
**Datum:** 2026-12-11 · **Status:** umgesetzt

Sicherheits-Header, Ratenbegrenzung und Origin-Prüfung sind selbst geschrieben (`lib/sicherheit.js`, rund 100 Zeilen).
Es gibt keine neuen Pakete wie helmet oder express-rate-limit.

**Grund:** Wenig Code, keine Lieferkettenrisiken, leicht prüfbar. Die Ratenbegrenzung liegt im Speicher und gilt
pro Prozess. Bei mehreren Prozessen braucht es später einen gemeinsamen Speicher.

## E-010 Optische Änderungen nur nach Vorschau und Freigabe
**Datum:** 2026-12-11 · **Status:** gilt

Auf Wunsch der Produktleitung werden sichtbare Änderungen (Design, Navigation, Layout, Schrift) zuerst als
Vorher-Nachher-Vorschau gezeigt und erst nach Freigabe umgesetzt. Sicherheits-, Test- und Infrastrukturarbeit
läuft ohne Vorschau weiter.

## E-011 Religiöse Inhalte werden nicht eigenmächtig geändert
**Datum:** 2026-12-11 · **Status:** gilt

Quran-Text, Übersetzung, Bittgebete, Hadith-Texte und Kalenderangaben werden nur nach ausdrücklicher Freigabe
geändert. Gefundene Abweichungen stehen in `QURAN_CONTENT_SOURCES.md` als **Vorschlag**. Generative KI ist nie
alleinige Quelle für Verse, Hadithe, Tafsir oder Urteile.

## E-012 Offenes Tanwīn: Abbildung nur in der Anzeige
**Datum:** 2026-12-11 · **Status:** umgesetzt (nach Vorschau freigegeben)

Der Quran-Text kodiert das offene Tanwīn wie der King-Fahd-Komplex (U+0657, U+065E, U+0656). Die Schrift Amiri Quran
folgt dem Unicode-Standard und zeigte dadurch an 6643 Stellen falsche Zeichen oder Kästchen. Die Oberfläche bildet beim
Anzeigen auf U+08F0–U+08F2 ab (`arQuran`). Datei, API und Prüfsumme bleiben unverändert.

**Grund:** Die Darstellung muss stimmen, der Originaltext bleibt unangetastet und nachprüfbar.

## E-013 Neues Layout für Startseite, Leiste, Leseansicht und Konto
**Datum:** 2026-12-11 · **Status:** umgesetzt (nach Vorschau von der Produktleitung und der Auftraggeberin freigegeben)

Zwei Vorschauen wurden gezeigt. Die erste kürzte Ramadan-Countdown, Bittgebet, Abzeichen und den Player in der Leiste
stark. Das widersprach den ursprünglichen Wünschen der Auftraggeberin (Countdown, tägliches Bittgebet, Player mit Rezitatoren).
Freigegeben und umgesetzt ist die zweite, überarbeitete Fassung:

- **Startseite Schüler:** nächster Unterricht, Lernvers, Ramadan-Countdown, Bittgebet des Tages, „Dein Hifz“
  (Fortschrittsring, Abzeichen, nächstes Ziel, weiterlernen), danach die nächsten Termine. Lehrer: nächster Unterricht,
  Lehrer-Code und Schülerzahl, Vers des Tages, Countdown, Bittgebet, Termine.
- **Untere Leiste:** SVG-Symbole statt Emojis. Schüler wie bisher: Start, Termine, Quran, Player, Mehr.
  Lehrer: Start, Schüler, Termine, Quran, Mehr (Player unter „Mehr“).
- **Leseansicht:** kompakte Leiste (zurück, Sure, Ansicht/Schrift, Abspielen), die unter der Kopfzeile stehen bleibt.
  Sure-Kopf mit Fortschritt. Vers-Aktionen im Drei-Punkte-Menü.
- **Konto (neu, `#/konto`):** Profil, Lehrer verbinden bzw. Lehrer-Code, Passwort, Geräte, Kalender-Link,
  Datenexport, Abmelden, Konto löschen. „Einstellungen“ behält Erinnerungen, Schrift, Farbwelt, Sperrbildschirm.

Nicht enthalten, weil die Schnittstelle fehlt: Name und E-Mail ändern, einzelne Geräte abmelden.
*Nachtrag:* beides umgesetzt (siehe E-015).
**Grund:** Die nächste Handlung steht oben, alle ausdrücklich gewünschten Funktionen bleiben sichtbar.

## E-014 Deutsche Übersetzung bleibt Bubenheim und Elyas
**Datum:** 2026-12-11 · **Status:** entschieden (Produktleitung)

Der ursprüngliche Wunsch der Auftraggeberin war die Übersetzung „nach Max Henning“. Mitgeliefert ist die Übersetzung von Frank
Bubenheim und Nadeem Elyas (König-Fahd-Komplex). Die Produktleitung hat entschieden: **sie bleibt.**
**Grund:** vollständig, geprüft (Prüfsumme in QURAN_CONTENT_SOURCES.md), für nicht-kommerzielle Nutzung mit
Quellenangabe frei. Eine andere Übersetzung kommt nur über die Admin-Funktion oder später über versionierte Ausgaben
(E-005), nie durch eigenmächtige Änderung.

## E-015 Name, E-Mail und einzelne Geräte im Konto
**Datum:** 2026-12-11 · **Status:** umgesetzt (Oberfläche war Teil der freigegebenen Vorschau zu E-013)

- `PUT /api/konto/name`: 1–80 Zeichen.
- `PUT /api/konto/email`: nur mit aktuellem Passwort, Adresse gültig und frei, gebremst wie die Anmeldung.
  Ohne E-Mail-Dienst gibt es noch keine Bestätigungsmail an die neue Adresse (kommt mit Roadmap Phase 1, Punkt 3).
- `DELETE /api/konto/sitzungen/:id`: nur eigene Sitzungen, nicht die aktuelle (dafür „Abmelden“).
**Grund:** Nutzer sollen ihre Daten selbst pflegen und ein verlorenes Gerät abmelden können.

## E-016 Wiederholungsplan: feste Zehnerblöcke und einfache Stufen
**Datum:** 2026-12-11 · **Status:** umgesetzt (Oberfläche nach Vorschau V9 freigegeben)

- Abschnitt = Block von 10 Versen einer Sure (1–10, 11–20 …). Ein Block zählt, sobald ein Vers darin gelernt ist
  (Hifz-Eintrag „neu“ vom Lehrer oder selbst als gelernt markiert).
- Stufen mit Abständen 1, 2, 4, 7, 14, 30, 60 Tage. „Sicher“ eine Stufe höher, „Unsicher“ eine tiefer,
  „Vergessen“ zurück auf Stufe 0 (morgen wieder).
- Neue Abschnitte sind heute fällig. Höchstens 10 Abschnitte pro Tag, der Rest wartet. Datum in der Zeitzone des Nutzers.
- Daten in Tabelle `wiederholung` (Schema 3, additiv), im Datenexport enthalten, mit dem Konto gelöscht.
**Grund:** leicht verständlich für Kinder und Eltern, ohne Algorithmus-Feinheiten; Blöcke passen zur Art, wie im
Unterricht abgefragt wird. Feinere Planung (Lehrer ↔ Schüler) bleibt Phase 3, Punkt 3.
- **Oberfläche:** Seite „Wiederholen“ (`#/wiederholen`, unter „Mehr“): je Abschnitt Lesen, Anhören und die Knöpfe
  Sicher, Unsicher, Vergessen mit dem Tag, an dem der Abschnitt wiederkommt. Liste „Demnächst“ (7 Tage), Erklärung.
  In der Hifz-Karte der Startseite: „Heute wiederholen: N Abschnitte“. Keine geschätzte Dauer (wäre geraten).
- Lehrer sehen die Bewertungen nicht (privat für das Üben). Änderung nur nach Rückmeldung der Auftraggeberin.

## E-017 Wartende Lehrerkonten und Verwaltung
**Datum:** 2026-12-11 · **Status:** umgesetzt (nach Vorschau V7 und V8 freigegeben)

- **Wartendes Lehrerkonto:** Startseite erklärt die Prüfung statt nur einer Fehlermeldung; Vers des Tages, Countdown
  und Bittgebet bleiben. Leiste: Start, Quran, Player, Kalender, Mehr (ohne Schüler und Termine, die noch gesperrt sind).
- **Verwaltung (`#/admin`, nur `ADMIN_EMAILS`):** wartende Lehrer freischalten, Freischaltung zurücknehmen (mit
  Rückfrage, Daten bleiben). Hinweis auf der Startseite, solange jemand wartet. Eintrag „Verwaltung“ unter „Mehr“.
- Die Rechte prüft weiter nur der Server (`nurAdmin`, `nurLehrer`); die Oberfläche blendet nur aus.
**Grund:** Ohne diese Seite konnte niemand Lehrer freischalten, und wartende Lehrer sahen eine leere Seite.

## E-018 Fortschrittsring als SVG
**Datum:** 2026-12-11 · **Status:** umgesetzt (nach Vorschau V10 freigegeben)

Der Ring (Startseite, Mein Hifz) ist ein SVG-Bogen mit runden Enden statt eines `conic-gradient`. Ab dem ersten Vers
ist mindestens ein kleiner Bogen sichtbar. Zahl im deutschen Format („0,9 %“) in der Textschrift, darunter „vom Quran“.
**Grund:** Bei wenig Fortschritt sah der Ring wie eine Kerbe aus, „0.9%“ war englisch formatiert, der Text stieß an den Rand.

## E-019 Handy-Fehler: Tabellen als Karten, Termin verschieben, Erinnerungen ausschalten
**Datum:** 2026-12-12 · **Status:** umgesetzt (nach Vorschau V11–V13 freigegeben)

- **Tabellen als Karten** bis 600 px Breite (Klasse `karten-tabelle`, Beschriftung über `data-label`): Schülerliste,
  Hifz-Verlauf, Anwesenheit im Termin. Breiter bleibt es eine Tabelle. Die Anwesenheits-Übersicht über alle Termine
  bleibt bewusst eine Tabelle zum Wischen (als Liste unübersichtlich).
- **Kalender:** Spalten `minmax(0, 1fr)`, kein Überlauf auf 360 px; Monatspfeile neben dem Monat.
- **Termin verschieben:** Feld für Datum und Uhrzeit statt `prompt()`. Bei Serien wird nur dieser Termin verschoben.
- **Erinnerungen:** Knopf „Ausschalten“; `DELETE /api/push/abo` löscht nur das eigene Abo. Beim Abmelden wird das Abo
  dieses Geräts gelöscht, damit keine Termintitel an ein Gerät gehen, an dem niemand mehr angemeldet ist.
- **Übersetzung hochladen:** Karte nur noch für Admins sichtbar (der Endpunkt war schon nur für Admins).
**Grund:** Auf dem Handy musste man Tabellen seitlich wischen, Verschieben ging nur mit Tippen im Format TT.MM.JJJJ,
und Erinnerungen ließen sich nicht abbestellen.

## E-020 Optischer Feinschliff: ruhigere Farben, klarere Hierarchie
**Datum:** 2026-12-13 · **Status:** umgesetzt (nach Vorschau V16–V18 freigegeben)

- **Fortschrittsbalken und Ring:** dunkles Gold auf sichtbarer Spur mit Rand. Vorher lag der Kontrast unter 3:1.
- **Hierarchie:** nur die Karte „Nächster Unterricht“ behält den Doppelrahmen. Startseite: Hifz direkt danach,
  Ramadan-Countdown als ruhige helle Karte weiter unten. Spruch und Abzeichen nur noch auf „Mein Hifz“.
  Lernvers und Wiederholen: Nebenaktionen (Anhören, Sperrbild, Lesen) als kleine Textknöpfe; Marke „heute“ entfällt.
- **Zweitknöpfe:** neutrale Schrift und Rand statt blauer Schrift.
- **Rot und Grün gedämpft** (Oliv, Terrakotta, Ocker; eigene Töne für „Nacht“). Bewertungsknöpfe mit sanftem Hintergrund.
- **Kleine Fehler:** „Löschen“ in „Nacht“ hatte zu wenig Kontrast (weiß auf hellem Rot), jetzt dunkle Schrift.
  Legende auf „Mein Hifz“ sagte „Grün = gelernt“, jetzt „Gefüllt = gelernt, umrandet = gerade dran“.
**Grund:** Rückmeldung: Balken ohne Kontrast, zu viele gleich laute Elemente, blaue Schrift auf Knöpfen,
Rot und Grün zu grell für die Farbwelt.

## E-021 Übersicht für Admins: wer mit wem lernt, Hifz-Stand, Fehlzeiten
**Datum:** 2026-12-14 · **Status:** umgesetzt (nach Vorschau V20–V21 freigegeben)

- Neue Seite `#/uebersicht` (Mehr → Übersicht, Link oben in der Verwaltung), Endpunkt `GET /api/admin/uebersicht`
  nur mit `nurAdmin`.
- Pro Lehrer: letzter und nächster Unterricht, in den letzten 4 Wochen gehaltene und abgesagte Termine. Pro Schüler:
  aktuelle Sure und Vers, gelernte Verse (Lehrer-Einträge „neu“ plus selbst markiert), Anwesenheit in 4 Wochen.
- „Braucht Aufmerksamkeit“: mindestens 2× in Folge unentschuldigt gefehlt; Gruppe mit Schülern seit über 14 Tagen
  ohne Unterricht. Außerdem Schüler ohne Lehrer.
- **Nur lesen.** Keine E-Mail-Adressen, keine Notizen, keine einzelnen Hifz-Einträge (Datenminimierung).
  Datenschutz-Grundsatz geändert mit Freigabe: Admins sehen den Lernstand aller Gruppen, nicht nur Lehrer ihre eigenen.
  Gehört in die Datenschutzerklärung.
**Grund:** Wunsch der Organisatorin: sehen, welche Lehrer welche Schüler haben, wie weit sie sind, ob Unterricht
regelmäßig stattfindet und wer wiederholt fehlt. Ein Bericht per E-Mail folgt erst mit einem E-Mail-Dienst.

## E-022 Symbole statt Emojis, Seite „Mehr“ gegliedert
**Datum:** 2026-12-15 · **Status:** umgesetzt (nach Vorschau V22–V24 freigegeben)

- „Mehr“ gegliedert wie das Konto (Lernen, Hören, Unterricht, Tag und Kalender, Verwaltung, Konto), mit Symbolen.
  Farbwelt-Auswahl dort entfernt, sie steht unter Einstellungen.
- Neue Symbole: Suche, Liste, Diagramm, Palette, Notiz, Pause, Vers vor/zurück, Schließen, Mikrofon (an/aus),
  Kamera aus, Bildschirm. Ersetzt in Einstellungen, Termin, Quran-Seite, Player, Mini-Player, Unterrichtsraum, Suche,
  Lesezeichen, Wiedergabeliste. Registrieren, Hifz-Verlauf und Meldungen ohne Bildzeichen.
- Arabische Sure-Namen in der Liste in dunklerem Gold (`--fortschritt`): Kontrast vorher 3,7:1, jetzt über 4,5:1.
- Bewusst geblieben: Emojis bei Abzeichen und Festtagen (verspielt, gewollt).
**Grund:** Emojis sahen je nach Gerät anders aus und passten nicht zu den überarbeiteten Seiten.

## E-023 Vorführ-Version (Demo) mit Beispieldaten
**Datum:** 2026-12-21 · **Status:** umgesetzt (öffentliche Demo mit Freigabe)

- `npm run demo:bauen` erzeugt eine statische Kopie der Oberfläche (`demo-build/`), z. B. für GitHub Pages.
- Die echte App läuft dabei kurz mit leerer Temp-Datenbank und erfundenen Beispieldaten (`@example.com`).
  Ihre Antworten werden je Rolle gespeichert; `demo.js` beantwortet im Browser die Anfragen an `/api` daraus.
  Kein Server, nichts wird verschickt oder gespeichert. Zeitangaben rücken mit, damit der nächste Termin immer bald ist.
- Rollen oben in einer Leiste: Lehrerin (auch Admin) und Schüler. Anmelden geht nur mit den Beispielkonten.
- Geht nicht: Online-Unterricht mit Video, Push-Nachrichten, neue Konten. Änderungen gelten bis zum Neuladen.
- Kein Gastmodus der App (E-001 gilt weiter): Die Demo ist ein eigener Build ohne echte Daten.
**Grund:** Die App soll vorgezeigt werden, bevor sie mit echten Nutzern online geht.

