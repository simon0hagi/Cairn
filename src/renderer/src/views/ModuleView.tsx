//
//  ModuleView.tsx
//  Cairn
//
//  Drei Spalten: Rolle, Dokument, Facette. Die zuletzt gesehene PDF-Seite wird
//  auf Modulebene gemerkt, damit ein Rücksprung dort landet, wo man aufhörte.
//
//  Hier liegt auch der Sprung zum Merkblatt: Strg+M merkt sich, wo man stand,
//  springt zum Merkblatt samt Merkstelle, und Strg+M bringt einen zurück.
//
//  Über allem liegt der Lesemodus. Er verdeckt den gesamten Fensterinhalt —
//  Seitenleiste, Liste und Werkzeugleiste inbegriffen —, bleibt aber ein
//  Overlay: Auswahl und Rollstand der Spalten überleben ihn. Strg+Eingabe
//  öffnet ihn und schließt ihn wieder.
//
//  Die Rollen, die der Nutzer von Hand vergeben hat, werden hier über das
//  gescannte Modul gelegt: der Ordner bleibt, wie er ist, verschoben wird nur
//  die Sicht darauf.
//

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode
} from 'react'

import { facetOfKind, hasSolution, primaryFacet, type StudyDocument } from '@shared/document'
import type { Facet } from '@shared/facet'
import { facetDisplayLabel, facetFileName } from '@shared/facet'
import { formatBytes, formatFiles } from '@shared/format'
import type { MenuCommand } from '@shared/ipc'
import {
  allDocuments,
  sectionForRole,
  staleDocuments,
  withRoleOverrides,
  type StudyModule
} from '@shared/module'
import { moduleRelative } from '@shared/paths'
import { roleDisplayName } from '@shared/role'
import { isDone, isPending } from '@shared/state'

import { updateMenuState, useMenuCommand } from '../menu'
import { useModuleState } from '../moduleState'
import type { MarkSpot, PdfViewHandle } from '../preview/PdfView'
import { useStore } from '../store'
import { captureToCowork } from './cowork'
import DocumentDetailView from './DocumentDetailView'
import DocumentListView from './DocumentListView'
import { EmptyState } from './EmptyState'
import { startOfDocument, type ViewSpot } from './PdfPreview'
import ReaderView from './ReaderView'
import RoleSidebar, { type RoleSelection } from './RoleSidebar'
import { CountdownBadge } from './Theme'
import { ChevronLeft, Folder, PanelRight, RefreshCw } from './icons'

const sidebarBounds = { min: 224, ideal: 252, max: 320 }
const listBounds = { min: 300, ideal: 372, max: 520 }

