//
//  state.ts
//  Cairn
//
//  Liest und schreibt `<Modul>/.cairn/state.json`. Beim Lesen wird jedes Feld
//  einzeln nachsichtig geprüft: eine kaputte Merkstelle soll die Aufgabenliste
//  nicht mitreißen. Geschrieben wird über eine Nebendatei und einen Rename —
//  ein abgebrochener Schreibvorgang darf die Merkliste nicht zerreißen.
//

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { manifestDirectoryName } from '@shared/manifest'
import { isRole, type Role } from '@shared/role'
import {
  emptyModuleState,
  pruned,
  stateFileName,
  type DocumentState,
  type Mark,
  type ModuleState,
  type TodoTask
} from '@shared/state'

export function statePath(modulePath: string): string {
  return join(modulePath, manifestDirectoryName, stateFileName)
}

export async function loadState(modulePath: string): Promise<ModuleState> {
  let raw: unknown
  try {
    raw = JSON.parse(await readFile(statePath(modulePath), 'utf8'))
  } catch {
    return emptyModuleState()
  }
  if (typeof raw !== 'object' || raw === null) return emptyModuleState()
  const source = raw as Record<string, unknown>

  const state = emptyModuleState()
  if (typeof source.referenceDocument === 'string' && source.referenceDocument.length > 0) {
    state.referenceDocument = source.referenceDocument
  }

  const overrides = parseRoleOverrides(source.roleOverrides)
  if (Object.keys(overrides).length > 0) state.roleOverrides = overrides

  const documents = source.documents
  if (typeof documents === 'object' && documents !== null) {
    for (const [id, value] of Object.entries(documents as Record<string, unknown>)) {
      const entry = parseDocument(value)
      if (entry) state.documents[id] = entry
    }
  }
  return state
}

export async function saveState(modulePath: string, state: ModuleState): Promise<void> {
  const target = statePath(modulePath)
  const body = `${JSON.stringify(pruned(state), sortedKeys, 2)}\n`
  await mkdir(join(modulePath, manifestDirectoryName), { recursive: true })
  const scratch = `${target}.tmp`
  await writeFile(scratch, body, 'utf8')
  await rename(scratch, target)
}

/// Schlüssel sortiert schreiben, damit zwei Läufe dieselbe Datei ergeben und
/// die Versionsverwaltung im Modulordner keine Scheinänderungen sieht.
function sortedKeys(_key: string, value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value
  const entries = Object.entries(value as Record<string, unknown>).sort(([lhs], [rhs]) =>
    lhs < rhs ? -1 : lhs > rhs ? 1 : 0
  )
  return Object.fromEntries(entries)
}

/// Unbekannte Rollennamen fallen still heraus — eine ältere oder von Hand
/// bearbeitete Datei soll die Merkliste nicht mitreißen.
function parseRoleOverrides(value: unknown): Record<string, Role> {
  if (typeof value !== 'object' || value === null) return {}
  const result: Record<string, Role> = {}
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (id.length > 0 && typeof raw === 'string' && isRole(raw)) result[id] = raw
  }
  return result
}

function parseDocument(value: unknown): DocumentState | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const source = value as Record<string, unknown>
  const entry: DocumentState = {}

  if (source.flagged === true) entry.flagged = true
  if (typeof source.doneAt === 'number' && Number.isFinite(source.doneAt) && source.doneAt > 0) {
    entry.doneAt = source.doneAt
  }
  if (typeof source.note === 'string' && source.note.trim().length > 0) entry.note = source.note

  if (Array.isArray(source.tasks)) {
    const tasks: TodoTask[] = []
    for (const raw of source.tasks) {
      const task = parseTask(raw)
      if (task) tasks.push(task)
    }
    if (tasks.length > 0) entry.tasks = tasks
  }

  const mark = parseMark(source.mark)
  if (mark) entry.mark = mark

  return entry
}

function parseTask(value: unknown): TodoTask | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const source = value as Record<string, unknown>
  if (typeof source.text !== 'string' || source.text.trim().length === 0) return undefined
  return {
    id: typeof source.id === 'string' && source.id.length > 0 ? source.id : randomId(),
    text: source.text,
    done: source.done === true,
    createdAt: typeof source.createdAt === 'number' ? source.createdAt : 0
  }
}

function parseMark(value: unknown): Mark | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const source = value as Record<string, unknown>
  if (typeof source.facet !== 'string' || source.facet.length === 0) return undefined
  const page = typeof source.page === 'number' && source.page >= 0 ? Math.floor(source.page) : 0

  const mark: Mark = { facet: source.facet, page }
  const rect = source.rect
  if (typeof rect === 'object' && rect !== null) {
    const box = rect as Record<string, unknown>
    const values = [box.x, box.y, box.width, box.height]
    if (values.every((entry) => typeof entry === 'number' && Number.isFinite(entry))) {
      mark.rect = {
        x: box.x as number,
        y: box.y as number,
        width: box.width as number,
        height: box.height as number
      }
    }
  }
  return mark
}

function randomId(): string {
  return Math.random().toString(36).slice(2, 10)
}
