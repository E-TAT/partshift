package com.partshift.app.data

import android.content.Context
import android.content.SharedPreferences
import com.google.gson.Gson
import com.google.gson.JsonObject
import retrofit2.HttpException
import java.io.IOException
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

enum class ThemeMode(val storageKey: String, val label: String) {
    SYSTEM("system", "System"),
    LIGHT("light", "Light"),
    DARK("dark", "Dark");

    companion object {
        fun fromKey(raw: String?): ThemeMode =
            entries.firstOrNull { it.storageKey.equals(raw, ignoreCase = true) } ?: SYSTEM
    }
}

interface KeyValueStore {
    fun getString(key: String): String?
    fun putString(key: String, value: String)
}

class SharedPrefsKeyValueStore(private val prefs: SharedPreferences) : KeyValueStore {
    override fun getString(key: String): String? = prefs.getString(key, null)
    override fun putString(key: String, value: String) {
        prefs.edit().putString(key, value).apply()
    }
}

class ThemePreferenceStore(private val store: KeyValueStore) {
    fun load(): ThemeMode = ThemeMode.fromKey(store.getString(KEY_THEME_MODE))
    fun save(mode: ThemeMode) {
        store.putString(KEY_THEME_MODE, mode.storageKey)
    }

    companion object {
        private const val KEY_THEME_MODE = "partshift_theme_mode"

        fun create(context: Context): ThemePreferenceStore {
            val prefs = context.applicationContext.getSharedPreferences("partshift_ui_prefs", Context.MODE_PRIVATE)
            return ThemePreferenceStore(SharedPrefsKeyValueStore(prefs))
        }
    }
}

class PushTokenProvider(private val store: KeyValueStore) {
    data class TokenResolution(val token: String, val isLiveFcmToken: Boolean)

    fun onNewFcmToken(token: String) {
        val clean = token.trim()
        if (clean.isNotEmpty()) {
            store.putString(KEY_LIVE_FCM_TOKEN, clean)
        }
    }

    fun getOrCreateToken(): TokenResolution {
        val live = store.getString(KEY_LIVE_FCM_TOKEN)?.trim().orEmpty()
        if (live.isNotEmpty()) {
            return TokenResolution(token = live, isLiveFcmToken = true)
        }
        var installId = store.getString(KEY_INSTALL_ID)?.trim().orEmpty()
        if (installId.isEmpty()) {
            installId = UUID.randomUUID().toString()
            store.putString(KEY_INSTALL_ID, installId)
        }
        return TokenResolution(token = "android-install-$installId", isLiveFcmToken = false)
    }

    fun shouldSync(token: String, role: String): Boolean =
        store.getString(KEY_LAST_SYNCED_TOKEN) != token || store.getString(KEY_LAST_SYNCED_ROLE) != role

    fun markSynced(token: String, role: String) {
        store.putString(KEY_LAST_SYNCED_TOKEN, token)
        store.putString(KEY_LAST_SYNCED_ROLE, role)
    }

    companion object {
        private const val KEY_LIVE_FCM_TOKEN = "partshift_live_fcm_token"
        private const val KEY_INSTALL_ID = "partshift_push_install_id"
        private const val KEY_LAST_SYNCED_TOKEN = "partshift_last_synced_push_token"
        private const val KEY_LAST_SYNCED_ROLE = "partshift_last_synced_push_role"

        fun create(context: Context): PushTokenProvider {
            val prefs = context.applicationContext.getSharedPreferences("partshift_push_prefs", Context.MODE_PRIVATE)
            return PushTokenProvider(SharedPrefsKeyValueStore(prefs))
        }
    }
}

enum class OrderMode {
    SANDBOX,
    LIVE,
    UNKNOWN;

    companion object {
        fun fromWire(raw: String?): OrderMode = when (raw?.lowercase(Locale.ROOT)?.trim()) {
            "sandbox" -> SANDBOX
            "live" -> LIVE
            else -> UNKNOWN
        }
    }
}

sealed class PaymentDisplayState {
    data object PaymentPending : PaymentDisplayState()
    data class PaymentFailed(val reason: String?) : PaymentDisplayState()
    data object CapturedProcessingTransfer : PaymentDisplayState()
    data class FailedTransfer(val transferId: String?, val reason: String?) : PaymentDisplayState()
    data class ConfirmedPayout(val utr: String) : PaymentDisplayState()
}

object CheckoutStateMapper {
    fun canUseSandboxAutoSign(orderMode: OrderMode, isDebugBuild: Boolean): Boolean =
        isDebugBuild && orderMode == OrderMode.SANDBOX

