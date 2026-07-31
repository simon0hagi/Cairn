//
//  StudyDocument.swift
//  Cairn
//
//  Ein Dokument im Sinne der App: ein Lerngegenstand mit mehreren Facetten.
//  `Tag01_Lernblatt.pdf` + `Tag01_Lernblatt_Loesungen.pdf` + `quelle/Tag01_Lernblatt.tex`
//  sind ein Dokument, nicht drei.
//

import Foundation

nonisolated struct StudyDocument: Identifiable, Hashable, Sendable {
    /// Stabiler Schlüssel: modul-relativer Pfad des Stamms ohne Facetten-Suffix.
    var id: String
    /// Menschenlesbarer Titel, aus dem Dateinamen abgeleitet.
    var title: String
    var role: Role
    var facets: [Facet]

    /// Die Facette, die beim Öffnen zuerst gezeigt wird.
    var primary: Facet? {
        facets.first { $0.kind == .primary } ?? facets.sorted { $0.kind < $1.kind }.first
    }

    func facet(_ kind: FacetKind) -> Facet? {
        facets.first { $0.kind == kind }
    }

    var hasSolution: Bool { facet(.solution) != nil }

    /// Wahr, wenn `quelle/*.tex` neuer ist als das gebaute PDF — dann ist das PDF veraltet.
    var isStale: Bool {
        guard let source = facet(.source), let primary else { return false }
        guard source.url != primary.url else { return false }
        return source.modifiedAt > primary.modifiedAt.addingTimeInterval(1)
    }

    var byteSize: Int64 { facets.reduce(0) { $0 + $1.byteSize } }
    var modifiedAt: Date { facets.map(\.modifiedAt).max() ?? .distantPast }
}

/// Eine Gruppe fasst Dokumente zusammen, die im selben Unterordner liegen —
/// ein Lerntag, eine Vorlesungsreihe, ein Probeklausursatz.
nonisolated struct DocumentGroup: Identifiable, Hashable, Sendable {
    /// Modul-relativer Pfad des Gruppenordners; "" für Dokumente direkt in der Rolle.
    var id: String
    var title: String
    var subtitle: String?
    var documents: [StudyDocument]

    var isFlat: Bool { id.isEmpty }
}

/// Alle Gruppen einer Rolle.
nonisolated struct RoleSection: Identifiable, Hashable, Sendable {
    var role: Role
    var groups: [DocumentGroup]

    var id: Role { role }
    var documentCount: Int { groups.reduce(0) { $0 + $1.documents.count } }
    var fileCount: Int {
        groups.reduce(0) { $0 + $1.documents.reduce(0) { $0 + $1.facets.count } }
    }
}
