//
//  PDFPreviewView.swift
//  Cairn
//
//  Die eingebettete Vorschau. Sie zeigt das PDF und die Seitenzahl, sonst
//  nichts — die vollständige Bedienung gehört in den Lesemodus (`ReaderView`).
//
//  Die zuletzt gesehene Seite wird pro Datei gemerkt, damit ein Rücksprung
//  nicht wieder auf Seite eins landet.
//

import PDFKit
import SwiftUI

struct PDFPreviewView: View {
    private let url: URL
    @Binding private var pageIndex: Int

    init(url: URL, pageIndex: Binding<Int>) {
        self.url = url
        self._pageIndex = pageIndex
    }

    @State private var document: PDFDocument?
    @State private var failureMessage: String?

    private var pageCount: Int { document?.pageCount ?? 0 }

    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            Color.pageCanvas

            PDFCanvas(document: document, pageIndex: $pageIndex)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .opacity(document == nil ? 0 : 1)

            if let failureMessage {
                ContentUnavailableView {
                    Label("Keine Vorschau", systemImage: "doc.badge.exclamationmark")
                } description: {
                    Text(failureMessage)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if pageCount > 0 {
                Text(Format.page(min(max(pageIndex, 0), pageCount - 1), of: pageCount))
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
                    .floatingBar(corner: Metrics.rowCorner)
                    .padding(Metrics.medium)
                    .accessibilityLabel("Seitenanzeige")
            }
        }
        .task(id: url) { load() }
    }

    private func load() {
        guard let loaded = PDFDocument(url: url) else {
            document = nil
            failureMessage = "Die Datei lässt sich nicht als PDF öffnen. Möglicherweise ist sie beschädigt."
            return
        }
        guard !loaded.isLocked else {
            document = nil
            failureMessage = "Das PDF ist passwortgeschützt und lässt sich hier nicht anzeigen."
            return
        }
        failureMessage = nil
        document = loaded
    }
}

// MARK: - Brücke zu PDFKit

private struct PDFCanvas: NSViewRepresentable {
    let document: PDFDocument?
    @Binding var pageIndex: Int

    func makeNSView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.displaysPageBreaks = true
        view.backgroundColor = .pageCanvas
        context.coordinator.startObserving(view)
        return view
    }

    func updateNSView(_ view: PDFView, context: Context) {
        let coordinator = context.coordinator
        coordinator.parent = self

        if view.document !== document {
            view.document = document
            // Der Sprung zur gemerkten Seite gilt als bereits gemeldet, sonst
            // schreibt die Bindung ihren eigenen Wert zurück.
            coordinator.syncedIndex = pageIndex
            let target = pageIndex
            // Erst nach dem Layout springen, sonst überschreibt `autoScales`
            // die Position.
            Task { @MainActor in
                guard let document = view.document,
                      target > 0,
                      target < document.pageCount,
                      let page = document.page(at: target) else { return }
                view.go(to: page)
            }
            return
        }

        guard pageIndex != coordinator.syncedIndex else { return }
        coordinator.syncedIndex = pageIndex
        if let document = view.document,
           pageIndex >= 0,
           pageIndex < document.pageCount,
           let page = document.page(at: pageIndex) {
            view.go(to: page)
        }
    }

    func makeCoordinator() -> Coordinator {
        Coordinator(parent: self)
    }

    static func dismantleNSView(_ nsView: PDFView, coordinator: Coordinator) {
        coordinator.stopObserving()
    }

    final class Coordinator: NSObject {
        var parent: PDFCanvas
        /// Zuletzt zwischen Ansicht und Bindung abgeglichene Seite. Beide
        /// Richtungen prüfen gegen diesen Wert — damit endet die Kette nach
        /// einem Schritt, statt sich gegenseitig neu auszulösen.
        var syncedIndex: Int = -1

        init(parent: PDFCanvas) {
            self.parent = parent
        }

        func startObserving(_ view: PDFView) {
            NotificationCenter.default.addObserver(
                self,
                selector: #selector(pageDidChange(_:)),
                name: .PDFViewPageChanged,
                object: view
            )
        }

        func stopObserving() {
            NotificationCenter.default.removeObserver(self)
        }

        @objc private func pageDidChange(_ note: Notification) {
            guard let view = note.object as? PDFView,
                  let document = view.document,
                  let page = view.currentPage else { return }
            let index = document.index(for: page)
            guard index >= 0, index != syncedIndex else { return }
            syncedIndex = index
            parent.pageIndex = index
        }
    }
}
