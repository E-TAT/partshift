# PARTSHIFT — Complete Screen Inventory & Feature Coverage Checklist

## Design System & Component Kit
- `DESIGN.md` (`node_6548946158218018974`): Obsidian Green tokens, Plus Jakarta Sans (400/500/600/700/800) + JetBrains Mono typography, 8pt spacing grid, motion timings.
- `components/`: `button.html`, `card.html`, `badge.html`, `input-field.html`, `table.html`, `states.html` (Loading Skeleton, Empty, Error, Success, Offline).

## Surface A: Worker Mobile App (13 Screens, 390px Dark Mode)
1. **Splash, Welcome & Phone OTP Auth** (`screens/worker-auth/WorkerAuth.html`) — Splash, Welcome, 6-digit OTP, error state.
2. **Worker Onboarding & 18+ KYC** (`screens/worker-onboarding-kyc/WorkerOnboardingKyc.html`) — Aadhaar/PAN + live selfie liveness, work status, skills, languages.
3. **KYC Pending, Rejected & Re-Upload States** (`screens/worker-kyc-status/WorkerKycStatus.html`) — Pending SLA, glare/low-light re-upload, Verified badge.
4. **Worker Shift Feed** (`screens/worker-shift-feed/WorkerShiftFeed.html`) — List/Map toggle, smart filter bar, upcoming reminder, solid shift cards.
5. **Smart Shift Filters** (`screens/worker-smart-filters/WorkerSmartFilters.html`) — Distance, pay rate, duration, categories, Instant Book toggle.
6. **Shift Details & One-Tap Apply** (`screens/shift-details/ShiftDetails.html`) — Wage breakdown, dress code, geofence preview, T-24h/T-2h Lock-In.
7. **Schedule & Geofenced Check-In** (`screens/worker-checkin/WorkerCheckIn.html`) — En Route toggle, 100m GPS verification, QR + 4-digit OTP, post-shift rating.
8. **Full-Screen QR Scanner & Geofence Errors** (`screens/worker-qr-geofence/WorkerQrGeofence.html`) — Camera viewfinder, Outside 100m error, GPS Permission Denied.
9. **Wallet & UPI Payouts** (`screens/worker-wallet/WorkerWallet.html`) — Settled + awaiting employer payment balance, linked UPI, payout history, receipt sheet.
10. **Worker Profile & Reliability** (`screens/worker-profile/WorkerProfile.html`) — 0–100 Reliability Score, Gold/Silver tier, weekly availability, reviews, dispute trigger.
11. **Edit Profile & Weekly Time-Slots** (`screens/worker-profile-edit/WorkerProfileEdit.html`) — Work status, bio, AM/PM/EVE slot toggles.
12. **Worker Alerts & Status** (`screens/worker-alerts/WorkerAlerts.html`) — T-2h reminders, all 5 application statuses, Loading/Empty/Offline states.
13. **UPI/Bank Setup, Support & Settings** (`screens/worker-account-settings/WorkerAccountSettings.html`) — UPI/bank verification, dispute ticket history, theme & alert settings.

## Surface B: Business Web Dashboard & On-Site Mobile (9 Screens)
14. **Business Auth & GSTIN Onboarding** (`screens/business-auth-onboarding/BusinessAuthOnboarding.html`) — Phone OTP, GSTIN check, initial venue GPS pin.
15. **Business Dashboard** (`screens/business-dashboard/BusinessDashboard.html`) — KPIs, Live Roster + Request Backup, On-Site Kiosk, Split Invoice.
16. **Post Shift & Templates** (`screens/business-post-shift/BusinessPostShift.html`) — Single/bulk posting (free), weekend clone, AI Trust screening.
17. **Applicants & Shortlisting** (`screens/business-applicants/BusinessApplicants.html`) — Verified badges, reliability, AI match %, Accept/Standby/Reject.
18. **Shifts, Roster & Completion** (`screens/business-shifts-roster/BusinessShiftsRoster.html`) — Active/Upcoming/Completed, overtime adjustment, worker preview, rating & no-show dispute.
19. **Invoices, GST & Checkout** (`screens/business-invoices-checkout/BusinessInvoicesCheckout.html`) — Illustrative GST breakdown (`₹14,400 + ₹1,224 + ₹220.32 = ₹15,844.32`), UPI/Card/NetBanking checkout, Success/Pending/Failed states.
20. **Venues, GPS Pin & Settings** (`screens/business-venues-settings/BusinessVenuesSettings.html`) — Multi-venue cards, configurable geofence radius (100m default), GSTIN & Pro Tier.
21. **Pro Tier Employer Analytics** (`screens/business-analytics/BusinessAnalytics.html`) — Fill Rate %, Time-to-Hire, Peak Spend, Repeat Retention %.
22. **On-Site Manager Mode (Mobile)** (`screens/onsite-manager-mobile/OnSiteManagerMobile.html`) — Compact iOS/Android 60s QR/OTP kiosk, live roster, Request Backup, OT & approval.

