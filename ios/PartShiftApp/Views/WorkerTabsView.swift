import SwiftUI
import MapKit
import PhotosUI
import UserNotifications

struct WorkerTabsView: View {
    @ObservedObject var api = ApiClient.shared
    @StateObject private var location = LocationManager()

    @State private var selectedTab = 0
    @State private var cities: [CityDto] = []
    @State private var selectedCity: CityDto?

    // Independent section state (PS-14)
    @State private var feed: [ShiftDto] = []
    @State private var feedLoading = true
    @State private var feedError: String?

    @State private var workerMe: WorkerMeDto?
    @State private var profileLoading = true
    @State private var profileError: String?

    @State private var wallet: WalletDto?
    @State private var walletLoading = true
    @State private var walletError: String?

    @State private var notifications: [NotificationDto] = []
    @State private var notificationsError: String?
    @State private var showNotificationsSheet = false

    // Filters & detail modals
    @State private var showMap = false
    @State private var instantOnly = false
    @State private var savedOnly = false
    @State private var savedShiftIds: Set<String> = Set(UserDefaults.standard.stringArray(forKey: "ps_saved_shifts") ?? [])
    @State private var undoRemovedSaved: (id: String, title: String)?
    @State private var milestoneNotice: (title: String, detail: String)?
    @State private var radiusKm: Double = 30
    @State private var minPay: Double = 0
    @State private var selectedMapShift: ShiftDto?
    @State private var detailShift: ShiftDto?
    @State private var detailWithdrawError: String?
    @State private var reportTarget: ShiftDto?
    @State private var busyShiftId: String?
    @State private var busyActionKey: String?
    @State private var withdrawError: String?
    @State private var lastWithdrawShiftId: String?

    // Check-in / GPS blocking
    @State private var otpInput = ""
    @State private var qrScanTarget: (shiftId: String, isCheckout: Bool)?
    @State private var gpsAlertMessage: String?

    // Profile & KYC
    @State private var fullNameInput = ""
    @State private var collegeInput = ""
    @State private var preferredAreaInput = ""
    @State private var skillsInput = ""
    @State private var bioInput = ""
    @State private var profileSaving = false

    @State private var upiInput = ""
    @State private var upiSaving = false

    @State private var docType = "AADHAAR"
    @State private var docNumberInput = ""
    @State private var dobInput = "2001-06-15"
    @State private var idFrontPickerItem: PhotosPickerItem?
    @State private var showIdFrontCamera = false
    @State private var idFrontUploadedUrl: String?
    @State private var idFrontUploading = false
    @State private var showSelfieSheet = false
    @State private var selfieUploadedUrl: String?
    @State private var selfieUploading = false
    @State private var kycSubmitting = false
    @State private var weekendAvailable = true
    @State private var pushNote: String?
    @State private var pushBusy = false
    @State private var banner = ""

