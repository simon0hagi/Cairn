//
//  DocumentListView.tsx
//  Cairn
//
//  Die mittlere Spalte ist eine Materialsammlung, keine Tabelle. Was ein
//  Dokument ist, erkennt man am Blatt — deshalb trägt jede Karte das
//  Vorschaubild der ersten Seite, und alles andere ordnet sich darum.
//
//  Zwei Darstellungen, umschaltbar in der eigenen Kopfzeile der Spalte:
//  „Liste" für das schnelle Überfliegen, „Raster" als Galerie. Beide bauen auf
//  denselben Karten, denselben Abschnitten und derselben Tastaturführung auf.
//  Links und Rechts bleiben in der Zeile, Auf und Ab springen eine Reihe.
//
//  Ein Rechtsklick auf eine Karte hängt das Blatt an eine andere Rolle —
//  etwa ein Übungsblatt, das im Ordner der Altklausuren liegt. Geschrieben
//  wird das nach `.cairn/state.json`; der Ordner bleibt unangetastet.
//

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode
} from 'react'

import {
  documentByteSize,
  groupIsFlat,
  isStale,
  primaryFacet,
  sortedFacets,
  type RoleSection,
  type StudyDocument
} from '@shared/document'
import { facetFileName, type Facet } from '@shared/facet'
import { formatBytes, formatDocuments, formatFiles, formatMoment, formatPages } from '@shared/format'
import { allDocuments, sectionForRole, type StudyModule } from '@shared/module'
import { roleDisplayName, roleSortOrder, roles, type Role } from '@shared/role'
import { isDone, isPending, openTaskCount } from '@shared/state'

import { useModuleState } from '../moduleState'
import DocumentThumbnail from '../preview/DocumentThumbnail'
import { usePageFacts } from '../preview/thumbnails'
import { useStore } from '../store'
import { EmptyState } from './EmptyState'
import { FacetChip, GroupHeader, MetaRow, OverflowChip, StaleBadge, TintedIcon } from './Theme'
import type { RoleSelection } from './RoleSidebar'
import {
  Check,
  CircleCheck,
  Flag,
  Folder,
  Inbox,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Star,
  roleIcon
} from './icons'

type ColumnLayout = 'list' | 'grid'

/// Breite der Vorschaufläche in der Liste — das Blatt darin misst gut 47 px.
const listSheetWidth = 52
/// Wunschbreite einer Rasterkachel; die Spaltenzahl ergibt sich daraus.
const gridTileTarget = 168

interface DisplayGroup {
  id: string
  role: Role
  title?: string
  subtitle?: string
  documents: StudyDocument[]
}

/// Wo das Rollenmenü steht und welchem Blatt es gilt.
interface RoleMenuSpot {
  documentId: string
  title: string
  role: Role
  x: number
  y: number
}

