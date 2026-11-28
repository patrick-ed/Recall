import SwiftUI
import Charts

struct StatsView: View {
    @EnvironmentObject var store: Store
    @State private var deckFilter: UUID?

    struct Bar: Identifiable {
        let id = UUID()
        let day: Date
        let series: String
        let count: Int
    }

    struct Slice: Identifiable {
        var id: String { name }
        let name: String
        let count: Int
    }

    private var cal: Calendar { Calendar.current }
    private var today: Date { cal.startOfDay(for: Date()) }

    private var cards: [Card] {
        store.library.cards.filter { deckFilter == nil || $0.deckID == deckFilter }
    }

    private var logs: [ReviewLog] {
        store.library.logs.filter { deckFilter == nil || $0.deckID == deckFilter }
    }

    var body: some View {
        let cards = cards
        let logs = logs
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                summary(cards: cards, logs: logs)
                GroupBox("Reviews — last 30 days") {
                    historyChart(logs).frame(height: 200).padding(8)
                }
                GroupBox("Forecast — next 30 days") {
                    forecastChart(cards).frame(height: 200).padding(8)
                }
                GroupBox("Card counts") {
                    countsChart(cards).frame(height: 220).padding(8)
                }
            }
            .padding(24)
        }
        .navigationTitle("Statistics")
        .toolbar {
            ToolbarItem {
                Picker("Deck", selection: $deckFilter) {
                    Text("All Decks").tag(UUID?.none)
                    Divider()
                    ForEach(store.sortedDecks) { Text($0.name).tag(UUID?.some($0.id)) }
                }
                .frame(width: 180)
            }
        }
    }

    // MARK: Summary

    private func summary(cards: [Card], logs: [ReviewLog]) -> some View {
        let todayLogs = logs.filter { $0.date >= today }
        let minutes = todayLogs.reduce(0) { $0 + $1.timeTaken } / 60
        let againToday = todayLogs.isEmpty ? nil : Double(todayLogs.filter { $0.rating == .again }.count) / Double(todayLogs.count)
        let monthStart = cal.date(byAdding: .day, value: -29, to: today) ?? today
        let reviewAnswers = logs.filter { $0.date >= monthStart && $0.stateBefore == .review }
        let retention = reviewAnswers.isEmpty ? nil : Double(reviewAnswers.filter { $0.rating != .again }.count) / Double(reviewAnswers.count)
        let reviewed = cards.filter { $0.state != .new }
        let avgEase = reviewed.isEmpty ? nil : reviewed.reduce(0) { $0 + $1.ease } / Double(reviewed.count)

        return LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 12)], spacing: 12) {
            StatTile(title: "Studied today", value: "\(todayLogs.count)", systemImage: "checkmark.circle")
            StatTile(title: "Time today", value: String(format: "%.1f min", minutes), systemImage: "clock")
            StatTile(title: "Again rate today", value: percent(againToday), systemImage: "arrow.counterclockwise")
            StatTile(title: "Retention (30d)", value: percent(retention), systemImage: "brain.head.profile")
            StatTile(title: "Total cards", value: "\(cards.count)", systemImage: "rectangle.stack")
            StatTile(title: "Average ease", value: percent(avgEase), systemImage: "gauge.medium")
        }
    }

    private func percent(_ v: Double?) -> String {
        guard let v else { return "—" }
        return "\(Int((v * 100).rounded()))%"
    }

    // MARK: Charts

    private func historyChart(_ logs: [ReviewLog]) -> some View {
        let start = cal.date(byAdding: .day, value: -29, to: today) ?? today
        let end = cal.date(byAdding: .day, value: 1, to: today) ?? today
        var dict: [Date: [String: Int]] = [:]
        for log in logs where log.date >= start {
            let series: String
            switch log.stateBefore {
            case .new: series = "New"
            case .learning, .relearning: series = "Learning"
            case .review: series = "Review"
            }
            dict[cal.startOfDay(for: log.date), default: [:]][series, default: 0] += 1
        }
        let bars = dict.flatMap { day, m in m.map { Bar(day: day, series: $0.key, count: $0.value) } }
        return Chart(bars) { bar in
            BarMark(x: .value("Day", bar.day, unit: .day), y: .value("Cards", bar.count))
                .foregroundStyle(by: .value("Type", bar.series))
        }
        .chartForegroundStyleScale(["New": Color.blue, "Learning": Color.orange, "Review": Color.green])
        .chartXScale(domain: start...end)
    }

    private func forecastChart(_ cards: [Card]) -> some View {
        var counts = Array(repeating: 0, count: 30)
        for c in cards where c.state == .review && !c.suspended {
            let d = max(0, cal.dateComponents([.day], from: today, to: cal.startOfDay(for: c.due)).day ?? 0)
            if d < 30 { counts[d] += 1 }
        }
        let bars = (0..<30).map { i in
            Bar(day: cal.date(byAdding: .day, value: i, to: today) ?? today, series: "Due", count: counts[i])
        }
        return Chart(bars) { bar in
            BarMark(x: .value("Day", bar.day, unit: .day), y: .value("Due", bar.count))
                .foregroundStyle(Color.green.gradient)
        }
    }

    private func countsChart(_ cards: [Card]) -> some View {
        let suspended = cards.filter(\.suspended).count
        let active = cards.filter { !$0.suspended }
        let slices = [
            Slice(name: "New", count: active.filter { $0.state == .new }.count),
            Slice(name: "Learning", count: active.filter { $0.state == .learning || $0.state == .relearning }.count),
            Slice(name: "Young", count: active.filter { $0.state == .review && $0.interval < 21 }.count),
            Slice(name: "Mature", count: active.filter { $0.state == .review && $0.interval >= 21 }.count),
            Slice(name: "Suspended", count: suspended),
        ]
        return HStack(spacing: 32) {
            Chart(slices) { s in
                SectorMark(angle: .value("Cards", s.count), innerRadius: .ratio(0.55), angularInset: 1.5)
                    .foregroundStyle(by: .value("State", s.name))
            }
            .chartForegroundStyleScale([
                "New": Color.blue, "Learning": Color.orange, "Young": Color.mint,
                "Mature": Color.green, "Suspended": Color.yellow,
            ])
            .chartLegend(.hidden)
            .frame(width: 200)
            VStack(alignment: .leading, spacing: 8) {
                ForEach(slices) { s in
                    HStack {
                        Text(s.name).frame(width: 90, alignment: .leading)
                        Text("\(s.count)").monospacedDigit().fontWeight(.semibold)
                    }
                }
            }
            Spacer()
        }
    }
}

struct StatTile: View {
    let title: String
    let value: String
    let systemImage: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label(title, systemImage: systemImage)
                .font(.caption)
                .foregroundStyle(.secondary)
            Text(value)
                .font(.title2.weight(.semibold).monospacedDigit())
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 10))
    }
}
