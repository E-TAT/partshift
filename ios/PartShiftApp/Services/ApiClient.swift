import Foundation

struct RefreshResponse: Codable {
    let accessToken: String
    let refreshToken: String
}

final class ApiClient: ObservableObject {
    static let shared = ApiClient()
    private let baseURL = "http://localhost:4000/api/v1"

    @Published var accessToken: String? = nil
    @Published var refreshToken: String? = nil
    @Published var currentRole: String = "WORKER"
    @Published var isAuthenticated: Bool = false

    private init() {
        if let savedAccess = KeychainHelper.read(forKey: "accessToken") {
            self.accessToken = savedAccess
            self.refreshToken = KeychainHelper.read(forKey: "refreshToken")
            self.currentRole = KeychainHelper.read(forKey: "role") ?? "WORKER"
            self.isAuthenticated = true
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
        if let token = accessToken {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body = body {
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }

        let (data, response) = try await URLSession.shared.data(for: req)
        if let http = response as? HTTPURLResponse {
            if http.statusCode == 401 && retryOn401 && !path.hasPrefix("/auth/") {
                if await refreshSession() {
                    return try await request(path: path, method: method, body: body, retryOn401: false)
                }
            }
            if !(200...299).contains(http.statusCode) {
                let msg = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["message"] as? String
                throw NSError(domain: "PartShift", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: msg ?? "Request failed (\(http.statusCode))"])
            }
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    private func refreshSession() async -> Bool {
        guard let refresh = refreshToken else { return false }
        do {
            let res: RefreshResponse = try await request(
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
                self.clearLocalSession()
            }
            return false
        }
    }

    @MainActor
    private func clearLocalSession() {
        self.accessToken = nil
        self.refreshToken = nil
        self.isAuthenticated = false
        KeychainHelper.clearAll()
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

    func fetchShiftFeed(lat: Double, lng: Double, radiusKm: Double = 30, minPay: Double = 0, instantOnly: Bool) async throws -> [ShiftDto] {
        var path = "/shifts/feed?lat=\(lat)&lng=\(lng)&radiusKm=\(radiusKm)&minPay=\(minPay)"
        if instantOnly { path += "&instantBook=true" }
        return try await request(path: path)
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

    func confirmLockIn(shiftId: String, enRoute: Bool) async throws -> ApplicationDto {
        try await request(path: "/shifts/\(shiftId)/confirm-lockin", method: "POST", body: ["enRoute": enRoute])
    }

    func updateWorkerAvailability(availability: [String: [String]]) async throws {
        let _: [String: String] = try await request(
            path: "/workers/me",
            method: "PATCH",
            body: ["availability": availability]
        )
    }

    func submitReview(applicationId: String, rating: Int, comment: String) async throws {
        let _: [String: String] = try await request(
            path: "/payments/applications/\(applicationId)/review",
            method: "POST",
            body: ["rating": rating, "comment": comment]
        )
    }

    func raiseDispute(applicationId: String, category: String, description: String) async throws {
        let _: [String: String] = try await request(
            path: "/admin/disputes",
            method: "POST",
            body: ["applicationId": applicationId, "category": category, "description": description]
        )
    }

    func approveAttendance(applicationId: String, overtimeMinutes: Int) async throws {
        let _: [String: Bool] = try await request(
            path: "/attendance/\(applicationId)/approve",
            method: "POST",
            body: ["overtimeMinutes": overtimeMinutes]
        )
    }

    func applyToShift(shiftId: String) async throws -> ApplicationDto {
        try await request(path: "/shifts/\(shiftId)/apply", method: "POST")
    }

    func fetchWorkerMe() async throws -> WorkerMeDto {
        try await request(path: "/workers/me")
    }

    func submitKyc(docType: String, docNumber: String, dob: String, selfieUrl: String? = nil) async throws {
        var body: [String: Any] = ["docType": docType, "docNumber": docNumber, "dob": dob]
        if let selfieUrl = selfieUrl { body["selfieImageUrl"] = selfieUrl }
        let _: [String: String] = try await request(
            path: "/workers/me/kyc",
            method: "POST",
            body: body
        )
    }

    func fetchWallet() async throws -> WalletDto {
        try await request(path: "/workers/me/wallet")
    }

    func updateUpi(upiVpa: String) async throws {
        let _: [String: Bool] = try await request(
            path: "/workers/me/payout-method",
            method: "POST",
            body: ["upiVpa": upiVpa]
        )
    }

    func checkIn(shiftId: String, lat: Double, lng: Double, method: String, proof: String) async throws -> CheckInResponse {
        try await request(
            path: "/attendance/check-in",
            method: "POST",
            body: ["shiftId": shiftId, "lat": lat, "lng": lng, "isMockLocation": false, "method": method, "proof": proof]
        )
    }

    func checkOut(shiftId: String, lat: Double, lng: Double, method: String, proof: String) async throws -> CheckInResponse {
        try await request(
            path: "/attendance/check-out",
            method: "POST",
            body: ["shiftId": shiftId, "lat": lat, "lng": lng, "isMockLocation": false, "method": method, "proof": proof]
        )
    }

    func fetchBusinessShifts() async throws -> [ShiftDto] {
        try await request(path: "/shifts")
    }

    func fetchManagerToken(shiftId: String) async throws -> ManagerTokenResponse {
        try await request(path: "/attendance/shifts/\(shiftId)/token")
    }

    func requestBackup(shiftId: String) async throws {
        let _: [String: Int] = try await request(path: "/shifts/\(shiftId)/request-backup", method: "POST")
    }

    func createCheckoutOrder(shiftId: String) async throws -> CheckoutOrderResponse {
        try await request(
            path: "/payments/shifts/\(shiftId)/checkout-order",
            method: "POST",
            extraHeaders: ["Idempotency-Key": "ios-order-\(shiftId)"]
        )
    }

    func verifyCheckout(shiftId: String, orderId: String) async throws -> VerifyCheckoutResponse {
        try await request(
            path: "/payments/shifts/\(shiftId)/verify-checkout",
            method: "POST",
            body: ["razorpay_order_id": orderId, "sandboxAutoSign": true],
            extraHeaders: ["Idempotency-Key": "ios-verify-\(orderId)"]
        )
    }
}
