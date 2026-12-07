package com.partshift.app.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.partshift.app.BuildConfig
import com.partshift.app.data.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BusinessPortal(
    activeTab: Int,
    refreshSignal: Int,
    themeMode: ThemeMode,
    onThemeChange: (ThemeMode) -> Unit,
    onStatusBanner: (String) -> Unit,
    onSessionInvalid: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    var bizMe by remember { mutableStateOf<BusinessMeDto?>(null) }
    var bizMeError by remember { mutableStateOf<String?>(null) }
    var venues by remember { mutableStateOf<List<VenueDto>>(emptyList()) }
    var venuesError by remember { mutableStateOf<String?>(null) }
    var categories by remember { mutableStateOf<List<CategoryDto>>(emptyList()) }
    var catalogError by remember { mutableStateOf<String?>(null) }
    var shifts by remember { mutableStateOf<List<ShiftDto>>(emptyList()) }
    var rosterLoading by remember { mutableStateOf(true) }
    var rosterError by remember { mutableStateOf<String?>(null) }
    var notifications by remember { mutableStateOf<List<NotificationDto>>(emptyList()) }
    var unreadCount by remember { mutableIntStateOf(0) }
    var notificationsError by remember { mutableStateOf<String?>(null) }
    var showNotificationsSheet by remember { mutableStateOf(false) }
    var pushRegisteredNote by remember { mutableStateOf<String?>(null) }
    var pushBusy by remember { mutableStateOf(false) }

    // Attendance Kiosk live 60s countdown + auto-refresh (PS-20)
    var managerToken by remember { mutableStateOf<TokenRes?>(null) }
    var kioskRemainingSec by remember { mutableIntStateOf(0) }
    var activeKioskShiftId by remember { mutableStateOf<String?>(null) }
    var kioskRefreshing by remember { mutableStateOf(false) }
    var lastAutoRefreshedPayload by remember { mutableStateOf<String?>(null) }

    // Checkout modal state (PS-03 & PS-20)
    var checkoutTargetShift by remember { mutableStateOf<ShiftDto?>(null) }
    var checkoutOrderRes by remember { mutableStateOf<CheckoutOrderRes?>(null) }
    var checkoutBusy by remember { mutableStateOf(false) }
    var checkoutStatusNote by remember { mutableStateOf<String?>(null) }
    var checkoutRefreshingStatus by remember { mutableStateOf(false) }
    var razorpayPaymentIdInput by remember { mutableStateOf("") }
    var razorpaySignatureInput by remember { mutableStateOf("") }
    var shiftPaymentStatusMap by remember { mutableStateOf<Map<String, PaymentStatusRes>>(emptyMap()) }
    var paymentStatusErrors by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var busyActionKey by remember { mutableStateOf<String?>(null) }

    // Post Shift form state (PS-06 & PS-20)
    var selectedVenueId by remember { mutableStateOf<String?>(null) }
    var selectedCategoryId by remember { mutableStateOf<String?>(null) }
    var titleInput by remember { mutableStateOf("") }
    var roleInput by remember { mutableStateOf("") }
    var descInput by remember { mutableStateOf("") }
    var dressInput by remember { mutableStateOf("Smart Casual / Black Trousers & White Shirt") }
    var dateInput by remember { mutableStateOf(LocalDate.now().plusDays(1).toString()) }
    var startTimeInput by remember { mutableStateOf("18:00") }
    var endTimeInput by remember { mutableStateOf("23:00") }
    var timezoneInput by remember { mutableStateOf("Asia/Kolkata") }
    var headcountInput by remember { mutableStateOf("2") }
    var payTypeInput by remember { mutableStateOf("HOURLY") }
    var payRateInput by remember { mutableStateOf("220") }
    var instantBookInput by remember { mutableStateOf(true) }
    var postBusy by remember { mutableStateOf(false) }
    var postResultBanner by remember { mutableStateOf<String?>(null) }
    var pendingShiftReview by remember { mutableStateOf<CreateShiftReq?>(null) }

    fun handleFailure(t: Throwable): String {
        val fail = ApiErrorMapper.fromThrowable(t)
        if (fail is ApiFailure.ExpiredSession) {
            SessionStore.expireWithMessage(fail.userMessage)
            onSessionInvalid()
        }
        return fail.userMessage
    }

    suspend fun loadBizMe() {
        bizMeError = null
        try {
            bizMe = ApiClient.api.getBusinessMe()
        } catch (t: Throwable) {
            bizMeError = handleFailure(t)
        }
    }

    suspend fun loadVenues() {
        venuesError = null
        try {
            val v = ApiClient.api.getBusinessVenues()
            venues = v
            if (selectedVenueId == null) selectedVenueId = v.firstOrNull()?.id
        } catch (t: Throwable) {
            venuesError = handleFailure(t)
        }
    }

    suspend fun loadCatalog() {
        catalogError = null
        try {
            val cat = ApiClient.api.getCatalog()
            categories = cat.categories
            if (selectedCategoryId == null) selectedCategoryId = cat.categories.firstOrNull()?.id
        } catch (t: Throwable) {
            catalogError = handleFailure(t)
        }
    }

    suspend fun loadNotifications() {
        notificationsError = null
        try {
            val res = ApiClient.api.getNotifications()
            notifications = res.notifications
            unreadCount = res.unreadCount
        } catch (t: Throwable) {
            notificationsError = handleFailure(t)
        }
    }

    suspend fun loadShiftPaymentStatus(shiftId: String) {
        paymentStatusErrors = paymentStatusErrors - shiftId
        try {
            val st = ApiClient.api.getShiftPaymentStatus(shiftId)
            shiftPaymentStatusMap = shiftPaymentStatusMap + (shiftId to st)
        } catch (t: Throwable) {
            paymentStatusErrors = paymentStatusErrors + (shiftId to handleFailure(t))
        }
    }

    suspend fun refreshBusinessData() {
        rosterLoading = true
        rosterError = null
        try {
            val loadedShifts = ApiClient.api.getBusinessShifts()
            shifts = loadedShifts
            loadBizMe()
            loadVenues()
            loadCatalog()
            loadNotifications()
            val statusEntries = mutableMapOf<String, PaymentStatusRes>()
            val statusErrEntries = mutableMapOf<String, String>()
            loadedShifts.forEach { sh ->
                try {
                    statusEntries[sh.id] = ApiClient.api.getShiftPaymentStatus(sh.id)
                } catch (t: Throwable) {
                    statusErrEntries[sh.id] = handleFailure(t)
                }
            }
            shiftPaymentStatusMap = statusEntries
            paymentStatusErrors = statusErrEntries
        } catch (t: Throwable) {
            rosterError = handleFailure(t)
        } finally {
            rosterLoading = false
        }
    }

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        scope.launch {
            if (granted) {
                runCatching {
                    val resolved = syncPushTokenForRole(context, SessionStore.role, force = true)
                    pushRegisteredNote = resolved?.let { formatPushSyncNote(it) }
                        ?: "Notifications enabled and device registered."
                }.onFailure {
                    pushRegisteredNote = "Notifications enabled locally; push sync will retry."
                }
            } else {
                pushRegisteredNote = "Notification permission denied. In-app alerts remain active."
            }
        }
    }

    LaunchedEffect(refreshSignal) {
        refreshBusinessData()
    }

    // Live Kiosk 60s countdown + automatic refresh before expiry (PS-20)
    LaunchedEffect(managerToken) {
        val tok = managerToken ?: return@LaunchedEffect
        kioskRemainingSec = tok.expiresInSeconds.coerceAtLeast(1)
        while (kioskRemainingSec > 0 && activeKioskShiftId == tok.shiftId) {
            if (kioskRemainingSec <= 2 && lastAutoRefreshedPayload != tok.qrPayload && !kioskRefreshing) {
                lastAutoRefreshedPayload = tok.qrPayload
                kioskRefreshing = true
                runCatching { ApiClient.api.getManagerToken(tok.shiftId) }
                    .onSuccess { refreshed ->
                        managerToken = refreshed
                        kioskRemainingSec = refreshed.expiresInSeconds.coerceAtLeast(1)
                    }
                kioskRefreshing = false
            }
            delay(1000)
            kioskRemainingSec = (kioskRemainingSec - 1).coerceAtLeast(0)
        }
    }

    if (showNotificationsSheet) {
        ModalBottomSheet(onDismissRequest = { showNotificationsSheet = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "Business Alerts ($unreadCount unread)",
                        style = MaterialTheme.typography.titleLarge,
                        modifier = Modifier.semantics { heading() },
                    )
                    TextButton(
                        onClick = { scope.launch { loadNotifications() } },
                        modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                    ) { Text("Refresh") }
                }
                notificationsError?.let { err ->
                    SectionErrorCard(message = err, onRetry = { scope.launch { loadNotifications() } })
                }
                if (notifications.isEmpty() && notificationsError == null) {
                    Text(
                        "No notifications yet. Applicant activity, shift approvals, and settlement updates appear here.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    notifications.take(20).forEach { n ->
                        OutlinedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp), border = StitchTokens.cardBorder()) {
                            Row(
                                Modifier.padding(12.dp).fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(n.title, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                                    Text(n.body, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                if (n.readAt == null) {
                                    TextButton(
                                        enabled = busyActionKey != "read-${n.id}",
                                        onClick = {
                                            busyActionKey = "read-${n.id}"
                                            scope.launch {
                                                try {
                                                    ApiClient.api.markNotificationRead(n.id)
                                                    loadNotifications()
                                                } catch (t: Throwable) {
                                                    onStatusBanner(handleFailure(t))
                                                } finally {
                                                    busyActionKey = null
                                                }
                                            }
                                        },
                                        modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                    ) { Text("Read") }
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }

    if (checkoutTargetShift != null && checkoutOrderRes != null) {
        val shift = checkoutTargetShift!!
        val orderRes = checkoutOrderRes!!
        val orderMode = OrderMode.fromWire(orderRes.order.mode)
        val allowSandbox = CheckoutStateMapper.canUseSandboxAutoSign(orderMode, BuildConfig.DEBUG)

        AlertDialog(
            onDismissRequest = {
                if (!checkoutBusy && !checkoutRefreshingStatus) {
                    checkoutTargetShift = null
                    checkoutOrderRes = null
                    checkoutStatusNote = null
                }
            },
            title = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Settlement Checkout")
                    if (allowSandbox) {
                        AssistChip(onClick = {}, label = { Text("Sandbox Test Mode") })
                    }
                }
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Shift: ${shift.title}", style = MaterialTheme.typography.titleSmall)
                    Text("Order ID: ${orderRes.order.gatewayOrderId}", style = MaterialTheme.typography.bodySmall)
                    orderRes.breakdown?.let { b ->
                        Text("Gross Wages: ₹${b.grossWageAmount} (${b.workersCount} workers)", style = MaterialTheme.typography.bodySmall)
                        Text("Platform Fee + GST: ₹${b.platformFeeAmount + b.gstOnFeeAmount}", style = MaterialTheme.typography.bodySmall)
                        Text("Total Payable: ₹${b.totalPaidAmount}", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                    }
                    checkoutStatusNote?.let { note ->
                        Text(
                            note,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (note.contains("Failed", ignoreCase = true)) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                        )
                    }
                    if (!allowSandbox) {
                        Text(
                            "Complete Razorpay payment on hosted checkout, then tap Refresh Payment Status or enter the returned Payment ID and Signature to verify.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        OutlinedButton(
                            onClick = {
                                val webBase = BuildConfig.WEB_BASE_URL.trimEnd('/')
                                openExternalUrl(context, "$webBase/business?checkoutShiftId=${shift.id}&orderId=${orderRes.order.gatewayOrderId}")
                            },
                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                        ) { Text("Open Hosted Checkout") }
                        OutlinedButton(
                            enabled = !checkoutBusy && !checkoutRefreshingStatus,
                            onClick = {
                                checkoutRefreshingStatus = true
                                checkoutStatusNote = null
                                scope.launch {
                                    try {
                                        val st = ApiClient.api.getShiftPaymentStatus(shift.id)
                                        shiftPaymentStatusMap = shiftPaymentStatusMap + (shift.id to st)
                                        paymentStatusErrors = paymentStatusErrors - shift.id
                                        val resolved = st.resolvedPayment
                                        if (resolved?.status.equals("SETTLED", ignoreCase = true)) {
                                            onStatusBanner("Payment captured: ₹${resolved!!.totalPaidAmount} (${resolved.invoiceNumber})")
                                            checkoutTargetShift = null
                                            checkoutOrderRes = null
                                            checkoutStatusNote = null
                                            razorpayPaymentIdInput = ""
                                            razorpaySignatureInput = ""
                                            refreshBusinessData()
                                        } else if (resolved != null) {
                                            checkoutStatusNote = CheckoutStateMapper.formatPaymentStatusLabel(resolved)
                                        } else {
                                            checkoutStatusNote = "Payment Pending — complete checkout on web or verify below."
                                        }
                                    } catch (t: Throwable) {
                                        checkoutStatusNote = handleFailure(t)
                                    } finally {
                                        checkoutRefreshingStatus = false
                                    }
                                }
                            },
                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                        ) { Text(if (checkoutRefreshingStatus) "Refreshing Status..." else "Refresh Payment Status") }
                        OutlinedTextField(
                            value = razorpayPaymentIdInput,
                            onValueChange = { razorpayPaymentIdInput = it },
                            label = { Text("razorpay_payment_id (optional manual verify)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        OutlinedTextField(
                            value = razorpaySignatureInput,
                            onValueChange = { razorpaySignatureInput = it },
                            label = { Text("razorpay_signature (optional manual verify)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    enabled = !checkoutBusy && !checkoutRefreshingStatus && (allowSandbox || (razorpayPaymentIdInput.isNotBlank() && razorpaySignatureInput.isNotBlank())),
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                    onClick = {
                        checkoutBusy = true
                        scope.launch {
                            try {
                                val req = if (allowSandbox) {
                                    VerifyCheckoutReq(
                                        razorpay_order_id = orderRes.order.gatewayOrderId,
                                        sandboxAutoSign = true,
                                    )
                                } else {
                                    VerifyCheckoutReq(
                                        razorpay_order_id = orderRes.order.gatewayOrderId,
                                        razorpay_payment_id = razorpayPaymentIdInput.trim(),
                                        razorpay_signature = razorpaySignatureInput.trim(),
                                        sandboxAutoSign = null,
                                    )
                                }
                                val verified = ApiClient.api.verifyCheckout(
                                    shift.id,
                                    "and-verify-${orderRes.order.gatewayOrderId}",
                                    req,
                                )
                                onStatusBanner("Payment captured: ₹${verified.payment.totalPaidAmount} (${verified.payment.invoiceNumber})")
                                checkoutTargetShift = null
                                checkoutOrderRes = null
                                checkoutStatusNote = null
                                razorpayPaymentIdInput = ""
                                razorpaySignatureInput = ""
                                refreshBusinessData()
                            } catch (t: Throwable) {
                                onStatusBanner(handleFailure(t))
                            } finally {
                                checkoutBusy = false
                            }
                        }
                    },
                ) {
                    Text(
                        when {
                            checkoutBusy -> "Verifying..."
                            allowSandbox -> "Confirm Sandbox Payment"
                            else -> "Verify Live Payment"
                        },
                    )
                }
            },
            dismissButton = {
                TextButton(
                    enabled = !checkoutBusy && !checkoutRefreshingStatus,
                    onClick = { checkoutTargetShift = null; checkoutOrderRes = null; checkoutStatusNote = null },
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                ) { Text("Cancel") }
            },
        )
    }

    when (activeTab) {
        // Tab 0: Live Roster, Kiosk, Applicant Queue, Checkout
        0 -> {
            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "Live Roster & Attendance Kiosk",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f).semantics { heading() },
                    )
                    OutlinedButton(
                        onClick = { showNotificationsSheet = true },
                        modifier = Modifier
                            .defaultMinSize(minHeight = 48.dp)
                            .semantics { contentDescription = "Open business alerts ($unreadCount unread)" },
                    ) {
                        Icon(Icons.Default.Notifications, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(if (unreadCount > 0) "Alerts ($unreadCount)" else "Alerts")
                    }
                }

                bizMeError?.let { err ->
                    SectionErrorCard(message = err, onRetry = { scope.launch { loadBizMe() } })
                }

                if (bizMe != null && bizMe?.kycStatus != "VERIFIED") {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Business Verification (${bizMe?.kycStatus})", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            Text("Verified GST/business KYC is required before publishing new shifts.", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }

                rosterError?.let { err ->
                    SectionErrorCard(message = err, onRetry = { scope.launch { refreshBusinessData() } })
                }

                managerToken?.let { tok ->
                    val qrMatrix = remember(tok.qrPayload) {
                        runCatching { QrCodeMatrix.encode(tok.qrPayload) }.getOrNull()
                    }
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            Modifier.padding(16.dp).fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text(
                                "Manager Check-In OTP: ${tok.otp}",
                                style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                            )
                            if (qrMatrix != null) {
                                Box(
                                    modifier = Modifier
                                        .background(Color.White, RoundedCornerShape(12.dp))
                                        .padding(14.dp)
                                        .semantics { contentDescription = "Manager check-in QR code" },
                                ) {
                                    Canvas(modifier = Modifier.size(176.dp)) {
                                        val modules = qrMatrix.size
                                        val cellSize = size.width / modules.toFloat()
                                        for (r in 0 until modules) {
                                            for (c in 0 until modules) {
                                                if (qrMatrix[r][c]) {
                                                    drawRect(
                                                        color = Color.Black,
                                                        topLeft = Offset(c * cellSize, r * cellSize),
                                                        size = Size(cellSize + 0.5f, cellSize + 0.5f),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            Text(
                                "Auto-refreshes in ${kioskRemainingSec}s · Geofence ${tok.geofenceRadiusM}m",
                                style = MaterialTheme.typography.bodySmall,
                            )
                            OutlinedButton(
                                enabled = !kioskRefreshing,
                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                onClick = {
                                    kioskRefreshing = true
                                    scope.launch {
                                        try {
                                            val refreshed = ApiClient.api.getManagerToken(tok.shiftId)
                                            lastAutoRefreshedPayload = null
                                            managerToken = refreshed
                                        } catch (t: Throwable) {
                                            onStatusBanner(handleFailure(t))
                                        } finally {
                                            kioskRefreshing = false
                                        }
                                    }
                                },
                            ) { Text(if (kioskRefreshing) "Refreshing..." else "Refresh Code") }
                        }
                    }
                }

                if (rosterLoading && shifts.isEmpty()) {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(2) { SkeletonShiftCard() }
                    }
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        items(shifts, key = { it.id }) { sh ->
                            val win = ShiftTimeFormatter.formatWindow(sh.startAt, sh.endAt, sh.timezone)
                            val payStatus = shiftPaymentStatusMap[sh.id]

                            OutlinedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), border = StitchTokens.cardBorder()) {
                                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        Text(sh.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                        AssistChip(
                                            onClick = {},
                                            label = {
                                                Text(
                                                    when {
                                                        sh.status == "MODERATION_PENDING" && sh.moderationStatus == "UNAVAILABLE_RETRY" -> "Moderation Delayed"
                                                        sh.status == "MODERATION_PENDING" -> "Under Review"
                                                        else -> sh.status
                                                    },
                                                )
                                            },
                                        )
                                    }
                                    Text("${win.dateLabel} · ${win.timeRangeLabel} (${win.timezoneId})", style = MaterialTheme.typography.bodySmall)
                                    Text(
                                        "${sh.filledHeadcount}/${sh.requiredHeadcount} Confirmed · ₹${sh.payRate}/${if (sh.payType == "FIXED") "shift" else "hr"}",
                                        style = MaterialTheme.typography.labelLarge.copy(fontFeatureSettings = "tnum"),
                                    )

                                    if (sh.status == "MODERATION_PENDING" && sh.moderationStatus == "UNAVAILABLE_RETRY") {
                                        OutlinedButton(
                                            enabled = busyActionKey != "mod-${sh.id}",
                                            onClick = {
                                                busyActionKey = "mod-${sh.id}"
                                                scope.launch {
                                                    try {
                                                        val res = ApiClient.api.retryModeration(sh.id)
                                                        onStatusBanner(
                                                            when (res.shift.status) {
                                                                "OPEN" -> "Approved! Shift is now live."
                                                                "BLOCKED" -> "Shift blocked by Trust Layer."
                                                                else -> "Moderation status: ${res.shift.moderationStatus ?: res.shift.status}"
                                                            },
                                                        )
                                                        refreshBusinessData()
                                                    } catch (t: Throwable) {
                                                        onStatusBanner(handleFailure(t))
                                                    } finally {
                                                        busyActionKey = null
                                                    }
                                                }
                                            },
                                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                                        ) { Text(if (busyActionKey == "mod-${sh.id}") "Checking..." else "Retry Moderation Check") }
                                    }

                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Button(
                                            enabled = busyActionKey != "kiosk-${sh.id}",
                                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                            onClick = {
                                                activeKioskShiftId = sh.id
                                                busyActionKey = "kiosk-${sh.id}"
                                                scope.launch {
                                                    try {
                                                        lastAutoRefreshedPayload = null
                                                        managerToken = ApiClient.api.getManagerToken(sh.id)
                                                    } catch (t: Throwable) {
                                                        onStatusBanner(handleFailure(t))
                                                    } finally {
                                                        busyActionKey = null
                                                    }
                                                }
                                            },
                                        ) { Text(if (busyActionKey == "kiosk-${sh.id}") "Loading..." else "Show QR/OTP") }
                                        OutlinedButton(
                                            enabled = busyActionKey != "backup-${sh.id}",
                                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                            onClick = {
                                                busyActionKey = "backup-${sh.id}"
                                                scope.launch {
                                                    try {
                                                        ApiClient.api.requestBackup(sh.id)
                                                        onStatusBanner("Urgent backup alert sent to standby pool!")
                                                    } catch (t: Throwable) {
                                                        onStatusBanner(handleFailure(t))
                                                    } finally {
                                                        busyActionKey = null
                                                    }
                                                }
                                            },
                                        ) { Text("Request Backup") }
                                    }

                                    // Applicant Queue (PS-20 & PS-09)
                                    val apps = sh.applications.orEmpty()
                                    if (apps.isNotEmpty()) {
                                        HorizontalDivider()
                                        Text("Applicant Queue (${apps.size})", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                                        apps.forEach { app ->
                                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                                    Text(
                                                        "${app.worker?.fullName ?: "Worker"} · ${app.status}",
                                                        style = MaterialTheme.typography.bodySmall,
                                                        fontWeight = FontWeight.SemiBold,
                                                    )
                                                    Text(
                                                        "Score ${app.worker?.reliabilityScore?.toInt() ?: 85}",
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                    )
                                                }
                                                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                    val appBusy = busyActionKey == "app-${app.id}"
                                                    if (app.status == "APPLIED" || app.status == "STANDBY") {
                                                        item {
                                                            OutlinedButton(
                                                                enabled = !appBusy,
                                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                                onClick = {
                                                                    busyActionKey = "app-${app.id}"
                                                                    scope.launch {
                                                                        try {
                                                                            ApiClient.api.decideApplication(sh.id, app.id, mapOf("decision" to "SHORTLISTED"))
                                                                            refreshBusinessData()
                                                                        } catch (t: Throwable) {
                                                                            onStatusBanner(handleFailure(t))
                                                                        } finally {
                                                                            busyActionKey = null
                                                                        }
                                                                    }
                                                                },
                                                            ) { Text("Shortlist") }
                                                        }
                                                    }
                                                    if (app.status in listOf("APPLIED", "SHORTLISTED", "STANDBY")) {
                                                        item {
                                                            Button(
                                                                enabled = !appBusy,
                                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                                onClick = {
                                                                    busyActionKey = "app-${app.id}"
                                                                    scope.launch {
                                                                        try {
                                                                            ApiClient.api.decideApplication(sh.id, app.id, mapOf("decision" to "CONFIRMED"))
                                                                            refreshBusinessData()
                                                                        } catch (t: Throwable) {
                                                                            onStatusBanner(handleFailure(t))
                                                                        } finally {
                                                                            busyActionKey = null
                                                                        }
                                                                    }
                                                                },
                                                            ) { Text("Accept") }
                                                        }
                                                        item {
                                                            OutlinedButton(
                                                                enabled = !appBusy,
                                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                                onClick = {
                                                                    busyActionKey = "app-${app.id}"
                                                                    scope.launch {
                                                                        try {
                                                                            ApiClient.api.decideApplication(sh.id, app.id, mapOf("decision" to "REJECTED"))
                                                                            refreshBusinessData()
                                                                        } catch (t: Throwable) {
                                                                            onStatusBanner(handleFailure(t))
                                                                        } finally {
                                                                            busyActionKey = null
                                                                        }
                                                                    }
                                                                },
                                                            ) { Text("Reject") }
                                                        }
                                                    }
                                                    if (app.status == "CONFIRMED") {
                                                        item {
                                                            OutlinedButton(
                                                                enabled = !appBusy,
                                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                                onClick = {
                                                                    busyActionKey = "app-${app.id}"
                                                                    scope.launch {
                                                                        try {
                                                                            ApiClient.api.decideApplication(sh.id, app.id, mapOf("decision" to "STANDBY"))
                                                                            onStatusBanner("Slot released to standby.")
                                                                            refreshBusinessData()
                                                                        } catch (t: Throwable) {
                                                                            onStatusBanner(handleFailure(t))
                                                                        } finally {
                                                                            busyActionKey = null
                                                                        }
                                                                    }
                                                                },
                                                            ) { Text("Release Slot") }
                                                        }
                                                    }
                                                    if (app.status == "CHECKED_OUT") {
                                                        item {
                                                            Button(
                                                                enabled = !appBusy,
                                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                                onClick = {
                                                                    busyActionKey = "app-${app.id}"
                                                                    scope.launch {
                                                                        try {
                                                                            ApiClient.api.approveAttendance(app.id, mapOf("overtimeMinutes" to 0))
                                                                            onStatusBanner("Approved ${app.worker?.fullName ?: "worker"}'s hours!")
                                                                            refreshBusinessData()
                                                                        } catch (t: Throwable) {
                                                                            onStatusBanner(handleFailure(t))
                                                                        } finally {
                                                                            busyActionKey = null
                                                                        }
                                                                    }
                                                                },
                                                            ) { Text("Approve Hours") }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }

                                    // Checkout & Transfer State Reconciliation (PS-03 & PS-20)
                                    paymentStatusErrors[sh.id]?.let { payErr ->
                                        SectionErrorCard(
                                            message = "Payment status unavailable: $payErr",
                                            onRetry = { scope.launch { loadShiftPaymentStatus(sh.id) } },
                                        )
                                    }

                                    val resolvedPay = payStatus?.resolvedPayment
                                    payStatus?.payoutTransfers?.forEach { trf ->
                                        val state = CheckoutStateMapper.mapTransferState(resolvedPay?.status, trf.status, trf.utr, trf.failureReason, trf.id)
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                            Text(
                                                CheckoutStateMapper.formatDisplayState(state),
                                                style = MaterialTheme.typography.bodySmall,
                                                modifier = Modifier.weight(1f),
                                                color = if (state is PaymentDisplayState.FailedTransfer || state is PaymentDisplayState.PaymentFailed) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                            if (state is PaymentDisplayState.FailedTransfer) {
                                                OutlinedButton(
                                                    enabled = busyActionKey != "trf-${trf.id}",
                                                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                    onClick = {
                                                        busyActionKey = "trf-${trf.id}"
                                                        scope.launch {
                                                            try {
                                                                ApiClient.api.retryTransfer(trf.id)
                                                                onStatusBanner("Transfer retry initiated.")
                                                                refreshBusinessData()
                                                            } catch (t: Throwable) {
                                                                onStatusBanner(handleFailure(t))
                                                            } finally {
                                                                busyActionKey = null
                                                            }
                                                        }
                                                    },
                                                ) { Text(if (busyActionKey == "trf-${trf.id}") "Retrying..." else "Retry Transfer") }
                                            }
                                        }
                                    }

                                    if (resolvedPay != null && resolvedPay.status.uppercase() != "SETTLED") {
                                        val isFailed = resolvedPay.status.uppercase() == "FAILED"
                                        Text(
                                            CheckoutStateMapper.formatPaymentStatusLabel(resolvedPay),
                                            style = MaterialTheme.typography.labelMedium,
                                            color = if (isFailed) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }

                                    if (resolvedPay?.status != "SETTLED") {
                                        val isFailed = resolvedPay?.status?.uppercase() == "FAILED"
                                        OutlinedButton(
                                            enabled = busyActionKey != "pay-${sh.id}",
                                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                                            onClick = {
                                                busyActionKey = "pay-${sh.id}"
                                                checkoutStatusNote = null
                                                scope.launch {
                                                    try {
                                                        val idempotencyKey = "and-order-${sh.id}-${UUID.randomUUID()}"
                                                        val order = ApiClient.api.createCheckoutOrder(sh.id, idempotencyKey)
                                                        checkoutTargetShift = sh
                                                        checkoutOrderRes = order
                                                    } catch (t: Throwable) {
                                                        onStatusBanner(handleFailure(t))
                                                    } finally {
                                                        busyActionKey = null
                                                    }
                                                }
                                            },
                                        ) {
                                            Text(
                                                when {
                                                    busyActionKey == "pay-${sh.id}" -> "Preparing..."
                                                    isFailed -> "Retry Checkout"
                                                    else -> "Gateway Checkout & Split Payout"
                                                },
                                            )
                                        }
                                    } else {
                                        Text(
                                            CheckoutStateMapper.formatPaymentStatusLabel(resolvedPay),
                                            style = MaterialTheme.typography.labelMedium,
                                            color = MaterialTheme.colorScheme.primary,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Tab 1: Post Shift (PS-06 & PS-20)
        1 -> {
            val isOvernight = runCatching {
                LocalTime.parse(endTimeInput) <= LocalTime.parse(startTimeInput)
            }.getOrDefault(false)

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .imePadding()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    "Post a New Shift",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.semantics { heading() },
                )

                bizMeError?.let { err ->
                    SectionErrorCard(message = err, onRetry = { scope.launch { loadBizMe() } })
                }

                if (bizMe != null && bizMe?.kycStatus != "VERIFIED") {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Business Verification (${bizMe?.kycStatus})", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            Text("Verified GST/business KYC is required before publishing new shifts.", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }

                venuesError?.let { err ->
                    SectionErrorCard(message = err, onRetry = { scope.launch { loadVenues() } })
                }

                catalogError?.let { err ->
                    SectionErrorCard(message = err, onRetry = { scope.launch { loadCatalog() } })
                }

                postResultBanner?.let { msg ->
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                        Text(msg, modifier = Modifier.padding(12.dp), style = MaterialTheme.typography.bodySmall)
                    }
                }

                if (venues.isEmpty()) {
                    Text("No venues found yet. Add a venue on the web business console or refresh.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                } else {
                    Text("Venue", style = MaterialTheme.typography.labelLarge)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(venues, key = { it.id }) { v ->
                            FilterChip(
                                selected = selectedVenueId == v.id,
                                onClick = { selectedVenueId = v.id },
                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                label = { Text(v.name) },
                            )
                        }
                    }
                }

                if (categories.isNotEmpty()) {
                    Text("Category", style = MaterialTheme.typography.labelLarge)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(categories, key = { it.id }) { c ->
                            FilterChip(
                                selected = selectedCategoryId == c.id,
                                onClick = {
                                    selectedCategoryId = c.id
                                    c.defaultDress?.let { dressInput = it }
                                },
                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                label = { Text(c.name) },
                            )
                        }
                    }
                }

                OutlinedTextField(value = titleInput, onValueChange = { titleInput = it }, label = { Text("Shift Title") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = roleInput, onValueChange = { roleInput = it }, label = { Text("Role Name (e.g. Event Crew)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = descInput, onValueChange = { descInput = it }, label = { Text("Duties & Description") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = dressInput, onValueChange = { dressInput = it }, label = { Text("Dress Code") }, singleLine = true, modifier = Modifier.fillMaxWidth())

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = dateInput, onValueChange = { dateInput = it }, label = { Text("Date (YYYY-MM-DD)") }, singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = timezoneInput, onValueChange = { timezoneInput = it }, label = { Text("Timezone") }, singleLine = true, modifier = Modifier.weight(1f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = startTimeInput, onValueChange = { startTimeInput = it }, label = { Text("Start (HH:mm)") }, singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = endTimeInput, onValueChange = { endTimeInput = it }, label = { Text("End (HH:mm)") }, singleLine = true, modifier = Modifier.weight(1f))
                }
                if (isOvernight) {
                    AssistChip(onClick = {}, label = { Text("Overnight Shift: Ends next day (+1 day)") })
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = headcountInput,
                        onValueChange = { headcountInput = it },
                        label = { Text("Headcount") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = payRateInput,
                        onValueChange = { payRateInput = it },
                        label = { Text("Pay Rate (₹)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    FilterChip(selected = payTypeInput == "HOURLY", onClick = { payTypeInput = "HOURLY" }, modifier = Modifier.defaultMinSize(minHeight = 48.dp), label = { Text("Hourly") })
                    FilterChip(selected = payTypeInput == "FIXED", onClick = { payTypeInput = "FIXED" }, modifier = Modifier.defaultMinSize(minHeight = 48.dp), label = { Text("Fixed") })
                    Spacer(Modifier.weight(1f))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                    ) {
                        Text("Instant Book", style = MaterialTheme.typography.bodySmall)
                        Switch(
                            checked = instantBookInput,
                            onCheckedChange = { instantBookInput = it },
                            modifier = Modifier.semantics { contentDescription = "Instant Book" },
                        )
                    }
                }

                val isBusinessVerified = bizMe?.kycStatus == "VERIFIED"
                Button(
                    enabled = !postBusy && selectedVenueId != null && isBusinessVerified,
                    modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                    onClick = {
                        if (!isBusinessVerified) return@Button
                        val venueId = selectedVenueId ?: return@Button
                        val zone = ShiftTimeFormatter.resolveZone(timezoneInput)
                        val startIso = runCatching {
                            val d = LocalDate.parse(dateInput.trim())
                            val t = LocalTime.parse(startTimeInput.trim())
                            ZonedDateTime.of(d, t, zone).toInstant().toString()
                        }.getOrNull()
                        val endIso = runCatching {
                            val d = LocalDate.parse(dateInput.trim()).let { if (isOvernight) it.plusDays(1) else it }
                            val t = LocalTime.parse(endTimeInput.trim())
                            ZonedDateTime.of(d, t, zone).toInstant().toString()
                        }.getOrNull()

                        if (startIso == null || endIso == null || titleInput.isBlank() || roleInput.isBlank()) {
                            onStatusBanner("Provide valid title, role, date (YYYY-MM-DD), and times (HH:mm).")
                            return@Button
                        }

                        pendingShiftReview = CreateShiftReq(
                            venueId = venueId,
                            categoryId = selectedCategoryId,
                            title = titleInput.trim(),
                            roleName = roleInput.trim(),
                            description = descInput.trim().ifEmpty { "On-site shift support" },
                            dressCode = dressInput.trim(),
                            requiredHeadcount = (headcountInput.toIntOrNull() ?: 1).coerceAtLeast(1),
                            startAt = startIso,
                            endAt = endIso,
                            timezone = zone.id,
                            payType = payTypeInput,
                            payRate = payRateInput.toDoubleOrNull() ?: 200.0,
                            instantBook = instantBookInput,
                        )
                    },
                ) { Text(if (postBusy) "Publishing..." else "Review & Publish Shift") }

                pendingShiftReview?.let { draft ->
                    val venueName = venues.firstOrNull { it.id == draft.venueId }?.name ?: "Selected Venue"
                    val categoryName = categories.firstOrNull { it.id == draft.categoryId }?.name ?: "General"
                    val win = ShiftTimeFormatter.formatWindow(draft.startAt, draft.endAt, draft.timezone)
                    AlertDialog(
                        onDismissRequest = { if (!postBusy) pendingShiftReview = null },
                        title = { Text("Review & Confirm Shift") },
                        text = {
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(draft.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                Text("Role: ${draft.roleName} · $categoryName", style = MaterialTheme.typography.bodySmall)
                                Text("Venue: $venueName", style = MaterialTheme.typography.bodySmall)
                                Text("Schedule: ${win.dateLabel} · ${win.timeRangeLabel} (${win.timezoneId})", style = MaterialTheme.typography.bodySmall)
                                Text(
                                    "Staff & Pay: ${draft.requiredHeadcount} worker(s) · ₹${draft.payRate}/${if (draft.payType == "FIXED") "shift" else "hr"}",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text("Booking Mode: ${if (draft.instantBook) "Instant Book" else "Manual Approval"}", style = MaterialTheme.typography.bodySmall)
                                Text("Dress Code: ${draft.dressCode ?: "Smart Casual"}", style = MaterialTheme.typography.bodySmall)
                            }
                        },
                        confirmButton = {
                            Button(
                                enabled = !postBusy,
                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                onClick = {
                                    postBusy = true
                                    scope.launch {
                                        try {
                                            val res = ApiClient.api.createShift(draft)
                                            postResultBanner = when {
                                                res.shift.status == "OPEN" -> "Published! Visible to verified workers nearby."
                                                res.shift.moderationStatus == "UNAVAILABLE_RETRY" -> "Moderation Check Delayed — queued for review or retry."
                                                else -> "Under Review — hidden from discovery until Trust & Safety approves."
                                            }
                                            pendingShiftReview = null
                                            titleInput = ""
                                            descInput = ""
                                            refreshBusinessData()
                                        } catch (t: Throwable) {
                                            onStatusBanner(handleFailure(t))
                                        } finally {
                                            postBusy = false
                                        }
                                    }
                                },
                            ) { Text(if (postBusy) "Publishing..." else "Confirm & Publish") }
                        },
                        dismissButton = {
                            TextButton(
                                enabled = !postBusy,
                                onClick = { pendingShiftReview = null },
                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                            ) { Text("Back to Edit") }
                        },
                    )
                }
            }
        }

        // Tab 2: Settings, Business KYC, Theme, Support, Account Deletion
        else -> {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .imePadding()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Text(
                    "Business Settings & Compliance",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.semantics { heading() },
                )

                bizMeError?.let { err ->
                    SectionErrorCard(message = err, onRetry = { scope.launch { loadBizMe() } })
                }

                OutlinedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), border = StitchTokens.cardBorder()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(bizMe?.companyName ?: "Business Account", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        Text("GSTIN: ${bizMe?.gstin ?: "Not submitted"}", style = MaterialTheme.typography.bodySmall)
                        Text("KYC Status: ${bizMe?.kycStatus ?: "UNVERIFIED"}", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                        val bizEvidenceStatus = bizMe?.latestKycSubmission?.evidenceStatus ?: bizMe?.evidenceStatus
                        if (bizEvidenceStatus == "LEGACY_REUPLOAD_REQUIRED") {
                            Text("KYC Evidence: Re-upload GST certificate to encrypted vault.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                        }
                        bizMe?.decisionHistory?.firstOrNull()?.let { log ->
                            Text(
                                "Last Decision: ${log.decision}${log.note?.let { " — $it" } ?: ""}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        bizMe?.latestKycSubmission?.reviewerNote?.let { note ->
                            Text("Reviewer Note: $note", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                        }
                    }
                }

                OutlinedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), border = StitchTokens.cardBorder()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "Alerts & Push Notifications",
                                style = MaterialTheme.typography.titleMedium,
                                modifier = Modifier.semantics { heading() },
                            )
                            Text(
                                "$unreadCount unread",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                        Text(
                            "Receive applicant updates, moderation alerts, and settlement confirmations via Push & In-App.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        pushRegisteredNote?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary) }
                        OutlinedButton(
                            enabled = !pushBusy,
                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                            onClick = {
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                    val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
                                    if (!granted) {
                                        notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                                        return@OutlinedButton
                                    }
                                }
                                pushBusy = true
                                scope.launch {
                                    try {
                                        val resolved = syncPushTokenForRole(context, SessionStore.role, force = true)
                                        pushRegisteredNote = resolved?.let { formatPushSyncNote(it) }
                                            ?: "Push notifications active."
                                    } catch (t: Throwable) {
                                        pushRegisteredNote = handleFailure(t)
                                    } finally {
                                        pushBusy = false
                                    }
                                }
                            },
                        ) { Text(if (pushBusy) "Syncing..." else "Enable / Refresh Push Alerts") }

                        notificationsError?.let { err ->
                            SectionErrorCard(message = err, onRetry = { scope.launch { loadNotifications() } })
                        }
                        notifications.take(5).forEach { n ->
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(n.title, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                                    Text(n.body, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                if (n.readAt == null) {
                                    TextButton(
                                        enabled = busyActionKey != "read-${n.id}",
                                        onClick = {
                                            busyActionKey = "read-${n.id}"
                                            scope.launch {
                                                try {
                                                    ApiClient.api.markNotificationRead(n.id)
                                                    loadNotifications()
                                                } catch (t: Throwable) {
                                                    onStatusBanner(handleFailure(t))
                                                } finally {
                                                    busyActionKey = null
                                                }
                                            }
                                        },
                                        modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                    ) { Text("Read") }
                                }
                            }
                        }
                    }
                }

                ThemeSelectorCard(themeMode = themeMode, onThemeChange = onThemeChange)

                AccountDeletionSection(onSignedOutAfterDeletion = onSessionInvalid)

                SupportLinksRow()
            }
        }
    }
}
