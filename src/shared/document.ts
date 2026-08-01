//
//  document.ts
//  Cairn
//
//  Ein Dokument im Sinne der App: ein Lerngegenstand mit mehreren Facetten.
//  `Tag01_Lernblatt.pdf` + `Tag01_Lernblatt_Loesungen.pdf` + `quelle/Tag01_Lernblatt.tex`
//  sind ein Dokument, nicht drei.
//

import { compareFacetKind, type Facet, type FacetKind } from './facet'
import type { Role } from './role'

export interface StudyDocument {
  /// Stabiler Schlüssel: modulrelativer Pfad des Stamms ohne Facetten-Suffix.
  id: string
  /// Menschenlesbarer Titel, aus dem Dateinamen abgeleitet.
  title: string
  role: Role
  facets: Facet[]
}

/// Die Facette, die beim Öffnen zuerst gezeigt wird.
export function primaryFacet(document: StudyDocument): Facet | undefined {
  const direct = document.facets.find((facet) => facet.kind === 'primary')
  if (direct) return direct
  return sortedFacets(document)[0]
}

export function sortedFacets(document: StudyDocument): Facet[] {
  return [...document.facets].sort((lhs, rhs) => compareFacetKind(lhs.kind, rhs.kind))
}

export function facetOfKind(document: StudyDocument, kind: FacetKind): Facet | undefined {
  return document.facets.find((facet) => facet.kind === kind)
}

export function hasSolution(document: StudyDocument): boolean {
  return facetOfKind(document, 'solution') !== undefined
}

/// Wahr, wenn `quelle/*.tex` neuer ist als das gebaute PDF — dann ist das PDF veraltet.
export function isStale(document: StudyDocument): boolean {
  const source = facetOfKind(document, 'source')
  const primary = primaryFacet(document)
  if (!source || !primary) return false
  if (source.path === primary.path) return false
  return source.modifiedAt > primary.modifiedAt + 1000
}

export function documentByteSize(document: StudyDocument): number {
  return document.facets.reduce((sum, facet) => sum + facet.byteSize, 0)
}

export function documentModifiedAt(document: StudyDocument): number {
  return document.facets.reduce((newest, facet) => Math.max(newest, facet.modifiedAt), 0)
}

/// Eine Gruppe fasst Dokumente zusammen, die im selben Unterordner liegen —
/// ein Lerntag, eine Vorlesungsreihe, ein Probeklausursatz.
export interface DocumentGroup {
  /// Modulrelativer Pfad des Gruppenordners; "" für Dokumente direkt in der Rolle.
  id: string
  title: string
  subtitle?: string
  documents: StudyDocument[]
}

export function groupIsFlat(group: DocumentGroup): boolean {
  return group.id.length === 0
}

/// Alle Gruppen einer Rolle.
export interface RoleSection {
  role: Role
  groups: DocumentGroup[]
}

export function sectionDocumentCount(section: RoleSection): number {
  return section.groups.reduce((sum, group) => sum + group.documents.length, 0)
}

export function sectionFileCount(section: RoleSection): number {
  return section.groups.reduce(
    (sum, group) => sum + group.documents.reduce((inner, document) => inner + document.facets.length, 0),
    0
  )
}