    var body: some View {
        TabView(selection: $selectedTab) {
            // 1. Find Shifts
            NavigationStack {
                VStack(spacing: 8) {
                    if !banner.isEmpty {
                        Text(banner)
                            .font(PartShiftFont.labelSmall)
                            .padding(8)
                            .frame(maxWidth: .infinity)
                            .background(StitchColors.primaryContainer)
                            .foregroundStyle(StitchColors.onPrimaryContainer)
                    }

                    if !location.hasLiveFix {
                        HStack {
                            Text(
                                location.isPermissionDenied
                                    ? "Location permission denied — browsing \(selectedCity?.name ?? "city") catalog."
                                    : "Waiting for GPS — browsing \(selectedCity?.name ?? "city") catalog."
                            )
                            .font(PartShiftFont.bodySmall)
                            .fixedSize(horizontal: false, vertical: true)
                            Spacer()
                            Button("Enable GPS") {
                                location.requestPermissionAndRefresh()
                            }
                            .font(PartShiftFont.buttonSmall)
                            .frame(minHeight: 44)
                        }
                        .padding(10)
                        .background(StitchColors.surfaceElevated)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .padding(.horizontal)
                    }

                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            if !cities.isEmpty {
                                Menu(selectedCity?.name ?? "City") {
                                    ForEach(cities) { city in
                                        Button(city.name) {
                                            selectedCity = city
                                            Task { await loadFeedSection() }
                                        }
                                    }
                                }
                                .buttonStyle(.bordered)
                                .frame(minHeight: 44)
                            }

                            Menu("\(Int(radiusKm))km") {
                                Button("10 km") { radiusKm = 10; Task { await loadFeedSection() } }
                                Button("30 km") { radiusKm = 30; Task { await loadFeedSection() } }
                                Button("50 km") { radiusKm = 50; Task { await loadFeedSection() } }
                            }
                            .buttonStyle(.bordered)
                            .frame(minHeight: 44)

                            Menu(minPay > 0 ? "₹\(Int(minPay))+" : "Any Pay") {
                                Button("Any Pay") { minPay = 0; Task { await loadFeedSection() } }
                                Button("₹180+/hr") { minPay = 180; Task { await loadFeedSection() } }
                                Button("₹220+/hr") { minPay = 220; Task { await loadFeedSection() } }
                            }
                            .buttonStyle(.bordered)
                            .frame(minHeight: 44)

                            Toggle("Instant", isOn: $instantOnly)
                                .toggleStyle(.button)
                                .frame(minHeight: 44)
                                .onChange(of: instantOnly) { _, _ in Task { await loadFeedSection() } }

                            Toggle("Saved (\(savedShiftIds.count))", isOn: $savedOnly)
                                .toggleStyle(.button)
                                .frame(minHeight: 44)

                            Picker("View", selection: $showMap) {
                                Text("List").tag(false)
                                Text("Map").tag(true)
                            }
                            .pickerStyle(.segmented)
                            .frame(width: 110)
                        }
                        .padding(.horizontal)
                    }

                    if let m = milestoneNotice {
                        MilestoneBurstBanner(title: m.title, detail: m.detail) {
                            milestoneNotice = nil
                        }
                        .padding(.horizontal)
                    }

                    if let removed = undoRemovedSaved {
                        HStack {
                            Text("Removed \"\(removed.title)\" from saved.")
                                .font(PartShiftFont.bodySmall)
                            Spacer()
                            Button("Undo") {
                                toggleSavedShift(removed.id, title: removed.title)
                            }
                            .font(PartShiftFont.buttonSmall)
                            .frame(minHeight: 44)
                        }
                        .padding(.horizontal, 12)
                        .background(StitchColors.surfaceElevated)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                        .padding(.horizontal)
                    }

                    if let err = feedError {
                        SectionErrorBanner(message: err) { Task { await loadFeedSection() } }
                            .padding(.horizontal)
                    }

                    if feedLoading && feed.isEmpty {
                        ScrollView {
                            VStack(spacing: 12) {
                                SkeletonCardView()
                                SkeletonCardView()
                                SkeletonCardView()
                            }
                            .padding()
                        }
                    } else if showMap {
                        ZStack(alignment: .bottom) {
                            Map {
                                ForEach(feed) { shift in
                                    if let v = shift.venue {
                                        Annotation("\(shift.roleName) ₹\(Int(shift.payRate))", coordinate: CLLocationCoordinate2D(latitude: v.lat, longitude: v.lng)) {
                                            Button {
                                                selectedMapShift = shift
                                            } label: {
                                                Text("₹\(Int(shift.payRate))")
                                                    .font(PartShiftFont.financialSmall)
                                                    .monospacedDigit()
                                                    .padding(.horizontal, 8)
                                                    .padding(.vertical, 6)
                                                    .background(StitchColors.primary)
                                                    .foregroundStyle(.white)
                                                    .clipShape(Capsule())
                                            }
                                            .frame(minWidth: 44, minHeight: 44)
                                            .contentShape(Rectangle())
                                            .accessibilityLabel("\(shift.title), ₹\(Int(shift.payRate)) per \(shift.payType == "FIXED" ? "shift" : "hour")")
                                        }
                                    }
                                }
                            }
                            if let sel = selectedMapShift {
                                VStack(alignment: .leading, spacing: 6) {
                                    Text(sel.title).font(PartShiftFont.titleMedium)
                                    Text("\(sel.venue?.name ?? "") • ₹\(Int(sel.payRate))/hr")
                                        .font(PartShiftFont.bodySmall)
                                        .monospacedDigit()
                                    HStack {
                                        Button("Details") {
                                            detailShift = sel
                                            selectedMapShift = nil
                                        }
                                        .buttonStyle(.borderedProminent)
                                        .frame(minHeight: 44)
                                    }
                                }
                                .padding()
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(.regularMaterial)
                                .clipShape(RoundedRectangle(cornerRadius: 16))
                                .padding()
                            }
                        }
                    } else {
                        let visibleFeed = savedOnly ? feed.filter { savedShiftIds.contains($0.id) } : feed
                        if visibleFeed.isEmpty && feedError == nil {
                            if savedOnly {
                                EmptyStatePanelView(
                                    title: "No saved shifts yet",
                                    description: "Bookmark or swipe left on a shift card to save it for later.",
                                    actionLabel: "Show All Shifts"
                                ) {
                                    savedOnly = false
                                }
                                .padding()
                            } else {
                                EmptyStatePanelView(
                                    title: "No matching shifts nearby",
                                    description: "Try expanding your radius to 50km or selecting another city.",
                                    actionLabel: "Expand to 50km"
                                ) {
                                    radiusKm = 50; minPay = 0; instantOnly = false
                                    Task { await loadFeedSection() }
                                }
                                .padding()
                            }
                            Spacer()
                        } else {
                        List(visibleFeed) { shift in
                            let win = ShiftTimeFormatter.formatWindow(startAtIso: shift.startAt, endAtIso: shift.endAt, timezone: shift.timezone)
                            let spots = ShiftCapacityHelper.spotsLabel(required: shift.requiredHeadcount, filled: shift.filledHeadcount, serverRemainingSpots: shift.remainingSpots)
                            let full = ShiftCapacityHelper.isFull(required: shift.requiredHeadcount, filled: shift.filledHeadcount, serverRemainingSpots: shift.remainingSpots)
                            let isSaved = savedShiftIds.contains(shift.id)

                            VStack(alignment: .leading, spacing: 8) {
                                HStack(alignment: .top) {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(shift.title)
                                            .font(PartShiftFont.titleMedium)
                                            .fixedSize(horizontal: false, vertical: true)
                                        Text("\(shift.business?.companyName ?? "")\(shift.business?.kycStatus == "VERIFIED" ? " · Verified" : "")")
                                            .font(PartShiftFont.labelSmall)
                                            .foregroundStyle(StitchColors.primary)
                                    }
                                    Spacer()
                                    Text("₹\(Int(shift.payRate))/\(shift.payType == "FIXED" ? "shift" : "hr")")
                                        .font(PartShiftFont.financialMedium)
                                        .monospacedDigit()
                                        .foregroundStyle(StitchColors.primary)
                                }

                                Text("\(win.dateLabel) · \(win.timeRangeLabel) (\(win.timezoneId))")
                                    .font(PartShiftFont.bodySmall)
                                Text("\(shift.venue?.name ?? "") · \(String(format: "%.1f", shift.distanceKm ?? 0)) km · \(spots)")
                                    .font(PartShiftFont.bodySmall)
                                    .foregroundStyle(StitchColors.onSurfaceVariant)

                                HStack(spacing: 10) {
                                    if let app = shift.myApplication {
                                        Text("Status: \(app.status)")
                                            .font(PartShiftFont.labelSmall)
                                            .foregroundStyle(StitchColors.primary)
                                    } else {
                                        Button(busyShiftId == shift.id ? "Applying..." : (full ? "Shift Full" : (shift.instantBook ? "Instant Book" : "Apply"))) {
                                            applyToShift(shift)
                                        }
                                        .disabled(full || busyShiftId == shift.id)
                                        .buttonStyle(.borderedProminent)
                                        .frame(minHeight: 44)
                                    }
                                    Button("Details") {
                                        detailShift = shift
                                    }
                                    .buttonStyle(.bordered)
                                    .frame(minHeight: 44)

                                    Button {
                                        toggleSavedShift(shift.id, title: shift.title)
                                    } label: {
                                        Image(systemName: isSaved ? "bookmark.fill" : "bookmark")
                                            .foregroundStyle(isSaved ? StitchColors.primary : StitchColors.onSurfaceVariant)
                                    }
                                    .buttonStyle(.bordered)
                                    .frame(minWidth: 44, minHeight: 44)
                                    .accessibilityLabel(isSaved ? "Remove from saved shifts" : "Save shift")
                                }
                            }
                            .padding(.vertical, 4)
                            .accessibilityElement(children: .contain)
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                Button(isSaved ? "Remove" : "Save") {
                                    toggleSavedShift(shift.id, title: shift.title)
                                }
                                .tint(isSaved ? StitchColors.errorText : StitchColors.primary)
                            }
                        }
                        .refreshable { await loadFeedSection() }
                        }
                    }
                }
                .navigationTitle("Find Shifts")
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) {
                        PartShiftBrandMark(size: 26)
                    }
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        Button("Alerts") { showNotificationsSheet = true }
                            .frame(minHeight: 44)
                        Button("Refresh") { Task { await loadFeedSection() } }
                            .frame(minHeight: 44)
                    }
                }
            }
            .tabItem { Label("Find Shifts", systemImage: "briefcase.fill") }
            .tag(0)

            // 2. Applications & Geofenced Check-In
            NavigationStack {
                VStack(spacing: 12) {
                    if let err = profileError {
                        SectionErrorBanner(message: err) { Task { await loadProfileSection() } }
                            .padding(.horizontal)
                    }
                    if let wErr = withdrawError {
                        SectionErrorBanner(message: wErr) {
                            if let retryId = lastWithdrawShiftId {
                                withdrawShift(shiftId: retryId, fromDetail: false)
                            } else {
                                withdrawError = nil
                            }
                        }
                        .padding(.horizontal)
                    }
                    TextField("Enter 4-Digit Manager OTP", text: $otpInput)
                        .textFieldStyle(.roundedBorder)
                        .keyboardType(.numberPad)
                        .frame(minHeight: 44)
                        .padding(.horizontal)
                        .accessibilityLabel("Manager 4-digit OTP")

                    List {
                        ForEach(workerMe?.applications ?? []) { app in
                            VStack(alignment: .leading, spacing: 8) {
                                Text(app.shift?.title ?? "Shift").font(PartShiftFont.titleMedium)
                                if let sh = app.shift {
                                    let win = ShiftTimeFormatter.formatWindow(startAtIso: sh.startAt, endAtIso: sh.endAt, timezone: sh.timezone)
                                    Text("\(win.dateLabel) · \(win.timeRangeLabel)").font(PartShiftFont.bodySmall)
                                }
                                Text("Status: \(app.status)").font(PartShiftFont.labelSmall).foregroundStyle(StitchColors.primary)

                                ScrollView(.horizontal, showsIndicators: false) {
                                    HStack(spacing: 8) {
                                        let isShiftBusy = busyShiftId == app.shiftId
                                        if ["APPLIED", "SHORTLISTED", "CONFIRMED"].contains(app.status) {
                                            HoldToConfirmButton(
                                                label: "Hold to Withdraw",
                                                dialogTitle: "Withdraw Application?",
                                                dialogMessage: app.status == "CONFIRMED"
                                                    ? "You are confirmed for this shift. Withdrawing releases your spot."
                                                    : "Withdraw your application for this shift?",
                                                confirmLabel: "Withdraw",
                                                isBusy: isShiftBusy
                                            ) {
                                                withdrawShift(shiftId: app.shiftId, fromDetail: false)
                                            }
                                        }
                                        if app.status == "SHORTLISTED" || app.status == "CONFIRMED" {
                                            let enRouteKey = "enroute-\(app.shiftId)"
                                            Button(busyActionKey == enRouteKey ? "Updating..." : "En Route") {
                                                guard busyActionKey == nil else { return }
                                                busyActionKey = enRouteKey
                                                Task {
                                                    do {
                                                        _ = try await api.confirmLockIn(shiftId: app.shiftId, enRoute: true)
                                                        banner = "Marked En Route!"
                                                        await loadProfileSection()
                                                    } catch {
                                                        banner = error.localizedDescription
                                                    }
                                                    busyActionKey = nil
                                                }
                                            }
                                            .disabled(busyActionKey == enRouteKey)
                                            .buttonStyle(.bordered)
                                            .frame(minHeight: 44)
                                        }
                                        if app.status == "CONFIRMED" || app.status == "EN_ROUTE" {
                                            Button(isShiftBusy ? "Checking In..." : "OTP In") {
                                                performAttendance(shiftId: app.shiftId, isCheckout: false, method: "OTP", proof: otpInput)
                                            }
                                            .disabled(isShiftBusy)
                                            .buttonStyle(.borderedProminent)
                                            .frame(minHeight: 44)

                                            Button("Scan QR") {
                                                if location.canUseForAttendance {
                                                    qrScanTarget = (app.shiftId, false)
                                                } else {
                                                    gpsAlertMessage = location.attendanceBlockedMessage
                                                }
                                            }
                                            .disabled(isShiftBusy)
                                            .buttonStyle(.bordered)
                                            .frame(minHeight: 44)
                                        } else if app.status == "CHECKED_IN" {
                                            Button(isShiftBusy ? "Checking Out..." : "OTP Out") {
                                                performAttendance(shiftId: app.shiftId, isCheckout: true, method: "OTP", proof: otpInput)
                                            }
                                            .disabled(isShiftBusy)
                                            .buttonStyle(.borderedProminent)
                                            .frame(minHeight: 44)

                                            Button("Scan Out") {
                                                if location.canUseForAttendance {
                                                    qrScanTarget = (app.shiftId, true)
                                                } else {
                                                    gpsAlertMessage = location.attendanceBlockedMessage
                                                }
                                            }
                                            .disabled(isShiftBusy)
                                            .buttonStyle(.bordered)
                                            .frame(minHeight: 44)
                                        } else if app.status == "SETTLED" {
                                            let rateKey = "rate-\(app.id)"
                                            Button(busyActionKey == rateKey ? "Submitting..." : "Rate 5★") {
                                                guard busyActionKey == nil else { return }
                                                busyActionKey = rateKey
                                                Task {
                                                    do {
                                                        try await api.submitReview(applicationId: app.id, rating: 5, comment: "Great shift!")
                                                        banner = "Submitted 5-star review!"
                                                    } catch {
                                                        banner = error.localizedDescription
                                                    }
                                                    busyActionKey = nil
                                                }
                                            }
                                            .disabled(busyActionKey == rateKey)
                                            .buttonStyle(.bordered)
                                            .frame(minHeight: 44)
                                        }
                                    }
                                }
                            }
                            .padding(.vertical, 4)
                        }
                        Section {
                            SupportLinksView()
                        }
                    }
                }
                .navigationTitle("Applications")
                .sheet(isPresented: Binding(get: { qrScanTarget != nil }, set: { if !$0 { qrScanTarget = nil } })) {
                    if let target = qrScanTarget {
                        QRScannerSheet { payload in
                            qrScanTarget = nil
                            performAttendance(shiftId: target.shiftId, isCheckout: target.isCheckout, method: "QR", proof: payload)
                        }
                    }
                }
            }
            .tabItem { Label("Applications", systemImage: "qrcode.viewfinder") }
            .tag(1)

            // 3. Wallet & Transfers
            NavigationStack {
                List {
                    if let err = walletError {
                        Section {
                            SectionErrorBanner(message: err) { Task { await loadWalletSection() } }
                        }
                    }
                    Section("Earnings & Reliability") {
                        Text("Settled Balance: ₹\(String(format: "%.2f", wallet?.balance ?? 0))")
                            .font(PartShiftFont.financialLarge)
                            .monospacedDigit()
                        Text("Reliability Score: \(Int(workerMe?.reliabilityScore ?? 85))/100 (\(workerMe?.tier ?? "STANDARD"))")
                            .font(PartShiftFont.bodySmall)
                            .foregroundStyle(StitchColors.onSurfaceVariant)
                    }
                    Section("UPI Payout Account") {
                        TextField("UPI ID (e.g. name@okaxis)", text: $upiInput)
                            .font(PartShiftFont.bodyMedium)
                            .frame(minHeight: 44)
                        Button(upiSaving ? "Saving..." : "Save & Verify UPI") {
                            guard !upiSaving else { return }
                            upiSaving = true
                            Task {
                                do {
                                    try await api.updateUpi(upiVpa: upiInput.trimmingCharacters(in: .whitespacesAndNewlines))
                                    banner = "UPI verified!"
                                    await loadWalletSection()
                                } catch { banner = error.localizedDescription }
                                upiSaving = false
                            }
                        }
                        .disabled(upiSaving)
                        .font(PartShiftFont.button)
                        .frame(minHeight: 44)
                    }
                    if let transfers = wallet?.payoutTransfers, !transfers.isEmpty {
                        Section("Split Payout Transfers") {
                            ForEach(transfers) { trf in
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text("\(trf.upiVpa ?? "Wallet") · \(trf.status)")
                                            .font(PartShiftFont.labelSmall)
                                        Text(CheckoutStateMapper.formatTransferLabel(transfer: trf))
                                            .font(PartShiftFont.bodySmall)
                                            .foregroundStyle(trf.status.uppercased() == "FAILED" ? StitchColors.errorText : StitchColors.onSurfaceVariant)
                                    }
                                    Spacer()
                                    Text("+₹\(Int(trf.amountInr))")
                                        .font(PartShiftFont.financialMedium)
                                        .monospacedDigit()
                                        .foregroundStyle(StitchColors.primary)
                                }
                            }
                        }
                    }
                    Section("Transactions") {
                        ForEach(wallet?.transactions ?? []) { tx in
                            HStack {
                                Text(tx.description).font(PartShiftFont.bodySmall)
                                Spacer()
                                Text("+₹\(Int(tx.amount))")
                                    .font(PartShiftFont.financialMedium)
                                    .monospacedDigit()
                                    .foregroundStyle(StitchColors.primary)
                            }
                        }
                    }
                }
                .navigationTitle("Wallet")
            }
            .tabItem { Label("Wallet", systemImage: "indianrupeesign.circle.fill") }
            .tag(2)

            // 4. Profile, KYC, Push, Theme, Support, Account Deletion
            NavigationStack {
                Form {
                    if let err = profileError {
                        Section {
                            SectionErrorBanner(message: err) { Task { await loadProfileSection() } }
                        }
                    }
                    Section("Worker Profile") {
                        TextField("Full Name", text: $fullNameInput).frame(minHeight: 44)
                        TextField("College / Institution", text: $collegeInput).frame(minHeight: 44)
                        TextField("Preferred Area", text: $preferredAreaInput).frame(minHeight: 44)
                        TextField("Skills (comma-separated)", text: $skillsInput).frame(minHeight: 44)
                        TextField("Bio", text: $bioInput).frame(minHeight: 44)
                        Toggle("Available Sat–Sun", isOn: $weekendAvailable)
                        Button(profileSaving ? "Saving..." : "Save Profile") {
                            saveWorkerProfile()
                        }
                        .disabled(profileSaving)
                        .frame(minHeight: 44)
                    }

                    Section("18+ KYC Verification") {
                        Text("Status: \(workerMe?.kycStatus ?? "UNVERIFIED") · Badge: \(workerMe?.verifiedBadge == true ? "Verified" : "Pending")")
                        if (workerMe?.latestKycSubmission?.evidenceStatus ?? workerMe?.evidenceStatus) == "LEGACY_REUPLOAD_REQUIRED" {
                            Text("KYC Evidence: Re-upload ID front & selfie to encrypted vault.")
                                .font(PartShiftFont.bodySmall)
                                .foregroundStyle(StitchColors.errorText)
                        }
                        if let latestDecision = workerMe?.decisionHistory?.first {
                            Text("Last Decision: \(latestDecision.decision)\(latestDecision.note.map { " — \($0)" } ?? "")")
                                .font(PartShiftFont.bodySmall)
                                .foregroundStyle(StitchColors.onSurfaceVariant)
                        }
                        if workerMe?.kycStatus == "REJECTED" || workerMe?.latestKycSubmission?.status == "REJECTED" {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Action Needed — Verification Rejected")
                                    .font(PartShiftFont.labelLarge)
                                    .foregroundStyle(StitchColors.errorText)
                                Text(workerMe?.latestKycSubmission?.reviewerNote ?? "Please re-upload a clear ID and live selfie.")
                                    .font(PartShiftFont.bodySmall)
                                    .foregroundStyle(StitchColors.errorText)
                            }
                        }
                        PartShiftStepProgress(
                            currentStep: workerMe?.kycStatus == "VERIFIED" ? 4 : (selfieUploadedUrl != nil ? 3 : (idFrontUploadedUrl != nil ? 2 : 1)),
                            totalSteps: 4,
                            label: workerMe?.kycStatus == "VERIFIED" ? "KYC Verified" : "e-KYC Progress",
                            indeterminate: kycSubmitting || idFrontUploading || selfieUploading
                        )
                        Picker("Document", selection: $docType) {
                            Text("Aadhaar").tag("AADHAAR")
                            Text("PAN").tag("PAN")
                        }
                        .pickerStyle(.segmented)
                        TextField("\(docType) Number", text: $docNumberInput).frame(minHeight: 44)
                        let trimmedDoc = docNumberInput.trimmingCharacters(in: .whitespacesAndNewlines)
                        let upperDoc = trimmedDoc.uppercased()
                        let docValid = docType == "AADHAAR"
                            ? (upperDoc.count == 12 && upperDoc.allSatisfy(\.isNumber))
                            : (upperDoc.range(of: "^[A-Z]{5}[0-9]{4}[A-Z]$", options: .regularExpression) != nil)
                        if !trimmedDoc.isEmpty {
                            InputValidationHint(
                                errorText: docValid ? nil : (docType == "AADHAAR" ? "Aadhaar must be 12 numeric digits." : "PAN must match AAAAA9999A (e.g. ABCDE1234F)."),
                                successText: docValid ? "\(docType) format valid" : nil
                            )
                        }
                        TextField("Date of Birth (YYYY-MM-DD, 18+)", text: $dobInput).frame(minHeight: 44)
                        PhotosPicker(selection: $idFrontPickerItem, matching: .images) {
                            Text(
                                idFrontUploading
                                    ? "Uploading \(docType) Front..."
                                    : (idFrontUploadedUrl != nil ? "\(docType) Front Uploaded ✓" : "Select \(docType) Front Photo")
                            )
                        }
                        .disabled(idFrontUploading || kycSubmitting)
                        .frame(minHeight: 44)
                        .onChange(of: idFrontPickerItem) { _, newItem in
                            guard let newItem else { return }
                            idFrontUploading = true
                            Task {
                                do {
                                    guard let rawData = try await newItem.loadTransferable(type: Data.self) else {
                                        throw PartShiftApiError.generic(400, "Could not read selected image.")
                                    }
                                    let jpegData = UIImage(data: rawData)?.jpegData(compressionQuality: 0.8) ?? rawData
                                    let b64 = "data:image/jpeg;base64," + jpegData.base64EncodedString()
                                    let url = try await api.uploadKycImage(side: "front", base64Data: b64)
                                    idFrontUploadedUrl = url
                                    banner = "\(docType) front uploaded securely!"
                                } catch {
                                    banner = error.localizedDescription
                                }
                                idFrontUploading = false
                            }
                        }
                        Button(idFrontUploading ? "Uploading..." : (idFrontUploadedUrl != nil ? "Retake \(docType) Front (Camera)" : "Capture \(docType) Front (Camera)")) {
                            showIdFrontCamera = true
                        }
                        .disabled(idFrontUploading || kycSubmitting)
                        .frame(minHeight: 44)
                        Button(selfieUploading ? "Uploading Selfie..." : (selfieUploadedUrl != nil ? "Selfie Captured ✓" : "Capture Live Selfie (Vision)")) {
                            showSelfieSheet = true
                        }
                        .disabled(selfieUploading || kycSubmitting)
                        .frame(minHeight: 44)
                        Button(kycSubmitting ? "Submitting..." : (workerMe?.kycStatus == "REJECTED" ? "Fix & Resubmit Verification" : "Submit e-KYC & Selfie")) {
                            submitKycForm()
                        }
                        .disabled(kycSubmitting || idFrontUploading || selfieUploading)
                        .frame(minHeight: 44)
                    }

                    Section("Push & In-App Alerts") {
                        if let note = pushNote {
                            Text(note).font(PartShiftFont.bodySmall).foregroundStyle(StitchColors.primary)
                        }
                        Button(pushBusy ? "Syncing..." : "Enable / Sync Push Notifications") {
                            requestAndSyncPush()
                        }
                        .disabled(pushBusy)
                        .frame(minHeight: 44)
                        Button("Manage Alerts (\(notifications.filter { $0.readAt == nil }.count) unread)") {
                            showNotificationsSheet = true
                        }
                        .frame(minHeight: 44)
                    }

                    Section {
                        PartShiftBrandLockup(subtitle: "Worker App")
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
                .navigationTitle("Profile")
                .sheet(isPresented: $showIdFrontCamera) {
                    IdFrontCameraSheet(docType: docType) { b64 in
                        idFrontUploading = true
                        Task {
                            do {
                                let url = try await api.uploadKycImage(side: "front", base64Data: b64)
                                idFrontUploadedUrl = url
                                banner = "\(docType) front captured & uploaded securely!"
                            } catch {
                                banner = error.localizedDescription
                            }
                            idFrontUploading = false
                        }
                    }
                }
                .sheet(isPresented: $showSelfieSheet) {
                    SelfieLivenessSheet { b64 in
                        selfieUploading = true
                        Task {
                            do {
                                let url = try await api.uploadKycImage(side: "selfie", base64Data: b64)
                                selfieUploadedUrl = url
                                banner = "Selfie uploaded securely!"
                            } catch {
                                banner = error.localizedDescription
                            }
                            selfieUploading = false
                        }
                    }
                }
            }
            .tabItem { Label("Profile", systemImage: "person.crop.circle.fill") }
            .tag(3)
        }
        .sheet(item: $detailShift, onDismiss: { detailWithdrawError = nil }) { shift in
            ShiftDetailSheet(
                shift: shift,
                workerVerified: workerMe?.kycStatus == "VERIFIED" || workerMe?.verifiedBadge == true,
                isBusy: busyShiftId == shift.id,
                withdrawError: detailWithdrawError,
                onApply: { applyToShift(shift) },
                onWithdraw: {
                    withdrawShift(shiftId: shift.id, fromDetail: true)
                },
                onGoToKyc: {
                    detailShift = nil
                    selectedTab = 3
                },
                onReport: {
                    detailShift = nil
                    reportTarget = shift
                }
            )
        }
        .sheet(isPresented: $showNotificationsSheet) {
            NotificationCenterSheetView(
                notifications: notifications,
                error: notificationsError,
                onMarkRead: { id in
                    _ = try? await api.markNotificationRead(id: id)
                    await loadProfileSection()
                },
                onRefresh: { await loadProfileSection() }
            )
        }
        .sheet(item: $reportTarget) { shift in
            ReportShiftSheet(shift: shift) {
                reportTarget = nil
                banner = "Listing report submitted to Trust & Safety."
            }
        }
        .alert("Live GPS Required for Check-In", isPresented: Binding(get: { gpsAlertMessage != nil }, set: { if !$0 { gpsAlertMessage = nil } })) {
            Button("Enable Location") {
                location.requestPermissionAndRefresh()
                gpsAlertMessage = nil
            }
            Button("OK", role: .cancel) { gpsAlertMessage = nil }
        } message: {
            Text(gpsAlertMessage ?? "")
        }
        .task {
            await loadAllSections()
        }
    }

    private func loadAllSections() async {
        async let f: Void = loadFeedSection()
        async let p: Void = loadProfileSection()
        async let w: Void = loadWalletSection()
        _ = await (f, p, w)
    }

    private func loadFeedSection() async {
        feedLoading = true
        feedError = nil
        do {
            if cities.isEmpty {
                let cat = try await api.fetchCatalog()
                cities = cat.cities
                if selectedCity == nil { selectedCity = cat.cities.first }
            }
            if location.canUseForAttendance, let lat = location.liveLat, let lng = location.liveLng {
                feed = try await api.fetchShiftFeed(lat: lat, lng: lng, radiusKm: radiusKm, minPay: minPay, instantOnly: instantOnly)
            } else {
                feed = try await api.fetchShiftFeed(cityId: selectedCity?.id, radiusKm: radiusKm, minPay: minPay, instantOnly: instantOnly)
            }
        } catch {
            feedError = error.localizedDescription
        }
        feedLoading = false
    }

    private func loadProfileSection() async {
        profileLoading = true
        profileError = nil
        do {
            let me = try await api.fetchWorkerMe()
            workerMe = me
            fullNameInput = me.fullName
            collegeInput = me.collegeName ?? ""
            preferredAreaInput = me.preferredArea ?? ""
            skillsInput = me.skills.joined(separator: ", ")
            bioInput = me.bio
            if let avail = me.availability {
                weekendAvailable = !(avail["sat"]?.isEmpty ?? true) || !(avail["sun"]?.isEmpty ?? true)
            }
            notifications = (try? await api.fetchNotifications().notifications) ?? []
        } catch {
            profileError = error.localizedDescription
        }
        profileLoading = false
    }

    private func loadWalletSection() async {
        walletLoading = true
        walletError = nil
        do {
            let wal = try await api.fetchWallet()
            wallet = wal
            upiInput = wal.upiVpa ?? ""
        } catch {
            walletError = error.localizedDescription
        }
        walletLoading = false
    }

    private func toggleSavedShift(_ id: String, title: String) {
        if savedShiftIds.contains(id) {
            savedShiftIds.remove(id)
            undoRemovedSaved = (id, title)
        } else {
            savedShiftIds.insert(id)
            undoRemovedSaved = nil
        }
        UserDefaults.standard.set(Array(savedShiftIds), forKey: "ps_saved_shifts")
    }

    private func applyToShift(_ shift: ShiftDto) {
        guard busyShiftId != shift.id else { return }
        busyShiftId = shift.id
        Task {
            do {
                let res = try await api.applyToShift(shiftId: shift.id)
                banner = res.alreadyApplied == true ? "Already applied (\(res.status))." : "Applied! Status: \(res.status)"
                if res.alreadyApplied != true, !UserDefaults.standard.bool(forKey: "ps_milestone_first_apply") {
                    UserDefaults.standard.set(true, forKey: "ps_milestone_first_apply")
                    milestoneNotice = ("First Shift Application Sent!", "Track your shortlist and 100m check-in details in Applications.")
                }
                detailShift = nil
                await loadFeedSection()
                await loadProfileSection()
            } catch {
                banner = error.localizedDescription
            }
            busyShiftId = nil
        }
    }

    private func withdrawShift(shiftId: String, fromDetail: Bool) {
        guard busyShiftId != shiftId else { return }
        busyShiftId = shiftId
        withdrawError = nil
        detailWithdrawError = nil
        Task {
            do {
                let updated = try await api.withdrawApplication(shiftId: shiftId)
                banner = "Application \(updated.status.lowercased())."
                lastWithdrawShiftId = nil
                if fromDetail {
                    detailShift = nil
                }
                await loadFeedSection()
                await loadProfileSection()
            } catch {
                lastWithdrawShiftId = shiftId
                if fromDetail {
                    detailWithdrawError = error.localizedDescription
                } else {
                    withdrawError = error.localizedDescription
                }
            }
            busyShiftId = nil
        }
    }

    private func performAttendance(shiftId: String, isCheckout: Bool, method: String, proof: String) {
        guard busyShiftId != shiftId else { return }
        guard location.canUseForAttendance, let lat = location.liveLat, let lng = location.liveLng else {
            gpsAlertMessage = location.attendanceBlockedMessage
            return
        }
        busyShiftId = shiftId
        Task {
            do {
                let res = isCheckout
                    ? try await api.checkOut(shiftId: shiftId, lat: lat, lng: lng, isMockLocation: location.isSimulated, method: method, proof: proof)
                    : try await api.checkIn(shiftId: shiftId, lat: lat, lng: lng, isMockLocation: location.isSimulated, method: method, proof: proof)
                banner = "\(isCheckout ? "Checked out" : "Checked in") via \(method) at \(res.distanceM)m!"
                await loadProfileSection()
            } catch {
                banner = error.localizedDescription
            }
            busyShiftId = nil
        }
    }

    private func saveWorkerProfile() {
        guard !profileSaving else { return }
        profileSaving = true
        Task {
            do {
                let avail: [String: [String]] = weekendAvailable ? ["sat": ["08:00-23:00"], "sun": ["08:00-23:00"]] : [:]
                let skills = skillsInput.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
                try await api.updateWorkerMe(body: [
                    "fullName": fullNameInput.trimmingCharacters(in: .whitespaces),
                    "collegeName": collegeInput.trimmingCharacters(in: .whitespaces),
                    "preferredArea": preferredAreaInput.trimmingCharacters(in: .whitespaces),
                    "skills": skills,
                    "bio": bioInput.trimmingCharacters(in: .whitespaces),
                    "availability": avail
                ])
                banner = "Profile updated!"
                await loadProfileSection()
            } catch {
                banner = error.localizedDescription
            }
            profileSaving = false
        }
    }

    private func submitKycForm() {
        guard !kycSubmitting else { return }
        let cleanDoc = docNumberInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanDoc.isEmpty else {
            banner = "Enter your \(docType) number before submitting."
            return
        }
        guard let frontUrl = idFrontUploadedUrl, !frontUrl.isEmpty else {
            banner = "Upload or capture your \(docType) front photo before submitting."
            return
        }
        guard let selfieUrl = selfieUploadedUrl, !selfieUrl.isEmpty else {
            banner = "Capture a live selfie before submitting."
            return
        }
        kycSubmitting = true
        Task {
            do {
                try await api.submitKyc(
                    docType: docType,
                    docNumber: cleanDoc,
                    dob: dobInput,
                    frontImageUrl: frontUrl,
                    selfieUrl: selfieUrl
                )
                banner = "KYC submitted for verification!"
                await loadProfileSection()
            } catch {
                banner = error.localizedDescription
            }
            kycSubmitting = false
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
}

struct ShiftDetailSheet: View {
    let shift: ShiftDto
    let workerVerified: Bool
    let isBusy: Bool
    let withdrawError: String?
    let onApply: () -> Void
    let onWithdraw: () -> Void
    let onGoToKyc: () -> Void
    let onReport: () -> Void

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let win = ShiftTimeFormatter.formatWindow(startAtIso: shift.startAt, endAtIso: shift.endAt, timezone: shift.timezone)
        let spots = ShiftCapacityHelper.spotsLabel(required: shift.requiredHeadcount, filled: shift.filledHeadcount, serverRemainingSpots: shift.remainingSpots)
        let isFull = ShiftCapacityHelper.isFull(required: shift.requiredHeadcount, filled: shift.filledHeadcount, serverRemainingSpots: shift.remainingSpots)

        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(shift.title).font(PartShiftFont.pageHeading)
                            Text("\(shift.business?.companyName ?? "")\(shift.business?.kycStatus == "VERIFIED" ? " · Verified Employer" : "")")
                                .font(PartShiftFont.labelLarge)
                                .foregroundStyle(StitchColors.primary)
                        }
                        Spacer()
                        Text("₹\(Int(shift.payRate))/\(shift.payType == "FIXED" ? "shift" : "hr")")
                            .font(PartShiftFont.financialLarge)
                            .foregroundStyle(StitchColors.primary)
                    }

                    Text("\(win.dateLabel) · \(win.timeRangeLabel) (\(win.timezoneId))")
                        .font(PartShiftFont.bodyMedium)
                    Text(spots)
                        .font(PartShiftFont.labelLarge)
                        .foregroundStyle(isFull ? StitchColors.errorText : StitchColors.primary)

                    if !workerVerified {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("18+ KYC Verification Required")
                                .font(PartShiftFont.titleMedium)
                                .foregroundStyle(StitchColors.errorText)
                            Text("Verify your Aadhaar/PAN and selfie in Profile before applying.")
                                .font(PartShiftFont.bodySmall)
                            Button("Go to Verification", action: onGoToKyc)
                                .buttonStyle(.borderedProminent)
                                .frame(minHeight: 44)
                        }
                        .padding(12)
                        .background(StitchColors.errorContainer)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    }

                    Text("Duties & Dress Code").font(PartShiftFont.titleMedium)
                    Text(shift.description).font(PartShiftFont.bodyMedium)
                    Text("Dress Code: \(shift.dressCode)").font(PartShiftFont.bodySmall).foregroundStyle(StitchColors.onSurfaceVariant)

                    Text("Venue & Arrival Guidance").font(PartShiftFont.titleMedium)
                    Text("\(shift.venue?.name ?? "") — \(shift.venue?.address ?? "")")
                        .font(PartShiftFont.bodySmall)
                    Text("Check-in requires live GPS within \(shift.venue?.geofenceRadiusM ?? 100)m and manager QR/OTP.")
                        .font(PartShiftFont.bodySmall)
                        .foregroundStyle(StitchColors.onSurfaceVariant)

                    if let app = shift.myApplication {
                        Text("Application Status: \(app.status)").font(PartShiftFont.labelLarge)
                        if let wErr = withdrawError {
                            SectionErrorBanner(message: wErr, onRetry: onWithdraw)
                        }
                        if ["APPLIED", "SHORTLISTED", "CONFIRMED"].contains(app.status) {
                            HoldToConfirmButton(
                                label: "Hold to Withdraw Application",
                                dialogTitle: "Withdraw Application?",
                                dialogMessage: app.status == "CONFIRMED"
                                    ? "You are already CONFIRMED for this shift. Withdrawing releases your spot."
                                    : "Withdraw your application for this shift?",
                                confirmLabel: "Withdraw",
                                isBusy: isBusy,
                                onConfirm: onWithdraw
                            )
                        }
                    } else {
                        Button(isBusy ? "Submitting..." : (isFull ? "Shift Full" : (shift.instantBook ? "Instant Book Shift" : "Apply for Shift")), action: onApply)
                            .disabled(isFull || isBusy)
                            .buttonStyle(.borderedProminent)
                            .frame(maxWidth: .infinity, minHeight: 44)
                    }

                    Button("Report Listing", role: .destructive, action: onReport)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .padding()
            }
            .navigationTitle("Shift Details")
            .toolbar { Button("Close") { dismiss() } }
        }
    }
}

