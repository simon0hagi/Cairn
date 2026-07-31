//
//  MarkdownView.swift
//  Cairn
//
//  Gerendertes Markdown, nativ in SwiftUI. Kein WebKit: die Darstellung soll
//  zum Rest der App passen, Hell- und Dunkelmodus umsonst erben und
//  auswählbar bleiben.
//
//  Zwei Schritte: `MarkdownDocument.parse` liefert das Blockmodell abseits des
//  MainActors, `MarkdownBody` setzt es. Der Umschalter in der Kopfleiste zeigt
//  bei Bedarf den Quelltext — für LaTeX-nahe Dateien gelegentlich nötig.
//

import AppKit
import SwiftUI

struct MarkdownView: View {
    let url: URL

    init(url: URL) {
        self.url = url
    }

    @State private var payload = MarkdownPayload()
    @State private var isLoading = true
    @State private var mode: Mode = .rendered
    @State private var wrapsSource = true

    enum Mode: String, Hashable, CaseIterable {
        case rendered
        case source

        var title: String {
            switch self {
            case .rendered: return "Gerendert"
            case .source: return "Quelltext"
            }
        }
    }

    var body: some View {
        Group {
            if isLoading {
                ProgressView()
                    .controlSize(.small)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let message = payload.errorMessage {
                ContentUnavailableView {
                    Label("Datei nicht lesbar", systemImage: "exclamationmark.triangle")
                } description: {
                    Text(message)
                } actions: {
                    Button("In Standard-App öffnen") { NSWorkspace.shared.open(url) }
                }
            } else if payload.blocks.isEmpty && payload.source.isEmpty {
                ContentUnavailableView {
                    Label("Leere Datei", systemImage: "doc.plaintext")
                } description: {
                    Text("Die Datei enthält keinen Text.")
                }
            } else {
                content
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .textBackgroundColor))
        .task(id: url) { await load() }
    }

    @ViewBuilder
    private var content: some View {
        switch mode {
        case .rendered:
            ScrollView(.vertical) {
                MarkdownBody(blocks: payload.blocks, isLazy: true)
                    .padding(.horizontal, Metrics.wide)
                    .padding(.top, Metrics.medium)
                    .padding(.bottom, Metrics.wide * 2)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .textSelection(.enabled)
            .safeAreaInset(edge: .top, spacing: 0) { header }
        case .source:
            SourceLinesView(lines: payload.source, wrapsLines: wrapsSource)
                .safeAreaInset(edge: .top, spacing: 0) { header }
        }
    }

    // MARK: - Kopfleiste

    private var header: some View {
        HStack(spacing: Metrics.medium) {
            Text(subtitle)
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(1)

            Spacer(minLength: Metrics.small)

            if mode == .source {
                Toggle("Umbruch", isOn: $wrapsSource)
                    .toggleStyle(.checkbox)
                    .font(.caption)
            }

            Picker("Darstellung", selection: $mode) {
                ForEach(Mode.allCases, id: \.self) { mode in
                    Text(mode.title).tag(mode)
                }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .controlSize(.small)
            .fixedSize()
        }
        .padding(.horizontal, Metrics.page)
        .padding(.vertical, Metrics.tight + 1)
        .background(.bar)
        .overlay(alignment: .bottom) { Divider() }
    }

    private var subtitle: String {
        if mode == .source {
            return payload.isTruncated
                ? "Erste \(payload.source.count) Zeilen"
                : "\(payload.source.count) Zeilen"
        }
        let summary = payload.summary
        var parts: [String] = []
        if summary.headings > 0 {
            parts.append(summary.headings == 1 ? "1 Überschrift" : "\(summary.headings) Überschriften")
        }
        if summary.tables > 0 {
            parts.append(summary.tables == 1 ? "1 Tabelle" : "\(summary.tables) Tabellen")
        }
        if summary.lists > 0 {
            parts.append(summary.lists == 1 ? "1 Liste" : "\(summary.lists) Listen")
        }
        if summary.codeBlocks > 0 {
            parts.append(summary.codeBlocks == 1 ? "1 Code-Block" : "\(summary.codeBlocks) Code-Blöcke")
        }
        if parts.isEmpty { parts.append("\(payload.source.count) Zeilen") }
        return parts.joined(separator: "  ·  ")
    }

    private func load() async {
        isLoading = true
        let target = url
        payload = await Task.detached(priority: .userInitiated) {
            MarkdownPayload.read(target)
        }.value
        isLoading = false
    }
}

// MARK: - Rumpf

/// Setzt ein Blockmodell. Wird auch von den Markdown-Zellen im Notebook
/// benutzt, deshalb ohne eigene Scrollfläche.
struct MarkdownBody: View {
    var blocks: [MarkdownDocument.Block]
    var maxTextWidth: CGFloat = MarkdownStyle.textWidth
    var isLazy: Bool = false

    var body: some View {
        if isLazy {
            LazyVStack(alignment: .leading, spacing: MarkdownStyle.blockSpacing) {
                rows
            }
        } else {
            VStack(alignment: .leading, spacing: MarkdownStyle.blockSpacing) {
                rows
            }
        }
    }

    private var rows: some View {
        ForEach(blocks) { block in
            MarkdownBlockView(block: block, depth: 0, maxTextWidth: maxTextWidth)
        }
    }
}

// MARK: - Ein Block

struct MarkdownBlockView: View {
    var block: MarkdownDocument.Block
    var depth: Int
    var maxTextWidth: CGFloat

    var body: some View {
        switch block.kind {
        case .heading(let level, let text):
            heading(level: level, text: text)
        case .paragraph(let text):
            Text(MarkdownStyle.styled(text, code: MarkdownStyle.inlineCode))
                .font(MarkdownStyle.body)
                .lineSpacing(MarkdownStyle.lineSpacing)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: maxTextWidth, alignment: .leading)
        case .table(let table):
            MarkdownTableView(table: table)
        case .list(let list):
            MarkdownListView(list: list, depth: depth, maxTextWidth: maxTextWidth)
        case .quote(let blocks):
            MarkdownQuoteView(blocks: blocks, depth: depth, maxTextWidth: maxTextWidth)
        case .code(let language, let text):
            MarkdownCodeBlockView(language: language, text: text, maxTextWidth: maxTextWidth)
        case .math(let text):
            MarkdownCodeBlockView(language: "Formel", text: text, maxTextWidth: maxTextWidth)
        case .rule:
            Divider()
                .frame(maxWidth: maxTextWidth)
                .padding(.vertical, Metrics.small)
        }
    }

    private func heading(level: Int, text: MarkdownDocument.InlineText) -> some View {
        VStack(alignment: .leading, spacing: Metrics.tight + 1) {
            Text(MarkdownStyle.styled(text, code: MarkdownStyle.headingCode(level)))
                .font(MarkdownStyle.heading(level))
                .foregroundStyle(level >= 5 ? AnyShapeStyle(.secondary) : AnyShapeStyle(.primary))
                .lineSpacing(2)
                .fixedSize(horizontal: false, vertical: true)
            if level <= 2 {
                Divider().opacity(0.7)
            }
        }
        .padding(.top, level <= 2 ? Metrics.medium : Metrics.tight)
        .frame(maxWidth: maxTextWidth, alignment: .leading)
    }
}

// MARK: - Zitat

private struct MarkdownQuoteView: View {
    var blocks: [MarkdownDocument.Block]
    var depth: Int
    var maxTextWidth: CGFloat

    var body: some View {
        VStack(alignment: .leading, spacing: MarkdownStyle.blockSpacing) {
            ForEach(blocks) { block in
                MarkdownBlockView(
                    block: block,
                    depth: depth + 1,
                    maxTextWidth: maxTextWidth - Metrics.wide
                )
            }
        }
        .padding(.leading, Metrics.medium + 3)
        .padding(.trailing, Metrics.medium)
        .padding(.vertical, Metrics.small + 2)
        .frame(maxWidth: maxTextWidth, alignment: .leading)
        .background(.quaternary.opacity(0.25))
        // Der Balken liegt als Überlagerung an, nicht als Stapelelement:
        // ein Rechteck im HStack wäre in der Höhe dehnbar und würde den
        // ganzen Block aufblähen, sobald darüber Platz übrig ist.
        .overlay(alignment: .leading) {
            Rectangle()
                .fill(.tertiary)
                .frame(width: 3)
        }
        .clipShape(RoundedRectangle(cornerRadius: Metrics.chipCorner, style: .continuous))
    }
}

// MARK: - Liste

private struct MarkdownListView: View {
    var list: MarkdownDocument.ItemList
    var depth: Int
    var maxTextWidth: CGFloat

    private var markerWidth: CGFloat { list.isOrdered ? 24 : 14 }

    var body: some View {
        VStack(alignment: .leading, spacing: MarkdownStyle.itemSpacing) {
            ForEach(list.items) { item in
                HStack(alignment: .firstTextBaseline, spacing: Metrics.small) {
                    Text(marker(for: item))
                        .font(list.isOrdered ? MarkdownStyle.body.monospacedDigit() : MarkdownStyle.body)
                        .foregroundStyle(.secondary)
                        .frame(width: markerWidth, alignment: .trailing)

                    VStack(alignment: .leading, spacing: MarkdownStyle.blockSpacing) {
                        ForEach(item.blocks) { block in
                            MarkdownBlockView(
                                block: block,
                                depth: depth + 1,
                                maxTextWidth: maxTextWidth - markerWidth - Metrics.small
                            )
                        }
                    }
                }
            }
        }
        .padding(.leading, depth > 0 ? Metrics.small : 0)
        .frame(maxWidth: maxTextWidth, alignment: .leading)
    }

    private func marker(for item: MarkdownDocument.ListItem) -> String {
        if let number = item.number { return "\(number)." }
        switch depth % 3 {
        case 0: return "•"
        case 1: return "◦"
        default: return "▪"
        }
    }
}

// MARK: - Code

private struct MarkdownCodeBlockView: View {
    var language: String?
    var text: String
    var maxTextWidth: CGFloat

    var body: some View {
        VStack(alignment: .leading, spacing: Metrics.tight) {
            if let language {
                Text(language)
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(.tertiary)
            }
            ScrollView(.horizontal) {
                Text(text.isEmpty ? " " : text)
                    .font(MarkdownStyle.code)
                    .lineSpacing(3)
                    .fixedSize(horizontal: true, vertical: true)
            }
            .scrollBounceBehavior(.basedOnSize)
            .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, Metrics.medium)
        .padding(.vertical, Metrics.small + 2)
        .frame(maxWidth: maxTextWidth, alignment: .leading)
        .background(
            .quaternary.opacity(0.3),
            in: RoundedRectangle(cornerRadius: Metrics.chipCorner, style: .continuous)
        )
        .overlay {
            RoundedRectangle(cornerRadius: Metrics.chipCorner, style: .continuous)
                .strokeBorder(.separator, lineWidth: 0.5)
        }
    }
}

// MARK: - Tabelle

private struct MarkdownTableView: View {
    var table: MarkdownDocument.Table

    /// Spaltenbreiten werden einmal gemessen, nicht geschätzt. Nur so wird
    /// der Zeilenumbruch in einer Zelle richtig gesetzt und der Zebrastreifen
    /// füllt die ganze Zeile.
    private let columnWidths: [CGFloat]

    init(table: MarkdownDocument.Table) {
        self.table = table
        self.columnWidths = MarkdownTableView.widths(for: table)
    }

    private var totalWidth: CGFloat {
        columnWidths.reduce(0) { $0 + $1 + 2 * MarkdownStyle.cellPadding }
    }

    var body: some View {
        ScrollView(.horizontal) {
            VStack(alignment: .leading, spacing: 0) {
                if table.hasVisibleHeader {
                    row(table.header, isHeader: true, isStriped: false)
                    Divider()
                }
                ForEach(Array(table.rows.enumerated()), id: \.element.id) { index, tableRow in
                    if index > 0 {
                        Divider().opacity(0.35)
                    }
                    row(tableRow.cells, isHeader: false, isStriped: !index.isMultiple(of: 2))
                }
            }
            .frame(width: totalWidth, alignment: .leading)
            .background(Color(nsColor: .textBackgroundColor))
            .clipShape(RoundedRectangle(cornerRadius: Metrics.chipCorner, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: Metrics.chipCorner, style: .continuous)
                    .strokeBorder(.separator, lineWidth: 0.5)
            }
            .padding(.vertical, Metrics.hair)
            .padding(.trailing, Metrics.hair)
        }
        .scrollBounceBehavior(.basedOnSize)
        .fixedSize(horizontal: false, vertical: true)
    }

    private func row(
        _ cells: [MarkdownDocument.InlineText],
        isHeader: Bool,
        isStriped: Bool
    ) -> some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(0..<table.columnCount, id: \.self) { column in
                cell(cells.indices.contains(column) ? cells[column] : .empty, column: column, isHeader: isHeader)
            }
        }
        .frame(width: totalWidth, alignment: .leading)
        .background(background(isHeader: isHeader, isStriped: isStriped))
    }

