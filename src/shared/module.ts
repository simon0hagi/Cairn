//
//  module.ts
//  Cairn
//
//  Ein Lernmodul ist ein Ordner. Der Ordner ist die Wahrheit — Cairn hält
//  ausschließlich eine gelesene Sicht darauf.
//

import {
  isStale,
  sectionFileCount,
  type DocumentGroup,
  type RoleSection,
  type StudyDocument
} from './document'
import { roleIsMaterial, roleSortOrder, type Role } from './role'

export interface StudyModule {
  path: string
  name: string
  sections: RoleSection[]
  scannedAt: number

  /// Dateien, die tatsächlich Lernstoff sind (ohne Build-Artefakte und Werkzeuge).
  materialFileCount: number
  /// Alle nicht ignorierten Dateien.
  fileCount: number
  byteSize: number
}

export function allDocuments(module: StudyModule): StudyDocument[] {
  return module.sections.flatMap((section) => section.groups.flatMap((group) => group.documents))
}

export function sectionForRole(module: StudyModule, role: Role): RoleSection | undefined {
  return module.sections.find((section) => section.role === role)
}

/// Wahr, wenn das Modul der Lernkonvention folgt (Lerntage oder Probeklausuren vorhanden).
export function followsConvention(module: StudyModule): boolean {
  return sectionForRole(module, 'studyday') !== undefined || sectionForRole(module, 'mockexam') !== undefined
}

export function staleDocuments(module: StudyModule): StudyDocument[] {
  return allDocuments(module).filter(isStale)
}

// MARK: - Rollen von Hand

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'variant' })

/// Die Rolle, die für ein Dokument gilt: der Eintrag zu seiner Kennung, sonst
/// der eines übergeordneten Ordners. Der Ordnerschlüssel erlaubt es, im
/// Manifest eine ganze Reihe auf einmal umzuhängen.
function overrideFor(overrides: Record<string, Role>, id: string): Role | undefined {
  const direct = overrides[id]
  if (direct) return direct
  let cut = id.lastIndexOf('/')
  while (cut > 0) {
    const folder = id.slice(0, cut)
    const value = overrides[folder]
    if (value) return value
    cut = folder.lastIndexOf('/')
  }
  return undefined
}

/// Hängt Dokumente an die Rolle, die der Nutzer ihnen gegeben hat, und baut
/// die Abschnitte neu auf. Der Ordner bleibt unangetastet — verschoben wird
/// nur die Sicht darauf. Die Gruppe eines Dokuments zieht mit: ein Blatt aus
/// `Altklausuren/` erscheint unter Übung weiterhin unter „Altklausuren".
export function withRoleOverrides(
  module: StudyModule,
  overrides: Record<string, Role>
): StudyModule {
  if (Object.keys(overrides).length === 0) return module

  const placed: { role: Role; group: DocumentGroup; document: StudyDocument }[] = []
  let changed = false

  for (const section of module.sections) {
    for (const group of section.groups) {
      for (const document of group.documents) {
        const role = overrideFor(overrides, document.id) ?? document.role
        if (role === document.role) {
          placed.push({ role, group, document })
          continue
        }
        changed = true
        placed.push({ role, group, document: { ...document, role } })
      }
    }
  }
  if (!changed) return module

  const byRole = new Map<Role, Map<string, DocumentGroup>>()
  for (const item of placed) {
    const groups = byRole.get(item.role) ?? new Map<string, DocumentGroup>()
    byRole.set(item.role, groups)
    const existing = groups.get(item.group.id)
    if (existing) {
      existing.documents.push(item.document)
      continue
    }
    const group: DocumentGroup = {
      id: item.group.id,
      title: item.group.title,
      documents: [item.document]
    }
    if (item.group.subtitle) group.subtitle = item.group.subtitle
    groups.set(group.id, group)
  }

  const sections: RoleSection[] = [...byRole.entries()]
    .map(([role, groups]) => ({
      role,
      groups: [...groups.values()]
        .map((group) => ({ ...group, documents: [...group.documents].sort(precedes) }))
        .sort((lhs, rhs) => {
          const lhsFlat = lhs.id.length === 0
          const rhsFlat = rhs.id.length === 0
          if (lhsFlat !== rhsFlat) return lhsFlat ? -1 : 1
          return collator.compare(lhs.title, rhs.title)
        })
    }))
    .sort((lhs, rhs) => roleSortOrder(lhs.role) - roleSortOrder(rhs.role))

  return {
    ...module,
    sections,
    materialFileCount: sections
      .filter((section) => roleIsMaterial(section.role))
      .reduce((sum, section) => sum + sectionFileCount(section), 0)
  }
}

function precedes(lhs: StudyDocument, rhs: StudyDocument): number {
  const byTitle = collator.compare(lhs.title, rhs.title)
  if (byTitle !== 0) return byTitle
  return lhs.id < rhs.id ? -1 : lhs.id > rhs.id ? 1 : 0
}
