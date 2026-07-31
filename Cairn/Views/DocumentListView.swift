//
//  DocumentListView.swift
//  Cairn
//
//  Die mittlere Spalte ist eine Materialsammlung, keine Tabelle. Was ein
//  Dokument ist, erkennt man am Blatt — deshalb trägt jede Karte das
//  Vorschaubild der ersten Seite, und alles andere ordnet sich darum.
//
//  Zwei Darstellungen, umschaltbar in der eigenen Kopfzeile der Spalte:
//  „Liste" für das schnelle Überfliegen, „Raster" als Galerie. Beide bauen auf
//  denselben Karten, denselben Abschnitten und derselben Tastaturführung auf.
//
//  Der Aufbau ist bewusst `ScrollView` + `LazyVStack` statt `List`: nur so
//  lassen sich in einer Zeile mehrere Karten nebeneinander legen. Auswahl,
//  Pfeiltasten und Kontextmenü sind deshalb selbst gebaut — der Inhalt ist
//  fokussierbar, `onKeyPress` bewegt die Auswahl über `move(_:in:using:)`.
//  Die Spalte steckt in `ColumnBox`, damit sie dem Split niemals eine
//  Mindesthöhe meldet.
//

import SwiftUI

// MARK: - Darstellung

/// Die beiden Darstellungen der Spalte. Die Wahl überlebt den Neustart.
private enum ColumnLayout: String, CaseIterable, Identifiable {
    case list
    case grid

    var id: String { rawValue }

    var label: String {
        switch self {
        case .list: return "Liste"
        case .grid: return "Raster"
        }
    }

    var symbolName: String {
        switch self {
        case .list: return "list.bullet"
        case .grid: return "square.grid.2x2"
        }
    }
}

// MARK: - Spalte

struct DocumentListView: View {
    let module: StudyModule
    let roleSelection: RoleSelection
    @Binding var selection: StudyDocument.ID?

    @Environment(ModuleStore.self) private var store
    @State private var query: String = ""
    @AppStorage("documents.columnLayout") private var layout: ColumnLayout = .list

    /// Gemessene Breite der Spalte — Grundlage für Spaltenzahl und Kachelbreite
    /// im Raster. Ohne Messung gäbe es keine Zeilenstruktur für die Pfeiltasten.
    @State private var measuredWidth: CGFloat = Metrics.listIdeal
    @FocusState private var isColumnFocused: Bool

    /// Breite der Vorschaufläche in der Liste — das Blatt darin misst gut 47 pt.
    private static let listSheetWidth: CGFloat = 52
    /// Wunschbreite einer Rasterkachel; die Spaltenzahl ergibt sich daraus.
    private static let gridTileTarget: CGFloat = 168

    var body: some View {
        ColumnBox {
            content
        }
        .searchable(text: $query, placement: .automatic, prompt: "Dokumente filtern")
    }