    private func background(isHeader: Bool, isStriped: Bool) -> AnyShapeStyle {
        if isHeader { return AnyShapeStyle(.quaternary.opacity(0.55)) }
        if isStriped { return AnyShapeStyle(.quaternary.opacity(0.18)) }
        return AnyShapeStyle(Color.clear)
    }

    private func cell(
        _ text: MarkdownDocument.InlineText,
        column: Int,
        isHeader: Bool
    ) -> some View {
        Text(MarkdownStyle.styled(text, code: MarkdownStyle.tableCode))
            .font(isHeader ? MarkdownStyle.table.weight(.semibold) : MarkdownStyle.table)
            .multilineTextAlignment(textAlignment(column))
            .lineSpacing(2)
            .fixedSize(horizontal: false, vertical: true)
            .frame(
                width: columnWidths.indices.contains(column) ? columnWidths[column] : MarkdownStyle.columnMin,
                alignment: frameAlignment(column)
            )
            .padding(.horizontal, MarkdownStyle.cellPadding)
            .padding(.vertical, MarkdownStyle.cellPaddingVertical)
    }

    private func alignment(_ column: Int) -> MarkdownDocument.Alignment {
        table.alignments.indices.contains(column) ? table.alignments[column] : .leading
    }

    private func frameAlignment(_ column: Int) -> Alignment {
        switch alignment(column) {
        case .leading: return .topLeading
        case .center: return .top
        case .trailing: return .topTrailing
        }
    }

