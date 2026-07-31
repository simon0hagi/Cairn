# Cairn

macOS-App zur Verwaltung von Lernmodulen, die als Ordner fester (aber erweiterbarer)
Struktur vorliegen. SwiftUI, Deployment Target macOS 26.2, **App Sandbox abgeschaltet**
(die App startet `build.sh`/`pdflatex` in fremden Ordnern; ein App-Store-Vertrieb ist
nicht vorgesehen).

## Leitidee

**Der Ordner ist die Wahrheit, die App ist die Linse.**

Kein Import, keine eigene Ablage, kein Dateiformat-Lock-in. Cairn liest den Modulordner,
versteht die Konvention und legt darüber die Schicht, die der Finder nicht liefern kann:
Rollen, Paarungen, Zustand, Fortschritt. Löscht man die App, bleibt der Ordner
vollständig funktionsfähig — inklusive der LaTeX-Toolchain und Claude Code, die im
selben Ordner arbeiten.

Daraus folgt die harte Regel: **Die App schreibt ausschließlich nach `<Modul>/.cairn/`.**
Ausnahme ist die bewusst ausgelöste Ablage per Drag & Drop (ab M5), die Dateien
konventionsgerecht umbenennt und einsortiert — nie stillschweigend.

## Referenzmodul

`/Users/henrischulz/Documents/Henri/ElektroUndInformationstechnik/IV` ist die Messlatte
(248 Dateien, 70 Ordner, 145 MB). Änderungen an Scanner oder Rollenlogik werden gegen
diesen Ordner geprüft. `EET/` und `EEE/` folgen derselben Konvention lockerer, `MSS/`
und `ITAT/` gar nicht — alle drei Fälle muss die App aushalten, ohne zu meckern.

## Schichten

| Ordner | Verantwortung | Abhängigkeiten |
|---|---|---|
| `Cairn/Model/` | Rollen, Facetten, Dokumente, Modul. Reine Werttypen. | Foundation |
| `Cairn/Scanner/` | Verzeichnis-Scan, Rollenzuordnung, Facetten-Paarung, Titelbildung. Reine Funktionen. | Model |
| `Cairn/Library/` | Modulsuche, `.cairn/module.json`, Zustand für die Oberfläche (`LibraryStore`). | Model, Scanner |
| `Cairn/Views/` | SwiftUI. | Model, Library |

Die Richtung ist strikt: `Views → Library → Scanner → Model`. Kein Rückwärtsimport,
kein SwiftUI unterhalb von `Views/`.

### Nebenläufigkeit

Das Projekt setzt `SWIFT_DEFAULT_ACTOR_ISOLATION = MainActor` — **jeder Typ ist ohne
weitere Angabe MainActor-isoliert.** Das ist für die Oberfläche richtig und für alles
darunter falsch: Scans laufen bewusst neben dem MainActor, damit das Fenster nicht
einfriert.

Deshalb sind `Model/` und `Scanner/` durchgehend **`nonisolated`** deklariert. Neue
Typen in diesen beiden Schichten brauchen das Schlüsselwort ebenfalls, sonst erzeugt
jeder Zugriff aus einem `Task.detached` eine Isolationswarnung (im Swift-6-Modus einen
Fehler). `Library/` ist gemischt: `LibraryStore` ist `@MainActor`, die reinen Datentypen
darunter sind `nonisolated`.

### Zentrale Begriffe

- **Rolle** (`Role`) — wofür ein Ordner oder eine Datei da ist (`.lecture`, `.exercise`,
  `.studyday`, `.mockexam`, …). Ordnernamen sind nur der Default; `.cairn/module.json`
  kann sie per `roleOverrides` überschreiben.
- **Facette** (`Facet`) — eine einzelne Datei.
- **Dokument** (`StudyDocument`) — ein Lerngegenstand aus mehreren Facetten.
  `Tag01_Lernblatt.pdf` + `_Loesungen.pdf` + `quelle/Tag01_Lernblatt.tex` sind **ein**
  Dokument, nicht drei Zeilen.
- **Gruppe** (`DocumentGroup`) — ein Unterordner unterhalb der Rollenebene, etwa ein
  Lerntag oder eine Vorlesungsreihe.

