//
//  PdfView.tsx
//  Cairn
//
//  Die gemeinsame PDF-Fläche für Vorschau und Lesemodus. Seiten werden erst
//  gezeichnet, wenn sie in die Nähe des Sichtfensters kommen — ein Skript mit
//  200 Seiten soll das Fenster nicht blockieren.
//
//  Über jeder Seite liegt die Textschicht von pdf.js. Sie kostet wenig, macht
//  den Text auswählbar und trägt zugleich die Treffer der Suche: gefunden wird
//  im Text, hervorgehoben werden die Textstücke, die den Treffer überdecken.
//
//  Die Merkstelle liegt als eigene Auflage darüber. Ihr Bereich wird in
//  Anteilen der Seite gespeichert, nicht in Bildpunkten — sonst wanderte die
//  Markierung beim Zoomen.
//

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react'
import { TextLayer } from 'pdfjs-dist'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'

import type { Mark } from '@shared/state'

export type PdfLayout = 'single' | 'continuous'
/// `fit` passt die Seite in die Breite ein, eine Zahl ist der feste Maßstab.
export type PdfZoom = 'fit' | number

export interface PdfMatch {
  /// Nullbasierte Seitenzahl.
  page: number
  /// Indizes der Textstücke, die der Treffer überdeckt.
  items: number[]
}

export interface PdfViewHandle {
  /// Sucht im gesamten Dokument. Liefert die Zahl der Treffer.
  search(term: string): Promise<number>
  clearSearch(): void
  /// Der wirksame Maßstab — Grundlage für Vergrößern und Verkleinern.
  effectiveScale(): number
  /// Springt zur Merkstelle; beim zweiten Aufruf zurück an die Ausgangsstelle.
  toggleMark(): void
  /// Rollt um so viele Bildpunkte weiter. Die Tastatur bedient darüber das
  /// stufenlose Rollen, ohne dass die Fläche den Fokus an sich ziehen muss.
  scrollBy(delta: number): void
  /// Höhe des Sichtfensters — Grundlage fürs Blättern um eine Bildschirmseite.
  viewportHeight(): number
  /// Zeichnet eine Seite frisch und liefert sie als PNG. Ohne Bereich die
  /// ganze Seite, sonst der Ausschnitt daraus.
  capture(spot: MarkSpot): Promise<string | undefined>
}

const pagePadding = 20
const pageGap = 16
/// Maßstab, in dem ein Ausschnitt gezeichnet wird. Doppelte Auflösung liest
/// sich auch dann noch, wenn Cowork das Bild verkleinert.
const captureScale = 2
/// Obergrenze der Kantenlänge eines Ausschnitts in Bildpunkten.
const captureLimit = 4000

/// Seite und Bereich einer gemerkten Stelle, ohne den Bezug auf eine Datei —
/// den setzt die aufrufende Ansicht.
export type MarkSpot = Pick<Mark, 'page' | 'rect'>

export default forwardRef<
  PdfViewHandle,
  {
    document: PDFDocumentProxy
    layout: PdfLayout
    zoom: PdfZoom
    pageIndex: number
    onPageIndexChange: (index: number) => void
    /// 1-basiert; 0 heißt „kein Treffer aktiv".
    activeMatch?: number
    onMatchesChange?: (matches: PdfMatch[]) => void
    /// Gemerkte Stelle in diesem Dokument, sofern gesetzt.
    mark?: MarkSpot
    /// Wahr, solange der Nutzer eine Merkstelle zieht.
    isMarking?: boolean
    onMarkChange?: (mark: MarkSpot) => void
    /// Wahr, solange der Nutzer einen Ausschnitt für Cowork zieht. Beide
    /// Betriebsarten teilen sich die Fangfläche, nie beide zugleich.
    isCapturing?: boolean
    onCaptureRegion?: (spot: MarkSpot) => void
    /// Rollstand, mit dem die Fläche aufmacht — als Anteil der Höhe von
    /// `pageIndex`, nicht in Bildpunkten. Dieselbe Datei liegt zugleich in der
    /// schmalen Detailspalte und im breiten Lesemodus; ein Wert in Bildpunkten
    /// meint dort jeweils etwas anderes.
    startFraction?: number
    onFractionChange?: (fraction: number) => void
    /// Meldet einen am Zeiger geänderten Maßstab zurück an die Ansicht.
    onZoomChange?: (zoom: PdfZoom) => void
    className?: string
  }
