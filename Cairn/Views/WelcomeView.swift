//
//  WelcomeView.swift
//  Cairn
//
//  Was zu sehen ist, solange kein Modul offen ist. Cairn kennt keine Bibliothek —
//  der Nutzer wählt einen Ordner, und dieser Ordner ist das Modul.
//
//  Aufbau: ein ruhiger Kopf mit dem einen wichtigen Knopf, darunter die zuletzt
//  benutzten Ordner als Karten. Fehler und Ladezustand schweben darüber.
//

import SwiftUI

struct WelcomeView: View {
    @Environment(ModuleStore.self) private var store

    /// Breite, ab der die Karten nicht weiter mitwachsen — sonst zerfasert der
    /// Startbildschirm im Vollbild.
    private let contentWidth: CGFloat = 720

    var body: some View {
        ScrollView(.vertical) {
            VStack(spacing: Metrics.wide) {
                hero
                recentSection
            }
            .frame(maxWidth: contentWidth)
            .frame(maxWidth: .infinity)
            .padding(.horizontal, Metrics.wide)
            .padding(.vertical, Metrics.wide + Metrics.page)
        }
        .scrollBounceBehavior(.basedOnSize)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .windowBackgroundColor))
        .overlay(alignment: .bottom) { errorBanner }
        .overlay { if store.isLoading { loadingOverlay } }
    }

    // MARK: - Kopf

    private var hero: some View {
        VStack(spacing: Metrics.large) {
            TintedIcon(
                systemName: "square.stack.3d.up",
                tint: .accentColor,
                size: 76,
                isFilled: true
            )

            VStack(spacing: Metrics.small) {
                Text("Modul öffnen")
                    .font(.largeTitle.weight(.semibold))
                    .multilineTextAlignment(.center)

                Text("Wähle den Ordner eines Lernmoduls. Cairn liest ihn und legt eine Sicht darüber — der Ordner selbst bleibt unverändert.")
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: 440)
            }

            Button {
                store.chooseModule()
            } label: {
                Label("Ordner wählen…", systemImage: "folder")
                    .padding(.horizontal, Metrics.small)
                    .padding(.vertical, Metrics.hair)
            }
            .buttonStyle(.glassProminent)
            .controlSize(.large)
            .keyboardShortcut("o", modifiers: .command)
        }
        .padding(.bottom, Metrics.tight)
    }

    // MARK: - Zuletzt benutzt

    private var recentSection: some View {
        VStack(alignment: .leading, spacing: Metrics.medium) {
            HStack(alignment: .firstTextBaseline, spacing: Metrics.small) {
                Text("Zuletzt benutzt")
                    .font(.headline)
                Spacer(minLength: Metrics.small)
                if !store.recentModules.isEmpty {
                    Button("Liste leeren") { store.clearRecents() }
                        .buttonStyle(.link)
                        .font(.caption)
                }
            }

            if store.recentModules.isEmpty {
                recentPlaceholder
            } else {
                LazyVGrid(
                    columns: [
                        GridItem(
                            .adaptive(minimum: Metrics.cardMinWidth, maximum: Metrics.cardMaxWidth),
                            spacing: Metrics.medium,
                            alignment: .leading
                        )
                    ],
                    spacing: Metrics.medium
                ) {
                    ForEach(Array(store.recentModules.prefix(6)), id: \.self) { url in
                        RecentCard(url: url)
                    }
                }
            }
        }
    }

    private var recentPlaceholder: some View {
        HStack(spacing: Metrics.medium) {
            TintedIcon(systemName: "clock", tint: .secondary, size: 34)

            VStack(alignment: .leading, spacing: 2) {
                Text("Noch kein Ordner geöffnet")
                    .font(.callout.weight(.medium))
                Text("Geöffnete Modulordner sammeln sich hier und lassen sich von hier aus wieder aufrufen.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }

            Spacer(minLength: 0)
        }
        .padding(Metrics.medium)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface()
    }

    // MARK: - Zustände

    @ViewBuilder
    private var loadingOverlay: some View {
        VStack(spacing: Metrics.medium) {
            ProgressView()
                .controlSize(.large)
            Text("Ordner wird eingelesen…")
                .font(.callout)
                .foregroundStyle(.secondary)
        }
        .padding(.horizontal, Metrics.wide)
        .padding(.vertical, Metrics.page)
        .glassEffect(.regular, in: .rect(cornerRadius: Metrics.panelCorner))
    }

    @ViewBuilder
    private var errorBanner: some View {
        if let message = store.errorMessage {
            HStack(alignment: .top, spacing: Metrics.small) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundStyle(.orange)
                    .font(.title3)

                VStack(alignment: .leading, spacing: 1) {
                    Text("Ordner nicht geöffnet")
                        .font(.callout.weight(.semibold))
                    Text(message)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(3)
                        .fixedSize(horizontal: false, vertical: true)
                }

                Spacer(minLength: Metrics.medium)

                Button("Schließen") { store.dismissError() }
                    .buttonStyle(.link)
                    .font(.caption)
            }
            .floatingBar()
            .frame(maxWidth: 520)
            .padding(Metrics.page)
        }
    }
}

// MARK: - Karte

/// Ein zuletzt benutzter Ordner. Beim Überfahren hebt sich die Karte an und das
/// Symbol füllt sich; beim Drücken sinkt sie kurz ein.
private struct RecentCard: View {
    let url: URL
    @Environment(ModuleStore.self) private var store
    @State private var isHovering = false

    var body: some View {
        Button {
            Task { await store.open(url) }
        } label: {
            HStack(spacing: Metrics.medium) {
                TintedIcon(
                    systemName: "folder",
                    tint: .accentColor,
                    size: 34,
                    isFilled: isHovering
                )

                VStack(alignment: .leading, spacing: 2) {
                    Text(url.lastPathComponent)
                        .font(.headline)
                        .foregroundStyle(.primary)
                        .lineLimit(1)
                        .truncationMode(.middle)
                    Text(shortPath)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .truncationMode(.head)
                }

                Spacer(minLength: 0)

                Image(systemName: "chevron.forward")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.tertiary)
                    .opacity(isHovering ? 1 : 0)
            }
            .padding(Metrics.medium)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(RoundedRectangle(cornerRadius: Metrics.cardCorner, style: .continuous))
        }
        .buttonStyle(RecentCardStyle(isHovering: isHovering))
        .onHover { isHovering = $0 }
        .help(url.path(percentEncoded: false))
        .contextMenu {
            Button("Im Finder zeigen") { store.revealInFinder(url) }
            Divider()
            Button("Aus der Liste entfernen") { store.forgetRecent(url) }
        }
    }

    /// Pfad des übergeordneten Ordners, Home als `~` abgekürzt.
    private var shortPath: String {
        let parent = url.deletingLastPathComponent().path(percentEncoded: false)
        let home = FileManager.default.homeDirectoryForCurrentUser.path(percentEncoded: false)
        return parent.hasPrefix(home) ? "~" + parent.dropFirst(home.count - 1) : parent
    }
}

private struct RecentCardStyle: ButtonStyle {
    var isHovering: Bool

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .cardSurface(isHighlighted: isHovering)
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .opacity(configuration.isPressed ? 0.85 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
            .animation(.easeOut(duration: 0.16), value: isHovering)
    }
}
