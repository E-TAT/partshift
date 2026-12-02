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
                        .font(.headline.bold())
                        .frame(width: 34, height: 34)
                        .background(StitchColors.primary)
                        .foregroundStyle(.white)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                    Text("PARTSHIFT")
                        .font(.title3.bold())
                    Spacer()
                }

                VStack(alignment: .leading, spacing: 6) {
                    Text("Verified shift staffing, settled in real time.")
                        .font(.title2.bold())
                    Text("18+ KYC workers · 100m geofenced QR check-in · Direct UPI payouts")
                        .font(.subheadline)
                        .foregroundStyle(StitchColors.onSurfaceVariant)
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                VStack(spacing: 14) {
                    Picker("Role", selection: $role) {
                        Text("Worker").tag("WORKER")
                        Text("Business Manager").tag("BUSINESS")
                    }
                    .pickerStyle(.segmented)
                    .onChange(of: role) { _, newRole in
                        phone = newRole == "WORKER" ? "+919777700001" : "+919888800001"
                    }

                    TextField("Phone Number", text: $phone)
                        .textFieldStyle(.roundedBorder)
                        .keyboardType(.phonePad)

                    TextField("OTP (Sandbox: 123456)", text: $otp)
                        .textFieldStyle(.roundedBorder)
                        .keyboardType(.numberPad)

                    if !errorMessage.isEmpty {
                        Text(errorMessage)
                            .font(.caption)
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
                            .fontWeight(.semibold)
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
