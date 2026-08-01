//
//  store.tsx
//  Cairn
//
//  Der Zustand, gegen den die Oberfläche gebaut ist. Cairn kennt genau ein
//  Modul: den Ordner, den der Nutzer gewählt hat. Gescannt wird im
//  Hauptprozess, damit das Fenster nicht einfriert. Fehler landen sichtbar in
//  `errorMessage`, statt nach oben zu werfen.
//

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'

import type { ModuleManifest } from '@shared/manifest'
import type { StudyModule } from '@shared/module'

export interface Store {
  module?: StudyModule
  /// Inhalt von `<Modul>/.cairn/module.json`, sofern vorhanden. Ein Modul ohne
  /// Manifest funktioniert vollständig — dann ist das hier schlicht undefined.
  manifest?: ModuleManifest
  isLoading: boolean
  errorMessage?: string
  /// Zuletzt geöffnete Ordner, neuester zuerst.
  recentModules: string[]
  /// Tage bis zur Klausur, sofern das Manifest einen Termin nennt.
  daysUntilExam?: number

  chooseModule(): Promise<void>
  open(path: string): Promise<void>
  reload(): Promise<void>
  close(): void
  forgetRecent(path: string): Promise<void>
  clearRecents(): Promise<void>
  revealInExplorer(path: string): Promise<void>
  openInDefaultApp(path: string): Promise<void>
  openInCowork(prompt: string): Promise<void>
  dismissError(): void
}

const StoreContext = createContext<Store | undefined>(undefined)

export function useStore(): Store {
  const store = useContext(StoreContext)
  if (!store) throw new Error('StoreProvider fehlt.')
  return store
}

export function StoreProvider({ children }: { children: ReactNode }): ReactNode {
  const api = window.cairn

  const [module, setModule] = useState<StudyModule | undefined>(undefined)
  const [manifest, setManifest] = useState<ModuleManifest | undefined>(undefined)
  const [isLoading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | undefined>(undefined)
  const [recentModules, setRecentModules] = useState<string[]>([])

  /// Verwirft Ergebnisse von Scans, die ein neuerer Auftrag überholt hat.
  const generation = useRef(0)

  const open = useCallback(
    async (path: string): Promise<void> => {
      generation.current += 1
      const token = generation.current
      setLoading(true)
      setErrorMessage(undefined)

      const result = await api.scanModule(path)
      if (token !== generation.current) return

      if (result.ok) {
        setModule(result.module)
        setManifest(result.manifest)
        setRecentModules(await api.rememberModule(result.module.path))
      } else {
        setErrorMessage(result.message)
        setRecentModules(await api.forgetModule(path))
      }
      if (token === generation.current) setLoading(false)
    },
    [api]
  )

  const chooseModule = useCallback(async (): Promise<void> => {
    const path = await api.chooseModule()
    if (path) await open(path)
  }, [api, open])

  const reload = useCallback(async (): Promise<void> => {
    if (module) await open(module.path)
  }, [module, open])

  const close = useCallback((): void => {
    generation.current += 1
    setModule(undefined)
    setManifest(undefined)
    setLoading(false)
    setErrorMessage(undefined)
  }, [])

  const forgetRecent = useCallback(
    async (path: string): Promise<void> => {
      setRecentModules(await api.forgetModule(path))
    },
    [api]
  )

  const clearRecents = useCallback(async (): Promise<void> => {
    setRecentModules(await api.clearRecentModules())
  }, [api])

  const revealInExplorer = useCallback(
    async (path: string): Promise<void> => {
      await api.revealInExplorer(path)
    },
    [api]
  )

  const openInDefaultApp = useCallback(
    async (path: string): Promise<void> => {
      const failure = await api.openInDefaultApp(path)
      if (failure) setErrorMessage(failure)
    },
    [api]
  )

  const openInCowork = useCallback(
    async (prompt: string): Promise<void> => {
      const failure = await api.openInCowork(prompt)
      if (failure) setErrorMessage(failure)
    },
    [api]
  )

  const dismissError = useCallback((): void => setErrorMessage(undefined), [])

  // Beim Start den zuletzt geöffneten Ordner wiederherstellen.
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current) return
    restored.current = true
    void (async () => {
      const recents = await api.recentModules()
      setRecentModules(recents)
      if (recents.length > 0) await open(recents[0])
    })()
  }, [api, open])

  // Die Menüleiste meldet gewählte Ordner aus „Zuletzt benutzt" und dem Dialog.
  useEffect(() => api.onOpenModule((path) => void open(path)), [api, open])

  const daysUntilExam = useMemo(() => {
    if (manifest?.examDate === undefined) return undefined
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const target = new Date(manifest.examDate)
    target.setHours(0, 0, 0, 0)
    return Math.round((target.getTime() - today.getTime()) / 86_400_000)
  }, [manifest])

  const store = useMemo<Store>(
    () => ({
      module,
      manifest,
      isLoading,
      errorMessage,
      recentModules,
      daysUntilExam,
      chooseModule,
      open,
      reload,
      close,
      forgetRecent,
      clearRecents,
      revealInExplorer,
      openInDefaultApp,
      openInCowork,
      dismissError
    }),
    [
      module,
      manifest,
      isLoading,
      errorMessage,
      recentModules,
      daysUntilExam,
      chooseModule,
      open,
      reload,
      close,
      forgetRecent,
      clearRecents,
      revealInExplorer,
      openInDefaultApp,
      openInCowork,
      dismissError
    ]
  )

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
}
