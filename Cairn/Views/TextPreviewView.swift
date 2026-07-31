//
//  TextPreviewView.swift
//  Cairn
//
//  Der Quelltext-Betrachter für .tex, .sty, .py, .sh, .json — monospaced, mit
//  dezenten Zeilennummern. Kein Syntaxfarbschema: Cairn liest, es bearbeitet
//  nicht. Markdown geht seit M4 an MarkdownView.
//
//  Sonderfall CSV: Die Anki-Karteikarten des Nutzers liegen als CSV vor. Als
//  Kommatext sind sie unlesbar, deshalb gibt es dafür eine echte Tabelle —
//  der Quelltext bleibt über den Umschalter erreichbar.
//

import AppKit
import SwiftUI

struct TextPreviewView: View {
    let url: URL

    init(url: URL) {
        self.url = url
    }

    @State private var payload = TextPayload()
    @State private var isLoading = true
    @State private var wrapsLines = true
    @State private var showsTable = true

    private var showsCSVTable: Bool { payload.table != nil && showsTable }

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
            } else if payload.lines.isEmpty {
                ContentUnavailableView {
                    Label("Leere Datei", systemImage: "doc.plaintext")
                } description: {
                    Text("Die Datei enthält keinen Text.")
                }
            } else if let table = payload.table, showsTable {
                CSVTableView(table: table)
                    .safeAreaInset(edge: .top, spacing: 0) { header }
            } else {
                SourceLinesView(lines: payload.lines, wrapsLines: wrapsLines)
                    .safeAreaInset(edge: .top, spacing: 0) { header }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .textBackgroundColor))
        .task(id: url) { await load() }
    }

    // MARK: - Kopfleiste

    private var header: some View {
        HStack(spacing: Metrics.medium) {
            Text(subtitle)
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(1)

            Spacer(minLength: Metrics.small)

            if !showsCSVTable {
                Toggle("Umbruch", isOn: $wrapsLines)
                    .toggleStyle(.checkbox)
                    .font(.caption)
            }

            if payload.table != nil {
                Picker("Darstellung", selection: $showsTable) {
                    Text("Tabelle").tag(true)
                    Text("Quelltext").tag(false)
                }
                .pickerStyle(.segmented)
                .labelsHidden()
                .controlSize(.small)
                .fixedSize()
            }
        }
        .padding(.horizontal, Metrics.page)
        .padding(.vertical, Metrics.tight + 1)
        .background(.bar)
        .overlay(alignment: .bottom) { Divider() }
    }

    private var subtitle: String {
        if let table = payload.table, showsTable {
            let rows = table.rows.count == 1 ? "1 Datensatz" : "\(table.rows.count) Datensätze"
            let columns = table.columnCount == 1 ? "1 Spalte" : "\(table.columnCount) Spalten"
            return table.isTruncated ? "Erste \(rows)  ·  \(columns)" : "\(rows)  ·  \(columns)"
        }
        return payload.isTruncated
            ? "Erste \(payload.lines.count) Zeilen"
            : "\(payload.lines.count) Zeilen"
    }

    private func load() async {
        isLoading = true
        let target = url
        payload = await Task.detached(priority: .userInitiated) {
            TextPayload.read(target)
        }.value
        isLoading = false
    }
}

// MARK: - Quelltext

/// Monospaced mit Zeilennummern. Auch der Quelltext-Modus von MarkdownView
/// benutzt diese Ansicht, damit beide gleich aussehen.
struct SourceLinesView: View {
    var lines: [String]
    var wrapsLines: Bool
    var font: Font = .system(size: 12.5, design: .monospaced)

    private var gutterWidth: CGFloat {
        CGFloat(max(2, String(lines.count).count)) * 8 + 6
    }

    var body: some View {
        ScrollView(wrapsLines ? .vertical : [.vertical, .horizontal]) {
            LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(lines.indices, id: \.self) { index in
                    HStack(alignment: .top, spacing: 0) {
                        Text("\(index + 1)")
                            .font(.system(size: 10.5, design: .monospaced))
                            .foregroundStyle(.quaternary)
                            .frame(width: gutterWidth, alignment: .trailing)
                            .padding(.trailing, Metrics.small)

                        Text(lines[index].isEmpty ? " " : lines[index])
                            .font(font)
                            .lineSpacing(2.5)
                            .textSelection(.enabled)
                            .lineLimit(wrapsLines ? nil : 1)
                            .fixedSize(horizontal: !wrapsLines, vertical: true)
                            .frame(maxWidth: wrapsLines ? .infinity : nil, alignment: .leading)
                            .padding(.leading, Metrics.medium)
                    }
                    // Die Trennlinie liegt als Überlagerung an: ein Rechteck
                    // im Stapel wäre in der Höhe dehnbar und würde kurze
                    // Dateien auseinanderziehen.
                    .overlay(alignment: .leading) {
                        Rectangle()
                            .fill(.quaternary)
                            .frame(width: 0.5)
                            .offset(x: gutterWidth + Metrics.small)
                    }
                    .padding(.trailing, Metrics.large)
                }
            }
            .padding(.vertical, Metrics.small)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .textBackgroundColor))
    }
}

