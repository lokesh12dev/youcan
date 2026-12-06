package com.opennutritracker.app.forge.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opennutritracker.app.R
import com.opennutritracker.app.domain.model.AppThemeMode

object ForgePalette {
    val CanvasLight = Color(0xFFF7F7F5)
    val AuthCanvas = Color(0xFFFBF6F1)
    val AuthInputFill = Color(0xFFFCF8F4)
    val AuthSegmentBg = Color(0xFFEDE5DC)
    val SurfaceLight = Color(0xFFFFFFFF)
    val SurfaceMutedLight = Color(0xFFEEEEEC)
    val BorderLight = Color(0xFFE6E6E2)
    val AuthBorder = Color(0xFFCFC6BE)
    val Charcoal = Color(0xFF161616)
    val AuthInk = Color(0xFF24201F)
    val AuthMuted = Color(0xFF605956)
    val SecondaryInkLight = Color(0xFF6E6E6A)
    val Lime = Color(0xFFD4F95A)
    val AuthLime = Color(0xFFC1EB36)
    val LimeSoft = Color(0xFFECF9B8)
    val AccentInk = Color(0xFF4F660A)

    val CanvasDark = Color(0xFF121310)
    val SurfaceDark = Color(0xFF1B1D18)
    val SurfaceMutedDark = Color(0xFF262922)
    val BorderDark = Color(0xFF32352C)
    val TextPrimaryDark = Color(0xFFF5F5F2)
    val TextSecondaryDark = Color(0xFFA4A69E)

    val ErrorBg = Color(0xFFFFE7E2)
    val ErrorFg = Color(0xFF8A2622)
}

@Immutable
data class ForgeSemanticColors(
    val lime: Color,
    val limeSoft: Color,
    val accentInk: Color,
    val surfaceMuted: Color,
    val border: Color,
    val carbs: Color,
    val protein: Color,
    val fat: Color,
    val water: Color,
    val burned: Color,
    val completedDot: Color,
    val restDot: Color,
    val isDark: Boolean
)

val LocalForgeColors = staticCompositionLocalOf {
    ForgeSemanticColors(
        lime = ForgePalette.Lime,
        limeSoft = ForgePalette.LimeSoft,
        accentInk = ForgePalette.AccentInk,
        surfaceMuted = ForgePalette.SurfaceMutedLight,
        border = ForgePalette.BorderLight,
        carbs = Color(0xFFB87410),
        protein = Color(0xFF1F8E80),
        fat = Color(0xFFD05536),
        water = Color(0xFF2279B8),
        burned = Color(0xFFC96818),
        completedDot = Color(0xFF4F660A),
        restDot = Color(0xFF8C8C84),
        isDark = false
    )
}

val ForgeDisplayFont = FontFamily(
    Font(R.font.poppins, FontWeight.Normal),
    Font(R.font.poppins, FontWeight.Medium),
    Font(R.font.poppins, FontWeight.SemiBold),
    Font(R.font.poppins, FontWeight.Bold)
)

val ForgeBodyFont = FontFamily(
    Font(R.font.nunito, FontWeight.Normal),
    Font(R.font.nunito, FontWeight.Medium),
    Font(R.font.nunito, FontWeight.SemiBold),
    Font(R.font.nunito, FontWeight.Bold)
)

private val ForgeTypography = Typography(
    displayLarge = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold, fontSize = 34.sp, lineHeight = 40.sp),
    headlineLarge = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold, fontSize = 26.sp, lineHeight = 32.sp),
    headlineMedium = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold, fontSize = 22.sp, lineHeight = 28.sp),
    headlineSmall = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, lineHeight = 24.sp),
    titleLarge = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, lineHeight = 24.sp),
    titleMedium = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 22.sp),
    titleSmall = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Medium, fontSize = 14.sp, lineHeight = 20.sp),
    bodyLarge = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.Normal, fontSize = 16.sp, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.Normal, fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.Normal, fontSize = 12.sp, lineHeight = 16.sp),
    labelLarge = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.Bold, fontSize = 14.sp, lineHeight = 18.sp),
    labelMedium = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, lineHeight = 16.sp),
    labelSmall = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.Medium, fontSize = 11.sp, lineHeight = 14.sp)
)

