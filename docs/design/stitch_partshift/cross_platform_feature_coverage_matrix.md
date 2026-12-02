# PARTSHIFT — Cross-Platform Feature Coverage Matrix (Android, iOS & Web)

## 1. Platform Architecture & Expo/RN + Web Parity
- **Mobile Stack:** React Native + Expo + TypeScript + Expo Router + React Native Reanimated.
- **iOS Native:** Apple HIG, selective Liquid Glass (`expo-blur` / `BlurView` + specular hairline top highlight) on floating tab bar, search/filter pills, headers, and bottom sheets; solid `#1B1D1F` / `#FFFFFF` surfaces for job cards and financial breakdowns.
- **Android Native:** Material Design 3 edge-to-edge layout, M3 Top App Bar, M3 Pill-Indicator Navigation Bar, M3 Modal Bottom Sheet, M3 FAB, predictive back gesture support, and solid/translucent fallback surfaces optimized for mid-range Android GPUs.
- **Responsive Web:** 240px persistent sidebar on desktop (`lg+`), split-pane list/map and structured tables, keyboard-accessible controls (`focus-visible:ring-2`), and mobile-responsive top bar.

## 2. Feature Coverage Matrix

| Documented Feature / Workflow | Android (Material 3) | iOS (HIG + Liquid Glass) | Responsive Web |
| :--- | :--- | :--- | :--- |
| **Worker: Auth, OTP & 18+ KYC** | `AndroidWorkerWalletProfile.html` | `WorkerAuth.html`, `WorkerOnboardingKyc.html`, `WorkerKycStatus.html` | `WebWorkerWorkspace.html` |
| **Worker: Shift Feed, Map & Smart Filters** | `AndroidWorkerFeed.html` | `WorkerShiftFeed.html`, `WorkerSmartFilters.html`, `ShiftDetails.html` | `WebWorkerPortal.html` |
| **Worker: Schedule, En Route & QR/Geofence** | `AndroidWorkerCheckIn.html` | `WorkerCheckIn.html`, `WorkerQrGeofence.html` | `WebWorkerWorkspace.html` (QR check-in requires mobile app GPS/Camera) |
| **Worker: Wallet, UPI, Profile, Alerts & Support** | `AndroidWorkerWalletProfile.html` | `WorkerWallet.html`, `WorkerProfile.html`, `WorkerProfileEdit.html`, `WorkerAlerts.html`, `WorkerAccountSettings.html` | `WebWorkerWorkspace.html` |
| **Business: Auth, GSTIN & Multi-Venue Pin** | `AndroidBusinessManager.html` | `IosBusinessManager.html` | `BusinessAuthOnboarding.html`, `BusinessVenuesSettings.html` |
| **Business: Post Shift, Templates & AI Check** | `AndroidBusinessManager.html` | `IosBusinessManager.html` | `BusinessPostShift.html` |
| **Business: Applicants, Roster, Kiosk & OT** | `AndroidBusinessManager.html` | `IosBusinessManager.html`, `OnSiteManagerMobile.html` | `BusinessDashboard.html`, `BusinessApplicants.html`, `BusinessShiftsRoster.html` |
| **Business: GST Invoices, Checkout & Analytics** | `AndroidBusinessManager.html` | `IosBusinessManager.html` | `BusinessInvoicesCheckout.html`, `BusinessAnalytics.html` |
| **Admin: Auth, KYC & Selfie Review** | `AndroidAdminOps.html` | `IosAdminOps.html` | `AdminAuth.html`, `AdminKycReview.html` |
| **Admin: Disputes, Payout Holds, Strikes & Bans** | `AndroidAdminOps.html` | `IosAdminOps.html` | `AdminOperationsConsole.html`, `AdminDisputesAccounts.html` |
| **Admin: Commission, Wage Floors, Cities & AI Surge** | `AndroidAdminOps.html` | `IosAdminOps.html` | `AdminConfigEngine.html`, `AdminAiSurge.html` |
| **Public Website & Proposed Edge States** | Responsive Web | Responsive Web | `PublicLanding.html`, `PublicRoles.html`, `PublicHowAbout.html`, `PublicSupportLegal.html`, `ProductionStates.html` |
