//
//  ReaderView.swift
//  Cairn
//
//  Der Vollbild-Lesemodus. Das PDF füllt den Fensterinhalt, die Bedienung
//  schwebt als Glasleiste darüber und verschwindet bei Mausruhe.
//
//  Zwei Begriffe von „Vollbild" treffen hier aufeinander und bleiben getrennt:
//  die App-interne Immersion (diese Ansicht) und das Betriebssystem-Vollbild
//  (`NSWindow.toggleFullScreen`). Beides ist erreichbar, keins ersetzt das andere.
//
//  Die Tastatur läuft über einen lokalen `NSEvent`-Monitor statt über
//  `.onKeyPress`: Der Tastaturfokus gehört dem `PDFView`, damit Rollen und
//  Scrollen funktionieren — SwiftUI sähe die Tasten dann nie.
//

import AppKit
import Observation
import PDFKit
import SwiftUI

// MARK: - Ansichtsmodus

/// Einzelne Seite oder fortlaufendes Band.
private enum ReaderLayout: String, CaseIterable, Identifiable {
    case single
    case continuous

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .single:     return "Einzelseite"
        case .continuous: return "Fortlaufend"
        }
    }

    var symbolName: String {
        switch self {
        case .single:     return "doc"
        case .continuous: return "doc.on.doc"
        }
    }

    var displayMode: PDFDisplayMode {
        switch self {
        case .single:     return .singlePage
        case .continuous: return .singlePageContinuous
        }
    }
}

// MARK: - Steuerung

/// Hält das `PDFView`, den Dokumentzustand und alles, was Tastatur und
/// Mausruhe auslösen. Die Ansicht bleibt dadurch reine Darstellung.
@Observable
private final class ReaderModel {
    // Dokument
    var pageCount: Int = 0
    var pageIndex: Int = 0
    var failureMessage: String?

    // Bedienung
    var isChromeVisible: Bool = true
    var isSearchVisible: Bool = false
    var isWindowFullScreen: Bool = false
    /// Zeigefinger über einer Leiste, Popover offen, Textfeld im Fokus — dann
    /// wird nichts ausgeblendet.
    var isPointerOverChrome: Bool = false
    var isPopoverOpen: Bool = false
    var isTextInputActive: Bool = false

    // Suche
    var matchCount: Int = 0
    var matchPosition: Int = 0
    var searchFocusRequest: Int = 0

    @ObservationIgnored private(set) var pdfView: PDFView?
    @ObservationIgnored private var document: PDFDocument?
    @ObservationIgnored private var loadedURL: URL?
    @ObservationIgnored private var matches: [PDFSelection] = []
    @ObservationIgnored private var monitor: Any?
    @ObservationIgnored private var idleTask: Task<Void, Never>?
    @ObservationIgnored private var lastActivity: Date = .now
    @ObservationIgnored private var isSessionActive: Bool = false
    @ObservationIgnored private var hoverDepth: Int = 0
    @ObservationIgnored var onClose: () -> Void = {}

    /// Sekunden ohne Eingabe, bis die Leisten verschwinden.
    private let idleDelay: TimeInterval = 2.6
    private static let escapeKeyCode: UInt16 = 53

    var canGoBackward: Bool { pageIndex > 0 }
    var canGoForward: Bool { pageIndex + 1 < pageCount }
    var hasDocument: Bool { pageCount > 0 }

    // MARK: Dokument

    func attach(_ view: PDFView, url: URL, startIndex: Int) {
        pdfView = view
        guard loadedURL != url else { return }
        loadedURL = url
        // Das Laden setzt beobachtete Eigenschaften. `attach` läuft aber aus
        // `makeNSView` heraus, also mitten im Aufbau der Ansicht — deshalb erst
        // im nächsten Durchlauf.
        Task { [weak self] in
            self?.load(url, startIndex: startIndex)
        }
    }

    /// Nur räumen, wenn das abgebaute `PDFView` auch das aktuelle ist — beim
    /// Neuaufbau kann der Nachfolger bereits hängen.
    func detach(_ view: PDFView) {
        guard pdfView === view else { return }
        pdfView = nil
        document = nil
        loadedURL = nil
        matches = []
    }

