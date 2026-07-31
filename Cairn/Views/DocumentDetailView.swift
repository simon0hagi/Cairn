//
//  DocumentDetailView.swift
//  Cairn
//
//  Die rechte Spalte zeigt genau eine Facette. Lösungen und Korrekturen
//  bleiben verdeckt, bis sie angefordert werden — "Sonst schielt man hin,
//  bevor man gerechnet hat." Der Zustand gilt nur für diese Sitzung und nur
//  für dieses Dokument.
//
//  Der Kopf trägt Rollenfarbe, Titel, Metazeile und Staleness; darunter sitzt
//  der Facetten-Umschalter in eigener Leiste. Der Lesemodus wird nicht hier
//  gezeigt, sondern über `readerFacet` an `ModuleView` gemeldet, weil er das
//  gesamte Fenster einnimmt.
//

import SwiftUI

struct DocumentDetailView: View {
    let document: StudyDocument
    @Binding var pageMemory: [URL: Int]
    /// Gesetzt heißt: `ModuleView` legt den Lesemodus über das ganze Fenster.
    @Binding var readerFacet: Facet?

    @Environment(ModuleStore.self) private var store

    /// Auswahl über die URL, nicht über `FacetKind` — ein Dokument kann zwei
    /// Facetten derselben Art tragen (etwa zwei Quellen), und doppelte Tags
    /// machen die Picker-Auswahl mehrdeutig.
    @State private var selectedFacet: URL?
    @State private var revealedFacets: Set<URL> = []

    private var sortedFacets: [Facet] {
        document.facets.sorted { $0.kind < $1.kind }
    }

    private var currentFacet: Facet? {
        if let selectedFacet, let match = document.facets.first(where: { $0.url == selectedFacet }) {
            return match
        }
        return document.primary
    }

    private var isCovered: Bool {
        guard let facet = currentFacet else { return false }
        return facet.kind.isSpoiler && !revealedFacets.contains(facet.url)
    }

