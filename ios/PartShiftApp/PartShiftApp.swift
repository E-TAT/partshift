import SwiftUI

@main
struct PartShiftApp: App {
    @StateObject private var api = ApiClient.shared

    var body: some Scene {
        WindowGroup {
            if !api.isAuthenticated {
                AuthView()
            } else if api.currentRole == "BUSINESS" {
                BusinessManagerView()
            } else {
                WorkerTabsView()
            }
        }
    }
}
