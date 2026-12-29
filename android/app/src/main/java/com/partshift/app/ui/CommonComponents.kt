package com.partshift.app.ui

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DeleteForever
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.HelpOutline
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.partshift.app.BuildConfig
import com.partshift.app.data.*
import kotlinx.coroutines.launch

fun hasNotificationPermission(context: Context): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
    }
    return NotificationManagerCompat.from(context).areNotificationsEnabled()
}

suspend fun syncPushTokenForRole(
    context: Context,
    role: String,
    force: Boolean = false,
): PushTokenProvider.TokenResolution? {
    val provider = PushTokenProvider.create(context)
    val resolved = provider.getOrCreateToken()
    if (!force && !provider.shouldSync(resolved.token, role)) {
        return resolved
    }
    val req = PushTokenReq(token = resolved.token, platform = "ANDROID_FCM")
    if (role == "WORKER") {
        ApiClient.api.registerPushToken(req)
    } else {
        ApiClient.api.registerUserPushToken(req)
    }
    provider.markSynced(resolved.token, role)
    return resolved
}

fun formatPushSyncNote(resolved: PushTokenProvider.TokenResolution): String =
    if (resolved.isLiveFcmToken) {
        "Push notifications active (live FCM token synced)."
    } else {
        "Alerts active using installation token (${resolved.token.take(24)}…); waiting for live FCM registration."
    }

fun openExternalUrl(context: Context, url: String) {
    runCatching {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }
}

@Composable
fun SupportLinksRow(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val webBase = BuildConfig.WEB_BASE_URL.trimEnd('/')
    Column(modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        TextButton(onClick = { openExternalUrl(context, "https://wa.me/919400068436") }) {
            Text("WhatsApp +91 94000 68436")
        }
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TextButton(
            onClick = { openExternalUrl(context, "$webBase/support") },
            modifier = Modifier
                .defaultMinSize(minHeight = 48.dp)
                .semantics { contentDescription = "Open PartShift Help and Support" },
        ) {
            Icon(Icons.Default.HelpOutline, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(4.dp))
            Text("Support")
        }
        Text("·", color = MaterialTheme.colorScheme.onSurfaceVariant)
        TextButton(
            onClick = { openExternalUrl(context, "$webBase/privacy") },
            modifier = Modifier
                .defaultMinSize(minHeight = 48.dp)
                .semantics { contentDescription = "Open Privacy Policy" },
        ) {
            Text("Privacy")
        }
        Text("·", color = MaterialTheme.colorScheme.onSurfaceVariant)
        TextButton(
            onClick = { openExternalUrl(context, "$webBase/terms") },
            modifier = Modifier
                .defaultMinSize(minHeight = 48.dp)
                .semantics { contentDescription = "Open Terms of Service" },
        ) {
            Text("Terms")
        }
    }
    }
}

@Composable
fun SectionErrorCard(
    message: String,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Card(
        modifier = modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer),
    ) {
        Row(
            modifier = Modifier.padding(14.dp).fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(
                Icons.Default.ErrorOutline,
                contentDescription = "Error",
                tint = MaterialTheme.colorScheme.error,
            )
            Text(
                text = message,
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onErrorContainer,
            )
            OutlinedButton(
                onClick = onRetry,
                modifier = Modifier.defaultMinSize(minHeight = 48.dp),
            ) {
                Text("Retry")
            }
        }
    }
}

@Composable
fun SkeletonShiftCard(modifier: Modifier = Modifier) {
    val pulseAlpha = rememberSkeletonPulseAlpha()
    val tint = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = pulseAlpha)
    OutlinedCard(
        modifier = modifier.fillMaxWidth().height(136.dp),
        shape = RoundedCornerShape(16.dp),
        border = StitchTokens.cardBorder(),
    ) {
        Column(
            modifier = Modifier.padding(16.dp).fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Box(Modifier.fillMaxWidth(0.55f).height(18.dp).clip(RoundedCornerShape(6.dp)).background(tint))
                Box(Modifier.width(72.dp).height(18.dp).clip(RoundedCornerShape(6.dp)).background(tint))
            }
            Box(Modifier.fillMaxWidth(0.8f).height(14.dp).clip(RoundedCornerShape(6.dp)).background(tint))
            Box(Modifier.fillMaxWidth(0.45f).height(14.dp).clip(RoundedCornerShape(6.dp)).background(tint))
            Spacer(Modifier.weight(1f))
            Box(Modifier.width(120.dp).height(34.dp).clip(RoundedCornerShape(10.dp)).background(tint))
        }
    }
}

