//
//  ThumbnailStore.swift
//  Cairn
//
//  Vorschaubilder der ersten PDF-Seite. Der Puffer liegt auf dem MainActor,
//  gerendert wird ausschließlich daneben: `PDFDocument` und `PDFPage` sind
//  nicht `Sendable` und entstehen und vergehen deshalb innerhalb der
//  Hintergrundarbeit. Zurück wandert nur ein fertiges `CGImage`.
//
//  Beobachtung ist bewusst fein aufgelöst: Nicht der Store meldet Änderungen,
//  sondern ein eigenes kleines Objekt je Bild. Trifft ein Vorschaubild ein,
//  zeichnet sich nur die Zeile neu, die es angefragt hat.
//

import AppKit
import Observation
import PDFKit

// MARK: - Zustand

/// Was die Ansicht zeichnen soll.
enum ThumbnailState {
    /// Auftrag läuft — Platzhalter in Zielgröße zeigen.
    case loading
    case ready(NSImage)
    /// Kein PDF, kaputtes PDF, passwortgeschützt — Rückfallebene zeigen.
    case unavailable
}

/// Ein einzelnes Vorschaubild als beobachtbares Objekt.
@Observable
private final class ThumbnailEntry {
    var image: NSImage?
    var isFailed = false
}

/// Seitenzahl und Seitenverhältnis — unabhängig von der Zielbreite und
/// deshalb getrennt vom Bild gepuffert.
@Observable
private final class PageFacts {
    var pageCount: Int?
    var aspect: CGFloat?
}

// MARK: - Store

@Observable
@MainActor
final class ThumbnailStore {
    static let shared = ThumbnailStore()

    /// Gleichzeitige Renderaufträge. Vier lasten die Kerne aus, ohne dass das
    /// Scrollen ins Stocken gerät.
    private static let maxConcurrent = 4
    private static let cacheLimit = 200
    private static let costLimit = 128 * 1024 * 1024

    @ObservationIgnored private let cache = NSCache<NSString, ThumbnailEntry>()
    /// Laufende Bildaufträge. Hier entsteht die Zusammenfassung: Fragen zehn
    /// Zeilen dasselbe Bild an, findet die zweite bis zehnte den Eintrag vor.
    @ObservationIgnored private var running: [String: ThumbnailEntry] = [:]
    @ObservationIgnored private var facts: [String: PageFacts] = [:]
    /// Dateien, für die bereits ein Auftrag unterwegs ist — verhindert, dass
    /// `aspect` und `pageCount` das PDF ein zweites Mal öffnen lassen.
    @ObservationIgnored private var pendingFacts: Set<String> = []
    @ObservationIgnored private var queue: [Job] = []
    @ObservationIgnored private var active = 0

    private init() {
        cache.countLimit = Self.cacheLimit
        cache.totalCostLimit = Self.costLimit
    }

    // MARK: Abfrage

    /// Fertiges Vorschaubild, sofern schon gerendert. Nil heißt „noch nicht da" —
    /// der Aufruf stößt das Rendern an und die Ansicht aktualisiert sich von selbst.
    func image(for facet: Facet, width: CGFloat) -> NSImage? {
        guard case .ready(let image) = state(for: facet, width: width) else { return nil }
        return image
    }

    /// Wie `image(for:width:)`, unterscheidet aber „lädt noch" von „gibt es nicht".
    func state(for facet: Facet, width: CGFloat) -> ThumbnailState {
        guard facet.isPDF else { return .unavailable }
        let entry = request(facet, width: width)
        if let image = entry.image { return .ready(image) }
        return entry.isFailed ? .unavailable : .loading
    }

    /// Seitenzahl des PDFs, sobald bekannt.
    func pageCount(for facet: Facet) -> Int? {
        guard facet.isPDF else { return nil }
        return inspected(facet).pageCount
    }

    /// Seitenverhältnis (Breite durch Höhe) der ersten Seite, sobald bekannt.
    /// Die Ansicht braucht es vor dem Bild, um ihre Höhe zu bestimmen.
    func aspect(for facet: Facet) -> CGFloat? {
        guard facet.isPDF else { return nil }
        return inspected(facet).aspect
    }

