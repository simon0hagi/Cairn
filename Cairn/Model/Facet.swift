//
//  Facet.swift
//  Cairn
//
//  Eine Facette ist eine einzelne Datei. Mehrere Facetten bilden zusammen ein
//  StudyDocument — Aufgabe, Lösung, Korrektur und Quelle gehören zusammen und
//  sollen nicht als vier gleichwertige Zeilen erscheinen.
//

import Foundation

nonisolated enum FacetKind: String, Codable, CaseIterable, Sendable, Comparable {
    case primary      // Lernblatt, Aufgabenblatt, Handout — das, was man zuerst öffnet
    case solution     // _Loesungen / _loesung
    case correction   // _Korrektur
    case explanation  // _Erklaerungen
    case annotated    // -Anschriebe — mitgeschriebene Fassung derselben Vorlesung
    case source       // quelle/*.tex — Quelle des primären PDFs

    var displayName: String {
        switch self {
        case .primary:     return "Blatt"
        case .solution:    return "Lösungen"
        case .correction:  return "Korrektur"
        case .explanation: return "Erklärungen"
        case .annotated:   return "Anschriebe"
        case .source:      return "Quelle"
        }
    }

    var symbolName: String {
        switch self {
        case .primary:     return "doc.text"
        case .solution:    return "checkmark.seal"
        case .correction:  return "pencil.line"
        case .explanation: return "text.book.closed"
        case .annotated:   return "hand.draw"
        case .source:      return "chevron.left.forwardslash.chevron.right"
        }
    }

    /// Facetten, die man vor dem Rechnen nicht sehen sollte.
    var isSpoiler: Bool {
        self == .solution || self == .correction
    }

    var sortOrder: Int {
        switch self {
        case .primary:     return 0
        case .annotated:   return 1
        case .solution:    return 2
        case .explanation: return 3
        case .correction:  return 4
        case .source:      return 5
        }
    }

    static func < (lhs: FacetKind, rhs: FacetKind) -> Bool {
        lhs.sortOrder < rhs.sortOrder
    }
}

nonisolated struct Facet: Identifiable, Hashable, Sendable {
    var url: URL
    var kind: FacetKind
    var byteSize: Int64
    var modifiedAt: Date
    /// Aus dem Dateinamen gelesene Version, z. B. "1.2" aus `uebung01_aufgabe_v1.1.pdf`
    /// oder "1" aus `IV_U1 (1).pdf`. Nil, wenn der Name keine Version trägt.
    var version: String?
    /// Abweichende Beschriftung, wenn `kind.displayName` mehrdeutig wäre — ein
    /// Lernblatt hat zwei `.source`-Facetten (die eigene und die der Lösungen).
    var label: String?

    var id: URL { url }

    /// Beschriftung in Chips und im Facetten-Umschalter.
    var displayLabel: String { label ?? kind.displayName }
    var fileName: String { url.lastPathComponent }
    var fileExtension: String { url.pathExtension.lowercased() }

    var isPDF: Bool { fileExtension == "pdf" }
    var isNotebook: Bool { fileExtension == "ipynb" }
    var isMarkdown: Bool { ["md", "markdown"].contains(fileExtension) }
    var isText: Bool { ["tex", "md", "markdown", "txt", "sty", "csv", "py", "sh", "json"].contains(fileExtension) }
}
