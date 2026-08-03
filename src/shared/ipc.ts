//
//  ipc.ts
//  Cairn
//
//  Der Vertrag zwischen Fenster und Hauptprozess. Alles, was das Dateisystem
//  berührt, läuft über den Hauptprozess; das Fenster kennt nur Pfade als Text.
//

import type { ModuleManifest } from './manifest'
import type { StudyModule } from './module'
import type { Chord } from './shortcuts'
import type { ModuleState } from './state'

export interface ScanSuccess {
  ok: true
  module: StudyModule
  manifest?: ModuleManifest
}

export interface ScanFailure {
  ok: false
  message: string
}

export type ScanResult = ScanSuccess | ScanFailure

export interface TextFileSuccess {
  ok: true
  text: string
  /// Wahr, wenn die Datei nicht als UTF-8, sondern als Latin-1 gelesen wurde.
  fallbackEncoding: boolean
}

export interface TextFileFailure {
  ok: false
  message: string
}

export type TextFileResult = TextFileSuccess | TextFileFailure

export interface SnapshotSuccess {
  ok: true
  /// Absoluter Pfad der abgelegten Datei.
  path: string
  /// Modulrelativer Pfad — das, was im Prompt steht.
  relativePath: string
}

export interface SnapshotFailure {
  ok: false
  message: string
}

export type SnapshotResult = SnapshotSuccess | SnapshotFailure

/// Befehle, die aus der Menüleiste kommen und im Fenster ausgeführt werden.
export type MenuCommand =
  | 'module.choose'
  | 'module.reload'
  | 'module.close'
  | 'facet.reveal'
  | 'facet.openExternal'
  | 'module.reveal'
  | 'reader.open'
  | 'solution.show'
  | 'document.next'
  | 'document.previous'
  | 'cowork.capture'
  | 'help.shortcuts'
  | 'document.flag'
  | 'document.done'
  | 'reference.jump'
  | 'reference.assign'
  | 'mark.jump'
  | 'mark.set'
  | 'recents.clear'

/// Was die Menüleiste über den Zustand des Fensters wissen muss, um Einträge
/// zu aktivieren oder zu sperren.
export interface MenuState {
  hasModule: boolean
  hasFacet: boolean
  canOpenReader: boolean
  /// Der Lesemodus liegt offen über dem Fenster; dasselbe Kürzel schließt ihn.
  isReaderOpen: boolean
  /// In der Liste steht mehr als ein Blatt, zwischen denen zu blättern wäre.
  canStepDocuments: boolean
  /// Das Dokument trägt eine Lösung, zu der Strg+L springen kann.
  hasSolution: boolean
  /// Das Modul hat ein Merkblatt.
  hasReference: boolean
  /// Die aktuelle Facette ist ein PDF, auf dem eine Merkstelle liegen kann.
  canSetMark: boolean
  /// Vom aktuellen Blatt lässt sich ein Ausschnitt für Cowork nehmen.
  canCapture: boolean
  /// Auf der aktuellen Facette liegt bereits eine Merkstelle.
  hasMark: boolean
  /// Beschriftung des Vormerken-Eintrags: gesetzt oder nicht.
  isFlagged: boolean
  /// Beschriftung des Erledigt-Eintrags.
  isDone: boolean
  recentModules: string[]
  /// Kürzel je Handlung in der Schreibweise der Menüleiste. Umgelegte Kürzel
  /// sollen auch im Menü stehen, sonst behauptete es etwas Falsches.
  shortcutLabels: Record<string, string>
}

export interface CairnApi {
  chooseModule(): Promise<string | undefined>
  scanModule(path: string): Promise<ScanResult>
  quickStats(path: string): Promise<{ fileCount: number; byteSize: number }>

  recentModules(): Promise<string[]>
  rememberModule(path: string): Promise<string[]>
  forgetModule(path: string): Promise<string[]>
  clearRecentModules(): Promise<string[]>

  loadState(modulePath: string): Promise<ModuleState>
  saveState(modulePath: string, state: ModuleState): Promise<string | undefined>

  /// Übergibt einen Prompt an die Cowork-App. Liefert eine Meldung, wenn das
  /// Protokoll auf diesem Rechner niemandem gehört.
  openInCowork(prompt: string): Promise<string | undefined>

  /// Legt einen Ausschnitt als PNG unter `<Modul>/.cairn/schnappschuesse/` ab
  /// und schiebt ihn zugleich in die Zwischenablage. `dataUrl` muss ein
  /// `data:image/png;base64,`-Wert sein.
  saveSnapshot(modulePath: string, name: string, dataUrl: string): Promise<SnapshotResult>

  /// Die umgelegten Tastenkürzel, Handlung → Taste. Sie stehen in
  /// `%APPDATA%/cairn/preferences.json`, nicht im Modulordner.
  loadShortcuts(): Promise<Record<string, Chord>>
  saveShortcuts(overrides: Record<string, Chord>): Promise<void>

  revealInExplorer(path: string): Promise<void>
  openInDefaultApp(path: string): Promise<string | undefined>
  readTextFile(path: string, byteLimit: number): Promise<TextFileResult>

  /// URL, unter der das Fenster eine freigegebene Datei laden darf.
  fileUrl(path: string): string

  toggleFullScreen(): Promise<boolean>
  isFullScreen(): Promise<boolean>
  onFullScreenChange(handler: (isFullScreen: boolean) => void): () => void

  setMenuState(state: MenuState): void
  onMenuCommand(handler: (command: MenuCommand) => void): () => void
  onOpenModule(handler: (path: string) => void): () => void

  accentColor(): Promise<string>
  onAccentColorChange(handler: (color: string) => void): () => void

  platform: string
}

declare global {
  interface Window {
    cairn: CairnApi
  }
}
