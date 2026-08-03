# Cairn

Windows-App zur Verwaltung von Lernmodulen, die als Ordner fester (aber erweiterbarer)
Struktur vorliegen. Electron mit React und TypeScript, Zielsystem Windows 11.

Die App startet fremde Werkzeuge (`build.sh`/`pdflatex`) in fremden Ordnern und ist
deshalb bewusst nicht für den Microsoft Store gedacht — sie läuft ohne Sandbox-Auflagen
als gewöhnliche Desktop-Anwendung.

## Leitidee

**Der Ordner ist die Wahrheit, die App ist die Linse.**

Kein Import, keine eigene Ablage, kein Dateiformat-Lock-in. Cairn liest den Modulordner,
versteht die Konvention und legt darüber die Schicht, die der Explorer nicht liefern
kann: Rollen, Paarungen, Zustand, Fortschritt. Löscht man die App, bleibt der Ordner
vollständig funktionsfähig — inklusive der LaTeX-Toolchain und Claude Code, die im
selben Ordner arbeiten.

Daraus folgt die harte Regel: **Die App schreibt ausschließlich nach `<Modul>/.cairn/`.**
Dort liegen das Manifest (`module.json`, von Hand gepflegt) und der Merkzustand
(`state.json`, von der App geschrieben). Ausnahme ist die bewusst ausgelöste Ablage per
Drag & Drop (ab M5), die Dateien konventionsgerecht umbenennt und einsortiert — nie
stillschweigend.

Die einzige Ablage außerhalb des Modulordners ist `%APPDATA%/cairn/preferences.json` —
dort steht, welche Ordner zuletzt offen waren und welche Tastenkürzel der Nutzer
umgelegt hat. Beides gehört zum Rechner, nicht zum Modul.

## Referenzmodul

Ein Modulordner nach der Konvention (Lerntage, Probeklausuren, Übungen, Vorlesung,
Workshop, Formelsammlung, Karteikarten) ist die Messlatte. Änderungen an Scanner oder
Rollenlogik werden gegen einen echten Modulordner geprüft. Ordner, die der Konvention
nur locker oder gar nicht folgen, muss die App aushalten, ohne zu meckern.

## Schichten

| Ordner | Verantwortung | Abhängigkeiten |
|---|---|---|
| `src/shared/` | Rollen, Facetten, Dokumente, Modul, Manifest, Tastenkombinationen, Beschriftungen, IPC-Vertrag. Reine Werttypen und Funktionen. | keine |
| `src/main/scanner/` | Verzeichnis-Scan, Rollenzuordnung, Facetten-Paarung, Titelbildung. Reine Funktionen. | shared |
| `src/main/library/` | `preferences.json`, `.cairn/module.json`, `.cairn/state.json`. | shared |
| `src/main/index.ts` | Fenster, Menüleiste, IPC, `cairn://`-Protokoll. | shared, scanner, library |
| `src/preload/` | Die einzige Brücke zum Fenster (`contextBridge`). | shared |
| `src/renderer/src/` | React. Ansichten, Designsystem, Vorschauen. | shared |

Die Richtung ist strikt: `renderer → shared` und `main → scanner → shared`. Das Fenster
importiert nie aus `src/main/`, der Hauptprozess nie aus `src/renderer/`. Der einzige
Weg dazwischen ist `src/shared/ipc.ts` und das Preload-Skript.

### Prozessgrenze

Das Fenster läuft mit `contextIsolation: true` und ohne Node. Alles, was das
Dateisystem berührt, liegt im Hauptprozess:

- **Scan** — `module:scan` liefert ein fertiges `StudyModule`. Der Scan läuft
  asynchron, damit das Fenster nicht einfriert.
- **Textdateien** — `file:readText` mit Größengrenze; UTF-8, sonst Latin-1.
- **PDF** — über das Protokoll `cairn://file/?p=<Pfad>`. Der Hauptprozess gibt nur
  Pfade heraus, die unterhalb eines geöffneten Modulordners liegen.
- **Merkzustand** — `state:load` und `state:save`. Geschrieben wird über eine
  Nebendatei und einen Rename; ein abgebrochener Schreibvorgang darf die Merkliste
  nicht zerreißen. Das Fenster bündelt Änderungen, statt jeden Tastendruck in einer
  Notiz auf die Platte zu geben.

Diese Freigabeliste (`allowedRoots` in `src/main/index.ts`) ist keine Formsache: ohne
sie wäre `cairn://` ein offener Lesezugriff auf die ganze Platte.

### Zentrale Begriffe

