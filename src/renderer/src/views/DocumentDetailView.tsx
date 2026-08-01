//
//  DocumentDetailView.tsx
//  Cairn
//
//  Die rechte Spalte zeigt genau eine Facette. Der Kopf trägt Rollenfarbe,
//  Titel, Metazeile und Staleness; darunter sitzt der Facetten-Umschalter,
//  dann bei Bedarf die Merkliste.
//
//  Strg+L führt zur Lösung und beim zweiten Druck zurück auf die Facette, von
//  der man kam — samt der Stelle, an der man dort stand. Der Lesemodus wird
//  nicht hier gezeigt, sondern über `onOpenReader` an ModuleView gemeldet,
//  weil er das gesamte Fenster einnimmt.
//

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from 'react'

import { facetOfKind, isStale, primaryFacet, sortedFacets, type StudyDocument } from '@shared/document'
import {
  facetDisplayLabel,
  facetFileName,
  facetIsMarkdown,
  facetIsNotebook,
  facetIsPDF,
  facetIsText,
  type Facet
} from '@shared/facet'
import { formatBytes, formatMoment } from '@shared/format'
import type { MenuCommand } from '@shared/ipc'
import { moduleRelative } from '@shared/paths'
import { roleDisplayName } from '@shared/role'
import { hasTodo, openTaskCount } from '@shared/state'

import { updateMenuState, useMenuCommand } from '../menu'
import { useModuleState } from '../moduleState'
import type { MarkSpot, PdfViewHandle } from '../preview/PdfView'
import { useStore } from '../store'
import { EmptyState, UnsupportedFacetView } from './EmptyState'
import MarkdownView from './MarkdownView'
import NotebookPreview from './NotebookPreview'
import PdfPreview, { type ViewSpot } from './PdfPreview'
import TextPreview from './TextPreview'
import TodoPanel from './TodoPanel'
import { MetaRow, StaleBadge, TintedIcon } from './Theme'
import {
  BadgeCheck,
  BookOpen,
  Crosshair,
  ExternalLink,
  File,
  Flag,
  Folder,
  MapPin,
  Star,
  roleIcon
} from './icons'

