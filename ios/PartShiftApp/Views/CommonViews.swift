import SwiftUI

struct SupportLinksView: View {
    @Environment(\.openURL) private var openURL

    private var webBase: String { ApiClient.webBaseURL }

    var body: some View {
        VStack(spacing: 0) {
        if let chat = URL(string: "https://wa.me/919400068436") {
            Link("WhatsApp +91 94000 68436", destination: chat).font(PartShiftFont.labelSmall).frame(minHeight: 44)
        }
        HStack(spacing: 12) {
            if let supportUrl = URL(string: "\(webBase)/support") {
                Button("Support") { openURL(supportUrl) }
                    .font(PartShiftFont.labelSmall)
                    .frame(minHeight: 44)
                    .accessibilityLabel("Open Help and Support")
            }
            Text("·").foregroundStyle(StitchColors.onSurfaceVariant)
            if let privacyUrl = URL(string: "\(webBase)/privacy") {
                Button("Privacy") { openURL(privacyUrl) }
                    .font(PartShiftFont.labelSmall)
                    .frame(minHeight: 44)
                    .accessibilityLabel("Open Privacy Policy")
            }
            Text("·").foregroundStyle(StitchColors.onSurfaceVariant)
            if let termsUrl = URL(string: "\(webBase)/terms") {
                Button("Terms") { openURL(termsUrl) }
                    .font(PartShiftFont.labelSmall)
                    .frame(minHeight: 44)
                    .accessibilityLabel("Open Terms of Service")
            }
        }
        }
        .frame(maxWidth: .infinity)
    }
}

struct SectionErrorBanner: View {
    let message: String
    let onRetry: () -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(StitchColors.errorText)
                .accessibilityHidden(true)
            Text(message)
                .font(PartShiftFont.bodySmall)
                .foregroundStyle(StitchColors.errorText)
                .fixedSize(horizontal: false, vertical: true)
            Spacer()
            Button("Retry", action: onRetry)
                .font(PartShiftFont.buttonSmall)
                .buttonStyle(.bordered)
                .frame(minHeight: 44)
                .accessibilityLabel("Retry failed section")
        }
        .padding(12)
        .background(StitchColors.errorContainer)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}

struct ThemeSelectorSection: View {
    @AppStorage("themeMode") private var themeModeRaw: String = ThemeMode.system.rawValue

    var body: some View {
        Section("Appearance") {
            Picker("Theme", selection: $themeModeRaw) {
                ForEach(ThemeMode.allCases) { mode in
                    Text(mode.label).tag(mode.rawValue)
                }
            }
            .pickerStyle(.segmented)
            .accessibilityLabel("Choose light, dark, or system theme")
        }
    }
}

struct AccountDeletionSection: View {
    @ObservedObject var api = ApiClient.shared
    @State private var showStep1 = false
    @State private var showStep2 = false
    @State private var reason = ""
    @State private var isSubmitting = false
    @State private var receipt: AccountDeletionResponse?
    @State private var errorMessage: String?
    @State private var blockers: [DeletionBlocker] = []

    var body: some View {
        Section("Account & Data Deletion") {
            Text("Request permanent deletion of your PartShift account and personal data. Pending settlements must finish first.")
                .font(PartShiftFont.bodySmall)
                .foregroundStyle(StitchColors.onSurfaceVariant)
                .fixedSize(horizontal: false, vertical: true)

            if let rec = receipt {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Deletion Scheduled")
                        .font(PartShiftFont.titleMedium)
                        .foregroundStyle(StitchColors.primary)
                    Text("Reference: \(rec.referenceCode)")
                        .font(PartShiftFont.bodySmall)
                    if let scheduled = rec.scheduledFor {
                        Text("Scheduled For: \(scheduled)")
                            .font(PartShiftFont.bodySmall)
                    }
                    if let msg = rec.message {
                        Text(msg)
                            .font(PartShiftFont.bodySmall)
                            .foregroundStyle(StitchColors.onSurfaceVariant)
                    }
                    Button("Return to Sign In") {
                        Task { @MainActor in
                            api.clearLocalSession()
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .frame(minHeight: 44)
                }
            } else {
                if let err = errorMessage {
                    SectionErrorBanner(message: err) {
                        errorMessage = nil
                        blockers = []
                        showStep2 = true
                    }
                    if !blockers.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("Pending items blocking deletion:")
                                .font(PartShiftFont.labelLarge)
                                .foregroundStyle(StitchColors.errorText)
                            ForEach(blockers) { blocker in
                                Text("• \(blocker.detail)")
                                    .font(PartShiftFont.bodySmall)
                                    .foregroundStyle(StitchColors.errorText)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(StitchColors.errorContainer)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                }
                Button(role: .destructive) {
                    showStep1 = true
                } label: {
                    if isSubmitting {
                        ProgressView()
                    } else {
                        Text("Request Account Deletion")
                    }
                }
                .disabled(isSubmitting)
                .frame(minHeight: 44)
                .accessibilityLabel("Request account deletion")
            }
        }
        .alert("Delete PartShift Account?", isPresented: $showStep1) {
            TextField("Optional reason", text: $reason)
            Button("Continue") { showStep2 = true }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("This revokes all active sessions and schedules permanent removal of your profile and KYC data (subject to statutory GST/tax retention).")
        }
        .alert("Confirm Permanent Deletion", isPresented: $showStep2) {
            Button("Confirm Delete", role: .destructive) {
                submitDeletion()
            }
            Button("Back", role: .cancel) {}
        } message: {
            Text("You will be signed out immediately once your deletion request is accepted.")
        }
    }

    private func submitDeletion() {
        guard !isSubmitting else { return }
        isSubmitting = true
        errorMessage = nil
        blockers = []
        Task {
            do {
                let res = try await api.requestAccountDeletion(reason: reason)
                await MainActor.run {
                    self.receipt = res
                    self.isSubmitting = false
                }
            } catch let err as PartShiftApiError {
                await MainActor.run {
                    if case .conflict(let detail, let parsedBlockers) = err {
                        self.errorMessage = "Blocked by pending settlement: \(detail)"
                        self.blockers = parsedBlockers
                    } else {
                        self.errorMessage = err.localizedDescription
                        self.blockers = []
                    }
                    self.isSubmitting = false
                }
            } catch {
                await MainActor.run {
                    self.errorMessage = error.localizedDescription
                    self.blockers = []
                    self.isSubmitting = false
                }
            }
        }
    }
}
