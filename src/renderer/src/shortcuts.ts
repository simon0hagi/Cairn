//
//  shortcuts.ts
//  Cairn
//
//  Die Tastenkürzel hängen am Fenster, nicht an der Menüleiste.
//
//  Unter Windows löst Electron die Menüleiste ab, sobald das Fenster in den
//  Vollbildmodus geht — und mit ihr die Kürzel der Menüeinträge. Im Lesemodus
//  wäre damit ausgerechnet dort nichts mehr erreichbar, wo man nur noch die
//  Tastatur hat. Deshalb tragen die Menüeinträge ihr Kürzel nur noch als
//  Beschriftung (`registerAccelerator: false`), ausgelöst wird hier.
//
//  Diese Tabelle ist zugleich die Quelle für die Übersicht (F1). Ein neues
//  Kürzel entsteht an genau einer Stelle.
//
//  Jede Handlung trägt eine Kennung. Legt der Nutzer ihr Kürzel um, steht die
//  neue Taste unter dieser Kennung in `%APPDATA%/cairn/preferences.json` —
//  die Tabelle hier bleibt das, was ausgeliefert wird.
//

import {
  chordAccelerator,
  chordHasModifier,
  chordLabel,
  sameChord,
  type Chord
} from '@shared/shortcuts'

import { currentMenuState, dispatchCommand, updateMenuState } from './menu'
import type { MenuCommand, MenuState } from '@shared/ipc'

export type ShortcutGroup = 'Modul' | 'Lesen' | 'Merken' | 'Ansicht'

export type { Chord }

export interface Binding extends Chord {
  /// Kennung der Handlung — Schlüssel für das umgelegte Kürzel und für die
  /// Beschriftung im Menü.
  id: string
  /// Zweites Kürzel für dieselbe Handlung, wie ausgeliefert. Wird das Kürzel
  /// umgelegt, entfällt es: es gilt genau das, was dann dasteht.
  alternate?: Chord
  command?: MenuCommand
  run?: () => void
  /// Ohne Bedingung ist das Kürzel immer wirksam.
  enabled?: (state: MenuState) => boolean
  /// Wirkt auch, während in einem Feld getippt wird. Ohne das bleibt ein
  /// Kürzel beim Schreiben einer Notiz stumm — Strg+Pfeil gehört dort dem
  /// Text, und ein Sprung mitten im Satz wäre nur lästig. Bei einer Taste
  /// ohne Zusatztaste zählt es nicht: ein blankes O gehört immer dem Text.
  whileTyping?: boolean
  group: ShortcutGroup
  label: string
}

