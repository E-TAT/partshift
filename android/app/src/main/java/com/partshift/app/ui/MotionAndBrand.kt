package com.partshift.app.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.partshift.app.R
import com.partshift.app.data.NotificationDto
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

@Composable
fun PartShiftBrandMark(
    size: Dp = 32.dp,
    darkBadge: Boolean = false,
    modifier: Modifier = Modifier,
) {
    if (darkBadge) {
        Box(
            modifier = modifier
                .size(size)
                .clip(RoundedCornerShape(10.dp))
                .background(Color(0xFF292C30)),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                painter = painterResource(id = R.drawable.brand_mark_symbol),
                contentDescription = "PARTSHIFT logo",
                modifier = Modifier.size(size * 0.72f),
                contentScale = ContentScale.Fit,
            )
        }
    } else {
        Image(
            painter = painterResource(id = R.drawable.brand_mark_symbol),
            contentDescription = "PARTSHIFT logo",
            modifier = modifier.size(size),
            contentScale = ContentScale.Fit,
        )
    }
}

@Composable
fun PartShiftBrandLockup(
    subtitle: String? = null,
    markSize: Dp = 30.dp,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        PartShiftBrandMark(size = markSize, darkBadge = false)
        Text(
            text = "PARTSHIFT",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = (-0.4).sp,
        )
        if (!subtitle.isNullOrBlank()) {
            Text(
                text = subtitle,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.primary,
            )
        }
    }
}

/**
 * 02 · Progress indicators: determinate step bar or indeterminate progress.
 */
@Composable
fun PartShiftStepProgress(
    currentStep: Int,
    totalSteps: Int,
    label: String,
    indeterminate: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val reduceMotion = LocalReduceMotion.current
    val targetFraction = (currentStep.toFloat() / totalSteps.coerceAtLeast(1).toFloat()).coerceIn(0f, 1f)
    val animatedFraction by animateFloatAsState(
        targetValue = targetFraction,
        animationSpec = if (reduceMotion) tween(0) else tween(260, easing = FastOutSlowInEasing),
        label = "stepProgress",
    )

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold)
            Text(
                if (indeterminate) "Working…" else "Step $currentStep of $totalSteps",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.Bold,
            )
        }
        if (indeterminate) {
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth().height(5.dp).clip(CircleShape))
        } else {
            LinearProgressIndicator(
                progress = { animatedFraction },
                modifier = Modifier.fillMaxWidth().height(5.dp).clip(CircleShape),
            )
        }
    }
}

/**
 * 04 · Input feedback: non-colour-dependent icon + caption feedback beside fields.
 */
@Composable
fun ValidatedInputFeedback(
    errorText: String? = null,
    successText: String? = null,
    helperText: String? = null,
) {
    when {
        !errorText.isNullOrBlank() -> {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.padding(top = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
            ) {
                Icon(
                    Icons.Default.ErrorOutline,
                    contentDescription = "Validation error",
                    tint = MaterialTheme.colorScheme.error,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = errorText,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                )
            }
        }
        !successText.isNullOrBlank() -> {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.padding(top = 4.dp),
            ) {
                Icon(
                    Icons.Default.CheckCircle,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = successText,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
        !helperText.isNullOrBlank() -> {
            Text(
                text = helperText,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 4.dp),
            )
        }
    }
}

/**
 * 06 · Swipe actions: clamped horizontal swipe reveal leaving edge gestures clear,
 * paired with visible button controls inside the row.
 */
@Composable
fun SwipeActionRow(
    actionLabel: String,
    isDestructive: Boolean = false,
    enabled: Boolean = true,
    onAction: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val reduceMotion = LocalReduceMotion.current
    var rawOffset by remember { mutableFloatStateOf(0f) }
    val animatedOffset by animateFloatAsState(
        targetValue = rawOffset,
        animationSpec = if (reduceMotion) tween(0) else tween(160),
        label = "swipeOffset",
    )

    val triggerThresholdPx = -150f
    val maxPullPx = -240f

    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp)),
    ) {
        Box(
            modifier = Modifier
                .matchParentSize()
                .background(
                    if (isDestructive) MaterialTheme.colorScheme.errorContainer
                    else MaterialTheme.colorScheme.primaryContainer,
                )
                .padding(end = 20.dp),
            contentAlignment = Alignment.CenterEnd,
        ) {
            Text(
                text = actionLabel,
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.Bold,
                color = if (isDestructive) MaterialTheme.colorScheme.onErrorContainer else MaterialTheme.colorScheme.onPrimaryContainer,
            )
        }
        Box(
            modifier = Modifier
                .offset { IntOffset(animatedOffset.roundToInt(), 0) }
                .pointerInput(enabled) {
                    if (!enabled) return@pointerInput
                    detectHorizontalDragGestures(
                        onDragEnd = {
                            if (rawOffset <= triggerThresholdPx) {
                                onAction()
                            }
                            rawOffset = 0f
                        },
                        onDragCancel = { rawOffset = 0f },
                        onHorizontalDrag = { _, dragAmount ->
                            val next = (rawOffset + dragAmount).coerceIn(maxPullPx, 24f)
                            rawOffset = next
                        },
                    )
                },
        ) {
            content()
        }
    }
}

