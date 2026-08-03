//
//  ReaderView.tsx
//  Cairn
//
//  Der Vollbild-Lesemodus. Das PDF füllt den Fensterinhalt, die Bedienung
//  schwebt als Glasleiste darüber und verschwindet bei Mausruhe.
//
//  Zwei Begriffe von „Vollbild" treffen hier aufeinander und bleiben getrennt:
//  die App-interne Immersion (diese Ansicht) und das Fenster-Vollbild von
//  Windows (F11). Beides ist erreichbar, keins ersetzt das andere.
//

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'

import { facetFileName, facetIsPDF, type Facet } from '@shared/facet'
import { formatPage } from '@shared/format'
import type { MenuCommand } from '@shared/ipc'

import { useMenuCommand } from '../menu'
import type { ViewSpot } from './PdfPreview'
import PdfView, {
  type MarkSpot,
  type PdfLayout,
  type PdfMatch,
  type PdfViewHandle,
  type PdfZoom
} from '../preview/PdfView'
import { usePdfDocument } from '../preview/usePdfDocument'
import { FacetChip, LoadingPane, TintedIcon } from './Theme'
import {
  BadgeCheck,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  Copy,
  Crosshair,
  File,
  FileText,
  FileWarning,
  Flag,
  MapPin,
  Maximize,
  Maximize2,
  Minimize2,
  Scan,
  Search,
  Star,
  X,
  ZoomIn,
  ZoomOut,
  facetIcon
} from './icons'

/// Sekunden ohne Eingabe, bis die Leisten verschwinden.
const idleDelay = 2600
/// Rollweite eines Tastendrucks — etwa drei Zeilen, wie im Browser.
const lineHeight = 60

/// Tasten, die im Lesemodus ihm allein gehören. Alles andere läuft weiter zur
/// Ansicht darunter — die Kürzeltabelle des Fensters greift ohnehin vorher.
const readerKeys = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  ' ',
  'Home',
  'End',
  '+',
  '=',
  '-',
  '_',
  '0'
])

