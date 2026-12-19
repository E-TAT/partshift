package com.partshift.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.partshift.app.BuildConfig
import com.partshift.app.data.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AuthScreen(
    expiredMessage: String?,
    onDismissExpired: () -> Unit,
    onAuthenticated: (role: String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var role by remember { mutableStateOf("WORKER") }
    var phone by remember { mutableStateOf(if (BuildConfig.DEBUG) "+919777700001" else "+91") }
    var otp by remember { mutableStateOf("") }
    var otpSent by remember { mutableStateOf(false) }
    var otpChannel by remember { mutableStateOf("WhatsApp / SMS") }
    var maskedDestination by remember { mutableStateOf("") }
    var resendSeconds by remember { mutableIntStateOf(0) }
    var isSending by remember { mutableStateOf(false) }
    var isVerifying by remember { mutableStateOf(false) }
    var errorBanner by remember { mutableStateOf<String?>(null) }
    var providerUnavailable by remember { mutableStateOf(false) }

    LaunchedEffect(otpSent, resendSeconds) {
        if (otpSent && resendSeconds > 0) {
            delay(1000)
            resendSeconds -= 1
        }
    }

    suspend fun triggerSendOtp() {
        if (isSending) return
        val cleanPhone = phone.trim()
        if (cleanPhone.length < 10) {
            errorBanner = "Enter a valid phone number with country code (e.g. +919876543210)."
            return
        }
        isSending = true
        errorBanner = null
        providerUnavailable = false
        try {
            val res = ApiClient.api.sendOtp(OtpSendReq(cleanPhone, role))
            otpSent = true
            otpChannel = res.channel ?: "WhatsApp / SMS"
            maskedDestination = res.maskedDestination ?: cleanPhone.let {
                if (it.length > 4) "${it.take(3)} ••••• ${it.takeLast(4)}" else it
            }
            resendSeconds = (res.resendAfterSeconds ?: 30).coerceAtLeast(1)
            if (BuildConfig.DEBUG && !res.devOtp.isNullOrBlank()) {
                otp = res.devOtp
            }
        } catch (t: Throwable) {
            val failure = ApiErrorMapper.fromThrowable(t)
            when (failure) {
                is ApiFailure.ProviderUnavailable -> {
                    providerUnavailable = true
                    errorBanner = failure.userMessage
                }
                is ApiFailure.RateLimited -> {
                    resendSeconds = failure.retryAfterSeconds ?: 30
                    errorBanner = failure.userMessage
                }
                else -> errorBanner = failure.userMessage
            }
        } finally {
            isSending = false
        }
    }

    suspend fun triggerVerifyOtp() {
        if (isVerifying) return
        val cleanOtp = otp.trim()
        if (cleanOtp.length < 4) {
            errorBanner = "Enter the 6-digit OTP sent to your phone."
            return
        }
        isVerifying = true
        errorBanner = null
        try {
            val res = ApiClient.api.verifyOtp(OtpVerifyReq(phone.trim(), cleanOtp, role))
            SessionStore.save(res.accessToken, res.refreshToken, res.user.role, res.user.phone)
            onAuthenticated(res.user.role)
        } catch (t: Throwable) {
            errorBanner = ApiErrorMapper.fromThrowable(t).userMessage
        } finally {
            isVerifying = false
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    PartShiftBrandLockup(
                        modifier = Modifier.semantics { heading() },
                    )
                },
            )
        },
    ) { pad ->
        Column(
            modifier = Modifier
                .padding(pad)
                .fillMaxSize()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (!expiredMessage.isNullOrBlank()) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        Modifier.padding(12.dp).fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            expiredMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            modifier = Modifier.weight(1f),
                        )
                        TextButton(
                            onClick = onDismissExpired,
                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                        ) { Text("Dismiss") }
                    }
                }
            }

            Text(
                "Verified shift staffing, settled in real time.",
                style = MaterialTheme.typography.displaySmall,
                fontWeight = FontWeight.ExtraBold,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                "18+ KYC · 100m geofence QR · Direct UPI",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            // PS-01: Only WORKER and BUSINESS self-service roles are exposed publicly (no Admin self-signup)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = role == "WORKER",
                    enabled = !otpSent,
                    onClick = {
                        role = "WORKER"
                        if (BuildConfig.DEBUG) phone = "+919777700001"
                    },
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                    label = { Text("Worker Mode") },
                )
                FilterChip(
                    selected = role == "BUSINESS",
                    enabled = !otpSent,
                    onClick = {
                        role = "BUSINESS"
                        if (BuildConfig.DEBUG) phone = "+919888800001"
                    },
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                    label = { Text("Business Manager") },
                )
            }

            OutlinedCard(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                border = StitchTokens.cardBorder(),
            ) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    PartShiftStepProgress(
                        currentStep = if (otpSent) 2 else 1,
                        totalSteps = 2,
                        label = if (otpSent) "Verify OTP" else "Enter Mobile Number",
                        indeterminate = isSending || isVerifying,
                    )
                    if (!otpSent) {
                        val phoneValid = phone.trim().length >= 10 && phone.trim().drop(1).all { it.isDigit() }
                        OutlinedTextField(
                            value = phone,
                            onValueChange = {
                                phone = it
                                errorBanner = null
                            },
                            isError = !phoneValid && phone.length > 3,
                            label = { Text("Mobile Number (e.g. +919876543210)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                            singleLine = true,
                            modifier = Modifier
                                .fillMaxWidth()
                                .semantics { contentDescription = "Mobile number input" },
                        )
                        ValidatedInputFeedback(
                            helperText = if (phoneValid) "Ready to send OTP" else "Include country code (e.g. +91)",
                        )

                        errorBanner?.let { msg ->
                            SectionErrorCard(
                                message = msg,
                                onRetry = { scope.launch { triggerSendOtp() } },
                            )
                        }

                        Button(
                            enabled = !isSending,
                            onClick = { scope.launch { triggerSendOtp() } },
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 48.dp),
                        ) {
                            if (isSending) {
                                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
                                Spacer(Modifier.width(8.dp))
                            }
                            Text(if (isSending) "Sending OTP..." else "Send Verification OTP")
                        }

                        if (BuildConfig.DEBUG) {
                            HorizontalDivider()
                            Text(
                                "Debug Sandbox Shortcuts (hidden in release builds)",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                OutlinedButton(
                                    onClick = {
                                        role = "WORKER"
                                        phone = "+919777700001"
                                        otp = "123456"
                                        scope.launch { triggerVerifyOtp() }
                                    },
                                    modifier = Modifier.weight(1f).defaultMinSize(minHeight = 48.dp),
                                ) { Text("Demo Worker") }
                                OutlinedButton(
                                    onClick = {
                                        role = "BUSINESS"
                                        phone = "+919888800001"
                                        otp = "123456"
                                        scope.launch { triggerVerifyOtp() }
                                    },
                                    modifier = Modifier.weight(1f).defaultMinSize(minHeight = 48.dp),
                                ) { Text("Demo Manager") }
                            }
                        }
                    } else {
                        Text(
                            "Enter OTP sent via $otpChannel to $maskedDestination",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "Role: ${if (role == "WORKER") "Worker" else "Business Manager"}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            TextButton(
                                onClick = {
                                    otpSent = false
                                    otp = ""
                                    errorBanner = null
                                },
                                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                            ) { Text("Edit Number") }
                        }

                        OutlinedTextField(
                            value = otp,
                            onValueChange = {
                                otp = it
                                errorBanner = null
                            },
                            isError = otp.isNotEmpty() && otp.length !in 4..6,
                            label = { Text("6-Digit OTP") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                            singleLine = true,
                            modifier = Modifier
                                .fillMaxWidth()
                                .semantics { contentDescription = "6-digit OTP input" },
                        )
                        ValidatedInputFeedback(
                            successText = if (otp.trim().length == 6 && otp.trim().all { it.isDigit() }) "6-digit code ready" else null,
                        )

                        errorBanner?.let { msg ->
                            SectionErrorCard(
                                message = msg,
                                onRetry = {
                                    scope.launch {
                                        if (providerUnavailable) triggerSendOtp() else triggerVerifyOtp()
                                    }
                                },
                            )
                        }

                        Button(
                            enabled = !isVerifying,
                            onClick = { scope.launch { triggerVerifyOtp() } },
                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                        ) {
                            if (isVerifying) {
                                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
                                Spacer(Modifier.width(8.dp))
                            }
                            Text(if (isVerifying) "Verifying..." else "Verify OTP & Continue")
                        }

                        OutlinedButton(
                            enabled = resendSeconds == 0 && !isSending,
                            onClick = { scope.launch { triggerSendOtp() } },
                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                        ) {
                            Text(
                                if (resendSeconds > 0) "Resend OTP in ${resendSeconds}s"
                                else "Resend OTP",
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.weight(1f))
            SupportLinksRow()
        }
    }
}
