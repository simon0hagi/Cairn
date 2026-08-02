//
//  TodoPanel.tsx
//  Cairn
//
//  Die Merkliste eines Blattes: die Vormerkung selbst, eine kurze Notiz und
//  die einzelnen Aufgaben, die noch offen sind.
//
//  Die Liste ist bewusst frei beschriftbar. Cairn liest keine Aufgabennummern
//  aus dem PDF — was eine Aufgabe ist, weiß nur der Nutzer.
//
//  Jede Aufgabe lässt sich an Claude Cowork übergeben. Cairn baut daraus einen
//  Prompt samt Modul, Blatt und Dateinamen; erklärt wird dort, nicht hier.
//

import { useState, type ReactNode } from 'react'

import type { StudyDocument } from '@shared/document'
import { openTaskCount, type DocumentState } from '@shared/state'

import { useModuleState } from '../moduleState'
import { useStore } from '../store'
import { taskPrompt } from '../text/coworkPrompt'
import { Camera, Flag, Sparkles, X } from './icons'

export default function TodoPanel({
  documentId,
  entry,
  document,
  modulePath,
  canCapture,
  onCapture
}: {
  documentId: string
  entry: DocumentState
  document: StudyDocument
  modulePath: string
  /// Ein Ausschnitt braucht eine PDF-Fläche.
  canCapture: boolean
  /// Beginnt das Ziehen eines Ausschnitts; ohne Aufgabe gilt er dem Blatt.
  onCapture: (task?: string) => void
}): ReactNode {
  const state = useModuleState()
  const store = useStore()
  const [draft, setDraft] = useState('')
  const tasks = entry.tasks ?? []
  const open = openTaskCount(entry)

  const submit = (): void => {
    state.addTask(documentId, draft)
    setDraft('')
  }

  const toCowork = (task?: string): void => {
    const moduleName = store.module?.name ?? ''
    void store.openInCowork(taskPrompt({ moduleName, modulePath, document, entry, task }))
  }

  return (
    <section className="todo-panel" aria-label="Merkliste">
      <div className="todo-head">
        <button
          className={`todo-flag${entry.flagged ? ' is-on' : ''}`}
          title={entry.flagged ? 'Vormerkung aufheben (Strg+D)' : 'Blatt vormerken (Strg+D)'}
          onClick={() => state.toggleFlagged(documentId)}
        >
          <Flag size={13} strokeWidth={2} aria-hidden />
          {entry.flagged ? 'Vorgemerkt' : 'Vormerken'}
        </button>

        <input
          className="field todo-note"
          type="text"
          placeholder="Kurze Notiz"
          value={entry.note ?? ''}
          onChange={(event) => state.setNote(documentId, event.target.value)}
        />

        {tasks.length > 0 ? (
          <span className="todo-count text-secondary">
            {open === 0 ? 'alles erledigt' : open === 1 ? '1 offen' : `${open} offen`}
          </span>
        ) : null}

        <button
          className="todo-cowork"
          title="Das ganze Blatt in Claude Cowork erklären lassen"
          onClick={() => toCowork()}
        >
          <Sparkles size={13} strokeWidth={2} aria-hidden />
          Cowork
        </button>

        <button
          className="icon-button"
          title="Ausschnitt an Cowork (Strg+Umschalt+A)"
          disabled={!canCapture}
          onClick={() => onCapture()}
        >
          <Camera size={13} strokeWidth={2} aria-hidden />
        </button>
      </div>

      {tasks.length > 0 ? (
        <ul className="todo-list">
          {tasks.map((task) => (
            <li key={task.id} className={`todo-item${task.done ? ' is-done' : ''}`}>
              <label className="todo-item-label">
                <input
                  type="checkbox"
                  checked={task.done}
                  onChange={(event) => state.setTaskDone(documentId, task.id, event.target.checked)}
                />
                <input
                  className="todo-item-text"
                  type="text"
                  value={task.text}
                  onChange={(event) => state.setTaskText(documentId, task.id, event.target.value)}
                />
              </label>
              <button
                className="icon-button todo-item-action"
                title={`„${task.text}“ in Claude Cowork erklären lassen`}
                onClick={() => toCowork(task.text)}
              >
                <Sparkles size={12} strokeWidth={2} aria-hidden />
              </button>
              <button
                className="icon-button todo-item-action"
                title={`Ausschnitt zu „${task.text}“ an Cowork`}
                disabled={!canCapture}
                onClick={() => onCapture(task.text)}
              >
                <Camera size={12} strokeWidth={2} aria-hidden />
              </button>
              <button
                className="icon-button todo-item-action"
                title="Aufgabe entfernen"
                onClick={() => state.removeTask(documentId, task.id)}
              >
                <X size={12} strokeWidth={2} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <input
        className="field todo-add"
        type="text"
        placeholder="Aufgabe hinzufügen, etwa „Aufgabe 3b“"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          submit()
        }}
        onBlur={submit}
      />
    </section>
  )
}