>(function PdfView(
  {
    document: pdf,
    layout,
    zoom,
    pageIndex,
    onPageIndexChange,
    activeMatch = 0,
    onMatchesChange,
    mark,
    isMarking = false,
    onMarkChange,
    isCapturing = false,
    onCaptureRegion,
    startFraction = 0,
    onFractionChange,
    onZoomChange,
    className
  },
  ref
) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [baseSize, setBaseSize] = useState<{ width: number; height: number } | undefined>(undefined)
  const [matches, setMatches] = useState<PdfMatch[]>([])
  const [flash, setFlash] = useState(0)
  /// Zuletzt selbst angefahrene Seite und Darstellung. Meldet das Rollen eine
  /// neue Seite, gilt sie als angefahren — sonst zöge die Ansicht sie sofort
  /// wieder an den oberen Rand, und das Rollen bliebe an jeder Seitengrenze
  /// hängen, statt durchzulaufen.
  const appliedPage = useRef(pageIndex)
  const appliedLayout = useRef(layout)
  /// Rollstand vor dem Sprung zur Merkstelle; leer heißt „nicht gesprungen".
  const markReturn = useRef<number | undefined>(undefined)
  /// Der Rollstand vom letzten Besuch wird einmal angefahren, sobald die
  /// Seitenmaße stehen — vorher hätten die Platzhalter noch keine Höhe.
  const restored = useRef(false)
  /// Die Stelle, an der man steht: eine Seite, ein Anteil ihrer Höhe und ein
  /// fester Abstand in Bildpunkten. Ändert sich der Maßstab, wird sie neu
  /// angefahren — der Rollbalken erscheint erst, wenn die Seiten gezeichnet
  /// sind, und verschiebt die Breite noch einmal.
  ///
  /// Der Abstand trägt den Zeiger-Zoom: dort soll nicht der obere Rand, sondern
  /// der Punkt unter dem Zeiger liegen bleiben, und der Zeiger wandert beim
  /// Zoomen nicht mit. Beim Rollen ist er null.
  const anchor = useRef({ page: pageIndex, fraction: startFraction, offset: 0 })
  /// Waagerechter Stand beim Zeiger-Zoom. Seiten hängen nicht nebeneinander,
  /// deshalb genügt hier das Verhältnis der Maßstäbe.
  const zoomAcross = useRef<{ contentX: number; cursorX: number; from: number } | undefined>(undefined)
  /// Zeitpunkt des letzten selbst ausgelösten Rollens. Die Rollmeldung darauf
  /// darf den Anker nicht neu vermessen: solange die Seiten noch wachsen,
  /// läge die Messung daneben und der Anker wanderte mit jedem Anfahren ein
  /// Stück weiter.
  const applying = useRef(0)

  useLayoutEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width
      if (next) setWidth(next)
    })
    observer.observe(element)
    setWidth(element.clientWidth)
    return () => observer.disconnect()
  }, [])

  // Die erste Seite gibt das Maß vor, solange eine Seite noch nicht gezeichnet
  // ist. Für gesetzte Skripte stimmt das fast immer.
  useEffect(() => {
    let current = true
    void pdf.getPage(1).then((page) => {
      if (!current) return
      const viewport = page.getViewport({ scale: 1 })
      setBaseSize({ width: viewport.width, height: viewport.height })
    })
    return () => {
      current = false
    }
  }, [pdf])

  const scale = useMemo(() => {
    if (typeof zoom === 'number') return zoom
    if (!baseSize || width === 0) return 1
    return Math.max(0.1, (width - 2 * pagePadding) / baseSize.width)
  }, [zoom, baseSize, width])

  const visiblePages = useMemo(() => {
    if (layout === 'single') return [Math.min(Math.max(pageIndex, 0), pdf.numPages - 1)]
    return Array.from({ length: pdf.numPages }, (_, index) => index)
  }, [layout, pageIndex, pdf.numPages])

  // Nur ein Blättern von außen rollt — Pfeiltasten, Seitensprung, Merkstelle.
  // Eine Seite, die das Rollen selbst gemeldet hat, wird nie nachgezogen.
  useEffect(() => {
    const container = scrollRef.current
    if (!container) return
    const layoutChanged = appliedLayout.current !== layout
    if (!layoutChanged && pageIndex === appliedPage.current) return
    appliedPage.current = pageIndex
    appliedLayout.current = layout

    if (layout === 'single') {
      container.scrollTop = 0
      return
    }
    const target = container.querySelector<HTMLElement>(`[data-page="${pageIndex}"]`)
    if (!target) return
    anchor.current = { page: pageIndex, fraction: 0, offset: 0 }
    container.scrollTo({ top: Math.max(0, offsetWithin(container, target) - pageGap) })
  }, [pageIndex, layout])

  /// Die gemerkte Stelle anfahren. Gemessen wird an der Seite selbst, also
  /// gilt der Wert in jeder Breite und bei jedem Maßstab.
  const applyAnchor = useCallback(() => {
    const container = scrollRef.current
    if (!container || layout !== 'continuous') return
    const target = container.querySelector<HTMLElement>(`[data-page="${anchor.current.page}"]`)
    if (!target || target.offsetHeight === 0) return
    const next = Math.max(
      0,
      scrollTopFor(container, target, anchor.current.fraction) + anchor.current.offset
    )
    if (Math.abs(next - container.scrollTop) < 0.5) return
    applying.current = performance.now()
    container.scrollTop = next
  }, [layout])

  // Den Rollstand vom letzten Besuch einmal wiederherstellen. Erst wenn die
  // Seitenmaße stehen, haben die Platzhalter eine Höhe und der Wert trifft.
  useLayoutEffect(() => {
    const container = scrollRef.current
    if (!container || restored.current || !baseSize || width === 0) return
    restored.current = true
    appliedPage.current = pageIndex
    if (layout !== 'continuous') return
    if (pageIndex === 0 && startFraction === 0) return

    anchor.current = { page: pageIndex, fraction: startFraction, offset: 0 }
    applyAnchor()
  }, [baseSize, width, layout, pageIndex, startFraction, applyAnchor])

  // Seiten bekommen ihre wahre Höhe erst, wenn pdf.js sie gezeichnet hat —
  // und der Maßstab steht erst, wenn die Breite gemessen ist. Bis dahin sind
  // die Platzhalter zu klein oder zu groß, und ein einmal angefahrener
  // Rollstand zeigt danach auf eine andere Stelle im Text. Deshalb wird die
  // Stelle bei jeder Größenänderung neu angefahren; rollt man selbst, ist der
  // Anker ohnehin aktuell und das Anfahren bleibt wirkungslos.
  useEffect(() => {
    const container = scrollRef.current
    if (!container) return
    const observer = new ResizeObserver(() => applyAnchor())
    for (const page of container.querySelectorAll<HTMLElement>('[data-page]')) observer.observe(page)
    return () => observer.disconnect()
  }, [visiblePages.length, layout, applyAnchor])

  // Rollt der Nutzer selbst, gilt sofort wieder seine Stelle — auch mitten im
  // Nachziehen. Sonst zöge die Fläche ihn zurück, während die Seiten noch
  // gezeichnet werden.
  useEffect(() => {
    const container = scrollRef.current
    if (!container) return
    const release = (): void => {
      applying.current = 0
    }
    container.addEventListener('wheel', release, { passive: true })
    container.addEventListener('pointerdown', release)
    window.addEventListener('keydown', release, true)
    return () => {
      container.removeEventListener('wheel', release)
      container.removeEventListener('pointerdown', release)
      window.removeEventListener('keydown', release, true)
    }
  }, [])

  // Beim Rollen melden, welche Seite oben steht und wo genau man ist.
  const onScroll = useCallback(() => {
    const container = scrollRef.current
    if (!container) return
    // Das eigene Anfahren ist keine Ortsänderung — es stellt sie nur her.
    if (performance.now() - applying.current < 200) return
    if (layout === 'single') {
      onFractionChange?.(0)
      return
    }

    // Die gemeldete Seite ist die, auf die man blickt: diejenige, die oben im
    // ersten Drittel steht. Der Anteil misst gegen genau diese Seite und darf
    // deshalb auch negativ sein, wenn sie erst unter dem Rand beginnt.
    const line = container.clientHeight * 0.35
    const top = container.getBoundingClientRect().top
    let current = 0
    let element: HTMLElement | undefined
    for (const candidate of container.querySelectorAll<HTMLElement>('[data-page]')) {
      if (candidate.getBoundingClientRect().top - top <= line) {
        current = Number(candidate.dataset.page ?? '0')
        element = candidate
      } else break
    }

    if (element && element.offsetHeight > 0) {
      const fraction = (container.scrollTop - (offsetWithin(container, element) - pageGap)) / element.offsetHeight
      anchor.current = { page: current, fraction, offset: 0 }
      onFractionChange?.(fraction)
    }

    if (current === pageIndex) return
    appliedPage.current = current
    onPageIndexChange(current)
  }, [layout, pageIndex, onPageIndexChange, onFractionChange])

  // MARK: - Zoom am Zeiger
  //
  // Strg und Mausrad, auf dem Touchpad die Kneifgeste — Chromium meldet beide
  // als Rad mit gedrückter Strg-Taste. Gezoomt wird das Dokument, nicht die
  // Oberfläche; der Punkt unter dem Zeiger bleibt liegen.
  useEffect(() => {
    const container = scrollRef.current
    if (!container || !onZoomChange) return

    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey) return
      event.preventDefault()
      const box = container.getBoundingClientRect()
      const cursorX = event.clientX - box.left
      const cursorY = event.clientY - box.top

      // Der Punkt unter dem Zeiger wird zur Stelle, an der die Fläche hängt.
      const point = container.scrollTop + cursorY
      let target: HTMLElement | undefined
      for (const page of container.querySelectorAll<HTMLElement>('[data-page]')) {
        if (offsetWithin(container, page) - pageGap <= point) target = page
        else break
      }
      if (target && target.offsetHeight > 0) {
        anchor.current = {
          page: Number(target.dataset.page ?? '0'),
          fraction: (point - (offsetWithin(container, target) - pageGap)) / target.offsetHeight,
          offset: -cursorY
        }
      }
      zoomAcross.current = { contentX: container.scrollLeft + cursorX, cursorX, from: scale }
      // Eine Radraste sind 120 Einheiten und soll rund ein Zehntel ausmachen.
      // Der Faktor je Ereignis wird gedeckelt, damit ein grober Schub vom
      // Touchpad nicht in einem Satz durch den ganzen Bereich fährt.
      const step = Math.min(1.25, Math.max(0.8, Math.exp(-event.deltaY * 0.0008)))
      const next = Math.min(8, Math.max(0.2, scale * step))
      onZoomChange(Number(next.toFixed(4)))
    }

    container.addEventListener('wheel', onWheel, { passive: false })
    return () => container.removeEventListener('wheel', onWheel)
  }, [scale, onZoomChange])

  // Der Maßstab hat sich geändert: durch den Zeiger, durch eine andere Breite
  // oder weil die Seiten endlich gezeichnet sind. In jedem Fall führt die
  // gemerkte Stelle. Ohne Nachziehen bliebe der Rollstand in Bildpunkten
  // stehen und man stünde plötzlich woanders im Text.
  useLayoutEffect(() => {
    const container = scrollRef.current
    if (!container) return

    const across = zoomAcross.current
    if (across) {
      zoomAcross.current = undefined
      container.scrollLeft = Math.max(0, across.contentX * (scale / across.from) - across.cursorX)
    }
    if (restored.current) applyAnchor()
  }, [scale, layout, applyAnchor])

  const search = useCallback(
    async (term: string): Promise<number> => {
      const needle = term.trim().toLocaleLowerCase('de')
      if (needle.length < 2) {
        setMatches([])
        onMatchesChange?.([])
        return 0
      }
      const found: PdfMatch[] = []
      for (let index = 0; index < pdf.numPages; index += 1) {
        const page = await pdf.getPage(index + 1)
        const content = await page.getTextContent()
        const pieces: { text: string; item: number }[] = []
        content.items.forEach((item, itemIndex) => {
          if ('str' in item) pieces.push({ text: item.str, item: itemIndex })
        })
        const joined = pieces.map((piece) => piece.text).join('').toLocaleLowerCase('de')
        const starts: number[] = []
        for (let at = joined.indexOf(needle); at >= 0; at = joined.indexOf(needle, at + 1)) starts.push(at)
        if (starts.length === 0) continue

        // Von der Zeichenposition zurück auf die Textstücke schließen.
        const offsets: number[] = []
        let running = 0
        for (const piece of pieces) {
          offsets.push(running)
          running += piece.text.length
        }
        for (const start of starts) {
          const end = start + needle.length
          const items: number[] = []
          for (let position = 0; position < pieces.length; position += 1) {
            const from = offsets[position]
            const to = from + pieces[position].text.length
            if (to > start && from < end) items.push(pieces[position].item)
          }
          found.push({ page: index, items })
        }
      }
      setMatches(found)
      onMatchesChange?.(found)
      return found.length
    },
    [pdf, onMatchesChange]
  )

  const clearSearch = useCallback(() => {
    setMatches([])
    onMatchesChange?.([])
  }, [onMatchesChange])

  /// Hin zur Merkstelle, beim zweiten Druck zurück. Der Rückweg merkt sich den
  /// Rollstand, nicht die Seite: man will genau dort weiterlesen, wo man war.
  ///
  /// Die Auflage der Merkstelle steht auch dann im Baum, wenn die Seite noch
  /// nicht gezeichnet ist — im fortlaufenden Band lässt sie sich deshalb direkt
  /// anfahren, ohne den Umweg über einen Seitenwechsel.
  const toggleMark = useCallback(() => {
    const container = scrollRef.current
    if (!container || !mark) return

    if (markReturn.current !== undefined) {
      const back = markReturn.current
      markReturn.current = undefined
      container.scrollTo({ top: back, behavior: 'smooth' })
      return
    }

    markReturn.current = container.scrollTop

    if (layout === 'single') {
      if (mark.page !== pageIndex) onPageIndexChange(mark.page)
      window.setTimeout(() => setFlash((value) => value + 1), 240)
      return
    }

    const target = container.querySelector<HTMLElement>('.pdf-mark')
    if (target) {
      container.scrollTo({
        top: Math.max(0, offsetWithin(container, target) - container.clientHeight * 0.3),
        behavior: 'smooth'
      })
    }
    setFlash((value) => value + 1)
  }, [mark, layout, pageIndex, onPageIndexChange])

  // Wird die Stelle neu gesetzt oder fällt sie weg, ist der Rückweg hinfällig.
  //
  // Geprüft wird der Wert, nicht das Objekt: die aufrufende Ansicht baut die
  // Merkstelle bei jedem Durchlauf neu auf. Am Objekt gemessen wäre der
  // Rückweg ständig vergessen, und der zweite Druck auf Strg+E spränge wieder
  // zur Stelle, statt zurückzuführen — man landete unter dem Ausgangspunkt.
  const markKey = mark
    ? `${mark.page}:${mark.rect?.x ?? ''}:${mark.rect?.y ?? ''}:${mark.rect?.width ?? ''}:${mark.rect?.height ?? ''}`
    : ''
  useEffect(() => {
    markReturn.current = undefined
  }, [markKey])

  /// Rollen ohne Fokus. Die Fläche selbst bekommt keinen Tastaturfokus, sonst
  /// zöge sie ihn den Feldern der Bedienleiste weg.
  const scrollByPixels = useCallback((delta: number) => {
    const container = scrollRef.current
    if (!container) return
    container.scrollBy({ top: delta, behavior: 'auto' })
  }, [])

  /// Eine Seite frisch zeichnen und als PNG liefern. Frisch statt vom Schirm
  /// abgelesen: das Bild soll auch dann scharf sein, wenn die Seite gerade
  /// klein dargestellt ist oder noch gar nicht gezeichnet wurde.
  const capture = useCallback(
    async (spot: MarkSpot): Promise<string | undefined> => {
      const index = Math.min(Math.max(spot.page, 0), pdf.numPages - 1)
      const page = await pdf.getPage(index + 1)
      const raw = page.getViewport({ scale: captureScale })
      const fit = Math.min(1, captureLimit / Math.max(raw.width, raw.height))
      const viewport = page.getViewport({ scale: captureScale * fit })

      const sheet = document.createElement('canvas')
      sheet.width = Math.max(1, Math.round(viewport.width))
      sheet.height = Math.max(1, Math.round(viewport.height))
      const context = sheet.getContext('2d')
      if (!context) return undefined
      // Wie auf dem Schirm: LaTeX-PDFs bringen kein Papierweiß mit.
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, sheet.width, sheet.height)
      await page.render({ canvas: sheet, canvasContext: context, viewport }).promise

      if (!spot.rect) return sheet.toDataURL('image/png')

      const x = Math.round(clamp(spot.rect.x) * sheet.width)
      const y = Math.round(clamp(spot.rect.y) * sheet.height)
      const width = Math.max(1, Math.round(Math.min(1 - clamp(spot.rect.x), spot.rect.width) * sheet.width))
      const height = Math.max(
        1,
        Math.round(Math.min(1 - clamp(spot.rect.y), spot.rect.height) * sheet.height)
      )

      const cut = document.createElement('canvas')
      cut.width = width
      cut.height = height
      const cutContext = cut.getContext('2d')
      if (!cutContext) return sheet.toDataURL('image/png')
      cutContext.drawImage(sheet, x, y, width, height, 0, 0, width, height)
      return cut.toDataURL('image/png')
    },
    [pdf]
  )

  useImperativeHandle(
    ref,
    () => ({
      search,
      clearSearch,
      effectiveScale: () => scale,
      toggleMark,
      scrollBy: scrollByPixels,
      viewportHeight: () => scrollRef.current?.clientHeight ?? 0,
      capture
    }),
    [search, clearSearch, scale, toggleMark, scrollByPixels, capture]
  )

  const active = activeMatch > 0 ? matches[activeMatch - 1] : undefined

  return (
    <div
      className={`pdf-view${className ? ` ${className}` : ''}${
        isMarking || isCapturing ? ' is-marking' : ''
      }`}
      ref={scrollRef}
      onScroll={onScroll}
    >
      {visiblePages.map((index) => (
        <PdfPage
          key={index}
          document={pdf}
          index={index}
          scale={scale}
          baseSize={baseSize}
          matches={matches.filter((match) => match.page === index)}
          activeItems={active?.page === index ? active.items : undefined}
          mark={mark?.page === index ? mark : undefined}
          flash={flash}
          isMarking={isMarking}
          onMarkChange={onMarkChange}
          isCapturing={isCapturing}
          onCaptureRegion={onCaptureRegion}
        />
      ))}
    </div>
  )
})

