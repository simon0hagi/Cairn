//
//  TitleFormatter.swift
//  Cairn
//
//  Aus Dateinamen werden Überschriften. Die Regeln sind bewusst zurückhaltend:
//  lesbar schlägt clever, im Zweifel bleibt der Name so, wie er dasteht.
//

import Foundation

/// Vergleichsform und Rück-Transliteration deutscher Umlaute.
nonisolated enum GermanText: Sendable {

    /// Kleingeschrieben, Umlaute als `ae`/`oe`/`ue`, ohne Diakritika.
    /// `Übung` und `Uebung` ergeben denselben Schlüssel.
    static func normalized(_ text: String) -> String {
        var out = text.precomposedStringWithCanonicalMapping.lowercased()
        for (umlaut, plain) in [("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")] {
            out = out.replacingOccurrences(of: umlaut, with: plain)
        }
        return out.folding(options: .diacriticInsensitive, locale: nil)
    }

    /// Nur Fragmente, bei denen die Rückübersetzung eindeutig ist. Die Reihenfolge
    /// zählt: `uebung` muss vor `ueber` greifen.
    private static let umlautFragments: [(plain: String, umlaut: String)] = [
        ("uebung", "übung"),
        ("loesung", "lösung"),
        ("pruefung", "prüfung"),
        ("erklaerung", "erklärung"),
        ("einfuehrung", "einführung"),
        ("fuehrung", "führung"),
        ("naeherung", "näherung"),
        ("zusaetz", "zusätz"),
        ("schaetz", "schätz"),
        ("zaehl", "zähl"),
        ("groesse", "größe"),
        ("moeglich", "möglich"),
        ("uebertrag", "übertrag"),
        ("uebersicht", "übersicht"),
        ("ueber", "über"),
        ("aequivalen", "äquivalen"),
        ("kanaele", "kanäle"),
        ("taet", "tät")          // Stationaritaet, Ergodizitaet, Entwurfsqualitaet
    ]

    static func restoringUmlauts(_ text: String) -> String {
        umlautFragments.reduce(text) { partial, fragment in
            replacingPreservingCase(in: partial, plain: fragment.plain, umlaut: fragment.umlaut)
        }
    }

    private static func replacingPreservingCase(in text: String, plain: String, umlaut: String) -> String {
        var result = ""
        var rest = Substring(text)
        while let range = rest.range(of: plain, options: .caseInsensitive) {
            result += rest[rest.startIndex..<range.lowerBound]
            if rest[range].first?.isUppercase == true {
                result += umlaut.prefix(1).uppercased() + umlaut.dropFirst()
            } else {
                result += umlaut
            }
            rest = rest[range.upperBound...]
        }
        return result + rest
    }
}

