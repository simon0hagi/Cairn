//
//  DocumentThumbnail.swift
//  Cairn
//
//  Das Vorschaubild eines Dokuments: die erste Seite des primären PDFs als
//  Blatt Papier, sonst ein Symbol in der Rollenfarbe. Aus einer Liste aus
//  Text wird damit eine Materialsammlung, in der man ein Blatt wiedererkennt.
//
//  Die Ansicht meldet bei jedem Vorschlag genau eine Größe — die übergebene
//  Breite und die daraus berechnete Höhe. `NavigationSplitView` fragt seine
//  Spalten mit (0, 0) nach der Mindestgröße; eine Ansicht, die darauf eine
//  große Wunschhöhe meldet, sprengt das Fensterlayout.
//

import AppKit
import SwiftUI

struct DocumentThumbnail: View {
    private let document: StudyDocument
    private let width: CGFloat

    init(document: StudyDocument, width: CGFloat) {
        self.document = document
        self.width = min(1024, max(1, width.rounded()))
    }

    @Environment(\.colorScheme) private var colorScheme

    /// A4 hochkant, solange die echte Seitengröße unbekannt ist. Sie trifft für
    /// gesetzte Lernblätter fast immer zu; Querformate korrigieren sich, sobald
    /// der Store die Seitengröße gemeldet hat — das geschieht vor dem Bild.
    private static let a4Aspect: CGFloat = 1 / 1.414_213_6
    private static let corner = Metrics.tight

    /// Wie stark das weiße Blatt im Dunkelmodus zurückgenommen wird. Deckkraft
    /// statt eigener Farbe: darunter liegt `pageCanvas`, das Ergebnis ist
    /// berechenbar und bleibt in beiden Erscheinungsbildern semantisch.
    private static let darkPaper: Double = 0.86

    var body: some View {
        let facet = document.primary
        // Reihenfolge zählt: Der Bildauftrag meldet Seitengröße und Seitenzahl
        // mit, `aspect` muss dafür kein zweites Mal ins PDF sehen.
        let state = facet.map { ThumbnailStore.shared.state(for: $0, width: width) } ?? .unavailable
        let aspect = facet.flatMap { ThumbnailStore.shared.aspect(for: $0) } ?? Self.a4Aspect
        let height = max(1, (width / max(aspect, 0.05)).rounded())

        tile(state: state, facet: facet)
            .frame(width: width, height: height)
            .animation(.easeOut(duration: 0.18), value: isReady(state))
            // Das Bild trägt nichts, was die Zeile nicht schon als Text sagt.
            .accessibilityHidden(true)
    }

    private func isReady(_ state: ThumbnailState) -> Bool {
        if case .ready = state { return true }
        return false
    }

    // MARK: - Kacheln

    /// „Lädt noch" und „fertig" teilen sich denselben Zweig: Dadurch bleibt die
    /// Ansichtsidentität erhalten, das Blatt liegt schon da und nur das Bild
    /// blendet auf — kein Größensprung, kein Zappeln.
    @ViewBuilder
    private func tile(state: ThumbnailState, facet: Facet?) -> some View {
        if case .unavailable = state {
            fallback(facet: facet)
        } else {
            paper(image: readyImage(state))
        }
    }

    private func readyImage(_ state: ThumbnailState) -> NSImage? {
        if case .ready(let image) = state { return image }
        return nil
    }

    /// Ein Blatt Papier: weiße Fläche, Haarlinie als Kante, sehr weicher Schatten.
    private func paper(image: NSImage?) -> some View {
        let shape = RoundedRectangle(cornerRadius: Self.corner, style: .continuous)
        return ZStack {
            Color.pageCanvas
            ZStack {
                Color.white
                if let image {
                    Image(nsImage: image)
                        .resizable()
                        .interpolation(.high)
                        .transition(.opacity)
                }
            }
            .opacity(colorScheme == .dark ? Self.darkPaper : 1)
        }
        .clipShape(shape)
        .overlay {
            shape.strokeBorder(.separator, lineWidth: 0.5)
        }
        .shadow(color: .black.opacity(colorScheme == .dark ? 0.35 : 0.12), radius: 2.5, y: 1)
    }

    /// Rückfallebene für Notebooks, Textdateien und PDFs, die sich nicht öffnen
    /// lassen: Symbol in der Rollenfarbe auf ruhigem Grund, nie ein leeres Rechteck.
    ///
    /// Der Grund ist bewusst `pageCanvas` und nicht Papierweiß — eine vertiefte
    /// Fläche sagt „hier liegt keine Seite", ein weißes Rechteck sähe aus wie ein
    /// leeres Blatt.
    private func fallback(facet: Facet?) -> some View {
        let shape = RoundedRectangle(cornerRadius: Self.corner, style: .continuous)
        return shape
            .fill(Color.pageCanvas)
            .overlay {
                TintedIcon(
                    systemName: Self.symbol(for: facet),
                    tint: document.role.tint,
                    size: min(max(width * 0.42, Metrics.roleIcon), 44)
                )
            }
            .overlay {
                shape.strokeBorder(.separator.opacity(0.7), lineWidth: 0.5)
            }
    }

    /// Das Glyph steht für den Dateityp, die Farbe für die Rolle.
    private static func symbol(for facet: Facet?) -> String {
        guard let facet else { return "doc" }
        if facet.isPDF { return "doc.text" }
        if facet.isNotebook { return "curlybraces.square" }
        if facet.isMarkdown { return "text.alignleft" }
        if facet.isText { return facet.kind.symbolName }
        return "doc"
    }
}
