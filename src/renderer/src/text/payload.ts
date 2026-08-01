//
//  payload.ts
//  Cairn
//
//  Das Laden einer Textdatei samt Grenzen. Gelesen wird im Hauptprozess;
//  hier entsteht daraus, was die Vorschau braucht.
//

import { parseCSV, type CSVTable } from './csv'

export const lineLimit = 8000
export const rowLimit = 4000
export const textByteLimit = 20_000_000
export const markdownByteLimit = 4_000_000
export const notebookByteLimit = 60_000_000

export interface TextPayload {
  lines: string[]
  table?: CSVTable
  isTruncated: boolean
  errorMessage?: string
}

export function splitLines(text: string): { lines: string[]; isTruncated: boolean } {
  const lines = text.split(/\r\n|\r|\n/)
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  if (lines.length > lineLimit) return { lines: lines.slice(0, lineLimit), isTruncated: true }
  return { lines, isTruncated: false }
}

export async function readTextPayload(path: string): Promise<TextPayload> {
  const result = await window.cairn.readTextFile(path, textByteLimit)
  if (!result.ok) return { lines: [], isTruncated: false, errorMessage: result.message }

  const { lines, isTruncated } = splitLines(result.text)
  const payload: TextPayload = { lines, isTruncated }
  if (path.toLowerCase().endsWith('.csv')) {
    const table = parseCSV(result.text, rowLimit)
    if (table) payload.table = table
  }
  return payload
}