    private func textAlignment(_ column: Int) -> TextAlignment {
        switch alignment(column) {
        case .leading: return .leading
        case .center: return .center
        case .trailing: return .trailing
        }
    }

    private static func widths(for table: MarkdownDocument.Table) -> [CGFloat] {
        guard table.columnCount > 0 else { return [] }
        let regular = NSFont.systemFont(ofSize: MarkdownStyle.tableSize)
        let bold = NSFont.boldSystemFont(ofSize: MarkdownStyle.tableSize)

        return (0..<table.columnCount).map { column in
            var widest: CGFloat = 0
            if table.header.indices.contains(column) {
                widest = measure(table.header[column].plain, font: bold)
            }
            for row in table.rows where row.cells.indices.contains(column) {
                widest = max(widest, measure(row.cells[column].plain, font: regular))
            }
            return min(max(widest, MarkdownStyle.columnMin), MarkdownStyle.columnMax)
        }
    }

    private static func measure(_ text: String, font: NSFont) -> CGFloat {
        guard !text.isEmpty else { return 0 }
        let size = (text as NSString).size(withAttributes: [.font: font])
        // Zuschlag, weil Codespans in Monospace geringfügig breiter laufen.
        return ceil(size.width * 1.04) + 2
    }
}

// MARK: - Gestaltung