export default function DocumentDetailView({
  document,
  modulePath,
  isReference,
  isReaderOpen,
  readSpot,
  writeSpot,
  onOpenReader,
  onAssignReference
}: {
  document: StudyDocument
  modulePath: string
  /// Wahr, wenn dieses Dokument das Merkblatt des Moduls ist.
  isReference: boolean
  /// Solange der Lesemodus offen ist, gehören Merkstellen ihm.
  isReaderOpen: boolean
  readSpot: (path: string) => ViewSpot
  writeSpot: (path: string, spot: ViewSpot) => void
  onOpenReader: (facet: Facet) => void
  onAssignReference: (documentId: string) => void
}): ReactNode {
  const store = useStore()
  const moduleState = useModuleState()
  const facets = useMemo(() => sortedFacets(document), [document])
  const entry = moduleState.entry(document.id)

  /// Auswahl über den Pfad, nicht über die Facettenart — ein Dokument kann zwei
  /// Facetten derselben Art tragen, etwa zwei Quellen.
  const [selectedPath, setSelectedPath] = useState<string | undefined>(
    () => primaryFacet(document)?.path ?? facets[0]?.path
  )
  const [isTodoOpen, setTodoOpen] = useState(() => hasTodo(entry))
  const [isMarking, setMarking] = useState(false)
  const viewRef = useRef<PdfViewHandle | null>(null)
  /// Facette, zu der Strg+L zurückführt.
  const solutionReturn = useRef<string | undefined>(undefined)

  const current = useMemo(
    () => document.facets.find((facet) => facet.path === selectedPath) ?? primaryFacet(document),
    [document, selectedPath]
  )
  const solution = facetOfKind(document, 'solution')
  const canSetMark = current !== undefined && facetIsPDF(current)

  /// Hin zur Lösung, beim zweiten Druck zurück. Die Stelle, an der man stand,
  /// liegt in der Rollerinnerung und stellt sich beim Wechsel von selbst wieder her.
  const toggleSolution = useCallback(() => {
    if (!solution || !current) return
    if (current.path === solution.path) {
      const back = solutionReturn.current
      solutionReturn.current = undefined
      setSelectedPath(back ?? primaryFacet(document)?.path)
      return
    }
    solutionReturn.current = current.path
    setSelectedPath(solution.path)
  }, [solution, current, document])

  // Die Merkstelle gilt für eine bestimmte Facette; nur dort wird sie gezeigt.
  const markFacet = entry.mark ? moduleRelative(modulePath, entry.mark.facet) : undefined
  const currentRelative = current ? moduleRelative(modulePath, current.path) : undefined
  const visibleMark: MarkSpot | undefined =
    entry.mark && markFacet === currentRelative
      ? entry.mark.rect
        ? { page: entry.mark.page, rect: entry.mark.rect }
        : { page: entry.mark.page }
      : undefined

  const applyMark = useCallback(
    (spot: MarkSpot) => {
      if (!current) return
      moduleState.setMark(document.id, {
        facet: moduleRelative(modulePath, current.path),
        page: spot.page,
        ...(spot.rect ? { rect: spot.rect } : {})
      })
      setMarking(false)
    },
    [current, document.id, modulePath, moduleState]
  )

  useEffect(() => {
    updateMenuState({
      hasFacet: current !== undefined,
      canOpenReader: current !== undefined,
      hasSolution: solution !== undefined,
      canSetMark,
      hasMark: visibleMark !== undefined,
      isFlagged: entry.flagged === true
    })
  }, [current, solution, canSetMark, visibleMark, entry.flagged])

  const onCommand = useCallback(
    (command: MenuCommand) => {
      switch (command) {
        case 'facet.reveal':
          if (current) void store.revealInExplorer(current.path)
          break
        case 'facet.openExternal':
          if (current) void store.openInDefaultApp(current.path)
          break
        // Geschlossen wird in ModuleView; hier wird nur geöffnet.
        case 'reader.open':
          if (current && !isReaderOpen) onOpenReader(current)
          break
        case 'solution.show':
          toggleSolution()
          break
        case 'document.flag':
          moduleState.toggleFlagged(document.id)
          setTodoOpen(true)
          break
        case 'reference.assign':
          onAssignReference(document.id)
          break
        case 'mark.set':
          if (canSetMark && !isReaderOpen) setMarking((active) => !active)
          break
        case 'mark.jump':
          if (!isReaderOpen) viewRef.current?.toggleMark()
          break
        default:
          break
      }
    },
    [
      current,
      canSetMark,
      isReaderOpen,
      store,
      onOpenReader,
      toggleSolution,
      moduleState,
      document.id,
      onAssignReference
    ]
  )
  useMenuCommand(onCommand)

  const openTasks = openTaskCount(entry)

  return (
    <div className="detail">
      <header className="detail-header bar-surface">
        <div className="detail-header-top">
          <TintedIcon icon={roleIcon(document.role)} tint={`tint-${document.role}`} size={34} />

          <div className="detail-header-text">
            <h1 className="detail-title selectable">{document.title}</h1>
            <MetaRow
              items={[
                roleDisplayName(document.role),
                current ? facetFileName(current) : undefined,
                current ? formatBytes(current.byteSize) : undefined,
                current ? formatMoment(current.modifiedAt) : undefined,
                current?.version ? `Version ${current.version}` : undefined
              ]}
            />
          </div>

          <div className="detail-header-actions">
            {isStale(document) ? <StaleBadge /> : null}

            <button
              className={`icon-button${entry.flagged || openTasks > 0 ? ' is-on' : ''}`}
              title={
                entry.flagged || openTasks > 0
                  ? `Merkliste${openTasks > 0 ? ` — ${openTasks} offen` : ''}`
                  : 'Blatt vormerken (Strg+D)'
              }
              onClick={() => setTodoOpen((open) => !open)}
            >
              <Flag size={15} strokeWidth={2} aria-hidden />
              {openTasks > 0 ? <span className="icon-button-count mono">{openTasks}</span> : null}
            </button>

            <button
              className={`icon-button${current?.path === solution?.path ? ' is-on' : ''}`}
              title="Zur Lösung und zurück (Strg+L)"
              disabled={solution === undefined}
              onClick={toggleSolution}
            >
              <BadgeCheck size={15} strokeWidth={2} aria-hidden />
            </button>

            <button
              className={`icon-button${isReference ? ' is-on' : ''}`}
              title={
                isReference
                  ? 'Merkblatt dieses Moduls (Strg+M springt hierher)'
                  : 'Als Merkblatt festlegen (Strg+Umschalt+M)'
              }
              onClick={() => onAssignReference(document.id)}
            >
              <Star size={15} strokeWidth={2} aria-hidden />
            </button>

            <button
              className={`icon-button${visibleMark ? ' is-on' : ''}`}
              title="Zur Merkstelle und zurück (Strg+E)"
              disabled={visibleMark === undefined}
              onClick={() => viewRef.current?.toggleMark()}
            >
              <MapPin size={15} strokeWidth={2} aria-hidden />
            </button>

            <button
              className={`icon-button${isMarking ? ' is-on' : ''}`}
              title={
                isMarking
                  ? 'Bereich auf der Seite ziehen; Klick merkt die ganze Seite'
                  : 'Merkstelle setzen (Strg+Umschalt+E)'
              }
              disabled={!canSetMark}
              onClick={() => setMarking((active) => !active)}
            >
              <Crosshair size={15} strokeWidth={2} aria-hidden />
            </button>

            <button
              className="icon-button"
              title="Vollbild-Lesemodus (Strg+Eingabe)"
              disabled={!current}
              onClick={() => current && onOpenReader(current)}
            >
              <BookOpen size={15} strokeWidth={2} aria-hidden />
            </button>
            <button
              className="icon-button"
              title="Im Explorer zeigen (Strg+Umschalt+F)"
              disabled={!current}
              onClick={() => current && void store.revealInExplorer(current.path)}
            >
              <Folder size={15} strokeWidth={2} aria-hidden />
            </button>
            <button
              className="icon-button"
              title="In Standard-App öffnen (Strg+Umschalt+O)"
              disabled={!current}
              onClick={() => current && void store.openInDefaultApp(current.path)}
            >
              <ExternalLink size={15} strokeWidth={2} aria-hidden />
            </button>
          </div>
        </div>

        {facets.length > 1 ? (
          <div className="detail-facets">
            <span className="detail-facets-label">Facette</span>
            <div className="segmented" role="group" aria-label="Facette">
              {facets.map((facet) => (
                <button
                  key={facet.path}
                  className={facet.path === current?.path ? 'is-active' : ''}
                  title={
                    facet.kind === 'solution' ? `${facetFileName(facet)} — Strg+L` : facetFileName(facet)
                  }
                  onClick={() => setSelectedPath(facet.path)}
                >
                  {facetDisplayLabel(facet)}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {isTodoOpen ? (
          <TodoPanel documentId={document.id} entry={entry} document={document} modulePath={modulePath} />
        ) : null}
      </header>

      <div className="divider" />

      <div className="detail-content">
        {!current ? (
          <EmptyState icon={File} title="Keine Facette" message="Zu diesem Dokument liegt keine Datei vor." />
        ) : (
          <Preview
            facet={current}
            readSpot={readSpot}
            writeSpot={writeSpot}
            mark={visibleMark}
            isMarking={isMarking}
            onMarkChange={applyMark}
            viewRef={viewRef}
          />
        )}
      </div>

      {isMarking ? (
        <div className="mark-hint floating-bar">
          Bereich auf der Seite ziehen — ein Klick merkt die ganze Seite.
          <button className="button is-link" onClick={() => setMarking(false)}>
            Abbrechen
          </button>
        </div>
      ) : null}
    </div>
  )
}

function Preview({
  facet,
  readSpot,
  writeSpot,
  mark,
  isMarking,
  onMarkChange,
  viewRef
}: {
  facet: Facet
  readSpot: (path: string) => ViewSpot
  writeSpot: (path: string, spot: ViewSpot) => void
  mark?: MarkSpot
  isMarking: boolean
  onMarkChange: (mark: MarkSpot) => void
  viewRef: RefObject<PdfViewHandle | null>
}): ReactNode {
  if (facetIsPDF(facet)) {
    return (
      <PdfPreview
        key={facet.path}
        path={facet.path}
        startSpot={readSpot(facet.path)}
        onSpotChange={(spot) => writeSpot(facet.path, spot)}
        mark={mark}
        isMarking={isMarking}
        onMarkChange={onMarkChange}
        viewRef={viewRef}
      />
    )
  }
  if (facetIsNotebook(facet)) return <NotebookPreview facet={facet} />
  if (facetIsMarkdown(facet)) return <MarkdownView facet={facet} />
  if (facetIsText(facet)) return <TextPreview facet={facet} />
  return <UnsupportedFacetView facet={facet} />
}
