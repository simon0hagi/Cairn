//
//  ModuleManifest.swift
//  Cairn
//
//  Das optionale Manifest `<Modul>/.cairn/module.json`. Es trägt nach, was aus
//  dem Ordner allein nicht ablesbar ist — Klausurtermin, Aufbau der Klausur,
//  händisch korrigierte Rollen. Ein Modul ohne `.cairn/` bleibt vollwertig.
//

import Foundation

nonisolated struct ModuleManifest: Codable, Hashable, Sendable {
    var displayName: String?
    var examTitle: String?
    var examDate: Date?
    var examParts: [ExamPart]
    var roleOverrides: [String: Role]

    init(
        displayName: String? = nil,
        examTitle: String? = nil,
        examDate: Date? = nil,
        examParts: [ExamPart] = [],
        roleOverrides: [String: Role] = [:]
    ) {
        self.displayName = displayName
        self.examTitle = examTitle
        self.examDate = examDate
        self.examParts = examParts
        self.roleOverrides = roleOverrides
    }

    enum CodingKeys: String, CodingKey {
        case displayName, examTitle, examDate, examParts, roleOverrides
    }

    // Jedes Feld einzeln nachsichtig lesen: ein kaputter Klausurtermin soll die
    // Rollenkorrekturen nicht mitreißen.
    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        displayName = try? container.decodeIfPresent(String.self, forKey: .displayName)
        examTitle = try? container.decodeIfPresent(String.self, forKey: .examTitle)
        examDate = try? container.decodeIfPresent(Date.self, forKey: .examDate)
        examParts = (try? container.decode([ExamPart].self, forKey: .examParts)) ?? []

        // Unbekannte Rollennamen werden übergangen, nicht als Fehler gemeldet.
        let rawRoles = (try? container.decode([String: String].self, forKey: .roleOverrides)) ?? [:]
        roleOverrides = rawRoles.compactMapValues(Role.init(rawValue:))
    }

    func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encodeIfPresent(displayName, forKey: .displayName)
        try container.encodeIfPresent(examTitle, forKey: .examTitle)
        try container.encodeIfPresent(examDate, forKey: .examDate)
        if !examParts.isEmpty {
            try container.encode(examParts, forKey: .examParts)
        }
        if !roleOverrides.isEmpty {
            try container.encode(roleOverrides.mapValues(\.rawValue), forKey: .roleOverrides)
        }
    }
}

/// Ein Teil der Klausur — „A: Rechnerarchitekturen (ITIV)", 40 % der Punkte.
nonisolated struct ExamPart: Codable, Hashable, Sendable, Identifiable {
    var id: String
    var name: String
    var weight: Double?

    init(id: String, name: String, weight: Double? = nil) {
        self.id = id
        self.name = name
        self.weight = weight
    }
}

// MARK: - Lesen

nonisolated extension ModuleManifest {
    static let directoryName = ".cairn"
    static let fileName = "module.json"

    static func url(forModuleAt moduleURL: URL) -> URL {
        moduleURL.appending(path: directoryName).appending(path: fileName)
    }

    /// Liest das Manifest, falls vorhanden. Fehlende Datei, kaputtes JSON und
    /// unbekannte Felder ergeben `nil` — nie einen Fehler nach oben.
    static func load(moduleAt moduleURL: URL) -> ModuleManifest? {
        guard let data = try? Data(contentsOf: url(forModuleAt: moduleURL)) else { return nil }
        return try? makeDecoder().decode(ModuleManifest.self, from: data)
    }
}

// MARK: - Codierung

nonisolated extension ModuleManifest {
    static func makeDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .custom { convertKey($0) }
        decoder.dateDecodingStrategy = .custom { try decodeDate($0) }
        return decoder
    }

    static func makeEncoder() -> JSONEncoder {
        let encoder = JSONEncoder()
        // Geschrieben wird in camelCase, weil `roleOverrides` Dateipfade als
        // Schlüssel trägt und `.convertToSnakeCase` die verstümmeln würde.
        encoder.keyEncodingStrategy = .useDefaultKeys
        encoder.dateEncodingStrategy = .custom { try encodeDate($0, $1) }
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        return encoder
    }

    /// Wie `.convertFromSnakeCase`, aber die Schlüssel unterhalb von
    /// `roleOverrides` bleiben unangetastet: das sind modul-relative Pfade, aus
    /// `Tag01_Lernblatt.pdf` würde sonst `tag01Lernblatt.pdf`.
    private static func convertKey(_ path: [any CodingKey]) -> any CodingKey {
        guard let key = path.last else { return ManifestKey("") }
        if path.count >= 2 {
            let parent = path[path.count - 2].stringValue
            if parent == CodingKeys.roleOverrides.stringValue || parent == "role_overrides" {
                return key
            }
        }
        return ManifestKey(camelCased(key.stringValue))
    }

    private static func camelCased(_ key: String) -> String {
        guard key.contains("_") else { return key }
        let parts = key.split(separator: "_")
        guard let head = parts.first else { return key }
        return parts.dropFirst().reduce(String(head)) { partial, part in
            partial + part.prefix(1).uppercased() + part.dropFirst()
        }
    }

    private static func decodeDate(_ decoder: any Decoder) throws -> Date {
        let text = try decoder.singleValueContainer().decode(String.self)
        guard let date = parseDate(text) else {
            throw DecodingError.dataCorruptedError(
                in: try decoder.singleValueContainer(),
                debugDescription: "Kein ISO-8601-Datum: \(text)"
            )
        }
        return date
    }

    private static func encodeDate(_ date: Date, _ encoder: any Encoder) throws {
        let formatter = ISO8601DateFormatter()
        formatter.timeZone = .current
        formatter.formatOptions = [.withFullDate]
        var container = encoder.singleValueContainer()
        try container.encode(formatter.string(from: date))
    }

    /// Geschrieben wird das reine Datum (`2026-02-15`), gelesen wird auch ein
    /// vollständiger Zeitstempel. Ein reines Datum meint lokale Mitternacht —
    /// sonst würde die Klausur je nach Zeitzone einen Tag verrutschen.
    static func parseDate(_ text: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        if let date = formatter.date(from: text) { return date }

        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: text) { return date }

        formatter.timeZone = .current
        formatter.formatOptions = [.withFullDate]
        return formatter.date(from: text)
    }
}

private struct ManifestKey: CodingKey {
    var stringValue: String
    var intValue: Int?

    init(_ stringValue: String) {
        self.stringValue = stringValue
        self.intValue = nil
    }

    init?(stringValue: String) { self.init(stringValue) }

    init?(intValue: Int) {
        self.stringValue = String(intValue)
        self.intValue = intValue
    }
}
