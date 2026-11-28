import SwiftUI
import AppKit

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

@main
struct RecallApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var store = Store()

    var body: some Scene {
        Window("Recall", id: "main") {
            ContentView()
                .environmentObject(store)
                .frame(minWidth: 900, minHeight: 600)
        }
        .defaultSize(width: 1100, height: 720)
        .commands {
            CommandGroup(replacing: .newItem) {
                Button("Add Card…") { store.showAddCard = true }
                    .keyboardShortcut("n")
                    .disabled(store.library.decks.isEmpty)
                Button("New Deck…") { store.showNewDeck = true }
                    .keyboardShortcut("n", modifiers: [.command, .shift])
                Divider()
                Button("Import Cards…") { store.importInteractive() }
                    .keyboardShortcut("i", modifiers: [.command, .shift])
                Button("Export Deck…") {
                    if let id = store.selectedDeckID { store.exportInteractive(id) }
                }
                .keyboardShortcut("e", modifiers: [.command, .shift])
                .disabled(store.selectedDeckID == nil)
            }
            CommandMenu("Go") {
                Button("Decks") {
                    store.studyingDeck = nil
                    store.selection = store.selectedDeckID.map { .deck($0) } ?? store.sortedDecks.first.map { .deck($0.id) }
                }
                .keyboardShortcut("1")
                Button("Browse") { store.selection = .browse }
                    .keyboardShortcut("2")
                Button("Statistics") { store.selection = .stats }
                    .keyboardShortcut("3")
            }
        }
    }
}