struct ReportShiftSheet: View {
    let shift: ShiftDto
    let onSubmitted: () -> Void

    @ObservedObject var api = ApiClient.shared
    @Environment(\.dismiss) private var dismiss
    @State private var reasonCategory = "MISLEADING_PAY"
    @State private var details = ""
    @State private var submitting = false
    @State private var errorMsg: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Reason") {
                    Picker("Category", selection: $reasonCategory) {
                        Text("Misleading pay or hours").tag("MISLEADING_PAY")
                        Text("Unsafe venue or duties").tag("UNSAFE_VENUE")
                        Text("Spam or off-platform fee").tag("SPAM_SCAM")
                        Text("Other concern").tag("OTHER")
                    }
                    TextField("Additional details (optional)", text: $details, axis: .vertical)
                        .lineLimit(3...6)
                }
                if let err = errorMsg {
                    Section {
                        Text(err).foregroundStyle(StitchColors.errorText).font(PartShiftFont.bodySmall)
                    }
                }
                Section {
                    Button(submitting ? "Submitting..." : "Submit Report") {
                        guard !submitting else { return }
                        submitting = true
                        errorMsg = nil
                        Task {
                            do {
                                _ = try await api.reportShift(shiftId: shift.id, reasonCategory: reasonCategory, details: details)
                                onSubmitted()
                                dismiss()
                            } catch {
                                errorMsg = error.localizedDescription
                            }
                            submitting = false
                        }
                    }
                    .disabled(submitting)
                    .frame(minHeight: 44)
                }
            }
            .navigationTitle("Report Listing")
            .toolbar { Button("Cancel") { dismiss() } }
        }
    }
}
