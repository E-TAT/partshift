package com.partshift.app.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.partshift.app.BuildConfig
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import okhttp3.Authenticator
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Response
import okhttp3.Route
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Call
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.*

object SessionStore {
    private var prefs: SharedPreferences? = null

    private val _sessionExpiredMessage = MutableStateFlow<String?>(null)
    val sessionExpiredMessage: StateFlow<String?> = _sessionExpiredMessage

    private val _isLoggedInFlow = MutableStateFlow(false)
    val isLoggedInFlow: StateFlow<Boolean> = _isLoggedInFlow

    var accessToken: String? = null
    var refreshToken: String? = null
    var role: String = "WORKER"
    var phone: String = ""

    val isLoggedIn: Boolean
        get() = !accessToken.isNullOrBlank()

    fun init(context: Context) {
        if (prefs != null) return
        val appCtx = context.applicationContext
        val masterKey = MasterKey.Builder(appCtx)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        prefs = EncryptedSharedPreferences.create(
            appCtx,
            "partshift_secure_prefs",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
        accessToken = prefs?.getString("accessToken", null)
        refreshToken = prefs?.getString("refreshToken", null)
        role = prefs?.getString("role", "WORKER") ?: "WORKER"
        phone = prefs?.getString("phone", "") ?: ""
        _isLoggedInFlow.value = isLoggedIn
    }

    fun save(access: String, refresh: String, userRole: String, userPhone: String) {
        accessToken = access
        refreshToken = refresh
        role = userRole
        phone = userPhone
        _sessionExpiredMessage.value = null
        _isLoggedInFlow.value = true
        prefs?.edit()
            ?.putString("accessToken", access)
            ?.putString("refreshToken", refresh)
            ?.putString("role", userRole)
            ?.putString("phone", userPhone)
            ?.apply()
    }

    fun updateTokens(access: String, refresh: String) {
        accessToken = access
        refreshToken = refresh
        _isLoggedInFlow.value = true
        prefs?.edit()
            ?.putString("accessToken", access)
            ?.putString("refreshToken", refresh)
            ?.apply()
    }

    fun expireWithMessage(message: String) {
        clear()
        _sessionExpiredMessage.value = message
    }

    fun clearExpiredMessage() {
        _sessionExpiredMessage.value = null
    }

    fun clear() {
        accessToken = null
        refreshToken = null
        _isLoggedInFlow.value = false
        prefs?.edit()?.clear()?.apply()
    }
}

data class OtpSendReq(val phone: String, val role: String)
data class OtpSendRes(
    val ok: Boolean,
    val phone: String? = null,
    val maskedDestination: String? = null,
    val channel: String? = null,
    val expiresInSeconds: Int? = null,
    val resendAfterSeconds: Int? = null,
    val devOtp: String? = null,
)
data class OtpVerifyReq(val phone: String, val otp: String, val role: String)
data class UserDto(val id: String, val phone: String, val role: String, val status: String)
data class AuthRes(val accessToken: String, val refreshToken: String, val user: UserDto)
data class RefreshRes(val accessToken: String, val refreshToken: String)

data class CityDto(val id: String, val name: String, val state: String, val lat: Double, val lng: Double)
data class CategoryDto(val id: String, val slug: String, val name: String, val minHourlyWage: Double, val defaultDress: String?)
data class CatalogRes(val cities: List<CityDto> = emptyList(), val categories: List<CategoryDto> = emptyList())

data class VenueDto(
    val id: String,
    val name: String,
    val address: String,
    val cityId: String? = null,
    val lat: Double,
    val lng: Double,
    val geofenceRadiusM: Int = 100,
)
data class BizMiniDto(
    val id: String,
    val companyName: String,
    val avgRating: Double = 5.0,
    val kycStatus: String? = null,
)
data class WorkerMiniDto(
    val id: String,
    val fullName: String,
    val verifiedBadge: Boolean,
    val reliabilityScore: Double,
    val completedShifts: Int = 0,
    val avgRating: Double = 5.0,
)
data class ApplicationDto(
    val id: String,
    val shiftId: String,
    val status: String,
    val matchScore: Double? = null,
    val alreadyApplied: Boolean? = null,
    val worker: WorkerMiniDto? = null,
    val shift: ShiftDto? = null,
)

data class ShiftDto(
    val id: String,
    val title: String,
    val roleName: String,
    val description: String,
    val dressCode: String,
    val requiredHeadcount: Int,
    val filledHeadcount: Int,
    val remainingSpots: Int? = null,
    val startAt: String,
    val endAt: String,
    val timezone: String? = "Asia/Kolkata",
    val payType: String,
    val payRate: Double,
    val instantBook: Boolean,
    val isSurge: Boolean,
    val status: String,
    val moderationStatus: String? = null,
    val moderationReason: String? = null,
    val distanceKm: Double? = null,
    val matchScore: Double? = null,
    val venue: VenueDto? = null,
    val business: BizMiniDto? = null,
    val myApplication: ApplicationDto? = null,
    val applications: List<ApplicationDto>? = null,
)

data class KycDecisionLogDto(
    val id: String,
    val submissionId: String? = null,
    val reviewerId: String? = null,
    val decision: String,
    val reasonCode: String? = null,
    val note: String? = null,
    val createdAt: String? = null,
)

data class KycSubmissionDto(
    val id: String,
    val status: String,
    val reviewerNote: String? = null,
    val docType: String? = null,
    val evidenceStatus: String? = null,
    val createdAt: String? = null,
)

data class WorkerMeDto(
    val id: String,
    val fullName: String,
    val workStatus: String,
    val collegeName: String? = null,
    val preferredArea: String? = null,
    val skills: List<String> = emptyList(),
    val languages: List<String> = emptyList(),
    val availability: Map<String, List<String>>? = null,
    val bio: String = "",
    val kycStatus: String = "UNVERIFIED",
    val verifiedBadge: Boolean = false,
    val reliabilityScore: Double = 85.0,
    val tier: String = "STANDARD",
    val completedShifts: Int = 0,
    val avgRating: Double = 5.0,
    val upiVpa: String? = null,
    val evidenceStatus: String? = null,
    val latestKycSubmission: KycSubmissionDto? = null,
    val decisionHistory: List<KycDecisionLogDto> = emptyList(),
    val applications: List<ApplicationDto>? = null,
)

data class BusinessMeDto(
    val id: String,
    val companyName: String,
    val gstin: String? = null,
    val businessType: String? = null,
    val kycStatus: String = "UNVERIFIED",
    val venues: List<VenueDto> = emptyList(),
    val evidenceStatus: String? = null,
    val latestKycSubmission: KycSubmissionDto? = null,
    val decisionHistory: List<KycDecisionLogDto> = emptyList(),
)

data class WalletTxDto(val id: String, val direction: String, val amount: Double, val description: String, val createdAt: String)
data class PayoutTransferDto(
    val id: String,
    val amountInr: Double,
    val upiVpa: String?,
    val utr: String?,
    val status: String,
    val failureReason: String? = null,
    val providerTransferId: String? = null,
    val processedAt: String? = null,
)
data class WalletDto(
    val balance: Double,
    val upiVpa: String?,
    val payoutVerified: Boolean,
    val transactions: List<WalletTxDto>,
    val payoutTransfers: List<PayoutTransferDto>? = null,
)

data class GatewayOrderDto(
    val gatewayOrderId: String,
    val amountPaise: Int,
    val currency: String,
    val keyId: String? = null,
    val provider: String,
    val mode: String,
)
data class CheckoutBreakdownDto(
    val grossWageAmount: Double = 0.0,
    val platformFeeAmount: Double = 0.0,
    val gstOnFeeAmount: Double = 0.0,
    val totalPaidAmount: Double = 0.0,
    val workersCount: Int = 0,
)
data class CheckoutOrderRes(
    val order: GatewayOrderDto,
    val breakdown: CheckoutBreakdownDto? = null,
)
data class VerifyCheckoutReq(
    val razorpay_order_id: String,
    val razorpay_payment_id: String? = null,
    val razorpay_signature: String? = null,
    val sandboxAutoSign: Boolean? = null,
)
data class SettlePaymentDto(
    val id: String,
    val invoiceNumber: String,
    val gatewayOrderId: String,
    val totalPaidAmount: Double,
    val status: String,
    val failureReason: String? = null,
    val payoutTransfers: List<PayoutTransferDto>? = null,
)
data class VerifyCheckoutRes(
    val payment: SettlePaymentDto,
    val payoutTransfers: List<PayoutTransferDto>? = null,
    val idempotentReplay: Boolean? = null,
)
data class PaymentStatusRes(
    val shiftId: String? = null,
    val shiftStatus: String? = null,
    val latestPayment: SettlePaymentDto? = null,
    val payments: List<SettlePaymentDto> = emptyList(),
    val payoutTransfers: List<PayoutTransferDto> = emptyList(),
    val payment: SettlePaymentDto? = null,
) {
    val resolvedPayment: SettlePaymentDto?
        get() = latestPayment ?: payment ?: payments.firstOrNull()
}

data class CreateShiftReq(
    val venueId: String,
    val categoryId: String? = null,
    val title: String,
    val roleName: String,
    val description: String,
    val dressCode: String? = null,
    val requiredHeadcount: Int,
    val startAt: String,
    val endAt: String,
    val timezone: String = "Asia/Kolkata",
    val payType: String = "HOURLY",
    val payRate: Double,
    val instantBook: Boolean = false,
)
data class ModerationInfoDto(
    val decision: String,
    val reasons: List<String> = emptyList(),
    val serviceAvailable: Boolean? = null,
)
data class CreateShiftRes(val shift: ShiftDto, val moderation: ModerationInfoDto? = null)
data class RetryModerationRes(val shift: ShiftDto, val moderation: ModerationInfoDto? = null)

data class CheckInReq(val shiftId: String, val lat: Double, val lng: Double, val isMockLocation: Boolean, val method: String, val proof: String)
data class CheckInRes(val ok: Boolean, val distanceM: Int)
data class KycUploadReq(val side: String, val base64Data: String, val mimeType: String = "image/jpeg")
data class KycUploadRes(val ok: Boolean, val fileUrl: String)
data class KycSubmitReq(
    val docType: String,
    val docNumber: String,
    val dob: String,
    val frontImageUrl: String? = null,
    val selfieImageUrl: String? = null,
)
data class TokenRes(val shiftId: String, val otp: String, val qrPayload: String, val expiresInSeconds: Int, val geofenceRadiusM: Int)

data class ReportShiftReq(val reasonCategory: String, val details: String = "")
data class ReportShiftRes(val ok: Boolean = true, val id: String? = null, val message: String? = null)

data class AccountDeletionReq(val reason: String? = null)
data class AccountDeletionRes(
    val ok: Boolean,
    val referenceCode: String,
    val status: String,
    val scheduledFor: String? = null,
    val message: String? = null,
)

data class PushTokenReq(val token: String, val platform: String = "ANDROID_FCM")
data class NotificationDto(val id: String, val title: String, val body: String, val channel: String, val readAt: String?, val createdAt: String)
data class NotificationsRes(
    val notifications: List<NotificationDto> = emptyList(),
    val unreadCount: Int = 0,
)

interface PartShiftApi {
    @POST("auth/otp/send")
    suspend fun sendOtp(@Body req: OtpSendReq): OtpSendRes