export const defaultBindings: Binding[] = [
  {
    id: 'module.choose',
    key: 'o',
    ctrl: true,
    command: 'module.choose',
    whileTyping: true,
    group: 'Modul',
    label: 'Modul öffnen'
  },
  {
    id: 'module.reload',
    key: 'r',
    ctrl: true,
    command: 'module.reload',
    enabled: (s) => s.hasModule,
    whileTyping: true,
    group: 'Modul',
    label: 'Modul neu einlesen'
  },
  {
    id: 'module.close',
    key: 'w',
    ctrl: true,
    shift: true,
    command: 'module.close',
    enabled: (s) => s.hasModule,
    whileTyping: true,
    group: 'Modul',
    label: 'Modul schließen'
  },
  {
    id: 'facet.reveal',
    key: 'f',
    ctrl: true,
    shift: true,
    command: 'facet.reveal',
    enabled: (s) => s.hasModule,
    group: 'Modul',
    label: 'Im Explorer zeigen'
  },
  {
    id: 'facet.openExternal',
    key: 'o',
    ctrl: true,
    shift: true,
    command: 'facet.openExternal',
    enabled: (s) => s.hasFacet,
    group: 'Modul',
    label: 'In Standard-App öffnen'
  },

  // Derselbe Griff öffnet und schließt den Lesemodus. F11 bleibt beim
  // Fenster-Vollbild, wie unter Windows üblich.
  {
    id: 'reader.open',
    key: 'enter',
    ctrl: true,
    alternate: { key: 'f', ctrl: true, alt: true },
    command: 'reader.open',
    enabled: (s) => s.canOpenReader,
    group: 'Lesen',
    label: 'Lesemodus ein und aus'
  },
  {
    id: 'solution.show',
    key: 'l',
    ctrl: true,
    command: 'solution.show',
    enabled: (s) => s.hasSolution,
    group: 'Lesen',
    label: 'Zur Lösung und zurück'
  },
  {
    id: 'document.next',
    key: 'arrowright',
    ctrl: true,
    command: 'document.next',
    enabled: (s) => s.canStepDocuments,
    group: 'Lesen',
    label: 'Nächstes Blatt'
  },
  {
    id: 'document.previous',
    key: 'arrowleft',
    ctrl: true,
    command: 'document.previous',
    enabled: (s) => s.canStepDocuments,
    group: 'Lesen',
    label: 'Vorheriges Blatt'
  },

  {
    id: 'document.flag',
    key: 'd',
    ctrl: true,
    command: 'document.flag',
    enabled: (s) => s.hasFacet,
    group: 'Merken',
    label: 'Blatt vormerken'
  },
  {
    id: 'document.done',
    key: 'd',
    ctrl: true,
    shift: true,
    command: 'document.done',
    enabled: (s) => s.hasFacet,
    group: 'Merken',
    label: 'Blatt erledigt'
  },
  {
    id: 'reference.jump',
    key: 'm',
    ctrl: true,
    command: 'reference.jump',
    enabled: (s) => s.hasReference,
    group: 'Merken',
    label: 'Zum Merkblatt und zurück'
  },
  {
    id: 'reference.assign',
    key: 'm',
    ctrl: true,
    shift: true,
    command: 'reference.assign',
    enabled: (s) => s.hasFacet,
    group: 'Merken',
    label: 'Als Merkblatt festlegen'
  },
  {
    id: 'mark.jump',
    key: 'e',
    ctrl: true,
    command: 'mark.jump',
    enabled: (s) => s.hasMark,
    group: 'Merken',
    label: 'Zur Merkstelle und zurück'
  },
  {
    id: 'mark.set',
    key: 'e',
    ctrl: true,
    shift: true,
    command: 'mark.set',
    enabled: (s) => s.canSetMark,
    group: 'Merken',
    label: 'Merkstelle setzen'
  },

  {
    id: 'cowork.capture',
    key: 'a',
    ctrl: true,
    shift: true,
    command: 'cowork.capture',
    enabled: (s) => s.canCapture,
    group: 'Merken',
    label: 'Ausschnitt an Cowork'
  },

  {
    id: 'window.fullScreen',
    key: 'f11',
    run: () => void window.cairn.toggleFullScreen(),
    whileTyping: true,
    group: 'Ansicht',
    label: 'Fenster-Vollbild'
  },
  {
    id: 'help.shortcuts',
    key: 'f1',
    command: 'help.shortcuts',
    whileTyping: true,
    group: 'Ansicht',
    label: 'Diese Übersicht'
  }
]

/// Beschriftung eines Kürzels, wie sie in Menü und Übersicht steht.
export const shortcutLabel = chordLabel

// MARK: - Umgelegte Kürzel

let overrides: Record<string, Chord> = {}
let revision = 0
const listeners = new Set<() => void>()

function announce(): void {
  revision += 1
  updateMenuState({ shortcutLabels: menuLabels() })
  for (const listener of [...listeners]) listener()
}

/// Fassung der Kürzeltabelle. Ansichten hängen sich daran, statt die Tabelle
/// zu kopieren.
export function shortcutRevision(): number {
  return revision
}