    /// Rendern für sichtbare Zeilen vorziehen.
    func prefetch(_ facets: [Facet], width: CGFloat) {
        for facet in facets where facet.isPDF {
            request(facet, width: width)
        }
    }

    // MARK: Aufträge

    private struct Job {
        var url: URL
        var factsKey: String
        /// Nil bedeutet: nur Seitenzahl und Format ermitteln, nicht zeichnen.
        var imageKey: String?
        var width: CGFloat?
        var scale: CGFloat
    }

    @discardableResult
    private func request(_ facet: Facet, width rawWidth: CGFloat) -> ThumbnailEntry {
        let width = Self.round(rawWidth)
        let scale = screenScale
        let key = Self.imageKey(facet, width: width, scale: scale)

        if let cached = cache.object(forKey: key as NSString) { return cached }
        if let pending = running[key] { return pending }

        let entry = ThumbnailEntry()
        running[key] = entry
        let factsKey = Self.factsKey(facet)
        if facts[factsKey] == nil { facts[factsKey] = PageFacts() }
        pendingFacts.insert(factsKey)
        // Ein Bildauftrag liest Seitenzahl und Format mit. Ein noch wartender
        // Nur-Nachsehen-Auftrag derselben Datei wird damit überflüssig.
        queue.removeAll { $0.imageKey == nil && $0.factsKey == factsKey }
        queue.append(Job(url: facet.url, factsKey: factsKey, imageKey: key, width: width, scale: scale))
        pump()
        return entry
    }

    /// Liefert die Seitendaten und stößt das Nachsehen an, wenn nichts läuft.
    private func inspected(_ facet: Facet) -> PageFacts {
        let key = Self.factsKey(facet)
        if let known = facts[key] {
            if known.aspect == nil, !pendingFacts.contains(key) {
                pendingFacts.insert(key)
                queue.append(Job(url: facet.url, factsKey: key, imageKey: nil, width: nil, scale: screenScale))
                pump()
            }
            return known
        }
        let fresh = PageFacts()
        facts[key] = fresh
        pendingFacts.insert(key)
        queue.append(Job(url: facet.url, factsKey: key, imageKey: nil, width: nil, scale: screenScale))
        pump()
        return fresh
    }

    private func pump() {
        while active < Self.maxConcurrent, !queue.isEmpty {
            let job = queue.removeFirst()
            active += 1
            Task.detached(priority: .utility) {
                let output = PDFPageRenderer.read(url: job.url, width: job.width, scale: job.scale)
                await self.finish(job, with: output)
            }
        }
    }

    private func finish(_ job: Job, with output: PDFPageRenderer.Output?) {
        active -= 1
        defer { pump() }

        pendingFacts.remove(job.factsKey)
        if let output, let known = facts[job.factsKey] {
            known.pageCount = output.pageCount
            known.aspect = output.aspect
        }

        guard let imageKey = job.imageKey,
              let entry = running.removeValue(forKey: imageKey) else { return }

        if let image = output?.image, let size = output?.pointSize {
            entry.image = NSImage(cgImage: image, size: size)
            cache.setObject(entry, forKey: imageKey as NSString, cost: image.bytesPerRow * image.height)
        } else {
            // Gescheiterte Versuche werden mitgepuffert, sonst versucht es die
            // Ansicht bei jedem Neuzeichnen erneut. Der Schlüssel trägt das
            // Änderungsdatum: Ein neu gebautes PDF bekommt seine Chance.
            entry.isFailed = true
            cache.setObject(entry, forKey: imageKey as NSString, cost: 1)
        }
    }

    // MARK: Schlüssel und Maße

    /// Pfad, Änderungsdatum, Zielbreite, Bildschirmskalierung. Wird das PDF neu
    /// gebaut, ändert sich das Datum und damit der Schlüssel.
    private static func imageKey(_ facet: Facet, width: CGFloat, scale: CGFloat) -> String {
        "\(factsKey(facet))|\(width)|\(scale)"
    }

