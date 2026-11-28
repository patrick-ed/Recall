import SwiftUI

struct ContentView: View {
    @EnvironmentObject var store: Store

    var body: some View {
        NavigationSplitView {
            Sidebar()
                .navigationSplitViewColumnWidth(min: 220, ideal: 260)
        } detail: {
            switch store.selection {
            case .deck(let id)? where store.deck(id) != nil:
                DeckOverview(deckID: id).id(id)
            case .browse?:
                BrowserView()
            case .stats?:
                StatsView()
            default:
                EmptyStateView()
            }
        }
        .sheet(isPresented: $store.showNewDeck) { NewDeckSheet() }
        .sheet(isPresented: $store.showAddCard) {
            AddCardSheet(initialDeck: store.selectedDeckID ?? store.sortedDecks.first?.id)
        }
        .sheet(item: $store.editingDeck) { DeckOptionsSheet(deck: $0) }
        .alert(
            "Delete deck?",
            isPresented: Binding(get: { store.deckPendingDeletion != nil },
                                 set: { if !$0 { store.deckPendingDeletion = nil } }),
            presenting: store.deckPendingDeletion
        ) { deck in
            Button("Delete", role: .destructive) { store.deleteDeck(deck.id) }
            Button("Cancel", role: .cancel) {}
        } message: { deck in
            Text("“\(deck.name)” and its \(store.cards(in: deck.id).count) cards will be permanently deleted.")
        }
    }
}

struct Sidebar: View {
    @EnvironmentObject var store: Store

    var body: some View {
        List(selection: $store.selection) {
            Section("Decks") {
                ForEach(store.sortedDecks) { deck in
                    DeckRow(deck: deck, counts: store.counts(for: deck.id))
                        .tag(SidebarItem.deck(deck.id))
                        .contextMenu {
                            Button("Study") {
                                store.selection = .deck(deck.id)
                                store.studyingDeck = deck.id
                            }
                            Button("Options…") { store.editingDeck = deck }
                            Button("Export…") { store.exportInteractive(deck.id) }
                            Divider()
                            Button("Delete…", role: .destructive) { store.deckPendingDeletion = deck }
                        }
                }
            }
            Section("Tools") {
                Label("Browse", systemImage: "tablecells").tag(SidebarItem.browse)
                Label("Statistics", systemImage: "chart.bar.xaxis").tag(SidebarItem.stats)
            }
        }
        .toolbar {
            ToolbarItem {
                Button { store.showNewDeck = true } label: {
                    Label("New Deck", systemImage: "folder.badge.plus")
                }
                .help("New Deck (⇧⌘N)")
            }
        }
    }
}

struct DeckRow: View {
    let deck: Deck
    let counts: DeckCounts

    var body: some View {
        HStack {
            Label(deck.name, systemImage: "rectangle.stack")
                .lineLimit(1)
            Spacer()
            HStack(spacing: 6) {
                CountText(counts.new, .blue)
                CountText(counts.learning, .red)
                CountText(counts.review, .green)
            }
            .font(.caption.monospacedDigit().weight(.medium))
        }
    }
}

struct CountText: View {
    let value: Int
    let color: Color
    init(_ value: Int, _ color: Color) { self.value = value; self.color = color }
    var body: some View {
        Text("\(value)").foregroundStyle(value > 0 ? color : Color.secondary.opacity(0.5))
    }
}

struct EmptyStateView: View {
    @EnvironmentObject var store: Store
    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: "rectangle.stack.badge.plus")
                .font(.system(size: 48))
                .foregroundStyle(.secondary)
            Text(store.library.decks.isEmpty ? "Create a deck to get started" : "Select a deck")
                .font(.title2)
            if store.library.decks.isEmpty {
                Button("New Deck…") { store.showNewDeck = true }
                    .buttonStyle(.borderedProminent)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// Renders inline Markdown (bold, italic, code, links) while preserving line breaks.
struct RichText: View {
    let text: String
    var size: CGFloat = 24

    var body: some View {
        Text(attributed)
            .font(.system(size: size))
            .multilineTextAlignment(.center)
            .textSelection(.enabled)
            .fixedSize(horizontal: false, vertical: true)
    }

    private var attributed: AttributedString {
        (try? AttributedString(
            markdown: text,
            options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        )) ?? AttributedString(text)
    }
}

extension Rating {
    var color: Color {
        switch self {
        case .again: .red
        case .hard: .orange
        case .good: .green
        case .easy: .blue
        }
    }
}
