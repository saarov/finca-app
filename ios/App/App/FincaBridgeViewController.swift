import UIKit
import Capacitor

/// Capacitor's web view, with Finca's own plugins added to it.
///
/// Plugins from npm are found by `cap sync` and registered on their own. The
/// three here live in the app target rather than in a package, because they are
/// a few dozen lines each and only this app will ever use them — so they are
/// registered by hand, which is what this subclass is for. The page sees them
/// under their `jsName`, exactly as it sees the Bluetooth plugin, and
/// `src/lib/native.ts` is how it calls them.
class FincaBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(HapticsPlugin())
        bridge?.registerPluginInstance(LiveActivityPlugin())
        bridge?.registerPluginInstance(MachinePlugin())

        // iOS 26 gave every scroll view a "scroll edge effect": a soft fade
        // drawn under the status bar so content scrolling up behind it stays
        // legible. The web view has one too, and it does not know the page
        // already has a header there — the sticky, blurred one in
        // `Screen.tsx`, which pads itself down with the safe-area inset. So
        // the app wore a grey wash over the clock that neither Safari nor the
        // Home Screen app has, lighter than the dark theme's ground and
        // darker than the light one's. The page's own header does that job,
        // so the system's is switched off, top and bottom (the tab bar is the
        // page's too).
        if #available(iOS 26.0, *), let scrollView = webView?.scrollView {
            scrollView.topEdgeEffect.isHidden = true
            scrollView.bottomEdgeEffect.isHidden = true
        }
    }

    #if DEBUG
    /// A sample brew on the Lock Screen without making one, for looking at the
    /// Live Activity in the simulator, where there is no scale and no way to
    /// tap through the web view from a script:
    ///
    ///     xcrun simctl launch booted casa.fincacafe.app -FincaDemoActivity pour
    ///
    /// `pour`, `paused`, `over` or `plain`; `how` is `pour` with a suggested
    /// recipe's instruction on the stage. A launch argument rather than an
    /// environment variable, because simctl does not always pass those on;
    /// arguments of the form `-Key value` land in UserDefaults. Debug builds
    /// only.
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard #available(iOS 16.2, *),
              let scenario = UserDefaults.standard.string(forKey: "FincaDemoActivity") else { return }
        Task {
            do {
                try await BrewActivities.start(method: "Pour-over", state: Self.demo(scenario))
                NSLog("Finca demo activity: %@ started", scenario)
            } catch {
                NSLog("Finca demo activity: %@", "\(error)")
            }
        }
    }

    @available(iOS 16.1, *)
    private static func demo(_ scenario: String) -> BrewActivityAttributes.ContentState {
        let now = Date()
        let start = now.addingTimeInterval(scenario == "over" ? -192 : -75)
        let staged = scenario != "plain"
        return BrewActivityAttributes.ContentState(
            clockStart: start,
            pausedAt: scenario == "paused" ? now : nil,
            targetAt: start.addingTimeInterval(180),
            overrunLabel: "past drawdown",
            stage: staged
                ? .init(label: "First pour", grams: 150, how: scenario == "how" ? "Pour low, then a gentle spin" : nil)
                : nil,
            next: staged ? .init(label: "Second pour", grams: 240, at: start.addingTimeInterval(100)) : nil,
            summary: nil,
            grams: scenario == "plain" ? nil : 132.4,
            gramsAt: scenario == "plain" ? nil : now,
            goal: "240 g to pour"
        )
    }
    #endif
}