export function subscribeShortcuts(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/// Das geltende Kürzel einer Handlung: das umgelegte, sonst das ausgelieferte.
export function chordFor(binding: Binding): Chord {
  return overrides[binding.id] ?? binding
}

export function isReassigned(binding: Binding): boolean {
  return overrides[binding.id] !== undefined
}

/// Nur die abweichenden Kürzel gehen an die Menüleiste; für den Rest steht
/// dort ohnehin schon das Richtige.
function menuLabels(): Record<string, string> {
  const labels: Record<string, string> = {}
  for (const binding of defaultBindings) {
    const chord = overrides[binding.id]
    if (chord) labels[binding.id] = chordAccelerator(chord)
  }
  return labels
}

/// Beim Start einmal laden. Vorher gelten die ausgelieferten Kürzel.
export async function loadShortcutOverrides(): Promise<void> {
  const stored = await window.cairn.loadShortcuts()
  const known = new Set(defaultBindings.map((binding) => binding.id))
  overrides = Object.fromEntries(Object.entries(stored).filter(([id]) => known.has(id)))
  announce()
}

function persist(): void {
  void window.cairn.saveShortcuts(overrides)
  announce()
}

/// Legt ein Kürzel um. `undefined` stellt das ausgelieferte wieder her.
export function assignShortcut(id: string, chord: Chord | undefined): void {
  if (chord) overrides[id] = chord
  else delete overrides[id]
  persist()
}

export function resetShortcuts(): void {
  overrides = {}
  persist()
}

export function hasReassignedShortcuts(): boolean {
  return Object.keys(overrides).length > 0
}

// MARK: - Was sich vergeben lässt

/// Tasten, die im Lesemodus die Seite bewegen oder den Zoom stellen. Ohne
/// Zusatztaste bleiben sie ihm; sonst verlöre man dort das Blättern, ohne zu
/// sehen, warum.
const readerKeys = new Set([
  'arrowleft',
  'arrowright',
  'arrowup',
  'arrowdown',
  'pageup',
  'pagedown',
  ' ',
  'home',
  'end',
  '+',
  '=',
  '-',
  '_',
  '0'
])

/// Meldet, warum eine Taste nicht vergeben werden kann — oder nichts.
export function chordProblem(id: string, chord: Chord): string | undefined {
  if (chord.key === 'escape') return 'Esc schließt Lesemodus, Suche und Menüs.'
  if (chord.key === 'tab') return 'Tab führt durch die Bedienelemente.'
  if (chord.key === 'f' && chord.ctrl && !chord.shift && !chord.alt) {
    return 'Strg+F sucht im Dokument.'
  }
  if (!chordHasModifier(chord) && readerKeys.has(chord.key)) {
    return 'Diese Taste blättert und zoomt im Lesemodus.'
  }
  const taken = defaultBindings.find(
    (binding) => binding.id !== id && sameChord(chordFor(binding), chord)
  )
  if (taken) return `Belegt mit „${taken.label}“.`
  return undefined
}

function matchesChord(chord: Chord, event: KeyboardEvent): boolean {
  if (event.key.toLowerCase() !== chord.key) return false
  if (event.ctrlKey !== (chord.ctrl ?? false)) return false
  if (event.shiftKey !== (chord.shift ?? false)) return false
  if (event.altKey !== (chord.alt ?? false)) return false
  return !event.metaKey
}

function matches(binding: Binding, event: KeyboardEvent): boolean {
  const chord = overrides[binding.id]
  if (chord) return matchesChord(chord, event)
  if (matchesChord(binding, event)) return true
  return binding.alternate !== undefined && matchesChord(binding.alternate, event)
}

/// Wahr, wenn der Druck einem Textfeld gilt.
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
}

/// Solange die Übersicht eine Taste aufnimmt, löst nichts aus — sonst führte
/// der Griff, den man gerade vergibt, zugleich seine alte Handlung aus.
let capturing = false

export function setShortcutCapture(active: boolean): void {
  capturing = active
}

export function installShortcuts(): void {
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.repeat || capturing) return
      const binding = defaultBindings.find((entry) => matches(entry, event))
      if (!binding) return
      if (binding.enabled && !binding.enabled(currentMenuState())) return
      // Ohne Zusatztaste gehört jeder Anschlag dem Feld, in dem man steht.
      const spared = binding.whileTyping === true && chordHasModifier(chordFor(binding))
      if (!spared && isTyping(event.target)) return

      event.preventDefault()
      if (binding.run) binding.run()
      else if (binding.command) dispatchCommand(binding.command)
    },
    // Vor der Ansicht: der Lesemodus hört selbst auf Tasten und soll die
    // Modulkürzel nicht abfangen.
    true
  )
}