/// Lokales Maßwerk für die Markdown-Darstellung. Bewusst hier und nicht in
/// Theme.swift: außerhalb dieser Ansicht braucht es niemand.
enum MarkdownStyle {
    static let bodySize: CGFloat = 14
    static let tableSize: CGFloat = 13
    static let codeSize: CGFloat = 12.5

    static let textWidth: CGFloat = 720
    static let lineSpacing: CGFloat = 5
    static let blockSpacing: CGFloat = Metrics.medium
    static let itemSpacing: CGFloat = Metrics.small - 2

    static let cellPadding: CGFloat = 11
    static let cellPaddingVertical: CGFloat = 7
    static let columnMin: CGFloat = 36
    static let columnMax: CGFloat = 380

    static let body = Font.system(size: bodySize)
    static let table = Font.system(size: tableSize)
    static let code = Font.system(size: codeSize, design: .monospaced)
    static let inlineCode = Font.system(size: bodySize - 1.5, design: .monospaced)
    static let tableCode = Font.system(size: tableSize - 1.5, design: .monospaced)

    static func heading(_ level: Int) -> Font {
        switch level {
        case 1: return .system(size: 27, weight: .bold)
        case 2: return .system(size: 21, weight: .semibold)
        case 3: return .system(size: 17, weight: .semibold)
        case 4: return .system(size: 15, weight: .semibold)
        case 5: return .system(size: 13.5, weight: .semibold)
        default: return .system(size: 12.5, weight: .semibold)
        }
    }

