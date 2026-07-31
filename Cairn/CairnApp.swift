//
//  CairnApp.swift
//  Cairn
//
//  Ein Fenster, ein Modul. Die Menübefehle greifen auf das an, was gerade im
//  Fokus ist — dieselben Aktionen wie in Werkzeugleiste und Kontextmenü.
//

import SwiftUI

@main
struct CairnApp: App {
    @State private var store = ModuleStore()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(store)
        }
        .defaultSize(width: 1200, height: 800)
        .commands {
            CairnCommands(store: store)
        }
    }
}

struct CairnCommands: Commands {
    let store: ModuleStore

    @FocusedValue(\.selectedFacetURL) private var facetURL
    @FocusedValue(\.openModuleURL) private var moduleURL

    private var targetURL: URL? {
        facetURL ?? moduleURL
    }

    var body: some Commands {
        CommandGroup(replacing: .newItem) {
            Button("Modul öffnen…") {
                store.chooseModule()
            }
            .keyboardShortcut("o", modifiers: .command)

            Menu("Zuletzt benutzt") {
                ForEach(store.recentModules, id: \.self) { url in
                    Button(url.lastPathComponent) {
                        Task { await store.open(url) }
                    }
                }
                if !store.recentModules.isEmpty {
                    Divider()
                    Button("Liste leeren") { store.clearRecents() }
                }
            }
            .disabled(store.recentModules.isEmpty)
        }

        CommandMenu("Modul") {
            Button("Neu einlesen") {
                Task { await store.reload() }
            }
            .keyboardShortcut("r", modifiers: .command)
            .disabled(store.module == nil)

            Button("Modul schließen") {
                store.close()
            }
            .keyboardShortcut("w", modifiers: [.command, .shift])
            .disabled(store.module == nil)

            Divider()

            Button("Im Finder zeigen") {
                if let targetURL { store.revealInFinder(targetURL) }
            }
            .keyboardShortcut("f", modifiers: [.command, .shift])
            .disabled(targetURL == nil)

            Button("In Standard-App öffnen") {
                if let facetURL { store.openInDefaultApp(facetURL) }
            }
            .keyboardShortcut("o", modifiers: [.command, .shift])
            .disabled(facetURL == nil)
        }
    }
}
