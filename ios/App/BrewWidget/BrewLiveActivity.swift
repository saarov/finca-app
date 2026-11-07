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
                    MethodLabel(method: context.attributes.method)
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
                    FincaMark.view(height: 14)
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
                FincaMark.view(height: 14)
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

    /// What the hands do, from a suggested recipe, in the line's first place
    /// and in ink, as the Brew tab sets it beside its countdown. It shares the
    /// line rather than taking one of its own: the Lock Screen gives an
    /// activity a fixed height, and the clock is not to be the thing that
    /// gives way. A long one shrinks a little before it is cut.
    @ViewBuilder private var secondary: some View {
        if view.paused {
            Text("Paused").foregroundStyle(palette.muted)
        } else if view.over, let targetAt = view.state.targetAt {
            (Text("+") + Text(timerInterval: targetAt...Date.distantFuture, countsDown: false)
                + Text(" \(view.state.overrunLabel ?? "over target")"))
                .foregroundStyle(palette.overrun)
        } else if let how = view.stage?.how {
            Group {
                if let next = view.next, let at = next.at, at > view.now {
                    Text(how).foregroundColor(palette.ink)
                        + Text(" · \(next.label) in ").foregroundColor(palette.muted)
                        + Text(timerInterval: view.now...at, countsDown: true).foregroundColor(palette.muted)
                } else {
                    Text(how).foregroundColor(palette.ink)
                }
            }
            .minimumScaleFactor(0.85)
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
                MethodLabel(method: method)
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

/// The method's name after the Finca mark, the way the Brew tab's header puts
/// the mark after the app's name.
struct MethodLabel: View {
    let method: String

    var body: some View {
        HStack(spacing: 6) {
            FincaMark.view(height: 13)
            Text(method).font(.caption.weight(.semibold))
        }
    }
}

/// The Finca mark — the pour-over server with its handle cut out — drawn from
/// the same points as `src/components/FincaMark.tsx`, so the two cannot drift
/// apart the way a second copy exported as an image could. A shape rather than
/// an asset: sharp at every size the system asks for, and tinted like text.
struct FincaMark: Shape {
    /// The outline, then the handle opening, in the web mark's coordinates.
    /// Even-odd filling leaves the opening empty, as `fill-rule` does there.
    private static let outer: [CGPoint] = [
        (13.7, 9.7), (42.6, 9.7), (43, 10.6), (41.7, 14.7), (42.2, 15.8), (50.7, 16.2), (52.2, 16.9),
        (54.6, 19.8), (59, 35.1), (59, 37.5), (58.1, 39.9), (56.4, 41.6), (49.6, 45.1), (46.7, 51.2),
        (42.8, 54.1), (12.4, 54.3), (9.8, 53.4), (5.7, 48.6), (5, 44.7), (13.1, 20), (13.1, 17.8),
        (12.2, 16), (8.5, 13.8), (7.9, 12.8), (11.1, 10.6),
    ].map { CGPoint(x: $0.0, y: $0.1) }
    private static let hole: [CGPoint] = [
        (41.9, 19.3), (49.6, 19.3), (51.6, 21.3), (55.9, 36.8), (54.6, 38.8), (49, 41.8), (47.9, 40.5),
        (41.5, 21.1),
    ].map { CGPoint(x: $0.0, y: $0.1) }
    /// The artwork's own bounds — the web mark's trimmed viewBox.
    private static let box = CGRect(x: 5, y: 9.7, width: 54, height: 44.6)

    func path(in rect: CGRect) -> Path {
        let scale = min(rect.width / Self.box.width, rect.height / Self.box.height)
        let offset = CGPoint(
            x: rect.midX - Self.box.midX * scale,
            y: rect.midY - Self.box.midY * scale
        )
        var path = Path()
        for ring in [Self.outer, Self.hole] {
            path.addLines(ring.map { CGPoint(x: $0.x * scale + offset.x, y: $0.y * scale + offset.y) })
            path.closeSubpath()
        }
        return path
    }

    static func view(height: CGFloat) -> some View {
        FincaMark()
            .fill(style: FillStyle(eoFill: true))
            .frame(width: height * box.width / box.height, height: height)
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
