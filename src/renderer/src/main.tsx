//
//  main.tsx
//  Cairn
//
//  Einstiegspunkt des Fensters. Die Akzentfarbe kommt vom System und liegt als
//  CSS-Variable an der Wurzel — damit erbt sie jede Ansicht ohne Sonderfall.
//

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App'
import { installShortcuts, loadShortcutOverrides } from './shortcuts'
import { StoreProvider } from './store'
import './theme.css'
import './app.css'

function applyAccent(color: string): void {
  document.documentElement.style.setProperty('--accent', color)
}

void window.cairn.accentColor().then(applyAccent)
window.cairn.onAccentColorChange(applyAccent)

installShortcuts()
void loadShortcutOverrides()

const container = document.getElementById('root')
if (!container) throw new Error('Wurzelelement fehlt.')

createRoot(container).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>
)
