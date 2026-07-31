//
//  ModuleView.swift
//  Cairn
//
//  Drei Spalten: Rolle, Dokument, Facette. Die zuletzt gesehene PDF-Seite wird
//  auf Modulebene gemerkt, damit ein Rücksprung dort landet, wo man aufhörte.
//
//  Über allem liegt der Lesemodus. macOS kennt kein `fullScreenCover`, deshalb
//  ist er ein Overlay, das den gesamten Fensterinhalt verdeckt — Seitenleiste,
//  Liste und Werkzeugleiste inbegriffen.
//

import SwiftUI

struct ModuleView: View {
    let module: StudyModule

    @Environment(ModuleStore.self) private var store

    @State private var roleSelection: RoleSelection = .all
    @State private var documentID: StudyDocument.ID?
    @State private var pageMemory: [URL: Int] = [:]
    @State private var columnVisibility: NavigationSplitViewVisibility = .all
    /// Gesetzt heißt: Lesemodus über dem ganzen Fenster.
    @State private var readerFacet: Facet?

    private var selectedDocument: StudyDocument? {
        guard let documentID else { return nil }
        return module.allDocuments.first { $0.id == documentID }
    }

    var body: some View {
        // Der Split muss die Wurzel bleiben: verpackt man ihn in einen ZStack,
        // verliert SwiftUI die Verzahnung mit dem Fensterchrom und zeichnet die
        // Spalten bis in die Titelleiste hinein. Der Lesemodus liegt deshalb als
        // Overlay darüber — er verdeckt den Split vollständig, und Auswahl wie
        // Scrollstand überleben, weil der Split in der Hierarchie bleibt.
        splitView
            .overlay {
                if let facet = readerFacet {
                    ReaderView(
                        facet: facet,
                        title: readerTitle(for: facet),
                        subtitle: readerSubtitle(for: facet),
                        pageIndex: pageBinding(for: facet.url),
                        onClose: { readerFacet = nil }
                    )
                    .transition(.opacity.combined(with: .scale(scale: 0.98)))
                }
            }
            .animation(.smooth(duration: 0.22), value: readerFacet)
            .toolbar(readerFacet == nil ? .visible : .hidden, for: .windowToolbar)
            .focusedSceneValue(\.openModuleURL, module.url)
    }

    private var splitView: some View {
        NavigationSplitView(columnVisibility: $columnVisibility) {
            RoleSidebar(module: module, selection: $roleSelection)
                .navigationSplitViewColumnWidth(
                    min: Metrics.sidebarMin,
                    ideal: Metrics.sidebarIdeal,
                    max: Metrics.sidebarMax
                )
        } content: {
            DocumentListView(
                module: module,
                roleSelection: roleSelection,
                selection: $documentID
            )
            .navigationSplitViewColumnWidth(
                min: Metrics.listMin,
                ideal: Metrics.listIdeal,
                max: Metrics.listMax
            )
        } detail: {
            detail
        }
        .navigationTitle(module.name)
        .navigationSubtitle(subtitle)
        .toolbar { toolbar }
        .onChange(of: roleSelection) { _, _ in
            if let documentID, !visibleDocumentIDs.contains(documentID) {
                self.documentID = nil
            }
        }
    }

    private var subtitle: String {
        var parts = [Format.files(module.fileCount), Format.bytes(module.byteSize)]
        let stale = module.staleDocuments.count
        if stale > 0 {
            parts.append(stale == 1 ? "1 veraltetes PDF" : "\(stale) veraltete PDFs")
        }
        return parts.joined(separator: " · ")
    }

    private var visibleDocumentIDs: Set<StudyDocument.ID> {
        switch roleSelection {
        case .all:
            return Set(module.allDocuments.map(\.id))
        case .role(let role):
            guard let section = module.section(role) else { return [] }
            return Set(section.groups.flatMap(\.documents).map(\.id))
        }
    }

    // MARK: - Lesemodus

    /// Die Seitenbindung ist dieselbe wie in der Vorschau, damit die Seite beim
    /// Verlassen des Lesemodus erhalten bleibt.
    private func pageBinding(for url: URL) -> Binding<Int> {
        Binding(
            get: { pageMemory[url] ?? 0 },
            set: { pageMemory[url] = $0 }
        )
    }

    private func documentOwning(_ facet: Facet) -> StudyDocument? {
        if let selectedDocument, selectedDocument.facets.contains(facet) {
            return selectedDocument
        }
        return module.allDocuments.first { $0.facets.contains(facet) }
    }

    private func readerTitle(for facet: Facet) -> String {
        documentOwning(facet)?.title ?? facet.fileName
    }