### Gestaltung

`Views/Theme.swift` ist das Designsystem und für alle Ansichten verbindlich: `Metrics`,
`Role.tint` und `FacetKind.tint`, `TintedIcon`, `FacetChip`, `CountBadge`, `GroupHeader`,
`.cardSurface`, `.rowSurface`, `.floatingBar`. Fehlt ein Baustein, entsteht er **lokal**
in der jeweiligen Ansicht, nicht nebenher in `Theme.swift`.

Leitsatz: **Inhalt ist Papier, Bedienung ist Glas.** Die Glaseffekte von macOS 26
(`.glassEffect`, `.buttonStyle(.glass)`) gehören an schwebende Elemente — Lesemodus,
Fehlerbanner, Ladeanzeige — und nie auf Inhaltsflächen. Ausschließlich semantische bzw.
systemeigene Farben; Hell- und Dunkelmodus müssen beide ohne Sonderfall sitzen.

Farbe darf nie der einzige Träger einer Information sein: neben der Rollenfarbe steht
immer der Name.

### Tastenkürzel

⌘O Modul öffnen · ⌘R neu einlesen · ⇧⌘W Modul schließen · ⇧⌘F im Finder zeigen ·
⇧⌘O in Standard-App öffnen · **⌥⌘F Lesemodus** · ⇧⌘L Lösung aufdecken.

Im Lesemodus zusätzlich: ←/→ und Bild auf/ab blättern · Leertaste weiter · Esc schließt ·
+/− zoomen · 0 einpassen · ⌘F im Dokument suchen · **⌃⌘F Systemvollbild**.

⌃⌘F bleibt bewusst beim Systemvollbild — deshalb öffnet ⌥⌘F den Lesemodus.

### Lösungssperre

Facetten mit `kind.isSpoiler` (`.solution`, `.correction`) werden nie direkt angezeigt.
Das setzt eine Regel aus der Lernstrategie des Nutzers technisch durch: *„Ein eigenes
PDF pro Lösungssatz. Sonst schielt man hin, bevor man gerechnet hat."* Die Aufdeckung
gilt pro Sitzung und pro Dokument.

## Bauen

`xcode-select` zeigt auf dieser Maschine auf die Command Line Tools. Xcode wird deshalb
über die Umgebungsvariable erzwungen — das braucht kein sudo:

```
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
```

`./build.sh [build|run|clean]` kapselt das. Für einen schnellen Syntaxcheck einzelner
Schichten genügt:

```
xcrun swiftc -typecheck Cairn/Model/*.swift Cairn/Scanner/*.swift
```

Das Projekt nutzt `PBXFileSystemSynchronizedRootGroup` (objectVersion 77): **neue Dateien
unter `Cairn/` gehören automatisch zum Target.** Die `.xcodeproj` muss dafür nicht
angefasst werden — und soll es auch nicht.

## Stufen

| Stufe | Inhalt | Status |
|---|---|---|
| M1 | Modul öffnen, Scan, Rollen, Paarung, Vorschau — rein lesend | steht |
| M1.5 | Designsystem mit Rollenfarben, Vollbild-Lesemodus, Markdown-Renderer, App-Icon | steht |
| M2 | `.cairn/`-Status, Lernpfad, Lösungssperre mit Persistenz | offen |
| M3 | Build-Integration (`build.sh`), Staleness-Erkennung | offen |
| M4 | `Lernfortschritt.md` als Ansicht, Klausur-Countdown | offen |
| M5 | Modulübergreifende Suche, Drag-&-Drop-Ablage | offen |

## Nicht-Ziele

Kein eigener Notiz-Editor (Obsidian ist gesetzt). Kein PDF-Annotationswerkzeug
(Preview/Skim sind besser). Kein Sync-Dienst. Keine KI-Funktionen — Claude Code
arbeitet bereits im selben Ordner.

## Stil

Deutsche Kommentare, sparsam und nur dort, wo der Code nicht für sich spricht. Deutsche
Oberfläche, sachlicher Ton, Substantivform bei Beschriftungen, keine Emoji, keine
Ausrufezeichen. Ausschließlich semantische Farben, damit Hell- und Dunkelmodus beide
sitzen.
