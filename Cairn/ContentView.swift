//
//  ContentView.swift
//  Cairn
//
//  Zwei Zustände: ein offenes Modul oder keins. Mehr Ebenen gibt es nicht —
//  der Ordner ist die Wahrheit, die App ist die Linse.
//

import SwiftUI

struct ContentView: View {
    @Environment(ModuleStore.self) private var store

    var body: some View {
        Group {
            if let module = store.module {
                ModuleView(module: module)
                    .id(module.url)
            } else {
                WelcomeView()
            }
        }
        .frame(minWidth: 880, minHeight: 560)
        .task { await store.restoreLastModule() }
    }
}