    private func load(_ url: URL, startIndex: Int) {
        guard let view = pdfView else { return }
        clearSearch()

        guard let document = PDFDocument(url: url) else {
            self.document = nil
            view.document = nil
            pageCount = 0
            failureMessage = "Die Datei lässt sich nicht als PDF öffnen. Möglicherweise ist sie beschädigt."
            return
        }
        guard !document.isLocked else {
            self.document = nil
            view.document = nil
            pageCount = 0
            failureMessage = "Das PDF ist passwortgeschützt und lässt sich hier nicht anzeigen."
            return
        }

        self.document = document
        view.document = document
        pageCount = document.pageCount
        failureMessage = nil
        pageIndex = min(max(startIndex, 0), max(document.pageCount - 1, 0))

        // Erst nach dem Layout springen, sonst überschreibt `autoScales` die Position.
        Task { [weak self] in
            guard let self, let view = self.pdfView else { return }
            // Ohne das meldet das Fenster keine Mausbewegung — und die Leisten
            // blieben für immer sichtbar.
            view.window?.acceptsMouseMovedEvents = true
            view.window?.makeFirstResponder(view)
            view.layoutDocumentView()
            self.show(pageAt: self.pageIndex)
        }
    }

    // MARK: Seiten

    /// Sprung von außen — die gemerkte Seite der Bindung.
    func applyExternalPage(_ index: Int) {
        guard index != pageIndex else { return }
        show(pageAt: index)
    }

    /// Meldung des `PDFView` nach eigenem Scrollen.
    func syncPageFromView() {
        guard let view = pdfView, let document = view.document, let page = view.currentPage else { return }
        let index = document.index(for: page)
        guard index >= 0, index != pageIndex else { return }
        pageIndex = index
    }

    func show(pageAt index: Int) {
        guard let view = pdfView, let document, document.pageCount > 0 else { return }
        let target = min(max(index, 0), document.pageCount - 1)
        guard let page = document.page(at: target) else { return }
        view.go(to: page)
        pageIndex = target
    }

    func goToNextPage() {
        guard let view = pdfView else { return }
        if view.canGoToNextPage {
            view.goToNextPage(nil)
            syncPageFromView()
        }
    }

    func goToPreviousPage() {
        guard let view = pdfView else { return }
        if view.canGoToPreviousPage {
            view.goToPreviousPage(nil)
            syncPageFromView()
        }
    }

    // MARK: Zoom und Darstellung

    func zoomIn() {
        guard let view = pdfView else { return }
        view.autoScales = false
        view.zoomIn(nil)
    }

    func zoomOut() {
        guard let view = pdfView else { return }
        view.autoScales = false
        view.zoomOut(nil)
    }

    func zoomToFit() {
        guard let view = pdfView else { return }
        view.autoScales = true
    }

    func zoomToActualSize() {
        guard let view = pdfView else { return }
        view.autoScales = false
        view.scaleFactor = 1
    }

    func apply(_ layout: ReaderLayout) {
        guard let view = pdfView else { return }
        view.displayMode = layout.displayMode
        show(pageAt: pageIndex)
    }

    // MARK: Betriebssystem-Vollbild

    func toggleWindowFullScreen() {
        let window = pdfView?.window ?? NSApp.keyWindow
        window?.toggleFullScreen(nil)
    }

    func noteWindowFullScreen(_ isFullScreen: Bool) {
        isWindowFullScreen = isFullScreen
        noteActivity()
    }

    // MARK: Suche

    func openSearch() {
        isSearchVisible = true
        // Zähler statt Schalter: Befehl-F holt den Fokus auch dann ins Feld,
        // wenn die Leiste bereits offen ist.
        searchFocusRequest += 1
        noteActivity()
    }

    func closeSearch() {
        isSearchVisible = false
        clearSearch()
        // Den Tastaturfokus zurück an das PDF, sonst scrollt nichts mehr.
        if let view = pdfView { view.window?.makeFirstResponder(view) }
    }

