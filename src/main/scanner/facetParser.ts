//
//  facetParser.ts
//  Cairn
//
//  Zerlegt einen Dateinamen in Stamm, Facette und Version. Der Stamm ist das,
//  was Aufgabe, Lösung, Korrektur und Quelle gemeinsam haben.
//

import type { FacetKind } from '@shared/facet'
import { normalized } from './germanText'

export interface ParsedName {
  /// Stamm ohne Facetten-Suffix und ohne Version.
  stem: string
  /// Basisname ohne Version, aber mit Facetten-Suffix — der Rückfall, wenn
  /// zum Stamm kein primäres Blatt existiert.
  fullStem: string
  kind: FacetKind
  version?: string
  /// Wahr, wenn `stem` durch Abschneiden eines Suffixes entstanden ist.
  trimmedSuffix: boolean
}

/// Suffixe in Vergleichsform (`Lösungen` und `Loesungen` ergeben denselben Schlüssel).
export const suffixKinds: Record<string, FacetKind> = {
  loesung: 'solution',
  loesungen: 'solution',
  musterloesung: 'solution',
  musterloesungen: 'solution',
  solution: 'solution',
  solutions: 'solution',
  korrektur: 'correction',
  korrekturen: 'correction',
  erklaerung: 'explanation',
  erklaerungen: 'explanation',
  anschrieb: 'annotated',
  anschriebe: 'annotated',
  annotated: 'annotated',
  // Diese Suffixe benennen nur das Blatt selbst und fallen beim Stamm weg.
  handout: 'primary',
  aufgabe: 'primary',
  aufgaben: 'primary',
  angabe: 'primary'
}

function splitExtension(fileName: string): { base: string; ext: string } {
  const dot = fileName.lastIndexOf('.')
  if (dot <= 0) return { base: fileName, ext: '' }
  return { base: fileName.slice(0, dot), ext: fileName.slice(dot + 1).toLowerCase() }
}

export function parseFacetName(fileName: string, inSourceFolder: boolean): ParsedName {
  const { base, ext } = splitExtension(fileName)

  let working = base.trim()
  let version: string | undefined

  const parenthesised = splittingParenthesisedVersion(working)
  if (parenthesised) {
    version = parenthesised.version
    working = parenthesised.rest
  }
  for (;;) {
    const split = splittingVersionToken(working)
    if (!split) break
    version = version ?? split.version
    working = split.rest
  }
  const fullStem = working

  let kind: FacetKind = 'primary'
  let trimmed = false
  const facetSplit = splittingFacetToken(working)
  if (facetSplit) {
    kind = facetSplit.kind
    working = facetSplit.rest
    trimmed = true
    // `foo_v1_Loesungen` — hinter dem Suffix kann noch eine Version stecken.
    for (;;) {
      const inner = splittingVersionToken(working)
      if (!inner) break
      version = version ?? inner.version
      working = inner.rest
    }
  }

  if (inSourceFolder && ext === 'tex') kind = 'source'

  return { stem: working, fullStem, kind, version, trimmedSuffix: trimmed }
}

// MARK: - Zerlegung

/// Letztes durch `_` oder `-` abgetrenntes Stück; nichts, wenn dann nichts übrig bliebe.
function splittingLastToken(text: string): { token: string; rest: string } | undefined {
  let index = -1
  for (let i = text.length - 1; i >= 0; i -= 1) {
    if (text[i] === '_' || text[i] === '-') {
      index = i
      break
    }
  }
  if (index <= 0 || index === text.length - 1) return undefined
  return { token: text.slice(index + 1), rest: text.slice(0, index) }
}

function splittingFacetToken(text: string): { kind: FacetKind; rest: string } | undefined {
  const split = splittingLastToken(text)
  if (!split) return undefined
  const kind = suffixKinds[normalized(split.token)]
  if (!kind) return undefined
  return { kind, rest: split.rest }
}

/// `_v1.1`, `-v2` — der Buchstabe `v` ist Pflicht, damit `Probeklausur_02` heil bleibt.
function splittingVersionToken(text: string): { version: string; rest: string } | undefined {
  const split = splittingLastToken(text)
  if (!split) return undefined
  const token = normalized(split.token)
  if (!token.startsWith('v')) return undefined
  const digits = token.slice(1)
  if (digits.length === 0) return undefined
  if (!/^[0-9]/.test(digits)) return undefined
  if (!/^[0-9.]+$/.test(digits)) return undefined
  return { version: digits, rest: split.rest }
}

/// ` (1)` am Ende, wie es Downloads anhängen.
function splittingParenthesisedVersion(text: string): { version: string; rest: string } | undefined {
  if (!text.endsWith(')')) return undefined
  const open = text.lastIndexOf('(')
  if (open < 0) return undefined
  const digits = text.slice(open + 1, text.length - 1)
  if (digits.length === 0 || !/^[0-9]+$/.test(digits)) return undefined
  const rest = text.slice(0, open).trim()
  if (rest.length === 0) return undefined
  return { version: digits, rest }
}
