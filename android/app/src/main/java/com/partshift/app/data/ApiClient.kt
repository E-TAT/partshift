package com.partshift.app.data

import com.partshift.app.BuildConfig
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.*

object SessionStore {
    var accessToken: String? = null
    var role: String = "WORKER"
    var phone: String = ""
}

data class OtpSendReq(val phone: String, val role: String)
data class OtpSendRes(val ok: Boolean, val devOtp: String?)
data class OtpVerifyReq(val phone: String, val otp: String, val role: String)
data class UserDto(val id: String, val phone: String, val role: String, val status: String)
data class AuthRes(val accessToken: String, val refreshToken: String, val user: UserDto)

data class VenueDto(val id: String, val name: String, val address: String, val lat: Double, val lng: Double, val geofenceRadiusM: Int)
data class BizMiniDto(val id: String, val companyName: String, val avgRating: Double)
data class ApplicationDto(val id: String, val shiftId: String, val status: String, val matchScore: Double, val worker: WorkerMiniDto?, val shift: ShiftDto?)
data class WorkerMiniDto(val id: String, val fullName: String, val verifiedBadge: Boolean, val reliabilityScore: Double, val completedShifts: Int, val avgRating: Double)

data class ShiftDto(
    val id: String,
    val title: String,
    val roleName: String,
    val description: String,
    val dressCode: String,
    val requiredHeadcount: Int,
    val filledHeadcount: Int,
    val startAt: String,
    val endAt: String,
    val payType: String,
    val payRate: Double,
    val instantBook: Boolean,
    val isSurge: Boolean,
    val status: String,
    val distanceKm: Double?,
    val matchScore: Double?,
    val venue: VenueDto?,
    val business: BizMiniDto?,
    val myApplication: ApplicationDto?,
    val applications: List<ApplicationDto>?
)

data class WorkerMeDto(
    val id: String,
    val fullName: String,
    val workStatus: String,
    val skills: List<String>,
    val languages: List<String>,
    val bio: String,
    val kycStatus: String,
    val verifiedBadge: Boolean,
    val reliabilityScore: Double,
    val tier: String,
    val completedShifts: Int,
    val avgRating: Double,
    val upiVpa: String?,
    val applications: List<ApplicationDto>?
)

data class WalletTxDto(val id: String, val direction: String, val amount: Double, val description: String, val createdAt: String)
data class WalletDto(val balance: Double, val upiVpa: String?, val payoutVerified: Boolean, val transactions: List<WalletTxDto>)

data class CheckInReq(val shiftId: String, val lat: Double, val lng: Double, val isMockLocation: Boolean, val method: String, val proof: String)
data class CheckInRes(val ok: Boolean, val distanceM: Int)
data class KycSubmitReq(val docType: String, val docNumber: String, val dob: String)
data class TokenRes(val shiftId: String, val otp: String, val qrPayload: String, val expiresInSeconds: Int, val geofenceRadiusM: Int)

interface PartShiftApi {
    @POST("auth/otp/send")
    suspend fun sendOtp(@Body req: OtpSendReq): OtpSendRes

    @POST("auth/otp/verify")
    suspend fun verifyOtp(@Body req: OtpVerifyReq): AuthRes

    @GET("shifts/feed")
    suspend fun getShiftFeed(
        @Query("lat") lat: Double,
        @Query("lng") lng: Double,
        @Query("radiusKm") radiusKm: Double = 30.0,
        @Query("instantBook") instantBook: Boolean? = null
    ): List<ShiftDto>

    @POST("shifts/{id}/apply")
    suspend fun applyToShift(@Path("id") shiftId: String): ApplicationDto

    @POST("shifts/{id}/confirm-lockin")
    suspend fun confirmLockIn(@Path("id") shiftId: String, @Body body: Map<String, Boolean>): ApplicationDto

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

    @POST("attendance/check-in")
    suspend fun checkIn(@Body req: CheckInReq): CheckInRes

    @POST("attendance/check-out")
    suspend fun checkOut(@Body req: CheckInReq): CheckInRes

    // Business On-Site Manager endpoints
    @GET("shifts")
    suspend fun getBusinessShifts(): List<ShiftDto>

    @GET("attendance/shifts/{shiftId}/token")
    suspend fun getManagerToken(@Path("shiftId") shiftId: String): TokenRes

    @POST("shifts/{id}/request-backup")
    suspend fun requestBackup(@Path("id") shiftId: String): Map<String, Any>

    @POST("attendance/{appId}/approve")
    suspend fun approveAttendance(@Path("appId") appId: String, @Body body: Map<String, Int>): Map<String, Any>
}

object ApiClient {
    private val authInterceptor = Interceptor { chain ->
        val req = chain.request().newBuilder()
        SessionStore.accessToken?.let { req.addHeader("Authorization", "Bearer $it") }
        chain.proceed(req.build())
    }

    private val client = OkHttpClient.Builder()
        .addInterceptor(authInterceptor)
        .addInterceptor(HttpLoggingInterceptor().apply { level = HttpLoggingInterceptor.Level.BASIC })
        .build()

    val api: PartShiftApi = Retrofit.Builder()
        .baseUrl(BuildConfig.API_BASE_URL)
        .client(client)
        .addConverterFactory(GsonConverterFactory.create())
        .build()
        .create(PartShiftApi::class.java)
}