export default function ModuleView({ module: scanned }: { module: StudyModule }): ReactNode {
  const store = useStore()
  const moduleState = useModuleState()

  // Erst das Manifest, dann der eigene Zustand: was der Nutzer im Fenster
  // umgehängt hat, sticht die von Hand gepflegte Datei.
  const manifestOverrides = store.manifest?.roleOverrides
  const stateOverrides = moduleState.state.roleOverrides
  const module = useMemo(
    () => withRoleOverrides(scanned, { ...manifestOverrides, ...stateOverrides }),
    [scanned, manifestOverrides, stateOverrides]
  )

  const [roleSelection, setRoleSelection] = useState<RoleSelection>('all')
  const [documentId, setDocumentId] = useState<string | undefined>(undefined)
  /// Die gewählte Facette gehört hierher, nicht in die Detailspalte: der
  /// Lesemodus zeigt dieselbe Datei, und Strg+L soll beide umschalten.
  const [facetPath, setFacetPath] = useState<string | undefined>(undefined)
  const [isReaderOpen, setReaderOpen] = useState(false)
  const [sidebarWidth, setSidebarWidth] = useState(sidebarBounds.ideal)
  const [listWidth, setListWidth] = useState(listBounds.ideal)
  /// Wohin Strg+M zurückspringt, wenn man beim Merkblatt steht.
  const [returnTo, setReturnTo] = useState<string | undefined>(undefined)
  /// Facette, zu der Strg+L zurückführt.
  const solutionReturn = useRef<string | undefined>(undefined)
  /// Meldung, wenn ein Ausschnitt nicht bei Cowork ankam.
  const [captureFailure, setCaptureFailure] = useState<string | undefined>(undefined)
  /// Wo man in jeder Datei zuletzt stand — Seite und Rollstand. Ohne den
  /// Rollstand landete ein Rücksprung wieder am Anfang der Seite.
  const spotMemory = useRef(new Map<string, ViewSpot>())

  const documents = useMemo(() => allDocuments(module), [module])
  const selectedDocument = useMemo(
    () => documents.find((document) => document.id === documentId),
    [documents, documentId]
  )

  const currentFacet = useMemo(() => {
    if (!selectedDocument) return undefined
    return selectedDocument.facets.find((facet) => facet.path === facetPath) ?? primaryFacet(selectedDocument)
  }, [selectedDocument, facetPath])

  const reference = moduleState.state.referenceDocument
  const hasReference = reference !== undefined && documents.some((document) => document.id === reference)

  // Ein anderes Blatt fängt bei seiner primären Facette an.
  useEffect(() => {
    setFacetPath(undefined)
    solutionReturn.current = undefined
  }, [documentId])

  // Ohne Facette gibt es nichts zu lesen.
  useEffect(() => {
    if (!currentFacet) setReaderOpen(false)
  }, [currentFacet])

  // Die Merkstelle gilt für eine bestimmte Facette; nur dort wird sie gezeigt.
  // Detailspalte und Lesemodus zeigen dieselbe — deshalb steht sie hier.
  const entry = selectedDocument ? moduleState.entry(selectedDocument.id) : undefined
  const currentRelative = currentFacet ? moduleRelative(module.path, currentFacet.path) : undefined
  const stored = entry?.mark
  // Fest gehalten, nicht bei jedem Durchlauf neu gebaut: die Fläche hängt den
  // Rückweg von Strg+E an diesem Wert auf.
  const visibleMark = useMemo<MarkSpot | undefined>(() => {
    if (!stored || !currentRelative) return undefined
    if (moduleRelative(module.path, stored.facet) !== currentRelative) return undefined
    return stored.rect ? { page: stored.page, rect: stored.rect } : { page: stored.page }
  }, [stored, currentRelative, module.path])

  const applyMark = useCallback(
    (spot: MarkSpot) => {
      if (!selectedDocument || !currentRelative) return
      moduleState.setMark(selectedDocument.id, {
        facet: currentRelative,
        page: spot.page,
        ...(spot.rect ? { rect: spot.rect } : {})
      })
    },
    [selectedDocument, currentRelative, moduleState]
  )

  // Wechselt die Rolle, muss eine Auswahl weichen, die nicht mehr sichtbar ist.
  useEffect(() => {
    if (!documentId) return
    const visible =
      roleSelection === 'all'
        ? documents
        : roleSelection === 'flagged'
          ? documents.filter((document) => isPending(moduleState.entry(document.id)))
          : roleSelection === 'done'
            ? documents.filter((document) => isDone(moduleState.entry(document.id)))
            : (sectionForRole(module, roleSelection)?.groups.flatMap((group) => group.documents) ?? [])
    if (!visible.some((document) => document.id === documentId)) setDocumentId(undefined)
  }, [roleSelection, module, documents, documentId, moduleState])

  const readSpot = useCallback(
    (path: string): ViewSpot => spotMemory.current.get(path) ?? startOfDocument,
    []
  )
  const writeSpot = useCallback((path: string, spot: ViewSpot): void => {
    spotMemory.current.set(path, spot)
  }, [])

  /// Die Blätter in der Reihenfolge, in der sie gerade in der Liste stehen —
  /// Rolle und Filter eingerechnet. Strg+Pfeil folgt genau dieser Reihenfolge,
  /// damit „nächstes Blatt" heißt, was man sieht.
  const visibleIds = useRef<string[]>([])
  const onVisibleChange = useCallback((ids: string[]) => {
    visibleIds.current = ids
    updateMenuState({ canStepDocuments: ids.length > 1 })
  }, [])

  /// Ein Blatt weiter oder zurück. An den Enden ist Schluss; ein Umlauf würde
  /// beim Durchblättern unbemerkt von vorn beginnen.
  const stepDocument = useCallback(
    (delta: number) => {
      const ids = visibleIds.current
      if (ids.length === 0) return
      const index = documentId ? ids.indexOf(documentId) : -1
      const next = index < 0 ? (delta > 0 ? ids[0] : ids[ids.length - 1]) : ids[index + delta]
      if (!next) return
      // Der Lesemodus zeigt die gewählte Facette und zieht von selbst mit.
      setDocumentId(next)
    },
    [documentId]
  )

  const assignReference = useCallback(
    (id: string) => {
      moduleState.setReferenceDocument(reference === id ? undefined : id)
    },
    [moduleState, reference]
  )

  /// Hin zum Merkblatt, beim zweiten Mal zurück zum vorherigen Dokument. Das
  /// Merkblatt ist ein anderes Blatt; die Merkstelle sitzt auf dem Blatt, das
  /// gerade offen ist. Beide bleiben getrennt und haben ihr eigenes Kürzel.
  const jumpToReference = useCallback(() => {
    if (!reference || !hasReference) return

    if (documentId === reference) {
      if (returnTo) {
        setDocumentId(returnTo)
        setReturnTo(undefined)
      }
      return
    }

    setReturnTo(documentId)
    setRoleSelection('all')
    setDocumentId(reference)
  }, [reference, hasReference, documentId, returnTo])

  /// Hin zur Lösung, beim zweiten Druck zurück auf die Facette, von der man
  /// kam. Die Stelle, an der man dort stand, liegt in der Rollerinnerung und
  /// stellt sich beim Wechsel von selbst wieder her.
  const toggleSolution = useCallback(() => {
    if (!selectedDocument || !currentFacet) return
    const solution = facetOfKind(selectedDocument, 'solution')
    if (!solution) return

    if (currentFacet.path === solution.path) {
      const back = solutionReturn.current
      solutionReturn.current = undefined
      setFacetPath(back ?? primaryFacet(selectedDocument)?.path)
      return
    }
    solutionReturn.current = currentFacet.path
    setFacetPath(solution.path)
  }, [selectedDocument, currentFacet])

  const onCommand = useCallback(
    (command: MenuCommand) => {
      if (command === 'module.reveal') void store.revealInExplorer(module.path)
      else if (command === 'reference.jump') jumpToReference()
      else if (command === 'document.next') stepDocument(1)
      else if (command === 'document.previous') stepDocument(-1)
      else if (command === 'solution.show') toggleSolution()
      // Derselbe Griff öffnet und schließt.
      else if (command === 'reader.open') setReaderOpen((open) => !open && currentFacet !== undefined)
    },
    [store, module.path, jumpToReference, stepDocument, toggleSolution, currentFacet]
  )
  useMenuCommand(onCommand)

  useEffect(() => {
    updateMenuState({ hasReference })
  }, [hasReference])

  useEffect(() => {
    updateMenuState({ isReaderOpen })
  }, [isReaderOpen])

  /// Der Ausschnitt aus dem Lesemodus. Gezeichnet wird er dort — nur die
  /// Fläche kennt das geladene PDF —, abgelegt und übergeben hier.
  const captureFromReader = useCallback(
    async (view: PdfViewHandle | null, spot: MarkSpot): Promise<void> => {
      if (!selectedDocument || !entry) return
      const failure = await captureToCowork(
        {
          view,
          spot,
          moduleName: module.name,
          modulePath: module.path,
          document: selectedDocument,
          entry
        },
        store.openInCowork
      )
      if (failure) setCaptureFailure(failure)
    },
    [selectedDocument, entry, module.name, module.path, store.openInCowork]
  )

  const subtitle = useMemo(() => {
    const parts = [formatFiles(module.fileCount), formatBytes(module.byteSize)]
    const stale = staleDocuments(module).length
    if (stale > 0) parts.push(stale === 1 ? '1 veraltetes PDF' : `${stale} veraltete PDFs`)
    return parts.join(' · ')
  }, [module])

  return (
    <div className="module-view">
      <header className="module-toolbar bar-surface">
        <button className="icon-button" title="Modul schließen" onClick={store.close}>
          <ChevronLeft size={16} strokeWidth={2} aria-hidden />
        </button>

        <div className="module-toolbar-title">
          <span className="module-toolbar-name truncate">{module.name}</span>
          <span className="module-toolbar-subtitle truncate">{subtitle}</span>
        </div>

        <div className="module-toolbar-actions">
          {store.daysUntilExam !== undefined ? (
            <CountdownBadge days={store.daysUntilExam} title={store.manifest?.examTitle} />
          ) : null}
          {store.isLoading ? <div className="spinner" /> : null}
          <button
            className="icon-button"
            title="Modul neu einlesen (Strg+R)"
            disabled={store.isLoading}
            onClick={() => void store.reload()}
          >
            <RefreshCw size={15} strokeWidth={2} aria-hidden />
          </button>
          <button
            className="icon-button"
            title="Modulordner im Explorer zeigen"
            onClick={() => void store.revealInExplorer(module.path)}
          >
            <Folder size={15} strokeWidth={2} aria-hidden />
          </button>
        </div>
      </header>

      <div className="module-columns">
        <div className="module-column" style={{ width: sidebarWidth }}>
          <RoleSidebar module={module} selection={roleSelection} onSelect={setRoleSelection} />
        </div>
        <Splitter width={sidebarWidth} bounds={sidebarBounds} onResize={setSidebarWidth} />

        <div className="module-column" style={{ width: listWidth }}>
          <DocumentListView
            module={module}
            scanned={scanned}
            roleSelection={roleSelection}
            selection={documentId}
            onSelect={setDocumentId}
            onVisibleChange={onVisibleChange}
          />
        </div>
        <Splitter width={listWidth} bounds={listBounds} onResize={setListWidth} />

        <div className="module-detail">
          <Detail
            module={module}
            document={selectedDocument}
            facet={currentFacet}
            onSelectFacet={setFacetPath}
            isReference={selectedDocument?.id === reference}
            isReaderOpen={isReaderOpen}
            mark={visibleMark}
            onMarkChange={applyMark}
            readSpot={readSpot}
            writeSpot={writeSpot}
            onOpenReader={() => setReaderOpen(true)}
            onToggleSolution={toggleSolution}
            onAssignReference={assignReference}
          />
        </div>
      </div>

      {moduleState.errorMessage || captureFailure ? (
        <div className="module-error floating-bar">
          {moduleState.errorMessage ?? captureFailure}
          <button
            className="button is-link"
            onClick={() => {
              moduleState.dismissError()
              setCaptureFailure(undefined)
            }}
          >
            Schließen
          </button>
        </div>
      ) : null}

      {isReaderOpen && currentFacet && selectedDocument ? (
        <ReaderView
          // Neue Datei, neuer Anfang: ohne den Schlüssel behielte der
          // Lesemodus die Seitenzahl der vorigen Datei, statt an der
          // gemerkten Stelle der neuen aufzumachen.
          key={currentFacet.path}
          facet={currentFacet}
          title={selectedDocument.title}
          subtitle={readerSubtitle(selectedDocument, currentFacet)}
          startSpot={readSpot(currentFacet.path)}
          mark={visibleMark}
          onMarkChange={applyMark}
          onSpotChange={(spot) => writeSpot(currentFacet.path, spot)}
          isFlagged={entry?.flagged === true}
          onToggleFlag={() => moduleState.toggleFlagged(selectedDocument.id)}
          isDone={entry !== undefined && isDone(entry)}
          onToggleDone={() => moduleState.toggleDone(selectedDocument.id)}
          isReference={selectedDocument.id === reference}
          onAssignReference={() => assignReference(selectedDocument.id)}
          hasSolution={hasSolution(selectedDocument)}
          isSolution={currentFacet.kind === 'solution'}
          onToggleSolution={toggleSolution}
          onCapture={captureFromReader}
          onClose={() => setReaderOpen(false)}
        />
      ) : null}
    </div>
  )
}

