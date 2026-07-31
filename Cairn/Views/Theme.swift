//
//  Theme.swift
//  Cairn
//
//  Das Designsystem: Maße, Farben, Flächen und die Bausteine, die in mehreren
//  Ansichten vorkommen. Ausschließlich semantische bzw. systemeigene Farben —
//  Hell- und Dunkelmodus sollen ohne Sonderfall funktionieren.
//
//  Grundgedanke: Der Inhalt ist Papier, die Bedienung ist Glas. Dokumente
//  liegen auf ruhigen, leicht erhöhten Karten; alles Schwebende (Lesemodus,
//  Werkzeugleisten) nutzt die Glaseffekte von macOS 26.
//

import AppKit
import SwiftUI

// MARK: - Flächenfarben

nonisolated extension NSAppearance {
    var isDark: Bool { bestMatch(from: [.aqua, .darkAqua]) == .darkAqua }
}

nonisolated extension NSColor {
    /// Fläche, auf der Karten und Listen liegen.
    ///
    /// Nicht `underPageBackgroundColor`: die klingt nach der richtigen Wahl, ist im
    /// Hellmodus aber ein sattes Mittelgrau und drückt die ganze Ansicht.
    static let columnCanvas = NSColor.windowBackgroundColor

    /// Fläche hinter einer PDF-Seite — eine Spur tiefer als die Spalten, damit
    /// weiße Seiten stehen, ohne dass es grau wird.
    static let pageCanvas = NSColor(name: "pageCanvas") { appearance in
        appearance.isDark
            ? NSColor(calibratedWhite: 0.11, alpha: 1)
            : NSColor(calibratedWhite: 0.90, alpha: 1)
    }
}

nonisolated extension Color {
    static let columnCanvas = Color(nsColor: .columnCanvas)
    static let pageCanvas = Color(nsColor: .pageCanvas)
}

// MARK: - Maße

nonisolated enum Metrics {
    static let hair: CGFloat = 2
    static let tight: CGFloat = 4
    static let small: CGFloat = 8
    static let medium: CGFloat = 12
    static let large: CGFloat = 16
    static let page: CGFloat = 20
    static let wide: CGFloat = 28

    /// Eckenradien, von klein nach groß.
    static let chipCorner: CGFloat = 6
    static let rowCorner: CGFloat = 10
    static let cardCorner: CGFloat = 14
    static let panelCorner: CGFloat = 18

    static let roleIcon: CGFloat = 22
    static let rowIcon: CGFloat = 26

    static let cardMinWidth: CGFloat = 240
    static let cardMaxWidth: CGFloat = 340
    static let cardMinHeight: CGFloat = 132

    /// Bemessen an der längsten Rollenbezeichnung ("Formelsammlung") samt
    /// Symbolkachel und Zähler — darunter kürzt die Seitenleiste sie ab.
    static let sidebarMin: CGFloat = 224
    static let sidebarIdeal: CGFloat = 252
    static let sidebarMax: CGFloat = 320

    static let listMin: CGFloat = 300
    static let listIdeal: CGFloat = 372
    static let listMax: CGFloat = 520
}

// MARK: - Farben

extension Role {
    /// Jede Rolle trägt einen eigenen Ton. Das ist die schnellste Orientierung
    /// in einer Liste, die sonst nur aus Text bestünde.
    var tint: Color {
        switch self {
        case .studyday:   return .orange
        case .mockexam:   return .pink
        case .exercise:   return .blue
        case .lecture:    return .indigo
        case .notebook:   return .green
        case .reference:  return .teal
        case .flashcards: return .mint
        case .journal:    return .yellow
        case .doctrine:   return .brown
        case .toolchain:  return .gray
        case .other:      return .gray
        }
    }
}

extension FacetKind {
    var tint: Color {
        switch self {
        case .primary:     return .accentColor
        case .solution:    return .green
        case .correction:  return .red
        case .explanation: return .purple
        case .annotated:   return .orange
        case .source:      return .gray
        }
    }
}

// MARK: - Beschriftungen

