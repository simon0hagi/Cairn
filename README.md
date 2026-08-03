# Cairn

Windows-App zur Verwaltung von Lernmodulen, die als Ordner fester, aber erweiterbarer
Struktur vorliegen.

**Der Ordner ist die Wahrheit, die App ist die Linse.**

Cairn importiert nichts und legt nichts an. Es liest einen Modulordner, versteht die
Konvention darin und legt die Schicht darüber, die der Explorer nicht liefern kann:
Rollen, Paarungen, Vorschau, Zustand. Löscht man die App, bleibt der Ordner vollständig
funktionsfähig — inklusive der LaTeX-Toolchain, die im selben Ordner arbeitet.

## Was die App leistet

- **Rollen statt Ordnernamen.** Vorlesung, Übung, Lerntage, Probeklausuren,
  Formelsammlung, Karteikarten — jede Rolle mit eigener Farbe. Ordnernamen sind nur
  der Default: ein Rechtsklick auf eine Karte hängt das Blatt an eine andere Rolle,
  etwa Übungsaufgaben, die im Ordner der Altklausuren liegen. Der Ordner bleibt
  unangetastet, verschoben wird nur die Sicht darauf.
- **Paarung statt Dateiliste.** `Tag01_Lernblatt.pdf`, `_Loesungen.pdf` und
  `quelle/Tag01_Lernblatt.tex` sind **ein** Dokument mit drei Facetten, keine drei
  Zeilen. Auch versionsuneinheitliche Paare wie `uebung01_aufgabe_v1.1.pdf` und
  `uebung01_loesung_v1.2.pdf` finden zueinander.
- **Vorschaubilder.** Die erste Seite jedes PDFs wird als Blatt gerendert. Bei elf
  Lerntagen, deren Dokumente alle gleich heißen, ist das Aussehen der Seite oft das
  einzige verlässliche Unterscheidungsmerkmal.
- **Kein Rauschen.** LaTeX-Artefakte (`.aux`, `.log`, `.out`, …) und Werkzeugdateien
  erscheinen nicht als Lernstoff.
- **Lösung auf Tastendruck.** Strg+L wechselt zur Lösung des Blattes, ein zweiter
  Druck bringt einen zurück auf die Facette und die Stelle, an der man gerade war.
- **Merkliste.** Ein Blatt lässt sich vormerken (Strg+D), mit einer kurzen Notiz
  versehen und um einzelne Aufgaben ergänzen, die man abhakt. Die Seitenleiste führt
  alles Vorgemerkte in einem eigenen Eintrag zusammen.
- **Erledigt.** Ein geschafftes Blatt hakt Strg+Umschalt+D ab. Cairn merkt sich das
  Datum, die Karte tritt zurück, und die Seitenleiste zeigt, wie viel Prozent des
  Moduls erledigt sind. Erledigtes verlässt die Merkliste, ohne die Vormerkung zu
  verlieren.
- **Merkblatt.** Ein Blatt je Modul gilt als Merkblatt — meist die Formelsammlung.
  Strg+M springt dorthin und beim zweiten Druck zurück zum vorherigen Dokument.
- **Merkstelle.** Auf einer PDF-Seite lässt sich ein Bereich ziehen
  (Strg+Umschalt+E). Strg+E springt auf demselben Blatt dorthin und beim zweiten
  Druck genau an die Stelle zurück, an der man gerade las.
- **Vollbild-Lesemodus** (Strg+Eingabe, derselbe Griff schließt wieder) mit
  schwebender Bedienleiste, Volltextsuche im Dokument, Zoom und vollständiger
  Tastaturbedienung. Alle Kürzel wirken auch dort: ↑/↓ rollen stufenlos, ←/→
  blättern, Strg+L wechselt zur Lösung, und die Leiste zeigt Vormerkung, Merkblatt
  und Merkstelle mit ihrem Zustand.
- **Durchblättern.** Strg mit den Pfeiltasten geht ein Blatt weiter oder zurück — in
  der Reihenfolge der Liste, die gerade zu sehen ist. Im Lesemodus wechselt damit auch
  die Datei.
- **Aufgaben an Claude Cowork.** Jede Aufgabe der Merkliste hat einen Knopf, der
  Cowork mit einem fertigen Prompt öffnet — Modul, Blatt, Dateinamen und die Aufgabe
  selbst stehen darin.
- **Ausschnitt an Cowork.** Strg+Umschalt+A, dann den Bereich ziehen: Cairn legt ihn
  als PNG unter `.cairn/schnappschuesse/` ab, kopiert ihn in die Zwischenablage und
  nennt den Pfad im Prompt. Der Kamera-Knopf neben einer Aufgabe bindet den
  Ausschnitt an genau diese Aufgabe.
