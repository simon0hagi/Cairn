//
//  cowork.ts
//  Cairn
//
//  Der Weg eines Ausschnitts zu Cowork: Seite zeichnen, unter
//  `<Modul>/.cairn/schnappschuesse/` ablegen, Prompt bauen, Cowork öffnen.
//
//  Detailspalte und Lesemodus gehen denselben Weg — er steht deshalb hier und
//  nicht zweimal in den Ansichten.
//

import type { StudyDocument } from '@shared/document'
import type { DocumentState } from '@shared/state'

import type { MarkSpot, PdfViewHandle } from '../preview/PdfView'
import { taskPrompt } from '../text/coworkPrompt'

export interface CaptureRequest {
  view: PdfViewHandle | null
  spot: MarkSpot
  moduleName: string
  modulePath: string
  document: StudyDocument
  entry: DocumentState
  /// Gilt der Ausschnitt einer einzelnen Aufgabe, steht sie mit im Prompt.
  task?: string
}

/// Legt den Ausschnitt ab und öffnet Cowork damit. Liefert eine Meldung,
/// wenn unterwegs etwas schiefging — sonst nichts.
export async function captureToCowork(
  request: CaptureRequest,
  openInCowork: (prompt: string) => Promise<void>
): Promise<string | undefined> {
  const { view, spot, moduleName, modulePath, document, entry, task } = request
  if (!view) return 'Für dieses Blatt gibt es keine PDF-Fläche.'

  const dataUrl = await view.capture(spot)
  if (!dataUrl) return 'Der Ausschnitt ließ sich nicht zeichnen.'

  const result = await window.cairn.saveSnapshot(modulePath, snapshotName(document, spot.page), dataUrl)
  if (!result.ok) return `Ausschnitt nicht abgelegt: ${result.message}`

  await openInCowork(
    taskPrompt({
      moduleName,
      modulePath,
      document,
      entry,
      task,
      snapshot: { relativePath: result.relativePath, page: spot.page }
    })
  )
  return undefined
}

/// Ein Name, an dem man die Datei später noch erkennt: Blatt, Seite, Zeit.
/// Der Hauptprozess putzt ihn zusätzlich — hier geht es um die Lesbarkeit.
function snapshotName(document: StudyDocument, page: number): string {
  const now = new Date()
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '-',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds())
  ].join('')
  return `${document.id.replace(/\//g, '_')}-S${page + 1}-${stamp}`
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : `${value}`
}