    @POST("auth/otp/verify")
    suspend fun verifyOtp(@Body req: OtpVerifyReq): AuthRes

    @POST("auth/refresh")
    fun refreshCall(@Body body: Map<String, String>): Call<RefreshRes>

    @POST("auth/logout")
    suspend fun logout(@Body body: Map<String, String>): Map<String, Any>

    @POST("auth/account-deletion")
    suspend fun requestAccountDeletion(@Body req: AccountDeletionReq): AccountDeletionRes

    @GET("shifts/catalog")
    suspend fun getCatalog(): CatalogRes

    @GET("shifts/feed")
    suspend fun getShiftFeed(
        @Query("lat") lat: Double? = null,
        @Query("lng") lng: Double? = null,
        @Query("cityId") cityId: String? = null,
        @Query("radiusKm") radiusKm: Double = 30.0,
        @Query("minPay") minPay: Double = 0.0,
        @Query("instantBook") instantBook: Boolean? = null,
    ): List<ShiftDto>

    @GET("shifts/{id}")
    suspend fun getShift(@Path("id") shiftId: String): ShiftDto

    @POST("shifts")
    suspend fun createShift(@Body req: CreateShiftReq): CreateShiftRes

    @POST("shifts/{id}/retry-moderation")
    suspend fun retryModeration(@Path("id") shiftId: String): RetryModerationRes

