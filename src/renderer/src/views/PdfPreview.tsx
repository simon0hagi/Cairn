//
//  PdfPreview.tsx
//  Cairn
//
//  Die eingebettete Vorschau. Sie zeigt das PDF, die Seitenzahl und die
//  Merkstelle, sonst nichts — die vollständige Bedienung gehört in den
//  Lesemodus.
//
//  Gemerkt wird nicht nur die Seite, sondern der genaue Rollstand: kommt man
//  von der Lösung oder vom Merkblatt zurück, steht man wieder da, wo man war.
//

import { useCallback, useRef, useState, type ReactNode, type RefObject } from 'react'

import { formatPage } from '@shared/format'

import PdfView, { type MarkSpot, type PdfViewHandle, type PdfZoom } from '../preview/PdfView'
import { usePdfDocument } from '../preview/usePdfDocument'
import { FailureNotice } from './EmptyState'
import { LoadingPane } from './Theme'
import { FileWarning } from './icons'

/// Wo man in einer Datei zuletzt stand.
///
/// Der Rollstand steht als **Anteil der Seitenhöhe**, nicht in Bildpunkten.
/// Dieselbe Datei liegt zugleich in der Detailspalte und im Lesemodus, und die
/// beiden sind verschieden breit — also auch verschieden hoch skaliert. Ein
/// Wert in Bildpunkten meint in der einen Fläche etwas anderes als in der
/// anderen; beim Rücksprung landete man deshalb woanders, am Ende der Datei
/// sogar am Anschlag. Der Anteil gilt in jeder Breite und bei jedem Zoom.
export interface ViewSpot {
  /// Nullbasierte Seite, an der der Rollstand hängt.
  page: number
  /// Anteil dieser Seite, der oben aus dem Bild gelaufen ist. Darf negativ
  /// sein: die gemeldete Seite darf auch erst unterhalb des Randes beginnen.
  fraction: number
}

export const startOfDocument: ViewSpot = { page: 0, fraction: 0 }

export default function PdfPreview({
  path,
  startSpot,
  onSpotChange,
  mark,
  isMarking,
  onMarkChange,
  isCapturing,
  onCaptureRegion,
  viewRef
}: {
  path: string
  startSpot: ViewSpot
  onSpotChange: (spot: ViewSpot) => void
  mark?: MarkSpot
  isMarking?: boolean
  onMarkChange?: (mark: MarkSpot) => void
  isCapturing?: boolean
  onCaptureRegion?: (spot: MarkSpot) => void
  /// Griff auf die Fläche, damit die Detailansicht zur Merkstelle springen kann.
  viewRef?: RefObject<PdfViewHandle | null>
}): ReactNode {
  const { document, errorMessage, isLoading } = usePdfDocument(path)
  const [pageIndex, setPageIndex] = useState(startSpot.page)
  const [zoom, setZoom] = useState<PdfZoom>('fit')
  const fraction = useRef(startSpot.fraction)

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

  if (isLoading) return <LoadingPane />

  if (errorMessage || !document) {
    return (
      <div className="pdf-preview">
        <FailureNotice icon={FileWarning} title="Keine Vorschau" message={errorMessage ?? ''} />
      </div>
    )
  }

  return (
    <div className="pdf-preview">
      <PdfView
        ref={viewRef}
        document={document}
        layout="continuous"
        zoom={zoom}
        onZoomChange={setZoom}
        pageIndex={pageIndex}
        onPageIndexChange={changePage}
        startFraction={startSpot.fraction}
        onFractionChange={changeFraction}
        mark={mark}
        isMarking={isMarking ?? false}
        onMarkChange={onMarkChange}
        isCapturing={isCapturing ?? false}
        onCaptureRegion={onCaptureRegion}
      />
      <div className="pdf-page-indicator floating-bar mono" aria-label="Seitenanzeige">
        {formatPage(Math.min(Math.max(pageIndex, 0), document.numPages - 1), document.numPages)}
        {zoom !== 'fit' ? (
          <button
            className="pdf-zoom-reset"
            title="Auf Fensterbreite zurücksetzen"
            onClick={() => setZoom('fit')}
          >
            {Math.round((zoom as number) * 100)} %
          </button>
        ) : null}
      </div>
    </div>
  )
}