nonisolated enum TitleFormatter: Sendable {

    // MARK: - Öffentlich

    /// Titel eines Dokuments. `groupDirectoryName` unterdrückt Wiederholungen:
    /// in der Gruppe "Tag 01" heißt `Tag01_Zusatzaufgaben` nur noch "Zusatzaufgaben".
    static func documentTitle(stem: String, groupDirectoryName: String? = nil) -> String {
        var name = stem
        if let group = groupDirectoryName, studyDay(group) != nil,
           let day = studyDay(name), !day.rest.isEmpty {
            name = day.rest
        }
        return headline(name)
    }

    static func groupTitle(directoryName: String) -> String {
        if let day = studyDay(directoryName) { return day.label }
        return headline(directoryName)
    }

    static func groupSubtitle(directoryName: String) -> String? {
        guard let day = studyDay(directoryName), !day.rest.isEmpty else { return nil }
        return topicList(day.rest)
    }

    /// `Tag01_Korrelation_...` → ("Tag 01", "Korrelation_...").
    static func studyDay(_ name: String) -> (label: String, rest: String)? {
        guard GermanText.normalized(name).hasPrefix("tag") else { return nil }
        let afterTag = name.dropFirst(3)
        let digits = afterTag.prefix(while: \.isNumber)
        guard !digits.isEmpty else { return nil }
        var rest = afterTag.dropFirst(digits.count)
        if let first = rest.first, first == "_" || first == "-" || first == " " {
            rest = rest.dropFirst()
        }
        return ("Tag \(digits)", String(rest))
    }

    // MARK: - Bausteine

    private static let acronyms: [String: String] = [
        "iv": "IV", "itiv": "ITIV", "iiit": "IIIT",
        "alu": "ALU", "ki": "KI", "ml": "ML", "ai": "AI", "mlp": "MLP",
        "lds": "LDS", "lti": "LTI", "riscv": "RISC-V", "lcleiter": "LC-Leiter",
        "cpu": "CPU", "gpu": "GPU", "onnx": "ONNX", "mnist": "MNIST",
        "fft": "FFT", "dft": "DFT", "fir": "FIR", "iir": "IIR",
        "adc": "ADC", "dac": "DAC", "pytorch": "PyTorch", "numpy": "NumPy",
        "pdf": "PDF", "sram": "SRAM", "dram": "DRAM", "fpga": "FPGA"
    ]

    private static let smallWords: Set<String> = [
        "to", "of", "and", "or", "vs", "the",
        "aus", "und", "der", "die", "das", "von", "zu", "im", "in", "mit", "fuer"
    ]

    /// Wörter, die zum folgenden Substantiv gehören und keine eigene Aufzählungsspalte sind.
    private static let adjectives: Set<String> = [
        "analoger", "analoge", "analoges", "analogen",
        "digitaler", "digitale", "digitales", "digitalen",
        "linearer", "lineare", "stochastischer", "stochastische",
        "komplexer", "allgemeiner", "zeitdiskreter", "zeitkontinuierlicher"
    ]

    /// Tokens, ab denen ein Name erst interessant wird — alles davor ist Modulballast.
    private static let roleWords: Set<String> = [
        "vorlesung", "vorlesungen", "uebung", "uebungen",
        "praktikum", "workshop", "klausur", "probeklausur", "skript"
    ]

    private static let languageTags: Set<String> = ["de", "en", "ger", "eng"]

    private static func headline(_ raw: String) -> String {
        let name = raw.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty else { return name }
        // Enthält der Name schon Leerzeichen, ist er von Hand geschrieben und bleibt so.
        if name.contains(" ") { return GermanText.restoringUmlauts(name) }

        var tokens = split(name)
        if tokens.count > 1, languageTags.contains(GermanText.normalized(tokens[tokens.count - 1])) {
            tokens.removeLast()
        }
        if let start = tokens.indices.last(where: { $0 > 0 && roleWords.contains(GermanText.normalized(tokens[$0])) }) {
            tokens.removeFirst(start)
        }
        guard !tokens.isEmpty else { return GermanText.restoringUmlauts(name) }

        let words = tokens.enumerated().map { word($1, isFirst: $0 == 0) }
        // Führende Ordnungszahl absetzen: `11_pytorch_linear_de` → "11 · PyTorch Linear"
        if words.count > 1, tokens[0].allSatisfy(\.isNumber) {
            return words[0] + " · " + words.dropFirst().joined(separator: " ")
        }
        return words.joined(separator: " ")
    }

    private static func topicList(_ raw: String) -> String {
        let tokens = split(raw)
        var units: [String] = []
        var index = 0
        while index < tokens.count {
            var unit = word(tokens[index], isFirst: units.isEmpty)
            while adjectives.contains(GermanText.normalized(tokens[index])), index + 1 < tokens.count {
                index += 1
                unit += " " + word(tokens[index], isFirst: false)
            }
            units.append(unit)
            index += 1
        }
        return units.joined(separator: ", ")
    }

    private static func split(_ name: String) -> [String] {
        name.split(whereSeparator: { $0 == "_" || $0 == "-" }).map(String.init)
    }

    private static func word(_ token: String, isFirst: Bool) -> String {
        let key = GermanText.normalized(token)
        if let acronym = acronyms[key] { return acronym }
        if !isFirst, smallWords.contains(key) { return key }

        var text = token
        if text == text.lowercased() {
            text = text.prefix(1).uppercased() + text.dropFirst()
        }
        return GermanText.restoringUmlauts(splittingTrailingNumber(text))
    }

    /// `uebung01` → "Uebung 01", aber `U1` und `VL1` bleiben zusammen.
    private static func splittingTrailingNumber(_ text: String) -> String {
        let digitCount = text.reversed().prefix(while: \.isNumber).count
        guard digitCount > 0 else { return text }
        let letters = text.dropLast(digitCount)
        guard letters.count >= 3, letters.allSatisfy(\.isLetter) else { return text }
        return letters + " " + text.suffix(digitCount)
    }
}
