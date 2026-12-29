import SwiftUI
import UIKit
import UserNotifications

struct BusinessManagerView: View {
    @ObservedObject var api = ApiClient.shared
    @Environment(\.openURL) private var openURL

    @State private var selectedTab = 0
    @State private var bizMe: BusinessMeDto?
    @State private var bizMeError: String?
    @State private var venues: [VenueDto] = []
    @State private var venuesError: String?
    @State private var categories: [CategoryDto] = []
    @State private var catalogError: String?
    @State private var shifts: [ShiftDto] = []
    @State private var loading = true
    @State private var errorMessage: String?
    @State private var notifications: [NotificationDto] = []
    @State private var unreadCount: Int = 0
    @State private var notificationsError: String?
    @State private var showNotificationsSheet = false
    @State private var pushNote: String?
    @State private var pushBusy = false

    // Kiosk live 60s countdown + auto-refresh (PS-20)
    @State private var tokenInfo: ManagerTokenResponse?
    @State private var kioskCountdown = 0
    @State private var activeKioskShiftId: String?
    @State private var kioskRefreshing = false
    @State private var lastAutoRefreshedQr: String?
    @State private var busyActionKey: String?

    // Checkout & reconciliation (PS-03 & PS-20)
    @State private var checkoutTargetShift: ShiftDto?
    @State private var checkoutOrder: CheckoutOrderResponse?
    @State private var paymentIdInput = ""
    @State private var signatureInput = ""
    @State private var checkoutBusy = false
    @State private var checkoutStatusNote: String?
    @State private var checkoutRefreshingStatus = false
    @State private var paymentStatusMap: [String: PaymentStatusResponse] = [:]
    @State private var paymentStatusErrors: [String: String] = [:]

    // Post Shift form (PS-06 & PS-20)
    @State private var selectedVenueId = ""
    @State private var selectedCategoryId = ""
    @State private var titleInput = ""
    @State private var roleInput = ""
    @State private var descInput = ""
    @State private var dressInput = "Smart Casual / Black Trousers & White Shirt"
    @State private var shiftDate = Calendar.current.date(byAdding: .day, value: 1, to: Date()) ?? Date()
    @State private var startTime = "18:00"
    @State private var endTime = "23:00"
    @State private var timezoneInput = "Asia/Kolkata"
    @State private var headcountInput = "2"
    @State private var payTypeInput = "HOURLY"
    @State private var payRateInput = "220"
    @State private var instantBookInput = false
    @State private var postBusy = false
    @State private var postBanner: String?
    @State private var pendingDraft: ShiftPublishDraft?
    @State private var bizMilestone: (title: String, detail: String)?

    @State private var banner = ""

