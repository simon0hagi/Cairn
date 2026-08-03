//
//  HelpSheet.tsx
//  Cairn
//
//  Die Übersicht über Tastenkürzel und Kniffe. Die Kürzel kommen aus derselben
//  Tabelle, die sie auch auslöst — was hier steht, gilt.
//
//  Hier wird auch umgelegt: ein Klick auf die Taste, dann den neuen Griff
//  drücken. In Cairn tippt man selten, deshalb ist auch ein einzelner
//  Buchstabe zulässig; solange der Zeiger in einem Feld steht, ruhen die
//  Kürzel ohnehin.
//

import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'

import { chordLabel, type Chord } from '@shared/shortcuts'

import {
  assignShortcut,
  chordFor,
  chordProblem,
  defaultBindings,
  hasReassignedShortcuts,
  isReassigned,
  resetShortcuts,
  setShortcutCapture,
  shortcutLabel,
  shortcutRevision,
  subscribeShortcuts,
  type Binding,
  type ShortcutGroup
} from '../shortcuts'
import { Keyboard, RefreshCw, X } from './icons'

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
    title: 'Kürzel umlegen',
    text: 'Ein Klick auf die Taste in dieser Liste nimmt den nächsten Griff auf. Einzelne Buchstaben sind erlaubt — in Cairn tippt man nur in Notizen und Feldern, und dort ruhen die Kürzel. Der Pfeil daneben stellt das ausgelieferte wieder her.'
  },
  {
    title: 'Zoomen wie überall',
    text: 'Strg und Mausrad oder die Kneifgeste auf dem Touchpad vergrößern das PDF. Der Punkt unter dem Zeiger bleibt liegen; die Prozentanzeige unten rechts setzt zurück.'
  },
  {
    title: 'Merkstelle ziehen',
    text: 'Strg+Umschalt+E schaltet das Setzen ein, dann ziehst du auf der Seite ein Rechteck. Ein Klick ohne Ziehen merkt die ganze Seite.'
  },
  {
    title: 'Erledigt statt vorgemerkt',
    text: 'Strg+Umschalt+D hakt ein Blatt ab. Es verlässt die Merkliste, ohne dass die Vormerkung verloren geht — hebst du das Erledigt auf, steht es wieder da. In der Seitenleiste sammelt „Erledigt" alles Geschaffte samt Anteil am Modul.'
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
    text: 'Solange der Zeiger in einem Feld steht, greifen nur Modul öffnen, neu einlesen, schließen sowie F1 und F11 — und auch die nur mit Zusatztaste. Alles andere gehört dem Text.'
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
    text: 'Cairn schreibt nur nach <Modul>/.cairn/. Merkliste, Merkblatt, Merkstellen und Ausschnitte liegen dort — löschst du sie, bleibt der Ordner vollständig.'
  }
]

export default function HelpSheet({ onClose }: { onClose: () => void }): ReactNode {
  useSyncExternalStore(subscribeShortcuts, shortcutRevision)

  /// Kennung der Handlung, deren Taste gerade aufgenommen wird.
  const [recording, setRecording] = useState<string | undefined>(undefined)
  const [problem, setProblem] = useState<string | undefined>(undefined)

  const stopRecording = useCallback(() => {
    setRecording(undefined)
    setShortcutCapture(false)
  }, [])

  const startRecording = useCallback((id: string) => {
    setProblem(undefined)
    setRecording(id)
    setShortcutCapture(true)
  }, [])

  // Beim Aufnehmen gehört jeder Anschlag der Übersicht.
  useEffect(() => {
    if (!recording) return
    const handler = (event: KeyboardEvent): void => {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') {
        stopRecording()
        return
      }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return

      const chord: Chord = { key: event.key.toLowerCase() }
      if (event.ctrlKey) chord.ctrl = true
      if (event.shiftKey) chord.shift = true
      if (event.altKey) chord.alt = true

      const reason = chordProblem(recording, chord)
      if (reason) {
        setProblem(`${chordLabel(chord)}: ${reason}`)
        return
      }
      assignShortcut(recording, chord)
      stopRecording()
    }
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [recording, stopRecording])

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || recording) return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [onClose, recording])

  // Bleibt die Übersicht offen und wird geschlossen, darf keine Aufnahme
  // hängen bleiben — sonst löste danach kein Kürzel mehr aus.
  useEffect(() => () => setShortcutCapture(false), [])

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
          {hasReassignedShortcuts() ? (
            <button
              className="button is-link help-reset"
              title="Alle Kürzel auf die ausgelieferten zurücksetzen"
              onClick={() => {
                stopRecording()
                setProblem(undefined)
                resetShortcuts()
              }}
            >
              Kürzel zurücksetzen
            </button>
          ) : null}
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
                  {defaultBindings
                    .filter((binding) => binding.group === group)
                    .map((binding) => (
                      <ShortcutRow
                        key={binding.id}
                        binding={binding}
                        isRecording={recording === binding.id}
                        onRecord={() => startRecording(binding.id)}
                        onReset={() => assignShortcut(binding.id, undefined)}
                      />
                    ))}
                </dl>
              </section>
            ))}

            <section className="help-group">
              <h3>Im Lesemodus</h3>
              <dl>
                {readerKeys.map((entry) => (
                  <div key={entry.keys} className="help-row">
                    <dt className="mono help-key is-fixed">{entry.keys}</dt>
                    <dd>{entry.label}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>

          {problem ? <div className="help-problem">{problem}</div> : null}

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

/// Eine Zeile der Übersicht. Die Taste ist ein Knopf: ein Klick nimmt den
/// nächsten Griff auf.
function ShortcutRow({
  binding,
  isRecording,
  onRecord,
  onReset
}: {
  binding: Binding
  isRecording: boolean
  onRecord: () => void
  onReset: () => void
}): ReactNode {
  const moved = isReassigned(binding)

  return (
    <div className="help-row">
      <dt>
        <button
          className={`mono help-key${isRecording ? ' is-recording' : ''}`}
          title={isRecording ? 'Neuen Griff drücken, Esc bricht ab' : 'Kürzel umlegen'}
          onClick={onRecord}
        >
          {isRecording ? 'Taste drücken' : shortcutLabel(chordFor(binding))}
          {!isRecording && !moved && binding.alternate ? (
            <span className="text-tertiary"> · {shortcutLabel(binding.alternate)}</span>
          ) : null}
        </button>
        {moved ? (
          <button
            className="icon-button help-key-reset"
            title={`Zurück auf ${shortcutLabel(binding)}`}
            onClick={onReset}
          >
            <RefreshCw size={11} strokeWidth={2} aria-hidden />
          </button>
        ) : null}
      </dt>
      <dd>{binding.label}</dd>
    </div>
  )
}
