import SwiftUI

struct BrowserView: View {
    @EnvironmentObject var store: Store
    @State private var search = ""
    @State private var deckFilter: UUID?
    @State private var selection = Set<UUID>()
    @State private var sortOrder = [KeyPathComparator(\Card.created, order: .reverse)]

    private var rows: [Card] {
        store.library.cards
            .filter { card in
                (deckFilter == nil || card.deckID == deckFilter) &&
                (search.isEmpty
                    || card.front.localizedCaseInsensitiveContains(search)
                    || card.back.localizedCaseInsensitiveContains(search))
            }
            .sorted(using: sortOrder)
    }

    var body: some View {
        let rows = rows
        HSplitView {
            Table(rows, selection: $selection, sortOrder: $sortOrder) {
                TableColumn("Front", value: \.front) { Text($0.front.singleLine) }
                TableColumn("Back", value: \.back) { Text($0.back.singleLine) }
                TableColumn("Deck") { Text(store.deckName($0.deckID)) }
                TableColumn("State", value: \.state.rawValue) { card in
                    Text(card.suspended ? "Suspended" : card.state.label)
                        .foregroundStyle(card.suspended ? Color.orange : Color.primary)
                }
                .width(min: 70, ideal: 85)
                TableColumn("Due", value: \.due) { card in
                    Text(card.state == .new ? "New" : card.due.formatted(date: .abbreviated, time: .omitted))
                }
                .width(min: 80, ideal: 100)
                TableColumn("Interval", value: \.interval) { card in
                    Text(card.interval > 0 ? Scheduler.describeDays(card.interval) : "—")
                }
                .width(min: 55, ideal: 65)
                TableColumn("Ease", value: \.ease) { Text("\(Int(($0.ease * 100).rounded()))%") }
                    .width(min: 45, ideal: 55)
                TableColumn("Reviews", value: \.reps) { Text("\($0.reps)") }
                    .width(min: 50, ideal: 60)
            }
            .contextMenu(forSelectionType: UUID.self) { ids in
                Button("Suspend / Unsuspend") { store.toggleSuspend(ids) }
                Button("Forget (Reset to New)") { store.resetCards(ids) }
                Divider()
                Button("Delete", role: .destructive) {
                    store.deleteCards(ids)
                    selection.subtract(ids)
                }
            }
            .onDeleteCommand { deleteSelected() }
            .frame(minWidth: 520)

            editorPane
                .frame(minWidth: 280, idealWidth: 340, maxWidth: 520, maxHeight: .infinity)
        }
        .navigationTitle("Browse")
        .navigationSubtitle("\(rows.count) cards")
        .searchable(text: $search, prompt: "Search cards")
        .toolbar {
            ToolbarItem {
                Picker("Deck", selection: $deckFilter) {
                    Text("All Decks").tag(UUID?.none)
                    Divider()
                    ForEach(store.sortedDecks) { Text($0.name).tag(UUID?.some($0.id)) }
                }
                .frame(width: 180)
            }
            ToolbarItemGroup {
                Button { store.showAddCard = true } label: { Label("Add", systemImage: "plus") }
                    .help("Add Card")
                Button { store.toggleSuspend(selection) } label: { Label("Suspend", systemImage: "pause.circle") }
                    .disabled(selection.isEmpty)
                    .help("Suspend / Unsuspend")
                Button { store.resetCards(selection) } label: { Label("Forget", systemImage: "arrow.counterclockwise") }
                    .disabled(selection.isEmpty)
                    .help("Reset to New")
                Button(role: .destructive) { deleteSelected() } label: { Label("Delete", systemImage: "trash") }
                    .disabled(selection.isEmpty)
                    .help("Delete (⌫)")
            }
        }
    }

    private func deleteSelected() {
        store.deleteCards(selection)
        selection.removeAll()
    }

    @ViewBuilder private var editorPane: some View {
        if selection.count == 1, let id = selection.first, let card = store.card(id) {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    CardFieldsEditor(card: Binding(
                        get: { store.card(id) ?? card },
                        set: { store.updateCard($0) }
                    ))
                    Divider()
                    Grid(alignment: .leading, horizontalSpacing: 12, verticalSpacing: 6) {
                        info("Added", card.created.formatted(date: .abbreviated, time: .shortened))
                        info("State", card.suspended ? "Suspended (\(card.state.label))" : card.state.label)
                        if card.state != .new {
                            info("Due", card.due.formatted(date: .abbreviated, time: .shortened))
                            info("Interval", Scheduler.describeDays(card.interval))
                        }
                        info("Ease", "\(Int((card.ease * 100).rounded()))%")
                        info("Reviews", "\(card.reps)")
                        info("Lapses", "\(card.lapses)")
                    }
                    .font(.callout)
                    Divider()
                    Text("Preview").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
                    VStack(spacing: 12) {
                        RichText(text: card.front, size: 18)
                        Divider()
                        RichText(text: card.back, size: 16)
                    }
                    .frame(maxWidth: .infinity)
                    .padding()
                    .background(Color(nsColor: .textBackgroundColor), in: RoundedRectangle(cornerRadius: 8))
                }
                .padding()
            }
        } else {
            Text(selection.isEmpty ? "No card selected" : "\(selection.count) cards selected")
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    private func info(_ label: String, _ value: String) -> some View {
        GridRow {
            Text(label).foregroundStyle(.secondary)
            Text(value)
        }
    }
}

extension String {
    var singleLine: String {
        replacingOccurrences(of: "\n", with: " ")
    }
}
