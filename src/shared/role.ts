//
//  role.ts
//  Cairn
//
//  Die Rolle eines Ordners oder einer Datei im Lernmodul. Cairn ordnet nicht
//  nach Dateinamen, sondern nach Rolle — der Name ist nur der Default.
//

export const roles = [
  'lecture', // Vorlesungsfolien, Skripte
  'exercise', // Übungsblätter samt Lösungen
  'notebook', // Jupyter-Notebooks, Praktikum
  'studyday', // TagNN_<Thema> — eigene Lernblätter
  'mockexam', // Probeklausuren, Drills
  'reference', // Formelsammlung, Cheatsheet
  'flashcards', // Anki-CSVs
  'doctrine', // CLAUDE.md, Lernstrategie.md — Anleitung, kein Lernstoff
  'journal', // Lernfortschritt.md
  'toolchain', // build.sh, gemeinsam/, *.sty — nie als Lernstoff listen
  'other' // erkannt, aber nicht zugeordnet
] as const

export type Role = (typeof roles)[number]

export function isRole(value: string): value is Role {
  return (roles as readonly string[]).includes(value)
}

/// Anzeigename in der Seitenleiste.
const displayNames: Record<Role, string> = {
  lecture: 'Vorlesung',
  exercise: 'Übung',
  notebook: 'Workshop',
  studyday: 'Lerntage',
  mockexam: 'Probeklausuren',
  reference: 'Formelsammlung',
  flashcards: 'Karteikarten',
  doctrine: 'Lernstrategie',
  journal: 'Fortschritt',
  toolchain: 'Werkzeuge',
  other: 'Sonstiges'
}

/// Reihenfolge in der Seitenleiste: erst der Lernstoff, dann das Drumherum.
const sortOrders: Record<Role, number> = {
  studyday: 0,
  mockexam: 1,
  exercise: 2,
  lecture: 3,
  notebook: 4,
  reference: 5,
  flashcards: 6,
  journal: 7,
  doctrine: 8,
  other: 9,
  toolchain: 10
}

export function roleDisplayName(role: Role): string {
  return displayNames[role]
}

export function roleSortOrder(role: Role): number {
  return sortOrders[role]
}

/// Rollen, die in der Modulübersicht nicht als Lernstoff zählen.
export function roleIsMaterial(role: Role): boolean {
  return role !== 'toolchain' && role !== 'doctrine' && role !== 'journal'
}
