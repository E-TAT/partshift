import SwiftUI
import UIKit

struct PartShiftBrandMark: View {
    var size: CGFloat = 30
    var darkBadge: Bool = false

    var body: some View {
        Group {
            if darkBadge {
                Image("BrandEmblemDark")
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                    .frame(width: size, height: size)
                    .clipShape(RoundedRectangle(cornerRadius: size * 0.24, style: .continuous))
            } else {
                Image("BrandMark")
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                    .frame(width: size, height: size)
            }
        }
        .accessibilityLabel("PARTSHIFT logo")
    }
}

struct PartShiftBrandLockup: View {
    var subtitle: String? = nil
    var markSize: CGFloat = 30

    var body: some View {
        HStack(spacing: 8) {
            PartShiftBrandMark(size: markSize, darkBadge: false)
                .accessibilityHidden(true)
            Text("PARTSHIFT")
                .font(PartShiftFont.brandStatement)
                .tracking(-0.4)
            if let subtitle, !subtitle.isEmpty {
                Text(subtitle)
                    .font(PartShiftFont.labelLarge)
                    .foregroundStyle(StitchColors.primary)
            }
        }
    }
}

// 02 · Progress indicators
struct PartShiftStepProgress: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let currentStep: Int
    let totalSteps: Int
    let label: String
    var indeterminate: Bool = false

    private var fraction: Double {
        guard totalSteps > 0 else { return 0 }
        return min(1, max(0, Double(currentStep) / Double(totalSteps)))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(label)
                    .font(PartShiftFont.labelSmall)
                    .foregroundStyle(StitchColors.onSurface)
                Spacer()
                Text(indeterminate ? "Working…" : "Step \(currentStep) of \(totalSteps)")
                    .font(PartShiftFont.labelSmall)
                    .foregroundStyle(StitchColors.primary)
            }
            if indeterminate {
                ProgressView()
                    .progressViewStyle(.linear)
                    .tint(StitchColors.primary)
            } else {
                ProgressView(value: fraction)
                    .progressViewStyle(.linear)
                    .tint(StitchColors.primary)
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.25), value: fraction)
            }
        }
    }
}

// 03 · Skeleton transition (pulse suppressed under Reduce Motion)
struct SkeletonShiftCard: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pulsing = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                RoundedRectangle(cornerRadius: 6)
                    .fill(StitchColors.surfaceElevated)
                    .frame(width: 170, height: 16)
                Spacer()
                RoundedRectangle(cornerRadius: 6)
                    .fill(StitchColors.surfaceElevated)
                    .frame(width: 68, height: 16)
            }
            RoundedRectangle(cornerRadius: 6)
                .fill(StitchColors.surfaceElevated)
                .frame(height: 12)
            RoundedRectangle(cornerRadius: 6)
                .fill(StitchColors.surfaceElevated)
                .frame(width: 140, height: 12)
        }
        .padding(14)
        .opacity(reduceMotion ? 0.8 : (pulsing ? 0.55 : 0.95))
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) {
                pulsing = true
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Loading shift")
    }
}

// 04 · Input feedback
struct InputValidationHint: View {
    var errorText: String? = nil
    var successText: String? = nil
    var helperText: String? = nil