@Composable
fun ThemeSelectorCard(
    themeMode: ThemeMode,
    onThemeChange: (ThemeMode) -> Unit,
) {
    OutlinedCard(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        border = StitchTokens.cardBorder(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                "Appearance",
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                "Choose Light, Dark, or follow your device setting.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                ThemeMode.entries.forEach { mode ->
                    FilterChip(
                        selected = themeMode == mode,
                        onClick = { onThemeChange(mode) },
                        modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                        label = { Text(mode.label) },
                    )
                }
            }
        }
    }
}

@Composable
fun AccountDeletionSection(
    onSignedOutAfterDeletion: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var showStep1 by remember { mutableStateOf(false) }
    var showStep2 by remember { mutableStateOf(false) }
    var reason by remember { mutableStateOf("") }
    var isSubmitting by remember { mutableStateOf(false) }
    var deletionReceipt by remember { mutableStateOf<AccountDeletionRes?>(null) }
    var deletionError by remember { mutableStateOf<String?>(null) }
    var deletionBlockers by remember { mutableStateOf<List<DeletionBlocker>>(emptyList()) }

    OutlinedCard(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        border = StitchTokens.cardBorder(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                "Account & Data Deletion",
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                "Request permanent deletion of your PartShift account and personal data. Active unsettled shifts or pending payouts must settle first.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            deletionReceipt?.let { receipt ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("Deletion Scheduled", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                        Text("Reference Code: ${receipt.referenceCode}", style = MaterialTheme.typography.bodySmall)
                        receipt.scheduledFor?.let {
                            Text("Scheduled For: $it", style = MaterialTheme.typography.bodySmall)
                        }
                        receipt.message?.let {
                            Text(it, style = MaterialTheme.typography.bodySmall)
                        }
                        Button(
                            onClick = {
                                SessionStore.clear()
                                onSignedOutAfterDeletion()
                            },
                            modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp),
                        ) {
                            Text("Return to Sign In")
                        }
                    }
                }
            }

            deletionError?.let { err ->
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    SectionErrorCard(
                        message = err,
                        onRetry = {
                            deletionError = null
                            deletionBlockers = emptyList()
                            showStep2 = true
                        },
                    )
                    if (deletionBlockers.isNotEmpty()) {
                        Card(
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    "Pending items blocking deletion:",
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onErrorContainer,
                                )
                                deletionBlockers.forEach { blocker ->
                                    Text(
                                        "• ${blocker.detail}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onErrorContainer,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            if (deletionReceipt == null) {
                OutlinedButton(
                    onClick = { showStep1 = true },
                    enabled = !isSubmitting,
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = 48.dp)
                        .semantics { contentDescription = "Request account deletion" },
                ) {
                    Icon(Icons.Default.DeleteForever, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Request Account Deletion")
                }
            }
        }
    }

    if (showStep1) {
        AlertDialog(
            onDismissRequest = { showStep1 = false },
            title = { Text("Delete PartShift Account?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        "Deleting your account revokes all active sessions and schedules permanent removal of your profile and KYC documents (subject to statutory tax/GST ledger retention).",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    OutlinedTextField(
                        value = reason,
                        onValueChange = { reason = it },
                        label = { Text("Optional reason") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        showStep1 = false
                        showStep2 = true
                    },
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                ) { Text("Continue") }
            },
            dismissButton = {
                TextButton(
                    onClick = { showStep1 = false },
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                ) { Text("Cancel") }
            },
        )
    }

    if (showStep2) {
        AlertDialog(
            onDismissRequest = { if (!isSubmitting) showStep2 = false },
            title = { Text("Confirm Permanent Deletion") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "This revokes all active sessions and schedules permanent deletion of your account.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    if (isSubmitting) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                            Text("Submitting deletion request...", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    enabled = !isSubmitting,
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                    onClick = {
                        isSubmitting = true
                        deletionError = null
                        deletionBlockers = emptyList()
                        scope.launch {
                            try {
                                val res = ApiClient.api.requestAccountDeletion(
                                    AccountDeletionReq(reason = reason.trim().ifEmpty { null }),
                                )
                                deletionReceipt = res
                                showStep2 = false
                            } catch (t: Throwable) {
                                val fail = ApiErrorMapper.fromThrowable(t)
                                when (fail) {
                                    is ApiFailure.Conflict -> {
                                        deletionError = if (fail.code == "BLOCKED_PENDING_SETTLEMENT" || fail.blockers.isNotEmpty()) {
                                            "Blocked by pending settlement: ${fail.detail}"
                                        } else {
                                            fail.detail
                                        }
                                        deletionBlockers = fail.blockers
                                    }
                                    else -> {
                                        deletionError = fail.userMessage
                                        deletionBlockers = emptyList()
                                    }
                                }
                                showStep2 = false
                            } finally {
                                isSubmitting = false
                            }
                        }
                    },
                ) { Text("Confirm Delete") }
            },
            dismissButton = {
                TextButton(
                    enabled = !isSubmitting,
                    onClick = { showStep2 = false },
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                ) { Text("Back") }
            },
        )
    }
}
