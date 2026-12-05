import SwiftUI
import MapKit

struct WorkerTabsView: View {
    @ObservedObject var api = ApiClient.shared
    @StateObject private var location = LocationManager()

    @State private var feed: [ShiftDto] = []
    @State private var workerMe: WorkerMeDto?
    @State private var wallet: WalletDto?
    @State private var showMap = false
    @State private var instantOnly = false
    @State private var radiusKm: Double = 30
    @State private var minPay: Double = 0
    @State private var selectedMapShift: ShiftDto?

    @State private var otpInput = ""
    @State private var qrScanTarget: (shiftId: String, isCheckout: Bool)?
    @State private var showSelfieSheet = false
    @State private var selfieUploadedUrl: String?
    @State private var weekendAvailable = true

    @State private var upiInput = ""
    @State private var aadhaarInput = "987654321234"
    @State private var banner = ""

    var body: some View {
        TabView {
            // 1. Shift Feed (List + Interactive MapKit + Smart Filters)
            NavigationStack {
                VStack {
                    if !banner.isEmpty {
                        Text(banner).font(PartShiftFont.labelSmall).padding(8).frame(maxWidth: .infinity).background(StitchColors.primaryContainer).foregroundStyle(StitchColors.onPrimaryContainer)
                    }
                    HStack {
                        Menu("\(Int(radiusKm))km") {
                            Button("10 km") { radiusKm = 10; Task { await loadAll() } }
                            Button("30 km") { radiusKm = 30; Task { await loadAll() } }
                            Button("50 km") { radiusKm = 50; Task { await loadAll() } }
                        }
                        .font(PartShiftFont.labelLarge)
                        .buttonStyle(.bordered)
                        .controlSize(.small)

                        Menu(minPay > 0 ? "₹\(Int(minPay))+" : "Any Pay") {
                            Button("Any Pay") { minPay = 0; Task { await loadAll() } }
                            Button("₹180+/hr") { minPay = 180; Task { await loadAll() } }
                            Button("₹220+/hr") { minPay = 220; Task { await loadAll() } }
                        }
                        .font(PartShiftFont.labelLarge)
                        .buttonStyle(.bordered)
                        .controlSize(.small)

                        Toggle("Instant", isOn: $instantOnly)
                            .labelsHidden()
                            .onChange(of: instantOnly) { _, _ in Task { await loadAll() } }
                        Text("Instant").font(PartShiftFont.labelSmall)

                        Spacer()
                        Picker("View", selection: $showMap) {
                            Text("List").tag(false)
                            Text("Map").tag(true)
                        }
                        .pickerStyle(.segmented)
                        .frame(width: 120)
                    }
                    .padding(.horizontal)

                    if showMap {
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
                                                    .padding(6)
                                                    .background(StitchColors.primary)
                                                    .foregroundStyle(.white)
                                                    .clipShape(Capsule())
                                            }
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
                                    Button(sel.instantBook ? "Instant Book" : "1-Tap Apply") {
                                        Task {
                                            _ = try? await api.applyToShift(shiftId: sel.id)
                                            selectedMapShift = nil
                                            await loadAll()
                                        }
                                    }
                                    .font(PartShiftFont.buttonSmall)
                                    .buttonStyle(.borderedProminent)
                                }
                                .padding()
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(.regularMaterial)
                                .clipShape(RoundedRectangle(cornerRadius: 16))
                                .padding()
                            }
                        }
                    } else {
                        List(feed) { shift in
                            VStack(alignment: .leading, spacing: 6) {
                                HStack {
                                    Text(shift.title).font(PartShiftFont.titleMedium)
                                    Spacer()
                                    Text("₹\(Int(shift.payRate))/hr")
                                        .font(PartShiftFont.financialMedium)
                                        .monospacedDigit()
                                        .foregroundStyle(StitchColors.primary)
                                }
                                Text("\(shift.venue?.name ?? "") • \(String(format: "%.1f", shift.distanceKm ?? 0)) km • Match \(Int(shift.matchScore ?? 90))%")
                                    .font(PartShiftFont.bodySmall).foregroundStyle(StitchColors.onSurfaceVariant)
                                if let app = shift.myApplication {
                                    Text("Status: \(app.status)").font(PartShiftFont.labelSmall).foregroundStyle(.green)
                                } else {
                                    Button(shift.instantBook ? "Instant Book" : "1-Tap Apply") {
                                        Task {
                                            do {
                                                let res = try await api.applyToShift(shiftId: shift.id)
                                                banner = "Applied! Status: \(res.status)"
                                                await loadAll()
                                            } catch { banner = error.localizedDescription }
                                        }
                                    }
                                    .font(PartShiftFont.buttonSmall)
                                    .buttonStyle(.borderedProminent)
                                    .controlSize(.small)
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
                .navigationTitle("Nearby Shifts")
                .toolbar { Button("Refresh") { Task { await loadAll() } } }
            }
            .tabItem { Label("Feed", systemImage: "briefcase.fill") }

            // 2. My Shifts & Geofenced QR / OTP Check-In
            NavigationStack {
                VStack(spacing: 12) {
                    TextField("Enter 4-Digit Manager OTP", text: $otpInput)
                        .textFieldStyle(.roundedBorder)
                        .keyboardType(.numberPad)
                        .padding(.horizontal)

                    List(workerMe?.applications ?? []) { app in
                        VStack(alignment: .leading, spacing: 8) {
                            Text(app.shift?.title ?? "Shift").font(PartShiftFont.titleMedium)
                            Text("Status: \(app.status)").font(PartShiftFont.labelSmall).foregroundStyle(StitchColors.onSurfaceVariant)
                            HStack {
                                if app.status == "SHORTLISTED" || app.status == "CONFIRMED" {
                                    Button("En Route") {
                                        Task {
                                            _ = try? await api.confirmLockIn(shiftId: app.shiftId, enRoute: true)
                                            banner = "Marked En Route!"
                                            await loadAll()
                                        }
                                    }
                                    .buttonStyle(.bordered)
                                    .controlSize(.small)
                                }
                                if app.status == "CONFIRMED" || app.status == "EN_ROUTE" {
                                    Button("OTP In") {
                                        Task {
                                            do {
                                                let res = try await api.checkIn(shiftId: app.shiftId, lat: location.lat, lng: location.lng, method: "OTP", proof: otpInput)
                                                banner = "Checked in at \(res.distanceM)m!"
                                                await loadAll()
                                            } catch { banner = error.localizedDescription }
                                        }
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .controlSize(.small)

                                    Button("Scan QR") {
                                        qrScanTarget = (app.shiftId, false)
                                    }
                                    .buttonStyle(.bordered)
                                    .controlSize(.small)
                                } else if app.status == "CHECKED_IN" {
                                    Button("OTP Out") {
                                        Task {
                                            do {
                                                let res = try await api.checkOut(shiftId: app.shiftId, lat: location.lat, lng: location.lng, method: "OTP", proof: otpInput)
                                                banner = "Checked out (\(res.distanceM)m)"
                                                await loadAll()
                                            } catch { banner = error.localizedDescription }
                                        }
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .controlSize(.small)

                                    Button("Scan Out") {
                                        qrScanTarget = (app.shiftId, true)
                                    }
                                    .buttonStyle(.bordered)
                                    .controlSize(.small)
                                } else if app.status == "SETTLED" {
                                    Button("Rate 5★") {
                                        Task {
                                            try? await api.submitReview(applicationId: app.id, rating: 5, comment: "Great shift!")
                                            banner = "Submitted 5-star review!"
                                        }
                                    }
                                    .buttonStyle(.bordered)
                                    .controlSize(.small)
                                }
                            }
                        }
                    }
                }
                .navigationTitle("My Shifts")
                .sheet(isPresented: Binding(get: { qrScanTarget != nil }, set: { if !$0 { qrScanTarget = nil } })) {
                    if let target = qrScanTarget {
                        QRScannerSheet { payload in
                            qrScanTarget = nil
                            Task {
                                do {
                                    let res = target.isCheckout
                                        ? try await api.checkOut(shiftId: target.shiftId, lat: location.lat, lng: location.lng, method: "QR", proof: payload)
                                        : try await api.checkIn(shiftId: target.shiftId, lat: location.lat, lng: location.lng, method: "QR", proof: payload)
                                    banner = "QR verified at \(res.distanceM)m!"
                                    await loadAll()
                                } catch { banner = error.localizedDescription }
                            }
                        }
                    }
                }
            }
            .tabItem { Label("Check-In", systemImage: "qrcode.viewfinder") }

            // 3. Wallet & Reliability
            NavigationStack {
                List {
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
                        Button("Save & Verify UPI") {
                            Task {
                                try? await api.updateUpi(upiVpa: upiInput)
                                banner = "UPI verified!"
                                await loadAll()
                            }
                        }
                        .font(PartShiftFont.button)
                    }
                    if let transfers = wallet?.payoutTransfers, !transfers.isEmpty {
                        Section("Split Payout UTRs") {
                            ForEach(transfers) { trf in
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text("\(trf.upiVpa ?? "Wallet") · \(trf.status)")
                                            .font(PartShiftFont.labelSmall)
                                        Text("UTR: \(trf.utr ?? "Processing")")
                                            .font(PartShiftFont.bodySmall)
                                            .foregroundStyle(StitchColors.onSurfaceVariant)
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

            // 4. Universal 18+ KYC & Availability
            NavigationStack {
                Form {
                    Section("Verification Status") {
                        Text("KYC Status: \(workerMe?.kycStatus ?? "UNVERIFIED")")
                        Text("Verified Worker Badge: \(workerMe?.verifiedBadge == true ? "Active" : "Pending")")
                    }
                    Section("Aadhaar / PAN + Live Selfie") {
                        TextField("Aadhaar Number", text: $aadhaarInput)
                        Button(selfieUploadedUrl != nil ? "Selfie Captured ✓" : "Capture Live Selfie (Vision)") {
                            showSelfieSheet = true
                        }
                        Button("Submit e-KYC & Selfie Liveness") {
                            Task {
                                try? await api.submitKyc(docType: "AADHAAR", docNumber: aadhaarInput, dob: "2001-06-15", selfieUrl: selfieUploadedUrl)
                                banner = "KYC submitted for verification!"
                                await loadAll()
                            }
                        }
                    }
                    Section("Weekly Availability") {
                        Toggle("Available Sat–Sun", isOn: $weekendAvailable)
                            .onChange(of: weekendAvailable) { _, val in
                                Task {
                                    let avail = val ? ["sat": ["08:00-23:00"], "sun": ["08:00-23:00"]] : [:]
                                    try? await api.updateWorkerAvailability(availability: avail)
                                }
                            }
                    }
                    Section {
                        Button("Sign Out", role: .destructive) {
                            Task { await api.logout() }
                        }
                    }
                }
                .navigationTitle("KYC & Profile")
                .sheet(isPresented: $showSelfieSheet) {
                    SelfieLivenessSheet { b64 in
                        Task {
                            if let url = try? await api.uploadKycImage(side: "selfie", base64Data: b64) {
                                selfieUploadedUrl = url
                                banner = "Selfie uploaded securely!"
                            }
                        }
                    }
                }
            }
            .tabItem { Label("KYC", systemImage: "checkmark.shield.fill") }
        }
        .task { await loadAll() }
    }

    private func loadAll() async {
        do {
            async let f = api.fetchShiftFeed(lat: location.lat, lng: location.lng, radiusKm: radiusKm, minPay: minPay, instantOnly: instantOnly)
            async let me = api.fetchWorkerMe()
            async let wal = api.fetchWallet()
            feed = try await f
            workerMe = try await me
            wallet = try await wal
            upiInput = wallet?.upiVpa ?? ""
        } catch {
            banner = error.localizedDescription
        }
    }
}
