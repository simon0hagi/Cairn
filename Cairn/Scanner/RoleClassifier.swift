//
//  RoleClassifier.swift
//  Cairn
//
//  Ordnernamen sind nur Defaults. Der Klassifikator prüft erst die Datei selbst
//  und dann den Pfad von innen nach außen — `Prüfungsvorbereitung/` ist ein
//  Behälter, die Rolle tragen seine Kinder.
//

import Foundation

nonisolated enum RoleClassifier: Sendable {

    /// `directoryComponents` sind die modulrelativen Ordnernamen, äußerster zuerst.
    static func role(fileName: String, directoryComponents: [String]) -> Role {
        if let role = fileRole(fileName) { return role }
        for name in directoryComponents.reversed() {
            if let role = directoryRole(name) { return role }
        }
        return .other
    }

    static func isStudyDayFolder(_ name: String) -> Bool {
        TitleFormatter.studyDay(name) != nil
    }

    /// Ordner, dessen `.tex` als Quelle des gebauten PDFs gilt.
    static func isSourceFolder(_ name: String) -> Bool {
        ["quelle", "source", "sources", "src", "tex"].contains(GermanText.normalized(name))
    }

    // MARK: - Datei

    private static func fileRole(_ fileName: String) -> Role? {
        let ext = (fileName as NSString).pathExtension.lowercased()
        let key = GermanText.normalized(fileName)

        if ext == "ipynb" { return .notebook }
        if ext == "csv", key.contains("anki") { return .flashcards }
        if ext == "sty" || ext == "cls" { return .toolchain }

        switch key {
        case "claude.md", "lernstrategie.md":
            return .doctrine
        case "lernfortschritt.md":
            return .journal
        case "build.sh", "run.sh", "check_layout.py", "cleanup.py", "preamble.tex", "makefile":
            return .toolchain
        default:
            return nil
        }
    }

    // MARK: - Ordner

    private static func directoryRole(_ name: String) -> Role? {
        let key = GermanText.normalized(name)

        if isStudyDayFolder(name) { return .studyday }
        if key.hasPrefix("probeklausur") || key.hasPrefix("altklausur") || key.hasPrefix("klausur") {
            return .mockexam
        }
        if key == "vorlesung" || key == "vorlesungen" || key.hasPrefix("skript") || key.hasPrefix("vl") {
            return .lecture
        }
        if key.hasPrefix("uebung") { return .exercise }
        if key.hasPrefix("workshop") || key.hasPrefix("praktikum") { return .notebook }
        if key.hasPrefix("formelsammlung") || key.hasPrefix("cheatsheet") || key.hasPrefix("spickzettel") {
            return .reference
        }
        if key.hasPrefix("anki") || key.hasPrefix("karteikarten") { return .flashcards }
        if key == "gemeinsam" || key == "common" || key == "vorlagen" { return .toolchain }
        return nil
    }
}
