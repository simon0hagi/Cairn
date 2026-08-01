//
//  TextPreview.tsx
//  Cairn
//
//  Der Quelltext-Betrachter für .tex, .sty, .py, .sh, .json — monospaced, mit
//  dezenten Zeilennummern. Kein Syntaxfarbschema: Cairn liest, es bearbeitet
//  nicht. Markdown geht an MarkdownView.
//
//  Sonderfall CSV: Die Karteikarten liegen als CSV vor. Als Kommatext sind sie
//  unlesbar, deshalb gibt es dafür eine echte Tabelle — der Quelltext bleibt
//  über den Umschalter erreichbar.
//

import { useEffect, useState, type ReactNode } from 'react'

import type { Facet } from '@shared/facet'
import { formatLines } from '@shared/format'

import type { CSVTable } from '../text/csv'
import { readTextPayload, type TextPayload } from '../text/payload'
import { EmptyState, FailureNotice } from './EmptyState'
import { LoadingPane } from './Theme'
import { FileText, TriangleAlert } from './icons'

export default function TextPreview({ facet }: { facet: Facet }): ReactNode {
  const [payload, setPayload] = useState<TextPayload | undefined>(undefined)
  const [wraps, setWraps] = useState(true)
  const [showsTable, setShowsTable] = useState(true)

  useEffect(() => {
    let current = true
    setPayload(undefined)
    void readTextPayload(facet.path).then((next) => {
      if (current) setPayload(next)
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
          title="Datei nicht lesbar"
          message={payload.errorMessage}
          facet={facet}
        />
      </div>
    )
  }

  if (payload.lines.length === 0) {
    return (
      <div className="preview-pane">
        <EmptyState icon={FileText} title="Leere Datei" message="Die Datei enthält keinen Text." />
      </div>
    )
  }

  const table = payload.table
  const showsCSVTable = table !== undefined && showsTable

  return (
    <div className="preview-pane">
      <header className="preview-header bar-surface">
        <span className="text-secondary truncate">{subtitle(payload, showsCSVTable)}</span>
        <div className="column-header-spacer" />
        {!showsCSVTable ? (
          <label className="preview-toggle">
            <input type="checkbox" checked={wraps} onChange={(event) => setWraps(event.target.checked)} />
            Umbruch
          </label>
        ) : null}
        {table ? (
          <div className="segmented" role="group" aria-label="Darstellung">
            <button className={showsTable ? 'is-active' : ''} onClick={() => setShowsTable(true)}>
              Tabelle
            </button>
            <button className={showsTable ? '' : 'is-active'} onClick={() => setShowsTable(false)}>
              Quelltext
            </button>
          </div>
        ) : null}
      </header>

      {showsCSVTable && table ? (
        <CSVTableView table={table} />
      ) : (
        <SourceLines lines={payload.lines} wraps={wraps} />
      )}
    </div>
  )
}

function subtitle(payload: TextPayload, showsTable: boolean): string {
  if (showsTable && payload.table) {
    const table = payload.table
    const rows = table.rows.length === 1 ? '1 Datensatz' : `${table.rows.length} Datensätze`
    const columns = table.columnCount === 1 ? '1 Spalte' : `${table.columnCount} Spalten`
    return table.isTruncated ? `Erste ${rows}  ·  ${columns}` : `${rows}  ·  ${columns}`
  }
  return payload.isTruncated
    ? `Erste ${formatLines(payload.lines.length)}`
    : formatLines(payload.lines.length)
}

// MARK: - Quelltext

/// Monospaced mit Zeilennummern. Auch der Quelltext-Modus von MarkdownView
/// benutzt diese Ansicht, damit beide gleich aussehen.
export function SourceLines({ lines, wraps }: { lines: string[]; wraps: boolean }): ReactNode {
  const gutter = Math.max(2, String(lines.length).length) * 8 + 6

  return (
    <div className={`source-lines${wraps ? '' : ' is-nowrap'}`}>
      <div className="source-lines-body" style={{ ['--gutter' as string]: `${gutter}px` }}>
        {lines.map((line, index) => (
          <div className="source-line" key={index}>
            <span className="source-line-number mono">{index + 1}</span>
            <span className="source-line-text mono selectable">{line.length === 0 ? ' ' : line}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// MARK: - CSV als Tabelle

function CSVTableView({ table }: { table: CSVTable }): ReactNode {
  return (
    <div className="csv-table">
      <table>
        <thead>
          <tr>
            <th className="csv-index" />
            {table.header.map((cell, index) => (
              <th key={index}>{cell}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.id} className={row.id % 2 === 1 ? 'is-striped' : undefined}>
              <td className="csv-index mono">{row.id + 1}</td>
              {Array.from({ length: table.columnCount }, (_, column) => (
                <td key={column} className="selectable">
                  {row.cells[column] ?? ''}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
