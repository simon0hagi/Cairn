//
//  manifest.ts
//  Cairn
//
//  Das optionale Manifest `<Modul>/.cairn/module.json`. Es trägt nach, was aus
//  dem Ordner allein nicht ablesbar ist — Klausurtermin, Aufbau der Klausur,
//  händisch korrigierte Rollen. Ein Modul ohne `.cairn/` bleibt vollwertig.
//

import type { Role } from './role'

/// Ein Teil der Klausur — „A: Rechnerarchitekturen (ITIV)", 40 % der Punkte.
export interface ExamPart {
  id: string
  name: string
  weight?: number
}

export interface ModuleManifest {
  displayName?: string
  examTitle?: string
  /// Millisekunden seit 1970, lokale Mitternacht des genannten Tages.
  examDate?: number
  examParts: ExamPart[]
  roleOverrides: Record<string, Role>
}

export const manifestDirectoryName = '.cairn'
export const manifestFileName = 'module.json'

/// Ordner für Ausschnitte, die an Cowork gehen. Er liegt unter `.cairn/`,
/// damit die Regel bleibt: geschrieben wird nur dort.
export const snapshotDirectoryName = 'schnappschuesse'
