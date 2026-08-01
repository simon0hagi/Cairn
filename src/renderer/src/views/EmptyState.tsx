//
//  EmptyState.tsx
//  Cairn
//
//  Jeder leere Zustand bekommt eine eigene Erklärung. Ein leerer Bereich ohne
//  Text ist ein Fehler, kein Zustand.
//
//  Aufbau: Symbol in getönter Fläche, Titel, ein Satz Erklärung, dann die
//  Handlungen. Viel Luft dazwischen — der Zustand soll ruhig wirken, nicht leer.
//

import type { ReactNode } from 'react'

import {
  facetDisplayLabel,
  facetExtension,
  facetFileName,
  type Facet
} from '@shared/facet'
import { formatBytes, formatDay } from '@shared/format'

import { useStore } from '../store'
import { MetaRow, TintedIcon } from './Theme'
import { File, type IconComponent } from './icons'

export function EmptyState({
  icon,
  title,
  message,
  children
}: {
  icon: IconComponent
  title: string
  message?: string
  children?: ReactNode
}): ReactNode {
  return (
    <div className="empty-state">
      <TintedIcon icon={icon} tint="tint-secondary" size={56} />
      <div className="empty-state-text">
        <div className="empty-state-title">{title}</div>
        {message ? <div className="empty-state-message">{message}</div> : null}
      </div>
      {children ? <div className="empty-state-actions">{children}</div> : null}
    </div>
  )
}

/// Leerzustand für eine Datei, die Cairn nicht selbst darstellen kann.
export function UnsupportedFacetView({ facet }: { facet: Facet }): ReactNode {
  const store = useStore()
  const extension = facetExtension(facet)

  return (
    <div className="unsupported-facet">
      <EmptyState
        icon={File}
        title="Keine Vorschau"
        message={`Cairn zeigt ${extension.length === 0 ? 'diesen Dateityp' : `.${extension}`} nicht an. Die Datei liegt unverändert im Ordner.`}
      >
        <div className="unsupported-facet-body">
          <div className="unsupported-facet-card card-surface">
            <TintedIcon icon={File} tint={`tint-${facet.kind}`} size={26} />
            <div className="unsupported-facet-lines">
              <div className="unsupported-facet-name truncate" title={facetFileName(facet)}>
                {facetFileName(facet)}
              </div>
              <MetaRow items={[formatBytes(facet.byteSize), formatDay(facet.modifiedAt)]} />
            </div>
          </div>

          <div className="row-actions">
            <button className="button" onClick={() => void store.revealInExplorer(facet.path)}>
              Im Explorer zeigen
            </button>
            <button
              className="button is-prominent"
              onClick={() => void store.openInDefaultApp(facet.path)}
            >
              In Standard-App öffnen
            </button>
          </div>
        </div>
      </EmptyState>
    </div>
  )
}

/// Ruhiger Hinweis anstelle einer leeren Fläche — für Dateien, die zwar
/// erkannt, aber nicht lesbar sind.
export function FailureNotice({
  icon,
  title,
  message,
  facet
}: {
  icon: IconComponent
  title: string
  message: string
  facet?: Facet
}): ReactNode {
  const store = useStore()
  return (
    <EmptyState icon={icon} title={title} message={message}>
      {facet ? (
        <button className="button" onClick={() => void store.openInDefaultApp(facet.path)}>
          {facetDisplayLabel(facet)} in Standard-App öffnen
        </button>
      ) : null}
    </EmptyState>
  )
}
