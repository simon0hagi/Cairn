import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Pfade hängen am Ort dieser Datei, nicht am Arbeitsverzeichnis — sonst findet
// ein Aufruf aus einem Unterordner die Einstiegspunkte nicht.
const root = import.meta.dirname
const alias = {
  '@shared': resolve(root, 'src/shared'),
  '@renderer': resolve(root, 'src/renderer/src')
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias },
    build: {
      rollupOptions: { input: { index: resolve(root, 'src/main/index.ts') } }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias },
    build: {
      rollupOptions: { input: { index: resolve(root, 'src/preload/index.ts') } }
    }
  },
  renderer: {
    root: resolve(root, 'src/renderer'),
    resolve: { alias },
    plugins: [react()],
    build: {
      rollupOptions: { input: { index: resolve(root, 'src/renderer/index.html') } }
    },
    // pdf.js zieht seinen Worker über `new URL(…, import.meta.url)`; das Bündel
    // muss deshalb als ES-Modul entstehen.
    worker: { format: 'es' }
  }
})