    func search(for term: String) {
        guard let document else { return }
        let needle = term.trimmingCharacters(in: .whitespacesAndNewlines)
        guard needle.count >= 2 else {
            clearSearch()
            return
        }
        let found = document.findString(needle, withOptions: [.caseInsensitive, .diacriticInsensitive])
        for selection in found {
            selection.color = .findHighlightColor
        }
        matches = found
        matchCount = found.count
        matchPosition = 0
        pdfView?.highlightedSelections = found.isEmpty ? nil : found
        if !found.isEmpty { stepMatch(1) }
    }

    func stepMatch(_ delta: Int) {
        guard !matches.isEmpty, let view = pdfView else { return }
        let count = matches.count
        let next: Int
        if matchPosition == 0 {
            next = delta >= 0 ? 1 : count
        } else {
            next = ((matchPosition - 1 + delta) % count + count) % count + 1
        }
        matchPosition = next
        let selection = matches[next - 1]
        view.setCurrentSelection(selection, animate: true)
        view.go(to: selection)
        view.scrollSelectionToVisible(nil)
        syncPageFromView()
    }

    private func clearSearch() {
        matches = []
        matchCount = 0
        matchPosition = 0
        pdfView?.highlightedSelections = nil
        pdfView?.setCurrentSelection(nil, animate: false)
    }

    // MARK: Sitzung, Mausruhe, Tastatur

    func beginSession() {
        guard !isSessionActive else { return }
        isSessionActive = true
        isChromeVisible = true
        lastActivity = .now
        installMonitor()
        startIdleWatch()
    }

    func endSession() {
        isSessionActive = false
        idleTask?.cancel()
        idleTask = nil
        removeMonitor()
        closeSearch()
    }

    func noteActivity() {
        lastActivity = .now
        if !isChromeVisible { isChromeVisible = true }
    }

    /// Zählt statt zu schalten: beim Wechsel zwischen zwei Leisten trifft das
    /// Verlassen der einen nach dem Betreten der anderen ein.
    func notePointer(overChrome isInside: Bool) {
        hoverDepth = max(0, hoverDepth + (isInside ? 1 : -1))
        isPointerOverChrome = hoverDepth > 0
        noteActivity()
    }

    private var isChromePinned: Bool {
        isPointerOverChrome || isPopoverOpen || isTextInputActive || isSearchVisible || failureMessage != nil || !hasDocument
    }

