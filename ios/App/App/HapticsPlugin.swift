import UIKit
import Capacitor

/// The Taptic Engine, for the brew's cues.
///
/// The web app already asks for a buzz at each stage and at the target time,
/// through `navigator.vibrate` — which Android honours and iOS has never
/// implemented, so on an iPhone the cues were sound only. This is the iPhone's
/// half of the same call; `src/lib/cue.ts` picks whichever the phone has.
///
/// Feedback generators rather than Core Haptics: they are what the system's
/// own controls use, they respect the Haptics switch in Settings without being
/// asked to, and every cue Finca has is one of their shapes.
@objc(HapticsPlugin)
public class HapticsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HapticsPlugin"
    public let jsName = "FincaHaptics"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "impact", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "notification", returnType: CAPPluginReturnPromise),
    ]

    /// A single tap: `light`, `medium`, `heavy`, `soft` or `rigid`.
    @objc func impact(_ call: CAPPluginCall) {
        let style: UIImpactFeedbackGenerator.FeedbackStyle
        switch call.getString("style") {
        case "light": style = .light
        case "heavy": style = .heavy
        case "soft": style = .soft
        case "rigid": style = .rigid
        default: style = .medium
        }
        DispatchQueue.main.async {
            UIImpactFeedbackGenerator(style: style).impactOccurred()
            call.resolve()
        }
    }

    /// The system's own patterns: `success`, `warning` or `error`.
    @objc func notification(_ call: CAPPluginCall) {
        let type: UINotificationFeedbackGenerator.FeedbackType
        switch call.getString("type") {
        case "warning": type = .warning
        case "error": type = .error
        default: type = .success
        }
        DispatchQueue.main.async {
            UINotificationFeedbackGenerator().notificationOccurred(type)
            call.resolve()
        }
    }
}
