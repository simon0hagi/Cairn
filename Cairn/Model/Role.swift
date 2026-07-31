//
//  Role.swift
//  Cairn
//
//  Die Rolle eines Ordners oder einer Datei im Lernmodul. Cairn ordnet nicht
//  nach Dateinamen, sondern nach Rolle — der Name ist nur der Default.
//

import Foundation

nonisolated enum Role: String, Codable, CaseIterable, Sendable, Identifiable {
    case lecture       // Vorlesungsfolien, Skripte
    case exercise      // Übungsblätter samt Lösungen
    case notebook      // Jupyter-Notebooks, Praktikum
    case studyday      // TagNN_<Thema> — eigene Lernblätter
    case mockexam      // Probeklausuren, Drills
    case reference     // Formelsammlung, Cheatsheet
    case flashcards    // Anki-CSVs
    case doctrine      // CLAUDE.md, Lernstrategie.md — Anleitung, kein Lernstoff
    case journal       // Lernfortschritt.md
    case toolchain     // build.sh, gemeinsam/, *.sty — nie als Lernstoff listen
    case other         // erkannt, aber nicht zugeordnet

    var id: String { rawValue }

    /// Anzeigename in der Sidebar.
    var displayName: String {
        switch self {
        case .lecture:    return "Vorlesung"
        case .exercise:   return "Übung"
        case .notebook:   return "Workshop"
        case .studyday:   return "Lerntage"
        case .mockexam:   return "Probeklausuren"
        case .reference:  return "Formelsammlung"
        case .flashcards: return "Karteikarten"
        case .doctrine:   return "Lernstrategie"
        case .journal:    return "Fortschritt"
        case .toolchain:  return "Werkzeuge"
        case .other:      return "Sonstiges"
        }
    }

    var symbolName: String {
        switch self {
        case .lecture:    return "rectangle.on.rectangle"
        case .exercise:   return "pencil.and.list.clipboard"
        case .notebook:   return "curlybraces.square"
        case .studyday:   return "calendar.day.timeline.left"
        case .mockexam:   return "graduationcap"
        case .reference:  return "function"
        case .flashcards: return "rectangle.stack"
        case .doctrine:   return "book.closed"
        case .journal:    return "chart.line.uptrend.xyaxis"
        case .toolchain:  return "wrench.and.screwdriver"
        case .other:      return "doc"
        }
    }

    /// Reihenfolge in der Sidebar: erst der Lernstoff, dann das Drumherum.
    var sortOrder: Int {
        switch self {
        case .studyday:   return 0
        case .mockexam:   return 1
        case .exercise:   return 2
        case .lecture:    return 3
        case .notebook:   return 4
        case .reference:  return 5
        case .flashcards: return 6
        case .journal:    return 7
        case .doctrine:   return 8
        case .other:      return 9
        case .toolchain:  return 10
        }
    }

    /// Rollen, die in der Bibliotheksübersicht nicht als Lernstoff zählen.
    var isMaterial: Bool {
        switch self {
        case .toolchain, .doctrine, .journal: return false
        default: return true
        }
    }
}
