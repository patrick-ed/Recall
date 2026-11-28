import Foundation

enum CardState: String, Codable, CaseIterable {
    case new, learning, review, relearning
    var label: String { rawValue.capitalized }
}

enum Rating: Int, Codable, CaseIterable, Identifiable {
    case again = 1, hard, good, easy
    var id: Int { rawValue }
    var title: String {
        switch self {
        case .again: "Again"
        case .hard: "Hard"
        case .good: "Good"
        case .easy: "Easy"
        }
    }
}

struct Card: Identifiable, Codable, Hashable {
    var id = UUID()
    var deckID: UUID
    var front: String
    var back: String
    var created = Date()
    var modified = Date()
    var state: CardState = .new
    var due = Date()
    /// Interval in days (for review cards).
    var interval: Double = 0
    var ease: Double = 2.5
    /// Index into learning / relearning steps.
    var step = 0
    var reps = 0
    var lapses = 0
    var suspended = false
}

struct Deck: Identifiable, Codable, Hashable {
    var id = UUID()
    var name: String
    var created = Date()
    var newPerDay = 20
    var reviewsPerDay = 200
}

struct ReviewLog: Codable, Identifiable {
    var id = UUID()
    var cardID: UUID
    var deckID: UUID
    var date: Date
    var rating: Rating
    var stateBefore: CardState
    var interval: Double
    var timeTaken: Double
}

struct Library: Codable {
    var decks: [Deck] = []
    var cards: [Card] = []
    var logs: [ReviewLog] = []
}

struct DeckCounts {
    var new = 0
    var learning = 0
    var review = 0
    var total: Int { new + learning + review }
}

/// Anki-style SM-2 scheduler with learning / relearning steps.
enum Scheduler {
    static let learningSteps: [Double] = [1, 10]   // minutes
    static let relearningSteps: [Double] = [10]    // minutes
    static let graduatingInterval = 1.0            // days
    static let easyInterval = 4.0                  // days
    static let minEase = 1.3
    static let maxInterval = 36500.0
    static let easyBonus = 1.3
    static let hardFactor = 1.2

    static func reviewDue(days: Double, from now: Date) -> Date {
        let cal = Calendar.current
        let start = cal.startOfDay(for: now)
        return cal.date(byAdding: .day, value: Int(days.rounded()), to: start) ?? now
    }

    private static func clampInterval(_ d: Double) -> Double {
        min(maxInterval, max(1, d.rounded()))
    }

    private static func graduate(_ card: inout Card, interval: Double, now: Date) {
        card.state = .review
        card.step = 0
        card.interval = clampInterval(interval)
        card.due = reviewDue(days: card.interval, from: now)
    }

    static func answer(_ original: Card, _ rating: Rating, now: Date = Date()) -> Card {
        var card = original
        card.reps += 1

        switch original.state {
        case .new, .learning:
            if original.state == .new { card.step = 0 }
            card.state = .learning
            let steps = learningSteps
            switch rating {
            case .again:
                card.step = 0
                card.due = now.addingTimeInterval(steps[0] * 60)
            case .hard:
                let mins = (card.step == 0 && steps.count > 1)
                    ? (steps[0] + steps[1]) / 2
                    : steps[min(card.step, steps.count - 1)]
                card.due = now.addingTimeInterval(mins * 60)
            case .good:
                card.step += 1
                if card.step >= steps.count {
                    graduate(&card, interval: graduatingInterval, now: now)
                } else {
                    card.due = now.addingTimeInterval(steps[card.step] * 60)
                }
            case .easy:
                graduate(&card, interval: easyInterval, now: now)
            }

        case .review:
            let ivl = max(1, card.interval)
            switch rating {
            case .again:
                card.lapses += 1
                card.ease = max(minEase, card.ease - 0.2)
                card.interval = 1
                card.state = .relearning
                card.step = 0
                card.due = now.addingTimeInterval(relearningSteps[0] * 60)
            case .hard:
                card.ease = max(minEase, card.ease - 0.15)
                card.interval = clampInterval(max(ivl + 1, ivl * hardFactor))
                card.due = reviewDue(days: card.interval, from: now)
            case .good:
                card.interval = clampInterval(max(ivl + 1, ivl * card.ease))
                card.due = reviewDue(days: card.interval, from: now)
            case .easy:
                card.interval = clampInterval(max(ivl + 1, ivl * card.ease * easyBonus))
                card.ease += 0.15
                card.due = reviewDue(days: card.interval, from: now)
            }

        case .relearning:
            let steps = relearningSteps
            switch rating {
            case .again:
                card.step = 0
                card.due = now.addingTimeInterval(steps[0] * 60)
            case .hard:
                card.due = now.addingTimeInterval(steps[min(card.step, steps.count - 1)] * 60)
            case .good:
                card.step += 1
                if card.step >= steps.count {
                    graduate(&card, interval: card.interval, now: now)
                } else {
                    card.due = now.addingTimeInterval(steps[card.step] * 60)
                }
            case .easy:
                graduate(&card, interval: card.interval + 1, now: now)
            }
        }
        card.modified = now
        return card
    }