    private let kioskTimer = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        TabView(selection: $selectedTab) {
            // Tab 0: Live Roster, Kiosk, Applicant Queue, Checkout
            NavigationStack {
                ScrollView {
                    VStack(spacing: 14) {
                        if !banner.isEmpty {
                            Text(banner)
                                .font(PartShiftFont.buttonSmall)
                                .padding(10)
                                .frame(maxWidth: .infinity)
                                .background(StitchColors.primaryContainer)
                                .foregroundStyle(StitchColors.onPrimaryContainer)
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                        }

                        if let err = bizMeError {
                            SectionErrorBanner(message: err) { Task { await loadBizMe() } }
                        }

                        if let biz = bizMe, biz.kycStatus != "VERIFIED" {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Business Verification (\(biz.kycStatus))")
                                    .font(PartShiftFont.titleMedium)
                                    .foregroundStyle(StitchColors.errorText)
                                Text("Verified GST/business KYC is required before publishing new shifts.")
                                    .font(PartShiftFont.bodySmall)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(12)
                            .background(StitchColors.errorContainer)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                        }

                        if let err = errorMessage {
                            SectionErrorBanner(message: err) { Task { await refreshAll() } }
                        }

                        if let tok = tokenInfo {
                            VStack(spacing: 10) {
                                Text("Rotating Attendance Kiosk")
                                    .font(PartShiftFont.labelSmall)
                                    .foregroundStyle(StitchColors.primary)
                                Text(tok.otp)
                                    .font(PartShiftFont.custom(.bold, size: 32, relativeTo: .largeTitle))
                                    .monospacedDigit()
                                QRCodeView(payload: tok.qrPayload)
                                Text("Auto-refreshes in \(kioskCountdown)s · \(tok.geofenceRadiusM)m geofence")
                                    .font(PartShiftFont.bodySmall)
                                    .foregroundStyle(StitchColors.onSurfaceVariant)
                                Button(kioskRefreshing ? "Refreshing..." : "Refresh Code") {
                                    lastAutoRefreshedQr = nil
                                    Task { await refreshKioskToken(shiftId: tok.shiftId, surfaceError: true) }
                                }
                                .buttonStyle(.bordered)
                                .disabled(kioskRefreshing)
                                .frame(minHeight: 44)
                            }
                            .frame(maxWidth: .infinity)
                            .stitchGlassCard()
                        }

                        if loading && shifts.isEmpty {
                            SkeletonCardView()
                            SkeletonCardView()
                        } else if shifts.isEmpty && errorMessage == nil {
                            EmptyStatePanelView(
                                title: "No shifts posted yet",
                                description: "Complete your GST verification and publish your first shift in the Post Shift tab."
                            )
                        } else {
                            ForEach(shifts) { shift in
                                let win = ShiftTimeFormatter.formatWindow(startAtIso: shift.startAt, endAtIso: shift.endAt, timezone: shift.timezone)
                                let payStatus = paymentStatusMap[shift.id]

                                VStack(alignment: .leading, spacing: 10) {
                                    HStack {
                                        Text(shift.title).font(PartShiftFont.titleMedium)
                                        Spacer()
                                        Text("₹\(Int(shift.payRate))/\(shift.payType == "FIXED" ? "shift" : "hr")")
                                            .font(PartShiftFont.financialMedium)
                                            .monospacedDigit()
                                            .foregroundStyle(StitchColors.primary)
                                    }
                                    Text("\(win.dateLabel) · \(win.timeRangeLabel) (\(win.timezoneId))")
                                        .font(PartShiftFont.bodySmall)
                                    Text("\(shift.filledHeadcount)/\(shift.requiredHeadcount) Confirmed · \(shift.venue?.name ?? "") · \(shift.status)")
                                        .font(PartShiftFont.bodySmall)
                                        .foregroundStyle(StitchColors.onSurfaceVariant)

                                    if shift.status == "MODERATION_PENDING" && shift.moderationStatus == "UNAVAILABLE_RETRY" {
                                        let modKey = "mod-\(shift.id)"
                                        Button(busyActionKey == modKey ? "Checking..." : "Retry Moderation Check") {
                                            guard busyActionKey == nil else { return }
                                            busyActionKey = modKey
                                            Task {
                                                do {
                                                    let res = try await api.retryModeration(shiftId: shift.id)
                                                    switch res.shift.status {
                                                    case "OPEN":
                                                        banner = "Approved! Shift is now live."
                                                    case "BLOCKED":
                                                        banner = "Shift blocked by Trust Layer."
                                                    default:
                                                        banner = "Moderation status: \(res.shift.moderationStatus ?? res.shift.status)"
                                                    }
                                                    await refreshAll()
                                                } catch { banner = error.localizedDescription }
                                                busyActionKey = nil
                                            }
                                        }
                                        .disabled(busyActionKey == modKey)
                                        .buttonStyle(.bordered)
                                        .frame(maxWidth: .infinity, minHeight: 44)
                                    }

                                    HStack(spacing: 10) {
                                        let kioskKey = "kiosk-\(shift.id)"
                                        Button(busyActionKey == kioskKey ? "Loading..." : "Kiosk QR / OTP") {
                                            guard busyActionKey == nil else { return }
                                            busyActionKey = kioskKey
                                            activeKioskShiftId = shift.id
                                            lastAutoRefreshedQr = nil
                                            Task {
                                                await refreshKioskToken(shiftId: shift.id, surfaceError: true)
                                                busyActionKey = nil
                                            }
                                        }
                                        .disabled(busyActionKey == kioskKey)
                                        .buttonStyle(.borderedProminent)
                                        .frame(minHeight: 44)

                                        let backupKey = "backup-\(shift.id)"
                                        Button(busyActionKey == backupKey ? "Sending..." : "Request Backup") {
                                            guard busyActionKey == nil else { return }
                                            busyActionKey = backupKey
                                            Task {
                                                do {
                                                    try await api.requestBackup(shiftId: shift.id)
                                                    banner = "Urgent backup alert sent to standby pool!"
                                                } catch { banner = error.localizedDescription }
                                                busyActionKey = nil
                                            }
                                        }
                                        .disabled(busyActionKey == backupKey)
                                        .buttonStyle(.bordered)
                                        .frame(minHeight: 44)
                                    }

                                    // Applicant Queue (PS-20 & PS-09)
                                    let apps = shift.applications ?? []
                                    if !apps.isEmpty {
                                        Divider()
                                        Text("Applicant Queue (\(apps.count))").font(PartShiftFont.labelLarge)
                                        ForEach(apps) { app in
                                            let appKey = "app-\(app.id)"
                                            VStack(alignment: .leading, spacing: 6) {
                                                Text("\(app.worker?.fullName ?? "Worker") · \(app.status) (Score \(Int(app.worker?.reliabilityScore ?? 85)))")
                                                    .font(PartShiftFont.bodySmall)
                                                ScrollView(.horizontal, showsIndicators: false) {
                                                    HStack(spacing: 8) {
                                                        if ["APPLIED", "STANDBY"].contains(app.status) {
                                                            Button("Shortlist") { decide(shift.id, app.id, "SHORTLISTED") }
                                                                .disabled(busyActionKey == appKey)
                                                                .buttonStyle(.bordered).frame(minHeight: 44)
                                                        }
                                                        if ["APPLIED", "SHORTLISTED", "STANDBY"].contains(app.status) {
                                                            Button("Accept") { decide(shift.id, app.id, "CONFIRMED") }
                                                                .disabled(busyActionKey == appKey)
                                                                .buttonStyle(.borderedProminent).frame(minHeight: 44)
                                                            Button("Reject") { decide(shift.id, app.id, "REJECTED") }
                                                                .disabled(busyActionKey == appKey)
                                                                .buttonStyle(.bordered).frame(minHeight: 44)
                                                        }
                                                        if app.status == "CONFIRMED" {
                                                            Button("Release Slot") { decide(shift.id, app.id, "STANDBY") }
                                                                .disabled(busyActionKey == appKey)
                                                                .buttonStyle(.bordered).frame(minHeight: 44)
                                                        }
                                                        if app.status == "CHECKED_OUT" {
                                                            Button(busyActionKey == appKey ? "Approving..." : "Approve Hours") {
                                                                guard busyActionKey == nil else { return }
                                                                busyActionKey = appKey
                                                                Task {
                                                                    do {
                                                                        try await api.approveAttendance(applicationId: app.id, overtimeMinutes: 0)
                                                                        banner = "Hours approved!"
                                                                        await refreshAll()
                                                                    } catch { banner = error.localizedDescription }
                                                                    busyActionKey = nil
                                                                }
                                                            }
                                                            .disabled(busyActionKey == appKey)
                                                            .buttonStyle(.borderedProminent)
                                                            .frame(minHeight: 44)
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }

                                    // Transfer & Settlement Statuses (PS-03 & PS-20)
                                    if let payErr = paymentStatusErrors[shift.id] {
                                        SectionErrorBanner(message: "Payment status unavailable: \(payErr)") {
                                            Task { await loadShiftPaymentStatus(shiftId: shift.id) }
                                        }
                                    }

                                    let resolvedPay = payStatus?.resolvedPayment
                                    if let transfers = payStatus?.payoutTransfers, !transfers.isEmpty {
                                        Divider()
                                        ForEach(transfers) { trf in
                                            let trfKey = "trf-\(trf.id)"
                                            let state = CheckoutStateMapper.mapTransferState(
                                                paymentStatus: resolvedPay?.status,
                                                transferStatus: trf.status,
                                                utr: trf.utr,
                                                failureReason: trf.failureReason
                                            )
                                            let isErrorState = {
                                                switch state {
                                                case .failedTransfer, .paymentFailed: return true
                                                default: return false
                                                }
                                            }()
                                            HStack {
                                                Text(CheckoutStateMapper.formatDisplayState(state))
                                                    .font(PartShiftFont.bodySmall)
                                                    .foregroundStyle(isErrorState ? StitchColors.errorText : StitchColors.onSurfaceVariant)
                                                Spacer()
                                                if case .failedTransfer = state {
                                                    Button(busyActionKey == trfKey ? "Retrying..." : "Retry") {
                                                        guard busyActionKey == nil else { return }
                                                        busyActionKey = trfKey
                                                        Task {
                                                            do {
                                                                _ = try await api.retryTransfer(transferId: trf.id)
                                                                banner = "Transfer retry initiated."
                                                                await refreshAll()
                                                            } catch { banner = error.localizedDescription }
                                                            busyActionKey = nil
                                                        }
                                                    }
                                                    .disabled(busyActionKey == trfKey)
                                                    .buttonStyle(.bordered)
                                                    .frame(minHeight: 44)
                                                }
                                            }
                                        }
                                    }

                                    if let pay = resolvedPay, pay.status.uppercased() != "SETTLED" {
                                        let isFailed = pay.status.uppercased() == "FAILED"
                                        Text(CheckoutStateMapper.formatPaymentStatusLabel(payment: pay))
                                            .font(PartShiftFont.labelSmall)
                                            .foregroundStyle(isFailed ? StitchColors.errorText : StitchColors.onSurfaceVariant)
                                    }

                                    if resolvedPay?.status != "SETTLED" {
                                        let payKey = "pay-\(shift.id)"
                                        let isFailed = resolvedPay?.status.uppercased() == "FAILED"
                                        Button(
                                            busyActionKey == payKey
                                                ? "Preparing..."
                                                : (isFailed ? "Retry Checkout" : "Gateway Checkout & Split Payout")
                                        ) {
                                            guard busyActionKey == nil else { return }
                                            busyActionKey = payKey
                                            checkoutStatusNote = nil
                                            Task {
                                                do {
                                                    let ord = try await api.createCheckoutOrder(shiftId: shift.id)
                                                    checkoutTargetShift = shift
                                                    checkoutOrder = ord
                                                } catch { banner = error.localizedDescription }
                                                busyActionKey = nil
                                            }
                                        }
                                        .disabled(busyActionKey == payKey)
                                        .buttonStyle(.bordered)
                                        .frame(maxWidth: .infinity, minHeight: 44)
                                    } else if let pay = resolvedPay {
                                        Text(CheckoutStateMapper.formatPaymentStatusLabel(payment: pay))
                                            .font(PartShiftFont.labelSmall)
                                            .foregroundStyle(StitchColors.primary)
                                    }
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .stitchGlassCard()
                            }
                        }
                    }
                    .padding()
                }
                .background(StitchColors.background.ignoresSafeArea())
                .navigationTitle("Live Roster")
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) {
                        PartShiftBrandMark(size: 26)
                    }
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        Button(unreadCount > 0 ? "Alerts (\(unreadCount))" : "Alerts") {
                            showNotificationsSheet = true
                        }
                        .frame(minHeight: 44)
                        .accessibilityLabel("Open business alerts, \(unreadCount) unread")

                        Button("Refresh") { Task { await refreshAll() } }
                            .frame(minHeight: 44)
                    }
                }
            }
            .tabItem { Label("Roster", systemImage: "person.3.fill") }
            .tag(0)

            // Tab 1: Post Shift
            NavigationStack {
                Form {
                    if let err = bizMeError {
                        Section {
                            SectionErrorBanner(message: err) { Task { await loadBizMe() } }
                        }
                    }
                    if let biz = bizMe, biz.kycStatus != "VERIFIED" {
                        Section {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Business Verification (\(biz.kycStatus))")
                                    .font(PartShiftFont.titleMedium)
                                    .foregroundStyle(StitchColors.errorText)
                                Text("Verified GST/business KYC is required before publishing new shifts.")
                                    .font(PartShiftFont.bodySmall)
                            }
                            .padding(.vertical, 4)
                        }
                    }
                    if let err = venuesError {
                        Section {
                            SectionErrorBanner(message: err) { Task { await loadVenues() } }
                        }
                    }
                    if let err = catalogError {
                        Section {
                            SectionErrorBanner(message: err) { Task { await loadCatalog() } }
                        }
                    }
                    if let m = bizMilestone {
                        Section {
                            MilestoneBurstBanner(title: m.title, detail: m.detail) {
                                bizMilestone = nil
                            }
                        }
                    }
                    Section {
                        PartShiftStepProgress(
                            currentStep: pendingDraft != nil ? 2 : 1,
                            totalSteps: 2,
                            label: pendingDraft != nil ? "Review & Publish Shift" : "Shift Details & Pay",
                            indeterminate: postBusy
                        )
                    }
                    if let pBanner = postBanner {
                        Section {
                            Text(pBanner).font(PartShiftFont.bodySmall).foregroundStyle(StitchColors.primary)
                        }
                    }
                    Section("Venue & Category") {
                        Picker("Venue", selection: $selectedVenueId) {
                            ForEach(venues) { v in Text(v.name).tag(v.id) }
                        }
                        if !categories.isEmpty {
                            Picker("Category", selection: $selectedCategoryId) {
                                ForEach(categories) { c in Text(c.name).tag(c.id) }
                            }
                        }
                    }
                    Section("Shift Details") {
                        TextField("Shift Title", text: $titleInput).frame(minHeight: 44)
                        TextField("Role Name", text: $roleInput).frame(minHeight: 44)
                        TextField("Duties & Description", text: $descInput, axis: .vertical).lineLimit(2...4)
                        TextField("Dress Code", text: $dressInput).frame(minHeight: 44)
                    }
                    Section("Schedule & Pay") {
                        DatePicker("Date", selection: $shiftDate, displayedComponents: .date)
                        TextField("Start Time (HH:mm)", text: $startTime).frame(minHeight: 44)
                        TextField("End Time (HH:mm)", text: $endTime).frame(minHeight: 44)
                        TextField("Timezone (e.g. Asia/Kolkata)", text: $timezoneInput).frame(minHeight: 44)
                        if ShiftTimeFormatter.isOvernightSchedule(startTime: startTime, endTime: endTime) {
                            Text("Overnight Shift: Ends next day (+1 day)")
                                .font(PartShiftFont.labelSmall)
                                .foregroundStyle(StitchColors.primary)
                        }
                        TextField("Headcount", text: $headcountInput).keyboardType(.numberPad).frame(minHeight: 44)
                        Picker("Pay Type", selection: $payTypeInput) {
                            Text("Hourly").tag("HOURLY")
                            Text("Fixed").tag("FIXED")
                        }
                        .pickerStyle(.segmented)
                        TextField("Pay Rate (₹)", text: $payRateInput).keyboardType(.decimalPad).frame(minHeight: 44)
                        Toggle("Instant Book", isOn: $instantBookInput)
                    }
                    Section {
                        Button(postBusy ? "Publishing..." : "Review & Publish Shift") {
                            prepareShiftReview()
                        }
                        .disabled(postBusy || selectedVenueId.isEmpty || bizMe?.kycStatus != "VERIFIED")
                        .frame(minHeight: 44)
                    }
                }
                .navigationTitle("Post Shift")
            }
            .tabItem { Label("Post Shift", systemImage: "plus.circle.fill") }
            .tag(1)

            // Tab 2: Settings, KYC, Theme, Support, Account Deletion
            NavigationStack {
                Form {
                    if let err = bizMeError {
                        Section {
                            SectionErrorBanner(message: err) { Task { await loadBizMe() } }
                        }
                    }
                    Section("Business Compliance") {
                        Text(bizMe?.companyName ?? "Business Partner").font(PartShiftFont.titleMedium)
                        Text("GSTIN: \(bizMe?.gstin ?? "Not submitted")")
                        Text("KYC Status: \(bizMe?.kycStatus ?? "UNVERIFIED")")
                        if (bizMe?.latestKycSubmission?.evidenceStatus ?? bizMe?.evidenceStatus) == "LEGACY_REUPLOAD_REQUIRED" {
                            Text("KYC Evidence: Re-upload GST certificate to encrypted vault.")
                                .font(PartShiftFont.bodySmall)
                                .foregroundStyle(StitchColors.errorText)
                        }
                        if let latestDecision = bizMe?.decisionHistory?.first {
                            Text("Last Decision: \(latestDecision.decision)\(latestDecision.note.map { " — \($0)" } ?? "")")
                                .font(PartShiftFont.bodySmall)
                                .foregroundStyle(StitchColors.onSurfaceVariant)
                        }
                        if let note = bizMe?.latestKycSubmission?.reviewerNote {
                            Text("Reviewer Note: \(note)").foregroundStyle(StitchColors.errorText)
                        }
                    }

                    Section("Push & In-App Alerts (\(unreadCount) unread)") {
                        if let note = pushNote {
                            Text(note).font(PartShiftFont.bodySmall).foregroundStyle(StitchColors.primary)
                        }
                        Button(pushBusy ? "Syncing..." : "Enable / Sync Push Notifications") {
                            requestAndSyncPush()
                        }
                        .disabled(pushBusy)
                        .frame(minHeight: 44)

                        Button("Refresh Alerts") {
                            Task { await loadNotifications() }
                        }
                        .frame(minHeight: 44)

                        if let err = notificationsError {
                            SectionErrorBanner(message: err) { Task { await loadNotifications() } }
                        }
                        ForEach(notifications.prefix(5)) { n in
                            HStack(alignment: .center, spacing: 8) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(n.title).font(PartShiftFont.labelLarge)
                                    Text(n.body).font(PartShiftFont.bodySmall).foregroundStyle(StitchColors.onSurfaceVariant)
                                }
                                Spacer()
                                if n.readAt == nil {
                                    Button("Read") {
                                        markNotificationRead(n.id)
                                    }
                                    .buttonStyle(.bordered)
                                    .frame(minHeight: 44)
                                }
                            }
                        }
                    }

                    Section {
                        PartShiftBrandLockup(subtitle: "Employer")
                    }

                    ThemeSelectorSection()

                    AccountDeletionSection()

                    Section {
                        SupportLinksView()
                        Button("Sign Out", role: .destructive) {
                            Task { await api.logout() }
                        }
                        .frame(minHeight: 44)
                    }
                }
                .navigationTitle("Settings")
            }
            .tabItem { Label("Settings", systemImage: "gearshape.fill") }
            .tag(2)
        }
        .sheet(isPresented: $showNotificationsSheet) {
            NotificationCenterSheetView(
                notifications: notifications,
                error: notificationsError,
                onMarkRead: { id in
                    _ = try? await api.markNotificationRead(id: id)
                    await loadNotifications()
                },
                onRefresh: { await loadNotifications() }
            )
        }
        .sheet(isPresented: Binding(get: { checkoutOrder != nil && checkoutTargetShift != nil }, set: { if !$0 { checkoutOrder = nil; checkoutTargetShift = nil; checkoutStatusNote = nil } })) {
            if let shift = checkoutTargetShift, let ord = checkoutOrder {
                CheckoutSheetView(
                    shift: shift,
                    orderRes: ord,
                    paymentId: $paymentIdInput,
                    signature: $signatureInput,
                    isBusy: $checkoutBusy,
                    isRefreshingStatus: $checkoutRefreshingStatus,
                    statusNote: checkoutStatusNote,
                    onOpenHosted: {
                        if let url = URL(string: "\(ApiClient.webBaseURL)/business?checkoutShiftId=\(shift.id)&orderId=\(ord.order.gatewayOrderId)") {
                            openURL(url)
                        }
                    },
                    onRefreshStatus: {
                        refreshCheckoutStatus(shift: shift)
                    },
                    onConfirmSandbox: {
                        verifyPayment(shift: shift, orderId: ord.order.gatewayOrderId, sandbox: true)
                    },
                    onVerifyLive: {
                        verifyPayment(shift: shift, orderId: ord.order.gatewayOrderId, sandbox: false)
                    }
                )
            }
        }
        .sheet(item: $pendingDraft) { draft in
            ShiftReviewSheet(
                draft: draft,
                isBusy: postBusy,
                onConfirm: { submitPreparedShift(draft) },
                onCancel: { pendingDraft = nil }
            )
        }
        .onReceive(kioskTimer) { _ in
            guard let tok = tokenInfo, activeKioskShiftId == tok.shiftId else { return }
            if kioskCountdown > 0 {
                kioskCountdown -= 1
            }
            if kioskCountdown <= 2 && lastAutoRefreshedQr != tok.qrPayload && !kioskRefreshing {
                lastAutoRefreshedQr = tok.qrPayload
                Task { await refreshKioskToken(shiftId: tok.shiftId, surfaceError: false) }
            }
        }
        .task { await refreshAll() }
    }

    private func refreshKioskToken(shiftId: String, surfaceError: Bool) async {
        guard !kioskRefreshing else { return }
        kioskRefreshing = true
        do {
            let refreshed = try await api.fetchManagerToken(shiftId: shiftId)
            tokenInfo = refreshed
            kioskCountdown = max(1, refreshed.expiresInSeconds)
        } catch {
            if surfaceError {
                banner = error.localizedDescription
            }
        }
        kioskRefreshing = false
    }

    private func loadBizMe() async {
        bizMeError = nil
        do {
            bizMe = try await api.fetchBusinessMe()
        } catch {
            bizMeError = error.localizedDescription
        }
    }

    private func loadVenues() async {
        venuesError = nil
        do {
            let v = try await api.fetchBusinessVenues()
            venues = v
            if selectedVenueId.isEmpty { selectedVenueId = v.first?.id ?? "" }
        } catch {
            venuesError = error.localizedDescription
        }
    }

    private func loadCatalog() async {
        catalogError = nil
        do {
            let cat = try await api.fetchCatalog()
            categories = cat.categories
            if selectedCategoryId.isEmpty { selectedCategoryId = cat.categories.first?.id ?? "" }
        } catch {
            catalogError = error.localizedDescription
        }
    }

    private func loadNotifications() async {
        notificationsError = nil
        do {
            let res = try await api.fetchNotifications()
            notifications = res.notifications
            unreadCount = res.unreadCount
        } catch {
            notificationsError = error.localizedDescription
        }
    }

    private func loadShiftPaymentStatus(shiftId: String) async {
        paymentStatusErrors[shiftId] = nil
        do {
            let st = try await api.fetchShiftPaymentStatus(shiftId: shiftId)
            paymentStatusMap[shiftId] = st
        } catch {
            paymentStatusErrors[shiftId] = error.localizedDescription
        }
    }

    private func refreshAll() async {
        loading = true
        errorMessage = nil
        do {
            let loadedShifts = try await api.fetchBusinessShifts()
            shifts = loadedShifts
            await loadBizMe()
            await loadVenues()
            await loadCatalog()
            await loadNotifications()
            var map: [String: PaymentStatusResponse] = [:]
            var errMap: [String: String] = [:]
            for sh in loadedShifts {
                do {
                    map[sh.id] = try await api.fetchShiftPaymentStatus(shiftId: sh.id)
                } catch {
                    errMap[sh.id] = error.localizedDescription
                }
            }
            paymentStatusMap = map
            paymentStatusErrors = errMap
        } catch {
            errorMessage = error.localizedDescription
        }
        loading = false
    }

    private func markNotificationRead(_ id: String) {
        let readKey = "read-\(id)"
        guard busyActionKey == nil else { return }
        busyActionKey = readKey
        Task {
            do {
                try await api.markNotificationRead(id: id)
                await loadNotifications()
            } catch {
                banner = error.localizedDescription
            }
            busyActionKey = nil
        }
    }

    private func requestAndSyncPush() {
        guard !pushBusy else { return }
        pushBusy = true
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            Task {
                if granted {
                    await MainActor.run {
                        UIApplication.shared.registerForRemoteNotifications()
                    }
                    do {
                        let resolved = try await PushTokenProvider.shared.syncNow(
                            api: api,
                            role: api.currentRole,
                            force: true
                        )
                        await MainActor.run {
                            pushNote = PushTokenProvider.shared.formatSyncNote(
                                isLiveApns: resolved.isLiveApns,
                                token: resolved.token
                            )
                            pushBusy = false
                        }
                    } catch {
                        await MainActor.run {
                            pushNote = "Permission granted; push sync will retry."
                            pushBusy = false
                        }
                    }
                } else {
                    await MainActor.run {
                        pushNote = "Notifications denied. In-app alerts remain active."
                        pushBusy = false
                    }
                }
            }
        }
    }

    private func refreshCheckoutStatus(shift: ShiftDto) {
        guard !checkoutRefreshingStatus else { return }
        checkoutRefreshingStatus = true
        checkoutStatusNote = nil
        Task {
            do {
                let st = try await api.fetchShiftPaymentStatus(shiftId: shift.id)
                paymentStatusMap[shift.id] = st
                paymentStatusErrors[shift.id] = nil
                if let resolved = st.resolvedPayment {
                    if resolved.status.uppercased() == "SETTLED" {
                        banner = "Payment captured: ₹\(Int(resolved.totalPaidAmount)) (\(resolved.invoiceNumber))"
                        checkoutOrder = nil
                        checkoutTargetShift = nil
                        checkoutStatusNote = nil
                        paymentIdInput = ""
                        signatureInput = ""
                        await refreshAll()
                    } else {
                        checkoutStatusNote = CheckoutStateMapper.formatPaymentStatusLabel(payment: resolved)
                    }
                } else {
                    checkoutStatusNote = "Payment Pending — complete checkout on web or verify below."
                }
            } catch {
                checkoutStatusNote = error.localizedDescription
            }
            checkoutRefreshingStatus = false
        }
    }

    private func decide(_ shiftId: String, _ appId: String, _ decision: String) {
        let appKey = "app-\(appId)"
        guard busyActionKey == nil else { return }
        busyActionKey = appKey
        Task {
            do {
                _ = try await api.decideApplication(shiftId: shiftId, appId: appId, decision: decision)
                await refreshAll()
            } catch {
                banner = error.localizedDescription
            }
            busyActionKey = nil
        }
    }

    private func verifyPayment(shift: ShiftDto, orderId: String, sandbox: Bool) {
        guard !checkoutBusy else { return }
        checkoutBusy = true
        Task {
            do {
                let res = try await api.verifyCheckout(
                    shiftId: shift.id,
                    orderId: orderId,
                    paymentId: sandbox ? nil : paymentIdInput,
                    signature: sandbox ? nil : signatureInput,
                    sandboxAutoSign: sandbox
                )
                banner = "Payment captured: ₹\(Int(res.payment.totalPaidAmount)) (\(res.payment.invoiceNumber))"
                checkoutOrder = nil
                checkoutTargetShift = nil
                paymentIdInput = ""
                signatureInput = ""
                await refreshAll()
            } catch {
                banner = error.localizedDescription
            }
            checkoutBusy = false
        }
    }

    private func prepareShiftReview() {
        guard bizMe?.kycStatus == "VERIFIED" else {
            postBanner = "Verified business KYC is required before publishing shifts."
            return
        }
        guard !postBusy, !selectedVenueId.isEmpty else { return }
        let cleanTitle = titleInput.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanRole = roleInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanTitle.isEmpty, !cleanRole.isEmpty else {
            postBanner = "Title and role name are required."
            return
        }
        let tz = ShiftTimeFormatter.resolveTimeZone(timezoneInput)
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = tz
        let startParts = startTime.split(separator: ":").compactMap { Int($0) }
        let endParts = endTime.split(separator: ":").compactMap { Int($0) }
        guard startParts.count == 2, endParts.count == 2 else {
            postBanner = "Use HH:mm format for start and end times."
            return
        }
        let dayComps = cal.dateComponents([.year, .month, .day], from: shiftDate)
        guard let startDt = cal.date(from: DateComponents(year: dayComps.year, month: dayComps.month, day: dayComps.day, hour: startParts[0], minute: startParts[1])),
              var endDt = cal.date(from: DateComponents(year: dayComps.year, month: dayComps.month, day: dayComps.day, hour: endParts[0], minute: endParts[1])) else {
            postBanner = "Invalid shift date/time."
            return
        }
        if endDt <= startDt {
            endDt = cal.date(byAdding: .day, value: 1, to: endDt) ?? endDt
        }
        let iso = ISO8601DateFormatter()
        let venueName = venues.first(where: { $0.id == selectedVenueId })?.name ?? "Selected Venue"
        let categoryName = categories.first(where: { $0.id == selectedCategoryId })?.name ?? "General"
        let cleanDesc = descInput.trimmingCharacters(in: .whitespacesAndNewlines)
        pendingDraft = ShiftPublishDraft(
            venueId: selectedVenueId,
            venueName: venueName,
            categoryId: selectedCategoryId,
            categoryName: categoryName,
            title: cleanTitle,
            roleName: cleanRole,
            description: cleanDesc.isEmpty ? "On-site shift support" : cleanDesc,
            dressCode: dressInput.trimmingCharacters(in: .whitespacesAndNewlines),
            requiredHeadcount: max(1, Int(headcountInput) ?? 1),
            startAtIso: iso.string(from: startDt),
            endAtIso: iso.string(from: endDt),
            timezone: tz.identifier,
            payType: payTypeInput,
            payRate: Double(payRateInput) ?? 200,
            instantBook: instantBookInput
        )
    }

    private func submitPreparedShift(_ draft: ShiftPublishDraft) {
        guard !postBusy else { return }
        postBusy = true
        Task {
            do {
                let res = try await api.createShift(body: [
                    "venueId": draft.venueId,
                    "categoryId": draft.categoryId,
                    "title": draft.title,
                    "roleName": draft.roleName,
                    "description": draft.description,
                    "dressCode": draft.dressCode,
                    "requiredHeadcount": draft.requiredHeadcount,
                    "startAt": draft.startAtIso,
                    "endAt": draft.endAtIso,
                    "timezone": draft.timezone,
                    "payType": draft.payType,
                    "payRate": draft.payRate,
                    "instantBook": draft.instantBook
                ])
                if res.shift.status == "OPEN" {
                    postBanner = "Published! Visible to verified workers nearby."
                    if !UserDefaults.standard.bool(forKey: "ps_milestone_first_shift") {
                        UserDefaults.standard.set(true, forKey: "ps_milestone_first_shift")
                        bizMilestone = ("First Shift Published!", "Verified students nearby can now view and apply.")
                    }
                } else if res.shift.moderationStatus == "UNAVAILABLE_RETRY" {
                    postBanner = "Moderation Check Delayed — queued for review or retry."
                } else {
                    postBanner = "Under Review — hidden from discovery until approved."
                }
                pendingDraft = nil
                titleInput = ""
                descInput = ""
                await refreshAll()
            } catch {
                postBanner = error.localizedDescription
            }
            postBusy = false
        }
    }
}

