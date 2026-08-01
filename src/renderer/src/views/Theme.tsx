//
//  Theme.tsx
//  Cairn
//
//  Die Bausteine, die in mehreren Ansichten vorkommen. Fehlt einer, entsteht
//  er lokal in der jeweiligen Ansicht, nicht nebenher hier.
//

import type { CSSProperties, ReactNode } from 'react'

import { facetDisplayLabel, type Facet } from '@shared/facet'
import { formatCountdown } from '@shared/format'
import type { Role } from '@shared/role'

import { Calendar, Clock, type IconComponent } from './icons'

/// Symbol in einer getönten, abgerundeten Fläche — der Anker jeder Zeile.
export function TintedIcon({
  icon: Icon,
  tint,
  size = 22,
  isFilled = false,
  className
}: {
  icon: IconComponent
  tint: string
  size?: number
  isFilled?: boolean
  className?: string
}): ReactNode {
  return (
    <span
      className={`tinted-icon ${tint}${isFilled ? ' is-filled' : ''}${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <Icon size={Math.round(size * 0.56)} strokeWidth={1.8} />
    </span>
  )
}

/// Kleiner Anhänger für eine Facette — "Blatt", "Lösungen", "Quelle".
export function FacetChip({ facet }: { facet: Facet }): ReactNode {
  const isProminent = facet.kind === 'primary'
  return (
    <span className={`facet-chip tint-${facet.kind}${isProminent ? ' is-prominent' : ''}`}>
      {facetDisplayLabel(facet)}
    </span>
  )
}

/// Zähler für Anhänger, die nicht mehr auf die Karte passen.
export function OverflowChip({ count }: { count: number }): ReactNode {
  return (
    <span className="facet-chip mono" aria-label={`${count} weitere Facetten`}>
      +{count}
    </span>
  )
}

/// Zähler in der Randspalte — dezent, aber lesbar.
export function CountBadge({ value }: { value: number }): ReactNode {
  return <span className="count-badge">{value}</span>
}

/// Hinweis auf ein PDF, das älter ist als seine Quelle.
export function StaleBadge({ compact = false }: { compact?: boolean }): ReactNode {
  return (
    <span
      className={`stale-badge${compact ? ' is-compact' : ''}`}
      title="Die Quelle ist neuer als das gebaute PDF."
    >
      <Clock size={11} strokeWidth={2} aria-hidden />
      {compact ? null : 'PDF veraltet'}
    </span>
  )
}

/// Countdown auf den Klausurtermin.
export function CountdownBadge({ days, title }: { days: number; title?: string }): ReactNode {
  const tint = days < 0 ? 'tint-secondary' : days <= 3 ? 'tint-correction' : days <= 10 ? 'tint-annotated' : 'tint-accent'
  return (
    <span className={`countdown-badge ${tint}`} title={title ?? 'Prüfungstermin'}>
      <Calendar size={11} strokeWidth={2} aria-hidden />
      {formatCountdown(days)}
    </span>
  )
}

/// Zeile aus Metadaten, durch Mittelpunkte getrennt.
export function MetaRow({ items, style }: { items: (string | undefined)[]; style?: CSSProperties }): ReactNode {
  const visible = items.filter((item): item is string => Boolean(item))
  if (visible.length === 0) return null
  return (
    <div className="meta-row" style={style} title={visible.join('  ·  ')}>
      {visible.join('  ·  ')}
    </div>
  )
}

/// Überschrift über einer Gruppe in der Dokumentliste.
export function GroupHeader({
  title,
  subtitle,
  trailing
}: {
  title: string
  subtitle?: string
  trailing?: string
}): ReactNode {
  return (
    <div className="group-header">
      <div className="group-header-text">
        <div className="group-header-title truncate">{title}</div>
        {subtitle ? <div className="group-header-subtitle truncate">{subtitle}</div> : null}
      </div>
      {trailing ? <div className="group-header-trailing mono">{trailing}</div> : null}
    </div>
  )
}

export function roleTintClass(role: Role): string {
  return `tint-${role}`
}

/// Ladeanzeige, wie sie an allen Vorschauen erscheint.
export function LoadingPane({ label }: { label?: string }): ReactNode {
  return (
    <div className="loading-pane">
      <div className="spinner" />
      {label ? <span className="text-secondary">{label}</span> : null}
    </div>
  )
}
