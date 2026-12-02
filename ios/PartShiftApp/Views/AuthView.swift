import SwiftUI

struct AuthView: View {
    @ObservedObject var api = ApiClient.shared
    @State private var role = "WORKER"
    @State private var phone = "+919777700001"
    @State private var otp = "123456"
    @State private var errorMessage = ""

    var body: some View {
        NavigationStack {
            VStack(spacing: 20) {
                HStack(spacing: 10) {
                    Text("P")
                        .font(PartShiftFont.titleMedium)
                        .frame(width: 34, height: 34)
                        .background(StitchColors.primary)
                        .foregroundStyle(.white)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                    Text("PARTSHIFT")
                        .font(PartShiftFont.brandStatement)
                        .tracking(-0.4)
                    Spacer()
                }

                VStack(alignment: .leading, spacing: 8) {
                    Text("Verified shift staffing, settled in real time.")
                        .font(PartShiftFont.marketingHeadline)
                        .tracking(-0.5)
                    Text("18+ KYC workers · 100m geofenced QR check-in · Direct UPI payouts")
                        .font(PartShiftFont.bodySmall)
                        .foregroundStyle(StitchColors.onSurfaceVariant)
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                VStack(spacing: 14) {
                    Picker("Role", selection: $role) {
                        Text("Worker").font(PartShiftFont.labelLarge).tag("WORKER")
                        Text("Business Manager").font(PartShiftFont.labelLarge).tag("BUSINESS")
                    }
                    .pickerStyle(.segmented)
                    .onChange(of: role) { _, newRole in
                        phone = newRole == "WORKER" ? "+919777700001" : "+919888800001"
                    }

                    TextField("Phone Number", text: $phone)
                        .font(PartShiftFont.bodyMedium)
                        .textFieldStyle(.roundedBorder)
                        .keyboardType(.phonePad)

                    TextField("OTP (Sandbox: 123456)", text: $otp)
                        .font(PartShiftFont.bodyMedium)
                        .textFieldStyle(.roundedBorder)
                        .keyboardType(.numberPad)

                    if !errorMessage.isEmpty {
                        Text(errorMessage)
                            .font(PartShiftFont.labelSmall)
                            .foregroundStyle(.red)
                    }

                    Button {
                        Task {
                            do {
                                try await api.verifyOtp(phone: phone, otp: otp, role: role)
                            } catch {
                                errorMessage = error.localizedDescription
                            }
                        }
                    } label: {
                        Text("Verify & Sign In")
                            .font(PartShiftFont.button)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 13)
                            .background(StitchColors.primary)
                            .foregroundStyle(.white)
                            .clipShape(Capsule())
                    }
                }
                .stitchGlassCard()

                Spacer()
            }
            .padding()
            .background(StitchColors.background.ignoresSafeArea())
        }
    }
}
