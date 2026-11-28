import Foundation
import AppKit
import Combine
import UniformTypeIdentifiers

enum SidebarItem: Hashable {
    case deck(UUID)
    case browse
    case stats
}

@MainActor
final class Store: ObservableObject {
    @Published var library: Library { didSet { scheduleSave() } }
    @Published var now = Date()

    // UI state
    @Published var selection: SidebarItem?
    @Published var studyingDeck: UUID?
    @Published var showNewDeck = false
    @Published var showAddCard = false
    @Published var editingDeck: Deck?
    @Published var deckPendingDeletion: Deck?

    static let learnAhead: TimeInterval = 20 * 60

    private var undoStack: [(card: Card, logID: UUID)] = []
    private var saveTask: Task<Void, Never>?
    private var terminationObserver: NSObjectProtocol?
    let fileURL: URL

    init() {
        let fm = FileManager.default
        let dir = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Recall", isDirectory: true)
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        fileURL = dir.appendingPathComponent("collection.json")

        if let data = try? Data(contentsOf: fileURL) {
            if let lib = try? JSONDecoder().decode(Library.self, from: data) {
                library = lib
            } else {
                // Never silently overwrite an unreadable collection.
                let backup = dir.appendingPathComponent("collection-unreadable-\(Int(Date().timeIntervalSince1970)).json")
                try? fm.copyItem(at: fileURL, to: backup)
                library = Store.sampleLibrary()
            }
        } else {
            library = Store.sampleLibrary()
        }

        selection = sortedDecks.first.map { .deck($0.id) }
        Timer.publish(every: 15, on: .main, in: .common).autoconnect().assign(to: &$now)
        terminationObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.willTerminateNotification, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.saveNow() }
        }
        scheduleSave()
    }

    // MARK: Persistence

    private func scheduleSave() {
        saveTask?.cancel()
        saveTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(600))
            guard !Task.isCancelled else { return }
            self?.saveNow()
        }
    }

    func saveNow() {
        do {
            let data = try JSONEncoder().encode(library)
            try data.write(to: fileURL, options: .atomic)
        } catch {
            NSLog("Recall: failed to save collection: \(error)")
        }
    }

    // MARK: Queries

    var sortedDecks: [Deck] {
        library.decks.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    var selectedDeckID: UUID? {
        if case .deck(let id)? = selection, deck(id) != nil { return id }
        return nil
    }

    func deck(_ id: UUID) -> Deck? { library.decks.first { $0.id == id } }
    func deckName(_ id: UUID) -> String { deck(id)?.name ?? "—" }
    func card(_ id: UUID) -> Card? { library.cards.first { $0.id == id } }
    func cards(in deckID: UUID) -> [Card] { library.cards.filter { $0.deckID == deckID } }

    private func doneToday(_ deckID: UUID, now: Date) -> (new: Int, review: Int) {
        let start = Calendar.current.startOfDay(for: now)
        var n = 0, r = 0
        for log in library.logs.reversed() {
            if log.date < start { break }
            guard log.deckID == deckID else { continue }
            if log.stateBefore == .new { n += 1 } else if log.stateBefore == .review { r += 1 }
        }
        return (n, r)
    }

    func counts(for deckID: UUID, now: Date? = nil) -> DeckCounts {
        let now = now ?? self.now
        guard let deck = deck(deckID) else { return DeckCounts() }
        let done = doneToday(deckID, now: now)
        var c = DeckCounts()
        var newAvail = 0, reviewDue = 0
        let ahead = now.addingTimeInterval(Self.learnAhead)
        for card in library.cards where card.deckID == deckID && !card.suspended {
            switch card.state {
            case .new: newAvail += 1
            case .learning, .relearning: if card.due <= ahead { c.learning += 1 }
            case .review: if card.due <= now { reviewDue += 1 }
            }
        }
        c.new = max(0, min(newAvail, deck.newPerDay - done.new))
        c.review = max(0, min(reviewDue, deck.reviewsPerDay - done.review))
        return c
    }

    /// Picks the next card to show: due learning cards, then reviews, then new cards,
    /// then learning cards within the learn-ahead window.
    func nextCard(in deckID: UUID, now: Date = Date()) -> Card? {
        guard let deck = deck(deckID) else { return nil }
        let done = doneToday(deckID, now: now)
        let pool = library.cards.filter { $0.deckID == deckID && !$0.suspended }
        let learning = pool
            .filter { $0.state == .learning || $0.state == .relearning }
            .min { $0.due < $1.due }
        if let c = learning, c.due <= now { return c }
        if done.review < deck.reviewsPerDay,
           let c = pool.filter({ $0.state == .review && $0.due <= now }).min(by: { $0.due < $1.due }) {
            return c
        }
        if done.new < deck.newPerDay,
           let c = pool.filter({ $0.state == .new }).min(by: { $0.created < $1.created }) {
            return c
        }
        if let c = learning, c.due <= now.addingTimeInterval(Self.learnAhead) { return c }
        return nil
    }

    func nextLearningDue(in deckID: UUID) -> Date? {
        library.cards
            .filter { $0.deckID == deckID && !$0.suspended && ($0.state == .learning || $0.state == .relearning) }
            .map(\.due).min()
    }

    // MARK: Studying

    func answer(_ cardID: UUID, rating: Rating, timeTaken: TimeInterval) {
        guard let i = library.cards.firstIndex(where: { $0.id == cardID }) else { return }
        let now = Date()
        let before = library.cards[i]
        let after = Scheduler.answer(before, rating, now: now)
        let log = ReviewLog(cardID: cardID, deckID: before.deckID, date: now, rating: rating,
                            stateBefore: before.state, interval: after.interval,
                            timeTaken: min(timeTaken, 60))
        var lib = library
        lib.cards[i] = after
        lib.logs.append(log)
        library = lib
        undoStack.append((before, log.id))
        if undoStack.count > 100 { undoStack.removeFirst() }
    }

    var canUndo: Bool { !undoStack.isEmpty }

    @discardableResult
    func undo() -> Card? {
        guard let last = undoStack.popLast() else { return nil }
        var lib = library
        if let i = lib.cards.firstIndex(where: { $0.id == last.card.id }) { lib.cards[i] = last.card }
        lib.logs.removeAll { $0.id == last.logID }
        library = lib
        return last.card
    }

    // MARK: Editing

    @discardableResult
    func addDeck(named name: String) -> Deck {
        let deck = Deck(name: name.trimmingCharacters(in: .whitespacesAndNewlines))
        library.decks.append(deck)
        return deck
    }

    func updateDeck(_ deck: Deck) {
        guard let i = library.decks.firstIndex(where: { $0.id == deck.id }) else { return }
        library.decks[i] = deck
    }

    func deleteDeck(_ id: UUID) {
        var lib = library
        lib.decks.removeAll { $0.id == id }
        lib.cards.removeAll { $0.deckID == id }
        lib.logs.removeAll { $0.deckID == id }
        library = lib
        undoStack.removeAll()
        if studyingDeck == id { studyingDeck = nil }
        if selection == .deck(id) { selection = sortedDecks.first.map { .deck($0.id) } }
    }

    func addCard(front: String, back: String, deckID: UUID, reversed: Bool) {
        var new = [Card(deckID: deckID, front: front, back: back)]
        if reversed {
            var r = Card(deckID: deckID, front: back, back: front)
            r.created = r.created.addingTimeInterval(0.001)
            new.append(r)
        }
        library.cards.append(contentsOf: new)
    }

    func updateCard(_ card: Card) {
        guard let i = library.cards.firstIndex(where: { $0.id == card.id }) else { return }
        var c = card
        c.modified = Date()
        library.cards[i] = c
    }

    func deleteCards(_ ids: Set<UUID>) {
        library.cards.removeAll { ids.contains($0.id) }
        undoStack.removeAll { ids.contains($0.card.id) }
    }

    func toggleSuspend(_ ids: Set<UUID>) {
        let selected = library.cards.filter { ids.contains($0.id) }
        let suspend = !selected.allSatisfy(\.suspended)
        var lib = library
        for i in lib.cards.indices where ids.contains(lib.cards[i].id) { lib.cards[i].suspended = suspend }
        library = lib
    }

    func resetCards(_ ids: Set<UUID>) {
        var lib = library
        for i in lib.cards.indices where ids.contains(lib.cards[i].id) {
            var c = lib.cards[i]
            c.state = .new; c.due = Date(); c.interval = 0; c.ease = 2.5
            c.step = 0; c.reps = 0; c.lapses = 0
            lib.cards[i] = c
        }
        library = lib
    }

    // MARK: Import / Export

    func importFile(_ url: URL, into deckID: UUID) throws -> Int {
        let data = try Data(contentsOf: url)
        guard let text = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) else {
            throw CocoaError(.fileReadInapplicableStringEncoding)
        }
        let base = Date()
        var newCards: [Card] = []
        for row in DelimitedParser.parse(text) where row.count >= 2 {
            let front = DelimitedParser.cleanHTML(row[0])
            let back = DelimitedParser.cleanHTML(row[1])
            guard !front.isEmpty else { continue }
            var card = Card(deckID: deckID, front: front, back: back)
            card.created = base.addingTimeInterval(Double(newCards.count) * 0.001)
            newCards.append(card)
        }
        library.cards.append(contentsOf: newCards)
        return newCards.count
    }

    func exportDeck(_ deckID: UUID, to url: URL) throws {
        func esc(_ s: String) -> String {
            s.replacingOccurrences(of: "\t", with: " ").replacingOccurrences(of: "\n", with: "<br>")
        }
        let lines = ["#separator:tab", "#html:true"]
            + cards(in: deckID).sorted { $0.created < $1.created }.map { esc($0.front) + "\t" + esc($0.back) }
        try lines.joined(separator: "\n").write(to: url, atomically: true, encoding: .utf8)
    }

    func importInteractive() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.plainText, .commaSeparatedText, .tabSeparatedText, .text]
        panel.allowsMultipleSelection = false
        panel.message = "Choose a tab- or comma-separated file (front, back per line)."
        panel.prompt = "Import"

        let decks = sortedDecks
        let popup = NSPopUpButton(frame: .zero, pullsDown: false)
        popup.menu?.addItem(NSMenuItem(title: "New deck (named after file)", action: nil, keyEquivalent: ""))
        for d in decks { popup.menu?.addItem(NSMenuItem(title: d.name, action: nil, keyEquivalent: "")) }
        if let sel = selectedDeckID, let i = decks.firstIndex(where: { $0.id == sel }) { popup.selectItem(at: i + 1) }
        let stack = NSStackView(views: [NSTextField(labelWithString: "Import into:"), popup])
        stack.edgeInsets = NSEdgeInsets(top: 10, left: 10, bottom: 10, right: 10)
        panel.accessoryView = stack
        panel.isAccessoryViewDisclosed = true

        guard panel.runModal() == .OK, let url = panel.url else { return }
        let idx = popup.indexOfSelectedItem
        let deckID = idx <= 0 ? addDeck(named: url.deletingPathExtension().lastPathComponent).id : decks[idx - 1].id
        do {
            let n = try importFile(url, into: deckID)
            selection = .deck(deckID)
            studyingDeck = nil
            showAlert("Imported \(n) card\(n == 1 ? "" : "s")", "Added to “\(deckName(deckID))”.")
        } catch {
            showAlert("Import failed", error.localizedDescription)
        }
    }

    func exportInteractive(_ deckID: UUID) {
        let panel = NSSavePanel()
        panel.allowedContentTypes = [.plainText]
        panel.nameFieldStringValue = "\(deckName(deckID)).txt"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do { try exportDeck(deckID, to: url) } catch { showAlert("Export failed", error.localizedDescription) }
    }

    private func showAlert(_ title: String, _ message: String) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = message
        alert.runModal()
    }

    // MARK: Sample data

    static func sampleLibrary() -> Library {
        var lib = Library()
        let welcome = Deck(name: "Welcome to Recall")
        let capitals = Deck(name: "World Capitals")
        lib.decks = [welcome, capitals]
        let tips: [(String, String)] = [
            ("How do I reveal the answer?", "Press **Space** or **Return**."),
            ("How do I grade myself?", "Press **1** Again · **2** Hard · **3** Good · **4** Easy.\nSpace / Return also means *Good*."),
            ("How do I add cards?", "Press **⌘N**, or use the **+** button in the toolbar."),
            ("Can I format text?", "Yes — **bold**, *italic*, `code` and [links](https://apple.com) using Markdown."),
            ("How do I undo an answer?", "Press **⌘Z** while studying."),
            ("How do I import cards?", "**⌘⇧I** imports tab- or comma-separated text, including Anki *Notes in Plain Text* exports."),
            ("How do I edit the current card?", "Press **E** while studying."),
        ]
        let caps: [(String, String)] = [
            ("France", "Paris"), ("Japan", "Tokyo"), ("Brazil", "Brasília"), ("Canada", "Ottawa"),
            ("Australia", "Canberra"), ("Kenya", "Nairobi"), ("Egypt", "Cairo"), ("Germany", "Berlin"),
            ("Argentina", "Buenos Aires"), ("South Korea", "Seoul"), ("Turkey", "Ankara"), ("Norway", "Oslo"),
            ("Peru", "Lima"), ("Vietnam", "Hanoi"), ("New Zealand", "Wellington"),
        ]
        let base = Date()
        for (i, t) in tips.enumerated() {
            var c = Card(deckID: welcome.id, front: t.0, back: t.1)
            c.created = base.addingTimeInterval(Double(i) * 0.001)
            lib.cards.append(c)
        }
        for (i, t) in caps.enumerated() {
            var c = Card(deckID: capitals.id, front: "What is the capital of **\(t.0)**?", back: t.1)
            c.created = base.addingTimeInterval(Double(i) * 0.001)
            lib.cards.append(c)
        }
        return lib
    }
}
