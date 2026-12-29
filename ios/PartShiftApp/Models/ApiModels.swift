import Foundation

struct OtpSendResponse: Codable {
    let ok: Bool
    let phone: String?
    let maskedDestination: String?
    let channel: String?
    let expiresInSeconds: Int?
    let resendAfterSeconds: Int?
    let devOtp: String?
}

struct AuthUserDto: Codable {
    let id: String
    let phone: String
    let role: String
    let status: String
}

struct AuthResponse: Codable {
    let accessToken: String
    let refreshToken: String
    let user: AuthUserDto
}

struct CityDto: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let state: String
    let lat: Double
    let lng: Double
}

struct CategoryDto: Codable, Identifiable, Hashable {
    let id: String
    let slug: String
    let name: String
    let minHourlyWage: Double
    let defaultDress: String?
}

struct CatalogResponse: Codable {
    let cities: [CityDto]
    let categories: [CategoryDto]
}

struct VenueDto: Codable, Identifiable {
    let id: String
    let name: String
    let address: String
    let cityId: String?
    let lat: Double
    let lng: Double
    let geofenceRadiusM: Int
}

struct BizMiniDto: Codable {
    let id: String
    let companyName: String
    let avgRating: Double
    let kycStatus: String?
}

struct WorkerMiniDto: Codable {
    let id: String
    let fullName: String
    let verifiedBadge: Bool
    let reliabilityScore: Double
}

// ShiftDto.myApplication also points here. Use a reference to break the value-type cycle.
final class ApplicationDto: Codable, Identifiable {
    let id: String
    let shiftId: String
    let status: String
    let matchScore: Double?
    let alreadyApplied: Bool?
    let worker: WorkerMiniDto?
    let shift: ShiftDto?
}

typealias ShiftApplicationDto = ApplicationDto

struct ShiftDto: Codable, Identifiable {
    let id: String
    let title: String
    let roleName: String
    let description: String
    let dressCode: String
    let requiredHeadcount: Int
    let filledHeadcount: Int
    let remainingSpots: Int?
    let startAt: String
    let endAt: String
    let timezone: String?
    let payType: String
    let payRate: Double
    let instantBook: Bool
    let isSurge: Bool
    let status: String
    let moderationStatus: String?
    let moderationReason: String?
    let distanceKm: Double?
    let matchScore: Double?
    let venue: VenueDto?
    let business: BizMiniDto?
    let myApplication: ApplicationDto?
    let applications: [ApplicationDto]?
}

struct KycDecisionLogDto: Codable, Identifiable {
    let id: String
    let submissionId: String?
    let reviewerId: String?
    let decision: String
    let reasonCode: String?
    let note: String?
    let createdAt: String?
}

struct KycSubmissionDto: Codable {
    let id: String
    let status: String
    let reviewerNote: String?
    let docType: String?
    let evidenceStatus: String?
    let createdAt: String?
}

struct WorkerMeDto: Codable {
    let id: String
    let fullName: String
    let workStatus: String
    let collegeName: String?
    let preferredArea: String?
    let skills: [String]
    let languages: [String]
    let availability: [String: [String]]?
    let bio: String
    let kycStatus: String
    let verifiedBadge: Bool
    let reliabilityScore: Double
    let tier: String
    let completedShifts: Int
    let avgRating: Double
    let upiVpa: String?
    let evidenceStatus: String?
    let latestKycSubmission: KycSubmissionDto?
    let decisionHistory: [KycDecisionLogDto]?
    let applications: [ApplicationDto]?
}

struct BusinessMeDto: Codable {
    let id: String
    let companyName: String
    let gstin: String?
    let businessType: String?
    let kycStatus: String
    let venues: [VenueDto]?
    let evidenceStatus: String?
    let latestKycSubmission: KycSubmissionDto?
    let decisionHistory: [KycDecisionLogDto]?
}

struct WalletTxDto: Codable, Identifiable {
    let id: String
    let direction: String
    let amount: Double
    let description: String
    let createdAt: String
}

struct PayoutTransferDto: Codable, Identifiable {
    let id: String
    let amountInr: Double
    let upiVpa: String?
    let utr: String?
    let status: String
    let failureReason: String?
    let providerTransferId: String?
    let processedAt: String?
}

struct WalletDto: Codable {
    let balance: Double
    let upiVpa: String?
    let payoutVerified: Bool
    let transactions: [WalletTxDto]
    let payoutTransfers: [PayoutTransferDto]?
}

struct GatewayOrderDto: Codable {
    let gatewayOrderId: String
    let amountPaise: Int
    let currency: String
    let keyId: String?
    let provider: String
    let mode: String
}

