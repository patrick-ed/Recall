import SwiftUI

struct StudyView: View {
    @EnvironmentObject var store: Store
    let deckID: UUID

    @State private var current: Card?
    @State private var showAnswer = false
    @State private var shownAt = Date()
    @State private var editing: Card?

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider()
            if let card = current {
                ScrollView {
                    VStack(spacing: 28) {
                        RichText(text: card.front, size: 30)
                        if showAnswer {
                            Divider().frame(maxWidth: 520)
                            RichText(text: card.back, size: 26)
                                .transition(.opacity.combined(with: .move(edge: .bottom)))
                        }
                    }
                    .padding(.horizontal, 48)
                    .padding(.vertical, 56)
                    .frame(maxWidth: .infinity)
                }
                Divider()
                answerBar(card)
            } else {
                finished
            }
        }
        .navigationTitle(store.deckName(deckID))
        .background(shortcutButtons)
        .onAppear(perform: loadNext)
        .onReceive(store.$now) { _ in if current == nil { loadNext() } }
        .sheet(item: $editing) { card in
            CardEditSheet(card: card) { updated in
                store.updateCard(updated)
                current = store.card(updated.id)
                if current?.deckID != deckID { loadNext() }
            }
        }
    }

    // MARK: Pieces

    private var header: some View {
        let c = store.counts(for: deckID, now: Date())
        let state = current?.state
        return HStack {
            Button { store.studyingDeck = nil } label: {
                Label("Decks", systemImage: "chevron.left")
            }
            .keyboardShortcut(.cancelAction)
            .help("Back to overview (Esc)")
            Spacer()
            HStack(spacing: 16) {
                Text("\(c.new)").underline(state == .new).foregroundStyle(.blue)
                Text("\(c.learning)").underline(state == .learning || state == .relearning).foregroundStyle(.red)
                Text("\(c.review)").underline(state == .review).foregroundStyle(.green)
            }
            .font(.title3.monospacedDigit().weight(.semibold))
            Spacer()
            Button { undo() } label: { Label("Undo", systemImage: "arrow.uturn.backward") }
                .keyboardShortcut("z")
                .disabled(!store.canUndo)
                .help("Undo last answer (⌘Z)")
            Button { editing = current } label: { Label("Edit", systemImage: "pencil") }
                .keyboardShortcut("e", modifiers: [])
                .disabled(current == nil)
                .help("Edit card (E)")
        }
        .labelStyle(.titleAndIcon)
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
    }

    @ViewBuilder
    private func answerBar(_ card: Card) -> some View {
        HStack(spacing: 12) {
            if showAnswer {
                ForEach(Rating.allCases) { rating in
                    Button { answer(rating) } label: {
                        VStack(spacing: 2) {
                            Text(Scheduler.preview(card, rating))
                                .font(.caption.monospacedDigit())
                                .opacity(0.85)
                            Text(rating.title).fontWeight(.semibold)
                        }
                        .frame(minWidth: 84)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(rating.color)
                    .controlSize(.large)
                    .keyboardShortcut(KeyEquivalent(Character(String(rating.rawValue))), modifiers: [])
                    .help("\(rating.title) (\(rating.rawValue))")
                }
            } else {
                Button {
                    reveal()
                } label: {
                    Text("Show Answer").frame(minWidth: 200)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.extraLarge)
                .keyboardShortcut(.space, modifiers: [])
                .help("Show Answer (Space)")
            }
        }
        .frame(maxWidth: .infinity)
        .frame(height: 76)
        .background(.bar)
    }

    /// Invisible buttons providing extra keyboard shortcuts (Return/Space).
    @ViewBuilder private var shortcutButtons: some View {
        ZStack {
            if current != nil {
                if showAnswer {
                    Button("") { answer(.good) }.keyboardShortcut(.space, modifiers: [])
                    Button("") { answer(.good) }.keyboardShortcut(.return, modifiers: [])
                } else {
                    Button("") { reveal() }.keyboardShortcut(.return, modifiers: [])
                }
            }
        }
        .opacity(0)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private var finished: some View {
        VStack(spacing: 16) {
            Image(systemName: "checkmark.seal.fill")
                .font(.system(size: 56))
                .foregroundStyle(.green)
            Text("Congratulations!").font(.largeTitle.bold())
            Text("You have finished this deck for now.")
                .foregroundStyle(.secondary)
            if let next = store.nextLearningDue(in: deckID) {
                Text("The next learning card will be ready \(next, style: .relative).")
                    .foregroundStyle(.secondary)
            }
            Button("Back to Deck") { store.studyingDeck = nil }
                .controlSize(.large)
                .padding(.top, 8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    // MARK: Actions

    private func loadNext() {
        current = store.nextCard(in: deckID)
        showAnswer = false
        shownAt = Date()
    }

    private func reveal() {
        withAnimation(.easeOut(duration: 0.15)) { showAnswer = true }
    }

    private func answer(_ rating: Rating) {
        guard let card = current, showAnswer else { return }
        store.answer(card.id, rating: rating, timeTaken: Date().timeIntervalSince(shownAt))
        loadNext()
    }

    private func undo() {
        guard let restored = store.undo() else { return }
        if restored.deckID == deckID {
            current = store.card(restored.id)
            showAnswer = false
            shownAt = Date()
        } else {
            loadNext()
        }
    }
}