nonisolated enum Format {
    static func bytes(_ value: Int64) -> String {
        value.formatted(.byteCount(style: .file))
    }

    static func files(_ count: Int) -> String {
        count == 1 ? "1 Datei" : "\(count) Dateien"
    }

    static func documents(_ count: Int) -> String {
        count == 1 ? "1 Dokument" : "\(count) Dokumente"
    }

    /// "noch 5 Tage", "heute", "vor 3 Tagen"
    static func countdown(_ days: Int) -> String {
        switch days {
        case 0: return "heute"
        case 1: return "noch 1 Tag"
        case -1: return "gestern"
        case let value where value > 1: return "noch \(value) Tage"
        default: return "vor \(abs(days)) Tagen"
        }
    }

    static func day(_ date: Date) -> String {
        date.formatted(.dateTime.day().month(.abbreviated).year())
    }

    static func moment(_ date: Date) -> String {
        date.formatted(.dateTime.day().month(.abbreviated).year().hour().minute())
    }

    static func page(_ index: Int, of total: Int) -> String {
        "Seite \(index + 1) von \(total)"
    }
}

// MARK: - Symbole

/// Symbol in einer getönten, abgerundeten Fläche — der Anker jeder Zeile.
struct TintedIcon: View {
    var systemName: String
    var tint: Color
    var size: CGFloat = Metrics.roleIcon
    var isFilled: Bool = false

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
            .fill(isFilled ? AnyShapeStyle(tint.gradient) : AnyShapeStyle(tint.opacity(0.16)))
            .overlay {
                Image(systemName: systemName)
                    .font(.system(size: size * 0.5, weight: .medium))
                    .foregroundStyle(isFilled ? AnyShapeStyle(.white) : AnyShapeStyle(tint))
            }
            .frame(width: size, height: size)
    }
}

// MARK: - Anhänger

/// Kleiner Anhänger für eine Facette — "Blatt", "Lösungen", "Quelle".
struct FacetChip: View {
    var label: String
    var tint: Color
    var isProminent: Bool

    init(_ facet: Facet) {
        self.label = facet.displayLabel
        self.tint = facet.kind.tint
        self.isProminent = facet.kind == .primary
    }

    var body: some View {
        Text(label)
            .font(.caption2.weight(isProminent ? .semibold : .regular))
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .foregroundStyle(isProminent ? AnyShapeStyle(tint) : AnyShapeStyle(.secondary))
            .background(
                isProminent ? AnyShapeStyle(tint.opacity(0.15)) : AnyShapeStyle(.quaternary.opacity(0.6)),
                in: RoundedRectangle(cornerRadius: Metrics.chipCorner, style: .continuous)
            )
            .accessibilityLabel(label)
    }
}

/// Zähler in der Randspalte — dezent, aber lesbar.
struct CountBadge: View {
    var value: Int
    var tint: Color = .secondary

    var body: some View {
        Text("\(value)")
            .font(.caption.weight(.medium).monospacedDigit())
            .foregroundStyle(.secondary)
            .padding(.horizontal, 6)
            .padding(.vertical, 1)
            .background(.quaternary.opacity(0.5), in: Capsule())
    }
}

/// Hinweis auf ein PDF, das älter ist als seine Quelle.
struct StaleBadge: View {
    var compact: Bool = false

    var body: some View {
        Label {
            if !compact { Text("PDF veraltet") }
        } icon: {
            Image(systemName: "clock.badge.exclamationmark")
        }
        .font(.caption2.weight(.medium))
        .labelStyle(.titleAndIcon)
        .foregroundStyle(.orange)
        .padding(.horizontal, compact ? 4 : 7)
        .padding(.vertical, 3)
        .background(.orange.opacity(0.14), in: RoundedRectangle(cornerRadius: Metrics.chipCorner, style: .continuous))
        .help("Die Quelle ist neuer als das gebaute PDF.")
    }
}

/// Countdown auf den Klausurtermin.
struct CountdownBadge: View {
    var days: Int
    var title: String?

    private var tint: Color {
        switch days {
        case ..<0: return .secondary
        case 0...3: return .red
        case 4...10: return .orange
        default: return .accentColor
        }
    }