struct CheckoutBreakdownDto: Codable {
    let grossWageAmount: Double?
    let platformFeeAmount: Double?
    let gstOnFeeAmount: Double?
    let totalPaidAmount: Double?
    let workersCount: Int?
}

struct CheckoutOrderResponse: Codable {
    let order: GatewayOrderDto
    let breakdown: CheckoutBreakdownDto?
}

struct SettlePaymentDto: Codable {
    let id: String
    let invoiceNumber: String
    let gatewayOrderId: String
    let totalPaidAmount: Double
    let status: String
    let failureReason: String?
}

struct VerifyCheckoutResponse: Codable {
    let payment: SettlePaymentDto
    let payoutTransfers: [PayoutTransferDto]?
    let idempotentReplay: Bool?
}

struct PaymentStatusResponse: Codable {
    let shiftId: String?
    let shiftStatus: String?
    let latestPayment: SettlePaymentDto?
    let payments: [SettlePaymentDto]?
    let payoutTransfers: [PayoutTransferDto]?
    let payment: SettlePaymentDto?

    var resolvedPayment: SettlePaymentDto? {
        latestPayment ?? payment ?? payments?.first
    }
}

struct ModerationInfoDto: Codable {
    let decision: String
    let reasons: [String]?
    let serviceAvailable: Bool?
}

struct CreateShiftResponse: Codable {
    let shift: ShiftDto
    let moderation: ModerationInfoDto?
}

struct RetryModerationResponse: Codable {
    let shift: ShiftDto
    let moderation: ModerationInfoDto?
}

struct CheckInResponse: Codable {
    let ok: Bool
    let distanceM: Int
}

struct ManagerTokenResponse: Codable {
    let shiftId: String
    let otp: String
    let qrPayload: String
    let expiresInSeconds: Int
    let geofenceRadiusM: Int
}

struct DeletionBlocker: Codable, Identifiable, Equatable {
    let type: String
    let id: String
    let detail: String
}

struct AccountDeletionResponse: Codable {
    let ok: Bool
    let referenceCode: String
    let status: String
    let scheduledFor: String?
    let message: String?
}

struct NotificationDto: Codable, Identifiable {
    let id: String
    let title: String
    let body: String
    let channel: String
    let readAt: String?
    let createdAt: String
}

struct NotificationsResponse: Codable {
    let notifications: [NotificationDto]
    let unreadCount: Int
}

struct ReportShiftResponse: Codable {
    let ok: Bool?
    let id: String?
    let message: String?
}

// MARK: - Pure Formatting, Capacity & Checkout State Helpers

struct FormattedShiftWindow {
    let dateLabel: String
    let timeRangeLabel: String
    let isOvernight: Bool
    let timezoneId: String
}

enum ShiftTimeFormatter {
    static func resolveTimeZone(_ identifier: String?) -> TimeZone {
        if let id = identifier?.trimmingCharacters(in: .whitespacesAndNewlines),
           !id.isEmpty,
           let tz = TimeZone(identifier: id) {
            return tz
        }
        return TimeZone(identifier: "Asia/Kolkata") ?? .current
    }

    static func formatWindow(startAtIso: String, endAtIso: String, timezone: String?) -> FormattedShiftWindow {
        let tz = resolveTimeZone(timezone)
        let isoFrac = ISO8601DateFormatter()
        isoFrac.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let isoBasic = ISO8601DateFormatter()
        isoBasic.formatOptions = [.withInternetDateTime]

        guard let start = isoFrac.date(from: startAtIso) ?? isoBasic.date(from: startAtIso),
              let end = isoFrac.date(from: endAtIso) ?? isoBasic.date(from: endAtIso) else {
            return FormattedShiftWindow(
                dateLabel: String(startAtIso.prefix(10)),
                timeRangeLabel: "\(startAtIso.prefix(16)) – \(endAtIso.prefix(16))",
                isOvernight: false,
                timezoneId: tz.identifier
            )
        }

        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = tz
        let startDay = cal.startOfDay(for: start)
        let endDay = cal.startOfDay(for: end)
        let overnight = endDay > startDay

        let dateFmt = DateFormatter()
        dateFmt.locale = Locale(identifier: "en_IN")
        dateFmt.timeZone = tz
        dateFmt.dateFormat = "EEE, dd MMM"

        let timeFmt = DateFormatter()
        timeFmt.locale = Locale(identifier: "en_US_POSIX")
        timeFmt.timeZone = tz
        timeFmt.dateFormat = "h:mm a"
        timeFmt.amSymbol = "AM"
        timeFmt.pmSymbol = "PM"

        let range = "\(timeFmt.string(from: start)) – \(timeFmt.string(from: end))\(overnight ? " (+1 day)" : "")"
        return FormattedShiftWindow(
            dateLabel: dateFmt.string(from: start),
            timeRangeLabel: range,
            isOvernight: overnight,
            timezoneId: tz.identifier
        )
    }

