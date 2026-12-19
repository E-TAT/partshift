import SwiftUI

struct AuthView: View {
    @ObservedObject var api = ApiClient.shared
    @State private var role = "WORKER"
    @State private var phone: String = {
        #if DEBUG
        return "+919777700001"
        #else
        return "+91"
        #endif
    }()
    @State private var otp = ""
    @State private var otpSent = false
    @State private var otpChannel = "WhatsApp / SMS"
    @State private var maskedDestination = ""
    @State private var resendSeconds = 0
    @State private var isSending = false
    @State private var isVerifying = false
    @State private var errorMessage = ""
    @State private var providerUnavailable = false

    private let timer = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 20) {
                    if let expiredMsg = api.sessionExpiredMessage, !expiredMsg.isEmpty {
                        HStack {
                            Text(expiredMsg)
                                .font(PartShiftFont.bodySmall)
                                .foregroundStyle(StitchColors.errorText)
                                .fixedSize(horizontal: false, vertical: true)
                            Spacer()
                            Button("Dismiss") {
                                api.sessionExpiredMessage = nil
                            }
                            .frame(minHeight: 44)
                        }
                        .padding(12)
                        .background(StitchColors.errorContainer)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    }

                    PartShiftBrandLockup()
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .accessibilityAddTraits(.isHeader)

                    VStack(alignment: .leading, spacing: 8) {
                        Text("Verified shift staffing, settled in real time.")
                            .font(PartShiftFont.marketingHeadline)
                            .tracking(-0.5)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityAddTraits(.isHeader)
                        Text("18+ KYC workers · 100m geofenced QR check-in · Direct UPI payouts")
                            .font(PartShiftFont.bodySmall)
                            .foregroundStyle(StitchColors.onSurfaceVariant)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)

                    VStack(spacing: 14) {
                        PartShiftStepProgress(
                            currentStep: otpSent ? 2 : 1,
                            totalSteps: 2,
                            label: otpSent ? "Verify OTP" : "Enter Mobile Number",
                            indeterminate: isSending || isVerifying
                        )

                        // PS-01: Only WORKER & BUSINESS public roles (no Admin self-signup)
                        Picker("Role", selection: $role) {
                            Text("Worker").font(PartShiftFont.labelLarge).tag("WORKER")
                            Text("Business Manager").font(PartShiftFont.labelLarge).tag("BUSINESS")
                        }
                        .pickerStyle(.segmented)
                        .disabled(otpSent)
                        .accessibilityLabel("Select account role")
                        .onChange(of: role) { _, newRole in
                            #if DEBUG
                            phone = newRole == "WORKER" ? "+919777700001" : "+919888800001"
                            #endif
                        }

                        if !otpSent {
                            TextField("Mobile Number (e.g. +919876543210)", text: $phone)
                                .font(PartShiftFont.bodyMedium)
                                .textFieldStyle(.roundedBorder)
                                .keyboardType(.phonePad)
                                .frame(minHeight: 44)
                                .accessibilityLabel("Mobile number")

                            InputValidationHint(
                                helperText: phone.trimmingCharacters(in: .whitespaces).count >= 10
                                    ? nil
                                    : "Include country code (e.g. +91)"
                            )

                            if !errorMessage.isEmpty {
                                SectionErrorBanner(message: errorMessage) {
                                    Task { await sendOtp() }
                                }
                            }

                            Button {
                                Task { await sendOtp() }
                            } label: {
                                HStack {
                                    if isSending { ProgressView().tint(.white) }
                                    Text(isSending ? "Sending OTP..." : "Send Verification OTP")
                                        .font(PartShiftFont.button)
                                }
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .background(StitchColors.primary)
                                .foregroundStyle(.white)
                                .clipShape(Capsule())
                            }
                            .disabled(isSending)
                            .accessibilityLabel("Send verification OTP")

                            #if DEBUG
                            Divider()
                            Text("Debug Sandbox Shortcuts (hidden in Release)")
                                .font(PartShiftFont.labelSmall)
                                .foregroundStyle(StitchColors.onSurfaceVariant)
                            HStack(spacing: 10) {
                                Button("Demo Worker") {
                                    role = "WORKER"
                                    phone = "+919777700001"
                                    otp = "123456"
                                    Task { await verifyOtp() }
                                }
                                .buttonStyle(.bordered)
                                .frame(maxWidth: .infinity, minHeight: 44)

                                Button("Demo Manager") {
                                    role = "BUSINESS"
                                    phone = "+919888800001"
                                    otp = "123456"
                                    Task { await verifyOtp() }
                                }
                                .buttonStyle(.bordered)
                                .frame(maxWidth: .infinity, minHeight: 44)
                            }
                            #endif
                        } else {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("OTP sent via \(otpChannel)")
                                    .font(PartShiftFont.labelLarge)
                                    .foregroundStyle(StitchColors.primary)
                                Text("Destination: \(maskedDestination)")
                                    .font(PartShiftFont.bodySmall)
                                    .foregroundStyle(StitchColors.onSurfaceVariant)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)

                            HStack {
                                Text(role == "WORKER" ? "Worker Sign-In" : "Business Manager Sign-In")
                                    .font(PartShiftFont.labelSmall)
                                    .foregroundStyle(StitchColors.onSurfaceVariant)
                                Spacer()
                                Button("Edit Number") {
                                    otpSent = false
                                    otp = ""
                                    errorMessage = ""
                                }
                                .font(PartShiftFont.buttonSmall)
                                .frame(minHeight: 44)
                            }

                            TextField("6-Digit OTP", text: $otp)
                                .font(PartShiftFont.bodyMedium)
                                .textFieldStyle(.roundedBorder)
                                .keyboardType(.numberPad)
                                .frame(minHeight: 44)
                                .accessibilityLabel("Enter 6-digit OTP")

                            if !errorMessage.isEmpty {
                                SectionErrorBanner(message: errorMessage) {
                                    Task {
                                        if providerUnavailable {
                                            await sendOtp()
                                        } else {
                                            await verifyOtp()
                                        }
                                    }
                                }
                            }

                            Button {
                                Task { await verifyOtp() }
                            } label: {
                                HStack {
                                    if isVerifying { ProgressView().tint(.white) }
                                    Text(isVerifying ? "Verifying..." : "Verify & Sign In")
                                        .font(PartShiftFont.button)
                                }
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .background(StitchColors.primary)
                                .foregroundStyle(.white)
                                .clipShape(Capsule())
                            }
                            .disabled(isVerifying)
                            .accessibilityLabel("Verify OTP and Sign In")

                            Button(resendSeconds > 0 ? "Resend OTP in \(resendSeconds)s" : "Resend OTP") {
                                Task { await sendOtp() }
                            }
                            .buttonStyle(.bordered)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .disabled(resendSeconds > 0 || isSending)
                        }
                    }
                    .stitchGlassCard()

                    SupportLinksView()
                }
                .padding()
            }
            .background(StitchColors.background.ignoresSafeArea())
            .onReceive(timer) { _ in
                if otpSent && resendSeconds > 0 {
                    resendSeconds -= 1
                }
            }
        }
    }

    private func sendOtp() async {
        guard !isSending else { return }
        let clean = phone.trimmingCharacters(in: .whitespacesAndNewlines)
        guard clean.count >= 10 else {
            errorMessage = "Enter a valid phone number with country code (e.g. +919876543210)."
            return
        }
        isSending = true
        errorMessage = ""
        providerUnavailable = false
        do {
            let res = try await api.sendOtp(phone: clean, role: role)
            otpSent = true
            otpChannel = res.channel ?? "WhatsApp / SMS"
            maskedDestination = res.maskedDestination ?? clean
            resendSeconds = max(1, res.resendAfterSeconds ?? 30)
            #if DEBUG
            if let devOtp = res.devOtp, !devOtp.isEmpty {
                otp = devOtp
            }
            #endif
        } catch let err as PartShiftApiError {
            switch err {
            case .providerUnavailable(let msg):
                providerUnavailable = true
                errorMessage = msg
            case .rateLimited(let retry, let msg):
                resendSeconds = retry ?? 30
                errorMessage = msg
            default:
                errorMessage = err.localizedDescription
            }
        } catch {
            errorMessage = error.localizedDescription
        }
        isSending = false
    }

    private func verifyOtp() async {
        guard !isVerifying else { return }
        let cleanOtp = otp.trimmingCharacters(in: .whitespacesAndNewlines)
        guard cleanOtp.count >= 4 else {
            errorMessage = "Enter the 6-digit OTP sent to your phone."
            return
        }
        isVerifying = true
        errorMessage = ""
        do {
            try await api.verifyOtp(phone: phone.trimmingCharacters(in: .whitespacesAndNewlines), otp: cleanOtp, role: role)
        } catch {
            errorMessage = error.localizedDescription
        }
        isVerifying = false
    }
}
