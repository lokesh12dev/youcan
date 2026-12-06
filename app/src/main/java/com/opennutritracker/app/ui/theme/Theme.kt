package com.opennutritracker.app.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opennutritracker.app.R
import com.opennutritracker.app.domain.model.AppThemeMode

@Immutable
data class NutriSemanticColors(
    val carbs: Color,
    val fat: Color,
    val protein: Color,
    val water: Color,
    val burned: Color,
    val onTrack: Color,
    val slightlyOff: Color,
    val offTrack: Color,
    val cardBorder: Color,
    val warningContainer: Color,
    val onWarningContainer: Color
)

val LocalNutriColors = staticCompositionLocalOf {
    NutriSemanticColors(
        carbs = Color(0xFFB87410),
        fat = Color(0xFFD05536),
        protein = Color(0xFF1F8E80),
        water = Color(0xFF2279B8),
        burned = Color(0xFFC96818),
        onTrack = Color(0xFF1F8E57),
        slightlyOff = Color(0xFFC78A1C),
        offTrack = Color(0xFFC74337),
        cardBorder = Color(0xFFE3DDD3),
        warningContainer = Color(0xFFFFF1D6),
        onWarningContainer = Color(0xFF5D3A00)
    )
}

object AccentSwatches {
    val presets: List<Pair<String, Long>> = listOf(
        "Forest" to 0xFF0E7A4DL,
        "Emerald" to 0xFF138A63L,
        "Teal" to 0xFF0F766EL,
        "Ocean" to 0xFF1565C0L,
        "Cobalt" to 0xFF2B59C3L,
        "Indigo" to 0xFF4F46E5L,
        "Plum" to 0xFF7C3AEDL,
        "Berry" to 0xFFAD1457L,
        "Rose" to 0xFFC23B5AL,
        "Terracotta" to 0xFFC8553DL,
        "Amber" to 0xFFB87410L,
        "Olive" to 0xFF5B7A29L,
        "Sage" to 0xFF4D7C5DL,
        "Slate" to 0xFF475569L,
        "Espresso" to 0xFF6D4C41L,
        "Graphite" to 0xFF3F3D39L
    )
}

val PoppinsFontFamily = FontFamily(
    Font(R.font.poppins, FontWeight.Normal),
    Font(R.font.poppins, FontWeight.Medium),
    Font(R.font.poppins, FontWeight.SemiBold),
    Font(R.font.poppins, FontWeight.Bold)
)

val NunitoFontFamily = FontFamily(
    Font(R.font.nunito, FontWeight.Normal),
    Font(R.font.nunito, FontWeight.Medium),
    Font(R.font.nunito, FontWeight.SemiBold),
    Font(R.font.nunito, FontWeight.Bold)
)

private val NutriTypography = Typography(
    displayLarge = TextStyle(fontFamily = PoppinsFontFamily, fontWeight = FontWeight.Bold, fontSize = 36.sp, lineHeight = 42.sp),
    displayMedium = TextStyle(fontFamily = PoppinsFontFamily, fontWeight = FontWeight.Bold, fontSize = 30.sp, lineHeight = 36.sp),
    headlineLarge = TextStyle(fontFamily = PoppinsFontFamily, fontWeight = FontWeight.SemiBold, fontSize = 26.sp, lineHeight = 32.sp),
    headlineMedium = TextStyle(fontFamily = PoppinsFontFamily, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 28.sp),
    headlineSmall = TextStyle(fontFamily = PoppinsFontFamily, fontWeight = FontWeight.SemiBold, fontSize = 19.sp, lineHeight = 25.sp),
    titleLarge = TextStyle(fontFamily = PoppinsFontFamily, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, lineHeight = 24.sp),
    titleMedium = TextStyle(fontFamily = PoppinsFontFamily, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 22.sp),
    titleSmall = TextStyle(fontFamily = PoppinsFontFamily, fontWeight = FontWeight.Medium, fontSize = 14.sp, lineHeight = 20.sp),
    bodyLarge = TextStyle(fontFamily = NunitoFontFamily, fontWeight = FontWeight.Normal, fontSize = 16.sp, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontFamily = NunitoFontFamily, fontWeight = FontWeight.Normal, fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontFamily = NunitoFontFamily, fontWeight = FontWeight.Normal, fontSize = 12.sp, lineHeight = 16.sp),
    labelLarge = TextStyle(fontFamily = NunitoFontFamily, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, lineHeight = 18.sp),
    labelMedium = TextStyle(fontFamily = NunitoFontFamily, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, lineHeight = 16.sp),
    labelSmall = TextStyle(fontFamily = NunitoFontFamily, fontWeight = FontWeight.Medium, fontSize = 11.sp, lineHeight = 14.sp)
)

private val NutriShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(18.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(28.dp)
)

