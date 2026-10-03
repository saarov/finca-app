import SwiftUI
import WidgetKit

/// The widget extension, which exists only to draw the brew's Live Activity.
/// No home-screen widgets: nothing about a brew is worth a glance when one is
/// not running.
@main
struct BrewWidgetBundle: WidgetBundle {
    var body: some Widget {
        BrewLiveActivity()
    }
}
