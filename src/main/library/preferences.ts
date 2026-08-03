//
//  preferences.ts
//  Cairn
//
//  Cairn merkt sich hier nur, was nicht zum Modul gehört: welche Ordner
//  zuletzt offen waren und welche Tastenkürzel der Nutzer umgelegt hat. Alles
//  andere steht im Modulordner selbst. Abgelegt wird in
//  `%APPDATA%/Cairn/preferences.json`.
//

import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { parseChordMap, type Chord } from '@shared/shortcuts'

export const recentLimit = 10

interface Preferences {
  recentModules: string[]
  /// Nur die abweichenden Kürzel; was hier fehlt, gilt wie ausgeliefert.
  shortcuts: Record<string, Chord>
}

let cache: Preferences | undefined

function file(): string {
  return join(app.getPath('userData'), 'preferences.json')
}

function read(): Preferences {
  if (cache) return cache
  try {
    const raw = JSON.parse(readFileSync(file(), 'utf8')) as Record<string, unknown>
    const paths = Array.isArray(raw.recentModules)
      ? (raw.recentModules as unknown[]).filter((p): p is string => typeof p === 'string')
      : []
    cache = { recentModules: paths, shortcuts: parseChordMap(raw.shortcuts) }
  } catch {
    cache = { recentModules: [], shortcuts: {} }
  }
  return cache
}

function write(next: Preferences): void {
  cache = next
  try {
    mkdirSync(dirname(file()), { recursive: true })
    writeFileSync(file(), `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  } catch {
    // Lässt sich die Einstellungsdatei nicht schreiben, bleibt die App
    // vollständig benutzbar — nur die Liste überlebt den Neustart nicht.
  }
}

function isReadableDirectory(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory()
  } catch {
    return false
  }
}

/// Zuletzt geöffnete Modulordner, neuester zuerst. Ordner, die es nicht mehr
/// gibt, fallen beim Lesen still heraus.
export function recentModules(): string[] {
  return read().recentModules.filter(isReadableDirectory)
}

/// Setzt den Ordner an die Spitze der Liste, ohne Dubletten zu erzeugen.
export function rememberModule(path: string): void {
  const target = resolve(path)
  const list = [target, ...recentModules().filter((entry) => resolve(entry) !== target)]
  write({ ...read(), recentModules: list.slice(0, recentLimit) })
}

export function forgetModule(path: string): void {
  const target = resolve(path)
  write({ ...read(), recentModules: recentModules().filter((entry) => resolve(entry) !== target) })
}

export function clearRecentModules(): void {
  write({ ...read(), recentModules: [] })
}

/// Die umgelegten Tastenkürzel. Die Zuordnung Handlung → Taste kennt nur das
/// Fenster; hier wird sie bloß aufbewahrt.
export function shortcutOverrides(): Record<string, Chord> {
  return read().shortcuts
}

export function saveShortcutOverrides(overrides: Record<string, Chord>): void {
  write({ ...read(), shortcuts: parseChordMap(overrides) })
}
