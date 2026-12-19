import SwiftUI
import UIKit

final class PartShiftAppDelegate: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        PushTokenProvider.shared.onNewApnsToken(deviceToken)
        let api = ApiClient.shared
        if api.isAuthenticated {
            let role = api.currentRole
            Task {
                _ = try? await PushTokenProvider.shared.syncNow(api: api, role: role, force: false)
            }
        }
    }
}

@main
struct PartShiftApp: App {
    @UIApplicationDelegateAdaptor(PartShiftAppDelegate.self) private var appDelegate
    @StateObject private var api = ApiClient.shared
    @AppStorage("themeMode") private var themeModeRaw: String = ThemeMode.system.rawValue

    init() {
        PartShiftFont.registerBundledFonts()
        PartShiftFont.configureNavigationAppearance()
    }

    private var activeThemeMode: ThemeMode {
        ThemeMode(rawValue: themeModeRaw) ?? .system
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
            .preferredColorScheme(activeThemeMode.colorScheme)
            .animation(.easeInOut(duration: 0.2), value: themeModeRaw)
            .task(id: "\(api.isAuthenticated)-\(api.currentRole)") {
                if api.isAuthenticated {
                    await PushTokenProvider.shared.syncIfAuthorized(api: api, role: api.currentRole)
                }
            }
        }
    }
}
