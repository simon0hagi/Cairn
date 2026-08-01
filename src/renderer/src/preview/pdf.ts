//
//  pdf.ts
//  Cairn
//
//  Der gemeinsame Einstieg in pdf.js. Der Worker wird als eigenes Bündel
//  geladen — ohne ihn zerlegt pdf.js jedes Dokument im Fenster-Thread und das
//  Scrollen gerät ins Stocken.
//
//  Geöffnet wird über den Ladeauftrag, nicht über das fertige Dokument: nur er
//  kann den Worker wieder abräumen.
//

import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type { PDFDocumentProxy }

/// Öffnet ein PDF über das `cairn://`-Protokoll. Der Auftrag scheitert, wenn
/// die Datei kein lesbares PDF ist — die Ansichten fangen das und zeigen ihren
/// Hinweis.
export function openDocument(path: string): PDFDocumentLoadingTask {
  return pdfjs.getDocument({ url: window.cairn.fileUrl(path) })
}

export const passwordMessage = 'Das PDF ist passwortgeschützt und lässt sich hier nicht anzeigen.'
export const brokenMessage =
  'Die Datei lässt sich nicht als PDF öffnen. Möglicherweise ist sie beschädigt.'

/// Übersetzt einen pdf.js-Fehler in den Satz, der in der Oberfläche steht.
export function describeFailure(error: unknown): string {
  const name = (error as { name?: string } | undefined)?.name
  if (name === 'PasswordException') return passwordMessage
  return brokenMessage
}
