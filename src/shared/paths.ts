//
//  paths.ts
//  Cairn
//
//  Modulrelative Pfade werden durchgehend mit `/` geschrieben, auch unter
//  Windows: sie sind Schlüssel und Anzeigeform, nicht Dateisystempfade.
//  Absolute Pfade behalten die Windows-Schreibweise.
//

/// Modulrelativer Pfad einer Datei, mit `/` und ohne führenden Trenner.
export function moduleRelative(modulePath: string, path: string): string {
  const root = normalize(modulePath)
  const target = normalize(path)
  const prefix = root.endsWith('/') ? root : `${root}/`
  if (target.toLowerCase().startsWith(prefix.toLowerCase())) {
    return target.slice(prefix.length)
  }
  return target
}

/// Umkehrung: aus dem Schlüssel wieder ein Pfad im Dateisystem.
export function moduleAbsolute(modulePath: string, relative: string): string {
  const separator = modulePath.includes('\\') ? '\\' : '/'
  const trimmed = modulePath.endsWith(separator) ? modulePath.slice(0, -1) : modulePath
  return `${trimmed}${separator}${relative.split('/').join(separator)}`
}

function normalize(path: string): string {
  return path.split('\\').join('/')
}
