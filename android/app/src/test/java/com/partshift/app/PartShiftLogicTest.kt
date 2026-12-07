package com.partshift.app

import com.partshift.app.data.*
import com.partshift.app.location.LocationPolicy
import com.partshift.app.location.LocationResult
import org.junit.Assert.*
import org.junit.Test

class PartShiftLogicTest {

    private class FakeKeyValueStore : KeyValueStore {
        private val map = mutableMapOf<String, String>()
        override fun getString(key: String): String? = map[key]
        override fun putString(key: String, value: String) {
            map[key] = value
        }
    }

    @Test
    fun locationPolicy_blocksAttendanceWhenDeniedUnavailableOrMock_andFallsBackToCityForFeed() {
        val denied = LocationResult.PermissionDenied
        assertFalse(LocationPolicy.canUseForAttendance(denied))
        assertTrue(LocationPolicy.attendanceBlockedMessage(denied).contains("Location permission is required"))

        val feedFromDenied = LocationPolicy.resolveFeedCoordinates(denied, 19.0760, 72.8777, "Mumbai")
        assertTrue(feedFromDenied.usingCityFallback)
        assertEquals(19.0760, feedFromDenied.lat, 0.0001)
        assertEquals(72.8777, feedFromDenied.lng, 0.0001)
        assertTrue(feedFromDenied.statusNote!!.contains("Mumbai"))

        val unavailable = LocationResult.Unavailable("No GPS fix")
        assertFalse(LocationPolicy.canUseForAttendance(unavailable))
        assertTrue(LocationPolicy.attendanceBlockedMessage(unavailable).contains("No GPS fix"))

        val mockLoc = LocationResult.Success(12.9352, 77.6245, isMock = true)
        assertFalse(LocationPolicy.canUseForAttendance(mockLoc))
        assertTrue(LocationPolicy.attendanceBlockedMessage(mockLoc).contains("Mock GPS"))

        val liveLoc = LocationResult.Success(12.9716, 77.5946, isMock = false)
        assertTrue(LocationPolicy.canUseForAttendance(liveLoc))
        val feedLive = LocationPolicy.resolveFeedCoordinates(liveLoc, 19.0760, 72.8777, "Mumbai")
        assertFalse(feedLive.usingCityFallback)
        assertEquals(12.9716, feedLive.lat, 0.0001)
    }

    @Test
    fun checkoutStateMapper_gatesSandboxAndDistinguishesTransferUtrStates() {
        assertTrue(CheckoutStateMapper.canUseSandboxAutoSign(OrderMode.SANDBOX, isDebugBuild = true))
        assertFalse(CheckoutStateMapper.canUseSandboxAutoSign(OrderMode.SANDBOX, isDebugBuild = false))
        assertFalse(CheckoutStateMapper.canUseSandboxAutoSign(OrderMode.LIVE, isDebugBuild = true))
        assertFalse(CheckoutStateMapper.canUseSandboxAutoSign(OrderMode.LIVE, isDebugBuild = false))
        assertFalse(CheckoutStateMapper.canUseSandboxAutoSign(OrderMode.UNKNOWN, isDebugBuild = true))

        // Settled payment with PENDING transfer must hide UTR
        val pendingState = CheckoutStateMapper.mapTransferState("SETTLED", "PENDING", "UTR123", null)
        assertTrue(pendingState is PaymentDisplayState.CapturedProcessingTransfer)
        assertEquals("Funds Captured · Processing Transfer", CheckoutStateMapper.formatDisplayState(pendingState))

        // PROCESSED transfer without UTR must not report ConfirmedPayout
        val processedNoUtr = CheckoutStateMapper.mapTransferState("SETTLED", "PROCESSED", null, null)
        assertTrue(processedNoUtr is PaymentDisplayState.CapturedProcessingTransfer)

        // PROCESSED transfer with non-null UTR shows ConfirmedPayout
        val confirmed = CheckoutStateMapper.mapTransferState("SETTLED", "PROCESSED", "UTR998877", null)
        assertTrue(confirmed is PaymentDisplayState.ConfirmedPayout)
        assertEquals("UTR998877", (confirmed as PaymentDisplayState.ConfirmedPayout).utr)
        assertEquals("Confirmed Payout · UTR: UTR998877", CheckoutStateMapper.formatDisplayState(confirmed))

        // Failed transfer surfaces failure reason and retry state
        val failedTrf = CheckoutStateMapper.mapTransferState("SETTLED", "FAILED", null, "Invalid UPI VPA", "trf_1")
        assertTrue(failedTrf is PaymentDisplayState.FailedTransfer)
        assertEquals("Invalid UPI VPA", (failedTrf as PaymentDisplayState.FailedTransfer).reason)
        assertEquals("trf_1", failedTrf.transferId)
        assertEquals("Transfer Failed — Invalid UPI VPA", CheckoutStateMapper.formatDisplayState(failedTrf))

        // Pending payment & failed payment labels
        val pendingPay = CheckoutStateMapper.mapTransferState("PENDING", null, null, null)
        assertTrue(pendingPay is PaymentDisplayState.PaymentPending)
        assertEquals("Payment Pending", CheckoutStateMapper.formatDisplayState(pendingPay))

        val failedPay = CheckoutStateMapper.mapTransferState("FAILED", null, null, "Card declined")
        assertTrue(failedPay is PaymentDisplayState.PaymentFailed)
        assertEquals("Payment Failed — Retry Checkout (Card declined)", CheckoutStateMapper.formatDisplayState(failedPay))

        assertEquals(
            "Payment Pending",
            CheckoutStateMapper.formatPaymentStatusLabel(
                SettlePaymentDto("p1", "INV-1", "ord_1", 500.0, "PENDING", null),
            ),
        )
        assertEquals(
            "Payment Failed — Retry Checkout (Insufficient funds)",
            CheckoutStateMapper.formatPaymentStatusLabel(
                SettlePaymentDto("p2", "INV-2", "ord_2", 500.0, "FAILED", "Insufficient funds"),
            ),
        )
    }

