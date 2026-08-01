//
//  roleClassifier.ts
//  Cairn
//
//  Ordnernamen sind nur Defaults. Der Klassifikator prüft erst die Datei selbst
//  und dann den Pfad von innen nach außen — `Prüfungsvorbereitung/` ist ein
//  Behälter, die Rolle tragen seine Kinder.
//

import type { Role } from '@shared/role'
import { normalized } from './germanText'
import { studyDay } from './titleFormatter'

/// `directoryComponents` sind die modulrelativen Ordnernamen, äußerster zuerst.
export function classifyRole(fileName: string, directoryComponents: string[]): Role {
  const direct = fileRole(fileName)
  if (direct) return direct
  for (let index = directoryComponents.length - 1; index >= 0; index -= 1) {
    const role = directoryRole(directoryComponents[index])
    if (role) return role
  }
  return 'other'
}

export function isStudyDayFolder(name: string): boolean {
  return studyDay(name) !== undefined
}

/// Ordner, dessen `.tex` als Quelle des gebauten PDFs gilt.
export function isSourceFolder(name: string): boolean {
  return ['quelle', 'source', 'sources', 'src', 'tex'].includes(normalized(name))
}

// MARK: - Datei

function fileRole(fileName: string): Role | undefined {
  const dot = fileName.lastIndexOf('.')
  const ext = dot > 0 ? fileName.slice(dot + 1).toLowerCase() : ''
  const key = normalized(fileName)

  if (ext === 'ipynb') return 'notebook'
  if (ext === 'csv' && key.includes('anki')) return 'flashcards'
  if (ext === 'sty' || ext === 'cls') return 'toolchain'

  switch (key) {
    case 'claude.md':
    case 'lernstrategie.md':
      return 'doctrine'
    case 'lernfortschritt.md':
      return 'journal'
    case 'build.sh':
    case 'run.sh':
    case 'check_layout.py':
    case 'cleanup.py':
    case 'preamble.tex':
    case 'makefile':
      return 'toolchain'
    default:
      return undefined
  }
}

// MARK: - Ordner

function directoryRole(name: string): Role | undefined {
  const key = normalized(name)

  if (isStudyDayFolder(name)) return 'studyday'
  if (key.startsWith('probeklausur') || key.startsWith('altklausur') || key.startsWith('klausur')) {
    return 'mockexam'
  }
  if (key === 'vorlesung' || key === 'vorlesungen' || key.startsWith('skript') || key.startsWith('vl')) {
    return 'lecture'
  }
  if (key.startsWith('uebung')) return 'exercise'
  if (key.startsWith('workshop') || key.startsWith('praktikum')) return 'notebook'
  if (key.startsWith('formelsammlung') || key.startsWith('cheatsheet') || key.startsWith('spickzettel')) {
    return 'reference'
  }
  if (key.startsWith('anki') || key.startsWith('karteikarten')) return 'flashcards'
  if (key === 'gemeinsam' || key === 'common' || key === 'vorlagen') return 'toolchain'
  return undefined
}
