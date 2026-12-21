# Design-System

> **Status:** Teilweise umgesetzt (E-013: Symbole, Leiste, Startseite, Leseansicht, Konto). Weitere optische Änderungen
> werden zuerst als Vorher-Nachher-Vorschau gezeigt und erst nach Freigabe umgesetzt (E-010).

## Heute

- **Themes:** Lapis und Gold (Standard), Smaragd, Isfahan, Nacht. Umschaltbar, gespeichert in `localStorage`, vor dem
  ersten Zeichnen gesetzt (`public/thema.js`).
- **Farben:** CSS-Variablen je Theme (`--haupt`, …) in `public/style.css`. Daneben viele Inline-Styles im
  JavaScript.
- **Schrift:**
  - Quran: Amiri Quran.
  - Überschriften: Amiri (nur der lateinische Teil wird geladen).
  - Fließtext: Systemschrift.
  - Schriftgröße für Arabisch und Deutsch getrennt einstellbar.
- **Icons:** SVG-Linien-Symbole in `public/icons.js` (`ico(name, 'klein')`) auf allen Seiten (E-022). Emojis nur noch
  bei Abzeichen und Festtagen im Kalender. Überschrift mit Symbol: `.mit-symbol`, Infozeile: `.info-zeile`.
- **Bausteine:** `.karte`, `.knopf` (`.zweit`, `.gross`, `.voll`), `.meldung`, `.leise`, `#toast`, Banner, untere
  Navigation (mobil) bzw. obere Navigation.
- **Neu (E-013):** `.haupt-karte` (nächster Unterricht), `.titelzeile` + `.mehr-link`, `.balken.lern`, `.hifz-karte`,
  `.lese-leiste` mit `.rund`-Knöpfen, `.vers-kopfzeile` + `.punkte` + `.menue` (Disclosure, kein ARIA-Menü),
  `.liste-karte` mit `.zeile`, `.abschnitt`, `.gefahr-karte`.
- **Feinschliff (E-020):**
  - Nur `.karte.hervor` hat den goldenen Doppelrahmen, alle anderen Karten einen einfachen Rahmen.
  - `.knopf.zweit` und `.knopf-text` haben neutrale Schrift (`--text`), keine blaue. Nebenaktionen als `.knopf-text`
    in `.neben-aktionen`.
  - Status-Farben gedämpft (`--gut`, `--orange`, `--rot`, `--blau`, je Theme), Text ≥ 4,5:1 auf Fläche und Hell-Ton.
  - Fortschritt (Balken und Ring): `--fortschritt` (dunkles Gold) auf `--fortschritt-spur` mit `--fortschritt-rand`,
    Kontrast Füllung zu Spur ≥ 4:1.

## Richtung

### Grundsätze
1. **Der Text steht im Mittelpunkt.** Ornamentik rahmt, lenkt aber nicht ab. Beim Lesen tritt alles andere zurück.
2. **Eine Hauptaktion pro Bildschirm.** Weitere Aktionen sind sekundär oder stehen im Menü.
3. **Ruhige Rückmeldung.** Erfolg leise, Fehler klar mit Lösung.

### Tokens (als CSS-Variablen, je Theme)
- Farben:
  - `--flaeche`, `--flaeche-2`, `--text`, `--text-leise`, `--rand`
  - `--akzent`, `--akzent-text`
  - Status: `--erfolg`, `--warnung`, `--fehler`, `--info`
  - Mindestkontrast 4.5:1 für Text und 3:1 für Bedienelemente. Jedes Theme wird geprüft.
- Abstände: 4er-Raster (`--a1` 4px … `--a6` 32px).
- Radien: `--r-klein` 8px, `--r` 14px.
- Schatten: zwei Stufen.
- Schriftgrößen (rem):
  - Text 1, klein 0.875, Überschriften 1.25/1.5/2
  - Arabisch Quran Standard 1.9 mit Zeilenhöhe ≥ 2.1

### Arabische Typografie
- Quran-Text immer mit `lang="ar" dir="rtl"`. Zeilenhöhe großzügig, damit Vokalzeichen sich nicht berühren.
- Offenes Tanwīn korrekt anzeigen (QURAN_CONTENT_SOURCES.md, Vorschlag A).
- Arabisch außerhalb des Quran: Amiri (arabischer Teil) laden. Die Systemschrift ist nur Ersatz.
- Versende-Zeichen und Nummern: arabisch-indische Ziffern im Verszeichen, in der Übersetzung westliche Ziffern.

### Icons
SVG-Satz (eine Strichstärke, 24px-Raster), mit Text oder `aria-label`. Keine Emojis in der Navigation.

### Bausteine (geplant)
Knopf (primär/sekundär/Text/Gefahr), Karte, Liste, Formularfeld mit Fehlerzeile, Dialog (statt `prompt`/`confirm`),
Toast, Leerzustand, Ladezustand, Offline-Hinweis, Vers (Arabisch, Übersetzung, Aktionen-Menü), Fortschritt (ohne
Prozent-Wettbewerb).

### Breakpoints
360 (Minimum, kein Überlauf), 600 (große Handys/kleine Tablets), 900 (Tablet quer/Desktop: Navigation oben, Inhalt
max. 760px breit, Leseansicht max. 900px).

## Nächster Schritt

Vorschau-Bilder (vorher/nachher) für Startseite, Leseansicht und Navigation in allen vier Themes auf 360 px und
1280 px. Danach Freigabe einholen und dann umsetzen.
