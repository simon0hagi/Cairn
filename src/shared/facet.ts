//
//  facet.ts
//  Cairn
//
//  Eine Facette ist eine einzelne Datei. Mehrere Facetten bilden zusammen ein
//  StudyDocument — Aufgabe, Lösung, Korrektur und Quelle gehören zusammen und
//  sollen nicht als vier gleichwertige Zeilen erscheinen.
//

export const facetKinds = [
  'primary', // Lernblatt, Aufgabenblatt, Handout — das, was man zuerst öffnet
  'solution', // _Loesungen / _loesung
  'correction', // _Korrektur
  'explanation', // _Erklaerungen
  'annotated', // -Anschriebe — mitgeschriebene Fassung derselben Vorlesung
  'source' // quelle/*.tex — Quelle des primären PDFs
] as const

export type FacetKind = (typeof facetKinds)[number]

const displayNames: Record<FacetKind, string> = {
  primary: 'Blatt',
  solution: 'Lösungen',
  correction: 'Korrektur',
  explanation: 'Erklärungen',
  annotated: 'Anschriebe',
  source: 'Quelle'
}

const sortOrders: Record<FacetKind, number> = {
  primary: 0,
  annotated: 1,
  solution: 2,
  explanation: 3,
  correction: 4,
  source: 5
}

export function facetKindDisplayName(kind: FacetKind): string {
  return displayNames[kind]
}

export function facetKindSortOrder(kind: FacetKind): number {
  return sortOrders[kind]
}

/// Eine Datei. `path` ist der absolute Pfad im Dateisystem, `modifiedAt` die
/// Änderungszeit in Millisekunden seit 1970 — beides überlebt den Weg über IPC.
export interface Facet {
  path: string
  kind: FacetKind
  byteSize: number
  modifiedAt: number
  /// Aus dem Dateinamen gelesene Version, z. B. "1.2" aus `uebung01_aufgabe_v1.1.pdf`
  /// oder "1" aus `IV_U1 (1).pdf`. Fehlt, wenn der Name keine Version trägt.
  version?: string
  /// Abweichende Beschriftung, wenn der Name der Art mehrdeutig wäre — ein
  /// Lernblatt hat zwei `source`-Facetten (die eigene und die der Lösungen).
  label?: string
}

/// Beschriftung in Chips und im Facetten-Umschalter.
export function facetDisplayLabel(facet: Facet): string {
  return facet.label ?? facetKindDisplayName(facet.kind)
}

export function facetFileName(facet: Facet): string {
  const cut = Math.max(facet.path.lastIndexOf('\\'), facet.path.lastIndexOf('/'))
  return cut >= 0 ? facet.path.slice(cut + 1) : facet.path
}

export function facetExtension(facet: Facet): string {
  const name = facetFileName(facet)
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

const textExtensions = ['tex', 'md', 'markdown', 'txt', 'sty', 'csv', 'py', 'sh', 'json']

export function facetIsPDF(facet: Facet): boolean {
  return facetExtension(facet) === 'pdf'
}

export function facetIsNotebook(facet: Facet): boolean {
  return facetExtension(facet) === 'ipynb'
}

export function facetIsMarkdown(facet: Facet): boolean {
  const ext = facetExtension(facet)
  return ext === 'md' || ext === 'markdown'
}

export function facetIsText(facet: Facet): boolean {
  return textExtensions.includes(facetExtension(facet))
}

export function compareFacetKind(lhs: FacetKind, rhs: FacetKind): number {
  return sortOrders[lhs] - sortOrders[rhs]
}