private struct ShiftPublishDraft: Identifiable {
    let id = UUID()
    let venueId: String
    let venueName: String
    let categoryId: String
    let categoryName: String
    let title: String
    let roleName: String
    let description: String
    let dressCode: String
    let requiredHeadcount: Int
    let startAtIso: String
    let endAtIso: String
    let timezone: String
    let payType: String
    let payRate: Double
    let instantBook: Bool
}

private struct ShiftReviewSheet: View {
    let draft: ShiftPublishDraft
    let isBusy: Bool
    let onConfirm: () -> Void
    let onCancel: () -> Void

    var body: some View {
        let win = ShiftTimeFormatter.formatWindow(startAtIso: draft.startAtIso, endAtIso: draft.endAtIso, timezone: draft.timezone)
        NavigationStack {
            Form {
                Section("Shift Summary") {
                    Text(draft.title).font(PartShiftFont.titleMedium)
                    Text("Role: \(draft.roleName) · \(draft.categoryName)")
                    Text("Venue: \(draft.venueName)")
                    Text("Schedule: \(win.dateLabel) · \(win.timeRangeLabel) (\(win.timezoneId))")
                    Text("Headcount: \(draft.requiredHeadcount) worker(s)")
                    Text("Pay: ₹\(Int(draft.payRate))/\(draft.payType == "FIXED" ? "shift" : "hr")")
                    Text("Booking: \(draft.instantBook ? "Instant Book" : "Manual Approval")")
                    Text("Dress Code: \(draft.dressCode)")
                }
                Section {
                    Button(isBusy ? "Publishing..." : "Confirm & Publish", action: onConfirm)
                        .disabled(isBusy)
                        .frame(minHeight: 44)
                    Button("Back to Edit", role: .cancel, action: onCancel)
                        .disabled(isBusy)
                        .frame(minHeight: 44)
                }
            }
            .navigationTitle("Review & Confirm")
        }
    }
}