    private func startIdleWatch() {
        idleTask?.cancel()
        idleTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(400))
                guard let self, self.isSessionActive else { return }
                self.evaluateIdle()
            }
        }
    }

    private func evaluateIdle() {
        guard isChromeVisible else { return }
        guard !isChromePinned else {
            lastActivity = .now
            return
        }
        if Date.now.timeIntervalSince(lastActivity) >= idleDelay {
            isChromeVisible = false
        }
    }

    private func installMonitor() {
        guard monitor == nil else { return }
        let mask: NSEvent.EventTypeMask = [.keyDown, .mouseMoved, .leftMouseDragged, .leftMouseDown, .scrollWheel]
        monitor = NSEvent.addLocalMonitorForEvents(matching: mask) { [weak self] event in
            guard let self else { return event }
            return self.handle(event)
        }
    }

    private func removeMonitor() {
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
    }

    private func handle(_ event: NSEvent) -> NSEvent? {
        guard isSessionActive else { return event }
        // Nur das eigene Fenster: der Monitor sieht die ganze App.
        let target = pdfView?.window ?? NSApp.keyWindow
        if let target, let source = event.window, source !== target { return event }

        noteActivity()
        guard event.type == .keyDown else { return event }
        return consume(event) ? nil : event
    }

    /// True, wenn die Taste verbraucht wurde und nicht weitergereicht wird.
    private func consume(_ event: NSEvent) -> Bool {
        let flags = event.modifierFlags
            .intersection(.deviceIndependentFlagsMask)
            .subtracting([.capsLock, .numericPad, .function])
        let characters = event.charactersIgnoringModifiers?.lowercased() ?? ""

        // Escape: erst die Suche, dann der Lesemodus. Ein offenes Popover
        // schließt sich selbst und behält die Taste.
        if event.keyCode == Self.escapeKeyCode {
            if isPopoverOpen { return false }
            if isSearchVisible {
                closeSearch()
            } else {
                onClose()
            }
            return true
        }

        if characters == "f", flags == [.command, .control] {
            toggleWindowFullScreen()
            return true
        }

        if characters == "f", flags == [.command] {
            openSearch()
            return true
        }

        // Ab hier gehören die Tasten dem Textfeld, sobald eines schreibt.
        guard !isEditingText else { return false }

        if flags.isEmpty || flags == [.shift] {
            if let special = event.specialKey {
                switch special {
                case .leftArrow, .pageUp:
                    goToPreviousPage()
                    return true
                case .rightArrow, .pageDown:
                    goToNextPage()
                    return true
                default:
                    return false
                }
            }
        }

        if flags.isEmpty || flags == [.shift] || flags == [.command] {
            switch characters {
            case " " where flags.isEmpty:
                goToNextPage()
                return true
            case "+", "=":
                zoomIn()
                return true
            case "-", "_":
                zoomOut()
                return true
            case "0":
                zoomToFit()
                return true
            default:
                return false
            }
        }

        return false
    }

    /// Zweite Sicherung neben `isTextInputActive`: der Feldeditor des Fensters.
    private var isEditingText: Bool {
        if isTextInputActive { return true }
        let window = pdfView?.window ?? NSApp.keyWindow
        return window?.firstResponder is NSText
    }
}

// MARK: - Lesemodus

/// Vollbild-Lesemodus für eine Facette.
struct ReaderView: View {
    private let facet: Facet
    private let title: String
    private let subtitle: String?
    @Binding private var pageIndex: Int
    private let onClose: () -> Void

    init(
        facet: Facet,
        title: String,
        subtitle: String?,
        pageIndex: Binding<Int>,
        onClose: @escaping () -> Void
    ) {
        self.facet = facet
        self.title = title
        self.subtitle = subtitle
        self._pageIndex = pageIndex
        self.onClose = onClose
    }

    @State private var model = ReaderModel()
    @State private var layout: ReaderLayout = .continuous
    @State private var searchTerm: String = ""
    @State private var isJumpPresented: Bool = false
    @State private var jumpText: String = ""
    @FocusState private var focusedField: ReaderField?

    private enum ReaderField: Hashable {
        case search
        case jump
    }