- **Rolle** (`Role`) — wofür ein Ordner oder eine Datei da ist (`lecture`, `exercise`,
  `studyday`, `mockexam`, …). Ordnernamen sind nur der Default. Überschreiben können
  ihn zwei Tabellen, beide `roleOverrides`, beide Dokumentkennung → Rolle: die von
  Hand gepflegte in `.cairn/module.json` und die der App in `.cairn/state.json`, die
  der Rechtsklick auf eine Karte füllt. Der Zustand sticht das Manifest. Ein Schlüssel
  darf auch ein Ordner sein und gilt dann für alles darunter. Umgehängt wird die
  Sicht, nie der Ordner: `withRoleOverrides` in `src/shared/module.ts` baut die
  Abschnitte neu auf, der Scanner bleibt davon unberührt.
- **Facette** (`Facet`) — eine einzelne Datei.
- **Dokument** (`StudyDocument`) — ein Lerngegenstand aus mehreren Facetten.
  `Tag01_Lernblatt.pdf` + `_Loesungen.pdf` + `quelle/Tag01_Lernblatt.tex` sind **ein**
  Dokument, nicht drei Zeilen.
- **Gruppe** (`DocumentGroup`) — ein Unterordner unterhalb der Rollenebene, etwa ein
  Lerntag oder eine Vorlesungsreihe.
- **Erledigt** — ein Blatt, das man geschafft hat. Gemerkt wird das Datum (`doneAt`),
  nicht bloß ein Haken: wann man etwas geschafft hat, ist der Teil, den man später
  sucht. Erledigtes fällt aus der Merkliste, ohne dass die Vormerkung verloren geht —
  hebt man das Erledigt wieder auf, steht das Blatt wieder da.
- **Vormerkung** — ein Blatt, das noch zu tun ist, samt kurzer Notiz und einer Liste
  einzelner Aufgaben zum Abhaken. Cairn liest keine Aufgabennummern aus dem PDF; was
  eine Aufgabe ist, weiß nur der Nutzer, deshalb ist die Liste frei beschriftbar.
- **Merkblatt** — das eine Dokument je Modul, zu dem Strg+M springt. Es wird
  ausgewählt, nicht erraten: die Formelsammlung ist der Regelfall, aber jedes Blatt
  kann es sein. Der Sprung wechselt das Dokument.
- **Stelle** (`ViewSpot`) — Seite und Rollstand in einer Datei. Gemerkt wird beides,
  sonst landete ein Rücksprung wieder am Seitenanfang statt dort, wo man las. Der
  Rollstand steht als **Anteil der Seitenhöhe**, nicht in Bildpunkten: dieselbe Datei
  liegt zugleich in der schmalen Detailspalte und im breiten Lesemodus, und beim
  Zoomen ändert sich der Maßstab ohnehin. `PdfView` fährt die Stelle nach, sobald
  sich Maßstab oder Seitenhöhe ändern — pdf.js kennt die wahre Höhe einer Seite erst,
  wenn sie gezeichnet ist, und ein einmal gesetzter Rollstand zeigte danach auf eine
  andere Stelle im Text. Das eigene Anfahren wird dabei nicht als Rollen gewertet,
  sonst wanderte die Stelle mit jedem Durchgang ein Stück weiter.
- **Merkstelle** (`Mark`) — Seite und optionaler Bereich darauf, in Anteilen der Seite
  (0…1) gespeichert. Anteile statt Bildpunkte, sonst wanderte die Markierung beim
  Zoomen. Je Dokument gibt es genau eine.

Merkblatt und Merkstelle sind **zwei getrennte Wege** und teilen sich nichts: das
Merkblatt führt zu einem anderen Blatt des Moduls, die Merkstelle bleibt auf dem
Blatt, das gerade offen ist. Der Rücksprung der Merkstelle merkt sich den Rollstand,
nicht die Seite — man will genau dort weiterlesen, wo man war.

Modulrelative Pfade werden durchgehend mit `/` geschrieben, auch unter Windows: sie
sind Schlüssel und Anzeigeform, nicht Dateisystempfade. Absolute Pfade bleiben in
Windows-Schreibweise und wandern als Text über IPC.

### Gestaltung

`src/renderer/src/theme.css` ist das Designsystem und für alle Ansichten verbindlich:
Maße als CSS-Variablen, Rollen- und Facettentöne über `.tint-*`, dazu `.card-surface`,
`.row-surface`, `.floating-bar`, `.bar-surface`, `.button`, `.segmented`, `.field`.
`views/Theme.tsx` trägt die Bausteine: `TintedIcon`, `FacetChip`, `CountBadge`,
`MetaRow`, `GroupHeader`, `StaleBadge`, `CountdownBadge`. `app.css` enthält nur die
Anordnung. Fehlt ein Baustein, entsteht er **lokal** in der jeweiligen Ansicht.