    var body: some View {
        HStack(spacing: Metrics.tight) {
            Image(systemName: "calendar")
            Text(Format.countdown(days))
        }
        .font(.caption.weight(.semibold))
        .lineLimit(1)
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .foregroundStyle(tint)
        .background(tint.opacity(0.15), in: Capsule())
        .help(title ?? "Prüfungstermin")
    }
}

/// Zeile aus Metadaten, durch Mittelpunkte getrennt.
struct MetaRow: View {
    var items: [String]

    init(_ items: [String?]) {
        self.items = items.compactMap { $0 }
    }

    var body: some View {
        Text(items.joined(separator: "  ·  "))
            .font(.caption)
            .foregroundStyle(.secondary)
            .lineLimit(1)
    }
}

/// Überschrift über einer Gruppe in der Dokumentliste.
struct GroupHeader: View {
    var title: String
    var subtitle: String?
    var tint: Color = .secondary
    var trailing: String?

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Metrics.small) {
            VStack(alignment: .leading, spacing: 1) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.primary)
                    .lineLimit(1)
                if let subtitle, !subtitle.isEmpty {
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
            Spacer(minLength: Metrics.small)
            if let trailing {
                Text(trailing)
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.tertiary)
            }
        }
        .textCase(nil)
        .padding(.vertical, Metrics.tight)
    }
}

// MARK: - Flächen

private struct CardSurface: ViewModifier {
    var isHighlighted: Bool
    var corner: CGFloat

    func body(content: Content) -> some View {
        content
            .background(
                Color(nsColor: .controlBackgroundColor),
                in: RoundedRectangle(cornerRadius: corner, style: .continuous)
            )
            .overlay {
                RoundedRectangle(cornerRadius: corner, style: .continuous)
                    .strokeBorder(
                        isHighlighted ? AnyShapeStyle(.tint) : AnyShapeStyle(.separator),
                        lineWidth: isHighlighted ? 1.5 : 0.5
                    )
            }
            .shadow(color: .black.opacity(0.10), radius: isHighlighted ? 8 : 3, y: isHighlighted ? 3 : 1)
    }
}

private struct RowSurface: ViewModifier {
    var isSelected: Bool

    func body(content: Content) -> some View {
        content
            .background {
                RoundedRectangle(cornerRadius: Metrics.rowCorner, style: .continuous)
                    .fill(isSelected ? AnyShapeStyle(.tint.opacity(0.14)) : AnyShapeStyle(Color(nsColor: .controlBackgroundColor)))
            }
            .overlay {
                RoundedRectangle(cornerRadius: Metrics.rowCorner, style: .continuous)
                    .strokeBorder(
                        isSelected ? AnyShapeStyle(.tint.opacity(0.55)) : AnyShapeStyle(.separator.opacity(0.7)),
                        lineWidth: isSelected ? 1.2 : 0.5
                    )
            }
    }
}

extension View {
    /// Karte auf Fensterhintergrund — leicht erhöht, mit feiner Kante.
    func cardSurface(isHighlighted: Bool = false, corner: CGFloat = Metrics.cardCorner) -> some View {
        modifier(CardSurface(isHighlighted: isHighlighted, corner: corner))
    }

    /// Zeilenfläche in einer Liste aus Karten.
    func rowSurface(isSelected: Bool = false) -> some View {
        modifier(RowSurface(isSelected: isSelected))
    }

    /// Schwebende Bedienleiste aus Glas — Lesemodus, Overlays.
    func floatingBar(corner: CGFloat = Metrics.panelCorner) -> some View {
        padding(.horizontal, Metrics.medium)
            .padding(.vertical, Metrics.small)
            .glassEffect(.regular, in: .rect(cornerRadius: corner))
    }

    /// Kopfleiste über einer Vorschau.
    func previewHeaderBackground() -> some View {
        background(.bar)
    }

    /// Hintergrund einer Inhaltsspalte.
    func columnBackground() -> some View {
        background(Color.columnCanvas)
    }
}
