import ActivityKit
import SwiftUI
import WidgetKit

/// The running brew, drawn on the Lock Screen and in the Dynamic Island.
///
/// It says what the Brew tab's timer face says, in the same order of
/// importance: the clock, then the stage and the weight it is poured to, then
/// what comes next. The scale's reading sits beside the clock, because that is
/// where the eye goes mid-pour on a locked phone propped by the kettle.
///
/// Colours are the app's own (`src/styles/theme.css`): the copper accent for
/// the scale's figures, as on the pour graph, and the amber overrun colour
/// once the target is past. The Dynamic Island is always black, so it always
/// takes the dark theme's versions.
struct BrewLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: BrewActivityAttributes.self) { context in
            LockScreenView(method: context.attributes.method, state: context.state)
                .activityBackgroundTint(Palette.ground)
                .activitySystemActionForegroundColor(Palette.ink)
        } dynamicIsland: { context in
            let view = BrewNow(context.state)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(context.attributes.method, systemImage: "cup.and.saucer.fill")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Palette.island.accent)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if let grams = view.grams {
                        Text(Format.grams(grams))
                            .font(.system(.caption, design: .rounded).weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(Palette.island.accent)
                            .padding(.trailing, 4)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(alignment: .firstTextBaseline) {
                            Clock(view: view)
                                .font(.system(size: 34, weight: .semibold, design: .rounded))
                                .foregroundStyle(.white)
                            Spacer(minLength: 8)
                            StageLines(view: view, palette: Palette.island, alignment: .trailing)
                        }
                        TargetBar(view: view, tint: Palette.island.accent)
                    }
                    .padding(.horizontal, 4)
                }
            } compactLeading: {
                if let grams = view.grams {
                    Text(Format.gramsShort(grams))
                        .font(.system(.caption, design: .rounded).weight(.semibold))
                        .monospacedDigit()
                        .foregroundStyle(Palette.island.accent)
                } else {
                    Image(systemName: "cup.and.saucer.fill")
                        .foregroundStyle(Palette.island.accent)
                }
            } compactTrailing: {
                Clock(view: view)
                    .font(.system(.caption, design: .rounded).weight(.semibold))
                    // A timer text sizes itself for the longest time it could
                    // ever show; held to the width of "00:00" it sits snug.
                    .frame(width: 44, alignment: .trailing)
                    .foregroundStyle(view.over ? Palette.island.overrun : .white)
            } minimal: {
                Image(systemName: "cup.and.saucer.fill")
                    .foregroundStyle(Palette.island.accent)
            }
            .keylineTint(Palette.island.accent)
        }
    }
}

/* -------------------------------------------------------------------------- */

/// The state as of the moment the view is drawn — which, for a Live Activity,
/// is either when the app sent it or when it went stale. Everything that
/// depends on the time is decided here, once, so every region agrees.
struct BrewNow {
    let state: BrewActivityAttributes.ContentState
    /// Brew time stands still while paused, so "now" for the brew is the
    /// moment it stopped.
    let now: Date
    let paused: Bool
    /// The stage in effect, moved on to the next one if its start has passed
    /// since the app last said — the app was suspended, and the stale date was
    /// set so the system would draw this again at exactly that moment.
    let stage: BrewActivityAttributes.Step?
    let next: BrewActivityAttributes.Step?
    let over: Bool
    /// The scale's reading, if it is recent enough to be believed.
    let grams: Double?

    init(_ state: BrewActivityAttributes.ContentState) {
        self.state = state
        paused = state.pausedAt != nil
        let now = state.pausedAt ?? Date()
        self.now = now
        if let next = state.next, let at = next.at, at <= now {
            stage = next
            self.next = nil
        } else {
            stage = state.stage
            next = state.next
        }
        over = state.targetAt.map { $0 <= now } ?? false
        if let grams = state.grams, let at = state.gramsAt,
           Date().timeIntervalSince(at) < BrewActivityAttributes.fresh {
            self.grams = grams
        } else {
            grams = nil
        }
    }
}

/// The brew clock. Counted by the system, so it keeps time on a locked phone
/// whether or not the app is running.
struct Clock: View {
    let view: BrewNow

    var body: some View {
        Text(
            timerInterval: view.state.clockStart...Date.distantFuture,
            pauseTime: view.state.pausedAt,
            countsDown: false,
            showsHours: false
        )
        .monospacedDigit()
    }
}

/// The stage and the line under it, as the Brew tab words them.
struct StageLines: View {
    let view: BrewNow
    let palette: Palette.Scheme
    var alignment: HorizontalAlignment = .leading

