//
//  ModuleStore.swift
//  Cairn
//
//  Der Zustand, gegen den die Oberfläche gebaut ist. Cairn kennt genau ein
//  Modul: den Ordner, den der Nutzer gewählt hat. Gescannt wird abseits des
//  MainActors, zugewiesen wird auf ihm. Fehler landen sichtbar in
//  `errorMessage`, statt nach oben zu werfen.
//

import AppKit
import Foundation
import Observation

@Observable
@MainActor
final class ModuleStore {
    /// Der geöffnete Modulordner, vollständig gescannt.
    private(set) var module: StudyModule?
    /// Inhalt von `<Modul>/.cairn/module.json`, sofern vorhanden. Ein Modul ohne
    /// Manifest funktioniert vollständig — dann ist das hier schlicht nil.
    private(set) var manifest: ModuleManifest?
    private(set) var isLoading = false
    private(set) var errorMessage: String?
    /// Zuletzt geöffnete Ordner, neuester zuerst — für den Startbildschirm und
    /// das Menü „Zuletzt benutzt".
    private(set) var recentModules: [URL] = []

    /// Verwirft Ergebnisse von Scans, die ein neuerer Auftrag überholt hat.
    private var generation = 0

    init() {
        recentModules = AppPreferences.recentModules
    }

    // MARK: - Öffnen

    func chooseModule() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        panel.message = "Ordner wählen, der das Lernmodul enthält."
        panel.prompt = "Öffnen"
        panel.directoryURL = module?.url.deletingLastPathComponent() ?? recentModules.first?.deletingLastPathComponent()

        guard panel.runModal() == .OK, let url = panel.url else { return }
        Task { await open(url) }
    }

    func open(_ url: URL) async {
        let target = url.standardizedFileURL
        let token = beginWork()
        do {
            let scanned = try await Task.detached(priority: .userInitiated) {
                try ModuleScanner.scan(moduleURL: target)
            }.value
            let loaded = await Task.detached(priority: .userInitiated) {
                ModuleManifest.load(moduleAt: target)
            }.value
            guard token == generation else { return }
            module = scanned
            manifest = loaded
            AppPreferences.remember(target)
            recentModules = AppPreferences.recentModules
        } catch {
            guard token == generation else { return }
            errorMessage = "\(target.lastPathComponent): \(error.localizedDescription)"
            AppPreferences.forget(target)
            recentModules = AppPreferences.recentModules
        }
        endWork(token)
    }

    /// Beim Start den zuletzt geöffneten Ordner wiederherstellen.
    func restoreLastModule() async {
        guard module == nil, let last = recentModules.first else { return }
        await open(last)
    }

    func reload() async {
        guard let url = module?.url else { return }
        await open(url)
    }

    func close() {
        generation += 1
        module = nil
        manifest = nil
        isLoading = false
        errorMessage = nil
    }

    /// Tage bis zur Klausur, sofern das Manifest einen Termin nennt.
    var daysUntilExam: Int? {
        guard let date = manifest?.examDate else { return nil }
        let calendar = Calendar.current
        return calendar.dateComponents(
            [.day],
            from: calendar.startOfDay(for: Date()),
            to: calendar.startOfDay(for: date)
        ).day
    }

    // MARK: - Zuletzt benutzt

    func forgetRecent(_ url: URL) {
        AppPreferences.forget(url)
        recentModules = AppPreferences.recentModules
    }

    func clearRecents() {
        AppPreferences.clearRecents()
        recentModules = []
    }

    // MARK: - Finder

    func revealInFinder(_ url: URL) {
        NSWorkspace.shared.activateFileViewerSelecting([url])
    }

    func openInDefaultApp(_ url: URL) {
        guard NSWorkspace.shared.open(url) else {
            errorMessage = "„\(url.lastPathComponent)“ ließ sich nicht öffnen."
            return
        }
    }

    func dismissError() {
        errorMessage = nil
    }

    // MARK: - Ablauf

    private func beginWork() -> Int {
        generation += 1
        isLoading = true
        errorMessage = nil
        return generation
    }

    private func endWork(_ token: Int) {
        guard token == generation else { return }
        isLoading = false
    }
}