    var body: some View {
        ZStack {
            Color.pageCanvas
                .ignoresSafeArea()

            if facet.isPDF {
                ReaderCanvas(model: model, url: facet.url, startIndex: pageIndex)
                    .ignoresSafeArea()

                if let message = model.failureMessage {
                    ReaderNotice(
                        symbol: "doc.badge.exclamationmark",
                        headline: "PDF nicht lesbar",
                        message: message,
                        onClose: onClose
                    )
                }
            } else {
                ReaderNotice(
                    symbol: "doc.questionmark",
                    headline: "Kein PDF",
                    message: "Der Lesemodus zeigt PDF-Dateien. \(facet.fileName) ist keine — die Datei liegt unverändert im Ordner.",
                    onClose: onClose
                )
            }

            chrome
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .onAppear {
            model.onClose = onClose
            model.beginSession()
        }
        .onDisappear {
            model.endSession()
        }
        .onContinuousHover { _ in
            model.noteActivity()
        }
        .onChange(of: model.pageIndex) { _, new in
            if pageIndex != new { pageIndex = new }
        }
        .onChange(of: pageIndex) { _, new in
            model.applyExternalPage(new)
        }
        .onChange(of: layout) { _, new in
            model.apply(new)
        }
        .onChange(of: searchTerm) { _, new in
            model.search(for: new)
        }
        .onChange(of: model.isSearchVisible) { _, isVisible in
            if !isVisible {
                searchTerm = ""
                if focusedField == .search { focusedField = nil }
            }
        }
        .onChange(of: model.searchFocusRequest) { _, _ in
            // Einen Durchlauf warten: das Feld entsteht erst mit der Leiste.
            Task { focusedField = .search }
        }
        .onChange(of: focusedField) { _, field in
            model.isTextInputActive = field != nil
        }
        .onChange(of: isJumpPresented) { _, isOpen in
            model.isPopoverOpen = isOpen
            if isOpen { jumpText = "\(model.pageIndex + 1)" }
        }
    }

    // MARK: Schwebende Bedienung

    /// Die Leisten liegen als Auflage über dem PDF. Sichtbarkeit läuft über
    /// Deckkraft, nie über Ein- und Ausbau — sonst verrutschte der Inhalt.
    private var chrome: some View {
        VStack(spacing: Metrics.small) {
            HStack(alignment: .top, spacing: Metrics.medium) {
                titleBar
                    .onHover { model.notePointer(overChrome: $0) }
                    .readerChrome(isVisible: model.isChromeVisible, edge: .top)
                Spacer(minLength: Metrics.small)
                VStack(alignment: .trailing, spacing: Metrics.small) {
                    actionBar
                    if model.isSearchVisible {
                        searchBar
                            .transition(.opacity.combined(with: .move(edge: .top)))
                    }
                }
                .animation(.easeOut(duration: 0.18), value: model.isSearchVisible)
                .onHover { model.notePointer(overChrome: $0) }
                .readerChrome(isVisible: model.isChromeVisible, edge: .top)
            }

            Spacer(minLength: 0)

            if facet.isPDF && model.hasDocument {
                navigationBar
                    .onHover { model.notePointer(overChrome: $0) }
                    .readerChrome(isVisible: model.isChromeVisible, edge: .bottom)
            }
        }
        .padding(Metrics.page)
    }

    private var titleBar: some View {
        HStack(spacing: Metrics.small) {
            TintedIcon(
                systemName: facet.kind.symbolName,
                tint: facet.kind.tint,
                size: Metrics.rowIcon
            )
            VStack(alignment: .leading, spacing: 1) {
                Text(title)
                    .font(.headline)
                    .lineLimit(1)
                if let subtitle, !subtitle.isEmpty {
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
            FacetChip(facet)
        }
        .frame(maxWidth: 460, alignment: .leading)
        .floatingBar()
    }

    private var actionBar: some View {
        HStack(spacing: Metrics.tight) {
            ReaderControl(
                symbol: "magnifyingglass",
                label: "Suche im Dokument (Befehl-F)",
                isOn: model.isSearchVisible,
                isEnabled: facet.isPDF && model.hasDocument
            ) {
                if model.isSearchVisible { model.closeSearch() } else { model.openSearch() }
            }

            ReaderControl(
                symbol: model.isWindowFullScreen
                    ? "arrow.down.right.and.arrow.up.left"
                    : "arrow.up.left.and.arrow.down.right",
                label: model.isWindowFullScreen
                    ? "Vollbild des Systems verlassen (Steuerung-Befehl-F)"
                    : "Vollbild des Systems (Steuerung-Befehl-F)",
                isOn: model.isWindowFullScreen
            ) {
                model.toggleWindowFullScreen()
            }

            Divider().frame(height: 18)

            ReaderControl(symbol: "xmark", label: "Lesemodus schließen (Escape)") {
                onClose()
            }
        }
        .floatingBar()
    }

    private var searchBar: some View {
        HStack(spacing: Metrics.small) {
            Image(systemName: "magnifyingglass")
                .foregroundStyle(.secondary)
            TextField("Suchbegriff", text: $searchTerm)
                .textFieldStyle(.plain)
                .frame(width: 180)
                .focused($focusedField, equals: .search)
                .onSubmit { model.stepMatch(1) }

            Text(matchSummary)
                .font(.caption.monospacedDigit())
                .foregroundStyle(.secondary)
                .frame(minWidth: 86, alignment: .trailing)

            ReaderControl(
                symbol: "chevron.up",
                label: "Vorheriger Treffer",
                isEnabled: model.matchCount > 0
            ) {
                model.stepMatch(-1)
            }
            ReaderControl(
                symbol: "chevron.down",
                label: "Nächster Treffer",
                isEnabled: model.matchCount > 0
            ) {
                model.stepMatch(1)
            }
            ReaderControl(symbol: "xmark", label: "Suche schließen") {
                model.closeSearch()
            }
        }
        .floatingBar()
    }

    private var matchSummary: String {
        if searchTerm.trimmingCharacters(in: .whitespacesAndNewlines).count < 2 { return "" }
        if model.matchCount == 0 { return "Kein Treffer" }
        return "Treffer \(model.matchPosition) von \(model.matchCount)"
    }

    private var navigationBar: some View {
        HStack(spacing: Metrics.tight) {
            ReaderControl(
                symbol: "chevron.left",
                label: "Seite zurück (Pfeil links)",
                isEnabled: model.canGoBackward
            ) {
                model.goToPreviousPage()
            }

            Button {
                isJumpPresented = true
            } label: {
                Text(Format.page(min(model.pageIndex, max(model.pageCount - 1, 0)), of: model.pageCount))
                    .font(.callout.monospacedDigit())
                    .foregroundStyle(.primary)
                    .padding(.horizontal, Metrics.small)
                    .frame(height: 26)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .help("Sprung zu einer Seitenzahl")
            .popover(isPresented: $isJumpPresented) { jumpForm }

            ReaderControl(
                symbol: "chevron.right",
                label: "Seite vor (Pfeil rechts, Leertaste)",
                isEnabled: model.canGoForward
            ) {
                model.goToNextPage()
            }

            Divider().frame(height: 18)

            ReaderControl(symbol: "minus.magnifyingglass", label: "Verkleinern (Minus)") {
                model.zoomOut()
            }
            ReaderControl(symbol: "arrow.up.left.and.down.right.magnifyingglass", label: "Einpassen (Null)") {
                model.zoomToFit()
            }
            ReaderControl(symbol: "plus.magnifyingglass", label: "Vergrößern (Plus)") {
                model.zoomIn()
            }
            ReaderControl(symbol: "1.magnifyingglass", label: "Originalgröße") {
                model.zoomToActualSize()
            }

            Divider().frame(height: 18)

            Picker("Ansichtsmodus", selection: $layout) {
                ForEach(ReaderLayout.allCases) { option in
                    Image(systemName: option.symbolName)
                        .help(option.displayName)
                        .tag(option)
                }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .frame(width: 96)
            .help("Ansichtsmodus: \(layout.displayName)")
        }
        .floatingBar()
    }

    private var jumpForm: some View {
        VStack(alignment: .leading, spacing: Metrics.small) {
            Text("Seitenzahl")
                .font(.caption)
                .foregroundStyle(.secondary)
            HStack(spacing: Metrics.small) {
                TextField("Seite", text: $jumpText)
                    .frame(width: 72)
                    .focused($focusedField, equals: .jump)
                    .onSubmit(performJump)
                Button("Springen", action: performJump)
                    .buttonStyle(.borderedProminent)
                    .help("Zur eingegebenen Seite springen")
            }
            Text("1 bis \(max(model.pageCount, 1))")
                .font(.caption2)
                .foregroundStyle(.tertiary)
        }
        .padding(Metrics.medium)
        .frame(minWidth: 190)
    }

    private func performJump() {
        defer { isJumpPresented = false }
        guard let value = Int(jumpText.trimmingCharacters(in: .whitespaces)) else { return }
        model.show(pageAt: value - 1)
    }
}

// MARK: - Bausteine

/// Ein Knopf in einer Glasleiste — flach, mit Hinweis beim Überfahren.
private struct ReaderControl: View {
    var symbol: String
    var label: String
    var isOn: Bool = false
    var isEnabled: Bool = true
    var action: () -> Void

    @State private var isHovering = false

    private var fill: AnyShapeStyle {
        if isOn { return AnyShapeStyle(.tint.opacity(0.18)) }
        if isHovering && isEnabled { return AnyShapeStyle(.quaternary.opacity(0.7)) }
        return AnyShapeStyle(Color.clear)
    }

    var body: some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 12.5, weight: .medium))
                .frame(width: 30, height: 26)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .foregroundStyle(isOn ? AnyShapeStyle(.tint) : AnyShapeStyle(.primary))
        .background(fill, in: RoundedRectangle(cornerRadius: Metrics.chipCorner, style: .continuous))
        .opacity(isEnabled ? 1 : 0.35)
        .disabled(!isEnabled)
        .onHover { isHovering = $0 }
        .help(label)
        .accessibilityLabel(label)
    }
}

/// Ruhiger Hinweis anstelle einer leeren Fläche.
private struct ReaderNotice: View {
    var symbol: String
    var headline: String
    var message: String
    var onClose: () -> Void

    var body: some View {
        VStack(spacing: Metrics.large) {
            Image(systemName: symbol)
                .font(.system(size: 38, weight: .light))
                .foregroundStyle(.secondary)

            VStack(spacing: Metrics.small) {
                Text(headline)
                    .font(.title3.weight(.semibold))
                Text(message)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: 420)
            }

            Button("Schließen", action: onClose)
                .buttonStyle(.borderedProminent)
                .help("Lesemodus schließen (Escape)")
        }
        .padding(Metrics.wide)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// Ein- und Ausblenden ohne Umbruch: nur Deckkraft und ein kurzer Versatz.
private struct ReaderChrome: ViewModifier {
    var isVisible: Bool
    var edge: VerticalEdge

    func body(content: Content) -> some View {
        content
            .opacity(isVisible ? 1 : 0)
            .offset(y: isVisible ? 0 : (edge == .top ? -10 : 10))
            .allowsHitTesting(isVisible)
            .animation(.easeOut(duration: 0.22), value: isVisible)
    }
}

private extension View {
    func readerChrome(isVisible: Bool, edge: VerticalEdge) -> some View {
        modifier(ReaderChrome(isVisible: isVisible, edge: edge))
    }
}

// MARK: - Brücke zu PDFKit

private struct ReaderCanvas: NSViewRepresentable {
    let model: ReaderModel
    let url: URL
    let startIndex: Int

    func makeNSView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.displaysPageBreaks = true
        view.backgroundColor = .pageCanvas
        context.coordinator.startObserving(view, model: model)
        model.attach(view, url: url, startIndex: startIndex)
        return view
    }

    func updateNSView(_ view: PDFView, context: Context) {
        model.attach(view, url: url, startIndex: startIndex)
    }

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    static func dismantleNSView(_ nsView: PDFView, coordinator: Coordinator) {
        coordinator.stopObserving()
    }

    final class Coordinator: NSObject {
        private weak var model: ReaderModel?
        private weak var observedView: PDFView?

        func startObserving(_ view: PDFView, model: ReaderModel) {
            self.model = model
            self.observedView = view
            let center = NotificationCenter.default
            center.addObserver(
                self,
                selector: #selector(pageDidChange(_:)),
                name: .PDFViewPageChanged,
                object: view
            )
            center.addObserver(
                self,
                selector: #selector(windowDidEnterFullScreen(_:)),
                name: NSWindow.didEnterFullScreenNotification,
                object: nil
            )
            center.addObserver(
                self,
                selector: #selector(windowDidExitFullScreen(_:)),
                name: NSWindow.didExitFullScreenNotification,
                object: nil
            )
        }

        func stopObserving() {
            NotificationCenter.default.removeObserver(self)
            if let observedView { model?.detach(observedView) }
            observedView = nil
            model = nil
        }

        @objc private func pageDidChange(_ note: Notification) {
            model?.syncPageFromView()
        }

        @objc private func windowDidEnterFullScreen(_ note: Notification) {
            model?.noteWindowFullScreen(true)
        }

        @objc private func windowDidExitFullScreen(_ note: Notification) {
            model?.noteWindowFullScreen(false)
        }
    }
}
