import Foundation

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

struct VenueDto: Codable, Identifiable {
    let id: String
    let name: String
    let address: String
    let lat: Double
    let lng: Double
    let geofenceRadiusM: Int
}

struct BizMiniDto: Codable {
    let id: String
    let companyName: String
    let avgRating: Double
}

struct WorkerMiniDto: Codable {
    let id: String
    let fullName: String
    let verifiedBadge: Bool
    let reliabilityScore: Double
}

struct ApplicationDto: Codable, Identifiable {
    let id: String
    let shiftId: String
    let status: String
    let matchScore: Double?
    let worker: WorkerMiniDto?
    let shift: ShiftDto?
}

struct ShiftDto: Codable, Identifiable {
    let id: String
    let title: String
    let roleName: String
    let description: String
    let dressCode: String
    let requiredHeadcount: Int
    let filledHeadcount: Int
    let startAt: String
    let endAt: String
    let payType: String
    let payRate: Double
    let instantBook: Bool
    let isSurge: Bool
    let status: String
    let distanceKm: Double?
    let matchScore: Double?
    let venue: VenueDto?
    let business: BizMiniDto?
    let myApplication: ApplicationDto?
    let applications: [ApplicationDto]?
}

struct WorkerMeDto: Codable {
    let id: String
    let fullName: String
    let workStatus: String
    let skills: [String]
    let languages: [String]
    let bio: String
    let kycStatus: String
    let verifiedBadge: Bool
    let reliabilityScore: Double
    let tier: String
    let completedShifts: Int
    let avgRating: Double
    let upiVpa: String?
    let applications: [ApplicationDto]?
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
    let provider: String
    let mode: String
}

struct CheckoutOrderResponse: Codable {
    let order: GatewayOrderDto
}

struct SettlePaymentDto: Codable {
    let id: String
    let invoiceNumber: String
    let gatewayOrderId: String
    let totalPaidAmount: Double
    let status: String
}

struct VerifyCheckoutResponse: Codable {
    let payment: SettlePaymentDto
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
