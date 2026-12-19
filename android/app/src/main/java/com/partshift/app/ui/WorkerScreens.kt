package com.partshift.app.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.partshift.app.camera.IdFrontCaptureDialog
import com.partshift.app.camera.QrScannerDialog
import com.partshift.app.camera.SelfieLivenessDialog
import com.partshift.app.data.*
import com.partshift.app.location.LocationHelper
import com.partshift.app.location.LocationPolicy
import com.partshift.app.location.LocationResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WorkerPortal(
    activeTab: Int,
    refreshSignal: Int,
    themeMode: ThemeMode,
    onThemeChange: (ThemeMode) -> Unit,
    onNavigateTab: (Int) -> Unit,
    onStatusBanner: (String) -> Unit,
    onSessionInvalid: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val locationHelper = remember { LocationHelper(context) }

    // Independent section state (PS-14: partial error isolation)
    var cities by remember { mutableStateOf<List<CityDto>>(emptyList()) }
    var selectedCity by remember { mutableStateOf<CityDto?>(null) }
    var locationResult by remember { mutableStateOf<LocationResult>(LocationResult.Unavailable("Checking GPS...")) }

    var feed by remember { mutableStateOf<List<ShiftDto>>(emptyList()) }
    var feedLoading by remember { mutableStateOf(true) }
    var feedError by remember { mutableStateOf<String?>(null) }

    var workerMe by remember { mutableStateOf<WorkerMeDto?>(null) }
    var profileLoading by remember { mutableStateOf(true) }
    var profileError by remember { mutableStateOf<String?>(null) }

    var wallet by remember { mutableStateOf<WalletDto?>(null) }
    var walletLoading by remember { mutableStateOf(true) }
    var walletError by remember { mutableStateOf<String?>(null) }

    var notifications by remember { mutableStateOf<List<NotificationDto>>(emptyList()) }

    // Filters & detail modals
    val uiPrefs = remember { context.getSharedPreferences("partshift_ui_prefs", Context.MODE_PRIVATE) }
    var radiusKm by remember { mutableDoubleStateOf(30.0) }
    var minPay by remember { mutableDoubleStateOf(0.0) }
    var instantOnly by remember { mutableStateOf(false) }
    var savedOnly by remember { mutableStateOf(false) }
    var savedShiftIds by remember {
        mutableStateOf(uiPrefs.getStringSet("saved_shifts", emptySet())?.toSet() ?: emptySet())
    }
    var undoRemovedSaved by remember { mutableStateOf<Pair<String, String>?>(null) }
    var milestoneNotice by remember { mutableStateOf<Pair<String, String>?>(null) }
    var showMapSummary by remember { mutableStateOf(false) }
    var detailShift by remember { mutableStateOf<ShiftDto?>(null) }
    var reportShiftTarget by remember { mutableStateOf<ShiftDto?>(null) }
    var busyShiftId by remember { mutableStateOf<String?>(null) }
    var notificationsError by remember { mutableStateOf<String?>(null) }

    fun toggleSavedShift(id: String, title: String) {
        val next = if (id in savedShiftIds) {
            undoRemovedSaved = id to title
            savedShiftIds - id
        } else {
            undoRemovedSaved = null
            savedShiftIds + id
        }
        savedShiftIds = next
        uiPrefs.edit().putStringSet("saved_shifts", next).apply()
    }

    fun triggerFirstApplyMilestone(status: String) {
        if (!uiPrefs.getBoolean("milestone_first_apply", false)) {
            uiPrefs.edit().putBoolean("milestone_first_apply", true).apply()
            milestoneNotice = "First Shift Application Sent!" to
                if (status == "CONFIRMED") "Instant Book locked your spot. Open Applications for geofence check-in."
                else "The employer received your application. Watch Applications for shortlist updates."
        }
    }

    // Attendance / GPS recovery
    var otpCheckInInput by remember { mutableStateOf("") }
    var qrScanShiftId by remember { mutableStateOf<String?>(null) }
    var qrScanIsCheckout by remember { mutableStateOf(false) }
    var attendanceBusyId by remember { mutableStateOf<String?>(null) }
    var gpsRecoveryMessage by remember { mutableStateOf<String?>(null) }

    // Profile & KYC
    var fullNameInput by remember { mutableStateOf("") }
    var collegeInput by remember { mutableStateOf("") }
    var preferredAreaInput by remember { mutableStateOf("") }
    var skillsInput by remember { mutableStateOf("") }
    var bioInput by remember { mutableStateOf("") }
    var profileSaving by remember { mutableStateOf(false) }
    var upiInput by remember { mutableStateOf("") }
    var upiSaving by remember { mutableStateOf(false) }

    var docType by remember { mutableStateOf("AADHAAR") }
    var docNumberInput by remember { mutableStateOf("") }
    var dobInput by remember { mutableStateOf("2001-06-15") }
    var showIdFrontDialog by remember { mutableStateOf(false) }
    var idFrontUploadedUrl by remember { mutableStateOf<String?>(null) }
    var idFrontUploading by remember { mutableStateOf(false) }
    var showSelfieDialog by remember { mutableStateOf(false) }
    var selfieUploadedUrl by remember { mutableStateOf<String?>(null) }
    var selfieUploading by remember { mutableStateOf(false) }
    var kycSubmitting by remember { mutableStateOf(false) }
    var weekendAvailable by remember { mutableStateOf(true) }
    var pushRegisteredNote by remember { mutableStateOf<String?>(null) }
    var pushBusy by remember { mutableStateOf(false) }
    var busySecondaryKey by remember { mutableStateOf<String?>(null) }

    fun handleFailure(t: Throwable): String {
        val fail = ApiErrorMapper.fromThrowable(t)
        if (fail is ApiFailure.ExpiredSession) {
            SessionStore.expireWithMessage(fail.userMessage)
            onSessionInvalid()
        }
        return fail.userMessage
    }

    suspend fun loadFeedSection() {
        feedLoading = true
        feedError = null
        try {
            if (cities.isEmpty()) {
                val cat = ApiClient.api.getCatalog()
                cities = cat.cities
                if (selectedCity == null) selectedCity = cat.cities.firstOrNull()
            }
            val loc = locationHelper.fetchCurrentLocation()
            locationResult = loc
            val city = selectedCity
            val coords = LocationPolicy.resolveFeedCoordinates(
                result = loc,
                cityLat = city?.lat ?: 12.9716,
                cityLng = city?.lng ?: 77.5946,
                cityName = city?.name ?: "Selected City",
            )
            feed = ApiClient.api.getShiftFeed(
                lat = if (coords.usingCityFallback && city != null) null else coords.lat,
                lng = if (coords.usingCityFallback && city != null) null else coords.lng,
                cityId = if (coords.usingCityFallback) city?.id else null,
                radiusKm = radiusKm,
                minPay = minPay,
                instantBook = if (instantOnly) true else null,
            )
        } catch (t: Throwable) {
            feedError = handleFailure(t)
        } finally {
            feedLoading = false
        }
    }

    suspend fun loadProfileSection() {
        profileLoading = true
        profileError = null
        try {
            val me = ApiClient.api.getWorkerMe()
            workerMe = me
            fullNameInput = me.fullName
            collegeInput = me.collegeName.orEmpty()
            preferredAreaInput = me.preferredArea.orEmpty()
            skillsInput = me.skills.joinToString(", ")
            bioInput = me.bio
            me.availability?.let { avail ->
                weekendAvailable = !avail["sat"].isNullOrEmpty() || !avail["sun"].isNullOrEmpty()
            }
            notifications = runCatching { ApiClient.api.getNotifications().notifications }.getOrDefault(emptyList())
        } catch (t: Throwable) {
            profileError = handleFailure(t)
        } finally {
            profileLoading = false
        }
    }

    suspend fun loadWalletSection() {
        walletLoading = true
        walletError = null
        try {
            val wal = ApiClient.api.getWallet()
            wallet = wal
            upiInput = wal.upiVpa.orEmpty()
        } catch (t: Throwable) {
            walletError = handleFailure(t)
        } finally {
            walletLoading = false
        }
    }

    fun refreshAllSections() {
        scope.launch { loadFeedSection() }
        scope.launch { loadProfileSection() }
        scope.launch { loadWalletSection() }
    }

    val locationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        scope.launch { loadFeedSection() }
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

    val idFrontGalleryLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent(),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        idFrontUploading = true
        scope.launch {
            try {
                val b64 = withContext(Dispatchers.IO) {
                    context.contentResolver.openInputStream(uri)?.use { stream ->
                        val bmp = BitmapFactory.decodeStream(stream)
                            ?: error("Could not decode selected image")
                        val baos = ByteArrayOutputStream()
                        bmp.compress(Bitmap.CompressFormat.JPEG, 80, baos)
                        "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                    } ?: error("Unable to read selected image")
                }
                val up = ApiClient.api.uploadKycImage(KycUploadReq("front", b64))
                idFrontUploadedUrl = up.fileUrl
                onStatusBanner("$docType front uploaded securely.")
            } catch (t: Throwable) {
                onStatusBanner(handleFailure(t))
            } finally {
                idFrontUploading = false
            }
        }
    }

    LaunchedEffect(refreshSignal) {
        refreshAllSections()
    }

    if (qrScanShiftId != null) {
        QrScannerDialog(
            onQrDetected = { qrPayload ->
                val targetId = qrScanShiftId!!
                val checkout = qrScanIsCheckout
                qrScanShiftId = null
                scope.launch {
                    attendanceBusyId = targetId
                    try {
                        val loc = locationHelper.fetchCurrentLocation()
                        if (!LocationPolicy.canUseForAttendance(loc)) {
                            gpsRecoveryMessage = LocationPolicy.attendanceBlockedMessage(loc)
                            return@launch
                        }
                        val gps = loc as LocationResult.Success
                        val res = if (checkout) {
                            ApiClient.api.checkOut(CheckInReq(targetId, gps.lat, gps.lng, gps.isMock, "QR", qrPayload))
                        } else {
                            ApiClient.api.checkIn(CheckInReq(targetId, gps.lat, gps.lng, gps.isMock, "QR", qrPayload))
                        }
                        onStatusBanner("${if (checkout) "Checked Out" else "Checked In"} via QR at ${res.distanceM}m.")
                        loadProfileSection()
                    } catch (t: Throwable) {
                        onStatusBanner(handleFailure(t))
                    } finally {
                        attendanceBusyId = null
                    }
                }
            },
            onDismiss = { qrScanShiftId = null },
        )
    }

    if (showIdFrontDialog) {
        IdFrontCaptureDialog(
            docType = docType,
            onCapturedBase64 = { b64 ->
                showIdFrontDialog = false
                idFrontUploading = true
                scope.launch {
                    try {
                        val up = ApiClient.api.uploadKycImage(KycUploadReq("front", b64))
                        idFrontUploadedUrl = up.fileUrl
                        onStatusBanner("$docType front captured & uploaded securely.")
                    } catch (t: Throwable) {
                        onStatusBanner(handleFailure(t))
                    } finally {
                        idFrontUploading = false
                    }
                }
            },
            onPickFromGallery = { idFrontGalleryLauncher.launch("image/*") },
            onDismiss = { showIdFrontDialog = false },
        )
    }

    if (showSelfieDialog) {
        SelfieLivenessDialog(
            onCapturedBase64 = { b64 ->
                showSelfieDialog = false
                selfieUploading = true
                scope.launch {
                    try {
                        val up = ApiClient.api.uploadKycImage(KycUploadReq("selfie", b64))
                        selfieUploadedUrl = up.fileUrl
                        onStatusBanner("Live selfie captured & uploaded securely.")
                    } catch (t: Throwable) {
                        onStatusBanner(handleFailure(t))
                    } finally {
                        selfieUploading = false
                    }
                }
            },
            onDismiss = { showSelfieDialog = false },
        )
    }

    gpsRecoveryMessage?.let { msg ->
        AlertDialog(
            onDismissRequest = { gpsRecoveryMessage = null },
            title = { Text("Live GPS Required for Check-In") },
            text = { Text(msg, style = MaterialTheme.typography.bodySmall) },
            confirmButton = {
                Button(
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                    onClick = {
                        gpsRecoveryMessage = null
                        locationPermissionLauncher.launch(
                            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                        )
                    },
                ) { Text("Enable Location") }
            },
            dismissButton = {
                TextButton(
                    onClick = { gpsRecoveryMessage = null },
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                ) { Text("Close") }
            },
        )
    }

    detailShift?.let { shift ->
        val win = ShiftTimeFormatter.formatWindow(shift.startAt, shift.endAt, shift.timezone)
        val spotsText = ShiftCapacityHelper.spotsLabel(shift.requiredHeadcount, shift.filledHeadcount, shift.remainingSpots)
        val isFull = ShiftCapacityHelper.isFull(shift.requiredHeadcount, shift.filledHeadcount, shift.remainingSpots)
        val workerVerified = workerMe?.kycStatus == "VERIFIED" || workerMe?.verifiedBadge == true

        ModalBottomSheet(onDismissRequest = { detailShift = null }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Top) {
                    Column(Modifier.weight(1f)) {
                        Text(shift.title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.semantics { heading() })
                        Text(
                            "${shift.business?.companyName ?: "Verified Partner"}${if (shift.business?.kycStatus == "VERIFIED") " · Verified Employer" else ""}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                    Text(
                        "₹${shift.payRate.toInt()}/${if (shift.payType == "FIXED") "shift" else "hr"}",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AssistChip(onClick = {}, label = { Text(spotsText) })
                    AssistChip(onClick = {}, label = { Text("${win.dateLabel} · ${win.timeRangeLabel}") })
                }
                Text("Timezone: ${win.timezoneId}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)

                if (!workerVerified) {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("18+ KYC Verification Required", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            Text("Complete your identity verification in Profile before applying.", style = MaterialTheme.typography.bodySmall)
                            OutlinedButton(
                                onClick = {
                                    detailShift = null
                                    onNavigateTab(3)
                                },
                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                            ) { Text("Go to Verification") }
                        }
                    }
                }

                Text("Duties & Role (${shift.roleName})", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                Text(shift.description, style = MaterialTheme.typography.bodyMedium)
                Text("Dress Code: ${shift.dressCode}", style = MaterialTheme.typography.bodySmall)

                Text("Venue & Arrival Guidance", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                Text(
                    "${shift.venue?.name ?: ""} — ${shift.venue?.address ?: ""}",
                    style = MaterialTheme.typography.bodySmall,
                )
                Text(
                    "Arrive 15 mins early. Check-in requires live GPS within ${shift.venue?.geofenceRadiusM ?: 100}m + manager QR/OTP.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                val myApp = shift.myApplication
                if (myApp != null) {
                    AssistChip(onClick = {}, label = { Text("Application Status: ${myApp.status}") })
                    if (myApp.status in listOf("APPLIED", "SHORTLISTED", "CONFIRMED")) {
                        HoldToConfirmButton(
                            label = "Hold to Withdraw Application",
                            holdingLabel = "Hold to release spot…",
                            dialogTitle = "Withdraw Application?",
                            dialogMessage = if (myApp.status == "CONFIRMED") {
                                "You are CONFIRMED for this shift. Withdrawing releases your spot and may affect reliability."
                            } else {
                                "Withdraw your application for this shift?"
                            },
                            confirmLabel = "Withdraw",
                            enabled = busyShiftId != shift.id,
                            modifier = Modifier.fillMaxWidth(),
                            onConfirm = {
                                busyShiftId = shift.id
                                scope.launch {
                                    try {
                                        ApiClient.api.withdrawApplication(shift.id)
                                        onStatusBanner("Application withdrawn.")
                                        detailShift = null
                                        loadFeedSection()
                                        loadProfileSection()
                                    } catch (t: Throwable) {
                                        onStatusBanner(handleFailure(t))
                                    } finally {
                                        busyShiftId = null
                                    }
                                }
                            },
                        )
                    }
                } else {
                    Button(
                        enabled = !isFull && busyShiftId != shift.id,
                        modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                        onClick = {
                            busyShiftId = shift.id
                            scope.launch {
                                try {
                                    val app = ApiClient.api.applyToShift(shift.id)
                                    onStatusBanner(
                                        if (app.alreadyApplied == true) "You've already applied to this shift (${app.status})."
                                        else "Application submitted! Status: ${app.status}",
                                    )
                                    if (app.alreadyApplied != true) triggerFirstApplyMilestone(app.status)
                                    detailShift = null
                                    loadFeedSection()
                                    loadProfileSection()
                                } catch (t: Throwable) {
                                    onStatusBanner(handleFailure(t))
                                } finally {
                                    busyShiftId = null
                                }
                            }
                        },
                    ) {
                        Text(
                            when {
                                busyShiftId == shift.id -> "Submitting..."
                                isFull -> "Shift Full"
                                shift.instantBook -> "Instant Book Shift"
                                else -> "Apply for Shift"
                            },
                        )
                    }
                }

                TextButton(
                    onClick = { reportShiftTarget = shift },
                    modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                ) {
                    Icon(Icons.Default.Flag, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Report Listing")
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }

    reportShiftTarget?.let { target ->
        var reasonCat by remember { mutableStateOf("MISLEADING_PAY") }
        var details by remember { mutableStateOf("") }
        var reporting by remember { mutableStateOf(false) }
        var reportErr by remember { mutableStateOf<String?>(null) }

        AlertDialog(
            onDismissRequest = { if (!reporting) reportShiftTarget = null },
            title = { Text("Report Listing") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Report \"${target.title}\" to Trust & Safety:", style = MaterialTheme.typography.bodySmall)
                    listOf(
                        "MISLEADING_PAY" to "Misleading pay or hours",
                        "UNSAFE_VENUE" to "Unsafe venue or duties",
                        "SPAM_SCAM" to "Spam or off-platform fee request",
                        "OTHER" to "Other policy concern",
                    ).forEach { (key, label) ->
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 48.dp)
                                .selectable(
                                    selected = reasonCat == key,
                                    onClick = { reasonCat = key },
                                    role = Role.RadioButton,
                                ),
                        ) {
                            RadioButton(selected = reasonCat == key, onClick = null)
                            Spacer(Modifier.width(8.dp))
                            Text(label, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    OutlinedTextField(
                        value = details,
                        onValueChange = { details = it },
                        label = { Text("Additional details (optional)") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    reportErr?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                }
            },
            confirmButton = {
                Button(
                    enabled = !reporting,
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                    onClick = {
                        reporting = true
                        reportErr = null
                        scope.launch {
                            try {
                                ApiClient.api.reportShift(target.id, ReportShiftReq(reasonCat, details.trim()))
                                reportShiftTarget = null
                                onStatusBanner("Report submitted to Trust & Safety.")
                            } catch (t: Throwable) {
                                reportErr = handleFailure(t)
                            } finally {
                                reporting = false
                            }
                        }
                    },
                ) { Text(if (reporting) "Submitting..." else "Submit Report") }
            },
            dismissButton = {
                TextButton(
                    enabled = !reporting,
                    onClick = { reportShiftTarget = null },
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                ) { Text("Cancel") }
            },
        )
    }

    when (activeTab) {
        // Tab 0: Find Shifts
        0 -> {
            val coordsInfo = LocationPolicy.resolveFeedCoordinates(
                result = locationResult,
                cityLat = selectedCity?.lat ?: 12.9716,
                cityLng = selectedCity?.lng ?: 77.5946,
                cityName = selectedCity?.name ?: "Selected City",
            )
            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (coordsInfo.statusNote != null) {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                        Row(
                            Modifier.padding(10.dp).fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                coordsInfo.statusNote,
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.weight(1f),
                            )
                            if (locationResult is LocationResult.PermissionDenied) {
                                TextButton(
                                    onClick = {
                                        locationPermissionLauncher.launch(
                                            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                                        )
                                    },
                                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                ) { Text("Grant GPS") }
                            }
                        }
                    }
                }

                if (cities.isNotEmpty()) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(cities) { city ->
                            FilterChip(
                                selected = selectedCity?.id == city.id,
                                onClick = {
                                    selectedCity = city
                                    scope.launch { loadFeedSection() }
                                },
                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                label = { Text(city.name) },
                            )
                        }
                    }
                }

                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    item {
                        FilterChip(
                            selected = instantOnly,
                            onClick = { instantOnly = !instantOnly; scope.launch { loadFeedSection() } },
                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                            label = { Text("Instant") },
                        )
                    }
                    item {
                        FilterChip(
                            selected = radiusKm <= 10.0,
                            onClick = { radiusKm = if (radiusKm <= 10.0) 30.0 else 10.0; scope.launch { loadFeedSection() } },
                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                            label = { Text("${radiusKm.toInt()}km") },
                        )
                    }
                    item {
                        FilterChip(
                            selected = minPay >= 200.0,
                            onClick = { minPay = if (minPay >= 200.0) 0.0 else 200.0; scope.launch { loadFeedSection() } },
                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                            label = { Text("₹200+") },
                        )
                    }
                    item {
                        FilterChip(
                            selected = savedOnly,
                            onClick = { savedOnly = !savedOnly },
                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                            label = { Text("Saved (${savedShiftIds.size})") },
                        )
                    }
                    item {
                        FilterChip(
                            selected = showMapSummary,
                            onClick = { showMapSummary = !showMapSummary },
                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                            label = { Text(if (showMapSummary) "List" else "Pins") },
                        )
                    }
                }

                milestoneNotice?.let { (mTitle, mDetail) ->
                    MilestoneBurstBanner(title = mTitle, detail = mDetail, onDismiss = { milestoneNotice = null })
                }

                undoRemovedSaved?.let { (removedId, removedTitle) ->
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                        Row(
                            Modifier.padding(horizontal = 12.dp, vertical = 6.dp).fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Removed \"$removedTitle\" from saved.", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                            TextButton(
                                onClick = { toggleSavedShift(removedId, removedTitle) },
                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                            ) { Text("Undo") }
                        }
                    }
                }

                feedError?.let { err ->
                    SectionErrorCard(message = err, onRetry = { scope.launch { loadFeedSection() } })
                }

                val visibleFeed = if (savedOnly) feed.filter { it.id in savedShiftIds } else feed
                if (feedLoading && feed.isEmpty()) {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        items(3) { SkeletonShiftCard() }
                    }
                } else if (visibleFeed.isEmpty() && feedError == null) {
                    if (savedOnly) {
                        EmptyStateCard(
                            title = "No saved shifts yet",
                            description = "Tap Bookmark or swipe left on a shift card to save shifts for later.",
                            actionLabel = "Show All Shifts",
                            onAction = { savedOnly = false },
                        )
                    } else {
                        EmptyStateCard(
                            title = "No matching shifts nearby",
                            description = "Try expanding your radius to 50km, clearing filters, or selecting another city.",
                            actionLabel = "Expand to 50km",
                            onAction = { radiusKm = 50.0; minPay = 0.0; instantOnly = false; scope.launch { loadFeedSection() } },
                        )
                    }
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        items(visibleFeed, key = { it.id }) { s ->
                            val win = ShiftTimeFormatter.formatWindow(s.startAt, s.endAt, s.timezone)
                            val spotsLabel = ShiftCapacityHelper.spotsLabel(s.requiredHeadcount, s.filledHeadcount, s.remainingSpots)
                            val isFull = ShiftCapacityHelper.isFull(s.requiredHeadcount, s.filledHeadcount, s.remainingSpots)
                            val isSaved = s.id in savedShiftIds

                            SwipeActionRow(
                                actionLabel = if (isSaved) "Remove" else "Save",
                                isDestructive = isSaved,
                                onAction = { toggleSavedShift(s.id, s.title) },
                            ) {
                            OutlinedCard(
                                onClick = { detailShift = s },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .semantics { contentDescription = "Shift ${s.title}, ₹${s.payRate.toInt()}, $spotsLabel" },
                                shape = RoundedCornerShape(16.dp),
                                border = StitchTokens.cardBorder(),
                                colors = CardDefaults.outlinedCardColors(containerColor = MaterialTheme.colorScheme.surface),
                            ) {
                                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Top) {
                                        Column(Modifier.weight(1f).padding(end = 8.dp)) {
                                            Text(s.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                            Text(
                                                "${s.business?.companyName ?: ""}${if (s.business?.kycStatus == "VERIFIED") " · Verified" else ""}",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MaterialTheme.colorScheme.primary,
                                            )
                                        }
                                        Text(
                                            "₹${s.payRate.toInt()}/${if (s.payType == "FIXED") "shift" else "hr"}",
                                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                                            color = MaterialTheme.colorScheme.primary,
                                        )
                                    }
                                    Text(
                                        "${win.dateLabel} · ${win.timeRangeLabel} (${win.timezoneId})",
                                        style = MaterialTheme.typography.bodySmall,
                                    )
                                    val pinNote = if (showMapSummary && s.venue != null) " · (${s.venue.lat}, ${s.venue.lng})" else ""
                                    Text(
                                        "${s.venue?.name ?: ""} · ${s.distanceKm ?: 0.0} km · $spotsLabel$pinNote",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                        IconButton(
                                            onClick = { toggleSavedShift(s.id, s.title) },
                                            modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
                                        ) {
                                            Icon(
                                                if (isSaved) Icons.Default.Bookmark else Icons.Default.BookmarkBorder,
                                                contentDescription = if (isSaved) "Remove from saved shifts" else "Save shift",
                                                tint = if (isSaved) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                        if (s.myApplication != null) {
                                            AssistChip(onClick = { detailShift = s }, label = { Text("Status: ${s.myApplication.status}") })
                                        } else {
                                            Button(
                                                enabled = !isFull && busyShiftId != s.id,
                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                onClick = {
                                                    busyShiftId = s.id
                                                    scope.launch {
                                                        try {
                                                            val app = ApiClient.api.applyToShift(s.id)
                                                            onStatusBanner(
                                                                if (app.alreadyApplied == true) "Already applied (${app.status})."
                                                                else "Applied! Status: ${app.status}",
                                                            )
                                                            if (app.alreadyApplied != true) triggerFirstApplyMilestone(app.status)
                                                            loadFeedSection()
                                                            loadProfileSection()
                                                        } catch (t: Throwable) {
                                                            onStatusBanner(handleFailure(t))
                                                        } finally {
                                                            busyShiftId = null
                                                        }
                                                    }
                                                },
                                            ) {
                                                Text(
                                                    when {
                                                        busyShiftId == s.id -> "Applying..."
                                                        isFull -> "Shift Full"
                                                        s.instantBook -> "Instant Book"
                                                        else -> "Apply"
                                                    },
                                                )
                                            }
                                        }
                                        OutlinedButton(
                                            onClick = { detailShift = s },
                                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                        ) { Text("Details") }
                                    }
                                }
                            }
                            }
                        }
                    }
                }
            }
        }

        // Tab 1: Applications & Geofenced Check-In
        1 -> {
            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "Applications & Geofenced Check-In (≤100m)",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.semantics { heading() },
                )
                profileError?.let { err ->
                    SectionErrorCard(message = err, onRetry = { scope.launch { loadProfileSection() } })
                }
                OutlinedTextField(
                    value = otpCheckInInput,
                    onValueChange = { otpCheckInInput = it },
                    label = { Text("Manager 4-Digit Kiosk OTP") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                if (profileLoading && workerMe == null) {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(2) { SkeletonShiftCard() }
                    }
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(workerMe?.applications ?: emptyList(), key = { it.id }) { app ->
                            val win = app.shift?.let { ShiftTimeFormatter.formatWindow(it.startAt, it.endAt, it.timezone) }
                            OutlinedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), border = StitchTokens.cardBorder()) {
                                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(app.shift?.title ?: "Shift", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                    win?.let { Text("${it.dateLabel} · ${it.timeRangeLabel}", style = MaterialTheme.typography.bodySmall) }
                                    Text("Status: ${app.status}", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                                    app.shift?.venue?.let { v ->
                                        Text("${v.name} · ${v.address}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                        if (app.status in listOf("APPLIED", "SHORTLISTED", "CONFIRMED")) {
                                            HoldToConfirmButton(
                                                label = "Hold to Withdraw",
                                                holdingLabel = "Hold…",
                                                dialogTitle = "Withdraw Application?",
                                                dialogMessage = if (app.status == "CONFIRMED") {
                                                    "You are already CONFIRMED for this shift. Withdrawing releases your spot."
                                                } else {
                                                    "Withdraw your application for this shift?"
                                                },
                                                confirmLabel = "Withdraw",
                                                enabled = attendanceBusyId != app.shiftId,
                                                onConfirm = {
                                                    attendanceBusyId = app.shiftId
                                                    scope.launch {
                                                        try {
                                                            ApiClient.api.withdrawApplication(app.shiftId)
                                                            onStatusBanner("Withdrawn from shift.")
                                                            loadProfileSection()
                                                            loadFeedSection()
                                                        } catch (t: Throwable) {
                                                            onStatusBanner(handleFailure(t))
                                                        } finally {
                                                            attendanceBusyId = null
                                                        }
                                                    }
                                                },
                                            )
                                        }
                                        if (app.status == "SHORTLISTED" || app.status == "CONFIRMED") {
                                            OutlinedButton(
                                                enabled = attendanceBusyId != app.shiftId,
                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                onClick = {
                                                    attendanceBusyId = app.shiftId
                                                    scope.launch {
                                                        try {
                                                            ApiClient.api.confirmLockIn(app.shiftId, mapOf("enRoute" to true))
                                                            onStatusBanner("Marked En Route!")
                                                            loadProfileSection()
                                                        } catch (t: Throwable) {
                                                            onStatusBanner(handleFailure(t))
                                                        } finally {
                                                            attendanceBusyId = null
                                                        }
                                                    }
                                                },
                                            ) { Text("En Route") }
                                        }
                                    }
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        if (app.status == "CONFIRMED" || app.status == "EN_ROUTE") {
                                            Button(
                                                enabled = attendanceBusyId != app.shiftId,
                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                onClick = {
                                                    attendanceBusyId = app.shiftId
                                                    scope.launch {
                                                        try {
                                                            val loc = locationHelper.fetchCurrentLocation()
                                                            if (!LocationPolicy.canUseForAttendance(loc)) {
                                                                gpsRecoveryMessage = LocationPolicy.attendanceBlockedMessage(loc)
                                                                return@launch
                                                            }
                                                            val gps = loc as LocationResult.Success
                                                            val res = ApiClient.api.checkIn(CheckInReq(app.shiftId, gps.lat, gps.lng, gps.isMock, "OTP", otpCheckInInput.trim()))
                                                            onStatusBanner("Checked In at ${res.distanceM}m!")
                                                            loadProfileSection()
                                                        } catch (t: Throwable) {
                                                            onStatusBanner(handleFailure(t))
                                                        } finally {
                                                            attendanceBusyId = null
                                                        }
                                                    }
                                                },
                                            ) { Text("OTP In") }
                                            FilledTonalButton(
                                                enabled = attendanceBusyId != app.shiftId,
                                                onClick = { qrScanShiftId = app.shiftId; qrScanIsCheckout = false },
                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                            ) { Text("Scan QR") }
                                        }
                                        if (app.status == "CHECKED_IN") {
                                            Button(
                                                enabled = attendanceBusyId != app.shiftId,
                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                onClick = {
                                                    attendanceBusyId = app.shiftId
                                                    scope.launch {
                                                        try {
                                                            val loc = locationHelper.fetchCurrentLocation()
                                                            if (!LocationPolicy.canUseForAttendance(loc)) {
                                                                gpsRecoveryMessage = LocationPolicy.attendanceBlockedMessage(loc)
                                                                return@launch
                                                            }
                                                            val gps = loc as LocationResult.Success
                                                            val res = ApiClient.api.checkOut(CheckInReq(app.shiftId, gps.lat, gps.lng, gps.isMock, "OTP", otpCheckInInput.trim()))
                                                            onStatusBanner("Checked Out (${res.distanceM}m)")
                                                            loadProfileSection()
                                                        } catch (t: Throwable) {
                                                            onStatusBanner(handleFailure(t))
                                                        } finally {
                                                            attendanceBusyId = null
                                                        }
                                                    }
                                                },
                                            ) { Text("OTP Out") }
                                            FilledTonalButton(
                                                enabled = attendanceBusyId != app.shiftId,
                                                onClick = { qrScanShiftId = app.shiftId; qrScanIsCheckout = true },
                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                            ) { Text("Scan Out") }
                                        }
                                        if (app.status == "SETTLED") {
                                            OutlinedButton(
                                                enabled = busySecondaryKey != "rate-${app.id}",
                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                onClick = {
                                                    busySecondaryKey = "rate-${app.id}"
                                                    scope.launch {
                                                        try {
                                                            ApiClient.api.submitReview(app.id, mapOf("rating" to 5, "comment" to "Great team!"))
                                                            onStatusBanner("Rated business 5 stars!")
                                                        } catch (t: Throwable) {
                                                            onStatusBanner(handleFailure(t))
                                                        } finally {
                                                            busySecondaryKey = null
                                                        }
                                                    }
                                                },
                                            ) { Text(if (busySecondaryKey == "rate-${app.id}") "Rating..." else "Rate 5★") }
                                            TextButton(
                                                enabled = busySecondaryKey != "dispute-${app.id}",
                                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                                onClick = {
                                                    busySecondaryKey = "dispute-${app.id}"
                                                    scope.launch {
                                                        try {
                                                            ApiClient.api.raiseDispute(mapOf("applicationId" to app.id, "category" to "ATTENDANCE_MISMATCH", "description" to "Review requested via mobile"))
                                                            onStatusBanner("Dispute ticket filed!")
                                                        } catch (t: Throwable) {
                                                            onStatusBanner(handleFailure(t))
                                                        } finally {
                                                            busySecondaryKey = null
                                                        }
                                                    }
                                                },
                                            ) { Text(if (busySecondaryKey == "dispute-${app.id}") "Filing..." else "Dispute") }
                                        }
                                    }
                                }
                            }
                        }
                        item { SupportLinksRow() }
                    }
                }
            }
        }

        // Tab 2: Wallet & Transfers
        2 -> {
            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "Wallet & Direct UPI Payouts",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.semantics { heading() },
                )
                walletError?.let { err ->
                    SectionErrorCard(message = err, onRetry = { scope.launch { loadWalletSection() } })
                }
                if (walletLoading && wallet == null) {
                    SkeletonShiftCard()
                } else {
                    OutlinedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), border = StitchTokens.cardBorder()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                "Settled Balance: ₹${wallet?.balance ?: 0.0}",
                                style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                            )
                            Text(
                                "Reliability Score: ${workerMe?.reliabilityScore ?: 85.0}/100 (${workerMe?.tier ?: "STANDARD"})",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = upiInput,
                            onValueChange = { upiInput = it },
                            label = { Text("UPI ID (e.g. name@okaxis)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        Button(
                            enabled = !upiSaving,
                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                            onClick = {
                                upiSaving = true
                                scope.launch {
                                    try {
                                        ApiClient.api.updateUpi(mapOf("upiVpa" to upiInput.trim()))
                                        onStatusBanner("UPI payout account verified!")
                                        loadWalletSection()
                                    } catch (t: Throwable) {
                                        onStatusBanner(handleFailure(t))
                                    } finally {
                                        upiSaving = false
                                    }
                                }
                            },
                        ) { Text(if (upiSaving) "Saving" else "Save") }
                    }
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(wallet?.payoutTransfers ?: emptyList(), key = { it.id }) { trf ->
                            val state = CheckoutStateMapper.mapTransferState("SETTLED", trf.status, trf.utr, trf.failureReason, trf.id)
                            OutlinedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), border = StitchTokens.cardBorder()) {
                                Row(Modifier.padding(14.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text("${trf.upiVpa ?: "Wallet"} · ${trf.status}", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                                        Text(
                                            CheckoutStateMapper.formatWorkerTransferLabel(trf),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = if (state is PaymentDisplayState.FailedTransfer) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    Text(
                                        "+₹${trf.amountInr}",
                                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                }
                            }
                        }
                        items(wallet?.transactions ?: emptyList(), key = { it.id }) { tx ->
                            OutlinedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), border = StitchTokens.cardBorder()) {
                                Row(Modifier.padding(14.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text(tx.description, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                                    Text(
                                        "+₹${tx.amount}",
                                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Tab 3: Profile, KYC, Push, Theme, Support, Account Deletion
        else -> {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .imePadding()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Text(
                    "Worker Profile & 18+ KYC",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.semantics { heading() },
                )

                profileError?.let { err ->
                    SectionErrorCard(message = err, onRetry = { scope.launch { loadProfileSection() } })
                }

                // Profile Details Card (PS-12)
                OutlinedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), border = StitchTokens.cardBorder()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Profile Details", style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
                        OutlinedTextField(value = fullNameInput, onValueChange = { fullNameInput = it }, label = { Text("Full Name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = collegeInput, onValueChange = { collegeInput = it }, label = { Text("College / Institution") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = preferredAreaInput, onValueChange = { preferredAreaInput = it }, label = { Text("Preferred Work Area") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = skillsInput, onValueChange = { skillsInput = it }, label = { Text("Skills (comma-separated)") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = bioInput, onValueChange = { bioInput = it }, label = { Text("Short Bio") }, modifier = Modifier.fillMaxWidth())
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                        ) {
                            Text("Available Sat–Sun", style = MaterialTheme.typography.bodyMedium)
                            Switch(
                                checked = weekendAvailable,
                                onCheckedChange = { weekendAvailable = it },
                                modifier = Modifier.semantics { contentDescription = "Available Saturday and Sunday" },
                            )
                        }
                        Button(
                            enabled = !profileSaving,
                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                            onClick = {
                                profileSaving = true
                                scope.launch {
                                    try {
                                        val avail = if (weekendAvailable) mapOf("sat" to listOf("08:00-23:00"), "sun" to listOf("08:00-23:00")) else emptyMap()
                                        val skillList = skillsInput.split(",").map { it.trim() }.filter { it.isNotEmpty() }
                                        ApiClient.api.updateWorkerMe(
                                            mapOf(
                                                "fullName" to fullNameInput.trim(),
                                                "collegeName" to collegeInput.trim(),
                                                "preferredArea" to preferredAreaInput.trim(),
                                                "skills" to skillList,
                                                "bio" to bioInput.trim(),
                                                "availability" to avail,
                                            ),
                                        )
                                        onStatusBanner("Profile updated!")
                                        loadProfileSection()
                                    } catch (t: Throwable) {
                                        onStatusBanner(handleFailure(t))
                                    } finally {
                                        profileSaving = false
                                    }
                                }
                            },
                        ) { Text(if (profileSaving) "Saving..." else "Save Profile") }
                    }
                }

                // KYC Verification & Rejection Resubmit (PS-12)
                OutlinedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), border = StitchTokens.cardBorder()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("18+ Identity Verification (KYC)", style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
                        Text("Status: ${workerMe?.kycStatus ?: "UNVERIFIED"} · Badge: ${if (workerMe?.verifiedBadge == true) "Active" else "Pending"}")
                        PartShiftStepProgress(
                            currentStep = when {
                                workerMe?.kycStatus == "VERIFIED" -> 4
                                selfieUploadedUrl != null -> 3
                                idFrontUploadedUrl != null -> 2
                                else -> 1
                            },
                            totalSteps = 4,
                            label = if (workerMe?.kycStatus == "VERIFIED") "KYC Verified" else "e-KYC Progress",
                            indeterminate = kycSubmitting || idFrontUploading || selfieUploading,
                        )

                        val evidenceStat = workerMe?.latestKycSubmission?.evidenceStatus ?: workerMe?.evidenceStatus
                        if (evidenceStat == "LEGACY_REUPLOAD_REQUIRED") {
                            Text(
                                "KYC Evidence: Re-upload ID front & selfie to encrypted vault.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error,
                            )
                        }
                        val latestDecision = workerMe?.decisionHistory?.firstOrNull()
                        if (latestDecision != null) {
                            Text(
                                "Last Decision: ${latestDecision.decision}${latestDecision.note?.let { " — $it" } ?: ""}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        val rejectedNote = workerMe?.latestKycSubmission?.reviewerNote
                        if (workerMe?.kycStatus == "REJECTED" || workerMe?.latestKycSubmission?.status == "REJECTED") {
                            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text("Action Needed — Verification Rejected", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onErrorContainer)
                                    Text(rejectedNote ?: "Please upload a clearer ID and live selfie.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onErrorContainer)
                                }
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(selected = docType == "AADHAAR", onClick = { docType = "AADHAAR" }, modifier = Modifier.defaultMinSize(minHeight = 48.dp), label = { Text("Aadhaar") })
                            FilterChip(selected = docType == "PAN", onClick = { docType = "PAN" }, modifier = Modifier.defaultMinSize(minHeight = 48.dp), label = { Text("PAN") })
                        }
                        val cleanDoc = docNumberInput.trim().uppercase()
                        val docValid = if (docType == "AADHAAR") cleanDoc.length == 12 && cleanDoc.all { it.isDigit() }
                        else Regex("^[A-Z]{5}[0-9]{4}[A-Z]$").matches(cleanDoc)
                        OutlinedTextField(
                            value = docNumberInput,
                            onValueChange = { docNumberInput = it },
                            isError = docNumberInput.isNotBlank() && !docValid,
                            label = { Text("$docType Number") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        ValidatedInputFeedback(
                            errorText = if (docNumberInput.isNotBlank() && !docValid) {
                                if (docType == "AADHAAR") "Enter a 12-digit Aadhaar number." else "PAN must match AAAAA9999A (e.g. ABCDE1234F)."
                            } else null,
                            successText = if (docValid) "$docType format valid" else null,
                        )
                        OutlinedTextField(value = dobInput, onValueChange = { dobInput = it }, label = { Text("Date of Birth (YYYY-MM-DD, 18+)") }, singleLine = true, modifier = Modifier.fillMaxWidth())

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            OutlinedButton(
                                enabled = !idFrontUploading && !kycSubmitting,
                                onClick = { showIdFrontDialog = true },
                                modifier = Modifier.weight(1f).defaultMinSize(minHeight = 48.dp),
                            ) {
                                Text(
                                    when {
                                        idFrontUploading -> "Uploading..."
                                        idFrontUploadedUrl != null -> "ID Front ✓"
                                        else -> "ID Front"
                                    },
                                )
                            }
                            OutlinedButton(
                                enabled = !selfieUploading && !kycSubmitting,
                                onClick = { showSelfieDialog = true },
                                modifier = Modifier.weight(1f).defaultMinSize(minHeight = 48.dp),
                            ) {
                                Text(
                                    when {
                                        selfieUploading -> "Uploading..."
                                        selfieUploadedUrl != null -> "Selfie ✓"
                                        else -> "Live Selfie"
                                    },
                                )
                            }
                        }
                        Button(
                            enabled = !kycSubmitting && !idFrontUploading && !selfieUploading,
                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                            onClick = {
                                if (docNumberInput.isBlank()) {
                                    onStatusBanner("Enter your $docType number before submitting.")
                                    return@Button
                                }
                                if (idFrontUploadedUrl.isNullOrBlank()) {
                                    onStatusBanner("Upload or capture your $docType front image before submitting.")
                                    return@Button
                                }
                                if (selfieUploadedUrl.isNullOrBlank()) {
                                    onStatusBanner("Capture your live selfie before submitting.")
                                    return@Button
                                }
                                kycSubmitting = true
                                scope.launch {
                                    try {
                                        ApiClient.api.submitKyc(
                                            KycSubmitReq(
                                                docType = docType,
                                                docNumber = docNumberInput.trim(),
                                                dob = dobInput.trim(),
                                                frontImageUrl = idFrontUploadedUrl,
                                                selfieImageUrl = selfieUploadedUrl,
                                            ),
                                        )
                                        onStatusBanner("KYC submitted for review!")
                                        loadProfileSection()
                                    } catch (t: Throwable) {
                                        onStatusBanner(handleFailure(t))
                                    } finally {
                                        kycSubmitting = false
                                    }
                                }
                            },
                        ) {
                            Text(
                                when {
                                    kycSubmitting -> "Submitting..."
                                    workerMe?.kycStatus == "REJECTED" -> "Fix & Resubmit"
                                    else -> "Submit e-KYC"
                                },
                            )
                        }
                    }
                }

                // Notifications & Push Token Hook (PS-14)
                OutlinedCard(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), border = StitchTokens.cardBorder()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Alerts & Push Notifications", style = MaterialTheme.typography.titleMedium, modifier = Modifier.semantics { heading() })
                        Text("Receive shift approvals, urgent backups, and payout confirmations via Push, WhatsApp & In-App.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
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

                        NotificationBatchSection(
                            notifications = notifications,
                            error = notificationsError,
                            onMarkRead = { id ->
                                ApiClient.api.markNotificationRead(id)
                                loadProfileSection()
                            },
                            onRefresh = { loadProfileSection() },
                        )
                    }
                }

                PartShiftBrandLockup(subtitle = "Worker App", modifier = Modifier.padding(top = 4.dp))

                ThemeSelectorCard(themeMode = themeMode, onThemeChange = onThemeChange)

                AccountDeletionSection(onSignedOutAfterDeletion = onSessionInvalid)

                SupportLinksRow()
            }
        }
    }
}