    /// Label shown above each answer button, e.g. "10m", "4d", "1.2mo".
    static func preview(_ card: Card, _ rating: Rating, now: Date = Date()) -> String {
        let next = answer(card, rating, now: now)
        if next.state == .review { return describeDays(next.interval) }
        return describe(seconds: next.due.timeIntervalSince(now))
    }

    static func describe(seconds: TimeInterval) -> String {
        let m = seconds / 60
        if m < 1 { return "<1m" }
        if m < 60 { return "\(Int(m.rounded()))m" }
        let h = m / 60
        if h < 24 { return "\(Int(h.rounded()))h" }
        return describeDays(h / 24)
    }

    static func describeDays(_ d: Double) -> String {
        if d < 1 { return "<1d" }
        if d < 30 { return "\(Int(d.rounded()))d" }
        if d < 365 { return String(format: "%.1fmo", d / 30) }
        return String(format: "%.1fy", d / 365)
    }
}

/// Parses tab- or comma-separated text (with RFC 4180 quoting).
enum DelimitedParser {
    static func parse(_ text: String) -> [[String]] {
        let delim: Character = text.contains("\t") ? "\t" : ","
        var rows: [[String]] = []
        var row: [String] = []
        var field = ""
        var inQuotes = false
        let chars = Array(text)
        var i = 0
        while i < chars.count {
            let c = chars[i]
            if inQuotes {
                if c == "\"" {
                    if i + 1 < chars.count && chars[i + 1] == "\"" {
                        field.append("\""); i += 1
                    } else {
                        inQuotes = false
                    }
                } else {
                    field.append(c)
                }
            } else if c == "\"" && field.isEmpty {
                inQuotes = true
            } else if c == delim {
                row.append(field); field = ""
            } else if c == "\n" || c == "\r\n" || c == "\r" {
                row.append(field); rows.append(row)
                row = []; field = ""
            } else {
                field.append(c)
            }
            i += 1
        }
        if !field.isEmpty || !row.isEmpty { row.append(field); rows.append(row) }
        // Drop Anki header lines such as "#separator:tab".
        return rows.filter { !($0.count == 1 && $0[0].hasPrefix("#")) }
    }

    /// Converts light HTML (as found in Anki exports) to plain text.
    static func cleanHTML(_ s: String) -> String {
        var t = s
        for br in ["<br>", "<br/>", "<br />", "<BR>", "</div><div>", "<div>"] {
            t = t.replacingOccurrences(of: br, with: "\n")
        }
        t = t.replacingOccurrences(of: "<b>", with: "**").replacingOccurrences(of: "</b>", with: "**")
        t = t.replacingOccurrences(of: "<i>", with: "*").replacingOccurrences(of: "</i>", with: "*")
        t = t.replacingOccurrences(of: "<[^>]+>", with: "", options: .regularExpression)
        let entities = ["&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&amp;": "&"]
        for (k, v) in entities { t = t.replacingOccurrences(of: k, with: v) }
        return t.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
