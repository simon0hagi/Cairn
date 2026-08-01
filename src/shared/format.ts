//
//  format.ts
//  Cairn
//
//  Beschriftungen. Deutsche Oberfläche, sachlicher Ton, Substantivform.
//

const dayFormatter = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric'
})

const momentFormatter = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
})

const decimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })

/// Dezimalpräfixe wie im Finder: 1 kB sind 1000 Byte, nicht 1024.
export function formatBytes(value: number): string {
  if (value < 1000) return `${value} Byte`
  const units = ['kB', 'MB', 'GB', 'TB']
  let size = value / 1000
  let index = 0
  while (size >= 1000 && index < units.length - 1) {
    size /= 1000
    index += 1
  }
  return `${decimal.format(size)} ${units[index]}`
}

export function formatFiles(count: number): string {
  return count === 1 ? '1 Datei' : `${count} Dateien`
}

export function formatDocuments(count: number): string {
  return count === 1 ? '1 Dokument' : `${count} Dokumente`
}

export function formatLines(count: number): string {
  return count === 1 ? '1 Zeile' : `${count} Zeilen`
}

export function formatPages(count: number): string {
  return count === 1 ? '1 Seite' : `${count} Seiten`
}

/// "noch 5 Tage", "heute", "vor 3 Tagen"
export function formatCountdown(days: number): string {
  if (days === 0) return 'heute'
  if (days === 1) return 'noch 1 Tag'
  if (days === -1) return 'gestern'
  return days > 1 ? `noch ${days} Tage` : `vor ${Math.abs(days)} Tagen`
}

export function formatDay(value: number): string {
  return dayFormatter.format(new Date(value))
}

export function formatMoment(value: number): string {
  return momentFormatter.format(new Date(value))
}

export function formatPage(index: number, total: number): string {
  return `Seite ${index + 1} von ${total}`
}
