import SwiftUI

struct DeckOverview: View {
    @EnvironmentObject var store: Store
    let deckID: UUID

    var body: some View {
        if store.studyingDeck == deckID {
            StudyView(deckID: deckID)
        } else {
            overview
        }
    }

    @ViewBuilder private var overview: some View {
        if let deck = store.deck(deckID) {
            let counts = store.counts(for: deckID, now: Date())
            let all = store.cards(in: deckID)
            let canStudy = store.nextCard(in: deckID) != nil
            VStack(spacing: 28) {
                Spacer()
                Text(deck.name)
                    .font(.system(size: 34, weight: .bold))
                    .multilineTextAlignment(.center)
                HStack(spacing: 48) {
                    CountBlock(title: "New", value: counts.new, color: .blue)
                    CountBlock(title: "Learning", value: counts.learning, color: .red)
                    CountBlock(title: "To Review", value: counts.review, color: .green)
                }
                if canStudy {
                    Button { store.studyingDeck = deckID } label: {
                        Text("Study Now").frame(minWidth: 160)
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.extraLarge)
                    .keyboardShortcut(.defaultAction)
                } else if all.isEmpty {
                    VStack(spacing: 10) {
                        Text("This deck is empty.").foregroundStyle(.secondary)
                        Button("Add Cards…") { store.showAddCard = true }
                            .buttonStyle(.borderedProminent)
                    }
                } else {
                    VStack(spacing: 8) {
                        Label("Congratulations! You have finished this deck for now.", systemImage: "checkmark.seal.fill")
                            .font(.title3)
                            .foregroundStyle(.green)
                        if let next = store.nextLearningDue(in: deckID) {
                            Text("Next learning card \(next, style: .relative).")
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                Spacer()
                Text("\(all.count) cards · \(all.filter { $0.state == .new }.count) unseen · \(all.filter(\.suspended).count) suspended")
                    .font(.callout)
                    .foregroundStyle(.secondary)
            }
            .padding(30)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .navigationTitle(deck.name)
            .toolbar {
                ToolbarItemGroup {
                    Button { store.showAddCard = true } label: { Label("Add Card", systemImage: "plus") }
                        .help("Add Card (⌘N)")
                    Button { store.importInteractive() } label: { Label("Import", systemImage: "square.and.arrow.down") }
                        .help("Import Cards (⇧⌘I)")
                    Button { store.exportInteractive(deckID) } label: { Label("Export", systemImage: "square.and.arrow.up") }
                        .help("Export Deck")
                    Button { store.editingDeck = deck } label: { Label("Options", systemImage: "gearshape") }
                        .help("Deck Options")
                }
            }
        }
    }
}

struct CountBlock: View {
    let title: String
    let value: Int
    let color: Color
    var body: some View {
        VStack(spacing: 4) {
            Text("\(value)")
                .font(.system(size: 40, weight: .semibold).monospacedDigit())
                .foregroundStyle(value > 0 ? color : Color.secondary)
            Text(title).foregroundStyle(.secondary)
        }
        .frame(minWidth: 90)
    }
}

struct NewDeckSheet: View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("New Deck").font(.title2.bold())
            TextField("Deck name", text: $name)
                .textFieldStyle(.roundedBorder)
                .onSubmit(create)
            HStack {
                Spacer()
                Button("Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Create", action: create)
                    .keyboardShortcut(.defaultAction)
                    .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
        .padding(20)
        .frame(width: 380)
    }

    private func create() {
        guard !name.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        let deck = store.addDeck(named: name)
        store.studyingDeck = nil
        store.selection = .deck(deck.id)
        dismiss()
    }
}

struct DeckOptionsSheet: View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) private var dismiss
    @State var deck: Deck

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Deck Options").font(.title2.bold())
            Form {
                TextField("Name", text: $deck.name)
                LabeledContent("New cards/day") {
                    HStack {
                        TextField("", value: $deck.newPerDay, format: .number)
                            .frame(width: 70)
                        Stepper("", value: $deck.newPerDay, in: 0...9999).labelsHidden()
                    }
                }
                LabeledContent("Maximum reviews/day") {
                    HStack {
                        TextField("", value: $deck.reviewsPerDay, format: .number)
                            .frame(width: 70)
                        Stepper("", value: $deck.reviewsPerDay, in: 0...99999, step: 10).labelsHidden()
                    }
                }
            }
            HStack {
                Button("Delete Deck…", role: .destructive) {
                    let d = deck
                    dismiss()
                    store.deckPendingDeletion = d
                }
                Spacer()
                Button("Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Save") {
                    store.updateDeck(deck)
                    dismiss()
                }
                .keyboardShortcut(.defaultAction)
                .disabled(deck.name.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
        .padding(20)
        .frame(width: 440)
    }
}

struct AddCardSheet: View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) private var dismiss
    @State private var deckID: UUID?
    @State private var front = ""
    @State private var back = ""
    @State private var reversed = false
    @State private var added = 0
    @FocusState private var frontFocused: Bool

    init(initialDeck: UUID?) {
        _deckID = State(initialValue: initialDeck)
    }

    private var canAdd: Bool {
        deckID != nil && !front.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Add Card").font(.title2.bold())
            Picker("Deck", selection: $deckID) {
                ForEach(store.sortedDecks) { Text($0.name).tag(UUID?.some($0.id)) }
            }
            FieldEditor(title: "Front", text: $front)
                .focused($frontFocused)
            FieldEditor(title: "Back", text: $back)
            Toggle("Also add reversed card (back → front)", isOn: $reversed)
            Text("Supports Markdown: **bold**, *italic*, `code`, [link](url)")
                .font(.caption)
                .foregroundStyle(.secondary)
            HStack {
                if added > 0 {
                    Label("Added \(added)", systemImage: "checkmark.circle.fill")
                        .foregroundStyle(.green)
                }
                Spacer()
                Button("Close") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Add", action: add)
                    .keyboardShortcut(.return, modifiers: .command)
                    .buttonStyle(.borderedProminent)
                    .disabled(!canAdd)
                    .help("Add (⌘↩)")
            }
        }
        .padding(20)
        .frame(width: 540, height: 460)
        .onAppear { frontFocused = true }
    }

    private func add() {
        guard canAdd, let deckID else { return }
        store.addCard(front: front.trimmingCharacters(in: .whitespacesAndNewlines),
                      back: back.trimmingCharacters(in: .whitespacesAndNewlines),
                      deckID: deckID, reversed: reversed)
        added += reversed ? 2 : 1
        front = ""
        back = ""
        frontFocused = true
    }
}

