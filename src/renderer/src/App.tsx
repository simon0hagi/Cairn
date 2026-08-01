//
//  App.tsx
//  Cairn
//
//  Zwei Zustände: ein offenes Modul oder keins. Mehr Ebenen gibt es nicht —
//  der Ordner ist die Wahrheit, die App ist die Linse.
//
//  Die Übersicht (F1) liegt darüber und ist auch ohne Modul erreichbar.
//

import { useCallback, useState, type ReactNode } from 'react'

import type { MenuCommand } from '@shared/ipc'

import { updateMenuState, useMenuCommand } from './menu'
import { ModuleStateProvider } from './moduleState'
import { useStore } from './store'
import HelpSheet from './views/HelpSheet'
import ModuleView from './views/ModuleView'
import WelcomeView from './views/WelcomeView'

export default function App(): ReactNode {
  const store = useStore()
  const [isHelpOpen, setHelpOpen] = useState(false)

  updateMenuState({ hasModule: store.module !== undefined, recentModules: store.recentModules })

  const onCommand = useCallback(
    (command: MenuCommand) => {
      switch (command) {
        case 'module.choose':
          void store.chooseModule()
          break
        case 'module.reload':
          void store.reload()
          break
        case 'module.close':
          store.close()
          break
        case 'recents.clear':
          void store.clearRecents()
          break
        case 'help.shortcuts':
          setHelpOpen((open) => !open)
          break
        default:
          break
      }
    },
    [store]
  )
  useMenuCommand(onCommand)

  return (
    <>
      {store.module ? (
        <ModuleStateProvider key={store.module.path} modulePath={store.module.path}>
          <ModuleView module={store.module} />
        </ModuleStateProvider>
      ) : (
        <WelcomeView />
      )}
      {isHelpOpen ? <HelpSheet onClose={() => setHelpOpen(false)} /> : null}
    </>
  )
}