    @POST("shifts/{id}/apply")
    suspend fun applyToShift(@Path("id") shiftId: String): ApplicationDto

    @POST("shifts/{id}/withdraw")
    suspend fun withdrawApplication(@Path("id") shiftId: String): Map<String, Any>

    @POST("shifts/{id}/report")
    suspend fun reportShift(@Path("id") shiftId: String, @Body req: ReportShiftReq): ReportShiftRes

    @POST("shifts/{id}/confirm-lockin")
    suspend fun confirmLockIn(@Path("id") shiftId: String, @Body body: Map<String, Boolean>): ApplicationDto

    @POST("shifts/{id}/applications/{appId}/decision")
    suspend fun decideApplication(
        @Path("id") shiftId: String,
        @Path("appId") appId: String,
        @Body body: Map<String, String>,
    ): ApplicationDto

    @POST("storage/kyc-upload")
    suspend fun uploadKycImage(@Body req: KycUploadReq): KycUploadRes

    @POST("payments/applications/{appId}/review")
    suspend fun submitReview(@Path("appId") appId: String, @Body body: Map<String, @JvmSuppressWildcards Any>): Map<String, Any>

    @POST("admin/disputes")
    suspend fun raiseDispute(@Body body: Map<String, String>): Map<String, Any>

    @GET("workers/me")
    suspend fun getWorkerMe(): WorkerMeDto

