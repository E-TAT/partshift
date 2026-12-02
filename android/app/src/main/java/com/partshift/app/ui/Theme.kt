package com.partshift.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

object StitchTokens {
    val DarkBackground = Color(0xFF101112)
    val DarkSurface = Color(0xFF1B1D1F)
    val DarkSurfaceElevated = Color(0xFF292C30)
    val DarkOutline = Color(0xFF303236)
    val DarkPrimary = Color(0xFF35B87F)
    val DarkOnPrimary = Color(0xFF101112)
    val DarkPrimaryContainer = Color(0xFF003822)
    val DarkOnPrimaryContainer = Color(0xFF7EFABB)
    val DarkOnSurface = Color(0xFFF5F5F5)
    val DarkOnSurfaceVariant = Color(0xFFA1A1AA)

    val LightBackground = Color(0xFFF7F8FA)
    val LightSurface = Color(0xFFFFFFFF)
    val LightSurfaceElevated = Color(0xFFF0F1F3)
    val LightOutline = Color(0xFFE4E4E7)
    val LightPrimary = Color(0xFF16804D)
    val LightOnPrimary = Color(0xFFFFFFFF)
    val LightPrimaryContainer = Color(0xFFC1FFD3)
    val LightOnPrimaryContainer = Color(0xFF00210F)

    val Warning = Color(0xFFF59E0B)
    val Error = Color(0xFFEF4444)
    val Success = Color(0xFF22C55E)

    val CardBorder = BorderStroke(1.dp, DarkOutline)
}

private val StitchDarkColorScheme = darkColorScheme(
    primary = StitchTokens.DarkPrimary,
    onPrimary = StitchTokens.DarkOnPrimary,
    primaryContainer = StitchTokens.DarkPrimaryContainer,
    onPrimaryContainer = StitchTokens.DarkOnPrimaryContainer,
    background = StitchTokens.DarkBackground,
    onBackground = StitchTokens.DarkOnSurface,
    surface = StitchTokens.DarkSurface,
    onSurface = StitchTokens.DarkOnSurface,
    surfaceVariant = StitchTokens.DarkSurfaceElevated,
    onSurfaceVariant = StitchTokens.DarkOnSurfaceVariant,
    outline = StitchTokens.DarkOutline,
    error = StitchTokens.Error,
)

private val StitchLightColorScheme = lightColorScheme(
    primary = StitchTokens.LightPrimary,
    onPrimary = StitchTokens.LightOnPrimary,
    primaryContainer = StitchTokens.LightPrimaryContainer,
    onPrimaryContainer = StitchTokens.LightOnPrimaryContainer,
    background = StitchTokens.LightBackground,
    surface = StitchTokens.LightSurface,
    surfaceVariant = StitchTokens.LightSurfaceElevated,
    outline = StitchTokens.LightOutline,
    error = StitchTokens.Error,
)

@Composable
fun PartShiftTheme(
    darkTheme: Boolean = true,
    content: @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme = if (darkTheme) StitchDarkColorScheme else StitchLightColorScheme,
        content = content,
    )
}
