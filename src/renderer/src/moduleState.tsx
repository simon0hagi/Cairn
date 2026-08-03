//
//  moduleState.tsx
//  Cairn
//
//  Merkliste, Merkblatt und Merkstelle des offenen Moduls. Der Zustand liegt
//  im Fenster und wird gebündelt nach `<Modul>/.cairn/state.json` geschrieben:
//  jedes Häkchen sofort zu speichern hieße, bei jedem Tastendruck in einer
//  Notiz die Platte anzufassen.
//

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'

import type { Role } from '@shared/role'
import {
  documentState,
  emptyModuleState,
  type DocumentState,
  type Mark,
  type ModuleState,
  type TodoTask
} from '@shared/state'

/// Verzögerung, bis Änderungen auf die Platte gehen. Lang genug, dass Tippen in
/// einer Notiz nicht jeden Anschlag schreibt, kurz genug, dass ein Absturz
/// nichts Nennenswertes kostet.
const writeDelay = 600

export interface ModuleStateStore {
  state: ModuleState
  isLoaded: boolean
  errorMessage?: string

  entry(documentId: string): DocumentState
  setFlagged(documentId: string, flagged: boolean): void
  toggleFlagged(documentId: string): void
  /// Blatt als erledigt merken oder das wieder aufheben.
  toggleDone(documentId: string): void
  setNote(documentId: string, note: string): void
  addTask(documentId: string, text: string): void
  setTaskDone(documentId: string, taskId: string, done: boolean): void
  setTaskText(documentId: string, taskId: string, text: string): void
  removeTask(documentId: string, taskId: string): void
  setMark(documentId: string, mark: Mark | undefined): void
  setReferenceDocument(documentId: string | undefined): void
  /// Hängt ein Blatt an eine andere Rolle. `undefined` stellt die Rolle
  /// wieder her, die der Scanner aus dem Ordner gelesen hat.
  setRoleOverride(documentId: string, role: Role | undefined): void
  dismissError(): void
}

const ModuleStateContext = createContext<ModuleStateStore | undefined>(undefined)

export function useModuleState(): ModuleStateStore {
  const store = useContext(ModuleStateContext)
  if (!store) throw new Error('ModuleStateProvider fehlt.')
  return store
}

export function ModuleStateProvider({
  modulePath,
  children
}: {
  modulePath: string
  children: ReactNode
}): ReactNode {
  const [state, setState] = useState<ModuleState>(emptyModuleState)
  const [isLoaded, setLoaded] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | undefined>(undefined)

  const pending = useRef<number | undefined>(undefined)
  const latest = useRef<ModuleState>(state)
  latest.current = state

  useEffect(() => {
    let current = true
    setLoaded(false)
    void window.cairn.loadState(modulePath).then((loaded) => {
      if (!current) return
      setState(loaded)
      setLoaded(true)
    })
    return () => {
      current = false
    }
  }, [modulePath])

  const flush = useCallback(async (): Promise<void> => {
    pending.current = undefined
    const failure = await window.cairn.saveState(modulePath, latest.current)
    if (failure) setErrorMessage(`Merkliste nicht gespeichert: ${failure}`)
  }, [modulePath])

  const schedule = useCallback(() => {
    if (pending.current !== undefined) window.clearTimeout(pending.current)
    pending.current = window.setTimeout(() => void flush(), writeDelay)
  }, [flush])

  // Beim Schließen des Moduls und beim Beenden nicht auf den Zeitgeber warten.
  useEffect(() => {
    const onUnload = (): void => {
      if (pending.current !== undefined) void flush()
    }
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      if (pending.current !== undefined) {
        window.clearTimeout(pending.current)
        void flush()
      }
    }
  }, [flush])

  /// Ändert genau einen Dokumenteintrag und stößt das Speichern an.
  const change = useCallback(
    (documentId: string, update: (entry: DocumentState) => DocumentState): void => {
      setState((previous) => {
        const next: ModuleState = {
          ...previous,
          documents: { ...previous.documents, [documentId]: update(previous.documents[documentId] ?? {}) }
        }
        latest.current = next
        return next
      })
      schedule()
    },
    [schedule]
  )

  const store = useMemo<ModuleStateStore>(() => {
    return {
      state,
      isLoaded,
      errorMessage,

      entry: (documentId) => documentState(state, documentId),

      setFlagged: (documentId, flagged) => change(documentId, (entry) => ({ ...entry, flagged })),

      toggleFlagged: (documentId) =>
        change(documentId, (entry) => ({ ...entry, flagged: entry.flagged !== true })),

      toggleDone: (documentId) =>
        change(documentId, (entry) => {
          const next = { ...entry }
          if (next.doneAt === undefined) next.doneAt = Date.now()
          else delete next.doneAt
          return next
        }),

      setNote: (documentId, note) => change(documentId, (entry) => ({ ...entry, note })),

      addTask: (documentId, text) =>
        change(documentId, (entry) => {
          const trimmed = text.trim()
          if (trimmed.length === 0) return entry
          const task: TodoTask = {
            id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
            text: trimmed,
            done: false,
            createdAt: Date.now()
          }
          return { ...entry, tasks: [...(entry.tasks ?? []), task] }
        }),

      setTaskDone: (documentId, taskId, done) =>
        change(documentId, (entry) => ({
          ...entry,
          tasks: (entry.tasks ?? []).map((task) => (task.id === taskId ? { ...task, done } : task))
        })),

      setTaskText: (documentId, taskId, text) =>
        change(documentId, (entry) => ({
          ...entry,
          tasks: (entry.tasks ?? []).map((task) => (task.id === taskId ? { ...task, text } : task))
        })),

      removeTask: (documentId, taskId) =>
        change(documentId, (entry) => ({
          ...entry,
          tasks: (entry.tasks ?? []).filter((task) => task.id !== taskId)
        })),

      setMark: (documentId, mark) =>
        change(documentId, (entry) => {
          const next = { ...entry }
          if (mark) next.mark = mark
          else delete next.mark
          return next
        }),

      setReferenceDocument: (documentId) => {
        setState((previous) => {
          const next: ModuleState = { ...previous }
          if (documentId) next.referenceDocument = documentId
          else delete next.referenceDocument
          latest.current = next
          return next
        })
        schedule()
      },

      setRoleOverride: (documentId, role) => {
        setState((previous) => {
          const overrides = { ...(previous.roleOverrides ?? {}) }
          if (role) overrides[documentId] = role
          else delete overrides[documentId]
          const next: ModuleState = { ...previous }
          if (Object.keys(overrides).length > 0) next.roleOverrides = overrides
          else delete next.roleOverrides
          latest.current = next
          return next
        })
        schedule()
      },

      dismissError: () => setErrorMessage(undefined)
    }
  }, [state, isLoaded, errorMessage, change, schedule])

  return <ModuleStateContext.Provider value={store}>{children}</ModuleStateContext.Provider>
}
