import ActivityKit
import Capacitor
import Foundation

/// The running brew as a Live Activity: on the Lock Screen, and in the Dynamic
/// Island while another app is open.
///
/// The page decides everything — when a brew starts, which stage it is in,
/// what the scale reads — and sends it here as plain JSON (`src/lib/brewActivity.ts`).
/// This file only turns that into ActivityKit calls, so a change to what the
/// activity says is a web deploy, and only a change to how it looks
/// (`BrewWidget/`) needs Xcode.
///
/// Three calls:
///
/// - `start({ method, state })` when the clock starts. If an activity is
///   already up — the app was closed mid-brew and has just restored it — that
///   one is kept and brought up to date rather than a second one stacked under
///   it.
/// - `update({ state })` whenever what it shows changes, which the page limits
///   to about once a second.
/// - `end()` when the brew is reset, discarded or saved. Also called at launch
///   with no brew running, to clear one left by an app that was quit mid-brew.
///
/// Times arrive as milliseconds since 1970, the way JavaScript keeps them.
@objc(LiveActivityPlugin)
public class LiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveActivityPlugin"
    public let jsName = "FincaLiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
    ]

    /// Every ActivityKit call is async, and the page does not wait for one to
    /// finish before sending the next. Chained, they land in the order they
    /// were sent: an update cannot overtake the start it belongs to, and an end
    /// cannot be overtaken by a late update that would bring the activity back.
    /// Only touched on the main queue.
    private var queue: Task<Void, Never>?

    private func enqueue(_ call: CAPPluginCall, _ work: @escaping () async throws -> Void) {
        DispatchQueue.main.async {
            let previous = self.queue
            self.queue = Task {
                await previous?.value
                do {
                    try await work()
                    call.resolve()
                } catch {
                    call.reject("\(error)")
                }
            }
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve() }
        guard let method = call.getString("method"), let state = decodeState(call) else {
            return call.reject("start needs a method and a state")
        }
        enqueue(call) { try await BrewActivities.start(method: method, state: state) }
    }

    @objc func update(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve() }
        guard let state = decodeState(call) else { return call.reject("update needs a state") }
        enqueue(call) { await BrewActivities.update(state: state) }
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve() }
        enqueue(call) { await BrewActivities.end() }
    }

    /// The page's JSON into the struct the widget reads. Decoding through
    /// Codable rather than picking fields out by hand, so a field added to
    /// `ContentState` and not sent is simply nil instead of a crash.
    @available(iOS 16.1, *)
    private func decodeState(_ call: CAPPluginCall) -> BrewActivityAttributes.ContentState? {
        guard let raw = call.getObject("state"),
              let data = try? JSONSerialization.data(withJSONObject: raw) else { return nil }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .millisecondsSince1970
        do {
            return try decoder.decode(BrewActivityAttributes.ContentState.self, from: data)
        } catch {
            CAPLog.print("⚡️  Finca live activity: unreadable state: \(error)")
            return nil
        }
    }
}

@available(iOS 16.2, *)
enum BrewActivities {
    static func start(method: String, state: BrewActivityAttributes.ContentState) async throws {
        let existing = Activity<BrewActivityAttributes>.activities
        if let current = existing.first, current.attributes.method == method {
            for extra in existing.dropFirst() { await extra.end(nil, dismissalPolicy: .immediate) }
            await current.update(content(state))
            return
        }
        for old in existing { await old.end(nil, dismissalPolicy: .immediate) }

        // Switched off in Settings → Finca, or Live Activities off altogether.
        // Not an error: the brew runs the same without one.
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        _ = try Activity.request(
            attributes: BrewActivityAttributes(method: method),
            content: content(state),
            pushType: nil
        )
    }

    static func update(state: BrewActivityAttributes.ContentState) async {
        guard let current = Activity<BrewActivityAttributes>.activities.first else { return }
        await current.update(content(state))
    }

    static func end() async {
        for activity in Activity<BrewActivityAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    /// The content, with a stale date at the next moment the view would change
    /// on its own: the next stage, the target time, or the scale reading
    /// running out. The system draws the view again at that moment, which is
    /// what lets it move on to the next stage, or drop a reading gone stale,
    /// when the page has been suspended and cannot say so itself. Only the
    /// first of them gets that redraw; the page's own updates cover the rest
    /// whenever it is running, which is nearly always.
    private static func content(_ state: BrewActivityAttributes.ContentState) -> ActivityContent<BrewActivityAttributes.ContentState> {
        let now = Date()
        // While paused the brew's clock stands still, so the next stage and
        // the target are not coming any closer and have nothing to redraw for.
        let running = state.pausedAt == nil
        let moments = [
            running ? state.next?.at : nil,
            running ? state.targetAt : nil,
            state.gramsAt.map { $0.addingTimeInterval(BrewActivityAttributes.fresh) },
        ]
        let stale = moments.compactMap { $0 }.filter { $0 > now }.min()
        return ActivityContent(state: state, staleDate: stale)
    }
}
