import Cocoa
import WebKit
import Carbon.HIToolbox
import Darwin

private weak var globalDinoApp: DinoPopupApp?

private func dinoHotKeyHandler(
    nextHandler: EventHandlerCallRef?,
    event: EventRef?,
    userData: UnsafeMutableRawPointer?
) -> OSStatus {
    DispatchQueue.main.async {
        globalDinoApp?.togglePopupManually()
    }
    return noErr
}

// MARK: - Data Models

struct AgentState: Codable {
    var status: String?          // "thinking" | "waiting_for_user" | "idle"
    var updatedAt: Double?       // epoch ms
    var turnStartedAt: Double?   // epoch ms
    var conversationId: String?
    var waitingReason: String?
    var testUntil: Double?       // epoch ms for live preview
}

struct DinoSettings: Codable {
    var popupEnabled: Bool?
    var popupDelayMs: Int?
    var popupPosition: String?   // "bottom-right" | "center" | "top-right"
    var soundEnabled: Bool?
    var postureReminder: Bool?
    var hideOnClickAway: Bool?
    var activeMode: String?      // "dino" | "chess" | "stroop" | "math" | "fidget" | "breathe"
    var chessThemes: [String]?   // e.g. ["backRankMate", "fork"]
    var chessEloRange: String?   // "any" | "0-1100" | "1100-1500" | "1500-2000" | "2000-3500"
    var chessMaxMoves: Int?      // 0 = any; optional legacy cap
    var chessTitleFilter: String? // "" = any; optional legacy keyword
    var highScore: Int?
    var totalGames: Int?
}

struct ChessPuzzleItem: Codable {
    var title: String?
    var url: String?
    var fen: String?
    var pgn: String?
    var uciMoves: String?
    var rating: Int?
    var themes: [String]?
    var source: String?
}

struct HFSearchResponse: Codable {
    var rows: [HFRowWrapper]?
}

struct HFRowWrapper: Codable {
    var row: HFPuzzleRow?
}

struct HFPuzzleRow: Codable {
    var PuzzleId: String?
    var FEN: String?
    var Moves: String?
    var Rating: Int?
    var Themes: [String]?
}

struct ChessQueueStore: Codable {
    var queue: [ChessPuzzleItem]
    var seen: [String]
}

// MARK: - Floating Key-Capable Panel

class DinoPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}

// MARK: - App Delegate

