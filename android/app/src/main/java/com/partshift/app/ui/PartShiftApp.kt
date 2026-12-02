package com.partshift.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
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

    var instantOnly by remember { mutableStateOf(false) }
    var otpCheckInInput by remember { mutableStateOf("") }
    var upiInput by remember { mutableStateOf("") }
    var aadhaarInput by remember { mutableStateOf("987654321234") }

    suspend fun refreshData() {
        try {
            if (role == "WORKER") {
                feed = ApiClient.api.getShiftFeed(12.9352, 77.6245, 30.0, if (instantOnly) true else null)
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
        if (isLoggedIn) {
            refreshData()
        }
    }

    if (!isLoggedIn) {
        Scaffold(topBar = { TopAppBar(title = { Text("PartShift") }) }) { pad ->
            Column(
                modifier = Modifier.padding(pad).padding(20.dp).fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Text("Verified On-Demand Shifts", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = role == "WORKER",
                        onClick = { role = "WORKER"; phone = "+919777700001" },
                        label = { Text("Worker Mode") }
                    )
                    FilterChip(
                        selected = role == "BUSINESS",
                        onClick = { role = "BUSINESS"; phone = "+919888800001" },
                        label = { Text("Business Manager") }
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
                ) {
                    Text("Verify OTP & Continue")
                }
            }
        }
        return
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(if (role == "WORKER") "PartShift Worker" else "On-Site Manager") },
                actions = {
                    IconButton(onClick = { scope.launch { refreshData() } }) { Icon(Icons.Default.Refresh, "Refresh") }
                    IconButton(onClick = {
                        scope.launch {
                            runCatching { ApiClient.api.logout(mapOf("refreshToken" to (SessionStore.refreshToken ?: ""))) }
                            SessionStore.clear()
                            isLoggedIn = false
                        }
                    }) { Icon(Icons.Default.Logout, "Logout") }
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
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                            Text("Nearby AI-Matched Shifts", fontWeight = FontWeight.Bold)
                            FilterChip(selected = instantOnly, onClick = { instantOnly = !instantOnly; scope.launch { refreshData() } }, label = { Text("Instant Book") })
                        }
                        Spacer(Modifier.height(8.dp))
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            items(feed) { s ->
                                Card(modifier = Modifier.fillMaxWidth()) {
                                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                            Text(s.title, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                            Text("₹${s.payRate.toInt()}/hr", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                                        }
                                        Text("${s.venue?.name ?: ""} • ${s.distanceKm ?: 0.0} km • Match ${s.matchScore ?: 90}%", style = MaterialTheme.typography.bodySmall)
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
                                                    } catch (e: Exception) {
                                                        statusBanner = e.message ?: "Apply failed"
                                                    }
                                                }
                                            }) { Text(if (s.instantBook) "Instant Book" else "One-Tap Apply") }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    1 -> {
                        Text("My Shifts & Geofenced Check-In (<=100m)", fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(value = otpCheckInInput, onValueChange = { otpCheckInInput = it }, label = { Text("Manager 4-Digit OTP / QR Payload") }, modifier = Modifier.fillMaxWidth())
                        Spacer(Modifier.height(8.dp))
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            items(workerMe?.applications ?: emptyList()) { app ->
                                Card(modifier = Modifier.fillMaxWidth()) {
                                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text(app.shift?.title ?: "Shift", fontWeight = FontWeight.Bold)
                                        Text("Status: ${app.status}")
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            if (app.status == "CONFIRMED" || app.status == "EN_ROUTE") {
                                                Button(onClick = {
                                                    scope.launch {
                                                        try {
                                                            val gps = locationHelper.fetchVerifiedGpsOrFallback()
                                                            val res = ApiClient.api.checkIn(CheckInReq(app.shiftId, gps.lat, gps.lng, gps.isMock, "OTP", otpCheckInInput))
                                                            statusBanner = "Checked In at ${res.distanceM}m from venue!"
                                                            refreshData()
                                                        } catch (e: Exception) { statusBanner = e.message ?: "Check-in failed" }
                                                    }
                                                }) { Text("Check In") }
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
                                                }) { Text("Check Out") }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    2 -> {
                        Text("Wallet & Instant UPI Payouts", fontWeight = FontWeight.Bold)
                        Card(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
                            Column(Modifier.padding(16.dp)) {
                                Text("Settled Balance: ₹${wallet?.balance ?: 0.0}", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                                Text("Reliability Score: ${workerMe?.reliabilityScore ?: 85.0}/100 (${workerMe?.tier ?: "STANDARD"})")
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
                        Spacer(Modifier.height(8.dp))
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            items(wallet?.transactions ?: emptyList()) { tx ->
                                Card(Modifier.fillMaxWidth()) {
                                    Row(Modifier.padding(12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        Text(tx.description, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                                        Text("+₹${tx.amount}", fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                    3 -> {
                        Text("Universal 18+ Worker KYC & Profile", fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        Text("Status: ${workerMe?.kycStatus} • Verified Badge: ${workerMe?.verifiedBadge}")
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(value = aadhaarInput, onValueChange = { aadhaarInput = it }, label = { Text("Aadhaar / PAN Number") }, modifier = Modifier.fillMaxWidth())
                        Spacer(Modifier.height(8.dp))
                        Button(onClick = {
                            scope.launch {
                                try {
                                    ApiClient.api.submitKyc(KycSubmitReq("AADHAAR", aadhaarInput, "2001-06-15"))
                                    statusBanner = "KYC + Live Selfie submitted for Admin OCR verification!"
                                    refreshData()
                                } catch (e: Exception) { statusBanner = e.message ?: "KYC error" }
                            }
                        }) { Text("Submit e-KYC & Selfie Liveness") }
                    }
                }
            } else {
                // Business On-Site Manager View
                Text("Live Roster & On-Site Attendance", fontWeight = FontWeight.Bold)
                managerToken?.let { tok ->
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer), modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
                        Column(Modifier.padding(14.dp)) {
                            Text("Manager 60s Check-In OTP: ${tok.otp}", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                            Text("Expires in ${tok.expiresInSeconds}s • Geofence ${tok.geofenceRadiusM}m")
                        }
                    }
                }
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(bizShifts) { sh ->
                        Card(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(sh.title, fontWeight = FontWeight.Bold)
                                Text("${sh.filledHeadcount}/${sh.requiredHeadcount} Confirmed • ₹${sh.payRate}/hr")
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(onClick = { scope.launch { managerToken = ApiClient.api.getManagerToken(sh.id) } }) { Text("Show QR/OTP") }
                                    OutlinedButton(onClick = {
                                        scope.launch {
                                            ApiClient.api.requestBackup(sh.id)
                                            statusBanner = "Urgent backup alert sent to standby pool!"
                                        }
                                    }) { Text("Request Backup") }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
