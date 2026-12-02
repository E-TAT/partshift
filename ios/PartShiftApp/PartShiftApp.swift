import SwiftUI

@main
struct PartShiftApp: App {
    @StateObject private var api = ApiClient.shared

    var body: some Scene {
        WindowGroup {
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
    }
}
