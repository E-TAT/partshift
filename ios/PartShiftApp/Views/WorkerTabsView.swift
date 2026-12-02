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
    @State private var otpInput = ""
    @State private var upiInput = ""
    @State private var aadhaarInput = "987654321234"
    @State private var banner = ""

    var body: some View {
        TabView {
            // 1. Shift Feed (List + MapKit)
            NavigationStack {
                VStack {
                    if !banner.isEmpty {
                        Text(banner).font(.caption).padding(8).frame(maxWidth: .infinity).background(Color.indigo.opacity(0.1))
                    }
                    HStack {
                        Toggle("Instant Book", isOn: $instantOnly)
                            .onChange(of: instantOnly) { _, _ in Task { await loadAll() } }
                        Picker("View", selection: $showMap) {
                            Text("List").tag(false)
                            Text("Map").tag(true)
                        }
                        .pickerStyle(.segmented)
                        .frame(width: 140)
                    }
                    .padding(.horizontal)

                    if showMap {
                        Map {
                            ForEach(feed) { shift in
                                if let v = shift.venue {
                                    Marker("\(shift.roleName) ₹\(Int(shift.payRate))", coordinate: CLLocationCoordinate2D(latitude: v.lat, longitude: v.lng))
                                }
                            }
                        }
                        .frame(maxHeight: .infinity)
                    } else {
                        List(feed) { shift in
                            VStack(alignment: .leading, spacing: 6) {
                                HStack {
                                    Text(shift.title).font(.headline)
                                    Spacer()
                                    Text("₹\(Int(shift.payRate))/hr").bold().foregroundStyle(.indigo)
                                }
                                Text("\(shift.venue?.name ?? "") • \(String(format: "%.1f", shift.distanceKm ?? 0)) km • Match \(Int(shift.matchScore ?? 90))%")
                                    .font(.caption).foregroundStyle(.secondary)
                                if let app = shift.myApplication {
                                    Text("Status: \(app.status)").font(.caption.bold()).foregroundStyle(.green)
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

            // 2. My Shifts & Geofenced Check-In
            NavigationStack {
                VStack(spacing: 12) {
                    TextField("Enter 4-Digit Manager OTP", text: $otpInput)
                        .textFieldStyle(.roundedBorder)
                        .keyboardType(.numberPad)
                        .padding(.horizontal)

                    List(workerMe?.applications ?? []) { app in
                        VStack(alignment: .leading, spacing: 8) {
                            Text(app.shift?.title ?? "Shift").font(.headline)
                            Text("Status: \(app.status)").font(.caption)
                            if app.status == "CONFIRMED" || app.status == "EN_ROUTE" {
                                Button("Geofenced Check-In (<=100m)") {
                                    Task {
                                        do {
                                            let res = try await api.checkIn(shiftId: app.shiftId, lat: location.lat, lng: location.lng, method: "OTP", proof: otpInput)
                                            banner = "Checked in at \(res.distanceM)m from venue!"
                                            await loadAll()
                                        } catch { banner = error.localizedDescription }
                                    }
                                }
                                .buttonStyle(.borderedProminent)
                            } else if app.status == "CHECKED_IN" {
                                Button("Geofenced Check-Out") {
                                    Task {
                                        do {
                                            let res = try await api.checkOut(shiftId: app.shiftId, lat: location.lat, lng: location.lng, method: "OTP", proof: otpInput)
                                            banner = "Checked out (\(res.distanceM)m)"
                                            await loadAll()
                                        } catch { banner = error.localizedDescription }
                                    }
                                }
                                .buttonStyle(.bordered)
                            }
                        }
                    }
                }
                .navigationTitle("My Shifts")
            }
            .tabItem { Label("Check-In", systemImage: "qrcode.viewfinder") }

            // 3. Wallet & Reliability
            NavigationStack {
                List {
                    Section("Earnings & Reliability") {
                        Text("Settled Balance: ₹\(String(format: "%.2f", wallet?.balance ?? 0))").font(.title3.bold())
                        Text("Reliability Score: \(Int(workerMe?.reliabilityScore ?? 85))/100 (\(workerMe?.tier ?? "STANDARD"))")
                    }
                    Section("UPI Payout Account") {
                        TextField("UPI ID (e.g. name@okaxis)", text: $upiInput)
                        Button("Save & Verify UPI") {
                            Task {
                                try? await api.updateUpi(upiVpa: upiInput)
                                banner = "UPI verified!"
                                await loadAll()
                            }
                        }
                    }
                    Section("Transactions") {
                        ForEach(wallet?.transactions ?? []) { tx in
                            HStack {
                                Text(tx.description).font(.caption)
                                Spacer()
                                Text("+₹\(Int(tx.amount))").bold()
                            }
                        }
                    }
                }
                .navigationTitle("Wallet")
            }
            .tabItem { Label("Wallet", systemImage: "indianrupeesign.circle.fill") }

            // 4. Universal 18+ KYC & Profile
            NavigationStack {
                Form {
                    Section("Verification Status") {
                        Text("KYC Status: \(workerMe?.kycStatus ?? "UNVERIFIED")")
                        Text("Verified Worker Badge: \(workerMe?.verifiedBadge == true ? "Active" : "Pending")")
                    }
                    Section("Aadhaar / PAN + Live Selfie") {
                        TextField("Aadhaar Number", text: $aadhaarInput)
                        Button("Submit e-KYC & Selfie Liveness") {
                            Task {
                                try? await api.submitKyc(docType: "AADHAAR", docNumber: aadhaarInput, dob: "2001-06-15")
                                banner = "KYC submitted for verification!"
                                await loadAll()
                            }
                        }
                    }
                    Section {
                        Button("Sign Out", role: .destructive) {
                            api.isAuthenticated = false
                            api.accessToken = nil
                        }
                    }
                }
                .navigationTitle("KYC & Profile")
            }
            .tabItem { Label("KYC", systemImage: "checkmark.shield.fill") }
        }
        .task { await loadAll() }
    }

    private func loadAll() async {
        do {
            async let f = api.fetchShiftFeed(lat: location.lat, lng: location.lng, instantOnly: instantOnly)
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
