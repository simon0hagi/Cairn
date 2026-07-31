//
//  NotebookPreviewView.swift
//  Cairn
//
//  Sicht auf ein Jupyter-Notebook: die Zellen in ihrer Reihenfolge.
//  Markdown-Zellen werden gesetzt, nicht als Rohtext gezeigt — der Erklärtext
//  eines Workshop-Notebooks ist der halbe Inhalt. Code bleibt monospaced mit
//  dezenter Zählmarke. Ausgaben werden nicht dargestellt; dafür gibt es
//  "In Standard-App öffnen".
//

import AppKit
import SwiftUI

struct NotebookPreviewView: View {
    let url: URL

    init(url: URL) {
        self.url = url
    }

    @State private var payload = NotebookPayload()
    @State private var isLoading = true

    var body: some View {
        Group {
            if isLoading {
                ProgressView()
                    .controlSize(.small)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let message = payload.errorMessage {
                ContentUnavailableView {
                    Label("Notebook nicht lesbar", systemImage: "exclamationmark.triangle")
                } description: {
                    Text(message)
                } actions: {
                    Button("In Standard-App öffnen") { NSWorkspace.shared.open(url) }
                }
            } else if payload.cells.isEmpty {
                ContentUnavailableView {
                    Label("Notebook ohne Zellen", systemImage: "curlybraces")
                } description: {
                    Text("Die Datei enthält keine Zellen.")
                }
            } else {
                list
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .textBackgroundColor))
        .task(id: url) { await load() }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: Metrics.large) {
                ForEach(payload.cells) { cell in
                    NotebookCellView(cell: cell)
                }
            }
            .padding(.horizontal, Metrics.wide)
            .padding(.top, Metrics.medium)
            .padding(.bottom, Metrics.wide * 2)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .textSelection(.enabled)
        .safeAreaInset(edge: .top, spacing: 0) { header }
    }

    private var header: some View {
        HStack(spacing: Metrics.medium) {
            Text(subtitle)
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(1)
            Spacer(minLength: 0)
            if let language = payload.language {
                Text(language)
                    .font(.caption)
                    .foregroundStyle(.tertiary)
            }
        }
        .padding(.horizontal, Metrics.page)
        .padding(.vertical, Metrics.tight + 1)
        .background(.bar)
        .overlay(alignment: .bottom) { Divider() }
    }

    private var subtitle: String {
        let code = payload.cells.count { $0.kind == .code }
        let prose = payload.cells.count - code
        var parts: [String] = []
        parts.append(payload.cells.count == 1 ? "1 Zelle" : "\(payload.cells.count) Zellen")
        if code > 0 { parts.append("\(code) Code") }
        if prose > 0 { parts.append("\(prose) Text") }
        return parts.joined(separator: "  ·  ")
    }

    private func load() async {
        isLoading = true
        let target = url
        payload = await Task.detached(priority: .userInitiated) {
            NotebookPayload.read(target)
        }.value
        isLoading = false
    }
}

// MARK: - Zelle

private struct NotebookCellView: View {
    let cell: NotebookCell

    var body: some View {
        switch cell.kind {
        case .markdown:
            MarkdownBody(blocks: cell.blocks)
                .frame(maxWidth: .infinity, alignment: .leading)
        case .code, .raw:
            HStack(alignment: .top, spacing: Metrics.small) {
                Text(cell.marker)
                    .font(.system(size: 10.5, design: .monospaced))
                    .foregroundStyle(.quaternary)
                    .frame(width: 42, alignment: .trailing)
                    .padding(.top, Metrics.small + 2)

                ScrollView(.horizontal) {
                    Text(cell.source.isEmpty ? " " : cell.source)
                        .font(.system(size: 12.5, design: .monospaced))
                        .lineSpacing(3)
                        .fixedSize(horizontal: true, vertical: true)
                }
                .scrollBounceBehavior(.basedOnSize)
                .fixedSize(horizontal: false, vertical: true)
                .padding(Metrics.medium)
                .frame(maxWidth: MarkdownStyle.textWidth, alignment: .leading)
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
    }
}

// MARK: - Modell und Parser

nonisolated enum NotebookCellKind: String, Sendable, Hashable {
    case code
    case markdown
    case raw

    var displayName: String {
        switch self {
        case .code: return "Code"
        case .markdown: return "Markdown"
        case .raw: return "Roh"
        }
    }

}

nonisolated struct NotebookCell: Identifiable, Sendable, Hashable {
    var id: Int
    var kind: NotebookCellKind
    var source: String
    var executionCount: Int?
    /// Nur für Markdown-Zellen gefüllt; entsteht beim Laden, nicht beim Setzen.
    var blocks: [MarkdownDocument.Block] = []

    /// Zählmarke am Rand: "[3]" bei ausgeführtem Code, sonst der Zelltyp.
    var marker: String {
        if let executionCount { return "[\(executionCount)]" }
        return kind == .code ? "[ ]" : kind.displayName
    }
}

nonisolated struct NotebookPayload: Sendable {
    var cells: [NotebookCell] = []
    var language: String?
    var errorMessage: String?

    static let byteLimit = 60_000_000

    static func read(_ url: URL) -> NotebookPayload {
        do {
            let data = try Data(contentsOf: url)
            guard data.count <= byteLimit else {
                return NotebookPayload(errorMessage: "Das Notebook ist mit \(Format.bytes(Int64(data.count))) zu groß für die Vorschau.")
            }
            guard let root = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let rawCells = root["cells"] as? [[String: Any]] else {
                return NotebookPayload(errorMessage: "Die Datei hat nicht das Format eines Notebooks.")
            }

            var cells: [NotebookCell] = []
            cells.reserveCapacity(rawCells.count)

            for (index, raw) in rawCells.enumerated() {
                let kind = NotebookCellKind(rawValue: (raw["cell_type"] as? String) ?? "raw") ?? .raw
                let source: String
                if let lines = raw["source"] as? [String] {
                    source = lines.joined()
                } else if let text = raw["source"] as? String {
                    source = text
                } else {
                    source = ""
                }
                let trimmed = source.trimmingCharacters(in: .newlines)
                // Leere Zellen kommen in ausgeführten Notebooks häufig vor und
                // hinterlassen sonst nur eine Lücke.
                guard !trimmed.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { continue }
                cells.append(
                    NotebookCell(
                        id: index,
                        kind: kind,
                        source: trimmed,
                        executionCount: raw["execution_count"] as? Int,
                        blocks: kind == .markdown ? MarkdownDocument.parse(trimmed) : []
                    )
                )
            }

            return NotebookPayload(cells: cells, language: languageName(in: root))
        } catch {
            return NotebookPayload(errorMessage: error.localizedDescription)
        }
    }

    private static func languageName(in root: [String: Any]) -> String? {
        guard let metadata = root["metadata"] as? [String: Any] else { return nil }
        if let info = metadata["language_info"] as? [String: Any],
           let name = info["name"] as? String {
            if let version = info["version"] as? String, !version.isEmpty {
                return "\(name) \(version)"
            }
            return name
        }
        if let spec = metadata["kernelspec"] as? [String: Any],
           let name = spec["display_name"] as? String {
            return name
        }
        return nil
    }
}