// MARK: - CSV als Tabelle

private struct CSVTableView: View {
    var table: CSVTable

    private let columnWidths: [CGFloat]
    private static let indexWidth: CGFloat = 34
    private static let padding: CGFloat = 10
    private static let paddingVertical: CGFloat = 7

    init(table: CSVTable) {
        self.table = table
        self.columnWidths = CSVTableView.widths(for: table)
    }

    private var totalWidth: CGFloat {
        columnWidths.reduce(Self.indexWidth) { $0 + $1 + 2 * Self.padding }
    }

    var body: some View {
        ScrollView([.vertical, .horizontal]) {
            LazyVStack(alignment: .leading, spacing: 0, pinnedViews: [.sectionHeaders]) {
                Section {
                    ForEach(table.rows) { row in
                        if row.id > 0 {
                            Divider().opacity(0.35).frame(width: totalWidth)
                        }
                        line(row.cells, number: row.id + 1, isHeader: false, isStriped: !row.id.isMultiple(of: 2))
                    }
                } header: {
                    VStack(spacing: 0) {
                        line(table.header, number: nil, isHeader: true, isStriped: false)
                        Divider()
                    }
                    .background(.bar)
                }
            }
            .padding(.bottom, Metrics.page)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .textBackgroundColor))
    }

    private func line(
        _ cells: [String],
        number: Int?,
        isHeader: Bool,
        isStriped: Bool
    ) -> some View {
        HStack(alignment: .top, spacing: 0) {
            Text(number.map(String.init) ?? "")
                .font(.system(size: 10.5, design: .monospaced))
                .foregroundStyle(.quaternary)
                .frame(width: Self.indexWidth, alignment: .trailing)
                .padding(.vertical, Self.paddingVertical)

            ForEach(0..<table.columnCount, id: \.self) { column in
                Text(cells.indices.contains(column) ? cells[column] : "")
                    .font(isHeader ? .system(size: 12.5, weight: .semibold) : .system(size: 12.5))
                    .lineSpacing(2)
                    .foregroundStyle(isHeader ? AnyShapeStyle(.primary) : AnyShapeStyle(.primary))
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(
                        width: columnWidths.indices.contains(column) ? columnWidths[column] : 80,
                        alignment: .topLeading
                    )
                    .padding(.horizontal, Self.padding)
                    .padding(.vertical, Self.paddingVertical)
            }
        }
        .frame(width: totalWidth, alignment: .leading)
        .background(isStriped ? AnyShapeStyle(.quaternary.opacity(0.18)) : AnyShapeStyle(Color.clear))
        .textSelection(.enabled)
    }

    private static func widths(for table: CSVTable) -> [CGFloat] {
        guard table.columnCount > 0 else { return [] }
        let regular = NSFont.systemFont(ofSize: 12.5)
        let bold = NSFont.boldSystemFont(ofSize: 12.5)
        // Nur die ersten Zeilen messen: bei tausenden Karteikarten wäre alles
        // zu messen teuer und ändert die Breite kaum noch.
        let sample = table.rows.prefix(200)

        return (0..<table.columnCount).map { column in
            var widest: CGFloat = 0
            if table.header.indices.contains(column) {
                widest = measure(table.header[column], font: bold)
            }
            for row in sample where row.cells.indices.contains(column) {
                widest = max(widest, measure(row.cells[column], font: regular))
            }
            return min(max(widest, 60), 420)
        }
    }

    private static func measure(_ text: String, font: NSFont) -> CGFloat {
        guard !text.isEmpty else { return 0 }
        let longest = text.split(separator: "\n").map(String.init).max { $0.count < $1.count } ?? text
        return ceil((longest as NSString).size(withAttributes: [.font: font]).width) + 2
    }
}

// MARK: - Laden

