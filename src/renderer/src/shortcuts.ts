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

import { currentMenuState, dispatchCommand } from './menu'
import type { MenuCommand, MenuState } from '@shared/ipc'

export type ShortcutGroup = 'Modul' | 'Lesen' | 'Merken' | 'Ansicht'

/// Tastenkombination ohne Handlung — die Grundform, die auch ein zweites
/// Kürzel für dieselbe Handlung annimmt.
export interface Chord {
  key: string
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
}

export interface Binding extends Chord {
  /// Zweites Kürzel für dieselbe Handlung.
  alternate?: Chord
  command?: MenuCommand
  run?: () => void
  /// Ohne Bedingung ist das Kürzel immer wirksam.
  enabled?: (state: MenuState) => boolean
  /// Wirkt auch, während in einem Feld getippt wird. Ohne das bleibt ein
  /// Kürzel beim Schreiben einer Notiz stumm — Strg+Pfeil gehört dort dem
  /// Text, und ein Sprung mitten im Satz wäre nur lästig.
  whileTyping?: boolean
  group: ShortcutGroup
  label: string
}

export const bindings: Binding[] = [
  {
    key: 'o',
    ctrl: true,
    command: 'module.choose',
    whileTyping: true,
    group: 'Modul',
    label: 'Modul öffnen'
  },
  {
    key: 'r',
    ctrl: true,
    command: 'module.reload',
    enabled: (s) => s.hasModule,
    whileTyping: true,
    group: 'Modul',
    label: 'Modul neu einlesen'
  },
  {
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
    key: 'f',
    ctrl: true,
    shift: true,
    command: 'facet.reveal',
    enabled: (s) => s.hasModule,
    group: 'Modul',
    label: 'Im Explorer zeigen'
  },
  {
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
    key: 'enter',
    ctrl: true,
    alternate: { key: 'f', ctrl: true, alt: true },
    command: 'reader.open',
    enabled: (s) => s.canOpenReader,
    group: 'Lesen',
    label: 'Lesemodus ein und aus'
  },
  {
    key: 'l',
    ctrl: true,
    command: 'solution.show',
    enabled: (s) => s.hasSolution,
    group: 'Lesen',
    label: 'Zur Lösung und zurück'
  },
  {
    key: 'arrowright',
    ctrl: true,
    command: 'document.next',
    enabled: (s) => s.canStepDocuments,
    group: 'Lesen',
    label: 'Nächstes Blatt'
  },
  {
    key: 'arrowleft',
    ctrl: true,
    command: 'document.previous',
    enabled: (s) => s.canStepDocuments,
    group: 'Lesen',
    label: 'Vorheriges Blatt'
  },

  {
    key: 'd',
    ctrl: true,
    command: 'document.flag',
    enabled: (s) => s.hasFacet,
    group: 'Merken',
    label: 'Blatt vormerken'
  },
  {
    key: 'm',
    ctrl: true,
    command: 'reference.jump',
    enabled: (s) => s.hasReference,
    group: 'Merken',
    label: 'Zum Merkblatt und zurück'
  },
  {
    key: 'm',
    ctrl: true,
    shift: true,
    command: 'reference.assign',
    enabled: (s) => s.hasFacet,
    group: 'Merken',
    label: 'Als Merkblatt festlegen'
  },
  {
    key: 'e',
    ctrl: true,
    command: 'mark.jump',
    enabled: (s) => s.hasMark,
    group: 'Merken',
    label: 'Zur Merkstelle und zurück'
  },
  {
    key: 'e',
    ctrl: true,
    shift: true,
    command: 'mark.set',
    enabled: (s) => s.canSetMark,
    group: 'Merken',
    label: 'Merkstelle setzen'
  },

  {
    key: 'a',
    ctrl: true,
    shift: true,
    command: 'cowork.capture',
    enabled: (s) => s.canCapture,
    group: 'Merken',
    label: 'Ausschnitt an Cowork'
  },

  {
    key: 'f11',
    run: () => void window.cairn.toggleFullScreen(),
    whileTyping: true,
    group: 'Ansicht',
    label: 'Fenster-Vollbild'
  },
  {
    key: 'f1',
    command: 'help.shortcuts',
    whileTyping: true,
    group: 'Ansicht',
    label: 'Diese Übersicht'
  }
]

/// Tasten, deren Name nicht für sich spricht.
const keyNames: Record<string, string> = {
  enter: 'Eingabe',
  arrowleft: '←',
  arrowright: '→',
  arrowup: '↑',
  arrowdown: '↓'
}

/// Beschriftung eines Kürzels, wie sie in Menü und Übersicht steht.
export function shortcutLabel(chord: Chord): string {
  const parts: string[] = []
  if (chord.ctrl) parts.push('Strg')
  if (chord.shift) parts.push('Umschalt')
  if (chord.alt) parts.push('Alt')
  parts.push(keyNames[chord.key] ?? chord.key.toUpperCase())
  return parts.join('+')
}

function matchesChord(chord: Chord, event: KeyboardEvent): boolean {
  if (event.key.toLowerCase() !== chord.key) return false
  if (event.ctrlKey !== (chord.ctrl ?? false)) return false
  if (event.shiftKey !== (chord.shift ?? false)) return false
  if (event.altKey !== (chord.alt ?? false)) return false
  return !event.metaKey
}

function matches(binding: Binding, event: KeyboardEvent): boolean {
  if (matchesChord(binding, event)) return true
  return binding.alternate !== undefined && matchesChord(binding.alternate, event)
}

/// Wahr, wenn der Druck einem Textfeld gilt.
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
}

export function installShortcuts(): void {
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.repeat) return
      const binding = bindings.find((entry) => matches(entry, event))
      if (!binding) return
      if (binding.enabled && !binding.enabled(currentMenuState())) return
      if (!binding.whileTyping && isTyping(event.target)) return

      event.preventDefault()
      if (binding.run) binding.run()
      else if (binding.command) dispatchCommand(binding.command)
    },
    // Vor der Ansicht: der Lesemodus hört selbst auf Tasten und soll die
    // Modulkürzel nicht abfangen.
    true
  )
}
