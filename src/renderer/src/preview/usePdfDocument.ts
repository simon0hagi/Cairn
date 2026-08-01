//
//  usePdfDocument.ts
//  Cairn
//
//  Öffnet ein PDF und räumt es wieder ab. Fehler werden nicht geworfen,
//  sondern benannt — die Ansichten zeigen dafür ihren Hinweis.
//

import { useEffect, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'

import { describeFailure, openDocument } from './pdf'

export interface PdfDocumentState {
  document?: PDFDocumentProxy
  errorMessage?: string
  isLoading: boolean
}

export function usePdfDocument(path: string): PdfDocumentState {
  const [state, setState] = useState<PdfDocumentState>({ isLoading: true })

  useEffect(() => {
    if (path.length === 0) {
      setState({ isLoading: false })
      return
    }

    let current = true
    setState({ isLoading: true })
    const task = openDocument(path)

    void task.promise.then(
      (document) => {
        if (current) setState({ document, isLoading: false })
      },
      (error: unknown) => {
        if (current) setState({ errorMessage: describeFailure(error), isLoading: false })
      }
    )

    return () => {
      current = false
      void task.destroy()
    }
  }, [path])

  return state
}
