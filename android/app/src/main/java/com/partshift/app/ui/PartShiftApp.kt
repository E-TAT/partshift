package com.partshift.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.partshift.app.data.ApiClient
import com.partshift.app.data.SessionStore
import com.partshift.app.data.ThemeMode
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PartShiftApp(
    themeMode: ThemeMode = ThemeMode.SYSTEM,
    onThemeChange: (ThemeMode) -> Unit = {},
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val loggedInFlow by SessionStore.isLoggedInFlow.collectAsState()
    val expiredMessage by SessionStore.sessionExpiredMessage.collectAsState()

    var isLoggedIn by remember { mutableStateOf(SessionStore.isLoggedIn) }
    var role by remember { mutableStateOf(SessionStore.role) }
    var activeTab by remember { mutableIntStateOf(0) }
    var statusBanner by remember { mutableStateOf("") }
    var refreshSignal by remember { mutableIntStateOf(0) }

    LaunchedEffect(loggedInFlow) {
        isLoggedIn = loggedInFlow
        if (loggedInFlow) {
            if (role != SessionStore.role) {
                activeTab = 0
                role = SessionStore.role
            }
        }
    }

    LaunchedEffect(isLoggedIn, role) {
        if (isLoggedIn && hasNotificationPermission(context)) {
            runCatching { syncPushTokenForRole(context, role) }
        }
    }

    if (!isLoggedIn) {
        AuthScreen(
            expiredMessage = expiredMessage,
            onDismissExpired = { SessionStore.clearExpiredMessage() },
            onAuthenticated = { authenticatedRole ->
                if (role != authenticatedRole) {
                    activeTab = 0
                }
                role = authenticatedRole
                statusBanner = ""
                isLoggedIn = true
                refreshSignal += 1
            },
        )
        return
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(
                        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        PartShiftBrandMark(size = 28.dp)
                        Text(
                            if (role == "WORKER") "PartShift Worker" else "On-Site Manager",
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                },
                actions = {
                    val nextTheme = when (themeMode) {
                        ThemeMode.SYSTEM -> ThemeMode.LIGHT
                        ThemeMode.LIGHT -> ThemeMode.DARK
                        ThemeMode.DARK -> ThemeMode.SYSTEM
                    }
                    IconButton(
                        onClick = { onThemeChange(nextTheme) },
                        modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
                    ) {
                        Icon(
                            when (themeMode) {
                                ThemeMode.LIGHT -> Icons.Default.LightMode
                                ThemeMode.DARK -> Icons.Default.DarkMode
                                ThemeMode.SYSTEM -> Icons.Default.BrightnessAuto
                            },
                            contentDescription = "Theme: ${themeMode.label}. Tap to switch.",
                        )
                    }
                    IconButton(
                        onClick = { refreshSignal += 1 },
                        modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
                    ) {
                        Icon(Icons.Default.Refresh, contentDescription = "Refresh data")
                    }
                    IconButton(
                        onClick = {
                            scope.launch {
                                runCatching { ApiClient.api.logout(mapOf("refreshToken" to (SessionStore.refreshToken ?: ""))) }
                                SessionStore.clear()
                                isLoggedIn = false
                            }
                        },
                        modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp),
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = "Sign out")
                    }
                },
            )
        },
        bottomBar = {
            NavigationBar {
                if (role == "WORKER") {
                    NavigationBarItem(
                        selected = activeTab == 0,
                        onClick = { activeTab = 0 },
                        icon = { Icon(Icons.Default.Work, contentDescription = "Find Shifts") },
                        label = { Text("Find Shifts") },
                    )
                    NavigationBarItem(
                        selected = activeTab == 1,
                        onClick = { activeTab = 1 },
                        icon = { Icon(Icons.Default.QrCodeScanner, contentDescription = "Applications") },
                        label = { Text("Applications") },
                    )
                    NavigationBarItem(
                        selected = activeTab == 2,
                        onClick = { activeTab = 2 },
                        icon = { Icon(Icons.Default.AccountBalanceWallet, contentDescription = "Wallet") },
                        label = { Text("Wallet") },
                    )
                    NavigationBarItem(
                        selected = activeTab == 3,
                        onClick = { activeTab = 3 },
                        icon = { Icon(Icons.Default.Person, contentDescription = "Profile") },
                        label = { Text("Profile") },
                    )
                } else {
                    NavigationBarItem(
                        selected = activeTab == 0,
                        onClick = { activeTab = 0 },
                        icon = { Icon(Icons.Default.People, contentDescription = "Live Roster") },
                        label = { Text("Roster") },
                    )
                    NavigationBarItem(
                        selected = activeTab == 1,
                        onClick = { activeTab = 1 },
                        icon = { Icon(Icons.Default.AddCircleOutline, contentDescription = "Post Shift") },
                        label = { Text("Post Shift") },
                    )
                    NavigationBarItem(
                        selected = activeTab == 2,
                        onClick = { activeTab = 2 },
                        icon = { Icon(Icons.Default.Settings, contentDescription = "Business Settings") },
                        label = { Text("Settings") },
                    )
                }
            }
        },
    ) { pad ->
        Column(
            modifier = Modifier
                .padding(pad)
                .padding(16.dp)
                .fillMaxSize(),
        ) {
            if (statusBanner.isNotEmpty()) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 12.dp)
                        .semantics { liveRegion = LiveRegionMode.Polite },
                ) {
                    Row(
                        Modifier.padding(horizontal = 12.dp, vertical = 8.dp).fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            statusBanner,
                            modifier = Modifier.weight(1f),
                            style = MaterialTheme.typography.bodySmall,
                        )
                        TextButton(
                            onClick = { statusBanner = "" },
                            modifier = Modifier.defaultMinSize(minHeight = 48.dp),
                        ) { Text("OK") }
                    }
                }
            }

            if (role == "WORKER") {
                WorkerPortal(
                    activeTab = activeTab,
                    refreshSignal = refreshSignal,
                    themeMode = themeMode,
                    onThemeChange = onThemeChange,
                    onNavigateTab = { activeTab = it },
                    onStatusBanner = { statusBanner = it },
                    onSessionInvalid = { isLoggedIn = false },
                )
            } else {
                BusinessPortal(
                    activeTab = activeTab,
                    refreshSignal = refreshSignal,
                    themeMode = themeMode,
                    onThemeChange = onThemeChange,
                    onStatusBanner = { statusBanner = it },
                    onSessionInvalid = { isLoggedIn = false },
                )
            }
        }
    }
}
