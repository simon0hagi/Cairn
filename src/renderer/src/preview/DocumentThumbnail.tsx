//
//  DocumentThumbnail.tsx
//  Cairn
//
//  Das Vorschaubild eines Dokuments: die erste Seite des primären PDFs als
//  Blatt Papier, sonst ein Symbol in der Rollenfarbe. Aus einer Liste aus Text
//  wird damit eine Materialsammlung, in der man ein Blatt wiedererkennt.
//

import type { ReactNode } from 'react'

import { primaryFacet, type StudyDocument } from '@shared/document'
import { facetIsMarkdown, facetIsNotebook, facetIsPDF, facetIsText, type Facet } from '@shared/facet'

import { TintedIcon } from '../views/Theme'
import { Braces, File, FileText, facetIcon, type IconComponent } from '../views/icons'
import { usePageFacts, useThumbnail } from './thumbnails'

/// A4 hochkant, solange die echte Seitengröße unbekannt ist. Sie trifft für
/// gesetzte Lernblätter fast immer zu; Querformate korrigieren sich, sobald
/// das Seitenverhältnis gemeldet wurde — das geschieht vor dem Bild.
const a4Aspect = 1 / 1.4142136

export default function DocumentThumbnail({
  document,
  width
}: {
  document: StudyDocument
  width: number
}): ReactNode {
  const facet = primaryFacet(document)
  const target = Math.min(1024, Math.max(1, Math.round(width)))
  const state = useThumbnail(facet, target)
  const { aspect } = usePageFacts(facet)
  const height = Math.max(1, Math.round(target / Math.max(aspect ?? a4Aspect, 0.05)))

  if (state.kind === 'unavailable') {
    return (
      <div className={`thumbnail-fallback tint-${document.role}`} style={{ width: target, height }}>
        <TintedIcon
          icon={fallbackIcon(facet)}
          tint={`tint-${document.role}`}
          size={Math.min(Math.max(target * 0.42, 22), 44)}
        />
      </div>
    )
  }

  // „Lädt noch" und „fertig" teilen sich dieselbe Kachel: Das Blatt liegt schon
  // da, nur das Bild blendet auf — kein Größensprung, kein Zappeln.
  return (
    <div className="thumbnail-paper" style={{ width: target, height }}>
      {state.kind === 'ready' ? <img src={state.url} alt="" draggable={false} /> : null}
    </div>
  )
}

/// Das Glyph steht für den Dateityp, die Farbe für die Rolle.
function fallbackIcon(facet: Facet | undefined): IconComponent {
  if (!facet) return File
  if (facetIsPDF(facet)) return FileText
  if (facetIsNotebook(facet)) return Braces
  if (facetIsMarkdown(facet)) return FileText
  if (facetIsText(facet)) return facetIcon(facet.kind)
  return File
}
