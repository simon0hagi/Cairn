//
//  StudyModule.swift
//  Cairn
//
//  Ein Lernmodul ist ein Ordner. Der Ordner ist die Wahrheit — Cairn hält
//  ausschließlich eine gelesene Sicht darauf.
//

import Foundation

nonisolated struct StudyModule: Identifiable, Hashable, Sendable {
    var url: URL
    var name: String
    var sections: [RoleSection]
    var scannedAt: Date

    /// Dateien, die tatsächlich Lernstoff sind (ohne Build-Artefakte und Werkzeuge).
    var materialFileCount: Int
    /// Alle nicht ignorierten Dateien.
    var fileCount: Int
    var byteSize: Int64

    var id: URL { url }

    var allDocuments: [StudyDocument] {
        sections.flatMap { $0.groups.flatMap(\.documents) }
    }

    func section(_ role: Role) -> RoleSection? {
        sections.first { $0.role == role }
    }

    /// Wahr, wenn das Modul der Lernkonvention folgt (Lerntage oder Probeklausuren vorhanden).
    var followsConvention: Bool {
        section(.studyday) != nil || section(.mockexam) != nil
    }

    var staleDocuments: [StudyDocument] {
        allDocuments.filter(\.isStale)
    }
}
