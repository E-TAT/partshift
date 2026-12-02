package com.partshift.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.partshift.app.R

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
        typography = PartShiftTypography,
        content = content,
    )
}
