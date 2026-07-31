//
//  ModuleScanner.swift
//  Cairn
//
//  Liest einen Modulordner und baut daraus die Sicht, die die App zeigt.
//  Der Scanner schreibt nie — der Ordner bleibt die Wahrheit.
//

import Foundation

nonisolated enum ScanError: Error, LocalizedError {
    case unreadable(URL)

    var errorDescription: String? {
        switch self {
        case .unreadable(let url):
            return "Der Ordner „\(url.lastPathComponent)“ ließ sich nicht lesen."
        }
    }
}

nonisolated enum ModuleScanner {

    /// Scannt einen Modulordner. Wirft nur, wenn der Ordner nicht lesbar ist.
    static func scan(moduleURL: URL) throws -> StudyModule {
        let root = moduleURL.standardizedFileURL
        let files = try collect(root: root)
        let entries = files.map(Entry.init(file:))

        // Ein Eimer je Rolle und Sachordner: nur darin dürfen Facetten verschmelzen.
        var buckets: [BucketKey: [Entry]] = [:]
        for entry in entries {
            buckets[BucketKey(role: entry.role, directory: entry.directory), default: []].append(entry)
        }

        var documentsByRole: [Role: [(groupPath: String, document: StudyDocument)]] = [:]
        for (key, bucket) in buckets {
            for document in documents(in: bucket, key: key) {
                documentsByRole[key.role, default: []].append((groupPath(for: key.directory), document))
            }
        }

        let sections = documentsByRole
            .map { role, items in section(role: role, items: items) }
            .sorted { $0.role.sortOrder < $1.role.sortOrder }

        let materialFileCount = sections.filter { $0.role.isMaterial }.reduce(0) { $0 + $1.fileCount }

        return StudyModule(
            url: root,
            name: root.lastPathComponent,
            sections: sections,
            scannedAt: Date(),
            materialFileCount: materialFileCount,
            fileCount: files.count,
            byteSize: files.reduce(0) { $0 + $1.byteSize }
        )
    }

    // MARK: - Dokumente

    private struct BucketKey: Hashable {
        var role: Role
        /// Modulrelativer Ordnerpfad, `quelle/` bereits abgestreift.
        var directory: String
    }

    private struct Entry {
        var file: RawFile
        var role: Role
        var directory: String
        var parsed: ParsedName

        init(file: RawFile) {
            let inSource = file.directoryComponents.last.map(RoleClassifier.isSourceFolder) ?? false
            var components = file.directoryComponents
            if inSource { components.removeLast() }

            self.file = file
            self.role = RoleClassifier.role(fileName: file.name, directoryComponents: file.directoryComponents)
            self.directory = components.joined(separator: "/")
            self.parsed = FacetParser.parse(fileName: file.name, inSourceFolder: inSource)
        }

        var facet: Facet {
            Facet(url: file.url, kind: parsed.kind, byteSize: file.byteSize,
                  modifiedAt: file.modifiedAt, version: parsed.version)
        }
    }

    private static func documents(in bucket: [Entry], key: BucketKey) -> [StudyDocument] {
        // Ein Suffix darf nur abgeschnitten werden, wenn zum Stamm auch ein
        // primäres Blatt existiert. Sonst bliebe `Tag04_Erklaerungen` als "Tag04"
        // stehen, obwohl es kein `Tag04.pdf` gibt.
        let anchors = Set(bucket.filter { $0.parsed.kind == .primary }.map(\.parsed.stem))

        var byStem: [String: [Entry]] = [:]
        for entry in bucket {
            let stem = entry.parsed.trimmedSuffix && !anchors.contains(entry.parsed.stem)
                ? entry.parsed.fullStem
                : entry.parsed.stem
            byStem[stem, default: []].append(entry)
        }

        let groupDirectory = groupPath(for: key.directory).isEmpty
            ? nil
            : key.directory.split(separator: "/").last.map(String.init)

        return byStem.map { stem, entries in
            let facets = entries
                .sorted { lhs, rhs in
                    if lhs.parsed.kind != rhs.parsed.kind { return lhs.parsed.kind < rhs.parsed.kind }
                    // Die Facette, deren Name genau dem Stamm entspricht, führt —
                    // `facet(.source)` soll die Quelle des primären PDFs liefern.
                    let lhsExact = lhs.parsed.fullStem == stem
                    let rhsExact = rhs.parsed.fullStem == stem
                    if lhsExact != rhsExact { return lhsExact }
                    return lhs.file.name.localizedStandardCompare(rhs.file.name) == .orderedAscending
                }
                .map { entry -> Facet in
                    var facet = entry.facet
                    facet.label = sourceLabel(fullStem: entry.parsed.fullStem, stem: stem, kind: facet.kind)
                    return facet
                }

            return StudyDocument(
                id: key.directory.isEmpty ? stem : "\(key.directory)/\(stem)",
                title: TitleFormatter.documentTitle(stem: stem, groupDirectoryName: groupDirectory),
                role: key.role,
                facets: facets
            )
        }
    }

    /// Ein Dokument kann mehrere Quellen tragen: `Tag01_Lernblatt.tex` und
    /// `Tag01_Lernblatt_Loesungen.tex` hängen beide am selben Blatt. Zwei Chips
    /// mit derselben Aufschrift wären unbrauchbar, deshalb trägt die zweite
    /// Quelle nach, wozu sie gehört.
    private static func sourceLabel(fullStem: String, stem: String, kind: FacetKind) -> String? {
        guard kind == .source, fullStem != stem, fullStem.hasPrefix(stem) else { return nil }
        let suffix = fullStem.dropFirst(stem.count)
            .trimmingCharacters(in: CharacterSet(charactersIn: "_- "))
        guard let owner = FacetParser.suffixKinds[GermanText.normalized(suffix)] else { return nil }
        return "\(kind.displayName) (\(owner.displayName))"
    }

    private static func section(role: Role, items: [(groupPath: String, document: StudyDocument)]) -> RoleSection {
        var byGroup: [String: [StudyDocument]] = [:]
        for item in items { byGroup[item.groupPath, default: []].append(item.document) }

        let groups = byGroup.map { path, documents -> DocumentGroup in
            let folder = path.split(separator: "/").last.map(String.init)
            return DocumentGroup(
                id: path,
                title: folder.map(TitleFormatter.groupTitle(directoryName:)) ?? "",
                subtitle: folder.flatMap(TitleFormatter.groupSubtitle(directoryName:)),
                documents: disambiguated(documents).sorted(by: precedes)
            )
        }
        .sorted { lhs, rhs in
            if lhs.isFlat != rhs.isFlat { return lhs.isFlat }
            return lhs.title.localizedStandardCompare(rhs.title) == .orderedAscending
        }

        return RoleSection(role: role, groups: groups)
    }

    /// Zwei `build.sh` aus verschiedenen Ordnern landen in derselben flachen
    /// Gruppe — dann trägt der Titel den Ordner mit, sonst stünde er doppelt da.
    private static func disambiguated(_ documents: [StudyDocument]) -> [StudyDocument] {
        var occurrences: [String: Int] = [:]
        for document in documents { occurrences[document.title, default: 0] += 1 }
        guard occurrences.values.contains(where: { $0 > 1 }) else { return documents }

        return documents.map { document in
            guard occurrences[document.title, default: 0] > 1,
                  let folder = document.id.split(separator: "/").dropLast().last
            else { return document }
            var labelled = document
            labelled.title += " (\(TitleFormatter.groupTitle(directoryName: String(folder))))"
            return labelled
        }
    }

    private static func precedes(_ lhs: StudyDocument, _ rhs: StudyDocument) -> Bool {
        switch lhs.title.localizedStandardCompare(rhs.title) {
        case .orderedAscending:  return true
        case .orderedDescending: return false
        case .orderedSame:       return lhs.id < rhs.id
        }
    }

    /// Erst ab der zweiten Ebene entsteht eine Gruppe; direkt in der Rollenebene
    /// liegende Dokumente teilen sich die flache Gruppe mit leerer `id`.
    private static func groupPath(for directory: String) -> String {
        directory.split(separator: "/").count >= 2 ? directory : ""
    }

    // MARK: - Dateien einsammeln

    private struct RawFile {
        var url: URL
        /// Modulrelative Ordnernamen, äußerster zuerst.
        var directoryComponents: [String]
        var name: String
        var byteSize: Int64
        var modifiedAt: Date
    }

    private static let resourceKeys: Set<URLResourceKey> = [
        .isDirectoryKey, .isSymbolicLinkKey, .fileSizeKey, .contentModificationDateKey
    ]

    private static func collect(root: URL) throws -> [RawFile] {
        var files: [RawFile] = []

        func walk(_ directory: URL, _ components: [String], isRoot: Bool) throws {
            let entries: [URL]
            do {
                entries = try FileManager.default.contentsOfDirectory(
                    at: directory,
                    includingPropertiesForKeys: Array(resourceKeys),
                    options: []
                )
            } catch {
                if isRoot { throw ScanError.unreadable(directory) }
                return   // Ein unlesbarer Unterordner darf den Scan nicht kippen.
            }

            for entry in entries {
                let name = entry.lastPathComponent
                let values = try? entry.resourceValues(forKeys: resourceKeys)
                if values?.isSymbolicLink == true { continue }

                if values?.isDirectory ?? entry.hasDirectoryPath {
                    guard !IgnoreRules.ignoresDirectory(named: name) else { continue }
                    try walk(entry, components + [name], isRoot: false)
                } else {
                    guard !IgnoreRules.ignoresFile(named: name) else { continue }
                    files.append(RawFile(
                        url: entry,
                        directoryComponents: components,
                        name: name,
                        byteSize: Int64(values?.fileSize ?? 0),
                        modifiedAt: values?.contentModificationDate ?? .distantPast
                    ))
                }
            }
        }

        try walk(root, [], isRoot: true)
        return files
    }
}

nonisolated extension ModuleScanner {

    /// Grobe Kennzahlen ohne vollständigen Scan — für die Bibliothekskarten.
    static func quickStats(moduleURL: URL) -> (fileCount: Int, byteSize: Int64) {
        var count = 0
        var bytes: Int64 = 0
        let keys: Set<URLResourceKey> = [.isDirectoryKey, .isSymbolicLinkKey, .fileSizeKey]

        func walk(_ directory: URL) {
            guard let entries = try? FileManager.default.contentsOfDirectory(
                at: directory,
                includingPropertiesForKeys: Array(keys),
                options: []
            ) else { return }

            for entry in entries {
                let name = entry.lastPathComponent
                let values = try? entry.resourceValues(forKeys: keys)
                if values?.isSymbolicLink == true { continue }

                if values?.isDirectory ?? entry.hasDirectoryPath {
                    guard !IgnoreRules.ignoresDirectory(named: name) else { continue }
                    walk(entry)
                } else {
                    guard !IgnoreRules.ignoresFile(named: name) else { continue }
                    count += 1
                    bytes += Int64(values?.fileSize ?? 0)
                }
            }
        }

        walk(moduleURL.standardizedFileURL)
        return (count, bytes)
    }
}
