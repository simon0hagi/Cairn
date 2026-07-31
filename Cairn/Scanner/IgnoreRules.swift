//
//  IgnoreRules.swift
//  Cairn
//
//  Was nie im Baum auftauchen darf: LaTeX-Bauschutt, Versionsverwaltung,
//  Systemablagen. Die Regeln greifen vor jeder anderen Einordnung.
//

import Foundation

nonisolated enum IgnoreRules: Sendable {

    /// Endungen, die beim LaTeX-Lauf entstehen und beim nächsten Lauf neu geschrieben werden.
    static let artifactExtensions: Set<String> = [
        "aux", "log", "out", "fls", "fdb_latexmk",
        "toc", "lof", "lot", "nav", "snm", "vrb",
        "bbl", "blg", "idx", "ilg", "ind", "brf",
        "xdv", "bcf"
    ]

    /// Mehrteilige Endungen, die `pathExtension` nicht sauber trennt.
    static let artifactSuffixes: [String] = [
        ".synctex.gz", ".synctex", ".synctex(busy)", ".run.xml", "-blx.bib"
    ]

    /// Ordner, in die gar nicht erst hineingelesen wird.
    static let ignoredDirectoryNames: Set<String> = [
        ".git", ".github", ".claude", ".cairn",
        "__pycache__", ".ipynb_checkpoints", ".Trash"
    ]

    static let ignoredFileNames: Set<String> = [
        ".DS_Store", ".gitignore", ".gitattributes", ".gitmodules",
        ".localized", "Thumbs.db", "desktop.ini", "Icon\r"
    ]

    static func ignoresDirectory(named name: String) -> Bool {
        if ignoredDirectoryNames.contains(name) { return true }
        // Verstecktes ist nie Lernstoff.
        return name.hasPrefix(".")
    }

    static func ignoresFile(named name: String) -> Bool {
        if name.hasPrefix(".") { return true }
        if ignoredFileNames.contains(name) { return true }

        let lowered = name.lowercased()
        if artifactSuffixes.contains(where: { lowered.hasSuffix($0) }) { return true }

        let ext = (name as NSString).pathExtension.lowercased()
        return artifactExtensions.contains(ext)
    }
}
