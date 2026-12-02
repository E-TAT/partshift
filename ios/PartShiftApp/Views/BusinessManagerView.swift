import SwiftUI

struct BusinessManagerView: View {
    @ObservedObject var api = ApiClient.shared
    @State private var shifts: [ShiftDto] = []
    @State private var tokenInfo: ManagerTokenResponse?
    @State private var banner = ""

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    if !banner.isEmpty {
                        Text(banner)
                            .font(.caption.weight(.semibold))
                            .padding(10)
                            .frame(maxWidth: .infinity)
                            .background(StitchColors.primaryContainer)
                            .foregroundStyle(StitchColors.onPrimaryContainer)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                    }

                    if let tok = tokenInfo {
                        VStack(spacing: 6) {
                            Text("60s Rotating Kiosk OTP")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(StitchColors.primary)
                            Text(tok.otp)
                                .font(.largeTitle.bold().monospacedDigit())
                            Text("Expires in \(tok.expiresInSeconds)s · \(tok.geofenceRadiusM)m geofence")
                                .font(.caption)
                                .foregroundStyle(StitchColors.onSurfaceVariant)
                        }
                        .frame(maxWidth: .infinity)
                        .stitchGlassCard()
                    }

                    ForEach(shifts) { shift in
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Text(shift.title).font(.headline)
                                Spacer()
                                Text("₹\(Int(shift.payRate))/hr")
                                    .font(.subheadline.bold().monospacedDigit())
                                    .foregroundStyle(StitchColors.primary)
                            }
                            Text("\(shift.filledHeadcount)/\(shift.requiredHeadcount) Confirmed · \(shift.venue?.name ?? "")")
                                .font(.caption)
                                .foregroundStyle(StitchColors.onSurfaceVariant)

                            HStack(spacing: 10) {
                                Button("Kiosk QR / OTP") {
                                    Task { tokenInfo = try? await api.fetchManagerToken(shiftId: shift.id) }
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(StitchColors.primary)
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
                                    .tint(StitchColors.primary)
                                    .controlSize(.mini)
                                }
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .stitchGlassCard()
                    }
                }
                .padding()
            }
            .background(StitchColors.background.ignoresSafeArea())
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
