import ActivityKit
import Foundation

/// The brew on the Lock Screen and in the Dynamic Island, as data.
///
/// Compiled into both targets: the app writes it (`LiveActivityPlugin.swift`)
/// and the widget extension draws it (`BrewWidget/BrewLiveActivity.swift`).
/// The two are separate processes and this struct is the whole of what passes
/// between them, so anything the widget shows has to be in here.
///
/// A Live Activity cannot run code over time. Its view is drawn when the app
/// sends new content and once more when that content goes stale, and the only
/// things that move between those moments are the system's own timer text and
/// timer progress bar. So the clock is not a number here but a start date the
/// system counts from; and everything that changes at a known moment — the
/// next stage, the target time — travels with that moment, so the widget can
/// tell which side of it it is on whenever it is drawn, including the time it
/// is drawn because the app was not around to send an update.
@available(iOS 16.1, *)
struct BrewActivityAttributes: ActivityAttributes {
    /// "Pour-over". Fixed for the life of the activity: a brew does not change
    /// method halfway, and the Brew tab will not let it.
    var method: String

    struct ContentState: Codable, Hashable {
        /// Where the clock counts from: the start of the brew, moved later by
        /// however long it has been paused, so `now - clockStart` is the brew
        /// time exactly as the app's own timer works it out.
        var clockStart: Date
        /// Set while paused. The clock shows the time it stopped at.
        var pausedAt: Date?

        /// When the target time falls, and what being past it is called
        /// ("past drawdown"). Absent when the brew has no target.
        var targetAt: Date?
        var overrunLabel: String?

        /// The stage in effect when this was sent, and the one after it.
        var stage: Step?
        var next: Step?

        /// In place of a stage, for a plan poured by the scale rather than the
        /// clock: the weights to pour to, "Pour to 50, 150, 240 g". A brew
        /// with no plan at all has neither; the goal says enough.
        var summary: String?

        /// The scale's reading and when it was taken. A reading more than a
        /// few seconds old is not shown — see `BrewActivityAttributes.fresh`.
        var grams: Double?
        var gramsAt: Date?
        /// What the brew is aiming at, as the Brew tab words it: "400 g to
        /// pour", "36 g out". Words rather than a number, because whether it is
        /// water in or espresso out depends on the method.
        var goal: String?
    }

    struct Step: Codable, Hashable {
        var label: String
        /// The weight to pour to by the end of this stage, if it is a pour.
        var grams: Double?
        /// When it starts. Only the next stage needs one.
        var at: Date?
        /// What the hands do at this stage, from a suggested recipe: "Swirl
        /// hard, then rest". Shown in the line under the stage, as the Brew tab
        /// shows it under the stage's name. Last, and optional, so an app built
        /// before it decodes the same JSON and the demo's initialisers stand.
        var how: String?
    }

    /// How long a reading stays on screen without a newer one. The scale
    /// reports several times a second and the app passes one on about every
    /// second, so a reading this old means the app has stopped hearing from
    /// it — locked and suspended, or out of range — and a frozen number would
    /// look like a live one.
    static let fresh: TimeInterval = 8
}
