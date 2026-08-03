//
//  index.ts (Hauptprozess)
//  Cairn
//
//  Ein Fenster, ein Modul. Der Hauptprozess hält das Dateisystem, die
//  Menüleiste und das Protokoll `cairn://`, über das das Fenster Dateien aus
//  geöffneten Modulordnern laden darf — und nur aus diesen.
//
//  Tastenkürzel folgen der Windows-Konvention: Strg statt Befehl, F11 für das
//  Fenster-Vollbild. Der Lesemodus liegt deshalb auf Strg+Alt+F.
//

import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  protocol,
  shell,
  systemPreferences,
  type MenuItemConstructorOptions
} from 'electron'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

import type { MenuCommand, MenuState, ScanResult, SnapshotResult, TextFileResult } from '@shared/ipc'
import { manifestDirectoryName, snapshotDirectoryName } from '@shared/manifest'
import { loadManifest } from './library/manifest'
import {
  clearRecentModules,
  forgetModule,
  recentModules,
  rememberModule,
  saveShortcutOverrides,
  shortcutOverrides
} from './library/preferences'
import type { Chord } from '@shared/shortcuts'
import { loadState, saveState } from './library/state'
import { quickStats, scanModule } from './scanner/moduleScanner'
import { emptyModuleState, type ModuleState } from '@shared/state'

const isDevelopment = !app.isPackaged

/// Längengrenze des Prompts, den Cowork über seine Adresse entgegennimmt.
const coworkPromptLimit = 13500

/// Obergrenze für einen Ausschnitt. Eine ganze Seite bei doppelter Auflösung
/// bleibt weit darunter; alles Größere wäre ein Fehler und keine Absicht.
const snapshotByteLimit = 24 * 1024 * 1024

let mainWindow: BrowserWindow | undefined

/// Ordner, aus denen das Fenster Dateien laden darf. Ohne diese Liste wäre
/// `cairn://` ein offener Lesezugriff auf die ganze Platte.
const allowedRoots = new Set<string>()

let menuState: MenuState = {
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

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'cairn',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true
    }
  }
])

// MARK: - Freigabe

function allow(path: string): void {
  allowedRoots.add(withSeparator(resolve(path)))
}

function withSeparator(path: string): string {
  return path.endsWith(sep) ? path : path + sep
}

function isAllowed(path: string): boolean {
  const target = resolve(path)
  for (const root of allowedRoots) {
    if (withSeparator(target).toLowerCase().startsWith(root.toLowerCase())) return true
  }
  return false
}

// MARK: - Fenster

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 880,
    minHeight: 560,
    show: false,
    title: 'Cairn',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#f2f2f7',
    autoHideMenuBar: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  window.once('ready-to-show', () => window.show())
  window.on('enter-full-screen', () => window.webContents.send('window:fullScreen', true))
  window.on('leave-full-screen', () => window.webContents.send('window:fullScreen', false))
  window.on('closed', () => {
    mainWindow = undefined
  })

  // Fremde Adressen gehören in den Systembrowser, nie in dieses Fenster.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devServer = process.env.ELECTRON_RENDERER_URL
  if (isDevelopment && devServer) {
    void window.loadURL(devServer)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow = window
}

// MARK: - Menüleiste

function send(command: MenuCommand): void {
  mainWindow?.webContents.send('menu:command', command)
}

/// Menüeintrag mit Kürzel, das nur beschriftet und nicht registriert wird.
///
/// Windows löst die Menüleiste im Fenster-Vollbild ab; registrierte Kürzel
/// gehen dabei mit verloren. Ausgelöst wird deshalb im Fenster
/// (`src/renderer/src/shortcuts.ts`), hier steht das Kürzel nur noch da.
///
/// Welche Taste das ist, weiß ebenfalls nur das Fenster — der Nutzer kann sie
/// umlegen. Fehlt die Meldung, steht das ausgelieferte Kürzel da.
function withShortcut(
  id: string,
  item: MenuItemConstructorOptions & { accelerator: string }
): MenuItemConstructorOptions {
  return {
    ...item,
    accelerator: menuState.shortcutLabels[id] ?? item.accelerator,
    registerAccelerator: false
  }
}

