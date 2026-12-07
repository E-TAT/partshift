import Foundation
import UIKit
import UserNotifications

struct RefreshResponse: Codable {
    let accessToken: String
    let refreshToken: String
}

enum PartShiftApiError: LocalizedError {
    case expiredSession(String)
    case accessDenied(String)
    case conflict(String, [DeletionBlocker])
    case rateLimited(Int?, String)
    case providerUnavailable(String)
    case generic(Int, String)

    var errorDescription: String? {
        switch self {
        case .expiredSession(let msg),
             .accessDenied(let msg),
             .conflict(let msg, _),
             .rateLimited(_, let msg),
             .providerUnavailable(let msg),
             .generic(_, let msg):
            return msg
        }
    }
}

private actor TokenRefreshCoordinator {
    private var inFlightTask: Task<Bool, Never>?

    func coalesce(_ operation: @escaping @Sendable () async -> Bool) async -> Bool {
        if let existing = inFlightTask {
            return await existing.value
        }
        let task = Task<Bool, Never> {
            await operation()
        }
        inFlightTask = task
        let result = await task.value
        inFlightTask = nil
        return result
    }
}

final class PushTokenProvider {
    static let shared = PushTokenProvider()

    private let defaults = UserDefaults.standard
    private let keyLiveToken = "partshift.push.liveApnsToken"
    private let keyInstallId = "partshift.push.installId"
    private let keyLastSyncedToken = "partshift.push.lastSyncedToken"
    private let keyLastSyncedRole = "partshift.push.lastSyncedRole"

    private init() {}

    func onNewApnsToken(_ deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02.2hhx", $0) }.joined()
        onNewApnsTokenString(hex)
    }

    func onNewApnsTokenString(_ token: String) {
        let clean = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        defaults.set(clean, forKey: keyLiveToken)
    }

    func getOrCreateToken() -> (token: String, isLiveApns: Bool) {
        if let live = defaults.string(forKey: keyLiveToken)?.trimmingCharacters(in: .whitespacesAndNewlines),
           !live.isEmpty {
            return (live, true)
        }
        var installId = defaults.string(forKey: keyInstallId)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if installId.isEmpty {
            installId = UUID().uuidString
            defaults.set(installId, forKey: keyInstallId)
        }
        return ("ios-install-\(installId)", false)
    }

    func shouldSync(token: String, role: String) -> Bool {
        defaults.string(forKey: keyLastSyncedToken) != token || defaults.string(forKey: keyLastSyncedRole) != role
    }

    func markSynced(token: String, role: String) {
        defaults.set(token, forKey: keyLastSyncedToken)
        defaults.set(role, forKey: keyLastSyncedRole)
    }

    func formatSyncNote(isLiveApns: Bool, token: String) -> String {
        if isLiveApns {
            return "Push notifications active (live APNs token synced)."
        }
        let prefix = String(token.prefix(24))
        return "Alerts synced using installation token (\(prefix)…); awaiting live APNs registration."
    }

    @discardableResult
    func syncNow(api: ApiClient, role: String, force: Bool = true) async throws -> (token: String, isLiveApns: Bool) {
        let resolved = getOrCreateToken()
        if !force && !shouldSync(token: resolved.token, role: role) {
            return resolved
        }
        try await api.registerPushToken(token: resolved.token, forRole: role)
        markSynced(token: resolved.token, role: role)
        return resolved
    }

    func syncIfAuthorized(api: ApiClient, role: String) async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        let allowed: Bool
        switch settings.authorizationStatus {
        case .authorized, .provisional, .ephemeral:
            allowed = true
        default:
            allowed = false
        }
        guard allowed else { return }
        await MainActor.run {
            UIApplication.shared.registerForRemoteNotifications()
        }
        _ = try? await syncNow(api: api, role: role, force: false)
    }
}

final class ApiClient: ObservableObject, @unchecked Sendable {
    static let shared = ApiClient()