    @PATCH("workers/me")
    suspend fun updateWorkerMe(@Body body: Map<String, @JvmSuppressWildcards Any>): WorkerMeDto

    @POST("workers/me/kyc")
    suspend fun submitKyc(@Body req: KycSubmitReq): Map<String, Any>

    @GET("workers/me/wallet")
    suspend fun getWallet(): WalletDto

    @POST("workers/me/payout-method")
    suspend fun updateUpi(@Body body: Map<String, String>): Map<String, Any>

    @POST("workers/me/push-token")
    suspend fun registerPushToken(@Body req: PushTokenReq): Map<String, Any>

    @POST("users/me/push-token")
    suspend fun registerUserPushToken(@Body req: PushTokenReq): Map<String, Any>

    @GET("notifications")
    suspend fun getNotifications(): NotificationsRes

    @PATCH("notifications/{id}/read")
    suspend fun markNotificationRead(@Path("id") id: String): Map<String, Any>

    @POST("attendance/check-in")
    suspend fun checkIn(@Body req: CheckInReq): CheckInRes

    @POST("attendance/check-out")
    suspend fun checkOut(@Body req: CheckInReq): CheckInRes

    // Business On-Site Manager endpoints
    @GET("businesses/me")
    suspend fun getBusinessMe(): BusinessMeDto