/**
 * 07 · Hold to confirm: ~1s press-and-hold fill bar + early-release cancel,
 * plus AlertDialog confirmation when tapped quickly or triggered via TalkBack.
 */
@Composable
fun HoldToConfirmButton(
    label: String,
    holdingLabel: String = "Keep holding…",
    dialogTitle: String,
    dialogMessage: String,
    confirmLabel: String = "Confirm",
    enabled: Boolean = true,
    onConfirm: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val haptic = LocalHapticFeedback.current
    var progress by remember { mutableFloatStateOf(0f) }
    var holding by remember { mutableStateOf(false) }
    var showDialog by remember { mutableStateOf(false) }
    var cancelledNote by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        OutlinedButton(
            onClick = { if (enabled) showDialog = true },
            enabled = enabled,
            colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.5f)),
            modifier = Modifier
                .defaultMinSize(minHeight = 48.dp)
                .semantics { contentDescription = "$label. Hold to confirm or tap for confirmation dialog." }
                .pointerInput(enabled) {
                    if (!enabled) return@pointerInput
                    detectTapGestures(
                        onPress = {
                            cancelledNote = false
                            holding = true
                            progress = 0f
                            val started = System.currentTimeMillis()
                            var completed = false
                            val ticker = scope.launch {
                                while (holding && progress < 1f) {
                                    delay(30)
                                    val elapsed = (System.currentTimeMillis() - started).toFloat()
                                    progress = (elapsed / 950f).coerceIn(0f, 1f)
                                    if (progress >= 1f && !completed) {
                                        completed = true
                                        holding = false
                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                        onConfirm()
                                    }
                                }
                            }
                            val released = tryAwaitRelease()
                            holding = false
                            ticker.cancel()
                            val heldMs = System.currentTimeMillis() - started
                            progress = 0f
                            if (released && !completed) {
                                if (heldMs < 180L) {
                                    showDialog = true
                                } else {
                                    cancelledNote = true
                                }
                            }
                        },
                    )
                },
        ) {
            Box(contentAlignment = Alignment.Center) {
                if (progress > 0f) {
                    LinearProgressIndicator(
                        progress = { progress },
                        color = MaterialTheme.colorScheme.error,
                        trackColor = Color.Transparent,
                        modifier = Modifier.matchParentSize(),
                    )
                }
                Text(if (holding) holdingLabel else label)
            }
        }
        if (cancelledNote) {
            Text(
                "Released early — action cancelled.",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }

    if (showDialog) {
        AlertDialog(
            onDismissRequest = { showDialog = false },
            title = { Text(dialogTitle) },
            text = { Text(dialogMessage, style = MaterialTheme.typography.bodySmall) },
            confirmButton = {
                Button(
                    onClick = {
                        showDialog = false
                        onConfirm()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                ) { Text(confirmLabel) }
            },
            dismissButton = {
                TextButton(
                    onClick = { showDialog = false },
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                ) { Text("Keep") }
            },
        )
    }
}

/**
 * 08 · Floating toolbar for multi-selection bulk actions, respecting safe areas & IME.
 */
@Composable
fun FloatingSelectionToolbar(
    count: Int,
    actionLabel: String,
    busy: Boolean = false,
    onAction: () -> Unit,
    onClear: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (count <= 0) return
    Surface(
        shape = CircleShape,
        color = Color(0xFF18181B),
        contentColor = Color.White,
        shadowElevation = 6.dp,
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .imePadding()
            .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("$count selected", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Button(
                    enabled = !busy,
                    onClick = onAction,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFF35B87F),
                        contentColor = Color(0xFF101112),
                    ),
                    modifier = Modifier.defaultMinSize(minHeight = 44.dp),
                ) { Text(if (busy) "Applying…" else actionLabel) }
                IconButton(
                    onClick = onClear,
                    modifier = Modifier.defaultMinSize(minWidth = 44.dp, minHeight = 44.dp),
                ) {
                    Icon(Icons.Default.Close, contentDescription = "Clear selection", tint = Color.White)
                }
            }
        }
    }
}