    static func parseMinutesOfDay(_ raw: String) -> Int? {
        let parts = raw.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: ":")
        guard parts.count == 2,
              let h = Int(parts[0]),
              let m = Int(parts[1]),
              (0..<24).contains(h),
              (0..<60).contains(m) else {
            return nil
        }
        return h * 60 + m
    }

    static func isOvernightSchedule(startTime: String, endTime: String) -> Bool {
        guard let startMins = parseMinutesOfDay(startTime),
              let endMins = parseMinutesOfDay(endTime) else {
            return false
        }
        return endMins <= startMins
    }
}

enum ShiftCapacityHelper {
    static func remainingSpots(required: Int, filled: Int, serverRemainingSpots: Int? = nil) -> Int {
        max(0, serverRemainingSpots ?? (required - filled))
    }

    static func isFull(required: Int, filled: Int, serverRemainingSpots: Int? = nil) -> Bool {
        remainingSpots(required: required, filled: filled, serverRemainingSpots: serverRemainingSpots) == 0
    }

    static func spotsLabel(required: Int, filled: Int, serverRemainingSpots: Int? = nil) -> String {
        let req = max(1, required)
        let rem = remainingSpots(required: req, filled: filled, serverRemainingSpots: serverRemainingSpots)
        return rem == 0 ? "Shift Full (\(filled)/\(req))" : "\(rem) of \(req) spots left"
    }
}

enum PaymentDisplayState: Equatable {
    case paymentPending
    case paymentFailed(String?)
    case capturedProcessingTransfer
    case failedTransfer(String?)
    case confirmedPayout(String)
}

enum CheckoutStateMapper {
    static func canUseSandboxAutoSign(orderMode: String) -> Bool {
        #if DEBUG
        return orderMode.lowercased() == "sandbox"
        #else
        return false
        #endif
    }

    static func mapTransferState(
        paymentStatus: String?,
        transferStatus: String?,
        utr: String?,
        failureReason: String?
    ) -> PaymentDisplayState {
        let payStat = paymentStatus?.uppercased().trimmingCharacters(in: .whitespacesAndNewlines)
        if payStat == "FAILED" {
            return .paymentFailed(failureReason)
        }
        let trfStat = transferStatus?.uppercased().trimmingCharacters(in: .whitespacesAndNewlines)
        if trfStat == "PROCESSED", let utr = utr, !utr.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return .confirmedPayout(utr)
        }
        if trfStat == "FAILED" || trfStat == "REVERSED" {
            return .failedTransfer(failureReason)
        }
        if payStat == "SETTLED" || trfStat == "PENDING" {
            return .capturedProcessingTransfer
        }
        return .paymentPending
    }

    static func formatDisplayState(_ state: PaymentDisplayState) -> String {
        switch state {
        case .paymentPending:
            return "Payment Pending"
        case .paymentFailed(let reason):
            if let reason = reason?.trimmingCharacters(in: .whitespacesAndNewlines), !reason.isEmpty {
                return "Payment Failed — Retry Checkout (\(reason))"
            }
            return "Payment Failed — Retry Checkout"
        case .capturedProcessingTransfer:
            return "Funds Captured · Processing Transfer"
        case .failedTransfer(let reason):
            let suffix = (reason?.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap { $0.isEmpty ? nil : $0 } ?? "Update UPI / Retry"
            return "Transfer Failed — \(suffix)"
        case .confirmedPayout(let utr):
            return "Confirmed Payout · UTR: \(utr)"
        }
    }

    static func formatTransferLabel(transfer: PayoutTransferDto, paymentStatus: String? = "SETTLED") -> String {
        let state = mapTransferState(
            paymentStatus: paymentStatus,
            transferStatus: transfer.status,
            utr: transfer.utr,
            failureReason: transfer.failureReason
        )
        return formatDisplayState(state)
    }

    static func formatPaymentStatusLabel(payment: SettlePaymentDto) -> String {
        switch payment.status.uppercased().trimmingCharacters(in: .whitespacesAndNewlines) {
        case "SETTLED":
            return "Invoice \(payment.invoiceNumber) · Settled ₹\(Int(payment.totalPaidAmount))"
        case "FAILED":
            return formatDisplayState(.paymentFailed(payment.failureReason))
        case "PROCESSING":
            return "Funds Captured · Processing Transfer"
        default:
            return "Payment Pending"
        }
    }
}