    fun mapTransferState(
        paymentStatus: String?,
        transferStatus: String?,
        utr: String?,
        failureReason: String?,
        transferId: String? = null,
    ): PaymentDisplayState {
        val payStat = paymentStatus?.uppercase(Locale.ROOT)?.trim()
        if (payStat == "FAILED") {
            return PaymentDisplayState.PaymentFailed(failureReason)
        }
        val trfStat = transferStatus?.uppercase(Locale.ROOT)?.trim()
        return when {
            trfStat == "PROCESSED" && !utr.isNullOrBlank() -> PaymentDisplayState.ConfirmedPayout(utr)
            trfStat == "FAILED" || trfStat == "REVERSED" -> PaymentDisplayState.FailedTransfer(transferId, failureReason)
            payStat == "SETTLED" || trfStat == "PENDING" -> PaymentDisplayState.CapturedProcessingTransfer
            else -> PaymentDisplayState.PaymentPending
        }
    }

    fun formatDisplayState(state: PaymentDisplayState): String = when (state) {
        is PaymentDisplayState.ConfirmedPayout -> "Confirmed Payout · UTR: ${state.utr}"
        is PaymentDisplayState.FailedTransfer ->
            "Transfer Failed${state.reason?.takeIf { it.isNotBlank() }?.let { " — $it" } ?: " — Update UPI / Retry"}"
        is PaymentDisplayState.CapturedProcessingTransfer -> "Funds Captured · Processing Transfer"
        is PaymentDisplayState.PaymentFailed ->
            "Payment Failed — Retry Checkout${state.reason?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: ""}"
        is PaymentDisplayState.PaymentPending -> "Payment Pending"
    }

    fun formatWorkerTransferLabel(transfer: PayoutTransferDto): String {
        val state = mapTransferState(
            paymentStatus = "SETTLED",
            transferStatus = transfer.status,
            utr = transfer.utr,
            failureReason = transfer.failureReason,
            transferId = transfer.id,
        )
        return formatDisplayState(state)
    }

    fun formatPaymentStatusLabel(payment: SettlePaymentDto): String {
        val payStat = payment.status.uppercase(Locale.ROOT).trim()
        return when (payStat) {
            "SETTLED" -> "Invoice ${payment.invoiceNumber} · Settled ₹${payment.totalPaidAmount}"
            "FAILED" -> formatDisplayState(PaymentDisplayState.PaymentFailed(payment.failureReason))
            "PROCESSING" -> "Funds Captured · Processing Transfer"
            else -> "Payment Pending"
        }
    }
}

object ShiftCapacityHelper {
    fun remainingSpots(requiredHeadcount: Int, filledHeadcount: Int, serverRemainingSpots: Int? = null): Int =
        (serverRemainingSpots ?: (requiredHeadcount - filledHeadcount)).coerceAtLeast(0)

    fun isFull(requiredHeadcount: Int, filledHeadcount: Int, serverRemainingSpots: Int? = null): Boolean =
        remainingSpots(requiredHeadcount, filledHeadcount, serverRemainingSpots) == 0

    fun spotsLabel(requiredHeadcount: Int, filledHeadcount: Int, serverRemainingSpots: Int? = null): String {
        val req = requiredHeadcount.coerceAtLeast(1)
        val rem = remainingSpots(req, filledHeadcount, serverRemainingSpots)
        return if (rem == 0) "Shift Full ($filledHeadcount/$req)"
        else "$rem of $req spots left"
    }
}

data class FormattedShiftWindow(
    val dateLabel: String,
    val timeRangeLabel: String,
    val isOvernight: Boolean,
    val timezoneId: String,
)

object ShiftTimeFormatter {
    private val dateFmt = DateTimeFormatter.ofPattern("EEE, dd MMM", Locale.ENGLISH)
    private val timeFmt = DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH)

    fun resolveZone(timezone: String?): ZoneId {
        val candidate = timezone?.trim().orEmpty()
        if (candidate.isNotEmpty()) {
            runCatching { return ZoneId.of(candidate) }
        }
        return ZoneId.of("Asia/Kolkata")
    }

    fun formatWindow(startAtIso: String, endAtIso: String, timezone: String?): FormattedShiftWindow {
        val zone = resolveZone(timezone)
        return try {
            val start = ZonedDateTime.ofInstant(Instant.parse(startAtIso), zone)
            val end = ZonedDateTime.ofInstant(Instant.parse(endAtIso), zone)
            val overnight = end.toLocalDate().isAfter(start.toLocalDate())
            val dateStr = dateFmt.format(start)
            val timeRange = buildString {
                append(timeFmt.format(start))
                append(" – ")
                append(timeFmt.format(end))
                if (overnight) append(" (+1 day)")
            }
            FormattedShiftWindow(dateStr, timeRange, overnight, zone.id)
        } catch (_: Exception) {
            FormattedShiftWindow(startAtIso.take(10), "${startAtIso.take(16)} – ${endAtIso.take(16)}", false, zone.id)
        }
    }
}