    static var resolvedBaseURL: String {
        if let configured = Bundle.main.object(forInfoDictionaryKey: "API_BASE_URL") as? String {
            let trimmed = configured.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty, !trimmed.hasPrefix("$(") {
                return trimmed.hasSuffix("/") ? String(trimmed.dropLast()) : trimmed
            }
        }
        #if DEBUG
        return "http://localhost:4000/api/v1"
        #else
        return "https://api.partshift.in/api/v1"
        #endif
    }

    static var webBaseURL: String {
        if let configured = Bundle.main.object(forInfoDictionaryKey: "WEB_BASE_URL") as? String {
            let trimmed = configured.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty, !trimmed.hasPrefix("$(") {
                return trimmed.hasSuffix("/") ? String(trimmed.dropLast()) : trimmed
            }
        }
        #if DEBUG
        return "http://localhost:3000"
        #else
        return "https://partshift.in"
        #endif
    }

    private let baseURL: String = ApiClient.resolvedBaseURL
    private let refreshCoordinator = TokenRefreshCoordinator()

    @Published var accessToken: String? = nil
    @Published var refreshToken: String? = nil
    @Published var currentRole: String = "WORKER"
    @Published var isAuthenticated: Bool = false
    @Published var sessionExpiredMessage: String? = nil

    private init() {
        if let savedAccess = KeychainHelper.read(forKey: "accessToken") {
            self.accessToken = savedAccess
            self.refreshToken = KeychainHelper.read(forKey: "refreshToken")
            self.currentRole = KeychainHelper.read(forKey: "role") ?? "WORKER"
            self.isAuthenticated = true
        }
    }

