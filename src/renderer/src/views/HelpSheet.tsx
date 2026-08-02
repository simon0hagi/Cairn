//
//  HelpSheet.tsx
//  Cairn
//
//  Die Übersicht über Tastenkürzel und Kniffe. Die Kürzel kommen aus derselben
//  Tabelle, die sie auch auslöst — was hier steht, gilt.
//

import { useEffect, type ReactNode } from 'react'

import { bindings, shortcutLabel, type ShortcutGroup } from '../shortcuts'
import { Keyboard, X } from './icons'

const groups: ShortcutGroup[] = ['Modul', 'Lesen', 'Merken', 'Ansicht']

/// Kürzel, die der Lesemodus selbst behandelt und die deshalb nicht in der
/// Kürzeltabelle stehen.
const readerKeys: { keys: string; label: string }[] = [
  { keys: '↑ ↓', label: 'Stufenlos rollen' },
  { keys: '← →', label: 'Seite zurück und vor' },
  { keys: 'Bild ↑ ↓', label: 'Eine Bildschirmseite' },
  { keys: 'Leertaste', label: 'Eine Bildschirmseite weiter' },
  { keys: 'Pos1 Ende', label: 'Erste und letzte Seite' },
  { keys: 'Strg+F', label: 'Im Dokument suchen' },
  { keys: '+ −', label: 'Vergrößern und verkleinern' },
  { keys: '0', label: 'Auf Fensterbreite einpassen' },
  { keys: 'Esc', label: 'Lesemodus schließen' },
  { keys: 'Strg+→ ←', label: 'Nächstes und vorheriges Blatt' }
]

const tricks: { title: string; text: string }[] = [
  {
    title: 'Zoomen wie überall',
    text: 'Strg und Mausrad oder die Kneifgeste auf dem Touchpad vergrößern das PDF. Der Punkt unter dem Zeiger bleibt liegen; die Prozentanzeige unten rechts setzt zurück.'
  },
  {
    title: 'Merkstelle ziehen',
    text: 'Strg+Umschalt+E schaltet das Setzen ein, dann ziehst du auf der Seite ein Rechteck. Ein Klick ohne Ziehen merkt die ganze Seite.'
  },
  {
    title: 'Hin und zurück',
    text: 'Strg+L, Strg+M und Strg+E springen beim zweiten Druck wieder dorthin, wo du warst — samt Rollstand auf der Seite.'
  },
  {
    title: 'Aufgaben an Cowork geben',
    text: 'Jede Aufgabe in der Merkliste hat einen Cowork-Knopf. Cairn baut daraus einen Prompt mit Modul, Blatt und Dateinamen und öffnet damit Claude Cowork.'
  },
  {
    title: 'Ausschnitt an Cowork',
    text: 'Strg+Umschalt+A schaltet das Ziehen ein; danach ziehst du den Bereich, um den es geht. Cairn legt ihn als PNG unter .cairn/schnappschuesse/ ab, kopiert ihn in die Zwischenablage und nennt den Pfad im Prompt. Der Kamera-Knopf neben einer Aufgabe bindet den Ausschnitt an genau diese Aufgabe.'
  },
  {
    title: 'Der Lesemodus kann alles',
    text: 'Strg+L, Strg+D, Strg+M, Strg+E und Strg+Umschalt+A wirken auch im Lesemodus, und die Leiste oben rechts zeigt den Zustand. Strg+L wechselt dort die Datei mit.'
  },
  {
    title: 'Liste bedienen',
    text: 'Die Pfeiltasten bewegen die Auswahl; im Raster bleiben Links und Rechts in der Zeile. Der Umschalter oben rechts wechselt zwischen Liste und Raster.'
  },
  {
    title: 'Durchblättern',
    text: 'Strg mit den Pfeiltasten geht ein Blatt weiter oder zurück — in der Reihenfolge der Liste, die gerade zu sehen ist. Im Lesemodus wechselt damit auch die Datei.'
  },
  {
    title: 'Blatt einordnen',
    text: 'Ein Rechtsklick auf eine Karte hängt das Blatt an eine andere Rolle, etwa Übungsaufgaben, die im Ordner der Probeklausuren liegen. Der Ordner bleibt, wie er ist; die Zuordnung steht in .cairn/state.json.'
  },
  {
    title: 'Beim Schreiben ruhen die Kürzel',
    text: 'Solange der Zeiger in einem Feld steht, greifen nur Modul öffnen, neu einlesen, schließen sowie F1 und F11. Alles andere gehört dem Text.'
  },
  {
    title: 'Spalten anpassen',
    text: 'Die Trennlinien zwischen den Spalten lassen sich ziehen. Ein Doppelklick stellt die Ausgangsbreite wieder her.'
  },
  {
    title: 'Zuletzt benutzt',
    text: 'Auf dem Startbildschirm entfernt ein Rechtsklick auf eine Karte den Ordner aus der Liste.'
  },
  {
    title: 'Der Ordner bleibt die Wahrheit',
    text: 'Cairn schreibt nur nach <Modul>/.cairn/state.json. Merkliste, Merkblatt und Merkstellen liegen dort — löschst du die Datei, bleibt der Ordner vollständig.'
  }
]

export default function HelpSheet({ onClose }: { onClose: () => void }): ReactNode {
  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [onClose])

  return (
    <div className="help-backdrop" onClick={onClose}>
      <div
        className="help-sheet card-surface"
        role="dialog"
        aria-label="Tastenkürzel und Kniffe"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="help-header">
          <Keyboard size={18} strokeWidth={1.8} aria-hidden />
          <h2>Tastenkürzel und Kniffe</h2>
          <button className="icon-button" title="Schließen (Esc)" onClick={onClose}>
            <X size={15} strokeWidth={2} aria-hidden />
          </button>
        </header>

        <div className="help-body">
          <div className="help-columns">
            {groups.map((group) => (
              <section key={group} className="help-group">
                <h3>{group}</h3>
                <dl>
                  {bindings
                    .filter((binding) => binding.group === group)
                    .map((binding) => (
                      <div key={`${group}-${binding.label}`} className="help-row">
                        <dt className="mono">
                          {shortcutLabel(binding)}
                          {binding.alternate ? (
                            <span className="text-tertiary"> · {shortcutLabel(binding.alternate)}</span>
                          ) : null}
                        </dt>
                        <dd>{binding.label}</dd>
                      </div>
                    ))}
                </dl>
              </section>
            ))}

            <section className="help-group">
              <h3>Im Lesemodus</h3>
              <dl>
                {readerKeys.map((entry) => (
                  <div key={entry.keys} className="help-row">
                    <dt className="mono">{entry.keys}</dt>
                    <dd>{entry.label}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>

          <section className="help-tricks">
            <h3>Kniffe</h3>
            {tricks.map((trick) => (
              <div key={trick.title} className="help-trick">
                <div className="help-trick-title">{trick.title}</div>
                <div className="help-trick-text text-secondary">{trick.text}</div>
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  )
}
