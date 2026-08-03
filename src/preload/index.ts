//
//  index.ts (preload)
//  Cairn
//
//  Die einzige Brücke zwischen Fenster und Hauptprozess. Das Fenster bekommt
//  eine benannte, geschlossene Oberfläche — kein `require`, kein Node.
//

import { contextBridge, ipcRenderer } from 'electron'
import type {
  CairnApi,
  MenuCommand,
  MenuState,
  ScanResult,
  SnapshotResult,
  TextFileResult
} from '../shared/ipc'
import type { Chord } from '../shared/shortcuts'
import type { ModuleState } from '../shared/state'

function subscribe<T>(channel: string, handler: (value: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, value: T): void => handler(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: CairnApi = {
  chooseModule: () => ipcRenderer.invoke('module:choose') as Promise<string | undefined>,
  scanModule: (path) => ipcRenderer.invoke('module:scan', path) as Promise<ScanResult>,
  quickStats: (path) =>
    ipcRenderer.invoke('module:quickStats', path) as Promise<{ fileCount: number; byteSize: number }>,

  recentModules: () => ipcRenderer.invoke('recents:list') as Promise<string[]>,
  rememberModule: (path) => ipcRenderer.invoke('recents:remember', path) as Promise<string[]>,
  forgetModule: (path) => ipcRenderer.invoke('recents:forget', path) as Promise<string[]>,
  clearRecentModules: () => ipcRenderer.invoke('recents:clear') as Promise<string[]>,

  loadState: (modulePath) => ipcRenderer.invoke('state:load', modulePath) as Promise<ModuleState>,
  saveState: (modulePath, state) =>
    ipcRenderer.invoke('state:save', modulePath, state) as Promise<string | undefined>,

  openInCowork: (prompt) => ipcRenderer.invoke('cowork:open', prompt) as Promise<string | undefined>,
  saveSnapshot: (modulePath, name, dataUrl) =>
    ipcRenderer.invoke('snapshot:save', modulePath, name, dataUrl) as Promise<SnapshotResult>,

  loadShortcuts: () => ipcRenderer.invoke('shortcuts:load') as Promise<Record<string, Chord>>,
  saveShortcuts: (overrides) => ipcRenderer.invoke('shortcuts:save', overrides) as Promise<void>,

  revealInExplorer: (path) => ipcRenderer.invoke('shell:reveal', path) as Promise<void>,
  openInDefaultApp: (path) => ipcRenderer.invoke('shell:open', path) as Promise<string | undefined>,
  readTextFile: (path, byteLimit) =>
    ipcRenderer.invoke('file:readText', path, byteLimit) as Promise<TextFileResult>,

  fileUrl: (path) => `cairn://file/?p=${encodeURIComponent(path)}`,

  toggleFullScreen: () => ipcRenderer.invoke('window:toggleFullScreen') as Promise<boolean>,
  isFullScreen: () => ipcRenderer.invoke('window:isFullScreen') as Promise<boolean>,
  onFullScreenChange: (handler) => subscribe<boolean>('window:fullScreen', handler),

  setMenuState: (state: MenuState) => ipcRenderer.send('menu:state', state),
  onMenuCommand: (handler) => subscribe<MenuCommand>('menu:command', handler),
  onOpenModule: (handler) => subscribe<string>('module:open', handler),

  accentColor: () => ipcRenderer.invoke('system:accentColor') as Promise<string>,
  onAccentColorChange: (handler) => subscribe<string>('system:accentColor', handler),

  platform: process.platform
}

contextBridge.exposeInMainWorld('cairn', api)