private val ForgeShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(18.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(28.dp)
)

private val ForgeLightScheme = lightColorScheme(
    primary = ForgePalette.Charcoal,
    onPrimary = Color.White,
    primaryContainer = ForgePalette.Lime,
    onPrimaryContainer = ForgePalette.Charcoal,
    secondary = ForgePalette.AccentInk,
    onSecondary = Color.White,
    secondaryContainer = ForgePalette.LimeSoft,
    onSecondaryContainer = ForgePalette.Charcoal,
    background = ForgePalette.CanvasLight,
    onBackground = ForgePalette.Charcoal,
    surface = ForgePalette.SurfaceLight,
    onSurface = ForgePalette.Charcoal,
    surfaceVariant = ForgePalette.SurfaceMutedLight,
    onSurfaceVariant = ForgePalette.SecondaryInkLight,
    outline = ForgePalette.BorderLight,
    outlineVariant = ForgePalette.BorderLight,
    error = ForgePalette.ErrorFg,
    onError = Color.White,
    errorContainer = ForgePalette.ErrorBg,
    onErrorContainer = ForgePalette.ErrorFg
)

private val ForgeDarkScheme = darkColorScheme(
    primary = ForgePalette.Lime,
    onPrimary = ForgePalette.Charcoal,
    primaryContainer = ForgePalette.Lime,
    onPrimaryContainer = ForgePalette.Charcoal,
    secondary = Color(0xFF9AC72A),
    onSecondary = ForgePalette.Charcoal,
    secondaryContainer = Color(0xFF283314),
    onSecondaryContainer = ForgePalette.LimeSoft,
    background = ForgePalette.CanvasDark,
    onBackground = ForgePalette.TextPrimaryDark,
    surface = ForgePalette.SurfaceDark,
    onSurface = ForgePalette.TextPrimaryDark,
    surfaceVariant = ForgePalette.SurfaceMutedDark,
    onSurfaceVariant = ForgePalette.TextSecondaryDark,
    outline = ForgePalette.BorderDark,
    outlineVariant = ForgePalette.BorderDark,
    error = Color(0xFFF28B82),
    onError = Color(0xFF3C0906),
    errorContainer = Color(0xFF53201C),
    onErrorContainer = Color(0xFFFFDAD6)
)

@Composable
fun ForgeTheme(
    themeMode: AppThemeMode = AppThemeMode.SYSTEM,
    content: @Composable () -> Unit
) {
    val dark = when (themeMode) {
        AppThemeMode.SYSTEM -> isSystemInDarkTheme()
        AppThemeMode.LIGHT -> false
        AppThemeMode.DARK -> true
    }

    val semantics = if (dark) {
        ForgeSemanticColors(
            lime = ForgePalette.Lime,
            limeSoft = Color(0xFF2C3815),
            accentInk = ForgePalette.Lime,
            surfaceMuted = ForgePalette.SurfaceMutedDark,
            border = ForgePalette.BorderDark,
            carbs = Color(0xFFE5A93C),
            protein = Color(0xFF57C5B6),
            fat = Color(0xFFEC846A),
            water = Color(0xFF62AEEC),
            burned = Color(0xFFF0994E),
            completedDot = ForgePalette.Lime,
            restDot = Color(0xFF8A8E83),
            isDark = true
        )
    } else {
        ForgeSemanticColors(
            lime = ForgePalette.Lime,
            limeSoft = ForgePalette.LimeSoft,
            accentInk = ForgePalette.AccentInk,
            surfaceMuted = ForgePalette.SurfaceMutedLight,
            border = ForgePalette.BorderLight,
            carbs = Color(0xFFB87410),
            protein = Color(0xFF1F8E80),
            fat = Color(0xFFD05536),
            water = Color(0xFF2279B8),
            burned = Color(0xFFC96818),
            completedDot = ForgePalette.AccentInk,
            restDot = Color(0xFF8C8C84),
            isDark = false
        )
    }

    CompositionLocalProvider(LocalForgeColors provides semantics) {
        MaterialTheme(
            colorScheme = if (dark) ForgeDarkScheme else ForgeLightScheme,
            typography = ForgeTypography,
            shapes = ForgeShapes,
            content = content
        )
    }
}
