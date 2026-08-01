//
//  thumbnails.ts
//  Cairn
//
//  Vorschaubilder der ersten PDF-Seite. Der Puffer ist ein Modulzustand, kein
//  React-Zustand: Trifft ein Bild ein, zeichnet sich nur die Zeile neu, die es
//  angefragt hat.
//
//  Beobachtung ist bewusst fein aufgelöst — je Schlüssel eine eigene Liste von
//  Zuhörern. Ein Bildauftrag liest Seitenzahl und Format mit; ein noch
//  wartender Nur-Nachsehen-Auftrag derselben Datei wird damit überflüssig.
//

import { useEffect, useState } from 'react'

import type { PDFPageProxy } from 'pdfjs-dist'

import { facetIsPDF, type Facet } from '@shared/facet'

import { openDocument } from './pdf'

export type ThumbnailState =
  /// Auftrag läuft — Platzhalter in Zielgröße zeigen.
  | { kind: 'loading' }
  | { kind: 'ready'; url: string }
  /// Kein PDF, kaputtes PDF, passwortgeschützt — Rückfallebene zeigen.
  | { kind: 'unavailable' }

export interface PageFacts {
  pageCount?: number
  /// Breite durch Höhe der ersten Seite.
  aspect?: number
}

/// Gleichzeitige Renderaufträge. Vier lasten die Kerne aus, ohne dass das
/// Scrollen ins Stocken gerät.
const maxConcurrent = 4
const cacheLimit = 200

interface Entry {
  url?: string
  failed: boolean
}

const images = new Map<string, Entry>()
const facts = new Map<string, PageFacts>()
const pendingImages = new Set<string>()
const pendingFacts = new Set<string>()
const listeners = new Map<string, Set<() => void>>()

interface Job {
  path: string
  factsKey: string
  /// Fehlt, wenn nur Seitenzahl und Format ermittelt werden sollen.
  imageKey?: string
  width?: number
  scale: number
}

let queue: Job[] = []
let active = 0

// MARK: - Schlüssel

/// Pfad, Änderungsdatum, Zielbreite, Bildschirmskalierung. Wird das PDF neu
/// gebaut, ändert sich das Datum und damit der Schlüssel.
function factsKeyFor(facet: Facet): string {
  return `${facet.path}|${facet.modifiedAt}`
}

function imageKeyFor(facet: Facet, width: number, scale: number): string {
  return `${factsKeyFor(facet)}|${width}|${scale}`
}

/// Ganze Punkte als Schlüsselbestandteil — sonst verfehlen 199,97 und 200
/// denselben Puffereintrag.
function roundWidth(width: number): number {
  return Math.min(1024, Math.max(1, Math.round(width)))
}

function screenScale(): number {
  return Math.min(3, Math.max(1, Math.round(window.devicePixelRatio || 1)))
}

// MARK: - Beobachtung

function notify(key: string): void {
  const set = listeners.get(key)
  if (!set) return
  for (const listener of [...set]) listener()
}

function subscribe(key: string, listener: () => void): () => void {
  const set = listeners.get(key) ?? new Set<() => void>()
  set.add(listener)
  listeners.set(key, set)
  return () => {
    set.delete(listener)
    if (set.size === 0) listeners.delete(key)
  }
}

// MARK: - Aufträge

function pump(): void {
  while (active < maxConcurrent && queue.length > 0) {
    const job = queue.shift()
    if (!job) return
    active += 1
    void run(job).finally(() => {
      active -= 1
      pump()
    })
  }
}

async function run(job: Job): Promise<void> {
  const task = openDocument(job.path)
  try {
    const document = await task.promise
    const page = await document.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const aspect = base.width / base.height

    const known = facts.get(job.factsKey) ?? {}
    known.pageCount = document.numPages
    known.aspect = aspect
    facts.set(job.factsKey, known)
    pendingFacts.delete(job.factsKey)
    notify(job.factsKey)

    if (job.imageKey && job.width) {
      const url = await render(page, job.width, job.scale)
      store(job.imageKey, url ? { url, failed: false } : { failed: true })
    }
  } catch {
    pendingFacts.delete(job.factsKey)
    notify(job.factsKey)
    // Gescheiterte Versuche werden mitgepuffert, sonst versucht es die Ansicht
    // bei jedem Neuzeichnen erneut. Der Schlüssel trägt das Änderungsdatum:
    // Ein neu gebautes PDF bekommt seine Chance.
    if (job.imageKey) store(job.imageKey, { failed: true })
  } finally {
    if (job.imageKey) pendingImages.delete(job.imageKey)
    void task.destroy()
  }
}