    var body: some View {
        if let errorText, !errorText.isEmpty {
            Label(errorText, systemImage: "exclamationmark.circle.fill")
                .font(PartShiftFont.labelSmall)
                .foregroundStyle(StitchColors.errorText)
                .fixedSize(horizontal: false, vertical: true)
        } else if let successText, !successText.isEmpty {
            Label(successText, systemImage: "checkmark.circle.fill")
                .font(PartShiftFont.labelSmall)
                .foregroundStyle(StitchColors.primary)
                .fixedSize(horizontal: false, vertical: true)
        } else if let helperText, !helperText.isEmpty {
            Text(helperText)
                .font(PartShiftFont.labelSmall)
                .foregroundStyle(StitchColors.onSurfaceVariant)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

// 07 · Hold to confirm + VoiceOver / tap confirmationDialog alternative
struct HoldToConfirmButton: View {
    let label: String
    var holdingLabel: String = "Keep holding…"
    let dialogTitle: String
    let dialogMessage: String
    var confirmLabel: String = "Confirm"
    var isBusy: Bool = false
    let onConfirm: () -> Void

    @State private var isPressing = false
    @State private var progress: CGFloat = 0
    @State private var showDialog = false
    @State private var cancelledEarly = false
    @State private var pressStart: Date?
    @State private var timer: Timer?

    private let holdDuration: TimeInterval = 1.0

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ZStack(alignment: .leading) {
                GeometryReader { geo in
                    Rectangle()
                        .fill(StitchColors.errorText.opacity(0.18))
                        .frame(width: geo.size.width * progress)
                }
                HStack {
                    Spacer()
                    Text(isBusy ? "Working…" : (isPressing ? holdingLabel : label))
                        .font(PartShiftFont.buttonSmall)
                        .foregroundStyle(StitchColors.errorText)
                    Spacer()
                }
                .padding(.vertical, 12)
                .padding(.horizontal, 14)
            }
            .frame(minHeight: 44)
            .background(StitchColors.surface)
            .clipShape(Capsule())
            .overlay(Capsule().stroke(StitchColors.errorText.opacity(0.45), lineWidth: 1))
            .contentShape(Capsule())
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in
                        guard !isBusy, !isPressing else { return }
                        cancelledEarly = false
                        isPressing = true
                        pressStart = Date()
                        progress = 0.04
                        timer?.invalidate()
                        timer = Timer.scheduledTimer(withTimeInterval: 0.03, repeats: true) { t in
                            guard let start = pressStart else { t.invalidate(); return }
                            let elapsed = Date().timeIntervalSince(start)
                            let pct = min(1.0, CGFloat(elapsed / holdDuration))
                            progress = pct
                            if pct >= 1.0 {
                                t.invalidate()
                                timer = nil
                                isPressing = false
                                progress = 0
                                pressStart = nil
                                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                                onConfirm()
                            }
                        }
                    }
                    .onEnded { _ in
                        timer?.invalidate()
                        timer = nil
                        if isPressing {
                            let elapsed = pressStart.map { Date().timeIntervalSince($0) } ?? 0
                            isPressing = false
                            progress = 0
                            pressStart = nil
                            if elapsed < 0.20 {
                                showDialog = true
                            } else {
                                cancelledEarly = true
                            }
                        }
                    }
            )
            .accessibilityAction { showDialog = true }
            .accessibilityLabel("\(label). Press and hold for 1 second, or activate for dialog.")

            if cancelledEarly {
                Text("Released early — action cancelled.")
                    .font(PartShiftFont.labelSmall)
                    .foregroundStyle(StitchColors.onSurfaceVariant)
            }
        }
        .confirmationDialog(dialogTitle, isPresented: $showDialog, titleVisibility: .visible) {
            Button(confirmLabel, role: .destructive, action: onConfirm)
            Button("Keep Application", role: .cancel) {}
        } message: {
            Text(dialogMessage)
        }
    }
}

// 09 · Particle feedback (restrained emerald burst; disabled when Reduce Motion is enabled)
struct MilestoneBurstBanner: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let title: String
    let detail: String
    let onDismiss: () -> Void

    @State private var burstFraction: CGFloat = 0

    var body: some View {
        HStack(spacing: 12) {
            ZStack {
                if !reduceMotion && burstFraction < 0.99 {
                    Canvas { ctx, size in
                        let center = CGPoint(x: size.width / 2, y: size.height / 2)
                        for i in 0..<10 {
                            let angle = Double(i) * (.pi * 2.0 / 10.0)
                            let dist = 8.0 + Double(burstFraction) * 20.0
                            let pt = CGPoint(
                                x: center.x + cos(angle) * dist,
                                y: center.y + sin(angle) * dist
                            )
                            let r = 3.0 * (1.0 - Double(burstFraction) * 0.5)
                            ctx.fill(
                                Path(ellipseIn: CGRect(x: pt.x - r, y: pt.y - r, width: r * 2, height: r * 2)),
                                with: .color(Color(red: 0x35/255.0, green: 0xB8/255.0, blue: 0x7F/255.0).opacity(1.0 - Double(burstFraction)))
                            )
                        }
                    }
                    .frame(width: 48, height: 48)
                }
                Image(systemName: "sparkles")
                    .foregroundStyle(StitchColors.primary)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(PartShiftFont.titleMedium)
                Text(detail).font(PartShiftFont.bodySmall).foregroundStyle(StitchColors.onSurfaceVariant)
            }
            Spacer()
            Button("Done", action: onDismiss)
                .font(PartShiftFont.buttonSmall)
                .frame(minHeight: 44)
        }
        .padding(12)
        .background(StitchColors.primaryContainer)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .onAppear {
            guard !reduceMotion else { return }
            burstFraction = 0
            withAnimation(.easeOut(duration: 0.65)) {
                burstFraction = 1
            }
        }
    }
}

// 11 · Empty-state transition
struct EmptyStatePanelView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let title: String
    let description: String
    var actionLabel: String? = nil
    var onAction: (() -> Void)? = nil

    var body: some View {
        VStack(spacing: 10) {
            Text(title)
                .font(PartShiftFont.titleMedium)
            Text(description)
                .font(PartShiftFont.bodySmall)
                .foregroundStyle(StitchColors.onSurfaceVariant)
                .multilineTextAlignment(.center)
            if let actionLabel, let onAction {
                Button(actionLabel, action: onAction)
                    .buttonStyle(.borderedProminent)
                    .frame(minHeight: 44)
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity)
        .stitchGlassCard()
        .transition(reduceMotion ? .identity : .opacity.combined(with: .scale(scale: 0.98)))
    }
}

