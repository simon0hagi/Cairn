//
//  menu.ts
//  Cairn
//
//  Die Menüleiste liegt im Hauptprozess, die Handlung im Fenster. Hier treffen
//  sich beide: Befehle kommen herein, der Zustand der Einträge geht hinaus.
//
//  `setMenuState` wird gebündelt gesendet — mehrere Ansichten melden ihren
//  Anteil, die Menüleiste wird erst danach einmal neu gebaut.
//

import { useEffect } from 'react'

import type { MenuCommand, MenuState } from '@shared/ipc'

type Handler = (command: MenuCommand) => void

const handlers = new Set<Handler>()

/// Führt einen Befehl aus — gleich, ob er aus der Menüleiste kommt oder von
/// einem Tastenkürzel im Fenster.
export function dispatchCommand(command: MenuCommand): void {
  for (const handler of [...handlers]) handler(command)
}

window.cairn.onMenuCommand(dispatchCommand)

/// Meldet Menübefehle an. Der Handler darf sich pro Renderdurchlauf ändern.
export function useMenuCommand(handler: Handler): void {
  useEffect(() => {
    handlers.add(handler)
    return () => {
      handlers.delete(handler)
    }
  }, [handler])
}

let state: MenuState = {
  hasModule: false,
  hasFacet: false,
  canOpenReader: false,
  isReaderOpen: false,
  canStepDocuments: false,
  hasSolution: false,
  hasReference: false,
  canSetMark: false,
  canCapture: false,
  hasMark: false,
  isFlagged: false,
  isDone: false,
  recentModules: [],
  shortcutLabels: {}
}

let pending = false

function flush(): void {
  pending = false
  window.cairn.setMenuState(state)
}

/// Der Zustand, gegen den die Tastenkürzel prüfen, ob ein Befehl gerade
/// überhaupt etwas bewirken kann.
export function currentMenuState(): MenuState {
  return state
}

function sameLabels(lhs: Record<string, string>, rhs: Record<string, string>): boolean {
  const keys = Object.keys(lhs)
  if (keys.length !== Object.keys(rhs).length) return false
  return keys.every((key) => lhs[key] === rhs[key])
}

/// Trägt Teile des Menüzustands nach. Gleiche Werte lösen nichts aus.
export function updateMenuState(patch: Partial<MenuState>): void {
  const next = { ...state, ...patch }
  if (
    next.hasModule === state.hasModule &&
    next.hasFacet === state.hasFacet &&
    next.canOpenReader === state.canOpenReader &&
    next.isReaderOpen === state.isReaderOpen &&
    next.canStepDocuments === state.canStepDocuments &&
    next.hasSolution === state.hasSolution &&
    next.hasReference === state.hasReference &&
    next.canSetMark === state.canSetMark &&
    next.canCapture === state.canCapture &&
    next.hasMark === state.hasMark &&
    next.isFlagged === state.isFlagged &&
    next.isDone === state.isDone &&
    next.recentModules.length === state.recentModules.length &&
    next.recentModules.every((path, index) => state.recentModules[index] === path) &&
    sameLabels(next.shortcutLabels, state.shortcutLabels)
  ) {
    return
  }
  state = next
  if (pending) return
  pending = true
  queueMicrotask(flush)
}