/// Gezeichnet wird in Bildpunkten, nicht in Punkten — auf einem Bildschirm mit
/// hoher Auflösung wäre die Seite sonst sichtbar unscharf. Der weiße Grund ist
/// nötig, weil LaTeX-PDFs keinen Hintergrund zeichnen.
async function render(page: PDFPageProxy, width: number, scale: number): Promise<string | undefined> {
  const base = page.getViewport({ scale: 1 })
  const pixelWidth = Math.round(width * scale)
  if (pixelWidth < 1 || pixelWidth > 4096) return undefined

  const viewport = page.getViewport({ scale: pixelWidth / base.width })
  const pixelHeight = Math.round(viewport.height)
  if (pixelHeight < 1 || pixelHeight > 4096) return undefined

  const canvas = document.createElement('canvas')
  canvas.width = pixelWidth
  canvas.height = pixelHeight
  const context = canvas.getContext('2d')
  if (!context) return undefined

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, pixelWidth, pixelHeight)

  await page.render({ canvas, canvasContext: context, viewport }).promise

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  return blob ? URL.createObjectURL(blob) : undefined
}

function store(key: string, entry: Entry): void {
  images.set(key, entry)
  notify(key)
  // Ältester Eintrag zuerst: `Map` bewahrt die Einfügereihenfolge.
  while (images.size > cacheLimit) {
    const oldest = images.keys().next()
    if (oldest.done) break
    const evicted = images.get(oldest.value)
    if (evicted?.url) URL.revokeObjectURL(evicted.url)
    images.delete(oldest.value)
  }
}

function requestImage(facet: Facet, width: number): void {
  const key = imageKeyFor(facet, width, screenScale())
  if (images.has(key) || pendingImages.has(key)) return

  pendingImages.add(key)
  const factsKey = factsKeyFor(facet)
  pendingFacts.add(factsKey)
  // Ein Bildauftrag liest Seitenzahl und Format mit — ein noch wartender
  // Nur-Nachsehen-Auftrag derselben Datei wird damit überflüssig.
  queue = queue.filter((job) => !(job.imageKey === undefined && job.factsKey === factsKey))
  queue.push({ path: facet.path, factsKey, imageKey: key, width, scale: screenScale() })
  pump()
}

function requestFacts(facet: Facet): void {
  const key = factsKeyFor(facet)
  const known = facts.get(key)
  if (known?.aspect !== undefined) return
  if (pendingFacts.has(key)) return
  pendingFacts.add(key)
  queue.push({ path: facet.path, factsKey: key, scale: screenScale() })
  pump()
}

// MARK: - Abfrage

/// Zustand des Vorschaubilds. Der Aufruf stößt das Rendern an; die Ansicht
/// aktualisiert sich von selbst, sobald das Bild da ist.
export function useThumbnail(facet: Facet | undefined, width: number): ThumbnailState {
  const isPDF = facet !== undefined && facetIsPDF(facet)
  const rounded = roundWidth(width)
  const key = isPDF && facet ? imageKeyFor(facet, rounded, screenScale()) : ''
  const [, bump] = useState(0)

  useEffect(() => {
    if (!isPDF || !facet) return
    requestImage(facet, rounded)
    return subscribe(key, () => bump((value) => value + 1))
  }, [isPDF, facet, rounded, key])

  if (!isPDF) return { kind: 'unavailable' }
  const entry = images.get(key)
  if (entry?.url) return { kind: 'ready', url: entry.url }
  if (entry?.failed) return { kind: 'unavailable' }
  return { kind: 'loading' }
}

/// Seitenzahl und Seitenverhältnis. Die Ansicht braucht das Verhältnis vor dem
/// Bild, um ihre Höhe zu bestimmen.
export function usePageFacts(facet: Facet | undefined): PageFacts {
  const isPDF = facet !== undefined && facetIsPDF(facet)
  const key = isPDF && facet ? factsKeyFor(facet) : ''
  const [, bump] = useState(0)

  useEffect(() => {
    if (!isPDF || !facet) return
    requestFacts(facet)
    return subscribe(key, () => bump((value) => value + 1))
  }, [isPDF, facet, key])

  if (!isPDF) return {}
  return facts.get(key) ?? {}
}
