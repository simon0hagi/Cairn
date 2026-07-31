//
//  FacetParser.swift
//  Cairn
//
//  Zerlegt einen Dateinamen in Stamm, Facette und Version. Der Stamm ist das,
//  was Aufgabe, Lösung, Korrektur und Quelle gemeinsam haben.
//

import Foundation

nonisolated struct ParsedName: Hashable, Sendable {
    /// Stamm ohne Facetten-Suffix und ohne Version.
    var stem: String
    /// Basisname ohne Version, aber mit Facetten-Suffix — der Rückfall, wenn
    /// zum Stamm kein primäres Blatt existiert.
    var fullStem: String
    var kind: FacetKind
    var version: String?
    /// Wahr, wenn `stem` durch Abschneiden eines Suffixes entstanden ist.
    var trimmedSuffix: Bool
}

nonisolated enum FacetParser: Sendable {

    /// Suffixe in Vergleichsform (`Lösungen` und `Loesungen` ergeben denselben Schlüssel).
    static let suffixKinds: [String: FacetKind] = [
        "loesung": .solution, "loesungen": .solution,
        "musterloesung": .solution, "musterloesungen": .solution,
        "solution": .solution, "solutions": .solution,
        "korrektur": .correction, "korrekturen": .correction,
        "erklaerung": .explanation, "erklaerungen": .explanation,
        "anschrieb": .annotated, "anschriebe": .annotated, "annotated": .annotated,
        // Diese Suffixe benennen nur das Blatt selbst und fallen beim Stamm weg.
        "handout": .primary, "aufgabe": .primary, "aufgaben": .primary, "angabe": .primary
    ]

    static func parse(fileName: String, inSourceFolder: Bool) -> ParsedName {
        let base = (fileName as NSString).deletingPathExtension.trimmingCharacters(in: .whitespaces)
        let ext = (fileName as NSString).pathExtension.lowercased()

        var working = base
        var version: String?

        if let split = splittingParenthesisedVersion(working) {
            version = split.version
            working = split.rest
        }
        while let split = splittingVersionToken(working) {
            version = version ?? split.version
            working = split.rest
        }
        let fullStem = working

        var kind: FacetKind = .primary
        var trimmed = false
        if let split = splittingFacetToken(working) {
            kind = split.kind
            working = split.rest
            trimmed = true
            // `foo_v1_Loesungen` — hinter dem Suffix kann noch eine Version stecken.
            while let inner = splittingVersionToken(working) {
                version = version ?? inner.version
                working = inner.rest
            }
        }

        if inSourceFolder, ext == "tex" { kind = .source }

        return ParsedName(stem: working, fullStem: fullStem, kind: kind,
                          version: version, trimmedSuffix: trimmed)
    }

    // MARK: - Zerlegung

    /// Letztes durch `_` oder `-` abgetrenntes Stück; nil, wenn dann nichts übrig bliebe.
    private static func splittingLastToken(_ text: String) -> (token: String, rest: String)? {
        guard let index = text.lastIndex(where: { $0 == "_" || $0 == "-" }),
              index != text.startIndex,
              index != text.index(before: text.endIndex) else { return nil }
        return (String(text[text.index(after: index)...]), String(text[..<index]))
    }

    private static func splittingFacetToken(_ text: String) -> (kind: FacetKind, rest: String)? {
        guard let split = splittingLastToken(text),
              let kind = suffixKinds[GermanText.normalized(split.token)] else { return nil }
        return (kind, split.rest)
    }

    /// `_v1.1`, `-v2` — der Buchstabe `v` ist Pflicht, damit `Probeklausur_02` heil bleibt.
    private static func splittingVersionToken(_ text: String) -> (version: String, rest: String)? {
        guard let split = splittingLastToken(text) else { return nil }
        let token = GermanText.normalized(split.token)
        guard token.hasPrefix("v") else { return nil }
        let digits = token.dropFirst()
        guard let first = digits.first, first.isNumber,
              digits.allSatisfy({ $0.isNumber || $0 == "." }) else { return nil }
        return (String(digits), split.rest)
    }

    /// ` (1)` am Ende, wie es Downloads anhängen.
    private static func splittingParenthesisedVersion(_ text: String) -> (version: String, rest: String)? {
        guard text.hasSuffix(")"),
              let open = text.lastIndex(of: "(") else { return nil }
        let digits = text[text.index(after: open)..<text.index(before: text.endIndex)]
        guard !digits.isEmpty, digits.allSatisfy(\.isNumber) else { return nil }
        let rest = text[..<open].trimmingCharacters(in: .whitespaces)
        guard !rest.isEmpty else { return nil }
        return (String(digits), rest)
    }
}
