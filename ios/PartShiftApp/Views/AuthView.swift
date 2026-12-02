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
                VStack(alignment: .leading, spacing: 6) {
                    Text("PartShift")
                        .font(.largeTitle.bold())
                    Text("Verified 18+ On-Demand Shifts & Instant UPI Payouts")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)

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
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                }
                .buttonStyle(.borderedProminent)

                Spacer()
            }
            .padding()
            .navigationTitle("Welcome")
        }
    }
}
