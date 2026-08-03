//
//  shortcuts.ts
//  Cairn
//
//  Eine Tastenkombination als reiner Wert. Das Fenster löst damit aus, die
//  Menüleiste beschriftet damit ihre Einträge, und die Einstellungsdatei legt
//  sie ab — deshalb liegt sie hier und nicht in einer der drei Schichten.
//
//  In Cairn tippt man selten. Deshalb ist auch ein einzelner Buchstabe ein
//  gültiges Kürzel; solange der Zeiger in einem Feld steht, ruhen sie ohnehin.
//

export interface Chord {
  /// Kleingeschriebener `KeyboardEvent.key`: `d`, `f1`, `arrowright`, `enter`.
  key: string
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
}

export function chordHasModifier(chord: Chord): boolean {
  return chord.ctrl === true || chord.shift === true || chord.alt === true
}

export function sameChord(lhs: Chord, rhs: Chord): boolean {
  return (
    lhs.key === rhs.key &&
    (lhs.ctrl ?? false) === (rhs.ctrl ?? false) &&
    (lhs.shift ?? false) === (rhs.shift ?? false) &&
    (lhs.alt ?? false) === (rhs.alt ?? false)
  )
}

/// Tasten, deren Name nicht für sich spricht.
const keyNames: Record<string, string> = {
  enter: 'Eingabe',
  ' ': 'Leertaste',
  tab: 'Tab',
  backspace: 'Rücktaste',
  delete: 'Entf',
  home: 'Pos1',
  end: 'Ende',
  pageup: 'Bild ↑',
  pagedown: 'Bild ↓',
  arrowleft: '←',
  arrowright: '→',
  arrowup: '↑',
  arrowdown: '↓'
}

/// Beschriftung, wie sie in Menü und Übersicht steht.
export function chordLabel(chord: Chord): string {
  const parts: string[] = []
  if (chord.ctrl) parts.push('Strg')
  if (chord.shift) parts.push('Umschalt')
  if (chord.alt) parts.push('Alt')
  parts.push(keyNames[chord.key] ?? chord.key.toUpperCase())
  return parts.join('+')
}

/// Namen, die Electron für seine Beschleuniger erwartet.
const acceleratorNames: Record<string, string> = {
  enter: 'Return',
  ' ': 'Space',
  arrowleft: 'Left',
  arrowright: 'Right',
  arrowup: 'Up',
  arrowdown: 'Down',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  home: 'Home',
  end: 'End',
  delete: 'Delete',
  backspace: 'Backspace',
  tab: 'Tab'
}

/// Dieselbe Kombination in der Schreibweise der Menüleiste. Registriert wird
/// sie dort nicht, sie steht nur als Beschriftung neben dem Eintrag.
export function chordAccelerator(chord: Chord): string {
  const parts: string[] = []
  if (chord.ctrl) parts.push('CmdOrCtrl')
  if (chord.shift) parts.push('Shift')
  if (chord.alt) parts.push('Alt')
  parts.push(acceleratorNames[chord.key] ?? chord.key.toUpperCase())
  return parts.join('+')
}

/// Liest eine Kombination aus der Einstellungsdatei. Was nicht passt, fällt
/// still heraus — ein von Hand verdorbener Eintrag soll die App nicht kippen.
export function parseChord(value: unknown): Chord | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const source = value as Record<string, unknown>
  if (typeof source.key !== 'string' || source.key.length === 0 || source.key.length > 20) {
    return undefined
  }
  const chord: Chord = { key: source.key.toLowerCase() }
  if (source.ctrl === true) chord.ctrl = true
  if (source.shift === true) chord.shift = true
  if (source.alt === true) chord.alt = true
  return chord
}

export function parseChordMap(value: unknown): Record<string, Chord> {
  if (typeof value !== 'object' || value === null) return {}
  const result: Record<string, Chord> = {}
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    const chord = parseChord(raw)
    if (id.length > 0 && chord) result[id] = chord
  }
  return result
}