private fun buildLightColorScheme(accent: Color): ColorScheme {
    val onAccent = if (accent.luminance() > 0.45f) Color(0xFF1C1B19) else Color.White
    val container = Color(
        red = (accent.red * 0.16f + 0.84f).coerceIn(0f, 1f),
        green = (accent.green * 0.16f + 0.84f).coerceIn(0f, 1f),
        blue = (accent.blue * 0.16f + 0.84f).coerceIn(0f, 1f),
        alpha = 1f
    )
    return lightColorScheme(
        primary = accent,
        onPrimary = onAccent,
        primaryContainer = container,
        onPrimaryContainer = Color(0xFF13241B),
        secondary = Color(0xFF1F8E80),
        onSecondary = Color.White,
        secondaryContainer = Color(0xFFD9F1ED),
        onSecondaryContainer = Color(0xFF0B352F),
        tertiary = Color(0xFFB87410),
        onTertiary = Color.White,
        tertiaryContainer = Color(0xFFFAECD4),
        onTertiaryContainer = Color(0xFF422900),
        background = Color(0xFFF7F4EF),
        onBackground = Color(0xFF1C1B19),
        surface = Color(0xFFFFFFFF),
        onSurface = Color(0xFF1C1B19),
        surfaceVariant = Color(0xFFEFECE6),
        onSurfaceVariant = Color(0xFF5E5B55),
        surfaceContainerLowest = Color(0xFFFFFFFF),
        surfaceContainerLow = Color(0xFFFAF8F4),
        surfaceContainer = Color(0xFFF3EFE8),
        surfaceContainerHigh = Color(0xFFECE7DE),
        outline = Color(0xFFD8D2C6),
        outlineVariant = Color(0xFFE6E1D8),
        error = Color(0xFFC74337),
        onError = Color.White,
        errorContainer = Color(0xFFFBE1DE),
        onErrorContainer = Color(0xFF5C150F)
    )
}

private fun buildDarkColorScheme(accent: Color): ColorScheme {
    val brightenedAccent = Color(
        red = (accent.red * 0.65f + 0.35f).coerceIn(0f, 1f),
        green = (accent.green * 0.65f + 0.35f).coerceIn(0f, 1f),
        blue = (accent.blue * 0.65f + 0.35f).coerceIn(0f, 1f),
        alpha = 1f
    )
    val container = Color(
        red = (accent.red * 0.35f + 0.10f).coerceIn(0f, 1f),
        green = (accent.green * 0.35f + 0.10f).coerceIn(0f, 1f),
        blue = (accent.blue * 0.35f + 0.10f).coerceIn(0f, 1f),
        alpha = 1f
    )
    return darkColorScheme(
        primary = brightenedAccent,
        onPrimary = Color(0xFF0E1B14),
        primaryContainer = container,
        onPrimaryContainer = Color(0xFFE5F6ED),
        secondary = Color(0xFF57C5B6),
        onSecondary = Color(0xFF092521),
        secondaryContainer = Color(0xFF1A3A36),
        onSecondaryContainer = Color(0xFFCFEFED),
        tertiary = Color(0xFFE5A93C),
        onTertiary = Color(0xFF281900),
        tertiaryContainer = Color(0xFF423117),
        onTertiaryContainer = Color(0xFFFCE8C5),
        background = Color(0xFF1B1A18),
        onBackground = Color(0xFFF5F2EC),
        surface = Color(0xFF252320),
        onSurface = Color(0xFFF5F2EC),
        surfaceVariant = Color(0xFF322F2A),
        onSurfaceVariant = Color(0xFFB8B3A8),
        surfaceContainerLowest = Color(0xFF1E1D1A),
        surfaceContainerLow = Color(0xFF252320),
        surfaceContainer = Color(0xFF2C2925),
        surfaceContainerHigh = Color(0xFF35322D),
        outline = Color(0xFF47433B),
        outlineVariant = Color(0xFF39362F),
        error = Color(0xFFED7B70),
        onError = Color(0xFF3B0905),
        errorContainer = Color(0xFF53201C),
        onErrorContainer = Color(0xFFFFDAD6)
    )
}

@Composable
fun NutriTrackerTheme(
    themeMode: AppThemeMode = AppThemeMode.SYSTEM,
    useMaterialYou: Boolean = false,
    accentColorHex: Long = 0xFF0E7A4DL,
    content: @Composable () -> Unit
) {
    val systemDark = isSystemInDarkTheme()
    val darkTheme = when (themeMode) {
        AppThemeMode.SYSTEM -> systemDark
        AppThemeMode.LIGHT -> false
        AppThemeMode.DARK -> true
    }

    val context = LocalContext.current
    val colorScheme = if (useMaterialYou && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
    } else {
        val accent = Color(accentColorHex)
        if (darkTheme) buildDarkColorScheme(accent) else buildLightColorScheme(accent)
    }

    val semanticColors = if (darkTheme) {
        NutriSemanticColors(
            carbs = Color(0xFFE5A93C),
            fat = Color(0xFFEC846A),
            protein = Color(0xFF57C5B6),
            water = Color(0xFF62AEEC),
            burned = Color(0xFFF0994E),
            onTrack = Color(0xFF49D08D),
            slightlyOff = Color(0xFFE5B34C),
            offTrack = Color(0xFFED7B70),
            cardBorder = Color(0xFF38342E),
            warningContainer = Color(0xFF423117),
            onWarningContainer = Color(0xFFF9DFB0)
        )
    } else {
        NutriSemanticColors(
            carbs = Color(0xFFB87410),
            fat = Color(0xFFD05536),
            protein = Color(0xFF1F8E80),
            water = Color(0xFF2279B8),
            burned = Color(0xFFC96818),
            onTrack = Color(0xFF1F8E57),
            slightlyOff = Color(0xFFC78A1C),
            offTrack = Color(0xFFC74337),
            cardBorder = Color(0xFFE4DDD2),
            warningContainer = Color(0xFFFFF1D6),
            onWarningContainer = Color(0xFF5D3A00)
        )
    }

    CompositionLocalProvider(LocalNutriColors provides semanticColors) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = NutriTypography,
            shapes = NutriShapes,
            content = content
        )
    }
}
