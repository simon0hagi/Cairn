//
//  AppPreferences.swift
//  Cairn
//
//  Cairn merkt sich nur, welche Ordner zuletzt offen waren. Alles andere steht
//  im Modulordner selbst.
//

import Foundation

nonisolated enum AppPreferences {

    private enum Key {
        static let recentModules = "module.recentPaths"
    }

    static let recentLimit = 10

    /// Zuletzt geöffnete Modulordner, neuester zuerst. Ordner, die es nicht mehr
    /// gibt, fallen beim Lesen still heraus.
    static var recentModules: [URL] {
        get {
            let paths = UserDefaults.standard.stringArray(forKey: Key.recentModules) ?? []
            return paths.compactMap(readableDirectory(atPath:))
        }
        set {
            let paths = newValue.prefix(recentLimit).map { $0.path(percentEncoded: false) }
            UserDefaults.standard.set(paths, forKey: Key.recentModules)
        }
    }

    /// Setzt den Ordner an die Spitze der Liste, ohne Dubletten zu erzeugen.
    static func remember(_ url: URL) {
        var list = recentModules.filter { $0.standardizedFileURL != url.standardizedFileURL }
        list.insert(url.standardizedFileURL, at: 0)
        recentModules = list
    }

    static func forget(_ url: URL) {
        recentModules = recentModules.filter { $0.standardizedFileURL != url.standardizedFileURL }
    }

    static func clearRecents() {
        UserDefaults.standard.removeObject(forKey: Key.recentModules)
    }

    private static func readableDirectory(atPath path: String) -> URL? {
        guard !path.isEmpty else { return nil }
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: path, isDirectory: &isDirectory),
              isDirectory.boolValue,
              FileManager.default.isReadableFile(atPath: path)
        else { return nil }
        return URL(fileURLWithPath: path, isDirectory: true)
    }
}