nonisolated struct TextPayload: Sendable {
    var lines: [String] = []
    var table: CSVTable?
    var isTruncated: Bool = false
    var errorMessage: String?

    static let lineLimit = 8000
    static let rowLimit = 4000
    static let byteLimit = 20_000_000

    static func read(_ url: URL) -> TextPayload {
        do {
            let data = try Data(contentsOf: url)
            guard data.count <= byteLimit else {
                return TextPayload(errorMessage: "Die Datei ist mit \(Format.bytes(Int64(data.count))) zu groß für die Vorschau.")
            }
            guard let text = String(data: data, encoding: .utf8)
                    ?? String(data: data, encoding: .isoLatin1) else {
                return TextPayload(errorMessage: "Die Datei lässt sich nicht als Text lesen.")
            }

            var lines = text.components(separatedBy: .newlines)
            if let last = lines.last, last.isEmpty, lines.count > 1 {
                lines.removeLast()
            }
            var truncated = false
            if lines.count > lineLimit {
                lines = Array(lines.prefix(lineLimit))
                truncated = true
            }

            let table = url.pathExtension.lowercased() == "csv"
                ? CSVTable.parse(text, rowLimit: rowLimit)
                : nil

            return TextPayload(lines: lines, table: table, isTruncated: truncated)
        } catch {
            return TextPayload(errorMessage: error.localizedDescription)
        }
    }
}

// MARK: - CSV

nonisolated struct CSVRow: Identifiable, Sendable, Hashable {
    var id: Int
    var cells: [String]
}

nonisolated struct CSVTable: Sendable, Hashable {
    var header: [String]
    var rows: [CSVRow]
    var columnCount: Int
    var isTruncated: Bool

    /// Trennzeichen wird geraten: Komma, Semikolon oder Tabulator, je nachdem
    /// was in der ersten Zeile außerhalb von Anführungszeichen überwiegt.
    static func delimiter(in text: String) -> Character {
        let firstLine = text.prefix { $0 != "\n" && $0 != "\r" }
        var counts: [Character: Int] = [",": 0, ";": 0, "\t": 0]
        var quoted = false
        for character in firstLine {
            if character == "\"" { quoted.toggle(); continue }
            if quoted { continue }
            if counts[character] != nil { counts[character, default: 0] += 1 }
        }
        let best = counts.max { left, right in
            left.value == right.value ? left.key > right.key : left.value < right.value
        }
        return (best?.value ?? 0) > 0 ? (best?.key ?? ",") : ","
    }

    static func parse(_ text: String, rowLimit: Int) -> CSVTable? {
        let separator = delimiter(in: text)
        let characters = Array(text)
        var records: [[String]] = []
        var cells: [String] = []
        var current = ""
        var quoted = false
        var position = 0
        var truncated = false

        while position < characters.count {
            let character = characters[position]

            if quoted {
                if character == "\"" {
                    if position + 1 < characters.count, characters[position + 1] == "\"" {
                        current.append("\"")
                        position += 2
                        continue
                    }
                    quoted = false
                    position += 1
                    continue
                }
                current.append(character)
                position += 1
                continue
            }

            switch character {
            case "\"":
                quoted = true
            case separator:
                cells.append(current)
                current = ""
            case "\r":
                break
            case "\n":
                cells.append(current)
                current = ""
                records.append(cells)
                cells = []
                if records.count > rowLimit {
                    truncated = true
                }
            default:
                current.append(character)
            }
            position += 1
            if truncated { break }
        }

        if !current.isEmpty || !cells.isEmpty {
            cells.append(current)
            records.append(cells)
        }

        records = records.filter { record in
            record.count > 1 || record.contains { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
        }
        guard let first = records.first, first.count >= 2 else { return nil }

        let columns = records.reduce(0) { max($0, $1.count) }
        let header = normalize(first, to: columns)
        let rows = records.dropFirst().enumerated().map { index, record in
            CSVRow(id: index, cells: normalize(record, to: columns))
        }
        return CSVTable(header: header, rows: rows, columnCount: columns, isTruncated: truncated)
    }

    private static func normalize(_ record: [String], to count: Int) -> [String] {
        var cells = record.map(cleaned)
        while cells.count < count { cells.append("") }
        return Array(cells.prefix(count))
    }

    /// Anki legt seine Felder mit HTML ab. Als roher Quelltext wäre eine Karte
    /// kaum lesbar, deshalb werden Zeilenumbrüche übernommen, Tags entfernt
    /// und Entities aufgelöst.
    static func cleaned(_ cell: String) -> String {
        var value = cell
        if value.contains("<") {
            for tag in ["<br>", "<br/>", "<br />", "</div>", "</p>", "</li>", "</tr>"] {
                value = value.replacingOccurrences(of: tag, with: "\n", options: .caseInsensitive)
            }
            value = value.replacingOccurrences(
                of: "</?[A-Za-z][A-Za-z0-9]*(\\s[^<>]*)?/?>",
                with: "",
                options: .regularExpression
            )
        }
        if value.contains("&") {
            value = MarkdownDocument.decodingEntities(value, escapingMarkdown: false)
        }
        return value.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
