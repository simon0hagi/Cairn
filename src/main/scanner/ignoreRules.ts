//
//  ignoreRules.ts
//  Cairn
//
//  Was nie im Baum auftauchen darf: LaTeX-Bauschutt, Versionsverwaltung,
//  Systemablagen. Die Regeln greifen vor jeder anderen Einordnung.
//

/// Endungen, die beim LaTeX-Lauf entstehen und beim nächsten Lauf neu geschrieben werden.
export const artifactExtensions = new Set([
  'aux',
  'log',
  'out',
  'fls',
  'fdb_latexmk',
  'toc',
  'lof',
  'lot',
  'nav',
  'snm',
  'vrb',
  'bbl',
  'blg',
  'idx',
  'ilg',
  'ind',
  'brf',
  'xdv',
  'bcf'
])

/// Mehrteilige Endungen, die eine einfache Endungsprüfung nicht sauber trennt.
export const artifactSuffixes = [
  '.synctex.gz',
  '.synctex',
  '.synctex(busy)',
  '.run.xml',
  '-blx.bib'
]

/// Ordner, in die gar nicht erst hineingelesen wird.
export const ignoredDirectoryNames = new Set([
  '.git',
  '.github',
  '.claude',
  '.cairn',
  '__pycache__',
  '.ipynb_checkpoints',
  '.Trash',
  '$RECYCLE.BIN',
  'System Volume Information'
])

export const ignoredFileNames = new Set([
  '.DS_Store',
  '.gitignore',
  '.gitattributes',
  '.gitmodules',
  '.localized',
  'Thumbs.db',
  'desktop.ini',
  'Icon\r'
])

export function ignoresDirectory(name: string): boolean {
  if (ignoredDirectoryNames.has(name)) return true
  // Verstecktes ist nie Lernstoff.
  return name.startsWith('.')
}

export function ignoresFile(name: string): boolean {
  if (name.startsWith('.')) return true
  if (ignoredFileNames.has(name)) return true

  const lowered = name.toLowerCase()
  if (artifactSuffixes.some((suffix) => lowered.endsWith(suffix))) return true

  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
  return artifactExtensions.has(ext)
}