function Detail({
  module,
  document,
  facet,
  onSelectFacet,
  isReference,
  isReaderOpen,
  mark,
  onMarkChange,
  readSpot,
  writeSpot,
  onOpenReader,
  onToggleSolution,
  onAssignReference
}: {
  module: StudyModule
  document?: StudyDocument
  facet?: Facet
  onSelectFacet: (path: string) => void
  isReference: boolean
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
  const isEmpty = document === undefined

  // Ohne Dokument gibt es keine Facette — die Menüeinträge dazu bleiben gesperrt.
  useEffect(() => {
    if (isEmpty) {
      updateMenuState({
        hasFacet: false,
        canOpenReader: false,
        hasSolution: false,
        canSetMark: false,
        canCapture: false,
        hasMark: false,
        isFlagged: false
      })
    }
  }, [isEmpty])

  if (document) {
    return (
      <DocumentDetailView
        key={document.id}
        document={document}
        modulePath={module.path}
        moduleName={module.name}
        facet={facet}
        onSelectFacet={onSelectFacet}
        isReference={isReference}
        isReaderOpen={isReaderOpen}
        mark={mark}
        onMarkChange={onMarkChange}
        readSpot={readSpot}
        writeSpot={writeSpot}
        onOpenReader={onOpenReader}
        onToggleSolution={onToggleSolution}
        onAssignReference={onAssignReference}
      />
    )
  }

  if (allDocuments(module).length === 0) {
    return (
      <div className="detail-empty column-background">
        <EmptyState
          icon={Folder}
          title="Modul ohne Dokumente"
          message="Cairn hat in diesem Ordner nichts gefunden, was als Lernstoff zählt."
        >
          <button className="button" onClick={() => void store.revealInExplorer(module.path)}>
            Im Explorer zeigen
          </button>
        </EmptyState>
      </div>
    )
  }

  return (
    <div className="detail-empty column-background">
      <EmptyState
        icon={PanelRight}
        title="Kein Dokument gewählt"
        message="Wähle links ein Dokument. Facetten wie Lösungen erscheinen dann als eigener Umschalter."
      />
    </div>
  )
}

// MARK: - Lesemodus

function readerSubtitle(document: StudyDocument, facet: Facet): string {
  return [roleDisplayName(document.role), facetDisplayLabel(facet), facetFileName(facet)].join('  ·  ')
}

// MARK: - Spaltenteiler

/// Zieht die Grenze zwischen zwei Spalten. Die Breite bleibt zwischen Mindest-
/// und Höchstmaß; ein Doppelklick stellt das Wunschmaß wieder her.
function Splitter({
  width,
  bounds,
  onResize
}: {
  width: number
  bounds: { min: number; ideal: number; max: number }
  onResize: (width: number) => void
}): ReactNode {
  const start = useRef<{ x: number; width: number } | undefined>(undefined)

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    start.current = { x: event.clientX, width }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (!start.current) return
    const next = start.current.width + (event.clientX - start.current.x)
    onResize(Math.min(bounds.max, Math.max(bounds.min, Math.round(next))))
  }

  const onPointerUp = (event: PointerEvent<HTMLDivElement>): void => {
    start.current = undefined
    event.currentTarget.releasePointerCapture(event.pointerId)
  }

  return (
    <div
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={() => onResize(bounds.ideal)}
    />
  )
}
