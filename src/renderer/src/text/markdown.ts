//
//  markdown.ts
//  Cairn
//
//  Markdown wird mit markdown-it gesetzt — GitHub-Tabellen sind Pflicht, denn
//  genau die tragen `Lernfortschritt.md`. HTML im Quelltext bleibt aus: Cairn
//  liest fremde Ordner, und eine Datei soll keine Auszeichnung ins Fenster
//  bringen können.
//
//  Mathe wird nicht gesetzt, sondern unverändert gezeigt — wie in der
//  ursprünglichen Fassung. Ein eigener Block- und Inline-Regelsatz hält
//  `$$ … $$` und `$ … $` vom Parser fern.
//

import MarkdownIt from 'markdown-it'
import type { MarkdownIt as MarkdownItInstance } from 'markdown-it'

const md: MarkdownItInstance = new MarkdownIt({
  html: false,
  linkify: false,
  typographer: false,
  breaks: false
})

// MARK: - Mathe

/// `$$` auf eigener Zeile öffnet und schließt einen Mathe-Block.
md.block.ruler.before('fence', 'cairn_math_block', (state, startLine, endLine, silent) => {
  const start = state.bMarks[startLine] + state.tShift[startLine]
  const max = state.eMarks[startLine]
  if (start + 2 > max) return false
  if (state.src.slice(start, start + 2) !== '$$') return false
  if (silent) return true

  const lines: string[] = []
  const firstRest = state.src.slice(start + 2, max).trim()
  let line = startLine
  let closed = false

  if (firstRest.endsWith('$$') && firstRest.length >= 2) {
    lines.push(firstRest.slice(0, -2).trim())
    closed = true
  } else {
    if (firstRest.length > 0) lines.push(firstRest)
    while (!closed) {
      line += 1
      if (line >= endLine) break
      const from = state.bMarks[line] + state.tShift[line]
      const to = state.eMarks[line]
      const content = state.src.slice(from, to)
      if (content.trim() === '$$') {
        closed = true
        break
      }
      if (content.trimEnd().endsWith('$$')) {
        lines.push(content.trimEnd().slice(0, -2))
        closed = true
        break
      }
      lines.push(content)
    }
  }

  const token = state.push('cairn_math_block', 'pre', 0)
  token.content = lines.join('\n')
  token.map = [startLine, line + 1]
  state.line = line + 1
  return true
})

md.renderer.rules.cairn_math_block = (tokens, index) =>
  `<pre class="markdown-math">${md.utils.escapeHtml(tokens[index].content)}</pre>\n`

/// `$ … $` innerhalb einer Zeile. Ein einzelnes Dollarzeichen und Beträge wie
/// `$5` bleiben unangetastet.
md.inline.ruler.before('escape', 'cairn_math_inline', (state, silent) => {
  if (state.src[state.pos] !== '$') return false
  const rest = state.src.slice(state.pos + 1)
  if (rest.length === 0 || rest[0] === ' ' || rest[0] === '$') return false

  const close = rest.search(/(?<![\\\s])\$/)
  if (close < 0) return false
  const content = rest.slice(0, close)
  if (content.length === 0 || content.includes('\n')) return false
  if (!silent) {
    const token = state.push('cairn_math_inline', 'code', 0)
    token.content = content
  }
  state.pos += content.length + 2
  return true
})

md.renderer.rules.cairn_math_inline = (tokens, index) =>
  `<code class="markdown-math-inline">${md.utils.escapeHtml(tokens[index].content)}</code>`

// MARK: - Zusammenfassung

export interface MarkdownSummary {
  headings: number
  tables: number
  lists: number
  codeBlocks: number
}

export function renderMarkdown(source: string): { html: string; summary: MarkdownSummary } {
  const tokens = md.parse(source, {})
  const summary: MarkdownSummary = { headings: 0, tables: 0, lists: 0, codeBlocks: 0 }
  for (const token of tokens) {
    if (token.type === 'heading_open') summary.headings += 1
    else if (token.type === 'table_open') summary.tables += 1
    else if (token.type === 'bullet_list_open' || token.type === 'ordered_list_open') summary.lists += 1
    else if (token.type === 'fence' || token.type === 'code_block') summary.codeBlocks += 1
  }
  return { html: md.renderer.render(tokens, md.options, {}), summary }
}