## Surface C: Admin Operations Console (6 Screens, 1280px Light Mode)
23. **Admin Operations Auth** (`screens/admin-auth/AdminAuth.html`) — Work email & 2FA verification.
24. **Admin Operations Console** (`screens/admin-operations-console/AdminOperationsConsole.html`) — Tabbed KYC/Flags/Disputes, 7-day surge, commission rules.
25. **Detailed KYC & Selfie Review** (`screens/admin-kyc-review/AdminKycReview.html`) — Side-by-side ID & selfie, OCR fields, Approve/Re-upload/Reject.
26. **Disputes, Payout Holds & Strikes** (`screens/admin-disputes-accounts/AdminDisputesAccounts.html`) — Payout hold/release, worker & business strikes, suspend/ban.
27. **Commission, Cities & Categories** (`screens/admin-config-engine/AdminConfigEngine.html`) — Fee %, wage floors, zero-fee pilot trials, cities/zones/categories.
28. **AI Moderation & 7-Day Surge** (`screens/admin-ai-surge/AdminAiSurge.html`) — Spam/wage-floor moderation queue & 7-day demand multipliers.

## Surface D: Public Website (4 Screens, 1280px Light Mode)
29. **Public Landing Page** (`screens/public-landing/PublicLanding.html`) — Hero, dual Worker/Business CTAs, 3 trust pillars.
30. **For Workers & For Businesses** (`screens/public-roles/PublicRoles.html`) — Interactive audience switcher.
31. **How It Works & About** (`screens/public-how-about/PublicHowAbout.html`) — 6-step end-to-end workflow & About section.
32. **FAQ, Contact & Legal Layouts** (`screens/public-support-legal/PublicSupportLegal.html`) — FAQ, Contact form, Terms/Privacy layout placeholders.

## Surface E: Cross-Platform Native & Web Parity (10 Screens + Docs)
33. **Web — Worker Shift Discovery & Map** (`screens/web-worker-portal/WebWorkerPortal.html`)
34. **Web — Worker Schedule, Wallet & Profile** (`screens/web-worker-workspace/WebWorkerWorkspace.html`)
35. **Android — Worker Shift Feed & Filters** (`screens/android-worker-feed/AndroidWorkerFeed.html`)
36. **Android — Worker Schedule & Check-In** (`screens/android-worker-checkin/AndroidWorkerCheckIn.html`)
37. **Android — Worker Wallet, KYC & Profile** (`screens/android-worker-wallet-profile/AndroidWorkerWalletProfile.html`)
38. **Android — Business Manager** (`screens/android-business-manager/AndroidBusinessManager.html`)
39. **iOS — Business Manager** (`screens/ios-business-manager/IosBusinessManager.html`)
40. **Android — Admin Ops** (`screens/android-admin-ops/AndroidAdminOps.html`)
41. **iOS — Admin Ops** (`screens/ios-admin-ops/IosAdminOps.html`)
42. **Production States & Edge Cases (Proposed)** (`screens/production-states/ProductionStates.html`)
43. **Master PRD & Developer Handover** (`docs/PRD_MASTER.md`)

