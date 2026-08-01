//
//  WelcomeView.tsx
//  Cairn
//
//  Was zu sehen ist, solange kein Modul offen ist. Cairn kennt keine Bibliothek —
//  der Nutzer wählt einen Ordner, und dieser Ordner ist das Modul.
//
//  Aufbau: ein ruhiger Kopf mit dem einen wichtigen Knopf, darunter die zuletzt
//  benutzten Ordner als Karten. Fehler und Ladezustand schweben darüber.
//

import { useState, type ReactNode } from 'react'

import { useStore } from '../store'
import { TintedIcon } from './Theme'
import { Boxes, ChevronRight, Clock, Folder, TriangleAlert } from './icons'

export default function WelcomeView(): ReactNode {
  const store = useStore()

  return (
    <div className="welcome">
      <div className="welcome-scroll">
        <div className="welcome-content">
          <section className="welcome-hero">
            <TintedIcon icon={Boxes} tint="tint-accent" size={76} isFilled />

            <div className="welcome-hero-text">
              <h1>Modul öffnen</h1>
              <p>
                Wähle den Ordner eines Lernmoduls. Cairn liest ihn und legt eine Sicht darüber — der
                Ordner selbst bleibt unverändert.
              </p>
            </div>

            <button className="button is-prominent is-large" onClick={() => void store.chooseModule()}>
              <Folder size={15} strokeWidth={1.8} aria-hidden />
              Ordner wählen…
            </button>
          </section>

          <section className="welcome-recents">
            <header className="welcome-recents-head">
              <h2>Zuletzt benutzt</h2>
              {store.recentModules.length > 0 ? (
                <button className="button is-link" onClick={() => void store.clearRecents()}>
                  Liste leeren
                </button>
              ) : null}
            </header>

            {store.recentModules.length === 0 ? (
              <RecentPlaceholder />
            ) : (
              <div className="welcome-recents-grid">
                {store.recentModules.slice(0, 6).map((path) => (
                  <RecentCard key={path} path={path} />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {store.isLoading ? (
        <div className="welcome-loading floating-bar">
          <div className="spinner is-large" />
          <span className="text-secondary">Ordner wird eingelesen…</span>
        </div>
      ) : null}

      {store.errorMessage ? (
        <div className="welcome-error floating-bar">
          <TriangleAlert size={20} strokeWidth={1.8} className="welcome-error-icon" aria-hidden />
          <div className="welcome-error-text">
            <div className="welcome-error-title">Ordner nicht geöffnet</div>
            <div className="text-secondary welcome-error-message">{store.errorMessage}</div>
          </div>
          <button className="button is-link" onClick={store.dismissError}>
            Schließen
          </button>
        </div>
      ) : null}
    </div>
  )
}

function RecentPlaceholder(): ReactNode {
  return (
    <div className="welcome-placeholder card-surface">
      <TintedIcon icon={Clock} tint="tint-secondary" size={34} />
      <div>
        <div className="welcome-placeholder-title">Noch kein Ordner geöffnet</div>
        <div className="text-secondary welcome-placeholder-message">
          Geöffnete Modulordner sammeln sich hier und lassen sich von hier aus wieder aufrufen.
        </div>
      </div>
    </div>
  )
}

/// Ein zuletzt benutzter Ordner. Beim Überfahren hebt sich die Karte und das
/// Symbol füllt sich.
function RecentCard({ path }: { path: string }): ReactNode {
  const store = useStore()
  const [isHovering, setHovering] = useState(false)

  const separator = path.includes('\\') ? '\\' : '/'
  const parts = path.split(separator).filter((part) => part.length > 0)
  const name = parts[parts.length - 1] ?? path
  const parent = path.slice(0, Math.max(0, path.length - name.length - 1))

  return (
    <button
      className={`welcome-card card-surface${isHovering ? ' is-highlighted' : ''}`}
      title={path}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onClick={() => void store.open(path)}
      onContextMenu={(event) => {
        event.preventDefault()
        void store.forgetRecent(path)
      }}
    >
      <TintedIcon icon={Folder} tint="tint-accent" size={34} isFilled={isHovering} />
      <span className="welcome-card-text">
        <span className="welcome-card-title truncate">{name}</span>
        <span className="welcome-card-path truncate">{parent}</span>
      </span>
      <ChevronRight
        size={14}
        strokeWidth={2.2}
        className={`welcome-card-chevron${isHovering ? ' is-visible' : ''}`}
        aria-hidden
      />
    </button>
  )
}
