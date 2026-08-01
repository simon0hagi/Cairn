//
//  NotebookPreview.tsx
//  Cairn
//
//  Sicht auf ein Jupyter-Notebook: die Zellen in ihrer Reihenfolge.
//  Markdown-Zellen werden gesetzt, nicht als Rohtext gezeigt — der Erklärtext
//  eines Workshop-Notebooks ist der halbe Inhalt. Code bleibt monospaced mit
//  dezenter Zählmarke. Ausgaben werden nicht dargestellt; dafür gibt es
//  „In Standard-App öffnen".
//

import { useEffect, useMemo, useState, type ReactNode } from 'react'

import type { Facet } from '@shared/facet'

import { renderMarkdown } from '../text/markdown'
import { notebookByteLimit } from '../text/payload'
import { EmptyState, FailureNotice } from './EmptyState'
import { MarkdownBody } from './MarkdownView'
import { LoadingPane } from './Theme'
import { Braces, TriangleAlert } from './icons'

type CellKind = 'code' | 'markdown' | 'raw'

interface NotebookCell {
  id: number
  kind: CellKind
  source: string
  executionCount?: number
}

interface NotebookPayload {
  cells: NotebookCell[]
  language?: string
  errorMessage?: string
}

export default function NotebookPreview({ facet }: { facet: Facet }): ReactNode {
  const [payload, setPayload] = useState<NotebookPayload | undefined>(undefined)

  useEffect(() => {
    let current = true
    setPayload(undefined)
    void window.cairn.readTextFile(facet.path, notebookByteLimit).then((result) => {
      if (!current) return
      setPayload(result.ok ? parseNotebook(result.text) : { cells: [], errorMessage: result.message })
    })
    return () => {
      current = false
    }
  }, [facet.path])

  if (!payload) return <LoadingPane />

  if (payload.errorMessage) {
    return (
      <div className="preview-pane">
        <FailureNotice
          icon={TriangleAlert}
          title="Notebook nicht lesbar"
          message={payload.errorMessage}
          facet={facet}
        />
      </div>
    )
  }

  if (payload.cells.length === 0) {
    return (
      <div className="preview-pane">
        <EmptyState icon={Braces} title="Notebook ohne Zellen" message="Die Datei enthält keine Zellen." />
      </div>
    )
  }

  const codeCount = payload.cells.filter((cell) => cell.kind === 'code').length
  const proseCount = payload.cells.length - codeCount
  const parts = [payload.cells.length === 1 ? '1 Zelle' : `${payload.cells.length} Zellen`]
  if (codeCount > 0) parts.push(`${codeCount} Code`)
  if (proseCount > 0) parts.push(`${proseCount} Text`)

  return (
    <div className="preview-pane">
      <header className="preview-header bar-surface">
        <span className="text-secondary truncate">{parts.join('  ·  ')}</span>
        <div className="column-header-spacer" />
        {payload.language ? <span className="text-tertiary">{payload.language}</span> : null}
      </header>

      <div className="notebook-scroll">
        {payload.cells.map((cell) => (
          <NotebookCellView key={cell.id} cell={cell} />
        ))}
      </div>
    </div>
  )
}

function NotebookCellView({ cell }: { cell: NotebookCell }): ReactNode {
  const html = useMemo(
    () => (cell.kind === 'markdown' ? renderMarkdown(cell.source).html : ''),
    [cell.kind, cell.source]
  )

  if (cell.kind === 'markdown') {
    return (
      <div className="notebook-cell is-markdown">
        <MarkdownBody html={html} />
      </div>
    )
  }

  /// Zählmarke am Rand: "[3]" bei ausgeführtem Code, sonst der Zelltyp.
  const marker =
    cell.executionCount !== undefined
      ? `[${cell.executionCount}]`
      : cell.kind === 'code'
        ? '[ ]'
        : 'Roh'

  return (
    <div className="notebook-cell is-code">
      <span className="notebook-cell-marker mono">{marker}</span>
      <pre className="notebook-cell-source mono selectable">{cell.source.length === 0 ? ' ' : cell.source}</pre>
    </div>
  )
}

// MARK: - Parser

function parseNotebook(text: string): NotebookPayload {
  let root: unknown
  try {
    root = JSON.parse(text)
  } catch {
    return { cells: [], errorMessage: 'Die Datei hat nicht das Format eines Notebooks.' }
  }
  if (typeof root !== 'object' || root === null) {
    return { cells: [], errorMessage: 'Die Datei hat nicht das Format eines Notebooks.' }
  }

  const source = root as Record<string, unknown>
  const rawCells = source.cells
  if (!Array.isArray(rawCells)) {
    return { cells: [], errorMessage: 'Die Datei hat nicht das Format eines Notebooks.' }
  }

  const cells: NotebookCell[] = []
  rawCells.forEach((raw, index) => {
    if (typeof raw !== 'object' || raw === null) return
    const entry = raw as Record<string, unknown>
    const kind = asCellKind(entry.cell_type)
    const body = Array.isArray(entry.source)
      ? entry.source.filter((line): line is string => typeof line === 'string').join('')
      : typeof entry.source === 'string'
        ? entry.source
        : ''
    const trimmed = body.replace(/^\n+|\n+$/g, '')
    // Leere Zellen kommen in ausgeführten Notebooks häufig vor und
    // hinterlassen sonst nur eine Lücke.
    if (trimmed.trim().length === 0) return

    const cell: NotebookCell = { id: index, kind, source: trimmed }
    if (typeof entry.execution_count === 'number') cell.executionCount = entry.execution_count
    cells.push(cell)
  })

  const payload: NotebookPayload = { cells }
  const language = languageName(source)
  if (language) payload.language = language
  return payload
}

function asCellKind(value: unknown): CellKind {
  return value === 'code' || value === 'markdown' || value === 'raw' ? value : 'raw'
}

function languageName(root: Record<string, unknown>): string | undefined {
  const metadata = root.metadata
  if (typeof metadata !== 'object' || metadata === null) return undefined
  const entry = metadata as Record<string, unknown>

  const info = entry.language_info
  if (typeof info === 'object' && info !== null) {
    const details = info as Record<string, unknown>
    if (typeof details.name === 'string') {
      const version = typeof details.version === 'string' && details.version.length > 0 ? details.version : undefined
      return version ? `${details.name} ${version}` : details.name
    }
  }

  const spec = entry.kernelspec
  if (typeof spec === 'object' && spec !== null) {
    const details = spec as Record<string, unknown>
    if (typeof details.display_name === 'string') return details.display_name
  }
  return undefined
}
