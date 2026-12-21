# Quellen religiöser Inhalte

Stand: 2026-12-11. Grundsatz (E-011): Quran-Text, Übersetzung, Bittgebete und Hadithe werden nicht eigenmächtig
geändert. Abweichungen stehen hier als **Vorschlag** und brauchen eine Freigabe durch die Produktleitung, am besten
nach Prüfung durch eine fachkundige Person. Generative KI ist nie alleinige Quelle.

## 1. Arabischer Quran-Text

| | |
|---|---|
| Datei | `data/quran-ar.json` |
| Herkunft | Paket [quran-json](https://github.com/risan/quran-json) von Risan Bagja, Text von [The Noble Qur'an Encyclopedia](https://quranenc.com) (King Fahd Complex, Uthmani, Hafs ʿan ʿĀṣim) |
| Lizenz | CC BY-SA 4.0 (Paket). Der Text selbst ist gemeinfrei, die Aufbereitung unterliegt der Paketlizenz. Namensnennung in README und App |
| Umfang | 114 Suren, 6236 Verse (Kufi-Zählung) |
| SHA-256 | `d8a8adff387f60ce3ff7dbe3238dd9b27120bfe29d8fcb07ad2e89cad37cefd4` |
| Basmala | nur als Vers 1:1 im Text. Die App setzt sie über Sure 2–114 außer Sure 9 als Überschrift (nicht als Vers). In 27:30 ist sie Teil des Verses |

Die Prüfsumme wird beim Serverstart geprüft (Warnung im Log) und im Test `scripts/daten-test.js`.

### Befund: Kodierung der offenen Tanwīn-Zeichen (behoben am 2026-12-11)

Der Text nutzt die Kodierung des King Fahd Complex (KFGQPC) für das „offene“ Tanwīn (tanwīn mutatābiʿ).
Diese Zeichen haben im Unicode-Standard eine **andere** Bedeutung:

| Im Text | Bedeutung im Text | Bedeutung im Unicode-Standard | Anzahl | Beispiel | Unicode-Standard für offenes Tanwīn |
|---|---|---|---|---|---|
| U+0657 | offenes Fathatan | umgekehrtes Damma | 2901 | 2:2 هُدٗى | U+08F0 |
| U+065E | offenes Dammatan | Fatha mit zwei Punkten | 1807 | 2:7 غِشَٰوَةٞ | U+08F1 |
| U+0656 | offenes Kasratan | tiefgestelltes Alif | 1935 | 2:17 ظُلُمَٰتٖ | U+08F2 |

Die Schrift Amiri Quran folgt dem Unicode-Standard. Folge in der App heute:
- U+0657 erscheint als umgekehrtes Damma statt Fathatan.
- U+0656 erscheint als tiefgestelltes Alif statt Kasratan.
- U+065E hat keine Glyphe: Es erscheint ein Kästchen oder ein Zeichen aus einer Ersatzschrift.

Das betrifft 6643 Zeichen. Die Vokalisierung ist an diesen Stellen sichtbar falsch.

**Umgesetzt (Vorschlag A, freigegeben am 2026-12-11, E-012):** Der gespeicherte Text bleibt unverändert. Nur beim
Anzeigen werden U+0657→U+08F0, U+065E→U+08F1 und U+0656→U+08F2 abgebildet (`arQuran` in `public/app.js`). Das gilt für
Leseansicht, Unterrichtsraum, Player, Lesezeichen, Suche, Vers des Tages, Bittgebete und das Sperrbildschirm-Bild.
Amiri Quran enthält diese Glyphen. Die API liefert weiter den Originaltext. Die Suche ist nicht betroffen, sie
entfernt Vokalzeichen. Der Browser-Test prüft, dass keine KFGQPC-Zeichen mehr in der Anzeige stehen.

**Verworfener Vorschlag B:** Die Schrift „KFGQPC Uthmanic Script Hafs“ verwenden, die für diese Kodierung gebaut ist.
Die Lizenz ist zu prüfen. Das würde das Schriftbild der App deutlich ändern.

Weitere Kleinigkeit: Vers 2:72 enthält ein schmales Leerzeichen (U+2009). Unkritisch.

## 2. Deutsche Übersetzung

| | |
|---|---|
| Datei | `data/uebersetzung-bubenheim.json` |
| Übersetzer | Frank Bubenheim und Nadeem Elyas |
| Herausgeber | König-Fahd-Komplex zum Druck des Qur'an, Medina |
| Bezug | über alquran.cloud (Edition `de.bubenheim`) |
| Nutzungsbedingungen | für nicht-kommerzielle Nutzung mit Quellenangabe. **Vor Monetarisierung oder Werbung klären** |
| Umfang | 6236 Verse, keiner leer, Verszählung passend zum arabischen Text |
| SHA-256 | `73bc62c2f7c53dcfc2540d75d31be59d40560781d415cfb2d9e20f8c18d35707` |

**Entscheidung (E-014):** Bubenheim und Elyas bleibt die Standard-Übersetzung, auch wenn ursprünglich
„nach Max Henning“ gewünscht war.

**Eigene Übersetzung:** Admins können eine andere Übersetzung hochladen (`data/<DATA_DIR>/uebersetzung-de.json`).
Sie gilt dann für alle. Die App nutzt sie nur, wenn sie vollständig ist (114 Suren, passende Verszahlen). Sonst gilt
wieder die mitgelieferte (`uebersetzungGueltig` in `lib/quran.js`).

**Geplant (E-005):** mehrere versionierte Ausgaben mit Quelle, Lizenz und Prüfsumme. Nutzer wählen, Lehrer schlagen
vor, nur Admins geben frei.

## 3. Sure-Namen auf Deutsch

`NAMEN_DE` in `lib/quran.js`: übliche deutsche Bedeutungen. Einige (z. B. „Die Sippe Imrans“, „Die Geprüfte“)
folgen Bubenheim. Keine Prüfung gegen eine einzelne Quelle erfolgt.

## 4. Vers des Tages und Bittgebete (`lib/inhalte.js`)

- **Motivationsverse (49):** Verweise auf Sure und Vers. Der Text kommt aus dem Quran-Text und der Übersetzung. Kein
  eigener Text.
- **Bittgebete aus dem Quran (23):** Arabisch aus dem Quran-Text, Deutsch aus Bubenheim. Quelle als Sure:Vers.
- **Bittgebete aus der Sunnah (15, Nr. 24–38 der Liste):** Arabisch und Deutsch stehen in der Datei. Das Deutsche ist
  eine sinngemäße Bedeutung (so im README).

### Prüfung der Hadith-Angaben (vorläufig)

Geprüft am 2026-12-11 über Suchergebnisse. sunnah.com selbst war nicht erreichbar, deshalb **vorläufig**. Vor einer
Änderung an einer gedruckten Ausgabe oder bei sunnah.com prüfen lassen.

Alle 15 Quellenangaben verweisen auf passende Hadithe (Nummern stimmen nach gängiger Zählung).

| Nr. | Quelle | Befund | Vorschlag |
|---|---|---|---|
| 28 | al-Buchārī 6369 | Reihenfolge im Original: الجبن vor البخل | Wortfolge anpassen (Freigabe) |
| 29 | at-Tirmidhī 3599, Ibn Mādscha 251 | Darussalam stuft als daʿīf ein. Al-Albānī wird mit „ṣaḥīḥ“ zitiert | Einstufung angeben oder ersetzen (Freigabe) |
| 30 | Muslim 2721 | الغنى eher „Genügsamkeit“ als „Reichtum“ | deutsche Formulierung (Freigabe) |
| 34 | at-Tirmidhī 3524 | Deutsch etwas frei | Formulierung prüfen |
| 35 | al-Buchārī 6306 | Im Original: وَأَبُوءُ لَكَ بِذَنْبِي (mit لَكَ) | لَكَ ergänzen (Freigabe) |
| 36 | Muslim 2739 | Deutsch: „Wohlergehen“ für عافية, „Missfallen“ für سخط | Formulierung (Freigabe) |
| 37 | Muslim 2722 | مولاها eher „Schutzherr“ als „Herr“ | Formulierung (Freigabe) |
| 38 | Ibn Mādscha 3871 | Wortlaut dort evtl. mit العفو. Alternative Quelle: Abū Dāwūd 5074 | Wortlaut oder Quelle anpassen (Freigabe) |

### Islamischer Kalender (`public/extras.js`, `BESONDERE_TAGE`)

Berechnung nach Umm al-Qura (Intl). Die Angaben zu besonderen Tagen sind gängige Lehrmeinung. **Vorschlag:** Beim
9. Muḥarram den Hinweis ergänzen, dass er auf die Absicht des Propheten zurückgeht (Muslim 1134). Die App sagt
bereits, dass der Monatsbeginn je nach Mondsichtung um einen Tag abweichen kann.

## 5. Audio

| Quelle | Inhalt | Lizenz |
|---|---|---|
| everyayah.com | Vers-für-Vers-Rezitationen (10 Rezitatoren, `public/rezitatoren.json`) | **nicht dokumentiert, klären** |
| cdn.islamic.network | Ersatzquelle | **nicht dokumentiert, klären** |

Die Dateien werden direkt vom Browser geladen (siehe SECURITY_PRIVACY.md, externe Dienste). Für den Betrieb mit vielen
Nutzern: Nutzungsbedingungen klären oder Audio selbst hosten. Aus dieser Umgebung nicht testbar (Hosts gesperrt).

## 6. Schriften

| Schrift | Paket | Lizenz | Verwendung |
|---|---|---|---|
| Amiri Quran | @fontsource/amiri-quran 5.x | SIL OFL 1.1 | Quran-Text |
| Amiri | @fontsource/amiri 5.x | SIL OFL 1.1 | Überschriften (nur lateinischer Teil geladen) |

Hinweis: Für arabische Texte außerhalb des Quran (Bittgebete der Sunnah, Sure-Namen) wird die arabische Amiri nicht
geladen. Diese Texte fallen auf Amiri Quran oder eine Systemschrift zurück. Teil des Design-Vorschlags.