struct CheckoutSheetView: View {
    let shift: ShiftDto
    let orderRes: CheckoutOrderResponse
    @Binding var paymentId: String
    @Binding var signature: String
    @Binding var isBusy: Bool
    @Binding var isRefreshingStatus: Bool
    let statusNote: String?
    let onOpenHosted: () -> Void
    let onRefreshStatus: () -> Void
    let onConfirmSandbox: () -> Void
    let onVerifyLive: () -> Void

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let allowSandbox = CheckoutStateMapper.canUseSandboxAutoSign(orderMode: orderRes.order.mode)
        NavigationStack {
            Form {
                if allowSandbox {
                    Section {
                        Text("Local simulation")
                            .font(PartShiftFont.labelLarge)
                            .foregroundStyle(StitchColors.primary)
                    }
                }
                Section("Order Summary") {
                    Text(shift.title).font(PartShiftFont.titleMedium)
                    Text("Order ID: \(orderRes.order.gatewayOrderId)").font(PartShiftFont.bodySmall)
                    if let b = orderRes.breakdown {
                        Text("Total Payable: ₹\(String(format: "%.2f", b.totalPaidAmount ?? 0))")
                            .font(PartShiftFont.financialMedium)
                    }
                    if let note = statusNote, !note.isEmpty {
                        Text(note)
                            .font(PartShiftFont.bodySmall)
                            .foregroundStyle(note.localizedCaseInsensitiveContains("failed") ? StitchColors.errorText : StitchColors.primary)
                    }
                }
                if allowSandbox {
                    Section {
                        Button(isBusy ? "Confirming..." : "Confirm Sandbox Payment", action: onConfirmSandbox)
                            .disabled(isBusy)
                            .frame(minHeight: 44)
                    }
                } else {
                    Section(orderRes.order.keyId?.hasPrefix("rzp_test_") == true ? "Razorpay Test Mode" : "Razorpay Checkout") {
                        Button("Open Hosted Checkout", action: onOpenHosted)
                            .frame(minHeight: 44)
                        Button(isRefreshingStatus ? "Refreshing Status..." : "Refresh Payment Status", action: onRefreshStatus)
                            .disabled(isBusy || isRefreshingStatus)
                            .frame(minHeight: 44)
                        TextField("razorpay_payment_id (optional manual verify)", text: $paymentId).frame(minHeight: 44)
                        TextField("razorpay_signature (optional manual verify)", text: $signature).frame(minHeight: 44)
                        Button(isBusy ? "Verifying..." : "Verify Razorpay Payment", action: onVerifyLive)
                            .disabled(isBusy || isRefreshingStatus || paymentId.isEmpty || signature.isEmpty)
                            .frame(minHeight: 44)
                    }
                }
            }
            .navigationTitle("Checkout")
            .toolbar { Button("Close") { dismiss() } }
        }
    }
}
