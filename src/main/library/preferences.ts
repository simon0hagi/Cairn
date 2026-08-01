//
//  preferences.ts
//  Cairn
//
//  Cairn merkt sich nur, welche Ordner zuletzt offen waren. Alles andere steht
//  im Modulordner selbst. Abgelegt wird in `%APPDATA%/Cairn/preferences.json`.
//

import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export const recentLimit = 10

interface Preferences {
  recentModules: string[]
}

let cache: Preferences | undefined

function file(): string {
  return join(app.getPath('userData'), 'preferences.json')
}

function read(): Preferences {
  if (cache) return cache
  try {
    const raw = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Preferences>
    const paths = Array.isArray(raw.recentModules) ? raw.recentModules.filter((p) => typeof p === 'string') : []
    cache = { recentModules: paths }
  } catch {
    cache = { recentModules: [] }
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
  write({ recentModules: list.slice(0, recentLimit) })
}

export function forgetModule(path: string): void {
  const target = resolve(path)
  write({ recentModules: recentModules().filter((entry) => resolve(entry) !== target) })
}

export function clearRecentModules(): void {
  write({ recentModules: [] })
}
