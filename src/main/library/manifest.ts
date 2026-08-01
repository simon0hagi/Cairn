//
//  manifest.ts
//  Cairn
//
//  Liest `<Modul>/.cairn/module.json`. Fehlende Datei, kaputtes JSON und
//  unbekannte Felder ergeben `undefined` — nie einen Fehler nach oben. Jedes
//  Feld wird einzeln nachsichtig gelesen: ein kaputter Klausurtermin soll die
//  Rollenkorrekturen nicht mitreißen.
//

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  manifestDirectoryName,
  manifestFileName,
  type ExamPart,
  type ModuleManifest
} from '@shared/manifest'
import { isRole, type Role } from '@shared/role'

export function manifestPath(modulePath: string): string {
  return join(modulePath, manifestDirectoryName, manifestFileName)
}

export async function loadManifest(modulePath: string): Promise<ModuleManifest | undefined> {
  let raw: unknown
  try {
    raw = JSON.parse(await readFile(manifestPath(modulePath), 'utf8'))
  } catch {
    return undefined
  }
  if (typeof raw !== 'object' || raw === null) return undefined
  const source = raw as Record<string, unknown>

  const manifest: ModuleManifest = { examParts: [], roleOverrides: {} }

  const displayName = pickString(source, 'displayName', 'display_name')
  if (displayName) manifest.displayName = displayName

  const examTitle = pickString(source, 'examTitle', 'exam_title')
  if (examTitle) manifest.examTitle = examTitle

  const examDate = parseDate(pickString(source, 'examDate', 'exam_date'))
  if (examDate !== undefined) manifest.examDate = examDate

  manifest.examParts = parseParts(pick(source, 'examParts', 'exam_parts'))
  manifest.roleOverrides = parseOverrides(pick(source, 'roleOverrides', 'role_overrides'))

  return manifest
}

function pick(source: Record<string, unknown>, camel: string, snake: string): unknown {
  return source[camel] ?? source[snake]
}

function pickString(source: Record<string, unknown>, camel: string, snake: string): string | undefined {
  const value = pick(source, camel, snake)
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function parseParts(value: unknown): ExamPart[] {
  if (!Array.isArray(value)) return []
  const parts: ExamPart[] = []
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) continue
    const entry = raw as Record<string, unknown>
    const id = entry.id
    const name = entry.name
    if (typeof id !== 'string' || typeof name !== 'string') continue
    const part: ExamPart = { id, name }
    if (typeof entry.weight === 'number') part.weight = entry.weight
    parts.push(part)
  }
  return parts
}

/// Unbekannte Rollennamen werden übergangen, nicht als Fehler gemeldet. Die
/// Schlüssel sind modulrelative Pfade und bleiben unangetastet.
function parseOverrides(value: unknown): Record<string, Role> {
  if (typeof value !== 'object' || value === null) return {}
  const result: Record<string, Role> = {}
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw === 'string' && isRole(raw)) result[key] = raw
  }
  return result
}

/// Geschrieben wird das reine Datum (`2026-02-15`), gelesen wird auch ein
/// vollständiger Zeitstempel. Ein reines Datum meint lokale Mitternacht —
/// sonst würde die Klausur je nach Zeitzone einen Tag verrutschen.
export function parseDate(text: string | undefined): number | undefined {
  if (!text) return undefined
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (dateOnly) {
    const value = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    return Number.isNaN(value.getTime()) ? undefined : value.getTime()
  }
  const parsed = Date.parse(text)
  return Number.isNaN(parsed) ? undefined : parsed
}
