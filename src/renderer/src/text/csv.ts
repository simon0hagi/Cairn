//
//  csv.ts
//  Cairn
//
//  Sonderfall CSV: Die Anki-Karteikarten liegen als CSV vor. Als Kommatext
//  sind sie unlesbar, deshalb gibt es dafür eine echte Tabelle — der Quelltext
//  bleibt über den Umschalter erreichbar.
//

import { decodeEntities } from './entities'

export interface CSVRow {
  id: number
  cells: string[]
}

export interface CSVTable {
  header: string[]
  rows: CSVRow[]
  columnCount: number
  isTruncated: boolean
}

/// Trennzeichen wird geraten: Komma, Semikolon oder Tabulator, je nachdem was
/// in der ersten Zeile außerhalb von Anführungszeichen überwiegt.
export function guessDelimiter(text: string): string {
  const firstLine = text.split(/[\r\n]/, 1)[0] ?? ''
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 }
  let quoted = false
  for (const character of firstLine) {
    if (character === '"') {
      quoted = !quoted
      continue
    }
    if (quoted) continue
    if (character in counts) counts[character] += 1
  }
  let best = ','
  let bestCount = 0
  for (const [key, value] of Object.entries(counts)) {
    if (value > bestCount || (value === bestCount && value > 0 && key > best)) {
      best = key
      bestCount = value
    }
  }
  return bestCount > 0 ? best : ','
}

export function parseCSV(text: string, rowLimit: number): CSVTable | undefined {
  const separator = guessDelimiter(text)
  let records: string[][] = []
  let cells: string[] = []
  let current = ''
  let quoted = false
  let position = 0
  let truncated = false

  while (position < text.length) {
    const character = text[position]

    if (quoted) {
      if (character === '"') {
        if (text[position + 1] === '"') {
          current += '"'
          position += 2
          continue
        }
        quoted = false
        position += 1
        continue
      }
      current += character
      position += 1
      continue
    }

    if (character === '"') {
      quoted = true
    } else if (character === separator) {
      cells.push(current)
      current = ''
    } else if (character === '\r') {
      // Zeilenende wird allein am Zeilenvorschub erkannt.
    } else if (character === '\n') {
      cells.push(current)
      current = ''
      records.push(cells)
      cells = []
      if (records.length > rowLimit) truncated = true
    } else {
      current += character
    }
    position += 1
    if (truncated) break
  }

  if (current.length > 0 || cells.length > 0) {
    cells.push(current)
    records.push(cells)
  }

  records = records.filter(
    (record) => record.length > 1 || record.some((cell) => cell.trim().length > 0)
  )
  const first = records[0]
  if (!first || first.length < 2) return undefined

  const columns = records.reduce((widest, record) => Math.max(widest, record.length), 0)
  const header = normalize(first, columns)
  const rows = records.slice(1).map((record, index) => ({ id: index, cells: normalize(record, columns) }))
  return { header, rows, columnCount: columns, isTruncated: truncated }
}

function normalize(record: string[], count: number): string[] {
  const cells = record.map(cleanCell)
  while (cells.length < count) cells.push('')
  return cells.slice(0, count)
}

/// Anki legt seine Felder mit HTML ab. Als roher Quelltext wäre eine Karte
/// kaum lesbar, deshalb werden Zeilenumbrüche übernommen, Tags entfernt und
/// Entities aufgelöst.
export function cleanCell(cell: string): string {
  let value = cell
  if (value.includes('<')) {
    for (const tag of ['<br>', '<br/>', '<br />', '</div>', '</p>', '</li>', '</tr>']) {
      value = value.replace(new RegExp(escapeRegExp(tag), 'gi'), '\n')
    }
    value = value.replace(/<\/?[A-Za-z][A-Za-z0-9]*(\s[^<>]*)?\/?>/g, '')
  }
  if (value.includes('&')) {
    value = decodeEntities(value)
  }
  return value.trim()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