data class DeletionBlocker(
    val type: String,
    val id: String,
    val detail: String,
)

sealed class ApiFailure(val userMessage: String) {
    data class ExpiredSession(val detail: String) : ApiFailure(detail)
    data class AccessDenied(val detail: String) : ApiFailure(detail)
    data class Conflict(
        val detail: String,
        val code: String? = null,
        val blockers: List<DeletionBlocker> = emptyList(),
    ) : ApiFailure(detail)
    data class RateLimited(val retryAfterSeconds: Int?, val detail: String) : ApiFailure(detail)
    data class ProviderUnavailable(val detail: String) : ApiFailure(detail)
    data class NetworkOffline(val detail: String) : ApiFailure(detail)
    data class Generic(val statusCode: Int?, val detail: String) : ApiFailure(detail)
}

object ApiErrorMapper {
    private val gson = Gson()

    fun fromHttp(statusCode: Int, rawErrorBody: String?): ApiFailure {
        var message: String? = null
        var code: String? = null
        var retryAfter: Int? = null
        val blockers = mutableListOf<DeletionBlocker>()
        if (!rawErrorBody.isNullOrBlank()) {
            runCatching {
                val obj = gson.fromJson(rawErrorBody, JsonObject::class.java)
                if (obj.has("message") && !obj.get("message").isJsonNull) {
                    val el = obj.get("message")
                    message = if (el.isJsonArray) el.asJsonArray.joinToString("; ") { it.asString } else el.asString
                }
                if (obj.has("code") && !obj.get("code").isJsonNull) {
                    code = obj.get("code").asString
                }
                if (obj.has("retryAfterSeconds") && !obj.get("retryAfterSeconds").isJsonNull) {
                    retryAfter = obj.get("retryAfterSeconds").asInt
                }
                if (obj.has("blockers") && obj.get("blockers").isJsonArray) {
                    obj.getAsJsonArray("blockers").forEach { item ->
                        if (item.isJsonObject) {
                            val b = item.asJsonObject
                            val type = b.get("type")?.takeIf { !it.isJsonNull }?.asString.orEmpty()
                            val id = b.get("id")?.takeIf { !it.isJsonNull }?.asString.orEmpty()
                            val detail = b.get("detail")?.takeIf { !it.isJsonNull }?.asString.orEmpty()
                            if (detail.isNotBlank()) {
                                blockers.add(DeletionBlocker(type = type, id = id, detail = detail))
                            }
                        }
                    }
                }
            }
        }
        return when (statusCode) {
            401 -> ApiFailure.ExpiredSession(message ?: "Your session expired. Please sign in again.")
            403 -> ApiFailure.AccessDenied(message ?: "Access denied for your current role or verification status.")
            409 -> ApiFailure.Conflict(
                detail = message ?: "This action conflicts with the current server state.",
                code = code,
                blockers = blockers,
            )
            429 -> ApiFailure.RateLimited(
                retryAfter,
                message ?: "Too many attempts. Please wait ${retryAfter ?: 30}s before trying again.",
            )
            503 -> ApiFailure.ProviderUnavailable(
                if (code == "OTP_PROVIDER_UNAVAILABLE")
                    "OTP delivery service is temporarily unavailable. Please retry in a moment or contact support@partshift.in."
                else message ?: "Service temporarily unavailable. Please retry shortly.",
            )
            else -> ApiFailure.Generic(statusCode, message ?: "Request failed ($statusCode)")
        }
    }

    fun fromThrowable(t: Throwable): ApiFailure = when (t) {
        is HttpException -> {
            val body = runCatching { t.response()?.errorBody()?.string() }.getOrNull()
            fromHttp(t.code(), body)
        }
        is IOException -> ApiFailure.NetworkOffline("You appear to be offline or the server is unreachable. Check your connection and retry.")
        else -> ApiFailure.Generic(null, t.message ?: "Unexpected error")
    }
}
