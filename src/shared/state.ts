//
//  state.ts
//  Cairn
//
//  Der Zustand, den der Nutzer selbst anlegt: was noch zu tun ist, welches
//  Blatt als Merkblatt gilt, wo darauf die gemerkte Stelle liegt und welche
//  Blätter von Hand einer anderen Rolle zugeschlagen wurden.
//
//  Das ist die einzige Stelle, an der Cairn in den Modulordner schreibt —
//  ausschließlich nach `<Modul>/.cairn/state.json`. Der Ordner bleibt die
//  Wahrheit: löscht man die Datei, fehlt nur die eigene Merkliste.
//

import type { Role } from './role'

export const stateFileName = 'state.json'
export const stateVersion = 1

/// Eine offene Aufgabe auf einem Blatt — „Aufgabe 3b", „Teil c neu rechnen".
export interface TodoTask {
  id: string
  text: string
  done: boolean
  /// Millisekunden seit 1970; hält die Reihenfolge stabil.
  createdAt: number
}

/// Eine gemerkte Stelle: Seite und, wenn gezogen, der Bereich darauf.
export interface Mark {
  /// Modulrelativer Pfad der Facette, auf die sich die Stelle bezieht.
  facet: string
  /// Nullbasierte Seitenzahl.
  page: number
  /// Bereich in Anteilen der Seite (0…1), Ursprung links oben. Fehlt, wenn die
  /// ganze Seite gemeint ist.
  rect?: { x: number; y: number; width: number; height: number }
}

export interface DocumentState {
  /// Vorgemerkt: das Blatt soll noch bearbeitet werden.
  flagged?: boolean
  /// Erledigt am — Millisekunden seit 1970. Ein Datum statt eines Hakens:
  /// wann man ein Blatt geschafft hat, ist der Teil, den man später sucht.
  doneAt?: number
  /// Kurze Notiz zum Vorhaben.
  note?: string
  tasks?: TodoTask[]
  mark?: Mark
}

export interface ModuleState {
  version: number
  /// Kennung des Dokuments, das als Merkblatt dieses Moduls gilt.
  referenceDocument?: string
  /// Von Hand umgehängte Blätter: Dokumentkennung → Rolle. Der Ordnername ist
  /// nur der Default; hier steht, was der Nutzer korrigiert hat.
  roleOverrides?: Record<string, Role>
  documents: Record<string, DocumentState>
}

export function emptyModuleState(): ModuleState {
  return { version: stateVersion, documents: {} }
}

export function documentState(state: ModuleState, id: string): DocumentState {
  return state.documents[id] ?? {}
}

export function openTaskCount(entry: DocumentState): number {
  return entry.tasks?.filter((task) => !task.done).length ?? 0
}

/// Wahr, wenn das Blatt als erledigt gilt.
export function isDone(entry: DocumentState): boolean {
  return entry.doneAt !== undefined
}

/// Wahr, wenn zu diesem Dokument überhaupt etwas gemerkt ist.
export function hasNotes(entry: DocumentState): boolean {
  return (
    entry.flagged === true ||
    isDone(entry) ||
    (entry.note?.trim().length ?? 0) > 0 ||
    (entry.tasks?.length ?? 0) > 0 ||
    entry.mark !== undefined
  )
}

/// Wahr, wenn das Dokument in der Merkliste erscheinen soll. Erledigtes fällt
/// heraus, ohne dass die Vormerkung verloren geht: hebt man das Erledigt
/// wieder auf, steht das Blatt wieder auf der Liste.
export function isPending(entry: DocumentState): boolean {
  if (isDone(entry)) return false
  return entry.flagged === true || openTaskCount(entry) > 0
}

/// Wahr, wenn es eine Merkliste zu zeigen gibt. Eine Merkstelle zählt nicht —
/// sie sitzt auf der Seite, nicht in der Liste.
export function hasTodo(entry: DocumentState): boolean {
  return (
    entry.flagged === true || (entry.note?.trim().length ?? 0) > 0 || (entry.tasks?.length ?? 0) > 0
  )
}

/// Leere Einträge fallen beim Schreiben heraus, damit die Datei nicht mit
/// Karteileichen zuwächst.
export function pruned(state: ModuleState): ModuleState {
  const documents: Record<string, DocumentState> = {}
  for (const [id, entry] of Object.entries(state.documents)) {
    const tasks = entry.tasks?.filter((task) => task.text.trim().length > 0) ?? []
    const note = entry.note?.trim() ?? ''
    const next: DocumentState = {}
    if (entry.flagged) next.flagged = true
    if (entry.doneAt !== undefined) next.doneAt = entry.doneAt
    if (note.length > 0) next.note = note
    if (tasks.length > 0) next.tasks = tasks
    if (entry.mark) next.mark = entry.mark
    if (hasNotes(next)) documents[id] = next
  }
  const result: ModuleState = { version: stateVersion, documents }
  if (state.referenceDocument) result.referenceDocument = state.referenceDocument
  const overrides = state.roleOverrides ?? {}
  if (Object.keys(overrides).length > 0) result.roleOverrides = overrides
  return result
}