class DinoPopupApp: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    let dataDir: URL
    let stateURL: URL
    let settingsURL: URL
    let chessQueueURL: URL
    let htmlURL: URL
    let lockURL: URL

    var statusItem: NSStatusItem!
    var panel: DinoPanel!
    var webView: WKWebView!
    var webViewLoaded = false

    var pollTimer: Timer?
    var chessFetchTimer: Timer?
    var chessFetchInFlight = false
    var chessThemeCursor = 0
    var chessStore = ChessQueueStore(queue: [], seen: [])
    var lastStateMtime: Date?
    var lastSettingsMtime: Date?

    var currentState = AgentState(status: "idle")
    var settings = DinoSettings(
        popupEnabled: true,
        popupDelayMs: 1500,
        popupPosition: "bottom-right",
        soundEnabled: true,
        postureReminder: true,
        hideOnClickAway: true,
        activeMode: "dino",
        chessThemes: ["backRankMate", "fork"],
        chessEloRange: "any",
        chessMaxMoves: 0,
        chessTitleFilter: "",
        highScore: 0,
        totalGames: 0
    )

    var isPanelVisible = false
    var isClosingForDone = false
    var isManualOpen = false
    var pausedForDecision = false
    var dismissedTurnStartedAt: Double = 0
    var previousApp: NSRunningApplication?
    var didActivateSelf = false
    var lockFd: Int32 = -1
    var hotKeyRef: EventHotKeyRef?

    // Menu items we update dynamically
    var statusMenuItem: NSMenuItem!
    var highScoreMenuItem: NSMenuItem!
    var togglePopupMenuItem: NSMenuItem!
    var autoPopupMenuItem: NSMenuItem!
    var soundMenuItem: NSMenuItem!
    var postureMenuItem: NSMenuItem!
    var hideOnClickAwayMenuItem: NSMenuItem!
    var posItems: [String: NSMenuItem] = [:]
    var delayItems: [Int: NSMenuItem] = [:]

    init(htmlPath: String, dataDirPath: String) {
        self.htmlURL = URL(fileURLWithPath: htmlPath)
        self.dataDir = URL(fileURLWithPath: dataDirPath, isDirectory: true)
        self.stateURL = self.dataDir.appendingPathComponent("state.json")
        self.settingsURL = self.dataDir.appendingPathComponent("settings.json")
        self.chessQueueURL = self.dataDir.appendingPathComponent("chess-queue.json")
        self.lockURL = self.dataDir.appendingPathComponent("popup.lock")
        super.init()
    }

    func acquireSingleInstanceLock() -> Bool {
        try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        lockFd = open(lockURL.path, O_CREAT | O_RDWR, 0o644)
        if lockFd < 0 { return false }
        if flock(lockFd, LOCK_EX | LOCK_NB) != 0 {
            close(lockFd)
            lockFd = -1
            return false
        }
        ftruncate(lockFd, 0)
        let pidStr = "\(getpid())\n"
        _ = pidStr.withCString { write(lockFd, $0, strlen($0)) }
        return true
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        if !acquireSingleInstanceLock() {
            // Another instance is already running
            NSApp.terminate(nil)
            return
        }

        NSApp.setActivationPolicy(.accessory)
        globalDinoApp = self
        loadSettings(force: true)
        loadState(force: true)
        loadChessQueue()
        setupMenuBar()
        setupPanel()
        registerGlobalHotKey()

        pollTimer = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: true) { [weak self] _ in
            self?.tick()
        }
        RunLoop.main.add(pollTimer!, forMode: .common)

        // Politely prefetch Chess.com puzzles every 6s until local queue reaches 12
        prefetchChessPuzzleIfNeeded()
        chessFetchTimer = Timer.scheduledTimer(withTimeInterval: 6.5, repeats: true) { [weak self] _ in
            self?.prefetchChessPuzzleIfNeeded()
        }
        RunLoop.main.add(chessFetchTimer!, forMode: .common)
    }

    func registerGlobalHotKey() {
        var eventType = EventTypeSpec(
            eventClass: OSType(kEventClassKeyboard),
            eventKind: UInt32(kEventHotKeyPressed)
        )
        InstallEventHandler(GetApplicationEventTarget(), dinoHotKeyHandler, 1, &eventType, nil, nil)
        let hotKeyID = EventHotKeyID(signature: OSType(0x44494E4F), id: 1) // 'DINO'
        RegisterEventHotKey(
            UInt32(kVK_ANSI_D),
            UInt32(controlKey | optionKey),
            hotKeyID,
            GetApplicationEventTarget(),
            0,
            &hotKeyRef
        )
    }

    func applicationWillTerminate(_ notification: Notification) {
        if let hk = hotKeyRef {
            UnregisterEventHotKey(hk)
        }
        if lockFd >= 0 {
            flock(lockFd, LOCK_UN)
            close(lockFd)
        }
    }

    func applicationDidResignActive(_ notification: Notification) {
        // When "Hide on Click Away" is enabled, clicking outside the popup
        // immediately hides it for the rest of this turn so it never interrupts you.
        guard settings.hideOnClickAway ?? true else { return }
        if isPanelVisible && !isClosingForDone {
            dismissedTurnStartedAt = currentState.turnStartedAt ?? 0
            if currentState.testUntil != nil {
                currentState.testUntil = nil
                writeState(currentState)
            }
            hidePopupImmediately(restoreFocus: false, preserveRun: false)
        }
    }

    // MARK: - Menu Bar

    func setupMenuBar() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let btn = statusItem.button {
            btn.title = "🦖"
            btn.toolTip = "Antigravity Dino Popup"
        }

        let menu = NSMenu()

        statusMenuItem = NSMenuItem(title: "Status: Idle", action: nil, keyEquivalent: "")
        statusMenuItem.isEnabled = false
        menu.addItem(statusMenuItem)

        highScoreMenuItem = NSMenuItem(title: "High Score: 0", action: nil, keyEquivalent: "")
        highScoreMenuItem.isEnabled = false
        menu.addItem(highScoreMenuItem)

        menu.addItem(NSMenuItem.separator())

        togglePopupMenuItem = NSMenuItem(title: "Show Popup (⌃⌥D)", action: #selector(togglePopupManually), keyEquivalent: "")
        togglePopupMenuItem.target = self
        menu.addItem(togglePopupMenuItem)

        autoPopupMenuItem = NSMenuItem(title: "Auto-Popup While Thinking", action: #selector(toggleAutoPopup), keyEquivalent: "")
        autoPopupMenuItem.target = self
        menu.addItem(autoPopupMenuItem)

        soundMenuItem = NSMenuItem(title: "Sound Effects", action: #selector(toggleSoundMenu), keyEquivalent: "")
        soundMenuItem.target = self
        menu.addItem(soundMenuItem)

        postureMenuItem = NSMenuItem(title: "Posture Reminders (~50%)", action: #selector(togglePostureMenu), keyEquivalent: "")
        postureMenuItem.target = self
        menu.addItem(postureMenuItem)

        hideOnClickAwayMenuItem = NSMenuItem(title: "Hide on Click Away", action: #selector(toggleHideOnClickAway), keyEquivalent: "")
        hideOnClickAwayMenuItem.target = self
        menu.addItem(hideOnClickAwayMenuItem)

        // Position submenu
        let posMenu = NSMenu()
        for (key, label) in [("bottom-right", "Bottom-Right"), ("center", "Center"), ("top-right", "Top-Right")] {
            let item = NSMenuItem(title: label, action: #selector(selectPosition(_:)), keyEquivalent: "")
            item.representedObject = key
            item.target = self
            posMenu.addItem(item)
            posItems[key] = item
        }
        let posParent = NSMenuItem(title: "Popup Position", action: nil, keyEquivalent: "")
        posParent.submenu = posMenu
        menu.addItem(posParent)

        // Delay submenu
        let delayMenu = NSMenu()
        for (ms, label) in [(0, "Instant (0s)"), (1500, "1.5 seconds"), (3000, "3 seconds")] {
            let item = NSMenuItem(title: label, action: #selector(selectDelay(_:)), keyEquivalent: "")
            item.representedObject = ms
            item.target = self
            delayMenu.addItem(item)
            delayItems[ms] = item
        }
        let delayParent = NSMenuItem(title: "Popup Delay", action: nil, keyEquivalent: "")
        delayParent.submenu = delayMenu
        menu.addItem(delayParent)

        menu.addItem(NSMenuItem.separator())

        let quitItem = NSMenuItem(title: "Quit Antigravity Dino", action: #selector(quitApp), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        statusItem.menu = menu
        refreshMenuUI()
    }

    func refreshMenuUI() {
        if currentState.status == "thinking" {
            statusMenuItem?.title = "Status: Thinking…"
        } else if currentState.status == "waiting_for_user" {
            statusMenuItem?.title = "Status: Waiting for your decision"
        } else {
            statusMenuItem?.title = "Status: Idle"
        }
        highScoreMenuItem?.title = "High Score: \(settings.highScore ?? 0)"
        togglePopupMenuItem?.title = isPanelVisible ? "Hide Popup (⌃⌥D)" : "Show Popup (⌃⌥D)"
        autoPopupMenuItem?.state = (settings.popupEnabled ?? true) ? .on : .off
        soundMenuItem?.state = (settings.soundEnabled ?? true) ? .on : .off
        postureMenuItem?.state = (settings.postureReminder ?? true) ? .on : .off
        hideOnClickAwayMenuItem?.state = (settings.hideOnClickAway ?? true) ? .on : .off

        let pos = settings.popupPosition ?? "bottom-right"
        for (k, item) in posItems { item.state = (k == pos) ? .on : .off }

        let delay = settings.popupDelayMs ?? 1500
        for (ms, item) in delayItems { item.state = (ms == delay) ? .on : .off }
    }

    @objc func togglePopupManually() {
        if isPanelVisible && !isClosingForDone {
            dismissedTurnStartedAt = currentState.turnStartedAt ?? 0
            hidePopupImmediately(restoreFocus: true, preserveRun: false)
            refreshMenuUI()
            return
        }

        loadState(force: true)
        let nowMs = Date().timeIntervalSince1970 * 1000.0
        let updatedAt = currentState.updatedAt ?? 0
        let isThinking = (currentState.status == "thinking") && ((nowMs - updatedAt) <= 10 * 60 * 1000)

        dismissedTurnStartedAt = 0
        if isThinking {
            // Re-join the active thinking turn so it still auto-closes when Antigravity finishes
            isManualOpen = false
            showPopup(isTest: false, resumed: false, forceFocus: true)
        } else {
            // Free Play mode when idle (stays open until Esc, ⌃⌥D, or click-away)
            isManualOpen = true
            showPopup(isTest: true, resumed: false, forceFocus: true)
        }
        refreshMenuUI()
    }

    @objc func toggleAutoPopup() {
        settings.popupEnabled = !(settings.popupEnabled ?? true)
        saveSettings()
        if !(settings.popupEnabled ?? true) && isPanelVisible {
            hidePopupImmediately(restoreFocus: false)
        }
        refreshMenuUI()
    }

    @objc func toggleSoundMenu() {
        settings.soundEnabled = !(settings.soundEnabled ?? true)
        saveSettings()
        pushSettingsToJS()
        refreshMenuUI()
    }

    @objc func togglePostureMenu() {
        settings.postureReminder = !(settings.postureReminder ?? true)
        saveSettings()
        pushSettingsToJS()
        refreshMenuUI()
    }

    @objc func toggleHideOnClickAway() {
        settings.hideOnClickAway = !(settings.hideOnClickAway ?? true)
        saveSettings()
        refreshMenuUI()
    }

    @objc func selectPosition(_ sender: NSMenuItem) {
        if let pos = sender.representedObject as? String {
            settings.popupPosition = pos
            saveSettings()
            positionPanel()
            refreshMenuUI()
        }
    }

    @objc func selectDelay(_ sender: NSMenuItem) {
        if let ms = sender.representedObject as? Int {
            settings.popupDelayMs = ms
            saveSettings()
            refreshMenuUI()
        }
    }

    @objc func quitApp() {
        NSApp.terminate(nil)
    }

    // MARK: - Panel & WKWebView

    func setupPanel() {
        let rect = NSRect(x: 0, y: 0, width: 560, height: 236)
        panel = DinoPanel(
            contentRect: rect,
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.isMovableByWindowBackground = true
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]

        let container = NSView(frame: rect)
        container.wantsLayer = true
        container.layer?.cornerRadius = 14
        container.layer?.masksToBounds = true
        container.layer?.borderWidth = 1
        container.layer?.borderColor = NSColor.separatorColor.withAlphaComponent(0.35).cgColor

        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "dino")

        webView = WKWebView(frame: rect, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        container.addSubview(webView)
        panel.contentView = container

        webView.loadFileURL(htmlURL, allowingReadAccessTo: htmlURL.deletingLastPathComponent())
        positionPanel()
    }

    func targetSizeForMode(_ mode: String?) -> NSSize {
        return (mode == "chess") ? NSSize(width: 560, height: 364) : NSSize(width: 560, height: 236)
    }

    func positionPanel(animate: Bool = false) {
        let screen = NSScreen.main ?? NSScreen.screens.first
        guard let visible = screen?.visibleFrame else { return }
        let size = targetSizeForMode(settings.activeMode)
        let margin: CGFloat = 24
        let pos = settings.popupPosition ?? "bottom-right"

        var origin: NSPoint
        switch pos {
        case "center":
            origin = NSPoint(
                x: visible.midX - size.width / 2,
                y: visible.midY - size.height / 2
            )
        case "top-right":
            origin = NSPoint(
                x: visible.maxX - size.width - margin,
                y: visible.maxY - size.height - margin
            )
        default: // bottom-right
            origin = NSPoint(
                x: visible.maxX - size.width - margin,
                y: visible.minY + margin
            )
        }
        let targetFrame = NSRect(origin: origin, size: size)
        if panel.frame.size != size || panel.frame.origin != origin {
            panel.setFrame(targetFrame, display: true, animate: animate)
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webViewLoaded = true
        pushSettingsToJS()
        pushChessQueueToJS()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let type = body["type"] as? String else { return }

        switch type {
        case "saveScore":
            if let hs = body["highScore"] as? Int {
                loadSettings(force: true)
                if hs > (settings.highScore ?? 0) {
                    settings.highScore = hs
                }
                settings.totalGames = (settings.totalGames ?? 0) + 1
                saveSettings()
                refreshMenuUI()
            }
        case "toggleSound":
            if let enabled = body["enabled"] as? Bool {
                settings.soundEnabled = enabled
                saveSettings()
                refreshMenuUI()
            }
        case "setMode":
            if let mode = body["mode"] as? String {
                settings.activeMode = mode
                saveSettings()
                positionPanel(animate: isPanelVisible)
                if mode == "chess" {
                    pushChessQueueToJS()
                    prefetchChessPuzzleIfNeeded()
                }
            }
        case "requestChessPuzzles":
            pushChessQueueToJS()
            prefetchChessPuzzleIfNeeded()
        case "setChessFilters":
            let rawThemes = (body["themes"] as? [String])?.filter { !$0.isEmpty } ?? []
            let elo = (body["eloRange"] as? String) ?? "any"
            settings.chessThemes = rawThemes.isEmpty ? ["backRankMate", "fork"] : rawThemes
            settings.chessEloRange = elo.isEmpty ? "any" : elo
            saveSettings()
            chessStore.queue.removeAll { !puzzleMatchesFilter($0) }
            saveChessQueue()
            pushChessQueueToJS(replace: true)
            prefetchChessPuzzleIfNeeded()
        case "consumeChessPuzzle":
            let url = (body["url"] as? String) ?? ""
            let fen = (body["fen"] as? String) ?? ""
            consumeChessPuzzle(url: url, fen: fen)
            prefetchChessPuzzleIfNeeded()
        case "dismiss":
            dismissedTurnStartedAt = currentState.turnStartedAt ?? 0
            if currentState.testUntil != nil {
                currentState.testUntil = nil
                writeState(currentState)
            }
            hidePopupImmediately(restoreFocus: true)
        default:
            break
        }
    }

    // MARK: - Polling & Lifecycle

    func fileMtime(_ url: URL) -> Date? {
        (try? FileManager.default.attributesOfItem(atPath: url.path)[.modificationDate]) as? Date
    }

    func loadState(force: Bool = false) {
        let mtime = fileMtime(stateURL)
        if !force && mtime == lastStateMtime { return }
        lastStateMtime = mtime
        if let data = try? Data(contentsOf: stateURL),
           let decoded = try? JSONDecoder().decode(AgentState.self, from: data) {
            currentState = decoded
            refreshMenuUI()
        }
    }

    func writeState(_ st: AgentState) {
        try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(st) {
            let tmp = dataDir.appendingPathComponent("state.json.tmp")
            try? data.write(to: tmp)
            _ = try? FileManager.default.replaceItemAt(stateURL, withItemAt: tmp)
            lastStateMtime = fileMtime(stateURL)
        }
    }

    func loadSettings(force: Bool = false) {
        let mtime = fileMtime(settingsURL)
        if !force && mtime == lastSettingsMtime { return }
        lastSettingsMtime = mtime
        if let data = try? Data(contentsOf: settingsURL),
           let decoded = try? JSONDecoder().decode(DinoSettings.self, from: data) {
            settings.popupEnabled = decoded.popupEnabled ?? settings.popupEnabled ?? true
            settings.popupDelayMs = decoded.popupDelayMs ?? settings.popupDelayMs ?? 1500
            settings.popupPosition = decoded.popupPosition ?? settings.popupPosition ?? "bottom-right"
            settings.soundEnabled = decoded.soundEnabled ?? settings.soundEnabled ?? true
            settings.postureReminder = decoded.postureReminder ?? settings.postureReminder ?? true
            settings.hideOnClickAway = decoded.hideOnClickAway ?? settings.hideOnClickAway ?? true
            settings.activeMode = decoded.activeMode ?? settings.activeMode ?? "dino"
            if let themes = decoded.chessThemes, !themes.isEmpty {
                settings.chessThemes = themes
            } else if settings.chessThemes == nil || settings.chessThemes!.isEmpty {
                settings.chessThemes = ["backRankMate", "fork"]
            }
            if let elo = decoded.chessEloRange, !elo.isEmpty {
                settings.chessEloRange = elo
            } else if settings.chessEloRange == nil {
                settings.chessEloRange = "any"
            }
            settings.chessMaxMoves = decoded.chessMaxMoves ?? settings.chessMaxMoves ?? 0
            settings.chessTitleFilter = decoded.chessTitleFilter ?? settings.chessTitleFilter ?? ""
            settings.highScore = max(decoded.highScore ?? 0, settings.highScore ?? 0)
            settings.totalGames = max(decoded.totalGames ?? 0, settings.totalGames ?? 0)
            refreshMenuUI()
            pushSettingsToJS()
        }
    }

    func saveSettings() {
        try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        let enc = JSONEncoder()
        enc.outputFormatting = [.prettyPrinted, .sortedKeys]
        if let data = try? enc.encode(settings) {
            let tmp = dataDir.appendingPathComponent("settings.json.tmp")
            try? data.write(to: tmp)
            _ = try? FileManager.default.replaceItemAt(settingsURL, withItemAt: tmp)
            lastSettingsMtime = fileMtime(settingsURL)
        }
    }

    func tick() {
        loadSettings()
        loadState()

        let nowMs = Date().timeIntervalSince1970 * 1000.0

        // Check active preview test first
        if let testUntil = currentState.testUntil {
            if nowMs < testUntil {
                if !isPanelVisible {
                    showPopup(isTest: true)
                }
                return
            } else {
                currentState.testUntil = nil
                writeState(currentState)
                if currentState.status != "thinking" && isPanelVisible && !isClosingForDone {
                    closePopupForDone()
                }
                return
            }
        }

        let updatedAt = currentState.updatedAt ?? 0
        let isStale = (nowMs - updatedAt) > 10 * 60 * 1000 // 10 min safety timeout
        let isWaiting = (currentState.status == "waiting_for_user") && !isStale
        let isThinking = (currentState.status == "thinking") && !isStale

        if isWaiting {
            if isPanelVisible && !isClosingForDone {
                closePopupForDecision(reason: currentState.waitingReason ?? "Your Dino run is paused — returning you to Antigravity…")
            }
            return
        }

        if isThinking {
            guard settings.popupEnabled ?? true else {
                if isPanelVisible && !isManualOpen { hidePopupImmediately(restoreFocus: false, preserveRun: false) }
                return
            }
            // If user opened Free Play before a new turn started, hand off so it auto-closes when done
            if isManualOpen && isPanelVisible {
                isManualOpen = false
            }
            let turnStart = currentState.turnStartedAt ?? updatedAt
            if dismissedTurnStartedAt == turnStart && turnStart > 0 {
                return
            }

            // If user starts typing after submitting the prompt (e.g. queuing a follow-up
            // or typing in another tab), cancel the popup for this turn so we never interrupt.
            if !isPanelVisible && !isClosingForDone && !pausedForDecision && turnStart > 0 {
                let secsSinceKey = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .keyDown)
                let lastKeyMs = nowMs - (secsSinceKey * 1000.0)
                if lastKeyMs > (turnStart + 350) {
                    dismissedTurnStartedAt = turnStart
                    return
                }
            }

            let delayMs = pausedForDecision ? 0.0 : Double(settings.popupDelayMs ?? 1500)
            if (nowMs - turnStart) >= delayMs {
                if !isPanelVisible && !isClosingForDone {
                    let secsSinceKey = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .keyDown)
                    if !pausedForDecision && delayMs >= 1000 && secsSinceKey < 1.0 {
                        dismissedTurnStartedAt = turnStart
                        return
                    }
                    let onlyOverAntigravity = settings.hideOnClickAway ?? true
                    if !onlyOverAntigravity || isAntigravityFrontmost(NSWorkspace.shared.frontmostApplication) {
                        let wasPaused = pausedForDecision
                        pausedForDecision = false
                        showPopup(isTest: false, resumed: wasPaused)
                    }
                }
            }
        } else {
            pausedForDecision = false
            if isPanelVisible && !isClosingForDone && !isManualOpen {
                closePopupForDone()
            }
        }
    }

    func isAntigravityFrontmost(_ app: NSRunningApplication?) -> Bool {
        guard let app = app else { return false }
        let name = (app.localizedName ?? "").lowercased()
        let bundle = (app.bundleIdentifier ?? "").lowercased()
        return name.contains("antigravity")
            || bundle.contains("antigravity")
            || name.contains("electron")
            || bundle.contains("codeium")
            || bundle.contains("windsurf")
            || bundle.contains("vscode")
    }

    func showPopup(isTest: Bool, resumed: Bool = false, forceFocus: Bool = false) {
        guard webViewLoaded else { return }
        isClosingForDone = false
        isPanelVisible = true
        panel.level = .floating
        positionPanel()

        let front = NSWorkspace.shared.frontmostApplication
        if front?.processIdentifier != getpid() {
            previousApp = front
        }

        let shouldFocus = forceFocus || isTest || isAntigravityFrontmost(previousApp)
        panel.alphaValue = 0.0

        if shouldFocus {
            didActivateSelf = true
            NSApp.activate(ignoringOtherApps: true)
            panel.makeKeyAndOrderFront(nil)
            panel.makeFirstResponder(webView)
        } else {
            didActivateSelf = false
            panel.orderFrontRegardless()
        }

        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.16
            panel.animator().alphaValue = 1.0
        }

        let turnStart = currentState.turnStartedAt ?? (Date().timeIntervalSince1970 * 1000.0)
        let hs = settings.highScore ?? 0
        let sound = settings.soundEnabled ?? true
        let posture = settings.postureReminder ?? true
        let mode = settings.activeMode ?? "dino"
        let themesJSON = chessThemesJSON()
        let elo = settings.chessEloRange ?? "any"
        let js = "window.__onPopupShow && window.__onPopupShow({turnStartedAt:\(turnStart),highScore:\(hs),soundEnabled:\(sound ? "true" : "false"),postureReminder:\(posture ? "true" : "false"),mode:\"\(mode)\",chessThemes:\(themesJSON),chessEloRange:\"\(elo)\",isTest:\(isTest ? "true" : "false"),resumed:\(resumed ? "true" : "false")});"
        webView.evaluateJavaScript(js, completionHandler: nil)
        refreshMenuUI()
    }

    func closePopupForDecision(reason: String) {
        isClosingForDone = true
        pausedForDecision = true
        let escaped = reason.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
        webView.evaluateJavaScript("window.__onWaitingForUser && window.__onWaitingForUser(\"\(escaped)\");", completionHandler: nil)

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in
            guard let self = self, self.isClosingForDone else { return }
            NSAnimationContext.runAnimationGroup({ ctx in
                ctx.duration = 0.18
                self.panel.animator().alphaValue = 0.0
            }, completionHandler: {
                self.hidePopupImmediately(restoreFocus: true, preserveRun: true)
            })
        }
    }

    func closePopupForDone() {
        isClosingForDone = true
        pausedForDecision = false
        webView.evaluateJavaScript("window.__onAgentDone && window.__onAgentDone();", completionHandler: nil)

        // Brief green "Ready!" confirmation then smooth fade-out and focus return
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            guard let self = self, self.isClosingForDone else { return }
            NSAnimationContext.runAnimationGroup({ ctx in
                ctx.duration = 0.18
                self.panel.animator().alphaValue = 0.0
            }, completionHandler: {
                self.hidePopupImmediately(restoreFocus: true, preserveRun: false)
            })
        }
    }

    func hidePopupImmediately(restoreFocus: Bool, preserveRun: Bool = false) {
        isClosingForDone = false
        isManualOpen = false
        isPanelVisible = false
        panel.level = .floating
        panel.orderOut(nil)
        panel.alphaValue = 1.0
        webView.evaluateJavaScript("window.__onPopupHide && window.__onPopupHide(\(preserveRun ? "true" : "false"));", completionHandler: nil)
        refreshMenuUI()

        if restoreFocus && didActivateSelf {
            didActivateSelf = false
            previousApp?.activate(options: [])
        }
    }

    func pushSettingsToJS() {
        guard webViewLoaded else { return }
        let hs = settings.highScore ?? 0
        let sound = settings.soundEnabled ?? true
        let posture = settings.postureReminder ?? true
        let mode = settings.activeMode ?? "dino"
        let themesJSON = chessThemesJSON()
        let elo = settings.chessEloRange ?? "any"
        let js = "window.__applySettings && window.__applySettings({highScore:\(hs),soundEnabled:\(sound ? "true" : "false"),postureReminder:\(posture ? "true" : "false"),mode:\"\(mode)\",chessThemes:\(themesJSON),chessEloRange:\"\(elo)\"});"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    // MARK: - Themed & ELO-Filtered Chess Puzzle Queue

    func activeChessThemes() -> [String] {
        let t = (settings.chessThemes ?? []).filter { !$0.isEmpty }
        return t.isEmpty ? ["backRankMate", "fork"] : t
    }

    func chessThemesJSON() -> String {
        let t = activeChessThemes()
        if let data = try? JSONEncoder().encode(t),
           let s = String(data: data, encoding: .utf8) {
            return s
        }
        return "[\"backRankMate\",\"fork\"]"
    }

    func humanTitleForTheme(_ theme: String) -> String {
        switch theme {
        case "backRankMate": return "Back Rank Mate"
        case "fork": return "Fork"
        case "pin": return "Pin"
        case "skewer": return "Skewer"
        case "mateIn1": return "Mate in 1"
        case "mateIn2": return "Mate in 2"
        default: return "Tactical Puzzle"
        }
    }

    func loadChessQueue() {
        if let data = try? Data(contentsOf: chessQueueURL),
           let decoded = try? JSONDecoder().decode(ChessQueueStore.self, from: data) {
            chessStore = decoded
            let beforeCount = chessStore.queue.count
            chessStore.queue.removeAll { !puzzleMatchesFilter($0) }
            if chessStore.queue.count != beforeCount {
                saveChessQueue()
            }
        }
    }

    func saveChessQueue() {
        try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        // Keep seen history bounded to last 500 puzzles
        if chessStore.seen.count > 500 {
            chessStore.seen = Array(chessStore.seen.suffix(500))
        }
        if let data = try? JSONEncoder().encode(chessStore) {
            let tmp = dataDir.appendingPathComponent("chess-queue.json.tmp")
            try? data.write(to: tmp)
            _ = try? FileManager.default.replaceItemAt(chessQueueURL, withItemAt: tmp)
        }
    }

    func countPlayerMoves(inPgn pgn: String) -> Int {
        var s = pgn.replacingOccurrences(of: "\\[[^\\]]*\\]", with: " ", options: .regularExpression)
        s = s.replacingOccurrences(of: "\\{[^}]*\\}", with: " ", options: .regularExpression)
        for _ in 0..<4 {
            let next = s.replacingOccurrences(of: "\\([^()]*\\)", with: " ", options: .regularExpression)
            if next == s { break }
            s = next
        }
        s = s.replacingOccurrences(of: "\\$\\d+", with: " ", options: .regularExpression)
        s = s.replacingOccurrences(of: "\\d+\\.+", with: " ", options: .regularExpression)
        s = s.replacingOccurrences(of: "\\b(1-0|0-1|1/2-1/2)\\b", with: " ", options: .regularExpression)
        s = s.replacingOccurrences(of: "\\*", with: " ", options: .regularExpression)
        let tokens = s.split(whereSeparator: { $0.isWhitespace }).filter { $0.count >= 2 }
        return (tokens.count + 1) / 2
    }

    func parseEloRange() -> (Int, Int)? {
        let raw = (settings.chessEloRange ?? "any").trimmingCharacters(in: .whitespacesAndNewlines)
        if raw.isEmpty || raw == "any" { return nil }
        let parts = raw.split(separator: "-")
        if parts.count == 2, let lo = Int(parts[0]), let hi = Int(parts[1]) {
            return (lo, hi)
        }
        return nil
    }

    func puzzleMatchesFilter(_ item: ChessPuzzleItem) -> Bool {
        let selected = activeChessThemes()
        let isChessCom = (item.source == "Chess.com") || ((item.url ?? "").contains("chess.com"))

        if isChessCom {
            if !selected.contains("chesscom") { return false }
        } else {
            let itemThemes = item.themes ?? []
            let hasMatch = itemThemes.contains { selected.contains($0) }
            if !hasMatch { return false }
        }

        if let (lo, hi) = parseEloRange(), let rating = item.rating, rating > 0 {
            if rating < lo || rating > hi { return false }
        }

        let maxMoves = settings.chessMaxMoves ?? 0
        if maxMoves > 0 {
            if let uci = item.uciMoves {
                let toks = uci.split(whereSeparator: { $0.isWhitespace })
                let playerMoves = max(0, toks.count - 1 + 1) / 2
                if playerMoves == 0 || playerMoves > maxMoves { return false }
            } else if let pgn = item.pgn {
                let moves = countPlayerMoves(inPgn: pgn)
                if moves == 0 || moves > maxMoves { return false }
            }
        }

        let kw = (settings.chessTitleFilter ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if !kw.isEmpty {
            let title = (item.title ?? "").lowercased()
            if !title.contains(kw) { return false }
        }
        return true
    }

    func prefetchChessPuzzleIfNeeded() {
        if chessFetchInFlight || chessStore.queue.count >= 16 { return }
        let themes = activeChessThemes()
        let theme = themes[chessThemeCursor % themes.count]
        chessThemeCursor += 1

        if theme == "chesscom" {
            fetchChessComPuzzle()
        } else {
            let randomOffset = Int.random(in: 0..<2500)
            fetchLichessTheme(theme: theme, offset: randomOffset, allowFallbackOffset: true)
        }
    }

    func fetchLichessTheme(theme: String, offset: Int, allowFallbackOffset: Bool) {
        let encoded = theme.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? theme
        let urlStr = "https://datasets-server.huggingface.co/search?dataset=Lichess/chess-puzzles&config=default&split=train&query=\(encoded)&offset=\(offset)&length=80"
        guard let url = URL(string: urlStr) else { return }

        chessFetchInFlight = true
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        req.setValue("AntigravityDino/1.3 (https://github.com/Shrey-55/antigravity-dino)", forHTTPHeaderField: "User-Agent")

        URLSession.shared.dataTask(with: req) { [weak self] data, response, _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.chessFetchInFlight = false

                guard let data = data,
                      let http = response as? HTTPURLResponse, http.statusCode == 200,
                      let decoded = try? JSONDecoder().decode(HFSearchResponse.self, from: data),
                      let rows = decoded.rows, !rows.isEmpty else {
                    if allowFallbackOffset && offset > 0 {
                        self.fetchLichessTheme(theme: theme, offset: 0, allowFallbackOffset: false)
                    }
                    return
                }

                var added = 0
                let shuffled = rows.shuffled()
                for wrapper in shuffled {
                    if self.chessStore.queue.count >= 16 || added >= 8 { break }
                    guard let r = wrapper.row,
                          let pid = r.PuzzleId, !pid.isEmpty,
                          let fen = r.FEN, !fen.isEmpty,
                          let moves = r.Moves, !moves.isEmpty else { continue }

                    let puzzleURL = "https://lichess.org/training/\(pid)"
                    if self.chessStore.seen.contains(puzzleURL) || self.chessStore.queue.contains(where: { ($0.url ?? $0.fen) == puzzleURL }) {
                        continue
                    }

                    let item = ChessPuzzleItem(
                        title: self.humanTitleForTheme(theme),
                        url: puzzleURL,
                        fen: fen,
                        pgn: nil,
                        uciMoves: moves,
                        rating: r.Rating,
                        themes: r.Themes ?? [theme],
                        source: "Lichess"
                    )
                    if !self.puzzleMatchesFilter(item) { continue }
                    self.chessStore.queue.append(item)
                    added += 1
                }

                if added == 0 && allowFallbackOffset && offset > 0 {
                    self.fetchLichessTheme(theme: theme, offset: 0, allowFallbackOffset: false)
                    return
                }

                if added > 0 {
                    self.chessStore.queue.shuffle()
                    self.saveChessQueue()
                    self.pushChessQueueToJS()
                }

                // Immediately pull the next selected theme so mixed filters (e.g. Back Rank + Fork)
                // populate both themes right away without waiting 6.5s
                if self.chessStore.queue.count < 12 && self.activeChessThemes().count > 1 {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
                        self?.prefetchChessPuzzleIfNeeded()
                    }
                }
            }
        }.resume()
    }

    func fetchChessComPuzzle() {
        guard let url = URL(string: "https://api.chess.com/pub/puzzle/random") else { return }

        chessFetchInFlight = true
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        req.setValue("AntigravityDino/1.3 (https://github.com/Shrey-55/antigravity-dino)", forHTTPHeaderField: "User-Agent")

        URLSession.shared.dataTask(with: req) { [weak self] data, response, _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.chessFetchInFlight = false
                guard let data = data,
                      let http = response as? HTTPURLResponse, http.statusCode == 200,
                      var item = try? JSONDecoder().decode(ChessPuzzleItem.self, from: data),
                      let fen = item.fen, !fen.isEmpty,
                      let pgn = item.pgn, !pgn.isEmpty else { return }

                item.source = "Chess.com"
                item.themes = ["chesscom"]

                let key = item.url ?? fen
                if self.chessStore.seen.contains(key) || self.chessStore.queue.contains(where: { ($0.url ?? $0.fen) == key }) {
                    return
                }
                if !self.puzzleMatchesFilter(item) {
                    return
                }
                self.chessStore.queue.append(item)
                self.saveChessQueue()
                self.pushChessQueueToJS()
            }
        }.resume()
    }

    func consumeChessPuzzle(url: String, fen: String) {
        let key = !url.isEmpty ? url : fen
        if !key.isEmpty && !chessStore.seen.contains(key) {
            chessStore.seen.append(key)
        }
        chessStore.queue.removeAll { ($0.url ?? $0.fen) == key || $0.fen == fen }
        saveChessQueue()
    }

    func pushChessQueueToJS(replace: Bool = false) {
        guard webViewLoaded else { return }
        let filtered = chessStore.queue.filter { puzzleMatchesFilter($0) }
        if !replace && filtered.isEmpty { return }
        guard let data = try? JSONEncoder().encode(filtered),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.__enqueueChessPuzzles && window.__enqueueChessPuzzles(\(json), \(replace ? "true" : "false"));", completionHandler: nil)
    }
}

// MARK: - Entry Point

let args = CommandLine.arguments
var htmlPath = ""
var dataDirPath = (NSHomeDirectory() as NSString).appendingPathComponent(".gemini/antigravity-dino-data")

var i = 1
while i < args.count {
    if args[i] == "--html" && i + 1 < args.count {
        htmlPath = args[i + 1]
        i += 2
    } else if args[i] == "--data-dir" && i + 1 < args.count {
        dataDirPath = args[i + 1]
        i += 2
    } else {
        i += 1
    }
}

if htmlPath.isEmpty {
    let execURL = URL(fileURLWithPath: args[0]).resolvingSymlinksInPath()
    let pluginRoot = execURL.deletingLastPathComponent().deletingLastPathComponent()
    htmlPath = pluginRoot.appendingPathComponent("ui/popup.html").path
}

let app = NSApplication.shared
let delegate = DinoPopupApp(htmlPath: htmlPath, dataDirPath: dataDirPath)
app.delegate = delegate
app.run()