/**
 * 09 · Particle feedback: brief restrained emerald radial burst paired with milestone copy,
 * automatically disabled when LocalReduceMotion is active.
 */
@Composable
fun MilestoneBurstBanner(
    title: String,
    detail: String,
    onDismiss: () -> Unit,
) {
    val reduceMotion = LocalReduceMotion.current
    val burstProgress = remember { Animatable(0f) }

    LaunchedEffect(title, reduceMotion) {
        if (!reduceMotion) {
            burstProgress.snapTo(0f)
            burstProgress.animateTo(1f, animationSpec = tween(650, easing = FastOutSlowInEasing))
        }
    }

    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
    ) {
        Box(Modifier.fillMaxWidth().padding(14.dp)) {
            if (!reduceMotion && burstProgress.value < 0.99f) {
                val p = burstProgress.value
                Canvas(modifier = Modifier.size(64.dp).align(Alignment.CenterStart)) {
                    val center = Offset(size.width / 2f, size.height / 2f)
                    for (i in 0 until 10) {
                        val angle = (i * 36.0) * PI / 180.0
                        val radius = (8f + p * 26f) * density
                        val cx = center.x + (cos(angle) * radius).toFloat()
                        val cy = center.y + (sin(angle) * radius).toFloat()
                        drawCircle(
                            color = Color(0xFF35B87F).copy(alpha = (1f - p).coerceIn(0f, 1f)),
                            radius = (3.5f * (1f - p * 0.5f)) * density,
                            center = Offset(cx, cy),
                        )
                    }
                }
            }
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(Icons.Default.AutoAwesome, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                Column(Modifier.weight(1f)) {
                    Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                    Text(detail, style = MaterialTheme.typography.bodySmall)
                }
                TextButton(
                    onClick = onDismiss,
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                ) { Text("Done") }
            }
        }
    }
}

/**
 * 10 + 08 + 06 + 11 · Batchable Notification list with multi-selection stack summary,
 * floating toolbar, swipe-to-mark-read, and smooth empty-state transitions.
 */
