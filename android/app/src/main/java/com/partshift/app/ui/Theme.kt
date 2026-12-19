package com.partshift.app.ui

import android.provider.Settings
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.partshift.app.R
import com.partshift.app.data.ThemeMode

val LocalReduceMotion = compositionLocalOf { false }

val PlusJakartaSansFamily = FontFamily(
    Font(R.font.plus_jakarta_sans_regular, FontWeight.Normal),
    Font(R.font.plus_jakarta_sans_medium, FontWeight.Medium),
    Font(R.font.plus_jakarta_sans_semibold, FontWeight.SemiBold),
    Font(R.font.plus_jakarta_sans_bold, FontWeight.Bold),
    Font(R.font.plus_jakarta_sans_extrabold, FontWeight.ExtraBold),
)

val PartShiftTypography = Typography(
    displayLarge = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 36.sp,
        lineHeight = 44.sp,
        letterSpacing = (-0.5).sp,
    ),
    displayMedium = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 32.sp,
        lineHeight = 38.sp,
        letterSpacing = (-0.5).sp,
    ),
    displaySmall = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 28.sp,
        lineHeight = 34.sp,
        letterSpacing = (-0.4).sp,
    ),
    headlineLarge = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 24.sp,
        lineHeight = 32.sp,
        letterSpacing = (-0.3).sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.3).sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 19.sp,
        lineHeight = 25.sp,
        letterSpacing = (-0.2).sp,
    ),
    titleLarge = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 18.sp,
        lineHeight = 24.sp,
        letterSpacing = (-0.2).sp,
    ),
    titleMedium = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
        letterSpacing = 0.sp,
    ),
    titleSmall = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        letterSpacing = 0.sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 16.sp,
        lineHeight = 24.sp,
        letterSpacing = 0.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 22.sp,
        letterSpacing = 0.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        letterSpacing = 0.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        letterSpacing = 0.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.1.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.1.sp,
    ),
)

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
    val LightOnSurface = Color(0xFF18181B)
    // PS-16 contrast-safe Zinc 600 (>6.5:1 on #F7F8FA and >7.0:1 on #FFFFFF)
    val LightOnSurfaceVariant = Color(0xFF52525B)

    val Warning = Color(0xFFF59E0B)
    val ErrorLight = Color(0xFFB91C1C)
    val ErrorDark = Color(0xFFF87171)
    val ErrorContainerLight = Color(0xFFFEE2E2)
    val ErrorContainerDark = Color(0xFF450A0A)
    val Success = Color(0xFF22C55E)

    @Composable
    fun cardBorder(): BorderStroke = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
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
    error = StitchTokens.ErrorDark,
    errorContainer = StitchTokens.ErrorContainerDark,
)

private val StitchLightColorScheme = lightColorScheme(
    primary = StitchTokens.LightPrimary,
    onPrimary = StitchTokens.LightOnPrimary,
    primaryContainer = StitchTokens.LightPrimaryContainer,
    onPrimaryContainer = StitchTokens.LightOnPrimaryContainer,
    background = StitchTokens.LightBackground,
    onBackground = StitchTokens.LightOnSurface,
    surface = StitchTokens.LightSurface,
    onSurface = StitchTokens.LightOnSurface,
    surfaceVariant = StitchTokens.LightSurfaceElevated,
    onSurfaceVariant = StitchTokens.LightOnSurfaceVariant,
    outline = StitchTokens.LightOutline,
    error = StitchTokens.ErrorLight,
    errorContainer = StitchTokens.ErrorContainerLight,
)

@Composable
fun PartShiftTheme(
    themeMode: ThemeMode = ThemeMode.SYSTEM,
    content: @Composable () -> Unit,
) {
    val systemDark = isSystemInDarkTheme()
    val useDark = when (themeMode) {
        ThemeMode.SYSTEM -> systemDark
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }
    val context = LocalContext.current
    val animatorScale = runCatching {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    }.getOrDefault(1f)
    val reduceMotion = animatorScale == 0f
    val targetScheme = if (useDark) StitchDarkColorScheme else StitchLightColorScheme
    val bgColor by animateColorAsState(
        targetValue = targetScheme.background,
        animationSpec = if (reduceMotion) tween(0) else tween(220),
        label = "themeBg",
    )
    val surfaceColor by animateColorAsState(
        targetValue = targetScheme.surface,
        animationSpec = if (reduceMotion) tween(0) else tween(220),
        label = "themeSurface",
    )
    val animatedScheme = targetScheme.copy(background = bgColor, surface = surfaceColor)

    CompositionLocalProvider(LocalReduceMotion provides reduceMotion) {
        MaterialTheme(
            colorScheme = animatedScheme,
            typography = PartShiftTypography,
            content = content,
        )
    }
}