    private var canRead: Bool {
        currentFacet != nil && !isCovered
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider()
            content(for: currentFacet)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .controlBackgroundColor))
        .toolbar { toolbar }
        .focusedSceneValue(\.selectedFacetURL, currentFacet?.url)
        .onAppear { resetFacetSelection() }
        .onChange(of: document.id) {
            revealedFacets.removeAll()
            resetFacetSelection()
        }
    }

    private func resetFacetSelection() {
        selectedFacet = document.primary?.url ?? sortedFacets.first?.url
    }

    private func openReader() {
        guard let facet = currentFacet, !isCovered else { return }
        readerFacet = facet
    }

    // MARK: - Kopf

    private var header: some View {
        VStack(alignment: .leading, spacing: Metrics.medium) {
            HStack(alignment: .top, spacing: Metrics.medium) {
                TintedIcon(
                    systemName: document.role.symbolName,
                    tint: document.role.tint,
                    size: 34
                )
                .padding(.top, 2)

                VStack(alignment: .leading, spacing: 3) {
                    Text(document.title)
                        .font(.title2.weight(.semibold))
                        .lineLimit(2)
                        .textSelection(.enabled)
                    MetaRow([
                        document.role.displayName,
                        currentFacet?.fileName,
                        currentFacet.map { Format.bytes($0.byteSize) },
                        currentFacet.map { Format.moment($0.modifiedAt) },
                        currentFacet?.version.map { "Version \($0)" }
                    ])
                }

                Spacer(minLength: Metrics.small)

                if document.isStale {
                    StaleBadge()
                        .padding(.top, 3)
                }
            }

            if sortedFacets.count > 1 {
                facetSwitcher
            }
        }
        .padding(.horizontal, Metrics.page)
        .padding(.vertical, Metrics.medium)
        .previewHeaderBackground()
    }

    /// Der Umschalter bleibt ein Segmented Control, bekommt aber eine eigene
    /// Zeile mit Beschriftung und wächst nicht über die ganze Fensterbreite.
    private var facetSwitcher: some View {
        HStack(spacing: Metrics.small) {
            Text("Facette")
                .font(.caption.weight(.medium))
                .foregroundStyle(.secondary)

            Picker("Facette", selection: $selectedFacet) {
                ForEach(sortedFacets) { facet in
                    segmentLabel(for: facet).tag(Optional(facet.url))
                }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .frame(maxWidth: 560)

            Spacer(minLength: 0)
        }
    }

    /// Verdeckte Facetten tragen ein Schloss, damit man im Umschalter sieht,
    /// was hinter der Sperre liegt, ohne es aufzudecken.
    private func segmentLabel(for facet: Facet) -> Text {
        guard facet.kind.isSpoiler, !revealedFacets.contains(facet.url) else {
            return Text(facet.displayLabel)
        }
        return Text("\(Image(systemName: "lock.fill")) \(facet.displayLabel)")
    }

    // MARK: - Inhalt

    @ViewBuilder
    private func content(for facet: Facet?) -> some View {
        if let facet {
            if facet.kind.isSpoiler && !revealedFacets.contains(facet.url) {
                SpoilerGate(facet: facet) {
                    revealedFacets.insert(facet.url)
                }
            } else {
                preview(for: facet)
            }
        } else {
            EmptyStateView(
                symbol: "doc",
                title: "Keine Facette",
                message: "Zu diesem Dokument liegt keine Datei vor."
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    @ViewBuilder
    private func preview(for facet: Facet) -> some View {
        if facet.isPDF {
            PDFPreviewView(url: facet.url, pageIndex: pageBinding(for: facet.url))
        } else if facet.isNotebook {
            NotebookPreviewView(url: facet.url)
        } else if facet.isMarkdown {
            MarkdownView(url: facet.url)
        } else if facet.isText {
            TextPreviewView(url: facet.url)
        } else {
            UnsupportedFacetView(facet: facet)
        }
    }

    private func pageBinding(for url: URL) -> Binding<Int> {
        Binding(
            get: { pageMemory[url] ?? 0 },
            set: { pageMemory[url] = $0 }
        )
    }

    // MARK: - Werkzeugleiste

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItemGroup(placement: .primaryAction) {
            if let facet = currentFacet, facet.kind.isSpoiler, revealedFacets.contains(facet.url) {
                Button {
                    revealedFacets.remove(facet.url)
                } label: {
                    Label("Verdecken", systemImage: "eye.slash")
                }
                .help("\(facet.displayLabel) wieder verdecken")
            }

            Button {
                openReader()
            } label: {
                Label("Lesemodus", systemImage: "book.pages")
            }
            // ⌃⌘F bleibt dem Systemvollbild vorbehalten — im Lesemodus schaltet
            // genau diese Kombination es um. Das Öffnen bekommt deshalb ⌥⌘F.
            .keyboardShortcut("f", modifiers: [.option, .command])
            .disabled(!canRead)
            .help("Vollbild-Lesemodus (⌥⌘F)")

            Button {
                if let facet = currentFacet { store.revealInFinder(facet.url) }
            } label: {
                Label("Im Finder zeigen", systemImage: "folder")
            }
            .disabled(currentFacet == nil)
            .help("Im Finder zeigen")

            Button {
                if let facet = currentFacet { store.openInDefaultApp(facet.url) }
            } label: {
                Label("In Standard-App öffnen", systemImage: "arrow.up.forward.app")
            }
            .disabled(currentFacet == nil || isCovered)
            .help("In Standard-App öffnen")
        }
    }
}

// MARK: - Lösungssperre

/// Die Sperre ist kein Platzhalter, sondern die sichtbarste Regel der App.
/// Sie nennt die Regel beim Namen, zeigt, dass die Datei da ist, und verlangt
/// eine bewusste Geste.
struct SpoilerGate: View {
    let facet: Facet
    let onReveal: () -> Void

    private var explanation: String {
        switch facet.kind {
        case .correction:
            return "Die Korrektur zeigt, wo es schiefging. Sie hilft erst, wenn ein eigener Rechenweg dasteht."
        default:
            return "Erst rechnen, dann vergleichen. Die Datei bleibt verdeckt, bis der eigene Versuch steht."
        }
    }

    private var doctrine: String {
        "Ein eigenes PDF pro Lösungssatz. Sonst schielt man hin, bevor man gerechnet hat."
    }

    var body: some View {
        VStack(spacing: Metrics.wide) {
            VStack(spacing: Metrics.large) {
                TintedIcon(
                    systemName: "eye.slash",
                    tint: facet.kind.tint,
                    size: 64
                )

                VStack(spacing: Metrics.small) {
                    Text("\(facet.displayLabel) verdeckt")
                        .font(.title2.weight(.semibold))
                    Text(explanation)
                        .font(.callout)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: 420)
                }
            }

            VStack(alignment: .leading, spacing: Metrics.small) {
                Label("Lernregel", systemImage: "quote.opening")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)

                Text(doctrine)
                    .font(.callout.italic())
                    .foregroundStyle(.primary)
                    .fixedSize(horizontal: false, vertical: true)

                Divider()

                MetaRow([
                    facet.fileName,
                    Format.bytes(facet.byteSize),
                    Format.moment(facet.modifiedAt)
                ])
            }
            .padding(Metrics.large)
            .frame(maxWidth: 460, alignment: .leading)
            .cardSurface()

            VStack(spacing: Metrics.small) {
                Button {
                    onReveal()
                } label: {
                    Label("Lösung aufdecken", systemImage: "eye")
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .keyboardShortcut("l", modifiers: [.command, .shift])

                Text("Tastenkürzel ⇧⌘L. Gilt nur für dieses Dokument und nur für diese Sitzung.")
                    .font(.caption)
                    .foregroundStyle(.tertiary)
            }
        }
        .padding(Metrics.wide)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .columnBackground()
    }
}
