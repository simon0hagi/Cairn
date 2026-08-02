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
export interface ViewSpot {
  page: number
  offset: number
}

export const startOfDocument: ViewSpot = { page: 0, offset: 0 }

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
  const offset = useRef(startSpot.offset)

  const changePage = useCallback(
    (index: number) => {
      setPageIndex(index)
      onSpotChange({ page: index, offset: offset.current })
    },
    [onSpotChange]
  )

  const changeOffset = useCallback(
    (value: number) => {
      offset.current = value
      onSpotChange({ page: pageIndex, offset: value })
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
        startOffset={startSpot.offset}
        onOffsetChange={changeOffset}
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
