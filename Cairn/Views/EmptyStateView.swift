//
//  EmptyStateView.swift
//  Cairn
//
//  Jeder leere Zustand bekommt eine eigene Erklärung. Ein leerer Bereich ohne
//  Text ist ein Fehler, kein Zustand.
//
//  Aufbau: Symbol in getönter Fläche, Titel, ein Satz Erklärung, dann die
//  Handlungen. Viel Luft dazwischen — der Zustand soll ruhig wirken, nicht leer.
//

import SwiftUI

struct EmptyStateView<Actions: View>: View {
    var symbol: String
    var title: String
    var message: String?
    @ViewBuilder var actions: () -> Actions

    init(
        symbol: String,
        title: String,
        message: String? = nil,
        @ViewBuilder actions: @escaping () -> Actions
    ) {
        self.symbol = symbol
        self.title = title
        self.message = message
        self.actions = actions
    }

    private let markSize: CGFloat = 56

    var body: some View {
        VStack(spacing: Metrics.large) {
            TintedIcon(systemName: symbol, tint: .secondary, size: markSize)
                .overlay {
                    RoundedRectangle(cornerRadius: markSize * 0.28, style: .continuous)
                        .strokeBorder(.separator, lineWidth: 0.5)
                }
                .accessibilityHidden(true)

            VStack(spacing: Metrics.small) {
                Text(title)
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(.primary)
                    .multilineTextAlignment(.center)

                if let message {
                    Text(message)
                        .font(.callout)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: 380)
                }
            }

            actions()
                .controlSize(.large)
        }
        .padding(Metrics.wide)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

extension EmptyStateView where Actions == EmptyView {
    init(symbol: String, title: String, message: String? = nil) {
        self.init(symbol: symbol, title: title, message: message) { EmptyView() }
    }
}

/// Leerzustand für eine Datei, die Cairn nicht selbst darstellen kann.
struct UnsupportedFacetView: View {
    var facet: Facet
    @Environment(ModuleStore.self) private var store

    var body: some View {
        EmptyStateView(
            symbol: "doc.questionmark",
            title: "Keine Vorschau",
            message: "Cairn zeigt \(facet.fileExtension.isEmpty ? "diesen Dateityp" : "." + facet.fileExtension) nicht an. Die Datei liegt unverändert im Ordner."
        ) {
            VStack(spacing: Metrics.large) {
                fileCard

                HStack(spacing: Metrics.small) {
                    Button("Im Finder zeigen") { store.revealInFinder(facet.url) }
                    Button("In Standard-App öffnen") { store.openInDefaultApp(facet.url) }
                        .buttonStyle(.borderedProminent)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .controlBackgroundColor))
    }

    /// Die Datei selbst als Karte — Name, Größe, Datum. Was Cairn nicht zeigen
    /// kann, soll es wenigstens benennen.
    private var fileCard: some View {
        HStack(spacing: Metrics.small) {
            TintedIcon(
                systemName: "doc",
                tint: facet.kind.tint,
                size: Metrics.rowIcon
            )

            VStack(alignment: .leading, spacing: 1) {
                Text(facet.fileName)
                    .font(.callout.weight(.medium))
                    .lineLimit(1)
                    .truncationMode(.middle)
                MetaRow([Format.bytes(facet.byteSize), Format.day(facet.modifiedAt)])
            }

            Spacer(minLength: 0)
        }
        .padding(Metrics.medium)
        .frame(maxWidth: 380, alignment: .leading)
        .cardSurface()
    }
}