- **Zoom wie überall.** Strg mit dem Mausrad oder die Kneifgeste auf dem Touchpad
  vergrößern das PDF; der Punkt unter dem Zeiger bleibt liegen.
- **Gerendertes Markdown** samt GitHub-Tabellen, dazu Notebooks und CSV als Tabelle.
- **Staleness-Erkennung.** Ist `quelle/*.tex` neuer als das gebaute PDF, sagt die App es.

## Bauen

Node 20 oder neuer, Windows 10/11.

```
npm install       # beim ersten Mal; lädt auch die Electron-Binärdatei
npm run dev       # Entwicklung
npm run build     # Typprüfung und Bündel nach out/
npm start         # gebaute Fassung starten
npm run dist      # NSIS-Installer nach dist/
```

## Installieren

```
npm run dist
```

Danach `dist/Cairn Setup <Version>.exe` ausführen. Der Installer legt Cairn unter
`%LOCALAPPDATA%\Programs\Cairn` ab und erzeugt eine Verknüpfung auf dem Desktop und im
Startmenü — ab da genügt ein Doppelklick. Es braucht keine Administratorrechte.

Der Installer ist nicht signiert; Windows SmartScreen meldet deshalb beim ersten Start
„Der Computer wurde durch Windows geschützt". Über *Weitere Informationen → Trotzdem
ausführen* geht es weiter.

Wer nichts installieren will, findet unter `dist/win-unpacked/Cairn.exe` dieselbe App
als tragbare Fassung.

## Aufbau

| Ordner | Verantwortung |
|---|---|
| `src/shared/` | Rollen, Facetten, Dokumente, Modul, Manifest — reine Werttypen |
| `src/main/scanner/` | Verzeichnis-Scan, Rollenzuordnung, Paarung, Titelbildung |
| `src/main/library/` | Zuletzt benutzte Ordner, `.cairn/module.json` |
| `src/main/index.ts` | Fenster, Menüleiste, IPC, `cairn://`-Protokoll |
| `src/preload/` | Die einzige Brücke zum Fenster |
| `src/renderer/src/` | React-Ansichten, Designsystem in `theme.css` |

Die Richtung ist strikt `renderer → shared` und `main → scanner → shared`. Details in
[CLAUDE.md](CLAUDE.md).

## Tastenkürzel

| Kürzel | Wirkung |
|---|---|
| Strg+O | Modul öffnen |
| Strg+R | neu einlesen |
| Strg+Umschalt+W | Modul schließen |
| Strg+Umschalt+F | im Explorer zeigen |
| Strg+Umschalt+O | in Standard-App öffnen |
| Strg+Eingabe | Lesemodus ein und aus (auch Strg+Alt+F) |
| Strg+→ Strg+← | nächstes und vorheriges Blatt |
| F11 | Fenster-Vollbild |
| Strg+L | zur Lösung und zurück |
| Strg+D | Blatt vormerken |
| Strg+Umschalt+D | Blatt erledigt |
| Strg+M | zum Merkblatt und zurück |
| Strg+Umschalt+M | als Merkblatt festlegen |
| Strg+E | zur Merkstelle und zurück |
| Strg+Umschalt+E | Merkstelle setzen |
| Strg+Umschalt+A | Ausschnitt an Cowork |
| F1 | Übersicht aller Kürzel und Kniffe |

Alle Kürzel lassen sich umlegen: F1 drücken, auf die Taste klicken, neuen Griff
drücken. Einzelne Buchstaben sind erlaubt — getippt wird in Cairn nur in Notizen und
Feldern, und dort ruhen die Kürzel. Die Abweichungen stehen in
`%APPDATA%/cairn/preferences.json`; „Kürzel zurücksetzen" oben im Fenster stellt den
Auslieferungszustand wieder her.

## Stand

Lesend vollständig: Modul öffnen, Scan, Rollen, Paarung, Vorschau, Lesemodus,
Markdown. Schreibend: Vormerkungen, Erledigt, Aufgabenlisten, Merkblatt, Merkstellen
und Rollenkorrekturen in `<Modul>/.cairn/state.json`. Offen sind Build-Integration und
modulübergreifende Suche.

## Nicht-Ziele

Kein Notiz-Editor, kein PDF-Annotationswerkzeug, kein Sync-Dienst, kein eigenes
Dateiformat.

## Lizenz

Das App-Icon beruht auf dem Steinmännchen aus dem
[Temaki](https://github.com/rapideditor/temaki)-Set von Bryan Housel (CC0).
Oberflächensymbole stammen aus [Lucide](https://lucide.dev) (ISC), die PDF-Darstellung
aus [PDF.js](https://mozilla.github.io/pdf.js/) (Apache-2.0).