export default function DocumentListView({
  module,
  scanned,
  roleSelection,
  selection,
  onSelect,
  onVisibleChange
}: {
  module: StudyModule
  /// Das Modul, wie der Scanner es gelesen hat — ohne die Rollen, die der
  /// Nutzer von Hand vergeben hat. Nur daraus lässt sich zurücksetzen.
  scanned: StudyModule
  roleSelection: RoleSelection
  selection?: string
  onSelect: (id: string) => void
  /// Meldet die Reihenfolge der sichtbaren Blätter nach oben, damit Strg+Pfeil
  /// genau der Liste folgt, die man vor sich hat.
  onVisibleChange: (ids: string[]) => void
}): ReactNode {
  const store = useStore()
  const moduleState = useModuleState()
  const [query, setQuery] = useState('')
  const [roleMenu, setRoleMenu] = useState<RoleMenuSpot | undefined>(undefined)
  const [layout, setLayout] = useState<ColumnLayout>(
    () => (localStorage.getItem('documents.columnLayout') as ColumnLayout | null) ?? 'list'
  )
  const [measuredWidth, setMeasuredWidth] = useState(372)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    localStorage.setItem('documents.columnLayout', layout)
  }, [layout])

  // Die Spaltenzahl im Raster hängt an der gemessenen Breite; ohne Messung
  // gäbe es keine Zeilenstruktur für die Pfeiltasten.
  useLayoutEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width
      if (width) setMeasuredWidth(width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const visibleSections = useMemo<RoleSection[]>(() => {
    if (roleSelection === 'all' || roleSelection === 'flagged' || roleSelection === 'done') {
      return [...module.sections].sort((lhs, rhs) => roleSortOrder(lhs.role) - roleSortOrder(rhs.role))
    }
    const section = sectionForRole(module, roleSelection)
    return section ? [section] : []
  }, [module, roleSelection])

  const groups = useMemo<DisplayGroup[]>(() => {
    const needle = query.trim().toLocaleLowerCase('de')
    const showsRole =
      roleSelection === 'all' || roleSelection === 'flagged' || roleSelection === 'done'
    const result: DisplayGroup[] = []

    const passes = (id: string): boolean => {
      if (roleSelection === 'flagged') return isPending(moduleState.entry(id))
      if (roleSelection === 'done') return isDone(moduleState.entry(id))
      return true
    }

    for (const section of visibleSections) {
      for (const group of section.groups) {
        const candidates = group.documents.filter((document) => passes(document.id))
        const documents =
          needle.length === 0
            ? candidates
            : candidates.filter(
                (document) =>
                  document.title.toLocaleLowerCase('de').includes(needle) ||
                  document.facets.some((facet) =>
                    facetFileName(facet).toLocaleLowerCase('de').includes(needle)
                  )
              )
        if (documents.length === 0) continue

        const flat = groupIsFlat(group)
        const title = showsRole
          ? flat
            ? roleDisplayName(section.role)
            : `${roleDisplayName(section.role)} — ${group.title}`
          : flat
            ? undefined
            : group.title

        const entry: DisplayGroup = {
          id: `${section.role}/${group.id}`,
          role: section.role,
          documents
        }
        if (title) entry.title = title
        if (title && group.subtitle) entry.subtitle = group.subtitle
        result.push(entry)
      }
    }
    return result
  }, [visibleSections, query, roleSelection, moduleState])

  const innerWidth = Math.max(0, measuredWidth - 24)
  /// Zwei Spalten sind das Minimum — eine einzelne wäre kein Raster, sondern
  /// eine Liste mit sehr großen Bildern.
  const columnCount =
    innerWidth > 240 ? Math.min(4, Math.max(2, Math.round(innerWidth / gridTileTarget))) : 1
  const tileWidth = Math.max(120, Math.floor((innerWidth - 12 * (columnCount - 1)) / columnCount))
  const gridSheetWidth = Math.max(96, tileWidth - 16)

  const visibleIds = useMemo(
    () => groups.flatMap((group) => group.documents.map((document) => document.id)),
    [groups]
  )
  useEffect(() => {
    onVisibleChange(visibleIds)
  }, [visibleIds, onVisibleChange])

  const rows = useMemo<string[][]>(() => {
    if (layout === 'list') return groups.flatMap((group) => group.documents.map((document) => [document.id]))
    return groups.flatMap((group) => chunk(group.documents, columnCount).map((row) => row.map((d) => d.id)))
  }, [groups, layout, columnCount])

  const select = useCallback(
    (id: string | undefined) => {
      if (!id) return
      onSelect(id)
    },
    [onSelect]
  )

  const openRoleMenu = useCallback(
    (document: StudyDocument, event: MouseEvent<HTMLDivElement>) => {
      event.preventDefault()
      select(document.id)
      setRoleMenu({
        documentId: document.id,
        title: document.title,
        role: document.role,
        x: event.clientX,
        y: event.clientY
      })
    },
    [select]
  )

  // Die Auswahl kann auch von außen kommen — etwa beim Sprung zum Merkblatt.
  // Dann muss die Liste hinterherziehen, sonst steht die Karte im Nichts.
  useEffect(() => {
    if (!selection) return
    scrollRef.current
      ?.querySelector<HTMLElement>(`[data-document-id="${cssEscape(selection)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [selection, groups])

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const direction =
        event.key === 'ArrowUp'
          ? 'up'
          : event.key === 'ArrowDown'
            ? 'down'
            : event.key === 'ArrowLeft'
              ? 'left'
              : event.key === 'ArrowRight'
                ? 'right'
                : undefined
      if (!direction) return
      if (rows.length === 0) return
      event.preventDefault()

      let rowIndex = rows.findIndex((row) => selection !== undefined && row.includes(selection))
      if (rowIndex < 0) {
        select(direction === 'up' || direction === 'left' ? rows[rows.length - 1].at(-1) : rows[0][0])
        return
      }
      let column = rows[rowIndex].indexOf(selection as string)
      if (column < 0) column = 0

      switch (direction) {
        case 'up':
          if (rowIndex === 0) return
          rowIndex -= 1
          column = Math.min(column, rows[rowIndex].length - 1)
          break
        case 'down':
          if (rowIndex + 1 >= rows.length) return
          rowIndex += 1
          column = Math.min(column, rows[rowIndex].length - 1)
          break
        case 'left':
          if (column > 0) column -= 1
          else if (rowIndex > 0) {
            rowIndex -= 1
            column = rows[rowIndex].length - 1
          } else return
          break
        case 'right':
          if (column + 1 < rows[rowIndex].length) column += 1
          else if (rowIndex + 1 < rows.length) {
            rowIndex += 1
            column = 0
          } else return
          break
      }
      select(rows[rowIndex][column])
    },
    [rows, selection, select]
  )

  const count = groups.reduce((sum, group) => sum + group.documents.length, 0)
  const columnTitle =
    roleSelection === 'all'
      ? 'Alle Dokumente'
      : roleSelection === 'flagged'
        ? 'Vorgemerkt'
        : roleSelection === 'done'
          ? 'Erledigt'
          : roleDisplayName(roleSelection)

  return (
    <div className="document-column column-background">
      <header className="column-header bar-surface">
        <span className="column-header-title truncate">{columnTitle}</span>
        <span className="column-header-count text-secondary">{formatDocuments(count)}</span>
        <div className="column-header-spacer" />
        <div className="segmented" role="group" aria-label="Darstellung">
          <button
            className={layout === 'list' ? 'is-active' : ''}
            title="Liste"
            onClick={() => setLayout('list')}
          >
            <List size={13} strokeWidth={2} aria-hidden />
          </button>
          <button
            className={layout === 'grid' ? 'is-active' : ''}
            title="Raster"
            onClick={() => setLayout('grid')}
          >
            <LayoutGrid size={13} strokeWidth={2} aria-hidden />
          </button>
        </div>
      </header>

      <div className="column-search">
        <Search size={13} strokeWidth={2} className="column-search-icon" aria-hidden />
        <input
          className="field column-search-field"
          type="search"
          placeholder="Dokumente filtern"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <div className="column-scroll" ref={scrollRef} tabIndex={0} onKeyDown={onKeyDown}>
        {groups.length === 0 ? (
          <div className="column-empty">
            {query.trim().length > 0 ? (
              <EmptyState icon={Search} title="Keine Treffer" message={`Kein Dokument passt zu „${query}“.`}>
                <button className="button" onClick={() => setQuery('')}>
                  Filter zurücksetzen
                </button>
              </EmptyState>
            ) : roleSelection === 'flagged' ? (
              <EmptyState
                icon={Flag}
                title="Nichts vorgemerkt"
                message="Merke dir ein Blatt mit Strg+D. Offene Aufgaben trägst du im Kopf der Detailspalte ein."
              />
            ) : roleSelection === 'done' ? (
              <EmptyState
                icon={CircleCheck}
                title="Nichts erledigt"
                message="Ein Blatt, das du geschafft hast, hakst du mit Strg+Umschalt+D ab."
              />
            ) : allDocuments(module).length === 0 ? (
              <EmptyState
                icon={Folder}
                title="Modul ohne Dokumente"
                message="In diesem Ordner hat Cairn keine Dateien gefunden, die als Lernstoff zählen."
              >
                <button className="button" onClick={() => void store.revealInExplorer(module.path)}>
                  Im Explorer zeigen
                </button>
              </EmptyState>
            ) : (
              <EmptyState
                icon={Inbox}
                title="Rolle ohne Dokumente"
                message={`Für ${columnTitle} liegt in diesem Modul nichts vor.`}
              />
            )}
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.id} className="document-section">
              {group.title ? (
                <div className="document-section-header column-background">
                  <TintedIcon icon={roleIcon(group.role)} tint={`tint-${group.role}`} size={22} />
                  <GroupHeader
                    title={group.title}
                    subtitle={group.subtitle}
                    trailing={`${group.documents.length}`}
                  />
                </div>
              ) : null}

              {layout === 'list' ? (
                <div className="document-list">
                  {group.documents.map((document) => (
                    <DocumentCard
                      key={document.id}
                      document={document}
                      layout="list"
                      sheetWidth={listSheetWidth}
                      isSelected={selection === document.id}
                      onSelect={() => select(document.id)}
                      onContextMenu={(event) => openRoleMenu(document, event)}
                    />
                  ))}
                </div>
              ) : (
                <div className="document-grid" style={{ gridTemplateColumns: `repeat(${columnCount}, ${tileWidth}px)` }}>
                  {group.documents.map((document) => (
                    <DocumentCard
                      key={document.id}
                      document={document}
                      layout="grid"
                      sheetWidth={gridSheetWidth}
                      tileWidth={tileWidth}
                      isSelected={selection === document.id}
                      onSelect={() => select(document.id)}
                      onContextMenu={(event) => openRoleMenu(document, event)}
                    />
                  ))}
                </div>
              )}
            </section>
          ))
        )}
      </div>

      {roleMenu ? (
        <RoleMenu
          spot={roleMenu}
          scannedRole={scannedRoleOf(scanned, roleMenu.documentId)}
          onClose={() => setRoleMenu(undefined)}
        />
      ) : null}
    </div>
  )
}

// MARK: - Rolle ändern

/// Die Rolle, die der Scanner aus dem Ordner gelesen hat. Nur gegen sie lässt
/// sich sagen, ob eine Zuordnung von Hand stammt.
function scannedRoleOf(module: StudyModule, documentId: string): Role | undefined {
  return allDocuments(module).find((document) => document.id === documentId)?.role
}

/// Das Rollenmenü zum Rechtsklick. Es schwebt, also ist es Glas.
function RoleMenu({
  spot,
  scannedRole,
  onClose
}: {
  spot: RoleMenuSpot
  scannedRole?: Role
  onClose: () => void
}): ReactNode {
  const moduleState = useModuleState()
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ x: spot.x, y: spot.y })

  // Das Menü darf nicht aus dem Fenster laufen; gemessen wird nach dem Setzen.
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const box = element.getBoundingClientRect()
    const x = Math.max(8, Math.min(spot.x, window.innerWidth - box.width - 8))
    const y = Math.max(8, Math.min(spot.y, window.innerHeight - box.height - 8))
    setPosition((previous) => (previous.x === x && previous.y === y ? previous : { x, y }))
  }, [spot])

  useEffect(() => {
    const dismiss = (event: Event): void => {
      if (ref.current?.contains(event.target as Node)) return
      onClose()
    }
    // `KeyboardEvent` ist in dieser Datei der React-Typ; hier ist der des Fensters gemeint.
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('mousedown', dismiss, true)
    window.addEventListener('scroll', onClose, true)
    window.addEventListener('resize', onClose)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('mousedown', dismiss, true)
      window.removeEventListener('scroll', onClose, true)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [onClose])

  const ordered = useMemo(
    () => [...roles].sort((lhs, rhs) => roleSortOrder(lhs) - roleSortOrder(rhs)),
    []
  )
  const isMoved = scannedRole !== undefined && scannedRole !== spot.role

  const assign = (role: Role): void => {
    moduleState.setRoleOverride(spot.documentId, role === scannedRole ? undefined : role)
    onClose()
  }

  return (
    <div
      ref={ref}
      className="role-menu floating-bar"
      role="menu"
      style={{ left: position.x, top: position.y }}
    >
      <div className="role-menu-header">
        <span className="role-menu-title truncate">{spot.title}</span>
        <span className="role-menu-hint text-tertiary">Blatt einordnen</span>
      </div>

      {ordered.map((role) => (
        <button
          key={role}
          className={`role-menu-item${role === spot.role ? ' is-current' : ''}`}
          role="menuitemradio"
          aria-checked={role === spot.role}
          onClick={() => assign(role)}
        >
          <TintedIcon icon={roleIcon(role)} tint={`tint-${role}`} size={20} />
          <span className="role-menu-name truncate">{roleDisplayName(role)}</span>
          {role === spot.role ? <Check size={13} strokeWidth={2.4} aria-hidden /> : null}
        </button>
      ))}

      {isMoved ? (
        <>
          <div className="divider" />
          <button
            className="role-menu-item"
            role="menuitem"
            onClick={() => {
              moduleState.setRoleOverride(spot.documentId, undefined)
              onClose()
            }}
          >
            <RefreshCw size={14} strokeWidth={2} className="role-menu-reset" aria-hidden />
            <span className="role-menu-name truncate">
              Zurück zu {roleDisplayName(scannedRole)}
            </span>
          </button>
        </>
      ) : null}
    </div>
  )
}

// MARK: - Karte

/// Ein Dokument als Gegenstand: das Blatt zuerst, dann der Name. In der Liste
/// liegt das Vorschaubild links neben Titel, Metazeile und Anhängern; im Raster
/// steht es oben, der Titel darunter.
function DocumentCard({
  document,
  layout,
  sheetWidth,
  tileWidth,
  isSelected,
  onSelect,
  onContextMenu
}: {
  document: StudyDocument
  layout: ColumnLayout
  sheetWidth: number
  tileWidth?: number
  isSelected: boolean
  onSelect: () => void
  onContextMenu: (event: MouseEvent<HTMLDivElement>) => void
}): ReactNode {
  const primary = primaryFacet(document)
  const { pageCount } = usePageFacts(primary)
  const stale = isStale(document)

  const moduleState = useModuleState()
  const entry = moduleState.entry(document.id)
  const open = openTaskCount(entry)
  const done = isDone(entry)
  const isReference = moduleState.state.referenceDocument === document.id

  /// Höchstzahl an Anhängern, bevor der Rest zu einem Zähler zusammenfällt.
  /// Vier deckt den dichtesten Fall vollständig ab — eine Probeklausur mit
  /// Blatt, Lösungen, Korrektur und Quellen. Im Raster bleibt es bei zwei,
  /// damit alle Kacheln gleich hoch stehen.
  const chipLimit = layout === 'list' ? 4 : 2
  const allChips = chipsFor(document)
  const visible = allChips.length > chipLimit ? allChips.slice(0, chipLimit - 1) : allChips
  const hidden = allChips.length - visible.length

  const tooltip = [
    document.title,
    sortedFacets(document)
      .map((facet) => facet.label ?? facetFileName(facet))
      .join(', '),
    done ? `Erledigt ${formatMoment(entry.doneAt ?? 0)}` : undefined,
    '',
    'Rechtsklick: Blatt einordnen'
  ]
    .filter((line) => line !== undefined)
    .join('\n')

  const meta = [
    pageCount !== undefined ? formatPages(pageCount) : undefined,
    formatFiles(document.facets.length),
    formatBytes(documentByteSize(document))
  ]

  return (
    <div
      className={`document-card row-surface${isSelected ? ' is-selected' : ''}${
        done ? ' is-done' : ''
      } is-${layout}`}
      style={tileWidth ? { width: tileWidth } : undefined}
      data-document-id={document.id}
      title={tooltip}
      role="button"
      aria-selected={isSelected}
      onClick={onSelect}
      onContextMenu={onContextMenu}
    >
      <PaperWell document={document} width={sheetWidth} showsStale={layout === 'grid' && stale} />

      <div className="document-card-body">
        {layout === 'list' ? (
          <div className="document-card-headline">
            <span className="document-card-title truncate">{document.title}</span>
            {done ? (
              <CircleCheck
                size={12}
                strokeWidth={2.2}
                className="card-done"
                aria-label={`Erledigt ${formatMoment(entry.doneAt ?? 0)}`}
              />
            ) : null}
            {isReference ? (
              <Star size={12} strokeWidth={2} className="card-mark tint-accent" aria-label="Merkblatt" />
            ) : null}
            {!done && (entry.flagged || open > 0) ? (
              <span className="card-flag" title={open > 0 ? `${open} offen` : 'Vorgemerkt'}>
                <Flag size={11} strokeWidth={2} aria-hidden />
                {open > 0 ? <span className="mono">{open}</span> : null}
              </span>
            ) : null}
            {stale ? <StaleBadge compact /> : null}
          </div>
        ) : (
          <div className="document-card-title clamp-2">{document.title}</div>
        )}

        {layout === 'list' ? <MetaRow items={meta} /> : null}

        <div className="chip-flow">
          {visible.map((facet) => (
            <FacetChip key={facet.path} facet={facet} />
          ))}
          {hidden > 0 ? <OverflowChip count={hidden} /> : null}
          {layout === 'grid' && done ? (
            <CircleCheck
              size={11}
              strokeWidth={2.2}
              className="card-done"
              aria-label={`Erledigt ${formatMoment(entry.doneAt ?? 0)}`}
            />
          ) : null}
          {layout === 'grid' && !done && (entry.flagged || open > 0) ? (
            <span className="card-flag" title={open > 0 ? `${open} offen` : 'Vorgemerkt'}>
              <Flag size={11} strokeWidth={2} aria-hidden />
              {open > 0 ? <span className="mono">{open}</span> : null}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/// Das Blatt in seiner Ablage. Die Kachel bekommt eine feste, für alle Karten
/// gleiche Fläche, damit Reihen im Raster auf einer Linie enden. Hochformat
/// füllt sie fast ganz, Querformat sitzt mittig darin.
function PaperWell({
  document,
  width,
  showsStale
}: {
  document: StudyDocument
  width: number
  showsStale: boolean
}): ReactNode {
  const height = Math.round(width * 1.28)
  const sheetWidth = Math.round(width * 0.9)

  return (
    <div className={`paper-well tint-${document.role}`} style={{ width, height }}>
      <DocumentThumbnail document={document} width={sheetWidth} />
      {showsStale ? (
        <span className="paper-well-badge">
          <StaleBadge compact />
        </span>
      ) : null}
    </div>
  )
}

// MARK: - Beiwerk

/// Die Facetten, wie sie auf der Karte erscheinen. Quellen sind zusammengefasst:
/// Ein Lernblatt trägt bis zu drei Quelldateien, deren Einzelbeschriftungen lang
/// und in der Liste wenig wert sind. Der Umschalter im Detail zeigt sie weiterhin
/// einzeln.
function chipsFor(document: StudyDocument): Facet[] {
  const sorted = sortedFacets(document)
  const result = sorted.filter((facet) => facet.kind !== 'source')
  const sources = sorted.filter((facet) => facet.kind === 'source')
  const first = sources[0]
  if (first) {
    result.push(sources.length > 1 ? { ...first, label: `Quellen · ${sources.length}` } : first)
  }
  return result
}

function chunk<T>(items: T[], size: number): T[][] {
  const width = Math.max(1, size)
  const rows: T[][] = []
  for (let index = 0; index < items.length; index += width) {
    rows.push(items.slice(index, index + width))
  }
  return rows
}

function cssEscape(value: string): string {
  return value.replace(/["\\]/g, '\\$&')
}
