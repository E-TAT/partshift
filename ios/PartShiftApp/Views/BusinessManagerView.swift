import SwiftUI

struct BusinessManagerView: View {
    @ObservedObject var api = ApiClient.shared
    @State private var shifts: [ShiftDto] = []
    @State private var tokenInfo: ManagerTokenResponse?
    @State private var banner = ""

    var body: some View {
        NavigationStack {
            VStack {
                if !banner.isEmpty {
                    Text(banner).font(.caption).padding(8)
                }
                if let tok = tokenInfo {
                    VStack(spacing: 4) {
                        Text("On-Site 60s Check-In OTP: \(tok.otp)")
                            .font(.title2.bold().monospacedDigit())
                        Text("Expires in \(tok.expiresInSeconds)s • Geofence \(tok.geofenceRadiusM)m")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .padding()
                    .frame(maxWidth: .infinity)
                    .background(Color.indigo.opacity(0.1))
                }
                List(shifts) { shift in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(shift.title).font(.headline)
                        Text("\(shift.filledHeadcount)/\(shift.requiredHeadcount) Confirmed • ₹\(Int(shift.payRate))/hr")
                            .font(.caption)
                        HStack {
                            Button("Show QR / OTP") {
                                Task { tokenInfo = try? await api.fetchManagerToken(shiftId: shift.id) }
                            }
                            .buttonStyle(.borderedProminent)
                            .controlSize(.small)

                            Button("Request Backup") {
                                Task {
                                    try? await api.requestBackup(shiftId: shift.id)
                                    banner = "Urgent backup alert sent to standby pool!"
                                }
                            }
                            .buttonStyle(.bordered)
                            .controlSize(.small)
                        }
                        ForEach((shift.applications ?? []).filter { $0.status == "CHECKED_OUT" }) { app in
                            HStack {
                                Text("\(app.worker?.fullName ?? "Worker") checked out")
                                    .font(.caption)
                                Spacer()
                                Button("Approve Hours") {
                                    Task {
                                        try? await api.approveAttendance(applicationId: app.id, overtimeMinutes: 0)
                                        banner = "Hours approved!"
                                        shifts = (try? await api.fetchBusinessShifts()) ?? []
                                    }
                                }
                                .buttonStyle(.borderedProminent)
                                .controlSize(.mini)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Live Roster")
            .toolbar {
                Button("Sign Out") {
                    Task { await api.logout() }
                }
            }
            .task {
                shifts = (try? await api.fetchBusinessShifts()) ?? []
            }
        }
    }
}