    static func headingCode(_ level: Int) -> Font {
        switch level {
        case 1: return .system(size: 24, design: .monospaced)
        case 2: return .system(size: 19, design: .monospaced)
        case 3: return .system(size: 15.5, design: .monospaced)
        case 4: return .system(size: 13.5, design: .monospaced)
        default: return .system(size: 12, design: .monospaced)
        }
    }

    /// Der Parser liefert nur die Foundation-Merkmale. Erst hier bekommt ein
    /// Codespan seine Schrift und seine Fläche — beides sind SwiftUI-Belange.
    static func styled(_ text: MarkdownDocument.InlineText, code: Font) -> AttributedString {
        var result = AttributedString()
        for run in text.attributed.runs {
            var piece = AttributedString(text.attributed[run.range])
            if let intent = run.inlinePresentationIntent, intent.contains(.code) {
                piece.font = intent.contains(.stronglyEmphasized) ? code.weight(.semibold) : code
                piece.backgroundColor = Color.secondary.opacity(0.14)
            }
            result.append(piece)
        }
        return result
    }
}

// MARK: - Laden

nonisolated struct MarkdownPayload: Sendable {
    var blocks: [MarkdownDocument.Block] = []
    var source: [String] = []
    var summary = MarkdownDocument.Summary()
    var isTruncated: Bool = false
    var errorMessage: String?

    static let byteLimit = 4_000_000
    static let sourceLineLimit = 8000

    static func read(_ url: URL) -> MarkdownPayload {
        do {
            let data = try Data(contentsOf: url)
            guard data.count <= byteLimit else {
                return MarkdownPayload(errorMessage: "Die Datei ist mit \(Format.bytes(Int64(data.count))) zu groß für die Vorschau.")
            }
            guard let text = String(data: data, encoding: .utf8)
                    ?? String(data: data, encoding: .isoLatin1) else {
                return MarkdownPayload(errorMessage: "Die Datei lässt sich nicht als Text lesen.")
            }
            return make(from: text)
        } catch {
            return MarkdownPayload(errorMessage: error.localizedDescription)
        }
    }

    static func make(from text: String) -> MarkdownPayload {
        let blocks = MarkdownDocument.parse(text)
        var lines = MarkdownDocument.normalize(text)
        if let last = lines.last, last.isEmpty, lines.count > 1 { lines.removeLast() }
        var truncated = false
        if lines.count > sourceLineLimit {
            lines = Array(lines.prefix(sourceLineLimit))
            truncated = true
        }
        return MarkdownPayload(
            blocks: blocks,
            source: lines,
            summary: MarkdownDocument.summary(of: blocks),
            isTruncated: truncated
        )
    }
}
