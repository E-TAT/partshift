package com.partshift.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.partshift.app.camera.QrScannerDialog
import com.partshift.app.camera.SelfieLivenessDialog
import com.partshift.app.data.*
import com.partshift.app.location.LocationHelper
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PartShiftApp() {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val locationHelper = remember { LocationHelper(context) }

    var isLoggedIn by remember { mutableStateOf(SessionStore.isLoggedIn) }
    var role by remember { mutableStateOf(SessionStore.role) }
    var phone by remember { mutableStateOf(SessionStore.phone.ifBlank { "+919777700001" }) }
    var otp by remember { mutableStateOf("123456") }
    var statusBanner by remember { mutableStateOf("") }

    var activeTab by remember { mutableIntStateOf(0) }
    var feed by remember { mutableStateOf<List<ShiftDto>>(emptyList()) }
    var workerMe by remember { mutableStateOf<WorkerMeDto?>(null) }
    var wallet by remember { mutableStateOf<WalletDto?>(null) }
    var bizShifts by remember { mutableStateOf<List<ShiftDto>>(emptyList()) }
    var managerToken by remember { mutableStateOf<TokenRes?>(null) }

    // Filters & Modals
    var radiusKm by remember { mutableDoubleStateOf(30.0) }
    var minPay by remember { mutableDoubleStateOf(0.0) }
    var instantOnly by remember { mutableStateOf(false) }
    var showMapSummary by remember { mutableStateOf(false) }

    var otpCheckInInput by remember { mutableStateOf("") }
    var qrScanShiftId by remember { mutableStateOf<String?>(null) }
    var qrScanIsCheckout by remember { mutableStateOf(false) }
    var showSelfieDialog by remember { mutableStateOf(false) }
    var selfieUploadedUrl by remember { mutableStateOf<String?>(null) }

    var upiInput by remember { mutableStateOf("") }
    var aadhaarInput by remember { mutableStateOf("987654321234") }
    var weekendAvailable by remember { mutableStateOf(true) }

    suspend fun refreshData() {
        try {
            if (role == "WORKER") {
                feed = ApiClient.api.getShiftFeed(12.9352, 77.6245, radiusKm, minPay, if (instantOnly) true else null)
                workerMe = ApiClient.api.getWorkerMe()
                wallet = ApiClient.api.getWallet()
                upiInput = wallet?.upiVpa ?: ""
            } else {
                bizShifts = ApiClient.api.getBusinessShifts()
            }
        } catch (e: Exception) {
            statusBanner = e.message ?: "Sync error"
            if (!SessionStore.isLoggedIn) isLoggedIn = false
        }
    }

    LaunchedEffect(isLoggedIn) {
        if (isLoggedIn) refreshData()
    }

    if (!isLoggedIn) {
        Scaffold(topBar = { TopAppBar(title = { Text("PARTSHIFT", fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.5).sp) }) }) { pad ->
            Column(
                modifier = Modifier.padding(pad).padding(20.dp).fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Text(
                    "Verified shift staffing, settled in real time.",
                    style = MaterialTheme.typography.displaySmall,
                    fontWeight = FontWeight.ExtraBold
                )
                Text(
                    "18+ KYC · 100m geofence QR · Direct UPI",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = role == "WORKER",
                        onClick = { role = "WORKER"; phone = "+919777700001" },
                        label = { Text("Worker Mode", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Medium) }
                    )
                    FilterChip(
                        selected = role == "BUSINESS",
                        onClick = { role = "BUSINESS"; phone = "+919888800001" },
                        label = { Text("Business Manager", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Medium) }
                    )
                }
                OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("Phone Number") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = otp, onValueChange = { otp = it }, label = { Text("OTP (Sandbox: 123456)") }, modifier = Modifier.fillMaxWidth())
                if (statusBanner.isNotEmpty()) Text(statusBanner, color = MaterialTheme.colorScheme.error)
                Button(
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        scope.launch {
                            try {
                                val res = ApiClient.api.verifyOtp(OtpVerifyReq(phone, otp, role))
                                SessionStore.save(res.accessToken, res.refreshToken, res.user.role, res.user.phone)
                                role = res.user.role
                                isLoggedIn = true
                            } catch (e: Exception) {
                                statusBanner = e.message ?: "Login failed"
                            }
                        }
                    }
                ) { Text("Verify OTP & Continue") }
            }
        }
        return
    }

    if (qrScanShiftId != null) {
        QrScannerDialog(
            onQrDetected = { qrPayload ->
                val targetId = qrScanShiftId!!
                val checkout = qrScanIsCheckout
                qrScanShiftId = null
                scope.launch {
                    try {
                        val gps = locationHelper.fetchVerifiedGpsOrFallback()
                        val res = if (checkout) {
                            ApiClient.api.checkOut(CheckInReq(targetId, gps.lat, gps.lng, gps.isMock, "QR", qrPayload))
                        } else {
                            ApiClient.api.checkIn(CheckInReq(targetId, gps.lat, gps.lng, gps.isMock, "QR", qrPayload))
                        }
                        statusBanner = "${if (checkout) "Checked Out" else "Checked In"} via QR at ${res.distanceM}m!"
                        refreshData()
                    } catch (e: Exception) {
                        statusBanner = e.message ?: "QR attendance failed"
                    }
                }
            },
            onDismiss = { qrScanShiftId = null }
        )
    }

    if (showSelfieDialog) {
        SelfieLivenessDialog(
            onCapturedBase64 = { b64 ->
                showSelfieDialog = false
                scope.launch {
                    try {
                        val up = ApiClient.api.uploadKycImage(KycUploadReq("selfie", b64))
                        selfieUploadedUrl = up.fileUrl
                        statusBanner = "Live selfie captured & uploaded securely!"
                    } catch (e: Exception) {
                        statusBanner = e.message ?: "Selfie upload failed"
                    }
                }
            },
            onDismiss = { showSelfieDialog = false }
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        if (role == "WORKER") "PartShift Worker" else "On-Site Manager",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold
                    )
                },
                actions = {
                    IconButton(onClick = { scope.launch { refreshData() } }) { Icon(Icons.Default.Refresh, "Refresh") }
                    IconButton(onClick = {
                        scope.launch {
                            runCatching { ApiClient.api.logout(mapOf("refreshToken" to (SessionStore.refreshToken ?: ""))) }
                            SessionStore.clear()
                            isLoggedIn = false
                        }
                    }) { Icon(Icons.AutoMirrored.Filled.Logout, "Logout") }
                }
            )
        },
        bottomBar = {
            NavigationBar {
                if (role == "WORKER") {
                    NavigationBarItem(selected = activeTab == 0, onClick = { activeTab = 0 }, icon = { Icon(Icons.Default.Work, null) }, label = { Text("Feed") })
                    NavigationBarItem(selected = activeTab == 1, onClick = { activeTab = 1 }, icon = { Icon(Icons.Default.QrCodeScanner, null) }, label = { Text("My Shifts") })
                    NavigationBarItem(selected = activeTab == 2, onClick = { activeTab = 2 }, icon = { Icon(Icons.Default.AccountBalanceWallet, null) }, label = { Text("Wallet") })
                    NavigationBarItem(selected = activeTab == 3, onClick = { activeTab = 3 }, icon = { Icon(Icons.Default.VerifiedUser, null) }, label = { Text("KYC") })
                } else {
                    NavigationBarItem(selected = activeTab == 0, onClick = { activeTab = 0 }, icon = { Icon(Icons.Default.People, null) }, label = { Text("Live Roster") })
                }
            }
        }
    ) { pad ->
        Column(modifier = Modifier.padding(pad).padding(16.dp).fillMaxSize()) {
            if (statusBanner.isNotEmpty()) {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer), modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp)) {
                    Text(statusBanner, modifier = Modifier.padding(12.dp), style = MaterialTheme.typography.bodyMedium)
                }
            }

            if (role == "WORKER") {
                when (activeTab) {
                    0 -> {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            FilterChip(selected = instantOnly, onClick = { instantOnly = !instantOnly; scope.launch { refreshData() } }, label = { Text("Instant") })
                            FilterChip(selected = radiusKm <= 10.0, onClick = { radiusKm = if (radiusKm <= 10.0) 30.0 else 10.0; scope.launch { refreshData() } }, label = { Text("${radiusKm.toInt()}km") })
                            FilterChip(selected = minPay >= 200.0, onClick = { minPay = if (minPay >= 200.0) 0.0 else 200.0; scope.launch { refreshData() } }, label = { Text("₹200+") })
                            FilterChip(selected = showMapSummary, onClick = { showMapSummary = !showMapSummary }, label = { Text(if (showMapSummary) "List" else "Pins") })
                        }
                        Spacer(Modifier.height(8.dp))
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            items(feed) { s ->
                                OutlinedCard(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(16.dp),
                                    border = StitchTokens.CardBorder,
                                    colors = CardDefaults.outlinedCardColors(containerColor = MaterialTheme.colorScheme.surface)
                                ) {
                                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Top) {
                                            Text(
                                                s.title,
                                                style = MaterialTheme.typography.titleMedium,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier.weight(1f).padding(end = 8.dp)
                                            )
                                            Text(
                                                "₹${s.payRate.toInt()}/hr",
                                                style = MaterialTheme.typography.titleMedium.copy(
                                                    fontWeight = FontWeight.Bold,
                                                    fontFeatureSettings = "tnum"
                                                ),
                                                color = MaterialTheme.colorScheme.primary
                                            )
                                        }
                                        val pinNote = if (showMapSummary && s.venue != null) " • GPS (${s.venue.lat}, ${s.venue.lng})" else ""
                                        Text("${s.venue?.name ?: ""} • ${s.distanceKm ?: 0.0} km • Match ${s.matchScore ?: 90}%$pinNote", style = MaterialTheme.typography.bodySmall)
                                        Text("Dress: ${s.dressCode}", style = MaterialTheme.typography.bodySmall)
                                        if (s.myApplication != null) {
                                            AssistChip(onClick = {}, label = { Text("Status: ${s.myApplication.status}") })
                                        } else {
                                            Button(onClick = {
                                                scope.launch {
                                                    try {
                                                        val app = ApiClient.api.applyToShift(s.id)
                                                        statusBanner = "Applied! Status: ${app.status}"
                                                        refreshData()
                                                    } catch (e: Exception) { statusBanner = e.message ?: "Apply failed" }
                                                }
                                            }) { Text(if (s.instantBook) "Instant Book" else "One-Tap Apply") }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    1 -> {
                        Text("My Shifts & Geofenced Check-In (<=100m)", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(10.dp))
                        OutlinedTextField(value = otpCheckInInput, onValueChange = { otpCheckInInput = it }, label = { Text("Manager 4-Digit OTP") }, modifier = Modifier.fillMaxWidth())
                        Spacer(Modifier.height(10.dp))
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            items(workerMe?.applications ?: emptyList()) { app ->
                                Card(modifier = Modifier.fillMaxWidth()) {
                                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text(app.shift?.title ?: "Shift", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                        Text("Status: ${app.status}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            if (app.status == "SHORTLISTED" || app.status == "CONFIRMED") {
                                                OutlinedButton(onClick = {
                                                    scope.launch {
                                                        ApiClient.api.confirmLockIn(app.shiftId, mapOf("enRoute" to true))
                                                        statusBanner = "Marked En Route!"
                                                        refreshData()
                                                    }
                                                }) { Text("En Route") }
                                            }
                                            if (app.status == "CONFIRMED" || app.status == "EN_ROUTE") {
                                                Button(onClick = {
                                                    scope.launch {
                                                        try {
                                                            val gps = locationHelper.fetchVerifiedGpsOrFallback()
                                                            val res = ApiClient.api.checkIn(CheckInReq(app.shiftId, gps.lat, gps.lng, gps.isMock, "OTP", otpCheckInInput))
                                                            statusBanner = "Checked In at ${res.distanceM}m!"
                                                            refreshData()
                                                        } catch (e: Exception) { statusBanner = e.message ?: "Check-in failed" }
                                                    }
                                                }) { Text("OTP In") }
                                                FilledTonalButton(onClick = { qrScanShiftId = app.shiftId; qrScanIsCheckout = false }) { Text("Scan QR") }
                                            }
                                            if (app.status == "CHECKED_IN") {
                                                Button(onClick = {
                                                    scope.launch {
                                                        try {
                                                            val gps = locationHelper.fetchVerifiedGpsOrFallback()
                                                            val res = ApiClient.api.checkOut(CheckInReq(app.shiftId, gps.lat, gps.lng, gps.isMock, "OTP", otpCheckInInput))
                                                            statusBanner = "Checked Out (${res.distanceM}m)"
                                                            refreshData()
                                                        } catch (e: Exception) { statusBanner = e.message ?: "Check-out failed" }
                                                    }
                                                }) { Text("OTP Out") }
                                                FilledTonalButton(onClick = { qrScanShiftId = app.shiftId; qrScanIsCheckout = true }) { Text("Scan Out") }
                                            }
                                            if (app.status == "SETTLED") {
                                                OutlinedButton(onClick = {
                                                    scope.launch {
                                                        ApiClient.api.submitReview(app.id, mapOf("rating" to 5, "comment" to "Great team!"))
                                                        statusBanner = "Rated business 5 stars!"
                                                    }
                                                }) { Text("Rate 5★") }
                                                TextButton(onClick = {
                                                    scope.launch {
                                                        ApiClient.api.raiseDispute(mapOf("applicationId" to app.id, "category" to "ATTENDANCE_MISMATCH", "description" to "Review requested via mobile"))
                                                        statusBanner = "Dispute ticket filed!"
                                                    }
                                                }) { Text("Dispute") }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    2 -> {
                        Text("Wallet & Instant UPI Payouts", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Card(Modifier.fillMaxWidth().padding(vertical = 10.dp)) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    "Settled Balance: ₹${wallet?.balance ?: 0.0}",
                                    style = MaterialTheme.typography.headlineSmall.copy(
                                        fontWeight = FontWeight.Bold,
                                        fontFeatureSettings = "tnum"
                                    )
                                )
                                Text(
                                    "Reliability Score: ${workerMe?.reliabilityScore ?: 85.0}/100 (${workerMe?.tier ?: "STANDARD"})",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(value = upiInput, onValueChange = { upiInput = it }, label = { Text("UPI ID") }, modifier = Modifier.weight(1f))
                            Button(onClick = {
                                scope.launch {
                                    ApiClient.api.updateUpi(mapOf("upiVpa" to upiInput))
                                    statusBanner = "UPI payout account verified!"
                                    refreshData()
                                }
                            }) { Text("Save") }
                        }
                        Spacer(Modifier.height(10.dp))
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(wallet?.payoutTransfers ?: emptyList()) { trf ->
                                Card(Modifier.fillMaxWidth()) {
                                    Row(Modifier.padding(14.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                        Column(Modifier.weight(1f)) {
                                            Text("${trf.upiVpa ?: "Wallet"} • ${trf.status}", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                                            Text("UTR: ${trf.utr ?: "Processing"}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                        Text(
                                            "+₹${trf.amountInr}",
                                            style = MaterialTheme.typography.titleSmall.copy(
                                                fontWeight = FontWeight.Bold,
                                                fontFeatureSettings = "tnum"
                                            ),
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                    }
                                }
                            }
                            items(wallet?.transactions ?: emptyList()) { tx ->
                                Card(Modifier.fillMaxWidth()) {
                                    Row(Modifier.padding(14.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                        Text(tx.description, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                                        Text(
                                            "+₹${tx.amount}",
                                            style = MaterialTheme.typography.titleSmall.copy(
                                                fontWeight = FontWeight.Bold,
                                                fontFeatureSettings = "tnum"
                                            ),
                                            color = MaterialTheme.colorScheme.primary
                                        )
                                    }
                                }
                            }
                        }
                    }
                    3 -> {
                        Text("Universal 18+ KYC & Availability", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        Text("Status: ${workerMe?.kycStatus} • Verified Badge: ${workerMe?.verifiedBadge}")
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(value = aadhaarInput, onValueChange = { aadhaarInput = it }, label = { Text("Aadhaar / PAN Number") }, modifier = Modifier.fillMaxWidth())
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = { showSelfieDialog = true }) {
                                Text(if (selfieUploadedUrl != null) "Selfie Captured ✓" else "Live Selfie Liveness")
                            }
                            Button(onClick = {
                                scope.launch {
                                    try {
                                        ApiClient.api.submitKyc(KycSubmitReq("AADHAAR", aadhaarInput, "2001-06-15", selfieImageUrl = selfieUploadedUrl))
                                        statusBanner = "KYC + Live Selfie submitted!"
                                        refreshData()
                                    } catch (e: Exception) { statusBanner = e.message ?: "KYC error" }
                                }
                            }) { Text("Submit e-KYC") }
                        }
                        Spacer(Modifier.height(12.dp))
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                            Text("Available on Weekends (Sat–Sun)")
                            Switch(checked = weekendAvailable, onCheckedChange = { checked ->
                                weekendAvailable = checked
                                scope.launch {
                                    val avail = if (checked) mapOf("sat" to listOf("08:00-23:00"), "sun" to listOf("08:00-23:00")) else emptyMap()
                                    ApiClient.api.updateWorkerMe(mapOf("availability" to avail))
                                    statusBanner = "Availability updated!"
                                }
                            })
                        }
                    }
                }
            } else {
                Text("Live Roster & On-Site Attendance", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                managerToken?.let { tok ->
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer), modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                "Manager 60s Check-In OTP: ${tok.otp}",
                                style = MaterialTheme.typography.headlineSmall.copy(
                                    fontWeight = FontWeight.Bold,
                                    fontFeatureSettings = "tnum"
                                )
                            )
                            Text("Expires in ${tok.expiresInSeconds}s • Geofence ${tok.geofenceRadiusM}m", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(bizShifts) { sh ->
                        Card(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(sh.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                Text(
                                    "${sh.filledHeadcount}/${sh.requiredHeadcount} Confirmed • ₹${sh.payRate}/hr",
                                    style = MaterialTheme.typography.labelLarge.copy(fontFeatureSettings = "tnum")
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(onClick = { scope.launch { managerToken = ApiClient.api.getManagerToken(sh.id) } }) { Text("Show QR/OTP") }
                                    OutlinedButton(onClick = {
                                        scope.launch {
                                            ApiClient.api.requestBackup(sh.id)
                                            statusBanner = "Urgent backup alert sent to standby pool!"
                                        }
                                    }) { Text("Request Backup") }
                                }
                                OutlinedButton(
                                    modifier = Modifier.fillMaxWidth(),
                                    onClick = {
                                        scope.launch {
                                            try {
                                                val orderRes = ApiClient.api.createCheckoutOrder(sh.id, "and-order-${sh.id}")
                                                val verified = ApiClient.api.verifyCheckout(
                                                    sh.id,
                                                    "and-verify-${orderRes.order.gatewayOrderId}",
                                                    VerifyCheckoutReq(orderRes.order.gatewayOrderId, true)
                                                )
                                                statusBanner = "Settled ₹${verified.payment.totalPaidAmount} (${verified.payment.invoiceNumber})"
                                                refreshData()
                                            } catch (e: Exception) { statusBanner = e.message ?: "Checkout error" }
                                        }
                                    }
                                ) { Text("Gateway Checkout & Split Payout") }
                                sh.applications?.filter { it.status == "CHECKED_OUT" }?.forEach { app ->
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                        Text("${app.worker?.fullName ?: "Worker"} checked out", style = MaterialTheme.typography.bodySmall)
                                        Button(onClick = {
                                            scope.launch {
                                                ApiClient.api.approveAttendance(app.id, mapOf("overtimeMinutes" to 0))
                                                statusBanner = "Approved ${app.worker?.fullName}'s hours!"
                                                refreshData()
                                            }
                                        }) { Text("Approve Hours") }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