@Composable
fun NotificationBatchSection(
    notifications: List<NotificationDto>,
    onMarkRead: suspend (String) -> Unit,
    onRefresh: suspend () -> Unit,
    error: String?,
) {
    val scope = rememberCoroutineScope()
    var selectedIds by remember { mutableStateOf<Set<String>>(emptySet()) }
    var batchBusy by remember { mutableStateOf(false) }

    val unread = notifications.filter { it.readAt == null }
    val selectedList = notifications.filter { it.id in selectedIds }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
        error?.let { err ->
            SectionErrorCard(message = err, onRetry = { scope.launch { onRefresh() } })
        }

        // 10 · Multi-selection stack summary
        AnimatedVisibility(visible = selectedList.isNotEmpty()) {
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
            ) {
                Row(
                    Modifier.padding(12.dp).fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Default.Layers, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                        Column {
                            Text("${selectedList.size} stacked", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                            Text(
                                selectedList.take(2).joinToString { it.title },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                    TextButton(
                        onClick = { selectedIds = emptySet() },
                        modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                    ) { Text("Clear") }
                }
            }
        }

        if (notifications.isEmpty() && error == null) {
            EmptyStateCard(
                title = "No notifications yet",
                description = "You're all caught up. Shift confirmations, KYC updates, and UTR receipts appear here.",
                actionLabel = "Refresh Alerts",
                onAction = { scope.launch { onRefresh() } },
            )
        } else {
            notifications.take(20).forEach { n ->
                val isUnread = n.readAt == null
                val checked = n.id in selectedIds
                val cardBody: @Composable () -> Unit = {
                    OutlinedCard(
                        Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        border = StitchTokens.cardBorder(),
                    ) {
                        Row(
                            Modifier.padding(12.dp).fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (isUnread) {
                                Checkbox(
                                    checked = checked,
                                    onCheckedChange = { isChecked ->
                                        selectedIds = if (isChecked) selectedIds + n.id else selectedIds - n.id
                                    },
                                )
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(n.title, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                                Text(n.body, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (isUnread) {
                                TextButton(
                                    onClick = {
                                        scope.launch {
                                            onMarkRead(n.id)
                                            selectedIds = selectedIds - n.id
                                        }
                                    },
                                    modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                                ) { Text("Read") }
                            }
                        }
                    }
                }

                if (isUnread) {
                    SwipeActionRow(
                        actionLabel = "Mark Read",
                        onAction = {
                            scope.launch {
                                onMarkRead(n.id)
                                selectedIds = selectedIds - n.id
                            }
                        },
                    ) { cardBody() }
                } else {
                    cardBody()
                }
            }
        }

        if (selectedIds.isNotEmpty() && unread.isNotEmpty()) {
            FloatingSelectionToolbar(
                count = selectedIds.size,
                actionLabel = "Mark Read",
                busy = batchBusy,
                onAction = {
                    val targets = selectedIds.toList()
                    batchBusy = true
                    scope.launch {
                        targets.forEach { id -> runCatching { onMarkRead(id) } }
                        selectedIds = emptySet()
                        batchBusy = false
                    }
                },
                onClear = { selectedIds = emptySet() },
            )
        }
    }
}

/**
 * 11 · Empty-state transition: smooth fade/expand with specific copy and next action.
 */
@Composable
fun EmptyStateCard(
    title: String,
    description: String,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val reduceMotion = LocalReduceMotion.current
    AnimatedVisibility(
        visible = true,
        enter = if (reduceMotion) fadeIn(tween(0)) else fadeIn(tween(220)) + expandVertically(tween(220)),
        exit = if (reduceMotion) fadeOut(tween(0)) else fadeOut(tween(150)) + shrinkVertically(tween(150)),
    ) {
        OutlinedCard(
            modifier = modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
            shape = RoundedCornerShape(16.dp),
            border = StitchTokens.cardBorder(),
        ) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text(description, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (actionLabel != null && onAction != null) {
                    Button(
                        onClick = onAction,
                        modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                    ) { Text(actionLabel) }
                }
            }
        }
    }
}

@Composable
fun rememberSkeletonPulseAlpha(): Float {
    val reduceMotion = LocalReduceMotion.current
    if (reduceMotion) return 0.65f
    val inf = rememberInfiniteTransition(label = "skeletonPulse")
    val alpha by inf.animateFloat(
        initialValue = 0.40f,
        targetValue = 0.72f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "skeletonAlpha",
    )
    return alpha
}