struct FieldEditor: View {
    let title: String
    @Binding var text: String
    var minHeight: CGFloat = 90

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.secondary)
            TextEditor(text: $text)
                .font(.system(size: 14))
                .scrollContentBackground(.hidden)
                .padding(6)
                .background(Color(nsColor: .textBackgroundColor), in: RoundedRectangle(cornerRadius: 6))
                .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Color.secondary.opacity(0.3)))
                .frame(minHeight: minHeight)
        }
    }
}

struct CardFieldsEditor: View {
    @EnvironmentObject var store: Store
    @Binding var card: Card

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Picker("Deck", selection: $card.deckID) {
                ForEach(store.sortedDecks) { Text($0.name).tag($0.id) }
            }
            FieldEditor(title: "Front", text: $card.front)
            FieldEditor(title: "Back", text: $card.back)
        }
    }
}

struct CardEditSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State var card: Card
    var onSave: (Card) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Edit Card").font(.title2.bold())
            CardFieldsEditor(card: $card)
            HStack {
                Spacer()
                Button("Cancel") { dismiss() }.keyboardShortcut(.cancelAction)
                Button("Save") {
                    onSave(card)
                    dismiss()
                }
                .keyboardShortcut(.return, modifiers: .command)
                .buttonStyle(.borderedProminent)
            }
        }
        .padding(20)
        .frame(width: 540, height: 420)
    }
}
