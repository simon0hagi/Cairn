//
//  RoleSidebar.swift
//  Cairn
//
//  Die linke Spalte zeigt die Rollen, die im Modul tatsächlich vorkommen —
//  nicht alle denkbaren. Reihenfolge nach Role.sortOrder: erst der Lernstoff.
//
//  Jede Rolle trägt ihren eigenen Ton (Role.tint) in einer getönten Fläche.
//  Die Farbe ist Beiwerk, nie Träger einer Information: neben dem Symbol steht
//  immer der Name, rechts immer die Zahl.
//

import SwiftUI

enum RoleSelection: Hashable {
    case all
    case role(Role)
}

struct RoleSidebar: View {
    let module: StudyModule
    @Binding var selection: RoleSelection

    private var orderedSections: [RoleSection] {
        module.sections.sorted { $0.role.sortOrder < $1.role.sortOrder }
    }

    /// Rollen, die Lernstoff tragen — sie stehen oben.
    private var materialSections: [RoleSection] {
        orderedSections.filter { $0.role.isMaterial }
    }

    /// Anleitung, Fortschritt, Werkzeuge — das Drumherum.
    private var auxiliarySections: [RoleSection] {
        orderedSections.filter { !$0.role.isMaterial }
    }

    private var totalDocuments: Int {
        orderedSections.reduce(0) { $0 + $1.documentCount }
    }

    private var roleSummary: String? {
        let count = orderedSections.count
        guard count > 0 else { return nil }
        return count == 1 ? "1 Rolle" : "\(count) Rollen"
    }

    var body: some View {
        List(selection: $selection) {
            Section {
                SidebarRow(
                    symbol: "square.grid.2x2",
                    title: "Alle",
                    subtitle: roleSummary,
                    tint: .accentColor,
                    count: totalDocuments,
                    isSelected: selection == .all
                )
                .tag(RoleSelection.all)
                .help("\(Format.documents(totalDocuments)) im gesamten Modul")
            }

            roleSection("Lernstoff", materialSections)
            roleSection("Weiteres", auxiliarySections)
        }
        .listStyle(.sidebar)
        .safeAreaInset(edge: .bottom, spacing: 0) { footer }
    }

    // MARK: - Rollen

    @ViewBuilder
    private func roleSection(_ title: String, _ sections: [RoleSection]) -> some View {
        if !sections.isEmpty {
            Section(title) {
                ForEach(sections) { section in
                    SidebarRow(
                        symbol: section.role.symbolName,
                        title: section.role.displayName,
                        subtitle: nil,
                        tint: section.role.tint,
                        count: section.documentCount,
                        isSelected: selection == .role(section.role)
                    )
                    .tag(RoleSelection.role(section.role))
                    .help("\(Format.documents(section.documentCount)) · \(Format.files(section.fileCount))")
                }
            }
        }
    }

    // MARK: - Modulfuß

    private var footer: some View {
        VStack(spacing: 0) {
            Divider()

            HStack(alignment: .top, spacing: Metrics.small) {
                TintedIcon(
                    systemName: "shippingbox",
                    tint: .accentColor,
                    size: Metrics.rowIcon
                )

                VStack(alignment: .leading, spacing: 1) {
                    Text(module.name)
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                        .truncationMode(.middle)
                    MetaRow([Format.files(module.fileCount), Format.bytes(module.byteSize)])
                    Text("Gelesen \(Format.moment(module.scannedAt))")
                        .font(.caption2)
                        .foregroundStyle(.tertiary)
                        .lineLimit(1)
                }

                Spacer(minLength: 0)
            }
            .padding(.horizontal, Metrics.medium)
            .padding(.vertical, Metrics.small)
        }
        .background(.bar)
        .help(module.url.path(percentEncoded: false))
    }
}

// MARK: - Zeile

/// Eine Zeile der Seitenleiste: getöntes Symbol, Name, Zähler. Mit Untertitel
/// wird sie zweizeilig — das hebt den Eintrag „Alle" von den Rollen ab.
private struct SidebarRow: View {
    var symbol: String
    var title: String
    var subtitle: String?
    var tint: Color
    var count: Int
    var isSelected: Bool

    private var iconSize: CGFloat {
        subtitle == nil ? Metrics.roleIcon : Metrics.rowIcon
    }

    var body: some View {
        HStack(spacing: Metrics.small) {
            TintedIcon(
                systemName: symbol,
                tint: tint,
                size: iconSize,
                isFilled: isSelected
            )

            VStack(alignment: .leading, spacing: 1) {
                Text(title)
                    .lineLimit(1)
                    .truncationMode(.tail)
                if let subtitle {
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
            .layoutPriority(1)

            Spacer(minLength: Metrics.tight)

            CountBadge(value: count)
                .layoutPriority(2)
        }
        .padding(.vertical, subtitle == nil ? Metrics.hair : Metrics.tight)
    }
}