    @Test
    fun themePreferenceStore_persistsAndRestoresModes() {
        val store = ThemePreferenceStore(FakeKeyValueStore())
        assertEquals(ThemeMode.SYSTEM, store.load())

        store.save(ThemeMode.DARK)
        assertEquals(ThemeMode.DARK, store.load())

        store.save(ThemeMode.LIGHT)
        assertEquals(ThemeMode.LIGHT, store.load())

        store.save(ThemeMode.SYSTEM)
        assertEquals(ThemeMode.SYSTEM, store.load())
    }

    @Test
    fun shiftTimeFormatter_formatsInShiftTimezoneAndDetectsOvernight() {
        // 2026-12-06T16:30:00Z = 10:00 PM IST; 2026-12-07T00:30:00Z = 6:00 AM IST (+1 day)
        val overnight = ShiftTimeFormatter.formatWindow(
            startAtIso = "2026-12-06T16:30:00Z",
            endAtIso = "2026-12-07T00:30:00Z",
            timezone = "Asia/Kolkata",
        )
        assertTrue(overnight.isOvernight)
        assertEquals("Asia/Kolkata", overnight.timezoneId)
        assertTrue(overnight.timeRangeLabel.contains("10:00 PM"))
        assertTrue(overnight.timeRangeLabel.contains("6:00 AM"))
        assertTrue(overnight.timeRangeLabel.contains("(+1 day)"))

        // Fallback to Asia/Kolkata when timezone is null or invalid
        val sameDay = ShiftTimeFormatter.formatWindow(
            startAtIso = "2026-12-06T04:30:00Z", // 10:00 AM IST
            endAtIso = "2026-12-06T10:30:00Z",   // 4:00 PM IST
            timezone = "Invalid/Zone",
        )
        assertFalse(sameDay.isOvernight)
        assertEquals("Asia/Kolkata", sameDay.timezoneId)
        assertTrue(sameDay.timeRangeLabel.contains("10:00 AM"))
        assertTrue(sameDay.timeRangeLabel.contains("4:00 PM"))
    }

    @Test
    fun shiftCapacityHelper_computesRemainingSpotsAndFullState() {
        assertEquals(3, ShiftCapacityHelper.remainingSpots(5, 2))
        assertEquals(0, ShiftCapacityHelper.remainingSpots(2, 5))
        assertEquals(1, ShiftCapacityHelper.remainingSpots(5, 2, serverRemainingSpots = 1))
        assertFalse(ShiftCapacityHelper.isFull(5, 2))
        assertTrue(ShiftCapacityHelper.isFull(5, 2, serverRemainingSpots = 0))
        assertTrue(ShiftCapacityHelper.isFull(3, 3))
        assertEquals("3 of 5 spots left", ShiftCapacityHelper.spotsLabel(5, 2))
        assertEquals("1 of 5 spots left", ShiftCapacityHelper.spotsLabel(5, 2, serverRemainingSpots = 1))
        assertEquals("Shift Full (3/3)", ShiftCapacityHelper.spotsLabel(3, 3))
    }