    private func readerSubtitle(for facet: Facet) -> String? {
        var parts: [String] = []
        if let document = documentOwning(facet) {
            parts.append(document.role.displayName)
        }
        parts.append(facet.displayLabel)
        parts.append(facet.fileName)
        return parts.isEmpty ? nil : parts.joined(separator: "  ·  ")
    }

    // MARK: - Detail

    /// Die Detailspalte nimmt, was sie bekommt — sie meldet nie eine eigene
    /// Mindestgröße nach außen. Siehe `FlexibleColumn`.
    private var detail: some View {
        FlexibleColumn { detailContent }
    }

    @ViewBuilder
    private var detailContent: some View {
        if let document = selectedDocument {
            DocumentDetailView(
                document: document,
                pageMemory: $pageMemory,
                readerFacet: $readerFacet
            )
        } else if module.allDocuments.isEmpty {
            EmptyStateView(
                symbol: "folder",
                title: "Modul ohne Dokumente",
                message: "Cairn hat in diesem Ordner nichts gefunden, was als Lernstoff zählt."
            ) {
                Button("Im Finder zeigen") { store.revealInFinder(module.url) }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .columnBackground()
        } else {
            EmptyStateView(
                symbol: "sidebar.right",
                title: "Kein Dokument gewählt",
                message: "Wähle links ein Dokument. Facetten wie Lösungen erscheinen dann als eigener Umschalter."
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .columnBackground()
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .navigation) {
            Button {
                store.close()
            } label: {
                Label("Modul schließen", systemImage: "chevron.backward")
            }
            .help("Modul schließen")
        }

        ToolbarItemGroup(placement: .automatic) {
            if let days = store.daysUntilExam {
                CountdownBadge(days: days)
            }

            if store.isLoading {
                ProgressView()
                    .controlSize(.small)
            }

            Button {
                Task { await store.reload() }
            } label: {
                Label("Neu einlesen", systemImage: "arrow.clockwise")
            }
            .disabled(store.isLoading)
            .help("Modul neu einlesen")

            Button {
                store.revealInFinder(module.url)
            } label: {
                Label("Modul im Finder zeigen", systemImage: "folder")
            }
            .help("Modulordner im Finder zeigen")
        }
    }
}

// MARK: - Spalte ohne eigene Mindestgröße

/// Reicht den Größenvorschlag unverändert an den Inhalt durch, statt dessen
/// Mindest- oder Idealgröße nach außen zu melden.
///
/// `NavigationSplitView` fragt jede Spalte mit dem Vorschlag `(0, 0)` nach ihrer
/// Mindestgröße und macht den gesamten Split mindestens so hoch. Ein Leerzustand
/// antwortet dort mit der Höhe, die sein Erklärtext bei Breite null bräuchte —
/// über 1200 pt. Der Split wurde dadurch höher als das Fenster, wurde darin
/// zentriert und schob alle drei Spalten unter die Titelleiste. Deshalb bleibt
/// die Größe der Detailspalte hier allein Sache des Fensters.
private struct FlexibleColumn<Content: View>: View {
    @ViewBuilder var content: () -> Content

    var body: some View {
        PassthroughLayout { content() }
    }
}

private struct PassthroughLayout: Layout {
    nonisolated func sizeThatFits(
        proposal: ProposedViewSize,
        subviews: Subviews,
        cache: inout Void
    ) -> CGSize {
        // Ohne Vorschlag ein bescheidenes Maß, nie die Wunschgröße des Inhalts.
        proposal.replacingUnspecifiedDimensions(
            by: CGSize(width: Metrics.cardMinWidth, height: Metrics.cardMinHeight)
        )
    }

    nonisolated func placeSubviews(
        in bounds: CGRect,
        proposal: ProposedViewSize,
        subviews: Subviews,
        cache: inout Void
    ) {
        for view in subviews {
            view.place(
                at: bounds.origin,
                anchor: .topLeading,
                proposal: ProposedViewSize(bounds.size)
            )
        }
    }
}

// MARK: - Fokuswerte für die Menüleiste

struct SelectedFacetURLKey: FocusedValueKey {
    typealias Value = URL
}

struct OpenModuleURLKey: FocusedValueKey {
    typealias Value = URL
}

extension FocusedValues {
    /// URL der gerade angezeigten Facette — Grundlage für "Im Finder zeigen" im Menü.
    var selectedFacetURL: URL? {
        get { self[SelectedFacetURLKey.self] }
        set { self[SelectedFacetURLKey.self] = newValue }
    }

    /// URL des offenen Moduls, als Rückfallebene.
    var openModuleURL: URL? {
        get { self[OpenModuleURLKey.self] }
        set { self[OpenModuleURLKey.self] = newValue }
    }
}
