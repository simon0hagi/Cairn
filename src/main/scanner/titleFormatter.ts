//
//  titleFormatter.ts
//  Cairn
//
//  Aus Dateinamen werden Überschriften. Die Regeln sind bewusst zurückhaltend:
//  lesbar schlägt clever, im Zweifel bleibt der Name so, wie er dasteht.
//

import { normalized, restoringUmlauts } from './germanText'

const acronyms: Record<string, string> = {
  iv: 'IV',
  itiv: 'ITIV',
  iiit: 'IIIT',
  alu: 'ALU',
  ki: 'KI',
  ml: 'ML',
  ai: 'AI',
  mlp: 'MLP',
  lds: 'LDS',
  lti: 'LTI',
  riscv: 'RISC-V',
  lcleiter: 'LC-Leiter',
  cpu: 'CPU',
  gpu: 'GPU',
  onnx: 'ONNX',
  mnist: 'MNIST',
  fft: 'FFT',
  dft: 'DFT',
  fir: 'FIR',
  iir: 'IIR',
  adc: 'ADC',
  dac: 'DAC',
  pytorch: 'PyTorch',
  numpy: 'NumPy',
  pdf: 'PDF',
  sram: 'SRAM',
  dram: 'DRAM',
  fpga: 'FPGA'
}

const smallWords = new Set([
  'to',
  'of',
  'and',
  'or',
  'vs',
  'the',
  'aus',
  'und',
  'der',
  'die',
  'das',
  'von',
  'zu',
  'im',
  'in',
  'mit',
  'fuer'
])

/// Wörter, die zum folgenden Substantiv gehören und keine eigene Aufzählungsspalte sind.
const adjectives = new Set([
  'analoger',
  'analoge',
  'analoges',
  'analogen',
  'digitaler',
  'digitale',
  'digitales',
  'digitalen',
  'linearer',
  'lineare',
  'stochastischer',
  'stochastische',
  'komplexer',
  'allgemeiner',
  'zeitdiskreter',
  'zeitkontinuierlicher'
])

/// Tokens, ab denen ein Name erst interessant wird — alles davor ist Modulballast.
const roleWords = new Set([
  'vorlesung',
  'vorlesungen',
  'uebung',
  'uebungen',
  'praktikum',
  'workshop',
  'klausur',
  'probeklausur',
  'skript'
])

const languageTags = new Set(['de', 'en', 'ger', 'eng'])

// MARK: - Öffentlich

/// Titel eines Dokuments. `groupDirectoryName` unterdrückt Wiederholungen:
/// in der Gruppe "Tag 01" heißt `Tag01_Zusatzaufgaben` nur noch "Zusatzaufgaben".
export function documentTitle(stem: string, groupDirectoryName?: string): string {
  let name = stem
  if (groupDirectoryName && studyDay(groupDirectoryName)) {
    const day = studyDay(name)
    if (day && day.rest.length > 0) name = day.rest
  }
  return headline(name)
}

export function groupTitle(directoryName: string): string {
  const day = studyDay(directoryName)
  if (day) return day.label
  return headline(directoryName)
}

export function groupSubtitle(directoryName: string): string | undefined {
  const day = studyDay(directoryName)
  if (!day || day.rest.length === 0) return undefined
  return topicList(day.rest)
}

/// `Tag01_Korrelation_…` → { label: "Tag 01", rest: "Korrelation_…" }.
export function studyDay(name: string): { label: string; rest: string } | undefined {
  if (!normalized(name).startsWith('tag')) return undefined
  const afterTag = name.slice(3)
  const digitMatch = /^[0-9]+/.exec(afterTag)
  if (!digitMatch) return undefined
  const digits = digitMatch[0]
  let rest = afterTag.slice(digits.length)
  if (rest[0] === '_' || rest[0] === '-' || rest[0] === ' ') rest = rest.slice(1)
  return { label: `Tag ${digits}`, rest }
}

// MARK: - Bausteine

function headline(raw: string): string {
  const name = raw.trim()
  if (name.length === 0) return name
  // Enthält der Name schon Leerzeichen, ist er von Hand geschrieben und bleibt so.
  if (name.includes(' ')) return restoringUmlauts(name)

  let tokens = split(name)
  if (tokens.length > 1 && languageTags.has(normalized(tokens[tokens.length - 1]))) {
    tokens = tokens.slice(0, -1)
  }
  let start = -1
  for (let index = tokens.length - 1; index > 0; index -= 1) {
    if (roleWords.has(normalized(tokens[index]))) {
      start = index
      break
    }
  }
  if (start > 0) tokens = tokens.slice(start)
  if (tokens.length === 0) return restoringUmlauts(name)

  const words = tokens.map((token, index) => word(token, index === 0))
  // Führende Ordnungszahl absetzen: `11_pytorch_linear_de` → "11 · PyTorch Linear"
  if (words.length > 1 && /^[0-9]+$/.test(tokens[0])) {
    return `${words[0]} · ${words.slice(1).join(' ')}`
  }
  return words.join(' ')
}

function topicList(raw: string): string {
  const tokens = split(raw)
  const units: string[] = []
  let index = 0
  while (index < tokens.length) {
    let unit = word(tokens[index], units.length === 0)
    while (adjectives.has(normalized(tokens[index])) && index + 1 < tokens.length) {
      index += 1
      unit += ` ${word(tokens[index], false)}`
    }
    units.push(unit)
    index += 1
  }
  return units.join(', ')
}

function split(name: string): string[] {
  return name.split(/[_-]/).filter((part) => part.length > 0)
}

function word(token: string, isFirst: boolean): string {
  const key = normalized(token)
  const acronym = acronyms[key]
  if (acronym) return acronym
  if (!isFirst && smallWords.has(key)) return key

  let text = token
  if (text === text.toLowerCase()) {
    text = text.slice(0, 1).toUpperCase() + text.slice(1)
  }
  return restoringUmlauts(splittingTrailingNumber(text))
}

/// `uebung01` → "Uebung 01", aber `U1` und `VL1` bleiben zusammen.
function splittingTrailingNumber(text: string): string {
  const match = /[0-9]+$/.exec(text)
  if (!match) return text
  const letters = text.slice(0, text.length - match[0].length)
  if (letters.length < 3) return text
  if (!/^\p{L}+$/u.test(letters)) return text
  return `${letters} ${match[0]}`
}
