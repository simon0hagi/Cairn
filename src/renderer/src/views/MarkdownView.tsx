//
//  MarkdownView.tsx
//  Cairn
//
//  Gerendertes Markdown. Die Darstellung passt zum Rest der App, erbt Hell-
//  und Dunkelmodus umsonst und bleibt auswählbar. Der Umschalter in der
//  Kopfleiste zeigt bei Bedarf den Quelltext — für LaTeX-nahe Dateien
//  gelegentlich nötig.
//

import { useEffect, useMemo, useState, type ReactNode } from 'react'

import type { Facet } from '@shared/facet'
import { formatLines } from '@shared/format'

import { renderMarkdown, type MarkdownSummary } from '../text/markdown'
import { markdownByteLimit, splitLines } from '../text/payload'
import { EmptyState, FailureNotice } from './EmptyState'
import { LoadingPane } from './Theme'
import { SourceLines } from './TextPreview'
import { FileText, TriangleAlert } from './icons'

type Mode = 'rendered' | 'source'

interface Payload {
  source: string
  lines: string[]
  isTruncated: boolean
  errorMessage?: string
}

export default function MarkdownView({ facet }: { facet: Facet }): ReactNode {
  const [payload, setPayload] = useState<Payload | undefined>(undefined)
  const [mode, setMode] = useState<Mode>('rendered')
  const [wraps, setWraps] = useState(true)

  useEffect(() => {
    let current = true
    setPayload(undefined)
    void window.cairn.readTextFile(facet.path, markdownByteLimit).then((result) => {
      if (!current) return
      if (!result.ok) {
        setPayload({ source: '', lines: [], isTruncated: false, errorMessage: result.message })
        return
      }
      const { lines, isTruncated } = splitLines(result.text)
      setPayload({ source: result.text, lines, isTruncated })
    })
    return () => {
      current = false
    }
  }, [facet.path])

  const rendered = useMemo(
    () => (payload && !payload.errorMessage ? renderMarkdown(payload.source) : undefined),
    [payload]
  )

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

  if (payload.source.trim().length === 0) {
    return (
      <div className="preview-pane">
        <EmptyState icon={FileText} title="Leere Datei" message="Die Datei enthält keinen Text." />
      </div>
    )
  }

  return (
    <div className="preview-pane">
      <header className="preview-header bar-surface">
        <span className="text-secondary truncate">
          {mode === 'source'
            ? payload.isTruncated
              ? `Erste ${formatLines(payload.lines.length)}`
              : formatLines(payload.lines.length)
            : describe(rendered?.summary, payload.lines.length)}
        </span>
        <div className="column-header-spacer" />
        {mode === 'source' ? (
          <label className="preview-toggle">
            <input type="checkbox" checked={wraps} onChange={(event) => setWraps(event.target.checked)} />
            Umbruch
          </label>
        ) : null}
        <div className="segmented" role="group" aria-label="Darstellung">
          <button className={mode === 'rendered' ? 'is-active' : ''} onClick={() => setMode('rendered')}>
            Gerendert
          </button>
          <button className={mode === 'source' ? 'is-active' : ''} onClick={() => setMode('source')}>
            Quelltext
          </button>
        </div>
      </header>

      {mode === 'rendered' ? (
        <div className="markdown-scroll">
          <MarkdownBody html={rendered?.html ?? ''} />
        </div>
      ) : (
        <SourceLines lines={payload.lines} wraps={wraps} />
      )}
    </div>
  )
}

/// Setzt gerendertes Markdown. Wird auch von den Markdown-Zellen im Notebook
/// benutzt, deshalb ohne eigene Rollfläche.
export function MarkdownBody({ html }: { html: string }): ReactNode {
  // Der Rumpf entsteht aus markdown-it mit abgeschaltetem HTML: fremde
  // Auszeichnung kommt hier nicht durch, nur die Tags des Setzers selbst.
  return <div className="markdown-body selectable" dangerouslySetInnerHTML={{ __html: html }} />
}

function describe(summary: MarkdownSummary | undefined, lineCount: number): string {
  if (!summary) return formatLines(lineCount)
  const parts: string[] = []
  if (summary.headings > 0) {
    parts.push(summary.headings === 1 ? '1 Überschrift' : `${summary.headings} Überschriften`)
  }
  if (summary.tables > 0) {
    parts.push(summary.tables === 1 ? '1 Tabelle' : `${summary.tables} Tabellen`)
  }
  if (summary.lists > 0) {
    parts.push(summary.lists === 1 ? '1 Liste' : `${summary.lists} Listen`)
  }
  if (summary.codeBlocks > 0) {
    parts.push(summary.codeBlocks === 1 ? '1 Code-Block' : `${summary.codeBlocks} Code-Blöcke`)
  }
  if (parts.length === 0) parts.push(formatLines(lineCount))
  return parts.join('  ·  ')
}