Leitsatz: **Inhalt ist Papier, Bedienung ist Glas.** Alles Schwebende — Lesemodus,
Fehlerbanner, Ladeanzeige, Seitenanzeige — bekommt `.floating-bar` mit
`backdrop-filter`; Inhaltsflächen nie.

Farben kommen ausschließlich aus den Variablen in `theme.css`; Hell- und Dunkelmodus
folgen `prefers-color-scheme`. `--accent` meldet der Hauptprozess aus der
Windows-Akzentfarbe nach.

Farbe darf nie der einzige Träger einer Information sein: neben der Rollenfarbe steht
immer der Name.

SF Symbols gibt es hier nicht; die Glyphen kommen aus `lucide-react`. Die Zuordnung
liegt vollständig in `views/icons.tsx` — kein direkter Import von Lucide anderswo.

### Tastenkürzel

Die Kürzel hängen am Fenster (`src/renderer/src/shortcuts.ts`), nicht an der
Menüleiste: Windows löst die Menüleiste im Fenster-Vollbild ab, und mit ihr die
registrierten Kürzel — ausgerechnet im Lesemodus, wo nur noch die Tastatur bleibt.
Die Menüeinträge tragen ihr Kürzel deshalb nur als Beschriftung
(`registerAccelerator: false`). Eine neue Handlung braucht beides: den Menüeintrag und
die Zeile in der Kürzeltabelle.

Modul: Strg+O öffnen · Strg+R neu einlesen · Strg+Umschalt+W schließen ·
Strg+Umschalt+F im Explorer zeigen · Strg+Umschalt+O in Standard-App öffnen ·
F11 Fenster-Vollbild.

Lesen: **Strg+Eingabe** öffnet den Lesemodus und schließt ihn wieder (Strg+Alt+F tut
dasselbe) · **Strg+→** und **Strg+←** ein Blatt weiter und zurück, in der Reihenfolge
der Liste, die gerade zu sehen ist; im Lesemodus wechselt damit auch die Datei.

Lösung: **Strg+L** zur Lösung des Blattes und beim zweiten Druck zurück auf die
Facette, von der man kam — samt der Stelle, an der man dort stand.

Merken: **Strg+D** Blatt vormerken · **Strg+Umschalt+D** Blatt erledigt · **Strg+M** zum Merkblatt und beim zweiten Druck
zurück · Strg+Umschalt+M aktuelles Blatt als Merkblatt festlegen · **Strg+E** zur
Merkstelle auf demselben Blatt und beim zweiten Druck zurück · Strg+Umschalt+E
Merkstelle setzen (danach den Bereich ziehen; ein Klick merkt die ganze Seite) ·
Strg+Umschalt+A Ausschnitt an Cowork.

Das häufige Kürzel ist das kurze: gesprungen wird oft, gesetzt einmal. Deshalb liegt
das Springen auf Strg+M und Strg+E, das Festlegen jeweils eine Umschalttaste weiter.

Ansicht: **F1** Übersicht aller Kürzel und Kniffe · F11 Fenster-Vollbild.

Im Lesemodus zusätzlich: ↑/↓ rollen stufenlos · ←/→ blättern seitenweise · Bild
auf/ab und Leertaste um eine Bildschirmseite · Pos1/Ende an Anfang und Ende · Esc
schließt · +/− zoomen · 0 einpassen · Strg+F im Dokument suchen.

Der Lesemodus ist keine abgespeckte Ansicht: alle Kürzel wirken dort, und die
Glasleiste oben rechts zeigt Vormerkung, Lösung, Merkblatt, Ausschnitt und
Merkstelle mit ihrem Zustand. Möglich wird das dadurch, dass die **gewählte
Facette in `ModuleView` liegt** und nicht in der Detailspalte — Lesemodus und
Detailspalte zeigen dieselbe Datei, deshalb wechselt Strg+L beide zugleich. Die
Tasten, die der Lesemodus selbst behandelt, hält er auf (`stopPropagation`):
sonst führte ein Pfeil zugleich die Auswahl in der Dokumentliste weiter.

In jeder PDF-Fläche zoomt Strg mit dem Mausrad, auf dem Touchpad die Kneifgeste.
Gezoomt wird das Dokument, nicht die Oberfläche; der Punkt unter dem Zeiger bleibt
liegen.

Dieselbe Tabelle speist die Übersicht hinter F1. F11 bleibt bewusst beim
Fenster-Vollbild, wie unter Windows üblich.

Steht der Zeiger in einem Feld, ruhen die Kürzel: nur die mit `whileTyping` markierten
greifen noch (Modul öffnen, neu einlesen, schließen, F1, F11) — und auch die nur mit
Zusatztaste. Sonst risse Strg+← mitten in einer Notiz das Blatt weg, statt ein Wort
zurückzugehen, und ein blankes O öffnete beim Tippen den Dateidialog.