export default function ReaderView({
  facet,
  title,
  subtitle,
  startSpot,
  mark,
  onMarkChange,
  onSpotChange,
  isFlagged,
  onToggleFlag,
  isDone,
  onToggleDone,
  isReference,
  onAssignReference,
  hasSolution,
  isSolution,
  onToggleSolution,
  onCapture,
  onClose
}: {
  facet: Facet
  title: string
  subtitle: string
  startSpot: ViewSpot
  /// Merkstelle, sofern sie auf dieser Facette liegt.
  mark?: MarkSpot
  onMarkChange?: (mark: MarkSpot) => void
  onSpotChange: (spot: ViewSpot) => void
  /// Vormerkung, Merkblatt und Lösung stehen auch hier — sonst wirkten die
  /// Kürzel im Lesemodus, ohne dass man es sähe.
  isFlagged: boolean
  onToggleFlag: () => void
  isDone: boolean
  onToggleDone: () => void
  isReference: boolean
  onAssignReference: () => void
  hasSolution: boolean
  isSolution: boolean
  onToggleSolution: () => void
  /// Übergibt einen Ausschnitt; gezeichnet wird er von der Fläche hier.
  onCapture: (view: PdfViewHandle | null, spot: MarkSpot) => void
  onClose: () => void
}): ReactNode {
  const isPDF = facetIsPDF(facet)
  const { document: pdf, errorMessage, isLoading } = usePdfDocument(isPDF ? facet.path : '')

  const viewRef = useRef<PdfViewHandle>(null)
  const [pageIndex, setPageIndex] = useState(startSpot.page)
  const fraction = useRef(startSpot.fraction)
  const [layout, setLayout] = useState<PdfLayout>('continuous')
  const [zoom, setZoom] = useState<PdfZoom>('fit')
  const [isChromeVisible, setChromeVisible] = useState(true)
  const [isSearchVisible, setSearchVisible] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [matches, setMatches] = useState<PdfMatch[]>([])
  const [matchPosition, setMatchPosition] = useState(0)
  const [isWindowFullScreen, setWindowFullScreen] = useState(false)
  const [isJumpOpen, setJumpOpen] = useState(false)
  const [jumpText, setJumpText] = useState('')
  const [isMarking, setMarking] = useState(false)
  const [isCapturing, setCapturing] = useState(false)

  const lastActivity = useRef(Date.now())
  const isPointerOverChrome = useRef(false)
  const searchInput = useRef<HTMLInputElement>(null)

  const pageCount = pdf?.numPages ?? 0
  const hasDocument = pageCount > 0

  const changePage = useCallback(
    (index: number) => {
      setPageIndex(index)
      onSpotChange({ page: index, fraction: fraction.current })
    },
    [onSpotChange]
  )

  const changeFraction = useCallback(
    (value: number) => {
      fraction.current = value
      onSpotChange({ page: pageIndex, fraction: value })
    },
    [onSpotChange, pageIndex]
  )

  // MARK: Fenster-Vollbild

  useEffect(() => {
    void window.cairn.isFullScreen().then(setWindowFullScreen)
    return window.cairn.onFullScreenChange(setWindowFullScreen)
  }, [])

  // MARK: Merkstelle

  const canMark = isPDF && onMarkChange !== undefined

  const applyMark = useCallback(
    (spot: MarkSpot) => {
      onMarkChange?.(spot)
      setMarking(false)
    },
    [onMarkChange]
  )

  // MARK: Ausschnitt

  const applyCapture = useCallback(
    (spot: MarkSpot) => {
      setCapturing(false)
      onCapture(viewRef.current, spot)
    },
    [onCapture]
  )

  // Merkstelle und Ausschnitt gehören hier dem Lesemodus, nicht der Vorschau
  // dahinter — sonst zöge man den Bereich auf einer verdeckten Fläche.
  const onCommand = useCallback(
    (command: MenuCommand) => {
      if (command === 'mark.set' && canMark) {
        setCapturing(false)
        setMarking((active) => !active)
      } else if (command === 'mark.jump') {
        viewRef.current?.toggleMark()
      } else if (command === 'cowork.capture' && isPDF) {
        setMarking(false)
        setCapturing((active) => !active)
      }
    },
    [canMark, isPDF]
  )
  useMenuCommand(onCommand)

  // MARK: Mausruhe

  const noteActivity = useCallback(() => {
    lastActivity.current = Date.now()
    setChromeVisible(true)
  }, [])

  const isChromePinned =
    isPointerOverChrome.current || isSearchVisible || isJumpOpen || errorMessage !== undefined || !hasDocument

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (isChromePinned) {
        lastActivity.current = Date.now()
        return
      }
      if (Date.now() - lastActivity.current >= idleDelay) setChromeVisible(false)
    }, 400)
    return () => window.clearInterval(timer)
  }, [isChromePinned])

  // MARK: Zoom

  const zoomBy = useCallback(
    (factor: number) => {
      const current = viewRef.current?.effectiveScale() ?? 1
      setZoom(Math.min(6, Math.max(0.2, Number((current * factor).toFixed(3)))))
    },
    []
  )

  // MARK: Blättern

  const goToPage = useCallback(
    (index: number) => {
      if (pageCount === 0) return
      changePage(Math.min(Math.max(index, 0), pageCount - 1))
    },
    [pageCount, changePage]
  )

  /// Stufenlos rollen. Im fortlaufenden Band ist das der Normalfall — nur in
  /// der Einzelseite bleibt der Sprung, dort gibt es nichts zu rollen.
  const scrollBy = useCallback(
    (lines: number) => {
      const view = viewRef.current
      if (!view) return
      if (layout === 'single') {
        goToPage(pageIndex + (lines > 0 ? 1 : -1))
        return
      }
      view.scrollBy(lines * lineHeight)
    },
    [layout, pageIndex, goToPage]
  )

  /// Eine Bildschirmseite weiter — etwas weniger als die volle Höhe, damit
  /// eine Zeile stehen bleibt und der Blick den Anschluss findet.
  const scrollScreen = useCallback(
    (direction: 1 | -1) => {
      const view = viewRef.current
      if (!view) return
      if (layout === 'single') {
        goToPage(pageIndex + direction)
        return
      }
      view.scrollBy(direction * Math.max(120, view.viewportHeight() * 0.9))
    },
    [layout, pageIndex, goToPage]
  )

  const stepMatch = useCallback(
    (delta: number) => {
      if (matches.length === 0) return
      const count = matches.length
      const next =
        matchPosition === 0
          ? delta >= 0
            ? 1
            : count
          : (((matchPosition - 1 + delta) % count) + count) % count + 1
      setMatchPosition(next)
      goToPage(matches[next - 1].page)
    },
    [matches, matchPosition, goToPage]
  )

  const closeSearch = useCallback(() => {
    setSearchVisible(false)
    setSearchTerm('')
    setMatches([])
    setMatchPosition(0)
    viewRef.current?.clearSearch()
  }, [])

  const openSearch = useCallback(() => {
    setSearchVisible(true)
    noteActivity()
    window.setTimeout(() => searchInput.current?.focus(), 0)
  }, [noteActivity])

  // Suche anstoßen, sobald der Begriff steht.
  useEffect(() => {
    const term = searchTerm.trim()
    if (term.length < 2) {
      setMatches([])
      setMatchPosition(0)
      viewRef.current?.clearSearch()
      return
    }
    let current = true
    const timer = window.setTimeout(() => {
      void viewRef.current?.search(term).then(() => {
        if (!current) return
      })
    }, 180)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [searchTerm])

  const onMatchesChange = useCallback((found: PdfMatch[]) => {
    setMatches(found)
    setMatchPosition(found.length > 0 ? 1 : 0)
    if (found.length > 0) setPageIndex(found[0].page)
  }, [])

  // MARK: Tastatur

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      noteActivity()

      // Liegt die Übersicht (F1) darüber, gehört ihr die Tastatur — sonst
      // schlösse Esc beides auf einmal.
      if (document.querySelector('.help-backdrop')) return

      const target = event.target as HTMLElement | null
      const isEditing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA'

      if (event.key === 'Escape') {
        event.preventDefault()
        if (isJumpOpen) setJumpOpen(false)
        else if (isMarking) setMarking(false)
        else if (isCapturing) setCapturing(false)
        else if (isSearchVisible) closeSearch()
        else onClose()
        return
      }

      if (event.key.toLowerCase() === 'f' && event.ctrlKey && !event.altKey && !event.shiftKey) {
        event.preventDefault()
        openSearch()
        return
      }

      if (isEditing) return
      // Strg+Pfeil wechselt das Blatt, nicht die Seite — das gehört der
      // Kürzeltabelle des Fensters.
      if (event.ctrlKey || event.altKey || event.metaKey) return
      if (!readerKeys.has(event.key)) return

      // Der Lesemodus liegt über der Liste, also gehört ihm die Taste allein.
      // Ohne das führen die Pfeiltasten zugleich die Auswahl in der Liste
      // weiter — und mit ihr das Blatt unter dem Lesemodus.
      event.preventDefault()
      event.stopPropagation()

      switch (event.key) {
        // Links und rechts blättern, hoch und runter rollen — so wie man es
        // von einem Betrachter erwartet.
        case 'ArrowLeft':
          goToPage(pageIndex - 1)
          return
        case 'ArrowRight':
          goToPage(pageIndex + 1)
          return
        case 'ArrowUp':
          scrollBy(-1)
          return
        case 'ArrowDown':
          scrollBy(1)
          return
        case 'PageUp':
          scrollScreen(-1)
          return
        case 'PageDown':
        case ' ':
          scrollScreen(1)
          return
        case 'Home':
          goToPage(0)
          return
        case 'End':
          goToPage(pageCount - 1)
          return
        case '+':
        case '=':
          zoomBy(1.25)
          return
        case '-':
        case '_':
          zoomBy(0.8)
          return
        case '0':
          setZoom('fit')
          return
        default:
          return
      }
    }

    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [
    pageIndex,
    pageCount,
    goToPage,
    scrollBy,
    scrollScreen,
    zoomBy,
    onClose,
    openSearch,
    closeSearch,
    isSearchVisible,
    isJumpOpen,
    isMarking,
    isCapturing,
    noteActivity
  ])

  const matchSummary = useMemo(() => {
    if (searchTerm.trim().length < 2) return ''
    if (matches.length === 0) return 'Kein Treffer'
    return `Treffer ${matchPosition} von ${matches.length}`
  }, [searchTerm, matches, matchPosition])

  const chromeClass = (edge: 'top' | 'bottom'): string =>
    `reader-chrome is-${edge}${isChromeVisible ? ' is-visible' : ''}`

  const overChrome = {
    onMouseEnter: () => {
      isPointerOverChrome.current = true
      noteActivity()
    },
    onMouseLeave: () => {
      isPointerOverChrome.current = false
      noteActivity()
    }
  }

  return (
    <div className="reader" onMouseMove={noteActivity} onWheel={noteActivity}>
      {!isPDF ? (
        <ReaderNotice
          icon={File}
          headline="Kein PDF"
          message={`Der Lesemodus zeigt PDF-Dateien. ${facetFileName(facet)} ist keine — die Datei liegt unverändert im Ordner.`}
          onClose={onClose}
        />
      ) : isLoading ? (
        <LoadingPane />
      ) : errorMessage || !pdf ? (
        <ReaderNotice
          icon={FileWarning}
          headline="PDF nicht lesbar"
          message={errorMessage ?? ''}
          onClose={onClose}
        />
      ) : (
        <PdfView
          ref={viewRef}
          document={pdf}
          layout={layout}
          zoom={zoom}
          pageIndex={pageIndex}
          onPageIndexChange={changePage}
          activeMatch={matchPosition}
          onMatchesChange={onMatchesChange}
          mark={mark}
          isMarking={isMarking}
          onMarkChange={applyMark}
          isCapturing={isCapturing}
          onCaptureRegion={applyCapture}
          startFraction={startSpot.fraction}
          onFractionChange={changeFraction}
          onZoomChange={setZoom}
          className="is-reader"
        />
      )}

      <div className="reader-overlay">
        <div className="reader-top">
          <div className={chromeClass('top')} {...overChrome}>
            <div className="reader-title floating-bar">
              <TintedIcon icon={facetIcon(facet.kind)} tint={`tint-${facet.kind}`} size={26} />
              <div className="reader-title-text">
                <div className="reader-title-headline truncate">{title}</div>
                {subtitle ? <div className="reader-title-subtitle truncate">{subtitle}</div> : null}
              </div>
              <FacetChip facet={facet} />
            </div>
          </div>

          <div className={`${chromeClass('top')} reader-top-right`} {...overChrome}>
            <div className="reader-actions floating-bar">
              <ReaderControl
                icon={Search}
                label="Suche im Dokument (Strg+F)"
                isOn={isSearchVisible}
                isEnabled={isPDF && hasDocument}
                onClick={() => (isSearchVisible ? closeSearch() : openSearch())}
              />
              <span className="reader-separator" />
              <ReaderControl
                icon={CircleCheck}
                label={
                  isDone ? 'Erledigt aufheben (Strg+Umschalt+D)' : 'Blatt erledigt (Strg+Umschalt+D)'
                }
                isOn={isDone}
                onClick={onToggleDone}
              />
              <ReaderControl
                icon={Flag}
                label={isFlagged ? 'Vormerkung aufheben (Strg+D)' : 'Blatt vormerken (Strg+D)'}
                isOn={isFlagged}
                onClick={onToggleFlag}
              />
              <ReaderControl
                icon={BadgeCheck}
                label="Zur Lösung und zurück (Strg+L)"
                isOn={isSolution}
                isEnabled={hasSolution}
                onClick={onToggleSolution}
              />
              <ReaderControl
                icon={Star}
                label={
                  isReference
                    ? 'Merkblatt dieses Moduls (Strg+M springt hierher)'
                    : 'Als Merkblatt festlegen (Strg+Umschalt+M)'
                }
                isOn={isReference}
                onClick={onAssignReference}
              />
              <ReaderControl
                icon={Camera}
                label={
                  isCapturing
                    ? 'Bereich für den Ausschnitt ziehen; Klick nimmt die ganze Seite'
                    : 'Ausschnitt an Cowork (Strg+Umschalt+A)'
                }
                isOn={isCapturing}
                isEnabled={isPDF && hasDocument}
                onClick={() => {
                  setMarking(false)
                  setCapturing((active) => !active)
                }}
              />
              <span className="reader-separator" />
              <ReaderControl
                icon={MapPin}
                label="Zur Merkstelle und zurück (Strg+E)"
                isEnabled={mark !== undefined}
                onClick={() => viewRef.current?.toggleMark()}
              />
              <ReaderControl
                icon={Crosshair}
                label={
                  isMarking
                    ? 'Bereich auf der Seite ziehen; Klick merkt die ganze Seite'
                    : 'Merkstelle setzen (Strg+Umschalt+E)'
                }
                isOn={isMarking}
                isEnabled={canMark && hasDocument}
                onClick={() => {
                  setCapturing(false)
                  setMarking((active) => !active)
                }}
              />
              <ReaderControl
                icon={isWindowFullScreen ? Minimize2 : Maximize2}
                label={isWindowFullScreen ? 'Fenster-Vollbild verlassen (F11)' : 'Fenster-Vollbild (F11)'}
                isOn={isWindowFullScreen}
                onClick={() => void window.cairn.toggleFullScreen()}
              />
              <span className="reader-separator" />
              <ReaderControl icon={X} label="Lesemodus schließen (Esc, Strg+Eingabe)" onClick={onClose} />
            </div>

            {isSearchVisible ? (
              <div className="reader-search floating-bar">
                <Search size={13} strokeWidth={2} className="text-secondary" aria-hidden />
                <input
                  ref={searchInput}
                  className="field reader-search-field"
                  type="text"
                  placeholder="Suchbegriff"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      stepMatch(event.shiftKey ? -1 : 1)
                    }
                  }}
                />
                <span className="reader-search-summary mono text-secondary">{matchSummary}</span>
                <ReaderControl
                  icon={ChevronUp}
                  label="Vorheriger Treffer"
                  isEnabled={matches.length > 0}
                  onClick={() => stepMatch(-1)}
                />
                <ReaderControl
                  icon={ChevronDown}
                  label="Nächster Treffer"
                  isEnabled={matches.length > 0}
                  onClick={() => stepMatch(1)}
                />
                <ReaderControl icon={X} label="Suche schließen" onClick={closeSearch} />
              </div>
            ) : null}
          </div>
        </div>

        {isPDF && hasDocument ? (
          <div className={chromeClass('bottom')} {...overChrome}>
            <div className="reader-navigation floating-bar">
              <ReaderControl
                icon={ChevronLeft}
                label="Seite zurück (Pfeil links)"
                isEnabled={pageIndex > 0}
                onClick={() => goToPage(pageIndex - 1)}
              />

              <div className="reader-page">
                <button
                  className="reader-page-button mono"
                  title="Sprung zu einer Seitenzahl"
                  onClick={() => {
                    setJumpText(`${pageIndex + 1}`)
                    setJumpOpen((open) => !open)
                  }}
                >
                  {formatPage(Math.min(pageIndex, Math.max(pageCount - 1, 0)), pageCount)}
                </button>

                {isJumpOpen ? (
                  <div className="reader-jump floating-bar">
                    <span className="text-secondary">Seitenzahl</span>
                    <div className="reader-jump-row">
                      <input
                        className="field reader-jump-field"
                        type="text"
                        value={jumpText}
                        autoFocus
                        onChange={(event) => setJumpText(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter') return
                          event.preventDefault()
                          const value = Number.parseInt(jumpText.trim(), 10)
                          if (Number.isFinite(value)) goToPage(value - 1)
                          setJumpOpen(false)
                        }}
                      />
                      <button
                        className="button is-prominent"
                        onClick={() => {
                          const value = Number.parseInt(jumpText.trim(), 10)
                          if (Number.isFinite(value)) goToPage(value - 1)
                          setJumpOpen(false)
                        }}
                      >
                        Springen
                      </button>
                    </div>
                    <span className="text-tertiary">1 bis {Math.max(pageCount, 1)}</span>
                  </div>
                ) : null}
              </div>

              <ReaderControl
                icon={ChevronRight}
                label="Seite vor (Pfeil rechts, Leertaste)"
                isEnabled={pageIndex + 1 < pageCount}
                onClick={() => goToPage(pageIndex + 1)}
              />

              <span className="reader-separator" />

              <ReaderControl icon={ZoomOut} label="Verkleinern (Minus)" onClick={() => zoomBy(0.8)} />
              <ReaderControl icon={Maximize} label="Einpassen (Null)" onClick={() => setZoom('fit')} />
              <ReaderControl icon={ZoomIn} label="Vergrößern (Plus)" onClick={() => zoomBy(1.25)} />
              <ReaderControl icon={Scan} label="Originalgröße" onClick={() => setZoom(1)} />

              <span className="reader-separator" />

              <div className="segmented" role="group" aria-label="Ansichtsmodus">
                <button
                  className={layout === 'single' ? 'is-active' : ''}
                  title="Einzelseite"
                  onClick={() => setLayout('single')}
                >
                  <FileText size={13} strokeWidth={2} aria-hidden />
                </button>
                <button
                  className={layout === 'continuous' ? 'is-active' : ''}
                  title="Fortlaufend"
                  onClick={() => setLayout('continuous')}
                >
                  <Copy size={13} strokeWidth={2} aria-hidden />
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}

// MARK: - Bausteine

/// Ein Knopf in einer Glasleiste — flach, mit Hinweis beim Überfahren.
function ReaderControl({
  icon: Icon,
  label,
  isOn = false,
  isEnabled = true,
  onClick
}: {
  icon: typeof Search
  label: string
  isOn?: boolean
  isEnabled?: boolean
  onClick: () => void
}): ReactNode {
  return (
    <button
      className={`icon-button${isOn ? ' is-on' : ''}`}
      title={label}
      aria-label={label}
      disabled={!isEnabled}
      onClick={onClick}
    >
      <Icon size={14} strokeWidth={2} aria-hidden />
    </button>
  )
}

/// Ruhiger Hinweis anstelle einer leeren Fläche.
function ReaderNotice({
  icon: Icon,
  headline,
  message,
  onClose
}: {
  icon: typeof File
  headline: string
  message: string
  onClose: () => void
}): ReactNode {
  return (
    <div className="reader-notice">
      <Icon size={38} strokeWidth={1.2} className="text-secondary" aria-hidden />
      <div className="reader-notice-headline">{headline}</div>
      <div className="reader-notice-message text-secondary">{message}</div>
      <button className="button is-prominent" title="Lesemodus schließen (Esc)" onClick={onClose}>
        Schließen
      </button>
    </div>
  )
}
