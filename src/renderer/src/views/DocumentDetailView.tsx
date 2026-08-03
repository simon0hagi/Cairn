//
//  DocumentDetailView.tsx
//  Cairn
//
//  Die rechte Spalte zeigt genau eine Facette. Der Kopf trägt Rollenfarbe,
//  Titel, Metazeile und Staleness; darunter sitzt der Facetten-Umschalter,
//  dann bei Bedarf die Merkliste.
//
//  Welche Facette gezeigt wird, entscheidet ModuleView — der Lesemodus zeigt
//  dieselbe, und Strg+L schaltet beide zugleich um. Diese Ansicht meldet den
//  Wunsch über `onSelectFacet` und zeigt an, was ihr gereicht wird.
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

import { facetOfKind, isStale, sortedFacets, type StudyDocument } from '@shared/document'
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
import { roleDisplayName } from '@shared/role'
import { hasTodo, isDone, openTaskCount } from '@shared/state'

import { updateMenuState, useMenuCommand } from '../menu'
import { useModuleState } from '../moduleState'
import type { MarkSpot, PdfViewHandle } from '../preview/PdfView'
import { useStore } from '../store'
import { captureToCowork } from './cowork'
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
  Camera,
  CircleCheck,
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
  moduleName,
  facet: current,
  onSelectFacet,
  isReference,
  isReaderOpen,
  mark: visibleMark,
  onMarkChange,
  readSpot,
  writeSpot,
  onOpenReader,
  onToggleSolution,
  onAssignReference
}: {
  document: StudyDocument
  modulePath: string
  moduleName: string
  /// Die Facette, die gezeigt wird. Sie gehört ModuleView, damit der
  /// Lesemodus dieselbe zeigt.
  facet?: Facet
  onSelectFacet: (path: string) => void
  /// Wahr, wenn dieses Dokument das Merkblatt des Moduls ist.
  isReference: boolean
  /// Solange der Lesemodus offen ist, gehören Merkstellen ihm.
  isReaderOpen: boolean
  mark?: MarkSpot
  onMarkChange: (mark: MarkSpot) => void
  readSpot: (path: string) => ViewSpot
  writeSpot: (path: string, spot: ViewSpot) => void
  onOpenReader: () => void
  onToggleSolution: () => void
  onAssignReference: (documentId: string) => void
}): ReactNode {
  const store = useStore()
  const moduleState = useModuleState()
  const facets = useMemo(() => sortedFacets(document), [document])
  const entry = moduleState.entry(document.id)

  const [isTodoOpen, setTodoOpen] = useState(() => hasTodo(entry))
  const [isMarking, setMarking] = useState(false)
  /// Gesetzt, solange ein Ausschnitt gezogen wird; darin steht, welcher
  /// Aufgabe er gilt.
  const [capture, setCapture] = useState<{ task?: string } | undefined>(undefined)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const viewRef = useRef<PdfViewHandle | null>(null)

  const solution = facetOfKind(document, 'solution')
  const canSetMark = current !== undefined && facetIsPDF(current)

  const applyMark = useCallback(
    (spot: MarkSpot) => {
      onMarkChange(spot)
      setMarking(false)
    },
    [onMarkChange]
  )

  /// Ausschnitt fertig gezogen: zeichnen, ablegen, Cowork öffnen.
  const sendCapture = useCallback(
    (spot: MarkSpot) => {
      const task = capture?.task
      setCapture(undefined)
      void (async () => {
        const message = await captureToCowork(
          {
            view: viewRef.current,
            spot,
            moduleName,
            modulePath,
            document,
            entry,
            ...(task ? { task } : {})
          },
          store.openInCowork
        )
        if (message) setFailure(message)
      })()
    },
    [capture, moduleName, modulePath, document, entry, store.openInCowork]
  )

  useEffect(() => {
    updateMenuState({
      hasFacet: current !== undefined,
      canOpenReader: current !== undefined,
      hasSolution: solution !== undefined,
      canSetMark,
      canCapture: canSetMark,
      hasMark: visibleMark !== undefined,
      isFlagged: entry.flagged === true,
      isDone: isDone(entry)
    })
  }, [current, solution, canSetMark, visibleMark, entry.flagged, entry.doneAt])

  const onCommand = useCallback(
    (command: MenuCommand) => {
      switch (command) {
        case 'facet.reveal':
          if (current) void store.revealInExplorer(current.path)
          break
        case 'facet.openExternal':
          if (current) void store.openInDefaultApp(current.path)
          break
        case 'document.flag':
          moduleState.toggleFlagged(document.id)
          setTodoOpen(true)
          break
        case 'document.done':
          moduleState.toggleDone(document.id)
          break
        case 'reference.assign':
          onAssignReference(document.id)
          break
        // Merkstelle und Ausschnitt gehören im Lesemodus diesem.
        case 'mark.set':
          if (canSetMark && !isReaderOpen) {
            setCapture(undefined)
            setMarking((active) => !active)
          }
          break
        case 'mark.jump':
          if (!isReaderOpen) viewRef.current?.toggleMark()
          break
        case 'cowork.capture':
          if (canSetMark && !isReaderOpen) {
            setMarking(false)
            setCapture((active) => (active ? undefined : {}))
          }
          break
        default:
          break
      }
    },
    [current, canSetMark, isReaderOpen, store, moduleState, document.id, onAssignReference]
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
                isDone(entry) ? `Erledigt ${formatMoment(entry.doneAt ?? 0)}` : undefined,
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
              className={`icon-button${isDone(entry) ? ' is-done' : ''}`}
              title={
                isDone(entry)
                  ? `Erledigt ${formatMoment(entry.doneAt ?? 0)} — Strg+Umschalt+D hebt es auf`
                  : 'Blatt erledigt (Strg+Umschalt+D)'
              }
              onClick={() => moduleState.toggleDone(document.id)}
            >
              <CircleCheck size={15} strokeWidth={2} aria-hidden />
            </button>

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
              onClick={onToggleSolution}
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
              onClick={() => {
                setCapture(undefined)
                setMarking((active) => !active)
              }}
            >
              <Crosshair size={15} strokeWidth={2} aria-hidden />
            </button>

            <button
              className={`icon-button${capture ? ' is-on' : ''}`}
              title={
                capture
                  ? 'Bereich für den Ausschnitt ziehen; Klick nimmt die ganze Seite'
                  : 'Ausschnitt an Cowork (Strg+Umschalt+A)'
              }
              disabled={!canSetMark}
              onClick={() => {
                setMarking(false)
                setCapture((active) => (active ? undefined : {}))
              }}
            >
              <Camera size={15} strokeWidth={2} aria-hidden />
            </button>

            <button
              className="icon-button"
              title="Vollbild-Lesemodus (Strg+Eingabe)"
              disabled={!current}
              onClick={onOpenReader}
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
                  onClick={() => onSelectFacet(facet.path)}
                >
                  {facetDisplayLabel(facet)}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {isTodoOpen ? (
          <TodoPanel
            documentId={document.id}
            entry={entry}
            document={document}
            modulePath={modulePath}
            canCapture={canSetMark}
            onCapture={(task) => {
              setMarking(false)
              setCapture(task ? { task } : {})
            }}
          />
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
            isCapturing={capture !== undefined}
            onCaptureRegion={sendCapture}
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

      {capture ? (
        <div className="mark-hint floating-bar">
          {capture.task
            ? `Bereich zu „${capture.task}“ ziehen — ein Klick nimmt die ganze Seite.`
            : 'Bereich für Cowork ziehen — ein Klick nimmt die ganze Seite.'}
          <button className="button is-link" onClick={() => setCapture(undefined)}>
            Abbrechen
          </button>
        </div>
      ) : null}

      {failure ? (
        <div className="mark-hint floating-bar">
          {failure}
          <button className="button is-link" onClick={() => setFailure(undefined)}>
            Schließen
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
  isCapturing,
  onCaptureRegion,
  viewRef
}: {
  facet: Facet
  readSpot: (path: string) => ViewSpot
  writeSpot: (path: string, spot: ViewSpot) => void
  mark?: MarkSpot
  isMarking: boolean
  onMarkChange: (mark: MarkSpot) => void
  isCapturing: boolean
  onCaptureRegion: (spot: MarkSpot) => void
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
        isCapturing={isCapturing}
        onCaptureRegion={onCaptureRegion}
        viewRef={viewRef}
      />
    )
  }
  if (facetIsNotebook(facet)) return <NotebookPreview facet={facet} />
  if (facetIsMarkdown(facet)) return <MarkdownView facet={facet} />
  if (facetIsText(facet)) return <TextPreview facet={facet} />
  return <UnsupportedFacetView facet={facet} />
}
