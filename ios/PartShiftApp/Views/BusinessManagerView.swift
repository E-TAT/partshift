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
                            .font(PartShiftFont.buttonSmall)
                            .padding(10)
                            .frame(maxWidth: .infinity)
                            .background(StitchColors.primaryContainer)
                            .foregroundStyle(StitchColors.onPrimaryContainer)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                    }

                    if let tok = tokenInfo {
                        VStack(spacing: 6) {
                            Text("60s Rotating Kiosk OTP")
                                .font(PartShiftFont.labelSmall)
                                .foregroundStyle(StitchColors.primary)
                            Text(tok.otp)
                                .font(PartShiftFont.custom(.bold, size: 32, relativeTo: .largeTitle))
                                .monospacedDigit()
                            Text("Expires in \(tok.expiresInSeconds)s · \(tok.geofenceRadiusM)m geofence")
                                .font(PartShiftFont.bodySmall)
                                .foregroundStyle(StitchColors.onSurfaceVariant)
                        }
                        .frame(maxWidth: .infinity)
                        .stitchGlassCard()
                    }

                    ForEach(shifts) { shift in
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Text(shift.title)
                                    .font(PartShiftFont.titleMedium)
                                Spacer()
                                Text("₹\(Int(shift.payRate))/hr")
                                    .font(PartShiftFont.financialMedium)
                                    .monospacedDigit()
                                    .foregroundStyle(StitchColors.primary)
                            }
                            Text("\(shift.filledHeadcount)/\(shift.requiredHeadcount) Confirmed · \(shift.venue?.name ?? "")")
                                .font(PartShiftFont.bodySmall)
                                .foregroundStyle(StitchColors.onSurfaceVariant)

                            HStack(spacing: 10) {
                                Button("Kiosk QR / OTP") {
                                    Task { tokenInfo = try? await api.fetchManagerToken(shiftId: shift.id) }
                                }
                                .font(PartShiftFont.buttonSmall)
                                .buttonStyle(.borderedProminent)
                                .tint(StitchColors.primary)
                                .controlSize(.small)

                                Button("Request Backup") {
                                    Task {
                                        try? await api.requestBackup(shiftId: shift.id)
                                        banner = "Urgent backup alert sent to standby pool!"
                                    }
                                }
                                .font(PartShiftFont.buttonSmall)
                                .buttonStyle(.bordered)
                                .controlSize(.small)

                                Button("Gateway Pay") {
                                    Task {
                                        do {
                                            let ord = try await api.createCheckoutOrder(shiftId: shift.id)
                                            let settled = try await api.verifyCheckout(shiftId: shift.id, orderId: ord.order.gatewayOrderId)
                                            banner = "Settled ₹\(Int(settled.payment.totalPaidAmount)) (\(settled.payment.invoiceNumber))"
                                            shifts = (try? await api.fetchBusinessShifts()) ?? []
                                        } catch { banner = error.localizedDescription }
                                    }
                                }
                                .font(PartShiftFont.buttonSmall)
                                .buttonStyle(.bordered)
                                .controlSize(.small)
                            }

                            ForEach((shift.applications ?? []).filter { $0.status == "CHECKED_OUT" }) { app in
                                HStack {
                                    Text("\(app.worker?.fullName ?? "Worker") checked out")
                                        .font(PartShiftFont.bodySmall)
                                    Spacer()
                                    Button("Approve Hours") {
                                        Task {
                                            try? await api.approveAttendance(applicationId: app.id, overtimeMinutes: 0)
                                            banner = "Hours approved!"
                                            shifts = (try? await api.fetchBusinessShifts()) ?? []
                                        }
                                    }
                                    .font(PartShiftFont.buttonSmall)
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