// MARK: - Eine Seite

function PdfPage({
  document: pdf,
  index,
  scale,
  baseSize,
  matches,
  activeItems,
  mark,
  flash,
  isMarking,
  onMarkChange,
  isCapturing,
  onCaptureRegion
}: {
  document: PDFDocumentProxy
  index: number
  scale: number
  baseSize?: { width: number; height: number }
  matches: PdfMatch[]
  activeItems?: number[]
  mark?: MarkSpot
  flash: number
  isMarking: boolean
  onMarkChange?: (mark: MarkSpot) => void
  isCapturing: boolean
  onCaptureRegion?: (spot: MarkSpot) => void
}): ReactNode {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const [isNear, setNear] = useState(index < 3)
  const [size, setSize] = useState<{ width: number; height: number } | undefined>(undefined)
  const [draft, setDraft] = useState<MarkSpot['rect'] | undefined>(undefined)
  const dragStart = useRef<{ x: number; y: number } | undefined>(undefined)

  // Nur zeichnen, was in die Nähe des Sichtfensters kommt.
  useEffect(() => {
    const element = hostRef.current
    if (!element || isNear) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true)
      },
      { rootMargin: '800px 0px' }
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [isNear])

  useEffect(() => {
    if (!isNear) return
    let current = true
    let page: PDFPageProxy | undefined
    let task: { cancel(): void } | undefined

    void (async () => {
      page = await pdf.getPage(index + 1)
      if (!current) return
      const viewport = page.getViewport({ scale })
      setSize({ width: viewport.width, height: viewport.height })

      const canvas = canvasRef.current
      const context = canvas?.getContext('2d')
      if (!canvas || !context) return

      const ratio = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
      canvas.width = Math.round(viewport.width * ratio)
      canvas.height = Math.round(viewport.height * ratio)
      canvas.style.width = `${Math.round(viewport.width)}px`
      canvas.style.height = `${Math.round(viewport.height)}px`
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      // LaTeX-PDFs zeichnen keinen Hintergrund; ohne Papierweiß bliebe die
      // Seite im Dunkelmodus durchscheinend.
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, viewport.width, viewport.height)

      const render = page.render({ canvas, canvasContext: context, viewport })
      task = render
      await render.promise
      if (!current) return

      const layer = textRef.current
      if (layer) {
        layer.replaceChildren()
        layer.style.width = `${Math.round(viewport.width)}px`
        layer.style.height = `${Math.round(viewport.height)}px`
        const textContent = await page.getTextContent()
        if (!current) return
        await new TextLayer({ textContentSource: textContent, container: layer, viewport }).render()
      }
    })()

    return () => {
      current = false
      task?.cancel()
    }
  }, [pdf, index, scale, isNear])

  // Treffer der Suche markieren. Die Textschicht steht schon; hier werden nur
  // Klassen gesetzt, damit ein Wechsel des Treffers nichts neu zeichnet.
  useEffect(() => {
    const layer = textRef.current
    if (!layer) return
    const spans = layer.querySelectorAll<HTMLElement>('span')
    const all = new Set(matches.flatMap((match) => match.items))
    const active = new Set(activeItems ?? [])
    spans.forEach((span, position) => {
      span.classList.toggle('is-match', all.has(position))
      span.classList.toggle('is-active-match', active.has(position))
    })
  }, [matches, activeItems, size])

  const placeholder = size ??
    (baseSize ? { width: baseSize.width * scale, height: baseSize.height * scale } : undefined)

  // MARK: Merkstelle ziehen

  /// Punkt in Anteilen der Seite. Anteile statt Bildpunkte, damit die Stelle
  /// beim Zoomen dort bleibt, wo sie hingehört.
  const relativePoint = (event: ReactPointerEvent<HTMLDivElement>): { x: number; y: number } => {
    const box = event.currentTarget.getBoundingClientRect()
    return {
      x: clamp((event.clientX - box.left) / box.width),
      y: clamp((event.clientY - box.top) / box.height)
    }
  }

  /// Merkstelle und Ausschnitt ziehen dasselbe Rechteck; nur der Empfänger
  /// unterscheidet sich.
  const isDragging = isMarking || isCapturing

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!isDragging) return
    event.preventDefault()
    dragStart.current = relativePoint(event)
    setDraft(undefined)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const start = dragStart.current
    if (!isDragging || !start) return
    setDraft(rectBetween(start, relativePoint(event)))
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const start = dragStart.current
    if (!isDragging || !start) return
    dragStart.current = undefined
    event.currentTarget.releasePointerCapture(event.pointerId)
    const rect = rectBetween(start, relativePoint(event))
    setDraft(undefined)
    // Ein Klick ohne Ziehen meint die ganze Seite, kein Rechteck von null Größe.
    const spot: MarkSpot = rect.width < 0.02 || rect.height < 0.01 ? { page: index } : { page: index, rect }
    if (isCapturing) onCaptureRegion?.(spot)
    else onMarkChange?.(spot)
  }

  const visibleRect = draft ?? mark?.rect

  return (
    <div
      className="pdf-page"
      ref={hostRef}
      data-page={index}
      style={placeholder ? { width: placeholder.width, height: placeholder.height } : undefined}
    >
      <canvas ref={canvasRef} />
      <div className="textLayer" ref={textRef} />

      {mark || draft ? (
        <div
          key={flash}
          className={`pdf-mark${draft ? ' is-draft' : ''}${visibleRect ? '' : ' is-page'}`}
          style={
            visibleRect
              ? {
                  left: `${visibleRect.x * 100}%`,
                  top: `${visibleRect.y * 100}%`,
                  width: `${visibleRect.width * 100}%`,
                  height: `${visibleRect.height * 100}%`
                }
              : undefined
          }
          aria-hidden
        />
      ) : null}

      {isDragging ? (
        <div
          className="pdf-mark-surface"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        />
      ) : null}
    </div>
  )
}

/// Abstand eines Elements vom oberen Rand des Rollbereichs, in dessen
/// Rollkoordinaten. `offsetTop` taugt dafür nicht: es misst gegen den nächsten
/// positionierten Vorfahren, nicht gegen den Rollbereich.
function offsetWithin(container: HTMLElement, element: HTMLElement): number {
  return element.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
}

/// Rollstand, bei dem die Seite um `fraction` ihrer Höhe über den oberen Rand
/// hinausgelaufen ist — die Umkehrung dessen, was beim Rollen gemeldet wird.
function scrollTopFor(container: HTMLElement, page: HTMLElement, fraction: number): number {
  return offsetWithin(container, page) - pageGap + fraction * page.offsetHeight
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function rectBetween(
  from: { x: number; y: number },
  to: { x: number; y: number }
): { x: number; y: number; width: number; height: number } {
  return {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    width: Math.abs(to.x - from.x),
    height: Math.abs(to.y - from.y)
  }
}