    private static func factsKey(_ facet: Facet) -> String {
        "\(facet.url.path)|\(facet.modifiedAt.timeIntervalSinceReferenceDate)"
    }

    /// Ganze Punkte als Schlüsselbestandteil — sonst verfehlen 199,97 und 200
    /// denselben Puffereintrag.
    private static func round(_ width: CGFloat) -> CGFloat {
        min(1024, max(1, width.rounded()))
    }

    /// Retina: gerendert wird in Bildpunkten, nicht in Punkten.
    private var screenScale: CGFloat {
        min(3, max(1, NSScreen.main?.backingScaleFactor ?? 2))
    }
}

// MARK: - Zeichnen abseits des MainActors

/// Reine Hintergrundarbeit ohne Oberfläche.
///
/// Gezeichnet wird direkt in einen `CGContext` statt über
/// `PDFPage.thumbnail(of:for:)`: Der Kurzweg kennt keine Skalierung und liefert
/// auf einem Nebenthread ein Bild in einfacher Auflösung — auf Retina sichtbar
/// unscharf. Der eigene Kontext legt Bildpunktzahl und Papierweiß fest; Letzteres
/// braucht es, weil LaTeX-PDFs keinen Hintergrund zeichnen.
nonisolated enum PDFPageRenderer {
    nonisolated struct Output: Sendable {
        var pageCount: Int
        /// Breite durch Höhe der ersten Seite, Drehung eingerechnet.
        var aspect: CGFloat
        var image: CGImage?
        /// Größe in Punkten; die Bildpunktzahl liegt um die Skalierung darüber.
        var pointSize: CGSize?

        init(pageCount: Int, aspect: CGFloat, image: CGImage? = nil, pointSize: CGSize? = nil) {
            self.pageCount = pageCount
            self.aspect = aspect
            self.image = image
            self.pointSize = pointSize
        }
    }

    /// Öffnet das PDF und zeichnet die erste Seite. `width` nil bedeutet:
    /// nur Seitenzahl und Format ermitteln. Wirft nie, liefert im Zweifel nil.
    static func read(url: URL, width: CGFloat?, scale: CGFloat) -> Output? {
        guard let document = PDFDocument(url: url),
              !document.isLocked,
              document.pageCount > 0,
              let page = document.page(at: 0) else { return nil }

        let box = PDFDisplayBox.cropBox
        let bounds = page.bounds(for: box)
        // Querformat entsteht auch durch Drehung; die Seite meldet ihre Größe ungedreht.
        let quarter = ((page.rotation % 360) + 360) % 360
        let size = (quarter == 90 || quarter == 270)
            ? CGSize(width: bounds.height, height: bounds.width)
            : bounds.size
        guard size.width >= 1, size.height >= 1 else { return nil }

        let facts = Output(pageCount: document.pageCount, aspect: size.width / size.height)
        guard let width, width >= 1 else { return facts }

        let pointHeight = max(1, (width * size.height / size.width).rounded())
        let pixelWidth = Int((width * scale).rounded())
        let pixelHeight = Int((pointHeight * scale).rounded())
        guard pixelWidth > 0, pixelHeight > 0, pixelWidth <= 4096, pixelHeight <= 4096,
              let context = CGContext(
                  data: nil,
                  width: pixelWidth,
                  height: pixelHeight,
                  bitsPerComponent: 8,
                  bytesPerRow: 0,
                  space: CGColorSpaceCreateDeviceRGB(),
                  bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
              )
        else { return facts }

        context.setFillColor(gray: 1, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: CGFloat(pixelWidth), height: CGFloat(pixelHeight)))
        context.interpolationQuality = .high
        context.setShouldAntialias(true)
        context.setShouldSmoothFonts(true)

        context.saveGState()
        context.scaleBy(x: CGFloat(pixelWidth) / size.width, y: CGFloat(pixelHeight) / size.height)
        page.draw(with: box, to: context)
        context.restoreGState()

        var result = facts
        result.image = context.makeImage()
        result.pointSize = CGSize(width: width, height: pointHeight)
        return result
    }
}