// 06 + 08 + 10 + 11 · Shared Notifications Sheet with Swipe, Stacking, and Floating Toolbar
struct NotificationCenterSheetView: View {
    let notifications: [NotificationDto]
    let error: String?
    let onMarkRead: (String) async -> Void
    let onRefresh: () async -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var selectedIds: Set<String> = []
    @State private var batchBusy = false

    private var unreadNotifications: [NotificationDto] {
        notifications.filter { $0.readAt == nil }
    }

    var body: some View {
        NavigationStack {
            List {
                if let err = error {
                    Section {
                        SectionErrorBanner(message: err) { Task { await onRefresh() } }
                    }
                }

                if !selectedIds.isEmpty {
                    Section {
                        HStack {
                            Image(systemName: "square.stack.3d.up.fill")
                                .foregroundStyle(StitchColors.primary)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\(selectedIds.count) stacked")
                                    .font(PartShiftFont.labelLarge)
                                Text(notifications.filter { selectedIds.contains($0.id) }.prefix(2).map(\.title).joined(separator: ", "))
                                    .font(PartShiftFont.labelSmall)
                                    .foregroundStyle(StitchColors.onSurfaceVariant)
                            }
                            Spacer()
                            Button("Clear") { selectedIds.removeAll() }
                                .font(PartShiftFont.buttonSmall)
                                .frame(minHeight: 44)
                        }
                    }
                }

                if notifications.isEmpty && error == nil {
                    Section {
                        EmptyStatePanelView(
                            title: "No notifications yet",
                            description: "You're caught up. Shift confirmations, KYC updates, and UTR receipts appear here.",
                            actionLabel: "Refresh Alerts"
                        ) {
                            Task { await onRefresh() }
                        }
                    }
                } else {
                    ForEach(notifications) { n in
                        let isUnread = n.readAt == nil
                        HStack(alignment: .center, spacing: 10) {
                            if isUnread {
                                Button {
                                    if selectedIds.contains(n.id) { selectedIds.remove(n.id) }
                                    else { selectedIds.insert(n.id) }
                                } label: {
                                    Image(systemName: selectedIds.contains(n.id) ? "checkmark.circle.fill" : "circle")
                                        .foregroundStyle(selectedIds.contains(n.id) ? StitchColors.primary : StitchColors.onSurfaceVariant)
                                        .frame(minWidth: 32, minHeight: 44)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel(selectedIds.contains(n.id) ? "Deselect \(n.title)" : "Select \(n.title)")
                            }

                            VStack(alignment: .leading, spacing: 2) {
                                Text(n.title).font(PartShiftFont.labelLarge)
                                Text(n.body).font(PartShiftFont.bodySmall).foregroundStyle(StitchColors.onSurfaceVariant)
                            }
                            Spacer()
                            if isUnread {
                                Button("Read") {
                                    Task {
                                        await onMarkRead(n.id)
                                        selectedIds.remove(n.id)
                                    }
                                }
                                .buttonStyle(.bordered)
                                .frame(minHeight: 44)
                            }
                        }
                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                            if isUnread {
                                Button("Mark Read") {
                                    Task {
                                        await onMarkRead(n.id)
                                        selectedIds.remove(n.id)
                                    }
                                }
                                .tint(StitchColors.primary)
                            }
                        }
                    }
                }
            }
            .refreshable { await onRefresh() }
            .safeAreaInset(edge: .bottom) {
                if !selectedIds.isEmpty && !unreadNotifications.isEmpty {
                    HStack {
                        Text("\(selectedIds.count) selected")
                            .font(PartShiftFont.labelLarge)
                            .foregroundStyle(.white)
                        Spacer()
                        Button(batchBusy ? "Applying…" : "Mark Read") {
                            let targets = Array(selectedIds)
                            batchBusy = true
                            Task {
                                for id in targets { await onMarkRead(id) }
                                selectedIds.removeAll()
                                batchBusy = false
                            }
                        }
                        .disabled(batchBusy)
                        .buttonStyle(.borderedProminent)
                        .tint(Color(red: 0x35/255.0, green: 0xB8/255.0, blue: 0x7F/255.0))
                        .frame(minHeight: 44)

                        Button {
                            selectedIds.removeAll()
                        } label: {
                            Image(systemName: "xmark")
                                .foregroundStyle(.white)
                                .frame(minWidth: 36, minHeight: 44)
                        }
                        .accessibilityLabel("Clear selection")
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(Color(red: 0x18/255.0, green: 0x18/255.0, blue: 0x1B/255.0))
                    .clipShape(Capsule())
                    .padding(.horizontal, 16)
                    .padding(.bottom, 8)
                }
            }
            .navigationTitle("Notifications")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    PartShiftBrandMark(size: 24)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Close") { dismiss() }
                }
            }
        }
    }
}
