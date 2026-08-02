//
//  coworkPrompt.ts
//  Cairn
//
//  Der Prompt, mit dem eine Aufgabe in Claude Cowork aufmacht. Cowork arbeitet
//  ohnehin im selben Modulordner, deshalb steht der modulrelative Pfad des
//  Blattes darin — damit findet es die Datei selbst.
//

import { primaryFacet, type StudyDocument } from '@shared/document'
import { facetDisplayLabel, facetFileName } from '@shared/facet'
import { moduleRelative } from '@shared/paths'
import { roleDisplayName } from '@shared/role'
import type { DocumentState } from '@shared/state'

/// Grenze der Adresse, über die Cowork den Prompt entgegennimmt.
export const promptLimit = 13500

export function taskPrompt({
  moduleName,
  modulePath,
  document,
  entry,
  task,
  snapshot
}: {
  moduleName: string
  modulePath: string
  document: StudyDocument
  entry: DocumentState
  /// Fehlt die Aufgabe, geht es um das Blatt als Ganzes.
  task?: string
  /// Modulrelativer Pfad eines abgelegten Ausschnitts. In die Adresse passt
  /// nur Text, deshalb steht dort der Pfad und nicht das Bild.
  snapshot?: { relativePath: string; page: number }
}): string {
  const primary = primaryFacet(document)
  const files = document.facets
    .map((facet) => `- ${facetDisplayLabel(facet)}: ${moduleRelative(modulePath, facet.path)}`)
    .join('\n')

  const lines = [
    task
      ? 'Erkläre mir bitte im Detail diese Aufgabe aus meinem Lernmodul und erzeuge gegebenenfalls Simulationen.'
      : 'Erkläre mir bitte im Detail dieses Blatt aus meinem Lernmodul und erzeuge gegebenenfalls Simulationen.',
    '',
    `Modul: ${moduleName}`,
    `Blatt: ${document.title} (${roleDisplayName(document.role)})`,
    primary ? `Datei: ${facetFileName(primary)}` : undefined,
    '',
    'Dateien des Blattes:',
    files,
    ''
  ]

  if (snapshot) {
    lines.push(
      `Ausschnitt von Seite ${snapshot.page + 1}: ${snapshot.relativePath}`,
      'Das Bild liegt im Modulordner und ist zugleich in der Zwischenablage —',
      'sieh es dir an, dort steht, worum es geht.',
      ''
    )
  }

  if (task) lines.push('Aufgabe:', task, '')
  const note = entry.note?.trim()
  if (note) lines.push('Meine Notiz dazu:', note, '')

  const open = (entry.tasks ?? []).filter((item) => !item.done).map((item) => item.text)
  if (!task && open.length > 0) lines.push('Was ich noch offen habe:', ...open.map((item) => `- ${item}`), '')

  lines.push(
    'Geh den Lösungsweg Schritt für Schritt durch, nenne die verwendeten Formeln und',
    'rechne ein Beispiel vor. Wenn du die Datei im Ordner findest, sieh hinein.'
  )

  return lines.filter((line) => line !== undefined).join('\n').slice(0, promptLimit)
}
