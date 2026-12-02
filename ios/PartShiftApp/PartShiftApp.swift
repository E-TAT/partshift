import SwiftUI

@main
struct PartShiftApp: App {
    @StateObject private var api = ApiClient.shared

    init() {
        PartShiftFont.registerBundledFonts()
        PartShiftFont.configureNavigationAppearance()
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if !api.isAuthenticated {
                    AuthView()
                        .tint(StitchColors.primary)
                } else if api.currentRole == "BUSINESS" {
                    BusinessManagerView()
                        .tint(StitchColors.primary)
                } else {
                    WorkerTabsView()
                        .tint(StitchColors.primary)
                }
            }
            .font(PartShiftFont.bodyMedium)
        }
    }
}