function buildMenu(): void {
  const recents = menuState.recentModules.slice(0, 10)

  const recentItems: MenuItemConstructorOptions[] = recents.map((path) => ({
    label: path.split(sep).filter(Boolean).pop() ?? path,
    toolTip: path,
    click: () => mainWindow?.webContents.send('module:open', path)
  }))
  if (recents.length > 0) {
    recentItems.push({ type: 'separator' }, { label: 'Liste leeren', click: () => send('recents.clear') })
  }

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Datei',
      submenu: [
        withShortcut(
          'module.choose',
          {
            label: 'Modul öffnen…',
            accelerator: 'CmdOrCtrl+O',
            click: () => void chooseAndOpen()
          }
        ),
        {
          label: 'Zuletzt benutzt',
          enabled: recents.length > 0,
          submenu: recentItems.length > 0 ? recentItems : [{ label: 'Leer', enabled: false }]
        },
        { type: 'separator' },
        { label: 'Beenden', role: 'quit' }
      ]
    },
    {
      label: 'Modul',
      submenu: [
        withShortcut(
          'module.reload',
          {
            label: 'Neu einlesen',
            accelerator: 'CmdOrCtrl+R',
            enabled: menuState.hasModule,
            click: () => send('module.reload')
          }
        ),
        withShortcut(
          'module.close',
          {
            label: 'Modul schließen',
            accelerator: 'CmdOrCtrl+Shift+W',
            enabled: menuState.hasModule,
            click: () => send('module.close')
          }
        ),
        { type: 'separator' },
        withShortcut(
          'facet.reveal',
          {
            label: 'Im Explorer zeigen',
            accelerator: 'CmdOrCtrl+Shift+F',
            enabled: menuState.hasModule,
            click: () => send('facet.reveal')
          }
        ),
        withShortcut(
          'facet.openExternal',
          {
            label: 'In Standard-App öffnen',
            accelerator: 'CmdOrCtrl+Shift+O',
            enabled: menuState.hasFacet,
            click: () => send('facet.openExternal')
          }
        ),
        { type: 'separator' },
        withShortcut(
          'reader.open',
          {
            label: menuState.isReaderOpen ? 'Lesemodus verlassen' : 'Lesemodus',
            accelerator: 'CmdOrCtrl+Enter',
            enabled: menuState.canOpenReader,
            click: () => send('reader.open')
          }
        ),
        withShortcut(
          'solution.show',
          {
            label: 'Zur Lösung und zurück',
            accelerator: 'CmdOrCtrl+L',
            enabled: menuState.hasSolution,
            click: () => send('solution.show')
          }
        ),
        { type: 'separator' },
        withShortcut(
          'document.next',
          {
            label: 'Nächstes Blatt',
            accelerator: 'CmdOrCtrl+Right',
            enabled: menuState.canStepDocuments,
            click: () => send('document.next')
          }
        ),
        withShortcut(
          'document.previous',
          {
            label: 'Vorheriges Blatt',
            accelerator: 'CmdOrCtrl+Left',
            enabled: menuState.canStepDocuments,
            click: () => send('document.previous')
          }
        )
      ]
    },
    {
      label: 'Merken',
      submenu: [
        withShortcut(
          'document.flag',
          {
            label: menuState.isFlagged ? 'Vormerkung aufheben' : 'Blatt vormerken',
            accelerator: 'CmdOrCtrl+D',
            enabled: menuState.hasFacet,
            click: () => send('document.flag')
          }
        ),
        withShortcut(
          'document.done',
          {
            label: menuState.isDone ? 'Erledigt aufheben' : 'Blatt erledigt',
            accelerator: 'CmdOrCtrl+Shift+D',
            enabled: menuState.hasFacet,
            click: () => send('document.done')
          }
        ),
        { type: 'separator' },
        // Merkblatt: ein anderes Dokument des Moduls. Merkstelle: eine Stelle
        // auf dem Blatt, das gerade offen ist. Zwei Wege, zwei Kürzel.
        withShortcut(
          'reference.jump',
          {
            label: 'Zum Merkblatt und zurück',
            accelerator: 'CmdOrCtrl+M',
            enabled: menuState.hasReference,
            click: () => send('reference.jump')
          }
        ),
        withShortcut(
          'reference.assign',
          {
            label: 'Als Merkblatt festlegen',
            accelerator: 'CmdOrCtrl+Shift+M',
            enabled: menuState.hasFacet,
            click: () => send('reference.assign')
          }
        ),
        { type: 'separator' },
        withShortcut(
          'mark.jump',
          {
            label: 'Zur Merkstelle und zurück',
            accelerator: 'CmdOrCtrl+E',
            enabled: menuState.hasMark,
            click: () => send('mark.jump')
          }
        ),
        withShortcut(
          'mark.set',
          {
            label: 'Merkstelle setzen',
            accelerator: 'CmdOrCtrl+Shift+E',
            enabled: menuState.canSetMark,
            click: () => send('mark.set')
          }
        ),
        { type: 'separator' },
        withShortcut(
          'cowork.capture',
          {
            label: 'Ausschnitt an Cowork',
            accelerator: 'CmdOrCtrl+Shift+A',
            enabled: menuState.canCapture,
            click: () => send('cowork.capture')
          }
        )
      ]
    },
    {
      label: 'Ansicht',
      submenu: [
        withShortcut(
          'window.fullScreen',
          {
            label: 'Vollbild',
            accelerator: 'F11',
            click: () => {
              if (!mainWindow) return
              mainWindow.setFullScreen(!mainWindow.isFullScreen())
            }
          }
        ),
        { type: 'separator' },
        { label: 'Ansicht neu aufbauen', accelerator: 'CmdOrCtrl+Shift+R', role: 'forceReload' },
        { label: 'Entwicklerwerkzeuge', accelerator: 'F12', role: 'toggleDevTools' }
      ]
    },
    {
      label: 'Hilfe',
      submenu: [
        withShortcut(
          'help.shortcuts',{
          label: 'Tastenkürzel und Kniffe',
          accelerator: 'F1',
          click: () => send('help.shortcuts')
        }),
        { type: 'separator' },
        {
          label: 'Über Cairn',
          click: () => {
            void dialog.showMessageBox({
              type: 'info',
              title: 'Über Cairn',
              message: `Cairn ${app.getVersion()}`,
              detail:
                'Der Ordner ist die Wahrheit, die App ist die Linse.\n\n' +
                `Electron ${process.versions.electron} · Chromium ${process.versions.chrome}`,
              buttons: ['Schließen']
            })
          }
        }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

async function chooseAndOpen(): Promise<void> {
  const path = await chooseModule()
  if (path) mainWindow?.webContents.send('module:open', path)
}

async function chooseModule(): Promise<string | undefined> {
  const window = mainWindow
  const result = window
    ? await dialog.showOpenDialog(window, openDialogOptions())
    : await dialog.showOpenDialog(openDialogOptions())
  if (result.canceled || result.filePaths.length === 0) return undefined
  return result.filePaths[0]
}

function openDialogOptions(): Electron.OpenDialogOptions {
  return {
    title: 'Modul öffnen',
    message: 'Ordner wählen, der das Lernmodul enthält.',
    buttonLabel: 'Öffnen',
    properties: ['openDirectory']
  }
}

// MARK: - IPC

function registerHandlers(): void {
  ipcMain.handle('module:choose', () => chooseModule())

  ipcMain.handle('module:scan', async (_event, path: string): Promise<ScanResult> => {
    try {
      const module = await scanModule(path)
      allow(module.path)
      const manifest = await loadManifest(module.path)
      return manifest ? { ok: true, module, manifest } : { ok: true, module }
    } catch (error) {
      const name = resolve(path).split(sep).filter(Boolean).pop() ?? path
      const message = error instanceof Error ? error.message : String(error)
      return { ok: false, message: `${name}: ${message}` }
    }
  })

  ipcMain.handle('module:quickStats', (_event, path: string) => quickStats(path))

  ipcMain.handle('recents:list', () => recentModules())
  ipcMain.handle('recents:remember', (_event, path: string) => {
    rememberModule(path)
    return recentModules()
  })
  ipcMain.handle('recents:forget', (_event, path: string) => {
    forgetModule(path)
    return recentModules()
  })
  ipcMain.handle('recents:clear', () => {
    clearRecentModules()
    return recentModules()
  })

  ipcMain.handle('shortcuts:load', () => shortcutOverrides())
  ipcMain.handle('shortcuts:save', (_event, overrides: Record<string, Chord>) => {
    saveShortcutOverrides(overrides)
  })

  ipcMain.handle('state:load', (_event, modulePath: string) => {
    if (!isAllowed(modulePath)) return emptyModuleState()
    return loadState(resolve(modulePath))
  })

  ipcMain.handle(
    'state:save',
    async (_event, modulePath: string, state: ModuleState): Promise<string | undefined> => {
      // Geschrieben wird ausschließlich in Modulordner, die offen sind.
      if (!isAllowed(modulePath)) return 'Der Modulordner ist nicht geöffnet.'
      try {
        await saveState(resolve(modulePath), state)
        return undefined
      } catch (error) {
        return error instanceof Error ? error.message : String(error)
      }
    }
  )

  /// Cowork nimmt den Prompt über sein eigenes Protokoll entgegen. Die Grenze
  /// von 13500 Zeichen stammt aus der Praxis: längere Adressen kommen nicht
  /// mehr vollständig an.
  ipcMain.handle('cowork:open', async (_event, prompt: string): Promise<string | undefined> => {
    const text = prompt.slice(0, coworkPromptLimit)
    try {
      await shell.openExternal(`claude://cowork/new?q=${encodeURIComponent(text)}`)
      return undefined
    } catch {
      return 'Claude Cowork ließ sich nicht öffnen. Ist die App auf diesem Rechner installiert?'
    }
  })

  /// Ein Ausschnitt geht zwei Wege: als Datei unter `.cairn/schnappschuesse/`,
  /// damit Cowork ihn im Ordner findet, und in die Zwischenablage, damit man
  /// ihn im Gespräch selbst einfügen kann. In die Adresse passt er nicht.
  ipcMain.handle(
    'snapshot:save',
    async (_event, modulePath: string, name: string, dataUrl: string): Promise<SnapshotResult> => {
      if (!isAllowed(modulePath)) return { ok: false, message: 'Der Modulordner ist nicht geöffnet.' }

      // Der Name kommt aus einem Dateinamen und darf trotzdem kein Pfad werden.
      const safe = name.replace(/[^\p{L}\p{N}_.-]+/gu, '_').replace(/^[.]+/, '').slice(0, 120)
      if (safe.length === 0) return { ok: false, message: 'Der Ausschnitt hat keinen gültigen Namen.' }

      const prefix = 'data:image/png;base64,'
      if (!dataUrl.startsWith(prefix)) return { ok: false, message: 'Der Ausschnitt ist kein PNG.' }
      const data = Buffer.from(dataUrl.slice(prefix.length), 'base64')
      if (data.byteLength === 0) return { ok: false, message: 'Der Ausschnitt ist leer.' }
      if (data.byteLength > snapshotByteLimit) return { ok: false, message: 'Der Ausschnitt ist zu groß.' }

      const relativePath = `${manifestDirectoryName}/${snapshotDirectoryName}/${safe}.png`
      const target = join(resolve(modulePath), manifestDirectoryName, snapshotDirectoryName, `${safe}.png`)
      try {
        await mkdir(join(resolve(modulePath), manifestDirectoryName, snapshotDirectoryName), {
          recursive: true
        })
        await writeFile(target, data)
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) }
      }

      // Die Zwischenablage ist Kür; scheitert sie, liegt die Datei trotzdem.
      try {
        clipboard.writeImage(nativeImage.createFromBuffer(data))
      } catch {
        // Kein Grund, den Ausschnitt deshalb als gescheitert zu melden.
      }
      return { ok: true, path: target, relativePath }
    }
  )

  ipcMain.handle('shell:reveal', (_event, path: string) => {
    if (isAllowed(path)) shell.showItemInFolder(resolve(path))
  })

  ipcMain.handle('shell:open', async (_event, path: string): Promise<string | undefined> => {
    if (!isAllowed(path)) return `„${path}“ liegt außerhalb des geöffneten Moduls.`
    const message = await shell.openPath(resolve(path))
    return message.length > 0 ? message : undefined
  })

  ipcMain.handle(
    'file:readText',
    async (_event, path: string, byteLimit: number): Promise<TextFileResult> => {
      if (!isAllowed(path)) return { ok: false, message: 'Die Datei liegt außerhalb des geöffneten Moduls.' }
      try {
        const info = await stat(path)
        if (info.size > byteLimit) {
          return { ok: false, message: `Die Datei ist mit ${formatBytes(info.size)} zu groß für die Vorschau.` }
        }
        const data = await readFile(path)
        const utf8 = new TextDecoder('utf-8', { fatal: true })
        try {
          return { ok: true, text: utf8.decode(data), fallbackEncoding: false }
        } catch {
          const latin1 = new TextDecoder('latin1')
          return { ok: true, text: latin1.decode(data), fallbackEncoding: true }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return { ok: false, message }
      }
    }
  )

  ipcMain.handle('window:toggleFullScreen', () => {
    if (!mainWindow) return false
    mainWindow.setFullScreen(!mainWindow.isFullScreen())
    return mainWindow.isFullScreen()
  })

  ipcMain.handle('window:isFullScreen', () => mainWindow?.isFullScreen() ?? false)

  ipcMain.handle('system:accentColor', () => readAccentColor())

  ipcMain.on('menu:state', (_event, state: MenuState) => {
    menuState = state
    buildMenu()
  })
}

/// Windows liefert die Akzentfarbe als RGBA-Hex ohne Raute.
function readAccentColor(): string {
  try {
    const raw = systemPreferences.getAccentColor()
    if (raw && raw.length >= 6) return `#${raw.slice(0, 6)}`
  } catch {
    // Auf Systemen ohne Akzentfarbe bleibt es beim Vorgabewert der Oberfläche.
  }
  return '#0a84ff'
}

function formatBytes(value: number): string {
  if (value < 1000) return `${value} Byte`
  const units = ['kB', 'MB', 'GB', 'TB']
  let size = value / 1000
  let index = 0
  while (size >= 1000 && index < units.length - 1) {
    size /= 1000
    index += 1
  }
  return `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(size)} ${units[index]}`
}

// MARK: - Dateiprotokoll

function registerFileProtocol(): void {
  protocol.handle('cairn', async (request) => {
    const url = new URL(request.url)
    const path = url.searchParams.get('p')
    if (!path || !isAllowed(path)) {
      return new Response('Nicht freigegeben', { status: 403 })
    }
    const response = await net.fetch(pathToFileURL(resolve(path)).toString())
    const headers = new Headers(response.headers)
    headers.set('Access-Control-Allow-Origin', '*')
    return new Response(response.body, { status: response.status, headers })
  })
}

// MARK: - Start

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  void app.whenReady().then(() => {
    registerFileProtocol()
    registerHandlers()
    menuState = { ...menuState, recentModules: recentModules() }
    buildMenu()
    createWindow()

    nativeTheme.on('updated', () => {
      mainWindow?.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#f2f2f7')
    })

    systemPreferences.on('accent-color-changed', () => {
      mainWindow?.webContents.send('system:accentColor', readAccentColor())
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}