    @Test
    fun apiErrorMapper_mapsHttpStatusAndProviderUnavailable() {
        val f401 = ApiErrorMapper.fromHttp(401, """{"message":"Token revoked"}""")
        assertTrue(f401 is ApiFailure.ExpiredSession)

        val f403 = ApiErrorMapper.fromHttp(403, """{"message":"Business KYC required"}""")
        assertTrue(f403 is ApiFailure.AccessDenied)

        val f409 = ApiErrorMapper.fromHttp(
            409,
            """{"code":"BLOCKED_PENDING_SETTLEMENT","message":"Active shifts remain","blockers":[{"type":"WORKER_ACTIVE_SHIFT","id":"sh_1","detail":"Barista Event (CONFIRMED)"},{"type":"WORKER_PENDING_PAYOUT","id":"trf_1","detail":"Pending payout transfer of ₹900"}]}""",
        )
        assertTrue(f409 is ApiFailure.Conflict)
        val conflict = f409 as ApiFailure.Conflict
        assertEquals("BLOCKED_PENDING_SETTLEMENT", conflict.code)
        assertEquals(2, conflict.blockers.size)
        assertEquals("WORKER_ACTIVE_SHIFT", conflict.blockers[0].type)
        assertEquals("Barista Event (CONFIRMED)", conflict.blockers[0].detail)
        assertEquals("Pending payout transfer of ₹900", conflict.blockers[1].detail)

        val f429 = ApiErrorMapper.fromHttp(429, """{"message":"Cooldown active","retryAfterSeconds":25}""")
        assertTrue(f429 is ApiFailure.RateLimited)
        assertEquals(25, (f429 as ApiFailure.RateLimited).retryAfterSeconds)

        val f503 = ApiErrorMapper.fromHttp(503, """{"code":"OTP_PROVIDER_UNAVAILABLE"}""")
        assertTrue(f503 is ApiFailure.ProviderUnavailable)
        assertTrue(f503.userMessage.contains("support@partshift.in"))
    }

    @Test
    fun pushTokenProvider_persistsInstallTokenAndPrefersLiveFcmToken() {
        val provider = PushTokenProvider(FakeKeyValueStore())
        val first = provider.getOrCreateToken()
        assertFalse(first.isLiveFcmToken)
        assertTrue(first.token.startsWith("android-install-"))
        assertEquals(first.token, provider.getOrCreateToken().token)
        assertTrue(provider.shouldSync(first.token, "WORKER"))
        provider.markSynced(first.token, "WORKER")
        assertFalse(provider.shouldSync(first.token, "WORKER"))
        assertTrue(provider.shouldSync(first.token, "BUSINESS"))

        provider.onNewFcmToken("fcm_live_abc123")
        val second = provider.getOrCreateToken()
        assertTrue(second.isLiveFcmToken)
        assertEquals("fcm_live_abc123", second.token)
        assertTrue(provider.shouldSync(second.token, "WORKER"))
    }

    @Test
    fun qrCodeMatrix_generatesValidFinderAndTimingModulesForAttendancePayload() {
        val payload = """{"shiftId":"shift_1234567890","venueId":"venue_abcdefghij","bucket":29945340,"sig":"0123456789abcdef01234567"}"""
        val grid = QrCodeMatrix.encode(payload)
        val n = grid.size
        assertTrue(n >= 21)
        assertEquals(n, grid[0].size)

        // Top-left 7x7 finder outer border is dark
        for (i in 0..6) {
            assertTrue(grid[0][i])
            assertTrue(grid[6][i])
            assertTrue(grid[i][0])
            assertTrue(grid[i][6])
        }
        // Top-left 3x3 finder core is dark
        for (r in 2..4) for (c in 2..4) assertTrue(grid[r][c])
        // Separator around top-left finder is light
        for (i in 0..7) {
            assertFalse(grid[7][i])
            assertFalse(grid[i][7])
        }
        // Top-right and bottom-left finder corners are dark
        assertTrue(grid[0][n - 1])
        assertTrue(grid[n - 1][0])
        // Timing pattern alternates starting dark at (6, 8)
        assertTrue(grid[6][8])
        assertFalse(grid[6][9])
    }
}