    private func mapHttpError(statusCode: Int, data: Data) -> PartShiftApiError {
        let json = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
        let rawMsg: String? = {
            if let s = json["message"] as? String { return s }
            if let arr = json["message"] as? [String] { return arr.joined(separator: "; ") }
            return nil
        }()
        let code = json["code"] as? String
        let retryAfter = json["retryAfterSeconds"] as? Int

        switch statusCode {
        case 401:
            return .expiredSession(rawMsg ?? "Your session expired. Please sign in again.")
        case 403:
            return .accessDenied(rawMsg ?? "Access denied for your current role or verification status.")
        case 409:
            var parsedBlockers: [DeletionBlocker] = []
            if let rawBlockers = json["blockers"] as? [[String: Any]] {
                for item in rawBlockers {
                    let detail = (item["detail"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                    if !detail.isEmpty {
                        parsedBlockers.append(
                            DeletionBlocker(
                                type: item["type"] as? String ?? "",
                                id: item["id"] as? String ?? UUID().uuidString,
                                detail: detail
                            )
                        )
                    }
                }
            }
            return .conflict(rawMsg ?? "This action conflicts with the current server state.", parsedBlockers)
        case 429:
            return .rateLimited(retryAfter, rawMsg ?? "Too many attempts. Wait \(retryAfter ?? 30)s and retry.")
        case 503:
            let msg = code == "OTP_PROVIDER_UNAVAILABLE"
                ? "OTP delivery service is temporarily unavailable. Retry shortly or contact support@partshift.in."
                : (rawMsg ?? "Service temporarily unavailable. Please retry shortly.")
            return .providerUnavailable(msg)
        default:
            return .generic(statusCode, rawMsg ?? "Request failed (\(statusCode))")
        }
    }

    private func request<T: Decodable>(
        path: String,
        method: String = "GET",
        body: [String: Any]? = nil,
        extraHeaders: [String: String] = [:],
        retryOn401: Bool = true
    ) async throws -> T {
        guard let url = URL(string: "\(baseURL)\(path)") else {
            throw URLError(.badURL)
        }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        for (k, v) in extraHeaders {
            req.setValue(v, forHTTPHeaderField: k)
        }
        let currentToken = await MainActor.run { self.accessToken }
        if let token = currentToken {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body = body {
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }

        let (data, response) = try await URLSession.shared.data(for: req)
        if let http = response as? HTTPURLResponse {
            if http.statusCode == 401 && retryOn401 && !path.hasPrefix("/auth/") {
                if await refreshSession(failedWithToken: currentToken) {
                    return try await request(path: path, method: method, body: body, extraHeaders: extraHeaders, retryOn401: false)
                } else {
                    await MainActor.run {
                        self.expireLocalSession(message: "Your session expired or was revoked. Please sign in again.")
                    }
                    throw PartShiftApiError.expiredSession("Your session expired. Please sign in again.")
                }
            }
            if !(200...299).contains(http.statusCode) {
                let err = mapHttpError(statusCode: http.statusCode, data: data)
                if case .expiredSession(let msg) = err, !path.hasPrefix("/auth/") {
                    await MainActor.run { self.expireLocalSession(message: msg) }
                }
                throw err
            }
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    private func refreshSession(failedWithToken: String?) async -> Bool {
        await refreshCoordinator.coalesce { [weak self] in
            guard let self = self else { return false }
            let latestAccess = await MainActor.run { self.accessToken }
            if let failedWithToken = failedWithToken,
               let latestAccess = latestAccess,
               latestAccess != failedWithToken {
                return true
            }
            guard let refresh = await MainActor.run(body: { self.refreshToken }) else { return false }
            do {
                let res: RefreshResponse = try await self.request(
                    path: "/auth/refresh",
                    method: "POST",
                    body: ["refreshToken": refresh],
                    retryOn401: false
                )
                await MainActor.run {
                    self.accessToken = res.accessToken
                    self.refreshToken = res.refreshToken
                    KeychainHelper.save(res.accessToken, forKey: "accessToken")
                    KeychainHelper.save(res.refreshToken, forKey: "refreshToken")
                }
                return true
            } catch {
                await MainActor.run {
                    self.expireLocalSession(message: "Your session expired. Please sign in again.")
                }
                return false
            }
        }
    }

    @MainActor
    func clearLocalSession() {
        self.accessToken = nil
        self.refreshToken = nil
        self.isAuthenticated = false
        KeychainHelper.clearAll()
    }

    @MainActor
    func expireLocalSession(message: String) {
        self.sessionExpiredMessage = message
        clearLocalSession()
    }

    func sendOtp(phone: String, role: String) async throws -> OtpSendResponse {
        try await request(
            path: "/auth/otp/send",
            method: "POST",
            body: ["phone": phone, "role": role],
            retryOn401: false
        )
    }

    func verifyOtp(phone: String, otp: String, role: String) async throws {
        let res: AuthResponse = try await request(
            path: "/auth/otp/verify",
            method: "POST",
            body: ["phone": phone, "otp": otp, "role": role],
            retryOn401: false
        )
        await MainActor.run {
            self.accessToken = res.accessToken
            self.refreshToken = res.refreshToken
            self.currentRole = res.user.role
            self.sessionExpiredMessage = nil
            self.isAuthenticated = true
            KeychainHelper.save(res.accessToken, forKey: "accessToken")
            KeychainHelper.save(res.refreshToken, forKey: "refreshToken")
            KeychainHelper.save(res.user.role, forKey: "role")
            KeychainHelper.save(res.user.phone, forKey: "phone")
        }
    }

    func logout() async {
        let refresh = refreshToken ?? ""
        let _: [String: Bool]? = try? await request(
            path: "/auth/logout",
            method: "POST",
            body: ["refreshToken": refresh],
            retryOn401: false
        )
        await MainActor.run {
            self.clearLocalSession()
        }
    }

    func requestAccountDeletion(reason: String?) async throws -> AccountDeletionResponse {
        var body: [String: Any] = [:]
        if let reason = reason, !reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            body["reason"] = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return try await request(path: "/auth/account-deletion", method: "POST", body: body)
    }

    func fetchCatalog() async throws -> CatalogResponse {
        try await request(path: "/shifts/catalog")
    }

    func fetchShiftFeed(
        lat: Double? = nil,
        lng: Double? = nil,
        cityId: String? = nil,
        radiusKm: Double = 30,
        minPay: Double = 0,
        instantOnly: Bool
    ) async throws -> [ShiftDto] {
        var params: [String] = ["radiusKm=\(radiusKm)", "minPay=\(minPay)"]
        if let lat = lat, let lng = lng {
            params.append("lat=\(lat)")
            params.append("lng=\(lng)")
        }
        if let cityId = cityId {
            params.append("cityId=\(cityId)")
        }
        if instantOnly { params.append("instantBook=true") }
        return try await request(path: "/shifts/feed?\(params.joined(separator: "&"))")
    }

    func createShift(body: [String: Any]) async throws -> CreateShiftResponse {
        try await request(path: "/shifts", method: "POST", body: body)
    }

    func retryModeration(shiftId: String) async throws -> RetryModerationResponse {
        try await request(path: "/shifts/\(shiftId)/retry-moderation", method: "POST")
    }

    func uploadKycImage(side: String, base64Data: String) async throws -> String {
        struct UploadRes: Codable { let ok: Bool; let fileUrl: String }
        let res: UploadRes = try await request(
            path: "/storage/kyc-upload",
            method: "POST",
            body: ["side": side, "base64Data": base64Data, "mimeType": "image/jpeg"]
        )
        return res.fileUrl
    }

    func applyToShift(shiftId: String) async throws -> ApplicationDto {
        try await request(path: "/shifts/\(shiftId)/apply", method: "POST")
    }

    func withdrawApplication(shiftId: String) async throws -> ShiftApplicationDto {
        try await request(path: "/shifts/\(shiftId)/withdraw", method: "POST")
    }

    func reportShift(shiftId: String, reasonCategory: String, details: String) async throws -> ReportShiftResponse {
        try await request(
            path: "/shifts/\(shiftId)/report",
            method: "POST",
            body: ["reasonCategory": reasonCategory, "details": details]
        )
    }

    func decideApplication(shiftId: String, appId: String, decision: String) async throws -> ApplicationDto {
        try await request(
            path: "/shifts/\(shiftId)/applications/\(appId)/decision",
            method: "POST",
            body: ["decision": decision]
        )
    }

    func confirmLockIn(shiftId: String, enRoute: Bool) async throws -> ApplicationDto {
        try await request(path: "/shifts/\(shiftId)/confirm-lockin", method: "POST", body: ["enRoute": enRoute])
    }

    func fetchWorkerMe() async throws -> WorkerMeDto {
        try await request(path: "/workers/me")
    }

    func updateWorkerMe(body: [String: Any]) async throws {
        struct OkWrap: Codable { let id: String? }
        let _: OkWrap = try await request(path: "/workers/me", method: "PATCH", body: body)
    }

    func submitKyc(
        docType: String,
        docNumber: String,
        dob: String,
        frontImageUrl: String? = nil,
        selfieUrl: String? = nil
    ) async throws {
        var body: [String: Any] = ["docType": docType, "docNumber": docNumber, "dob": dob]
        if let frontImageUrl = frontImageUrl { body["frontImageUrl"] = frontImageUrl }
        if let selfieUrl = selfieUrl { body["selfieImageUrl"] = selfieUrl }
        struct KycWrap: Codable { let id: String? }
        let _: KycWrap = try await request(path: "/workers/me/kyc", method: "POST", body: body)
    }

    func fetchWallet() async throws -> WalletDto {
        try await request(path: "/workers/me/wallet")
    }

    func updateUpi(upiVpa: String) async throws {
        struct UpiWrap: Codable { let id: String? }
        let _: UpiWrap = try await request(path: "/workers/me/payout-method", method: "POST", body: ["upiVpa": upiVpa])
    }

    func registerPushToken(token: String) async throws {
        struct PushWrap: Codable { let ok: Bool }
        let _: PushWrap = try await request(
            path: "/workers/me/push-token",
            method: "POST",
            body: ["token": token, "platform": "IOS_APNS"]
        )
    }

    func registerUserPushToken(token: String) async throws {
        struct PushWrap: Codable { let ok: Bool }
        let _: PushWrap = try await request(
            path: "/users/me/push-token",
            method: "POST",
            body: ["token": token, "platform": "IOS_APNS"]
        )
    }

    func registerPushToken(token: String, forRole role: String) async throws {
        if role.uppercased() == "WORKER" {
            try await registerPushToken(token: token)
        } else {
            try await registerUserPushToken(token: token)
        }
    }

    func fetchNotifications() async throws -> NotificationsResponse {
        try await request(path: "/notifications")
    }

    func markNotificationRead(id: String) async throws {
        struct ReadWrap: Codable { let ok: Bool? }
        let _: ReadWrap = try await request(path: "/notifications/\(id)/read", method: "PATCH")
    }

    func submitReview(applicationId: String, rating: Int, comment: String) async throws {
        struct RevWrap: Codable { let id: String? }
        let _: RevWrap = try await request(
            path: "/payments/applications/\(applicationId)/review",
            method: "POST",
            body: ["rating": rating, "comment": comment]
        )
    }

    func raiseDispute(applicationId: String, category: String, description: String) async throws {
        struct DispWrap: Codable { let id: String? }
        let _: DispWrap = try await request(
            path: "/admin/disputes",
            method: "POST",
            body: ["applicationId": applicationId, "category": category, "description": description]
        )
    }

    func checkIn(shiftId: String, lat: Double, lng: Double, isMockLocation: Bool, method: String, proof: String) async throws -> CheckInResponse {
        try await request(
            path: "/attendance/check-in",
            method: "POST",
            body: ["shiftId": shiftId, "lat": lat, "lng": lng, "isMockLocation": isMockLocation, "method": method, "proof": proof]
        )
    }

    func checkOut(shiftId: String, lat: Double, lng: Double, isMockLocation: Bool, method: String, proof: String) async throws -> CheckInResponse {
        try await request(
            path: "/attendance/check-out",
            method: "POST",
            body: ["shiftId": shiftId, "lat": lat, "lng": lng, "isMockLocation": isMockLocation, "method": method, "proof": proof]
        )
    }

    func fetchBusinessMe() async throws -> BusinessMeDto {
        try await request(path: "/businesses/me")
    }

    func fetchBusinessVenues() async throws -> [VenueDto] {
        try await request(path: "/businesses/me/venues")
    }

    func fetchBusinessShifts() async throws -> [ShiftDto] {
        try await request(path: "/shifts")
    }

    func fetchManagerToken(shiftId: String) async throws -> ManagerTokenResponse {
        try await request(path: "/attendance/shifts/\(shiftId)/token")
    }

    func requestBackup(shiftId: String) async throws {
        struct BackupWrap: Codable { let ok: Bool? }
        let _: BackupWrap = try await request(path: "/shifts/\(shiftId)/request-backup", method: "POST")
    }

    func approveAttendance(applicationId: String, overtimeMinutes: Int) async throws {
        struct ApproveWrap: Codable { let ok: Bool? }
        let _: ApproveWrap = try await request(
            path: "/attendance/\(applicationId)/approve",
            method: "POST",
            body: ["overtimeMinutes": overtimeMinutes]
        )
    }

    func createCheckoutOrder(shiftId: String) async throws -> CheckoutOrderResponse {
        try await request(
            path: "/payments/shifts/\(shiftId)/checkout-order",
            method: "POST",
            extraHeaders: ["Idempotency-Key": "ios-order-\(shiftId)-\(UUID().uuidString)"]
        )
    }

    func verifyCheckout(
        shiftId: String,
        orderId: String,
        paymentId: String? = nil,
        signature: String? = nil,
        sandboxAutoSign: Bool = false
    ) async throws -> VerifyCheckoutResponse {
        var body: [String: Any] = ["razorpay_order_id": orderId]
        if let paymentId = paymentId, !paymentId.isEmpty { body["razorpay_payment_id"] = paymentId }
        if let signature = signature, !signature.isEmpty { body["razorpay_signature"] = signature }
        if sandboxAutoSign { body["sandboxAutoSign"] = true }
        return try await request(
            path: "/payments/shifts/\(shiftId)/verify-checkout",
            method: "POST",
            body: body,
            extraHeaders: ["Idempotency-Key": "ios-verify-\(orderId)"]
        )
    }

    func fetchShiftPaymentStatus(shiftId: String) async throws -> PaymentStatusResponse {
        try await request(path: "/payments/shifts/\(shiftId)/status")
    }

    func retryTransfer(transferId: String) async throws -> PayoutTransferDto {
        try await request(path: "/payments/transfers/\(transferId)/retry", method: "POST")
    }
}
