//
//  MarkdownDocument.swift
//  Cairn
//
//  Der Markdown-Parser: reine Funktionen, kein SwiftUI, durchgehend
//  `nonisolated`. `parse` zerlegt einen Text in Blöcke, die Darstellung liegt
//  allein in MarkdownView.
//
//  Warum ein eigener Parser: `AttributedString(markdown:)` kennt keine
//  GitHub-Tabellen — und genau die tragen die Dateien, um die es hier geht.
//  Für die Inline-Auszeichnung innerhalb eines Blocks wird Foundation weiter
//  benutzt; dafür taugt sie. Vorher werden Codespans, Mathe und
//  HTML-Entities so aufbereitet, dass der Foundation-Parser sie nicht
//  missdeutet.
//

import Foundation

nonisolated enum MarkdownDocument {

    // MARK: - Modell

    nonisolated enum Alignment: Hashable, Sendable {
        case leading, center, trailing
    }

    /// Ein Stück Fließtext, bereits zu `AttributedString` aufgelöst. Die
    /// Auflösung geschieht beim Parsen und damit abseits des MainActors.
    nonisolated struct InlineText: Hashable, Sendable {
        var attributed: AttributedString
        var plain: String

        static let empty = InlineText(attributed: AttributedString(), plain: "")

        var isBlank: Bool { plain.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    }

    nonisolated struct TableRow: Identifiable, Hashable, Sendable {
        var id: Int
        var cells: [InlineText]
    }

    nonisolated struct Table: Hashable, Sendable {
        var header: [InlineText]
        var alignments: [Alignment]
        var rows: [TableRow]

        var columnCount: Int { alignments.count }
        /// Tabellen ohne Beschriftung in der Kopfzeile kommen vor — die erste
        /// Spalte von `Lernfortschritt.md` ist absichtlich leer.
        var hasVisibleHeader: Bool { header.contains { !$0.isBlank } }
    }

    nonisolated struct ListItem: Identifiable, Hashable, Sendable {
        var id: Int
        /// Nil bei ungeordneten Listen.
        var number: Int?
        var blocks: [Block]
    }

    nonisolated struct ItemList: Hashable, Sendable {
        var isOrdered: Bool
        var items: [ListItem]
    }

    nonisolated enum Kind: Hashable, Sendable {
        case heading(level: Int, text: InlineText)
        case paragraph(InlineText)
        case table(Table)
        case list(ItemList)
        case quote(blocks: [Block])
        case code(language: String?, text: String)
        /// `$$ … $$` wird nicht gesetzt, sondern unverändert gezeigt.
        case math(text: String)
        case rule
    }

    nonisolated struct Block: Identifiable, Hashable, Sendable {
        var id: Int
        var kind: Kind
    }

    // MARK: - Einstieg

    static func parse(_ text: String) -> [Block] {
        var parser = Parser()
        return parser.blocks(in: normalize(text))
    }

    /// Zeilenenden vereinheitlichen und führende Tabulatoren zu vier
    /// Leerzeichen machen, damit die Einrückungslogik greift.
    static func normalize(_ text: String) -> [String] {
        var body = text
        if body.contains("\r") {
            body = body.replacingOccurrences(of: "\r\n", with: "\n")
            body = body.replacingOccurrences(of: "\r", with: "\n")
        }
        return body.components(separatedBy: "\n").map(expandLeadingTabs)
    }

    static func expandLeadingTabs(_ line: String) -> String {
        guard line.hasPrefix("\t") || line.hasPrefix(" ") else { return line }
        var prefix = ""
        var rest = Substring(line)
        while let first = rest.first, first == " " || first == "\t" {
            prefix += first == "\t" ? "    " : " "
            rest = rest.dropFirst()
        }
        return prefix + rest
    }
}

// MARK: - Parser

nonisolated extension MarkdownDocument {

    private nonisolated struct Parser {
        var counter = 0

        mutating func makeID() -> Int {
            defer { counter += 1 }
            return counter
        }

        mutating func block(_ kind: Kind) -> Block {
            Block(id: makeID(), kind: kind)
        }

        // MARK: Blockschleife

        mutating func blocks(in lines: [String]) -> [Block] {
            var result: [Block] = []
            var index = 0
            var afterBlank = true

            while index < lines.count {
                let line = lines[index]

                if isBlank(line) {
                    index += 1
                    afterBlank = true
                    continue
                }

                if let fence = Fence(line) {
                    var body: [String] = []
                    var scan = index + 1
                    while scan < lines.count, !fence.closes(lines[scan]) {
                        body.append(dropIndent(lines[scan], fence.indent))
                        scan += 1
                    }
                    result.append(block(.code(language: fence.language, text: body.joined(separator: "\n"))))
                    index = scan < lines.count ? scan + 1 : scan
                } else if isMathStart(line) {
                    let (text, next) = collectMath(lines, from: index)
                    result.append(block(.math(text: text)))
                    index = next
                } else if isRule(line) {
                    result.append(block(.rule))
                    index += 1
                } else if let (level, content) = heading(line) {
                    result.append(block(.heading(level: level, text: inline(content))))
                    index += 1
                } else if stripQuote(line) != nil {
                    var body: [String] = []
                    var scan = index
                    while scan < lines.count {
                        if let stripped = stripQuote(lines[scan]) {
                            body.append(stripped)
                            scan += 1
                        } else if !isBlank(lines[scan]) && !interrupts(lines, scan) {
                            body.append(trimmingLeadingSpaces(lines[scan]))
                            scan += 1
                        } else {
                            break
                        }
                    }
                    result.append(block(.quote(blocks: blocks(in: body))))
                    index = scan
                } else if let (table, next) = parseTable(lines, from: index) {
                    result.append(block(.table(table)))
                    index = next
                } else if listMarker(line) != nil, let (list, next) = parseList(lines, from: index) {
                    result.append(block(.list(list)))
                    index = next
                } else if afterBlank, indent(of: line) >= 4 {
                    var body: [String] = []
                    var scan = index
                    while scan < lines.count, isBlank(lines[scan]) || indent(of: lines[scan]) >= 4 {
                        body.append(dropIndent(lines[scan], 4))
                        scan += 1
                    }
                    while let last = body.last, last.trimmingCharacters(in: .whitespaces).isEmpty {
                        body.removeLast()
                    }
                    result.append(block(.code(language: nil, text: body.joined(separator: "\n"))))
                    index = scan
                } else {
                    var body: [String] = []
                    var scan = index
                    repeat {
                        body.append(lines[scan])
                        scan += 1
                    } while scan < lines.count && !isBlank(lines[scan]) && !interrupts(lines, scan)
                    let text = inline(joinParagraph(body))
                    if !text.isBlank {
                        result.append(block(.paragraph(text)))
                    }
                    index = scan
                }

                afterBlank = false
            }

            return result
        }

        // MARK: Listen

        mutating func parseList(_ lines: [String], from start: Int) -> (ItemList, Int)? {
            guard let first = listMarker(lines[start]) else { return nil }
            let isOrdered = first.number != nil
            var items: [ListItem] = []
            var index = start

            while index < lines.count {
                guard let marker = listMarker(lines[index]), (marker.number != nil) == isOrdered else { break }

                var body: [String] = [marker.content]
                var scan = index + 1
                var blanks = 0

                while scan < lines.count {
                    let line = lines[scan]
                    if isBlank(line) {
                        blanks += 1
                        scan += 1
                        continue
                    }
                    if indent(of: line) >= marker.contentIndent {
                        if blanks > 0 {
                            body.append(contentsOf: Array(repeating: "", count: blanks))
                            blanks = 0
                        }
                        body.append(dropIndent(line, marker.contentIndent))
                        scan += 1
                        continue
                    }
                    // Weniger eingerückt: nur noch als lockere Fortsetzung möglich.
                    if blanks == 0, listMarker(line) == nil, !interrupts(lines, scan) {
                        body.append(trimmingLeadingSpaces(line))
                        scan += 1
                        continue
                    }
                    break
                }

                let id = makeID()
                items.append(ListItem(id: id, number: marker.number, blocks: blocks(in: body)))
                index = scan
            }

            guard !items.isEmpty else { return nil }
            return (ItemList(isOrdered: isOrdered, items: items), index)
        }

        // MARK: Tabellen

        mutating func parseTable(_ lines: [String], from start: Int) -> (Table, Int)? {
            guard start + 1 < lines.count,
                  indent(of: lines[start]) <= 3,
                  let headerCells = splitRow(lines[start]),
                  let alignments = delimiterRow(lines[start + 1]),
                  alignments.count == headerCells.count
            else { return nil }

            let columns = alignments.count
            let header = fit(headerCells, to: columns).map { inline($0) }

            var rows: [TableRow] = []
            var index = start + 2
            while index < lines.count, !isBlank(lines[index]), let cells = splitRow(lines[index]) {
                rows.append(TableRow(id: makeID(), cells: fit(cells, to: columns).map { inline($0) }))
                index += 1
            }

            return (Table(header: header, alignments: alignments, rows: rows), index)
        }

        func fit(_ cells: [String], to count: Int) -> [String] {
            if cells.count == count { return cells }
            if cells.count > count { return Array(cells.prefix(count)) }
            return cells + Array(repeating: "", count: count - cells.count)
        }
    }
}

// MARK: - Zeilenwerkzeuge

nonisolated extension MarkdownDocument {

    static func isBlank(_ line: String) -> Bool {
        line.allSatisfy { $0 == " " || $0 == "\t" }
    }

    static func indent(of line: String) -> Int {
        var count = 0
        for character in line {
            if character == " " { count += 1 } else { break }
        }
        return count
    }

    static func dropIndent(_ line: String, _ amount: Int) -> String {
        var rest = Substring(line)
        var removed = 0
        while removed < amount, rest.first == " " {
            rest = rest.dropFirst()
            removed += 1
        }
        return String(rest)
    }

    static func trimmingLeadingSpaces(_ line: String) -> String {
        dropIndent(line, line.count)
    }

    static func trimmingTrailingSpaces(_ line: String) -> String {
        var rest = Substring(line)
        while rest.last == " " || rest.last == "\t" { rest = rest.dropLast() }
        return String(rest)
    }

    /// `---`, `***`, `___`
    static func isRule(_ line: String) -> Bool {
        guard indent(of: line) <= 3 else { return false }
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        guard let first = trimmed.first, first == "-" || first == "*" || first == "_" else { return false }
        var count = 0
        for character in trimmed {
            if character == first { count += 1 } else if character != " " && character != "\t" { return false }
        }
        return count >= 3
    }

    /// `#` bis `######`
    static func heading(_ line: String) -> (Int, String)? {
        guard indent(of: line) <= 3 else { return nil }
        let rest = line.drop { $0 == " " }
        let level = rest.prefix { $0 == "#" }.count
        guard level >= 1, level <= 6 else { return nil }
        let body = rest.dropFirst(level)
        guard body.isEmpty || body.first == " " else { return nil }
        var content = body.trimmingCharacters(in: .whitespaces)
        // Schließende Rauten entfernen: "## Titel ##"
        if content.hasSuffix("#") {
            let stripped = String(content.reversed().drop { $0 == "#" }.reversed())
            if stripped.hasSuffix(" ") || stripped.isEmpty {
                content = stripped.trimmingCharacters(in: .whitespaces)
            }
        }
        return (level, content)
    }

    static func stripQuote(_ line: String) -> String? {
        guard indent(of: line) <= 3 else { return nil }
        var rest = line.drop { $0 == " " }
        guard rest.first == ">" else { return nil }
        rest = rest.dropFirst()
        if rest.first == " " { rest = rest.dropFirst() }
        return String(rest)
    }

    static func isMathStart(_ line: String) -> Bool {
        line.trimmingCharacters(in: .whitespaces).hasPrefix("$$")
    }

    static func collectMath(_ lines: [String], from start: Int) -> (String, Int) {
        let first = lines[start].trimmingCharacters(in: .whitespaces)
        if first.count > 2, first.hasSuffix("$$") {
            return (first, start + 1)
        }
        var body = [first]
        var index = start + 1
        while index < lines.count {
            let line = lines[index].trimmingCharacters(in: .whitespaces)
            body.append(line)
            index += 1
            if line.hasSuffix("$$") { break }
        }
        return (body.joined(separator: "\n"), index)
    }

    /// Beginnt an dieser Zeile ein Block, der einen Absatz beendet?
    static func interrupts(_ lines: [String], _ index: Int) -> Bool {
        let line = lines[index]
        if Fence(line) != nil { return true }
        if isRule(line) { return true }
        if heading(line) != nil { return true }
        if stripQuote(line) != nil { return true }
        if isMathStart(line) { return true }
        if listMarker(line) != nil { return true }
        if index + 1 < lines.count,
           indent(of: line) <= 3,
           let cells = splitRow(line),
           let alignments = delimiterRow(lines[index + 1]),
           alignments.count == cells.count {
            return true
        }
        return false
    }

    /// Absatzzeilen zusammenfügen: weiche Umbrüche werden zu Leerzeichen,
    /// harte (zwei Leerzeichen oder Rückstrich am Zeilenende) bleiben Umbruch.
    static func joinParagraph(_ lines: [String]) -> String {
        var out = ""
        for (position, raw) in lines.enumerated() {
            var line = trimmingLeadingSpaces(raw)
            var hard = false
            if line.hasSuffix("\\") {
                line.removeLast()
                hard = true
            } else {
                let trimmed = trimmingTrailingSpaces(line)
                if line.count - trimmed.count >= 2 { hard = true }
                line = trimmed
            }
            out += line
            if position < lines.count - 1 { out += hard ? "\n" : " " }
        }
        return out
    }
}

// MARK: - Code-Zaun

nonisolated extension MarkdownDocument {

    nonisolated struct Fence {
        var indent: Int
        var marker: Character
        var length: Int
        var language: String?

        init?(_ line: String) {
            let leading = MarkdownDocument.indent(of: line)
            guard leading <= 3 else { return nil }
            let rest = line.dropFirst(leading)
            guard let first = rest.first, first == "`" || first == "~" else { return nil }
            let run = rest.prefix { $0 == first }.count
            guard run >= 3 else { return nil }
            let info = rest.dropFirst(run).trimmingCharacters(in: .whitespaces)
            if first == "`", info.contains("`") { return nil }
            self.indent = leading
            self.marker = first
            self.length = run
            let name = info.split(separator: " ").first.map(String.init) ?? ""
            self.language = name.isEmpty ? nil : name
        }

        func closes(_ line: String) -> Bool {
            let leading = MarkdownDocument.indent(of: line)
            guard leading <= 3 else { return false }
            let rest = line.dropFirst(leading)
            guard rest.first == marker else { return false }
            let run = rest.prefix { $0 == marker }.count
            guard run >= length else { return false }
            return rest.dropFirst(run).allSatisfy { $0 == " " || $0 == "\t" }
        }
    }
}

// MARK: - Listenmarke

nonisolated extension MarkdownDocument {

    nonisolated struct ListMarker: Equatable {
        var indent: Int
        var width: Int
        var spaces: Int
        var number: Int?
        var content: String

        var contentIndent: Int { indent + width + min(max(spaces, 1), 4) }
    }

    static func listMarker(_ line: String) -> ListMarker? {
        let leading = indent(of: line)
        guard leading <= 3 else { return nil }
        let characters = Array(line)
        var position = leading
        guard position < characters.count else { return nil }

        var number: Int?
        var width = 0

        if characters[position] == "-" || characters[position] == "*" || characters[position] == "+" {
            width = 1
            position += 1
        } else if characters[position].isNumber {
            var digits = ""
            while position < characters.count, characters[position].isNumber, digits.count < 9 {
                digits.append(characters[position])
                position += 1
            }
            guard position < characters.count, characters[position] == "." || characters[position] == ")" else { return nil }
            number = Int(digits) ?? 1
            width = digits.count + 1
            position += 1
        } else {
            return nil
        }

        var spaces = 0
        while position < characters.count, characters[position] == " " {
            spaces += 1
            position += 1
        }
        if position < characters.count, spaces == 0 { return nil }

        return ListMarker(
            indent: leading,
            width: width,
            spaces: spaces,
            number: number,
            content: String(characters[position...])
        )
    }
}

// MARK: - Tabellenzeilen

nonisolated extension MarkdownDocument {

    /// Zerlegt eine Tabellenzeile an den Trennstrichen. Pipes innerhalb eines
    /// Codespans und maskierte Pipes (`\|`) trennen nicht — sonst zerreißt
    /// `` `a|b` `` die Spalte. Nil, wenn die Zeile gar keine Trennpipe trägt.
    static func splitRow(_ line: String) -> [String]? {
        let characters = Array(line)
        var cells: [String] = []
        var current = ""
        var fence = 0
        var found = false
        var position = 0

        while position < characters.count {
            let character = characters[position]

            // `\|` gilt laut GFM auch innerhalb anderer Inline-Bereiche.
            if character == "\\", position + 1 < characters.count {
                let next = characters[position + 1]
                if next == "|" {
                    current.append("|")
                } else {
                    current.append(character)
                    current.append(next)
                }
                position += 2
                continue
            }

            if character == "`" {
                var run = 0
                while position + run < characters.count, characters[position + run] == "`" { run += 1 }
                if fence == 0 { fence = run } else if run == fence { fence = 0 }
                current += String(repeating: "`", count: run)
                position += run
                continue
            }

            if character == "|", fence == 0 {
                cells.append(current)
                current = ""
                found = true
                position += 1
                continue
            }

            current.append(character)
            position += 1
        }

        guard found else { return nil }
        cells.append(current)

        let trimmed = line.trimmingCharacters(in: .whitespaces)
        if trimmed.hasPrefix("|"), !cells.isEmpty { cells.removeFirst() }
        if trimmed.hasSuffix("|"), !cells.isEmpty,
           cells[cells.count - 1].trimmingCharacters(in: .whitespaces).isEmpty {
            cells.removeLast()
        }

        guard !cells.isEmpty else { return nil }
        return cells.map { $0.trimmingCharacters(in: .whitespaces) }
    }

    /// `|---|:---:|---:|`
    static func delimiterRow(_ line: String) -> [Alignment]? {
        guard indent(of: line) <= 3, let cells = splitRow(line) else { return nil }
        var alignments: [Alignment] = []
        for cell in cells {
            let text = cell.trimmingCharacters(in: .whitespaces)
            guard !text.isEmpty else { return nil }
            let left = text.hasPrefix(":")
            let right = text.hasSuffix(":")
            let core = text.trimmingCharacters(in: CharacterSet(charactersIn: ":"))
            guard !core.isEmpty, core.allSatisfy({ $0 == "-" }) else { return nil }
            if left && right {
                alignments.append(.center)
            } else if right {
                alignments.append(.trailing)
            } else {
                alignments.append(.leading)
            }
        }
        return alignments.isEmpty ? nil : alignments
    }
}

// MARK: - Inline

nonisolated extension MarkdownDocument {

    static func inline(_ source: String) -> InlineText {
        let trimmed = source.trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty else { return .empty }
        let prepared = prepareInline(trimmed)

        let options = AttributedString.MarkdownParsingOptions(
            allowsExtendedAttributes: false,
            interpretedSyntax: .inlineOnlyPreservingWhitespace,
            failurePolicy: .returnPartiallyParsedIfPossible
        )

        if let attributed = try? AttributedString(markdown: prepared, options: options) {
            return InlineText(attributed: attributed, plain: String(attributed.characters))
        }
        return InlineText(attributed: AttributedString(trimmed), plain: trimmed)
    }

    /// Codespans bleiben unangetastet; im übrigen Text werden Mathe-Abschnitte
    /// zu Codespans und HTML-Entities zu Zeichen.
    static func prepareInline(_ source: String) -> String {
        let characters = Array(source)
        var out = ""
        var plainStart = 0
        var position = 0

        while position < characters.count {
            if characters[position] == "\\", position + 1 < characters.count {
                position += 2
                continue
            }
            guard characters[position] == "`" else {
                position += 1
                continue
            }

            var run = 0
            while position + run < characters.count, characters[position + run] == "`" { run += 1 }

            var scan = position + run
            var close: Int?
            while scan < characters.count {
                guard characters[scan] == "`" else {
                    scan += 1
                    continue
                }
                var inner = 0
                while scan + inner < characters.count, characters[scan + inner] == "`" { inner += 1 }
                if inner == run {
                    close = scan
                    break
                }
                scan += inner
            }

            guard let close else {
                position += run
                continue
            }

            out += transformText(String(characters[plainStart..<position]))
            out += String(characters[position..<(close + run)])
            position = close + run
            plainStart = position
        }

        if plainStart < characters.count {
            out += transformText(String(characters[plainStart...]))
        }
        return out
    }

    /// Mathe wird nicht gesetzt, sondern gerettet — sonst deutet der
    /// Inline-Parser Sternchen und Unterstriche darin um. Abgesetzte Formeln
    /// werden zum Codespan, `$…$` im Fließtext bleibt äußerlich unverändert
    /// und wird nur maskiert.
    static func transformText(_ source: String) -> String {
        var out = ""
        var rest = Substring(source)

        while let match = nextMath(rest) {
            out += decodingEntities(String(rest[rest.startIndex..<match.range.lowerBound]))
            let content = String(rest[match.range])
            out += match.isDisplay ? codeSpan(content) : escapingPunctuation(content)
            rest = rest[match.range.upperBound...]
        }
        out += decodingEntities(String(rest))
        return out
    }

    private static let mathDelimiters: [(open: String, close: String)] = [
        ("$$", "$$"), ("\\[", "\\]"), ("\\(", "\\)")
    ]

    static func nextMath(_ source: Substring) -> (range: Range<Substring.Index>, isDisplay: Bool)? {
        var best: (range: Range<Substring.Index>, isDisplay: Bool)?

        for pair in mathDelimiters {
            guard let open = source.range(of: pair.open),
                  let close = source.range(of: pair.close, range: open.upperBound..<source.endIndex)
            else { continue }
            let candidate = open.lowerBound..<close.upperBound
            if let current = best, current.range.lowerBound <= candidate.lowerBound { continue }
            best = (candidate, true)
        }

        if let single = nextInlineDollar(source) {
            if best == nil || single.lowerBound < best!.range.lowerBound {
                best = (single, false)
            }
        }
        return best
    }

    /// `$…$` nach der üblichen TeX-Regel: kein Leerraum direkt hinter dem
    /// öffnenden und direkt vor dem schließenden Zeichen, kein Zeilenumbruch
    /// dazwischen. Damit bleibt "5 $ und 10 $" unangetastet.
    static func nextInlineDollar(_ source: Substring) -> Range<Substring.Index>? {
        var position = source.startIndex

        while position < source.endIndex {
            guard source[position] == "$" else {
                position = source.index(after: position)
                continue
            }
            let start = source.index(after: position)
            guard start < source.endIndex else { return nil }
            if source[start] == "$" {
                position = source.index(after: start)
                continue
            }
            guard !source[start].isWhitespace else {
                position = start
                continue
            }

            var scan = start
            var previous: Character = "$"
            var closing: Substring.Index?
            while scan < source.endIndex {
                let character = source[scan]
                if character == "\n" { break }
                if character == "$", scan > start, !previous.isWhitespace {
                    closing = scan
                    break
                }
                previous = character
                scan = source.index(after: scan)
            }

            if let closing {
                return position..<source.index(after: closing)
            }
            position = start
        }
        return nil
    }

    /// Jedes ASCII-Satzzeichen maskieren. Der Text sieht danach unverändert
    /// aus, kann aber keine Auszeichnung mehr auslösen.
    static func escapingPunctuation(_ content: String) -> String {
        var out = ""
        out.reserveCapacity(content.count * 2)
        for character in content {
            if let ascii = character.asciiValue, character.isPunctuation || character.isSymbol || ascii == 0x60 {
                out.append("\\")
            }
            out.append(character)
        }
        return out
    }

    static func codeSpan(_ content: String) -> String {
        var longest = 0
        var run = 0
        for character in content {
            if character == "`" {
                run += 1
                longest = max(longest, run)
            } else {
                run = 0
            }
        }
        let fence = String(repeating: "`", count: longest + 1)
        let pad = (content.hasPrefix("`") || content.hasSuffix("`")) ? " " : ""
        return fence + pad + content + pad + fence
    }
}

// MARK: - HTML-Entities

nonisolated extension MarkdownDocument {

    /// `&nbsp;` und Verwandte dürfen nicht als roher Text stehen bleiben.
    /// Zeichen, die Markdown selbst bedeuten, werden nach dem Auflösen
    /// maskiert, damit sie nicht plötzlich als Auszeichnung gelesen werden.
    static func decodingEntities(_ source: String, escapingMarkdown: Bool = true) -> String {
        guard source.contains("&") else { return source }
        let characters = Array(source)
        var out = ""
        var position = 0

        while position < characters.count {
            guard characters[position] == "&" else {
                out.append(characters[position])
                position += 1
                continue
            }

            var scan = position + 1
            var name = ""
            while scan < characters.count, characters[scan] != ";", name.count < 10 {
                name.append(characters[scan])
                scan += 1
            }

            guard scan < characters.count, characters[scan] == ";", !name.isEmpty,
                  let replacement = entityValue(name) else {
                out.append("&")
                position += 1
                continue
            }

            out += escapingMarkdown ? escapedForMarkdown(replacement) : replacement
            position = scan + 1
        }
        return out
    }

    static func escapedForMarkdown(_ value: String) -> String {
        guard value.count == 1, let character = value.first,
              "\\`*_{}[]()#+-.!<>&|~".contains(character) else { return value }
        return "\\" + value
    }

    static func entityValue(_ name: String) -> String? {
        if name.hasPrefix("#") {
            let digits = name.dropFirst()
            let scalarValue: UInt32?
            if digits.hasPrefix("x") || digits.hasPrefix("X") {
                scalarValue = UInt32(digits.dropFirst(), radix: 16)
            } else {
                scalarValue = UInt32(digits)
            }
            guard let value = scalarValue, let scalar = Unicode.Scalar(value) else { return nil }
            return String(Character(scalar))
        }
        return namedEntities[name]
    }

    static let namedEntities: [String: String] = [
        "nbsp": "\u{00A0}", "ensp": "\u{2002}", "emsp": "\u{2003}", "thinsp": "\u{2009}",
        "shy": "\u{00AD}", "zwj": "\u{200D}", "zwnj": "\u{200C}",
        "amp": "&", "lt": "<", "gt": ">", "quot": "\"", "apos": "'",
        "hellip": "…", "mdash": "—", "ndash": "–", "minus": "−",
        "laquo": "«", "raquo": "»", "ldquo": "\u{201C}", "rdquo": "\u{201D}",
        "lsquo": "\u{2018}", "rsquo": "\u{2019}", "bdquo": "\u{201E}", "sbquo": "\u{201A}",
        "times": "×", "divide": "÷", "middot": "·", "bull": "•", "dagger": "†",
        "deg": "°", "plusmn": "±", "sup1": "¹", "sup2": "²", "sup3": "³",
        "frac12": "½", "frac14": "¼", "frac34": "¾", "micro": "µ", "permil": "‰",
        "rarr": "→", "larr": "←", "uarr": "↑", "darr": "↓", "harr": "↔",
        "rArr": "⇒", "lArr": "⇐", "hArr": "⇔",
        "le": "≤", "ge": "≥", "ne": "≠", "asymp": "≈", "equiv": "≡", "prop": "∝",
        "infin": "∞", "sum": "∑", "prod": "∏", "int": "∫", "radic": "√",
        "part": "∂", "nabla": "∇", "isin": "∈", "notin": "∉", "cap": "∩", "cup": "∪",
        "alpha": "α", "beta": "β", "gamma": "γ", "delta": "δ", "epsilon": "ε",
        "zeta": "ζ", "eta": "η", "theta": "θ", "kappa": "κ", "lambda": "λ",
        "mu": "μ", "nu": "ν", "xi": "ξ", "pi": "π", "rho": "ρ", "sigma": "σ",
        "tau": "τ", "phi": "φ", "chi": "χ", "psi": "ψ", "omega": "ω",
        "Gamma": "Γ", "Delta": "Δ", "Theta": "Θ", "Lambda": "Λ", "Xi": "Ξ",
        "Pi": "Π", "Sigma": "Σ", "Phi": "Φ", "Psi": "Ψ", "Omega": "Ω",
        "auml": "ä", "ouml": "ö", "uuml": "ü", "Auml": "Ä", "Ouml": "Ö",
        "Uuml": "Ü", "szlig": "ß", "eacute": "é", "egrave": "è", "agrave": "à",
        "copy": "©", "reg": "®", "trade": "™", "euro": "€", "pound": "£",
        "sect": "§", "para": "¶", "bullet": "•", "checkmark": "✓"
    ]
}

// MARK: - Übersicht

nonisolated extension MarkdownDocument {

    /// Kurzbeschreibung für die Kopfleiste: "9 Abschnitte · 7 Tabellen".
    nonisolated struct Summary: Sendable {
        var headings = 0
        var paragraphs = 0
        var tables = 0
        var lists = 0
        var quotes = 0
        var codeBlocks = 0
        var rules = 0
        var math = 0
    }

    static func summary(of blocks: [Block]) -> Summary {
        var summary = Summary()
        accumulate(blocks, into: &summary)
        return summary
    }

    private static func accumulate(_ blocks: [Block], into summary: inout Summary) {
        for block in blocks {
            switch block.kind {
            case .heading: summary.headings += 1
            case .paragraph: summary.paragraphs += 1
            case .table: summary.tables += 1
            case .rule: summary.rules += 1
            case .code: summary.codeBlocks += 1
            case .math: summary.math += 1
            case .quote(let inner):
                summary.quotes += 1
                accumulate(inner, into: &summary)
            case .list(let list):
                summary.lists += 1
                for item in list.items { accumulate(item.blocks, into: &summary) }
            }
        }
    }
}