**Umlegen.** Jede Handlung trägt eine Kennung (`id`, meist der Menübefehl). Ein Klick
auf die Taste in der F1-Übersicht nimmt den nächsten Griff auf; die Abweichung steht
unter dieser Kennung in `preferences.json`, die Tabelle bleibt das Ausgelieferte.
Einzelne Buchstaben sind zulässig — in Cairn tippt man nur in Feldern, und dort ruhen
die Kürzel ohnehin. Nicht vergeben lassen sich Esc und Tab, Strg+F (Suche im Dokument)
und, ohne Zusatztaste, die Tasten, mit denen der Lesemodus blättert und zoomt; ein
belegter Griff wird mit Nennung der Handlung abgelehnt. `chordProblem` in
`shortcuts.ts` ist die eine Stelle, die das entscheidet.

Die Menüleiste beschriftet ihre Einträge mit dem, was gerade gilt: das Fenster meldet
die abweichenden Kürzel als `shortcutLabels` im Menüzustand mit. Ohne das behauptete
das Menü etwas Falsches.

### Cowork

Jede Aufgabe der Merkliste lässt sich an Claude Cowork übergeben. Cairn baut den
Prompt in `text/coworkPrompt.ts` — Modul, Blatt, modulrelative Dateinamen, Aufgabe und
Notiz — und übergibt ihn über `claude://cowork/new?q=…`. Die Adresse fasst rund 13500
Zeichen; darüber wird gekappt. Cowork arbeitet ohnehin im selben Ordner, deshalb
stehen die Pfade und nicht der Inhalt im Prompt.

**Ausschnitt** (Strg+Umschalt+A, Kamera-Knopf): Cairn zeichnet die Seite frisch in
doppelter Auflösung, schneidet den gezogenen Bereich heraus und legt ihn als PNG
unter `<Modul>/.cairn/schnappschuesse/` ab — die Ablageregel bleibt damit gewahrt.
In die Adresse passt nur Text, deshalb nennt der Prompt den modulrelativen Pfad;
zusätzlich landet das Bild in der Zwischenablage, damit man es im Gespräch selbst
einfügen kann. Der Weg steht einmal in `views/cowork.ts` und wird von Detailspalte
und Lesemodus gleichermaßen gegangen. Der Kamera-Knopf neben einer Aufgabe bindet
den Ausschnitt an genau diese Aufgabe.

## Bauen

```
npm install          # beim ersten Mal; lädt auch die Electron-Binärdatei
npm run dev          # Entwicklung mit Neuladen
npm run build        # Typprüfung und Bündel nach out/
npm start            # gebaute Fassung starten
npm run dist         # NSIS-Installer nach dist/
```

`npm run typecheck` prüft beide Projekte einzeln — `tsconfig.node.json` für
Hauptprozess und Preload, `tsconfig.web.json` für das Fenster.

Die Einstiegspunkte in `electron.vite.config.ts` hängen am Ort der Konfigurationsdatei,
nicht am Arbeitsverzeichnis: ein Aufruf aus einem Unterordner findet sie sonst nicht.

## Stufen

| Stufe | Inhalt | Status |
|---|---|---|
| M1 | Modul öffnen, Scan, Rollen, Paarung, Vorschau — rein lesend | steht |
| M1.5 | Designsystem mit Rollenfarben, Vollbild-Lesemodus, Markdown-Renderer, App-Icon | steht |
| M2 | `.cairn/state.json`: Vormerkungen, Erledigt, Aufgabenlisten, Merkblatt, Merkstellen, Rollenkorrekturen | steht |
| M2.5 | Lernpfad, Cowork-Übergabe je Aufgabe | teilweise |
| M3 | Build-Integration (`build.sh`), Staleness-Erkennung | offen |
| M4 | `Lernfortschritt.md` als Ansicht, Klausur-Countdown | offen |
| M5 | Modulübergreifende Suche, Drag-&-Drop-Ablage | offen |

## Nicht-Ziele

Kein eigener Notiz-Editor (Obsidian ist gesetzt). Kein PDF-Annotationswerkzeug. Kein
Sync-Dienst. Keine KI-Funktionen — Claude Code arbeitet bereits im selben Ordner.
Kein Syntaxfarbschema im Quelltext-Betrachter: Cairn liest, es bearbeitet nicht.

## Stil

Deutsche Kommentare, sparsam und nur dort, wo der Code nicht für sich spricht. Deutsche
Oberfläche, sachlicher Ton, Substantivform bei Beschriftungen, keine Emoji, keine
Ausrufezeichen. Ausschließlich Farbvariablen aus `theme.css`, damit Hell- und
Dunkelmodus beide sitzen.
