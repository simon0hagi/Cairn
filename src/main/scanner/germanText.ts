//
//  germanText.ts
//  Cairn
//
//  Vergleichsform und Rück-Transliteration deutscher Umlaute.
//

/// Kleingeschrieben, Umlaute als `ae`/`oe`/`ue`, ohne Diakritika.
/// `Übung` und `Uebung` ergeben denselben Schlüssel.
export function normalized(text: string): string {
  let out = text.normalize('NFC').toLowerCase()
  for (const [umlaut, plain] of [
    ['ä', 'ae'],
    ['ö', 'oe'],
    ['ü', 'ue'],
    ['ß', 'ss']
  ] as const) {
    out = out.split(umlaut).join(plain)
  }
  // Übrige Diakritika abziehen — `folding(.diacriticInsensitive)`.
  return out.normalize('NFD').replace(/\p{Diacritic}/gu, '')
}

/// Nur Fragmente, bei denen die Rückübersetzung eindeutig ist. Die Reihenfolge
/// zählt: `uebung` muss vor `ueber` greifen.
const umlautFragments: ReadonlyArray<readonly [plain: string, umlaut: string]> = [
  ['uebung', 'übung'],
  ['loesung', 'lösung'],
  ['pruefung', 'prüfung'],
  ['erklaerung', 'erklärung'],
  ['einfuehrung', 'einführung'],
  ['fuehrung', 'führung'],
  ['naeherung', 'näherung'],
  ['zusaetz', 'zusätz'],
  ['schaetz', 'schätz'],
  ['zaehl', 'zähl'],
  ['groesse', 'größe'],
  ['moeglich', 'möglich'],
  ['uebertrag', 'übertrag'],
  ['uebersicht', 'übersicht'],
  ['ueber', 'über'],
  ['aequivalen', 'äquivalen'],
  ['kanaele', 'kanäle'],
  ['taet', 'tät'] // Stationaritaet, Ergodizitaet, Entwurfsqualitaet
]

export function restoringUmlauts(text: string): string {
  return umlautFragments.reduce(
    (partial, [plain, umlaut]) => replacingPreservingCase(partial, plain, umlaut),
    text
  )
}

function replacingPreservingCase(text: string, plain: string, umlaut: string): string {
  let result = ''
  let rest = text
  const needle = plain.toLowerCase()

  for (;;) {
    const index = rest.toLowerCase().indexOf(needle)
    if (index < 0) break
    result += rest.slice(0, index)
    const matched = rest.slice(index, index + plain.length)
    const isUpper = matched[0] !== matched[0]?.toLowerCase()
    result += isUpper ? umlaut[0].toUpperCase() + umlaut.slice(1) : umlaut
    rest = rest.slice(index + plain.length)
  }
  return result + rest
}
