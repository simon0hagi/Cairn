# Cairn

macOS-App zur Verwaltung von Lernmodulen, die als Ordner fester, aber erweiterbarer
Struktur vorliegen.

**Der Ordner ist die Wahrheit, die App ist die Linse.**

Cairn importiert nichts und legt nichts an. Es liest einen Modulordner, versteht die
Konvention darin und legt die Schicht darüber, die der Finder nicht liefern kann:
Rollen, Paarungen, Vorschau, Zustand. Löscht man die App, bleibt der Ordner vollständig
funktionsfähig — inklusive der LaTeX-Toolchain, die im selben Ordner arbeitet.

## Was die App leistet

- **Rollen statt Ordnernamen.** Vorlesung, Übung, Lerntage, Probeklausuren,
  Formelsammlung, Karteikarten — jede Rolle mit eigener Farbe. Ordnernamen sind nur
  der Default und lassen sich überschreiben.
- **Paarung statt Dateiliste.** `Tag01_Lernblatt.pdf`, `_Loesungen.pdf` und
  `quelle/Tag01_Lernblatt.tex` sind **ein** Dokument mit drei Facetten, keine drei
  Zeilen. Auch versionsuneinheitliche Paare wie `uebung01_aufgabe_v1.1.pdf` und
  `uebung01_loesung_v1.2.pdf` finden zueinander.
- **Vorschaubilder.** Die erste Seite jedes PDFs wird als Blatt gerendert. Bei elf
  Lerntagen, deren Dokumente alle gleich heißen, ist das Aussehen der Seite oft das
  einzige verlässliche Unterscheidungsmerkmal.
- **Kein Rauschen.** LaTeX-Artefakte (`.aux`, `.log`, `.out`, …) und Werkzeugdateien
  erscheinen nicht als Lernstoff. Aus 248 Dateien im Referenzmodul werden 183.
- **Lösungssperre.** Facetten mit Lösungen oder Korrekturen bleiben verdeckt, bis sie
  bewusst aufgedeckt werden (⇧⌘L). Die Regel dahinter: *Ein eigenes PDF pro Lösungssatz.
  Sonst schielt man hin, bevor man gerechnet hat.*
- **Vollbild-Lesemodus** (⌥⌘F) mit schwebender Bedienleiste, Volltextsuche im Dokument,
  Zoom und vollständiger Tastaturbedienung.
- **Gerendertes Markdown** samt GitHub-Tabellen, dazu Notebooks und CSV als Tabelle.
- **Staleness-Erkennung.** Ist `quelle/*.tex` neuer als das gebaute PDF, sagt die App es.

## Bauen

Xcode 26 oder neuer, Deployment Target macOS 26.2.

```
./build.sh build      # bauen
./build.sh run        # bauen und starten
./build.sh install    # Release nach /Applications
./build.sh clean
```

Das Skript erzwingt Xcode über `DEVELOPER_DIR`, falls `xcode-select` auf die Command
Line Tools zeigt.

## Aufbau

| Ordner | Verantwortung |
|---|---|
| `Cairn/Model/` | Rollen, Facetten, Dokumente, Modul — reine Werttypen |
| `Cairn/Scanner/` | Verzeichnis-Scan, Rollenzuordnung, Paarung, Titelbildung |
| `Cairn/Library/` | Modulzustand, `.cairn/module.json` |
| `Cairn/Preview/` | Vorschaubilder aus PDF-Seiten |
| `Cairn/Views/` | SwiftUI, Designsystem in `Theme.swift` |

Die Richtung ist strikt `Views → Library → Scanner → Model`. Details in
[CLAUDE.md](CLAUDE.md).

## Stand

Lesend vollständig: Modul öffnen, Scan, Rollen, Paarung, Vorschau, Lesemodus,
Markdown. Offen sind Zustandspersistenz in `.cairn/`, Build-Integration,
Klausur-Countdown und modulübergreifende Suche.

## Nicht-Ziele

Kein Notiz-Editor, kein PDF-Annotationswerkzeug, kein Sync-Dienst, kein eigenes
Dateiformat.

## Lizenz

Das App-Icon beruht auf dem Steinmännchen aus dem
[Temaki](https://github.com/rapideditor/temaki)-Set von Bryan Housel (CC0).