    @ViewBuilder
    private var content: some View {
        let groups = displayGroups

        Group {
            if groups.isEmpty {
                emptyState
            } else {
                collection(groups)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .columnBackground()
        .safeAreaInset(edge: .top, spacing: 0) { columnHeader(groups) }
    }

    // MARK: - Kopfzeile der Spalte

    /// Eigene, schmale Leiste unterhalb der Fensterwerkzeugleiste: benennt, was
    /// die Spalte zeigt, und trägt den Umschalter der Darstellung.
    private func columnHeader(_ groups: [DisplayGroup]) -> some View {
        let count = groups.reduce(0) { $0 + $1.documents.count }

        return HStack(spacing: Metrics.small) {
            Text(columnTitle)
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .truncationMode(.tail)

            Text(Format.documents(count))
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(1)
                .layoutPriority(-1)

            Spacer(minLength: Metrics.small)

            Picker("Darstellung", selection: $layout) {
                ForEach(ColumnLayout.allCases) { option in
                    Label(option.label, systemImage: option.symbolName)
                        .labelStyle(.iconOnly)
                        .tag(option)
                }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .controlSize(.small)
            .fixedSize()
            .help("Darstellung wechseln: Liste oder Raster")
        }
        .padding(.horizontal, Metrics.medium)
        .padding(.vertical, Metrics.small)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.bar)
        .overlay(alignment: .bottom) { Divider() }
    }

    // MARK: - Sammlung

    private func collection(_ groups: [DisplayGroup]) -> some View {
        ScrollViewReader { proxy in
            ScrollView(.vertical) {
                LazyVStack(alignment: .leading, spacing: 0, pinnedViews: [.sectionHeaders]) {
                    ForEach(groups) { group in
                        Section {
                            groupBody(group)
                        } header: {
                            sectionHeader(group)
                        }
                    }
                }
                .padding(.bottom, Metrics.large)
                .frame(maxWidth: .infinity, alignment: .leading)
                // Der Fokus liegt auf dem Inhalt, nicht auf dem Scrollbereich —
                // sonst blättern die Pfeiltasten, statt die Auswahl zu bewegen.
                .focusable()
                .focusEffectDisabled()
                .focused($isColumnFocused)
                .onKeyPress(.upArrow) { move(.up, in: groups, using: proxy) }
                .onKeyPress(.downArrow) { move(.down, in: groups, using: proxy) }
                .onKeyPress(.leftArrow) { move(.left, in: groups, using: proxy) }
                .onKeyPress(.rightArrow) { move(.right, in: groups, using: proxy) }
            }
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { measuredWidth = $0 }
        }
    }

    @ViewBuilder
    private func groupBody(_ group: DisplayGroup) -> some View {
        switch layout {
        case .list:
            ForEach(group.documents) { document in
                card(document)
                    .padding(.horizontal, Metrics.medium)
                    .padding(.bottom, Metrics.small)
            }

        case .grid:
            ForEach(Self.gridRows(group.documents, columns: columnCount)) { row in
                HStack(alignment: .top, spacing: Metrics.medium) {
                    ForEach(row.documents) { document in
                        card(document)
                    }
                    if row.documents.count < columnCount {
                        Spacer(minLength: 0)
                    }
                }
                .padding(.horizontal, Metrics.medium)
                .padding(.bottom, Metrics.medium)
            }
        }
    }

    private func card(_ document: StudyDocument) -> some View {
        DocumentCard(
            document: document,
            layout: layout,
            sheetWidth: layout == .list ? Self.listSheetWidth : gridSheetWidth,
            tileWidth: layout == .list ? nil : tileWidth,
            isSelected: selection == document.id
        ) {
            selection = document.id
            isColumnFocused = true
        }
        .id(document.id)
    }

    /// Abschnitte statt Listenüberschriften: die Rollenfarbe als Kachel, Titel,
    /// Untertitel, Zähler. Mehr Luft davor als danach, damit die Gliederung
    /// trägt. Der Kopf bleibt beim Scrollen stehen und ist deshalb deckend.
    @ViewBuilder
    private func sectionHeader(_ group: DisplayGroup) -> some View {
        if let title = group.title {
            HStack(spacing: Metrics.small) {
                TintedIcon(
                    systemName: group.role.symbolName,
                    tint: group.role.tint,
                    size: Metrics.roleIcon
                )
                GroupHeader(
                    title: title,
                    subtitle: group.subtitle,
                    tint: group.role.tint,
                    trailing: "\(group.documents.count)"
                )
            }
            .padding(.horizontal, Metrics.medium)
            .padding(.top, Metrics.large)
            .padding(.bottom, Metrics.small)
            .frame(maxWidth: .infinity, alignment: .leading)
            .columnBackground()
        }
    }

    // MARK: - Maße des Rasters

    private var innerWidth: CGFloat {
        max(0, measuredWidth - 2 * Metrics.medium)
    }

    /// Zwei Spalten sind das Minimum — eine einzelne Spalte wäre kein Raster,
    /// sondern eine Liste mit sehr großen Bildern.
    private var columnCount: Int {
        guard innerWidth > 240 else { return 1 }
        return min(4, max(2, Int((innerWidth / Self.gridTileTarget).rounded())))
    }

    private var tileWidth: CGFloat {
        let columns = CGFloat(columnCount)
        let gaps = Metrics.medium * (columns - 1)
        return max(120, ((innerWidth - gaps) / columns).rounded(.down))
    }

    private var gridSheetWidth: CGFloat {
        max(96, tileWidth - 2 * Metrics.small)
    }

    private struct GridRow: Identifiable {
        let id: StudyDocument.ID
        let documents: [StudyDocument]
    }

    private static func gridRows(_ documents: [StudyDocument], columns: Int) -> [GridRow] {
        let width = max(1, columns)
        return stride(from: 0, to: documents.count, by: width).map { start in
            let slice = Array(documents[start..<min(start + width, documents.count)])
            return GridRow(id: slice[0].id, documents: slice)
        }
    }

    // MARK: - Tastaturführung

    /// Die Karten in der Anordnung, in der die Pfeiltasten sie durchlaufen. In
    /// der Liste steht jede Karte für sich, im Raster bildet jede Zeile eine
    /// Reihe — Links/Rechts bleibt in der Zeile, Auf/Ab springt eine Reihe.
    private func navigationRows(_ groups: [DisplayGroup]) -> [[StudyDocument.ID]] {
        switch layout {
        case .list:
            return groups.flatMap { group in group.documents.map { [$0.id] } }
        case .grid:
            return groups.flatMap { group in
                Self.gridRows(group.documents, columns: columnCount).map { $0.documents.map(\.id) }
            }
        }
    }

    private enum Step {
        case up, down, left, right
    }

    /// Verschiebt die Auswahl. Der Rückgabewert sagt `onKeyPress`, ob die Taste
    /// verbraucht ist — sonst würde der Scrollbereich zusätzlich blättern.
    private func move(
        _ direction: Step,
        in groups: [DisplayGroup],
        using proxy: ScrollViewProxy
    ) -> KeyPress.Result {
        let rows = navigationRows(groups)
        guard let firstRow = rows.first, let lastRow = rows.last else { return .ignored }

        guard
            let current = selection,
            var row = rows.firstIndex(where: { $0.contains(current) })
        else {
            let start = (direction == .up || direction == .left) ? lastRow.last : firstRow.first
            return select(start, using: proxy)
        }

        var column = rows[row].firstIndex(of: current) ?? 0

        switch direction {
        case .up:
            guard row > 0 else { return .handled }
            row -= 1
            column = min(column, rows[row].count - 1)
        case .down:
            guard row + 1 < rows.count else { return .handled }
            row += 1
            column = min(column, rows[row].count - 1)
        case .left:
            if column > 0 {
                column -= 1
            } else if row > 0 {
                row -= 1
                column = rows[row].count - 1
            } else {
                return .handled
            }
        case .right:
            if column + 1 < rows[row].count {
                column += 1
            } else if row + 1 < rows.count {
                row += 1
                column = 0
            } else {
                return .handled
            }
        }

        return select(rows[row][column], using: proxy)
    }

    @discardableResult
    private func select(_ id: StudyDocument.ID?, using proxy: ScrollViewProxy) -> KeyPress.Result {
        guard let id else { return .ignored }
        selection = id
        withAnimation(.easeOut(duration: 0.12)) {
            proxy.scrollTo(id, anchor: .center)
        }
        return .handled
    }

    // MARK: - Gruppierung

    fileprivate struct DisplayGroup: Identifiable {
        let id: String
        let role: Role
        let title: String?
        let subtitle: String?
        let documents: [StudyDocument]
    }

    private var visibleSections: [RoleSection] {
        switch roleSelection {
        case .all:
            return module.sections.sorted { $0.role.sortOrder < $1.role.sortOrder }
        case .role(let role):
            return module.section(role).map { [$0] } ?? []
        }
    }

    private var displayGroups: [DisplayGroup] {
        var result: [DisplayGroup] = []
        let showsRole: Bool
        if case .all = roleSelection { showsRole = true } else { showsRole = false }

        for section in visibleSections {
            for group in section.groups {
                let documents = matching(group.documents)
                guard !documents.isEmpty else { continue }

                let title: String?
                if showsRole {
                    title = group.isFlat ? section.role.displayName : "\(section.role.displayName) — \(group.title)"
                } else {
                    title = group.isFlat ? nil : group.title
                }

                result.append(
                    DisplayGroup(
                        id: "\(section.role.rawValue)/\(group.id)",
                        role: section.role,
                        title: title,
                        subtitle: title == nil ? nil : group.subtitle,
                        documents: documents
                    )
                )
            }
        }
        return result
    }

    private func matching(_ documents: [StudyDocument]) -> [StudyDocument] {
        let needle = query.trimmingCharacters(in: .whitespaces)
        guard !needle.isEmpty else { return documents }
        return documents.filter { document in
            document.title.localizedCaseInsensitiveContains(needle)
                || document.facets.contains { $0.fileName.localizedCaseInsensitiveContains(needle) }
        }
    }

    // MARK: - Leerzustände

    private var columnTitle: String {
        switch roleSelection {
        case .all: return "Alle Dokumente"
        case .role(let role): return role.displayName
        }
    }

    @ViewBuilder
    private var emptyState: some View {
        if !query.trimmingCharacters(in: .whitespaces).isEmpty {
            EmptyStateView(
                symbol: "magnifyingglass",
                title: "Keine Treffer",
                message: "Kein Dokument passt zu „\(query)“."
            ) {
                Button("Filter zurücksetzen") { query = "" }
            }
        } else if module.allDocuments.isEmpty {
            EmptyStateView(
                symbol: "folder",
                title: "Modul ohne Dokumente",
                message: "In diesem Ordner hat Cairn keine Dateien gefunden, die als Lernstoff zählen."
            ) {
                Button("Im Finder zeigen") { store.revealInFinder(module.url) }
            }
        } else {
            EmptyStateView(
                symbol: "tray",
                title: "Rolle ohne Dokumente",
                message: "Für \(columnTitle) liegt in diesem Modul nichts vor."
            )
        }
    }
}

// MARK: - Karte

/// Ein Dokument als Gegenstand: das Blatt zuerst, dann der Name. In der Liste
/// liegt das Vorschaubild links neben Titel, Metazeile und Anhängern; im Raster
/// steht es oben, der Titel darunter.
private struct DocumentCard: View {
    let document: StudyDocument
    let layout: ColumnLayout
    let sheetWidth: CGFloat
    /// Nur im Raster gesetzt: dort haben alle Kacheln dieselbe Breite.
    let tileWidth: CGFloat?
    let isSelected: Bool
    let onSelect: () -> Void

    @Environment(ModuleStore.self) private var store
    @State private var isHovered = false

    /// Höchstzahl an Anhängern, bevor der Rest zu einem Zähler zusammenfällt.
    /// Vier deckt den dichtesten Fall vollständig ab — eine Probeklausur mit
    /// Blatt, Lösungen, Korrektur und Quellen. Im Raster bleibt es bei zwei,
    /// damit alle Kacheln gleich hoch stehen.
    private var chipLimit: Int { layout == .list ? 4 : 2 }

    var body: some View {
        Group {
            switch layout {
            case .list: listBody
            case .grid: gridBody
            }
        }
        .padding(Metrics.small)
        .frame(width: tileWidth)
        .contentShape(RoundedRectangle(cornerRadius: Metrics.rowCorner, style: .continuous))
        .rowSurface(isSelected: isSelected)
        // Der Schattenwerfer liegt hinter der deckenden Kartenfläche: beim
        // Überfahren hebt sich die Karte, ohne dass die Schrift verwischt.
        .background {
            RoundedRectangle(cornerRadius: Metrics.rowCorner, style: .continuous)
                .fill(Color(nsColor: .controlBackgroundColor))
                .shadow(color: isHovered && !isSelected ? .black.opacity(0.16) : .clear, radius: 6, y: 2)
        }
        .onHover { isHovered = $0 }
        .onTapGesture(perform: onSelect)
        .contextMenu { menu }
        .help(tooltip)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(document.title)
        .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : .isButton)
    }

    // MARK: Liste

    private var listBody: some View {
        HStack(alignment: .top, spacing: Metrics.medium) {
            PaperWell(document: document, width: sheetWidth)

            VStack(alignment: .leading, spacing: Metrics.tight + 1) {
                HStack(alignment: .firstTextBaseline, spacing: Metrics.small) {
                    Text(document.title)
                        .font(.callout.weight(.medium))
                        .lineLimit(1)
                        .truncationMode(.middle)
                    Spacer(minLength: Metrics.tight)
                    if document.isStale {
                        StaleBadge(compact: true)
                    }
                }

                MetaRow(meta)

                ChipFlow(spacing: Metrics.tight, lineSpacing: Metrics.tight) {
                    chips
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    // MARK: Raster

    private var gridBody: some View {
        VStack(alignment: .leading, spacing: Metrics.small) {
            PaperWell(document: document, width: sheetWidth, showsStale: true)

            VStack(alignment: .leading, spacing: Metrics.tight) {
                // Zwei Zeilen fest reserviert, damit alle Kacheln einer Reihe
                // auf gleicher Höhe enden.
                Text(document.title)
                    .font(.subheadline.weight(.medium))
                    .multilineTextAlignment(.leading)
                    .lineLimit(2, reservesSpace: true)

                ChipFlow(spacing: Metrics.tight, lineSpacing: Metrics.tight) {
                    chips
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    // MARK: Beiwerk

    private var meta: [String?] {
        var items: [String?] = []
        if let primary = document.primary, let pages = ThumbnailStore.shared.pageCount(for: primary) {
            items.append(pages == 1 ? "1 Seite" : "\(pages) Seiten")
        }
        items.append(Format.files(document.facets.count))
        items.append(Format.bytes(document.byteSize))
        return items
    }

    @ViewBuilder
    private var chips: some View {
        let all = Self.chips(for: document)
        let visible = all.count > chipLimit ? Array(all.prefix(chipLimit - 1)) : all
        let hidden = all.count - visible.count

        ForEach(visible) { facet in
            FacetChip(facet)
        }
        if hidden > 0 {
            OverflowChip(count: hidden)
        }
    }

    @ViewBuilder
    private var menu: some View {
        if let facet = document.primary {
            Button("Im Finder zeigen") { store.revealInFinder(facet.url) }
            Button("In Standard-App öffnen") { store.openInDefaultApp(facet.url) }
        }
        if document.facets.count > 1 {
            Divider()
            Section("Facetten") {
                ForEach(document.facets.sorted { $0.kind < $1.kind }) { facet in
                    Button("\(facet.displayLabel) im Finder zeigen") {
                        store.revealInFinder(facet.url)
                    }
                }
            }
        }
    }

    private var tooltip: String {
        let labels = document.facets
            .sorted { $0.kind < $1.kind }
            .map(\.displayLabel)
            .joined(separator: ", ")
        return "\(document.title)\n\(labels)"
    }

    /// Die Facetten, wie sie auf der Karte erscheinen. Quellen sind zusammengefasst:
    /// Ein Lernblatt trägt bis zu drei `.source`-Dateien (eigene, Lösungen, Korrektur),
    /// deren Einzelbeschriftungen lang und in der Liste wenig wert sind. Der Umschalter
    /// im Detail zeigt sie weiterhin einzeln.
    private static func chips(for document: StudyDocument) -> [Facet] {
        let sorted = document.facets.sorted { $0.kind < $1.kind }
        var result = sorted.filter { $0.kind != .source }
        let sources = sorted.filter { $0.kind == .source }
        if var collapsed = sources.first {
            if sources.count > 1 {
                collapsed.label = "Quellen · \(sources.count)"
            }
            result.append(collapsed)
        }
        return result
    }
}

// MARK: - Bausteine

/// Das Blatt in seiner Ablage. `DocumentThumbnail` meldet je nach Seitenformat
/// eine eigene Höhe; hier bekommt es eine feste, für alle Karten gleiche Fläche,
/// damit Reihen im Raster auf einer Linie enden. Hochformat füllt sie fast ganz,
/// Querformat sitzt mittig darin.
private struct PaperWell: View {
    var document: StudyDocument
    var width: CGFloat
    var showsStale: Bool = false

    /// Etwas flacher als A4, damit die Kacheln nicht ins Schlanke kippen.
    private var height: CGFloat { (width * 1.28).rounded() }
    /// So breit, dass eine Seite im Hochformat genau in die Höhe passt.
    private var sheetWidth: CGFloat { (width * 0.9).rounded() }

    private var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: Metrics.chipCorner, style: .continuous)
    }

    var body: some View {
        DocumentThumbnail(document: document, width: sheetWidth)
            .frame(width: width, height: height)
            .background(document.role.tint.opacity(0.10), in: shape)
            .clipShape(shape)
            .overlay(alignment: .topTrailing) {
                if showsStale, document.isStale {
                    StaleBadge(compact: true)
                        .padding(Metrics.tight)
                }
            }
    }
}

/// Zähler für Anhänger, die nicht mehr auf die Karte passen. Bewusst in der
/// Formensprache von `FacetChip`, aber ohne Facette dahinter.
private struct OverflowChip: View {
    var count: Int

    var body: some View {
        Text("+\(count)")
            .font(.caption2.monospacedDigit())
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .foregroundStyle(.secondary)
            .background(
                .quaternary.opacity(0.6),
                in: RoundedRectangle(cornerRadius: Metrics.chipCorner, style: .continuous)
            )
            .accessibilityLabel("\(count) weitere Facetten")
    }
}

/// Zeilenweiser Umbruch für Anhänger. Statt zu kürzen, fließt der Rest in die
/// nächste Zeile — ein `Layout` ist dafür deutlich billiger als eine Messung
/// pro Zeile über `GeometryReader`.
private struct ChipFlow: Layout {
    var spacing: CGFloat = Metrics.tight
    var lineSpacing: CGFloat = Metrics.tight

    nonisolated func sizeThatFits(
        proposal: ProposedViewSize,
        subviews: Subviews,
        cache: inout Void
    ) -> CGSize {
        let limit = proposal.width ?? .infinity
        var total = CGSize.zero
        var lineWidth: CGFloat = 0
        var lineHeight: CGFloat = 0

        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if lineWidth > 0, lineWidth + spacing + size.width > limit {
                total.width = max(total.width, lineWidth)
                total.height += lineHeight + lineSpacing
                lineWidth = size.width
                lineHeight = size.height
            } else {
                lineWidth += (lineWidth > 0 ? spacing : 0) + size.width
                lineHeight = max(lineHeight, size.height)
            }
        }

        total.width = max(total.width, lineWidth)
        total.height += lineHeight
        return total
    }

    nonisolated func placeSubviews(
        in bounds: CGRect,
        proposal: ProposedViewSize,
        subviews: Subviews,
        cache: inout Void
    ) {
        var x = bounds.minX
        var y = bounds.minY
        var lineHeight: CGFloat = 0

        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX, x + size.width > bounds.maxX {
                x = bounds.minX
                y += lineHeight + lineSpacing
                lineHeight = 0
            }
            view.place(
                at: CGPoint(x: x, y: y),
                anchor: .topLeading,
                proposal: ProposedViewSize(size)
            )
            x += size.width + spacing
            lineHeight = max(lineHeight, size.height)
        }
    }
}

// MARK: - Spalte ohne eigene Mindestgröße

/// Reicht den Größenvorschlag unverändert an den Inhalt durch, statt dessen
/// Wunschgröße nach außen zu melden.
///
/// `NavigationSplitView` fragt jede Spalte mit dem Vorschlag `(0, 0)` nach ihrer
/// Mindestgröße und macht den gesamten Split mindestens so hoch. Ein Raster aus
/// Karten antwortet darauf mit der Summe aller Kachelhöhen, ein Leerzustand mit
/// der Höhe, die sein Erklärtext bei Breite null bräuchte — beides vierstellig.
/// Der Split würde dadurch höher als das Fenster, würde darin zentriert und
/// schöbe die Spalten unter die Titelleiste. Deshalb bestimmt allein das Fenster,
/// wie groß diese Spalte ist. `ModuleView` schützt die Detailspalte genauso.
private struct ColumnBox<Content: View>: View {
    @ViewBuilder var content: () -> Content

    var body: some View {
        ColumnPassthrough { content() }
    }
}

private struct ColumnPassthrough: Layout {
    nonisolated func sizeThatFits(
        proposal: ProposedViewSize,
        subviews: Subviews,
        cache: inout Void
    ) -> CGSize {
        // Ohne Vorschlag ein bescheidenes Maß, nie die Wunschgröße des Inhalts.
        proposal.replacingUnspecifiedDimensions(
            by: CGSize(width: Metrics.listMin, height: Metrics.cardMinHeight)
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