    var body: some View {
        VStack(alignment: alignment, spacing: 2) {
            if let stage = view.stage {
                (Text(stage.label)
                    + Text(stage.grams.map { " · \(Format.whole($0)) g" } ?? "")
                    .foregroundColor(palette.muted))
                    .font(.system(.subheadline, design: .rounded).weight(.semibold))
                    .foregroundStyle(palette.ink)
            } else if let summary = view.state.summary {
                Text(summary)
                    .font(.system(.subheadline, design: .rounded).weight(.semibold))
                    .foregroundStyle(palette.ink)
            }
            secondary
                .font(.caption)
                .monospacedDigit()
        }
        .lineLimit(1)
    }

    @ViewBuilder private var secondary: some View {
        if view.paused {
            Text("Paused").foregroundStyle(palette.muted)
        } else if view.over, let targetAt = view.state.targetAt {
            (Text("+") + Text(timerInterval: targetAt...Date.distantFuture, countsDown: false)
                + Text(" \(view.state.overrunLabel ?? "over target")"))
                .foregroundStyle(palette.overrun)
        } else if let next = view.next, let at = next.at, at > view.now {
            (Text("\(next.label) in ") + Text(timerInterval: view.now...at, countsDown: true))
                .foregroundStyle(palette.muted)
        } else if let targetAt = view.state.targetAt {
            Text("\(Format.clock(targetAt.timeIntervalSince(view.state.clockStart))) target")
                .foregroundStyle(palette.muted)
        }
    }
}

/// Progress toward the target time, filled by the system as the clock runs.
/// Not drawn for a brew without a target, or once it is past one.
struct TargetBar: View {
    let view: BrewNow
    let tint: Color

    var body: some View {
        if let targetAt = view.state.targetAt, targetAt > view.state.clockStart, !view.over {
            Group {
                if let pausedAt = view.state.pausedAt {
                    ProgressView(
                        value: pausedAt.timeIntervalSince(view.state.clockStart),
                        total: targetAt.timeIntervalSince(view.state.clockStart)
                    )
                } else {
                    ProgressView(timerInterval: view.state.clockStart...targetAt, countsDown: false) {
                        EmptyView()
                    } currentValueLabel: {
                        EmptyView()
                    }
                }
            }
            .progressViewStyle(.linear)
            .tint(tint)
        }
    }
}

/* -------------------------------------------------------------------------- */

struct LockScreenView: View {
    let method: String
    let state: BrewActivityAttributes.ContentState
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let view = BrewNow(state)
        let palette = scheme == .dark ? Palette.dark : Palette.light
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Label(method, systemImage: "cup.and.saucer.fill")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(palette.accent)
                Spacer()
                if let goal = state.goal {
                    Text(goal)
                        .font(.caption)
                        .foregroundStyle(palette.muted)
                }
            }
            HStack(alignment: .lastTextBaseline) {
                Clock(view: view)
                    .font(.system(size: 44, weight: .semibold, design: .rounded))
                    .foregroundStyle(view.over ? palette.overrun : palette.ink)
                Spacer(minLength: 12)
                if let grams = view.grams {
                    Text(Format.grams(grams))
                        .font(.system(size: 26, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(palette.accent)
                }
            }
            StageLines(view: view, palette: palette)
            TargetBar(view: view, tint: palette.accent)
        }
        .padding(16)
    }
}

/* -------------------------------------------------------------------------- */

enum Palette {
    struct Scheme {
        let ink: Color
        let muted: Color
        let accent: Color
        let overrun: Color
    }

    static let light = Scheme(
        ink: Color(hex: 0x1A1714),
        muted: Color(hex: 0x6B6259),
        accent: Color(hex: 0xAC4D21),
        overrun: Color(hex: 0x9A5E00)
    )
    static let dark = Scheme(
        ink: Color(hex: 0xE1D8CB),
        muted: Color(hex: 0xB6A696),
        accent: Color(hex: 0xE9884D),
        overrun: Color(hex: 0xE9B452)
    )
    /// The Dynamic Island is black whatever the phone's appearance: the dark
    /// theme, with white for the clock.
    static let island = Scheme(ink: .white, muted: dark.muted, accent: dark.accent, overrun: dark.overrun)

    /// `--ground` in each theme, for the Lock Screen's background.
    static let ground = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor(hex: 0x120D0A) : UIColor(hex: 0xF7F4EF)
    })
    static let ink = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor(hex: 0xE1D8CB) : UIColor(hex: 0x1A1714)
    })
}

enum Format {
    /// "312.4 g" — the scale's own precision, as the Brew tab shows it.
    static func grams(_ g: Double) -> String { String(format: "%.1f g", g) }
    /// "312g" for the Dynamic Island's corner, where a decimal is one
    /// character too many.
    static func gramsShort(_ g: Double) -> String { "\(Int(g.rounded()))g" }
    static func whole(_ g: Double) -> String { "\(Int(g.rounded()))" }
    /// "3:30".
    static func clock(_ seconds: TimeInterval) -> String {
        let s = max(0, Int(seconds.rounded()))
        return "\(s / 60):" + String(format: "%02d", s % 60)
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: 1
        )
    }
}