    @GET("businesses/me/venues")
    suspend fun getBusinessVenues(): List<VenueDto>

    @GET("shifts")
    suspend fun getBusinessShifts(): List<ShiftDto>

    @GET("attendance/shifts/{shiftId}/token")
    suspend fun getManagerToken(@Path("shiftId") shiftId: String): TokenRes

    @POST("shifts/{id}/request-backup")
    suspend fun requestBackup(@Path("id") shiftId: String): Map<String, Any>

    @POST("attendance/{appId}/approve")
    suspend fun approveAttendance(@Path("appId") appId: String, @Body body: Map<String, Int>): Map<String, Any>

    @POST("payments/shifts/{shiftId}/checkout-order")
    suspend fun createCheckoutOrder(
        @Path("shiftId") shiftId: String,
        @Header("Idempotency-Key") idempotencyKey: String,
    ): CheckoutOrderRes

    @POST("payments/shifts/{shiftId}/verify-checkout")
    suspend fun verifyCheckout(
        @Path("shiftId") shiftId: String,
        @Header("Idempotency-Key") idempotencyKey: String,
        @Body req: VerifyCheckoutReq,
    ): VerifyCheckoutRes

    @GET("payments/shifts/{shiftId}/status")
    suspend fun getShiftPaymentStatus(@Path("shiftId") shiftId: String): PaymentStatusRes

    @POST("payments/transfers/{transferId}/retry")
    suspend fun retryTransfer(@Path("transferId") transferId: String): PayoutTransferDto
}

object ApiClient {
    private val refreshRetrofit = Retrofit.Builder()
        .baseUrl(BuildConfig.API_BASE_URL)
        .addConverterFactory(GsonConverterFactory.create())
        .build()
        .create(PartShiftApi::class.java)

    private val authInterceptor = Interceptor { chain ->
        val req = chain.request().newBuilder()
        SessionStore.accessToken?.let { req.addHeader("Authorization", "Bearer $it") }
        chain.proceed(req.build())
    }

    private val tokenAuthenticator = Authenticator { _: Route?, response: Response ->
        if (response.request.url.encodedPath.contains("auth/")) return@Authenticator null
        val refresh = SessionStore.refreshToken
        if (refresh == null) {
            SessionStore.expireWithMessage("Your session expired. Please sign in again.")
            return@Authenticator null
        }

        synchronized(this) {
            val latestAccess = SessionStore.accessToken
            val reqAuth = response.request.header("Authorization")
            if (latestAccess != null && reqAuth != "Bearer $latestAccess") {
                return@synchronized response.request.newBuilder()
                    .header("Authorization", "Bearer $latestAccess")
                    .build()
            }
            val refreshRes = runCatching {
                refreshRetrofit.refreshCall(mapOf("refreshToken" to refresh)).execute()
            }.getOrNull()

            if (refreshRes != null && refreshRes.isSuccessful && refreshRes.body() != null) {
                val body = refreshRes.body()!!
                SessionStore.updateTokens(body.accessToken, body.refreshToken)
                return@synchronized response.request.newBuilder()
                    .header("Authorization", "Bearer ${body.accessToken}")
                    .build()
            } else {
                SessionStore.expireWithMessage("Your session expired or was revoked. Please sign in again.")
                return@synchronized null
            }
        }
    }

    private val client = OkHttpClient.Builder()
        .addInterceptor(authInterceptor)
        .authenticator(tokenAuthenticator)
        .apply {
            if (BuildConfig.DEBUG) {
                addInterceptor(HttpLoggingInterceptor().apply { level = HttpLoggingInterceptor.Level.BASIC })
            }
        }
        .build()

    val api: PartShiftApi = Retrofit.Builder()
        .baseUrl(BuildConfig.API_BASE_URL)
        .client(client)
        .addConverterFactory(GsonConverterFactory.create())
        .build()
        .create(PartShiftApi::class.java)
}
