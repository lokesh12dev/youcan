package com.opennutritracker.app.forge.ui.theme

import android.app.Activity
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.core.view.WindowCompat
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opennutritracker.app.R
import com.opennutritracker.app.domain.model.AppThemeMode

/**
 * FORGE FITNESS — Canonical Signature Crimson Design System
 * Engineered from deep obsidian charcoal surfaces (#141414 -> #1C1C1C -> #262626 -> #333333),
 * signature atmospheric crimson gradients (#9C2019 -> #45120F, #801B16, #AD2720),
 * emerald performance completions (#078348), amber intermediate cues (#C99B43),
 * and cool lavender stretch/recovery accents (#7561C8).
 */
object ForgePalette {
    // Signature Crimson Obsidian Surfaces (Primary Dark Mode)
    val ObsidianBg = Color(0xFF141414)
    val ObsidianSurface = Color(0xFF1C1C1C)
    val ObsidianElevated = Color(0xFF262626)
    val ObsidianPill = Color(0xFF333333)
    val ObsidianBorder = Color(0xFF2E2E32)

    // Crimson Accents & Atmospheric Glows
    val CrimsonPrimary = Color(0xFF9C2019)
    val CrimsonDeep = Color(0xFF45120F)
    val CrimsonGlow = Color(0xFF801B16)
    val CrimsonBorder = Color(0xFFAD2720)
    val CrimsonMutedSurface = Color(0xFF291110)
    val CrimsonTextBright = Color(0xFFFF6D64)

    // Semantic Performance & Workout Discipline Tokens
    val Emerald = Color(0xFF078348)
    val EmeraldSoft = Color(0xFF0C2A1C)
    val Amber = Color(0xFFC99B43)
    val AmberSoft = Color(0xFF2B2210)
    val Lavender = Color(0xFF7561C8)
    val LavenderSoft = Color(0xFF1F1A33)
    val CoolSky = Color(0xFF48A5EC)

    // High-Contrast Crisp Ink & Legacy Compatible Aliases
    val TextPrimaryObsidian = Color(0xFFF6F6F8)
    val TextSecondaryObsidian = Color(0xFFA0A0A8)
    val Charcoal = Color(0xFF141414)
    val AuthCanvas = Color(0xFF141414)
    val AuthInputFill = Color(0xFF1C1C1C)
    val AuthSegmentBg = Color(0xFF262626)
    val AuthBorder = Color(0xFF333333)
    val AuthInk = Color(0xFFF6F6F8)
    val AuthMuted = Color(0xFFA0A0A8)

    val CanvasLight = Color(0xFFF6F4F3)
    val SurfaceLight = Color(0xFFFFFFFF)
    val SurfaceMutedLight = Color(0xFFEBE6E4)
    val BorderLight = Color(0xFFDDD6D3)
    val SecondaryInkLight = Color(0xFF635A57)

    val Lime = CrimsonPrimary
    val AuthLime = CrimsonPrimary
    val LimeSoft = CrimsonMutedSurface
    val AccentInk = CrimsonTextBright
    val CanvasDark = ObsidianBg
    val SurfaceDark = ObsidianSurface
    val SurfaceMutedDark = ObsidianElevated
    val BorderDark = ObsidianBorder
    val TextPrimaryDark = TextPrimaryObsidian
    val TextSecondaryDark = TextSecondaryObsidian

    val ErrorBg = Color(0xFF3D1313)
    val ErrorFg = Color(0xFFFF8C85)
    val ErrorBgLight = Color(0xFFFFE7E5)
    val ErrorFgLight = Color(0xFF9C2019)

    val CrimsonCtaBrush = Brush.horizontalGradient(listOf(CrimsonPrimary, CrimsonDeep))
    val AtmosphericHeaderBrush = Brush.verticalGradient(
        listOf(Color(0x52801B16), Color(0x18801B16), ObsidianBg)
    )
}

@Immutable
data class ForgeSemanticColors(
    // Preserved slots mapped to Crimson Design System tokens for instant ecosystem consistency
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
    val isDark: Boolean,
    // Dedicated Crimson Expansion tokens
    val crimsonPrimary: Color = ForgePalette.CrimsonPrimary,
    val crimsonDeep: Color = ForgePalette.CrimsonDeep,
    val crimsonGlow: Color = ForgePalette.CrimsonGlow,
    val crimsonBorder: Color = ForgePalette.CrimsonBorder,
    val elevatedSurface: Color = ForgePalette.ObsidianElevated,
    val pillSurface: Color = ForgePalette.ObsidianPill,
    val emerald: Color = ForgePalette.Emerald,
    val emeraldSoft: Color = ForgePalette.EmeraldSoft,
    val amber: Color = ForgePalette.Amber,
    val amberSoft: Color = ForgePalette.AmberSoft,
    val lavender: Color = ForgePalette.Lavender,
    val lavenderSoft: Color = ForgePalette.LavenderSoft
)

val LocalForgeColors = staticCompositionLocalOf {
    ForgeSemanticColors(
        lime = ForgePalette.CrimsonPrimary,
        limeSoft = ForgePalette.CrimsonMutedSurface,
        accentInk = ForgePalette.CrimsonTextBright,
        surfaceMuted = ForgePalette.ObsidianElevated,
        border = ForgePalette.ObsidianBorder,
        carbs = ForgePalette.Amber,
        protein = ForgePalette.Emerald,
        fat = ForgePalette.CrimsonTextBright,
        water = ForgePalette.CoolSky,
        burned = Color(0xFFF0994E),
        completedDot = ForgePalette.Emerald,
        restDot = Color(0xFF6B6B73),
        isDark = true
    )
}

@OptIn(ExperimentalTextApi::class)
val ForgeDisplayFont = FontFamily(
    Font(
        resId = R.font.plus_jakarta_sans,
        weight = FontWeight.Normal,
        variationSettings = FontVariation.Settings(FontVariation.weight(400))
    ),
    Font(
        resId = R.font.plus_jakarta_sans,
        weight = FontWeight.Medium,
        variationSettings = FontVariation.Settings(FontVariation.weight(500))
    ),
    Font(
        resId = R.font.plus_jakarta_sans,
        weight = FontWeight.SemiBold,
        variationSettings = FontVariation.Settings(FontVariation.weight(600))
    ),
    Font(
        resId = R.font.plus_jakarta_sans,
        weight = FontWeight.Bold,
        variationSettings = FontVariation.Settings(FontVariation.weight(700))
    ),
    Font(
        resId = R.font.plus_jakarta_sans,
        weight = FontWeight.ExtraBold,
        variationSettings = FontVariation.Settings(FontVariation.weight(800))
    )
)

@OptIn(ExperimentalTextApi::class)
val ForgeBodyFont = ForgeDisplayFont

@OptIn(ExperimentalTextApi::class)
val ForgeNumericFont = FontFamily(
    Font(
        resId = R.font.space_grotesk,
        weight = FontWeight.Medium,
        variationSettings = FontVariation.Settings(FontVariation.weight(500))
    ),
    Font(
        resId = R.font.space_grotesk,
        weight = FontWeight.Bold,
        variationSettings = FontVariation.Settings(FontVariation.weight(700))
    )
)

private val ForgeTypography = Typography(
    displayLarge = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.ExtraBold, fontSize = 32.sp, lineHeight = 38.sp, letterSpacing = (-0.5).sp),
    headlineLarge = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold, fontSize = 26.sp, lineHeight = 32.sp, letterSpacing = (-0.3).sp),
    headlineMedium = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold, fontSize = 22.sp, lineHeight = 28.sp),
    headlineSmall = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, lineHeight = 24.sp),
    titleLarge = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, lineHeight = 24.sp),
    titleMedium = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 22.sp),
    titleSmall = TextStyle(fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Medium, fontSize = 14.sp, lineHeight = 20.sp),
    bodyLarge = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.Normal, fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.Normal, fontSize = 12.sp, lineHeight = 16.sp),
    labelLarge = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.Bold, fontSize = 14.sp, lineHeight = 18.sp),
    labelMedium = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, lineHeight = 16.sp),
    labelSmall = TextStyle(fontFamily = ForgeBodyFont, fontWeight = FontWeight.Medium, fontSize = 11.sp, lineHeight = 14.sp)
)

private val ForgeShapes = Shapes(
    extraSmall = RoundedCornerShape(10.dp),
    small = RoundedCornerShape(14.dp),
    medium = RoundedCornerShape(18.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(28.dp)
)

private val ForgeDarkScheme = darkColorScheme(
    primary = ForgePalette.CrimsonPrimary,
    onPrimary = Color.White,
    primaryContainer = ForgePalette.CrimsonGlow,
    onPrimaryContainer = Color.White,
    secondary = ForgePalette.CrimsonPrimary,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFF4F1411),
    onSecondaryContainer = Color(0xFFFFD8D5),
    tertiary = ForgePalette.Lavender,
    onTertiary = Color.White,
    tertiaryContainer = ForgePalette.LavenderSoft,
    onTertiaryContainer = Color(0xFFE0D9FF),
    background = ForgePalette.ObsidianBg,
    onBackground = ForgePalette.TextPrimaryObsidian,
    surface = ForgePalette.ObsidianSurface,
    onSurface = ForgePalette.TextPrimaryObsidian,
    surfaceVariant = ForgePalette.ObsidianElevated,
    onSurfaceVariant = ForgePalette.TextSecondaryObsidian,
    outline = ForgePalette.ObsidianBorder,
    outlineVariant = ForgePalette.ObsidianPill,
    error = Color(0xFFFF7A73),
    onError = Color(0xFF3C0906),
    errorContainer = ForgePalette.ErrorBg,
    onErrorContainer = ForgePalette.ErrorFg
)

private val ForgeLightScheme = lightColorScheme(
    primary = ForgePalette.CrimsonPrimary,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFFDAD6),
    onPrimaryContainer = ForgePalette.CrimsonDeep,
    secondary = ForgePalette.Emerald,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFD1FAE5),
    onSecondaryContainer = Color(0xFF064E3B),
    background = ForgePalette.CanvasLight,
    onBackground = ForgePalette.Charcoal,
    surface = ForgePalette.SurfaceLight,
    onSurface = ForgePalette.Charcoal,
    surfaceVariant = ForgePalette.SurfaceMutedLight,
    onSurfaceVariant = ForgePalette.SecondaryInkLight,
    outline = ForgePalette.BorderLight,
    outlineVariant = ForgePalette.BorderLight,
    error = ForgePalette.ErrorFgLight,
    onError = Color.White,
    errorContainer = ForgePalette.ErrorBgLight,
    onErrorContainer = ForgePalette.ErrorFgLight
)

@Composable
fun ForgeTheme(
    themeMode: AppThemeMode = AppThemeMode.SYSTEM,
    content: @Composable () -> Unit
) {
    // Cinematic Obsidian Crimson is the default signature aesthetic unless LIGHT is explicitly selected
    val dark = when (themeMode) {
        AppThemeMode.LIGHT -> false
        AppThemeMode.DARK, AppThemeMode.SYSTEM -> true
    }

    val semantics = if (dark) {
        ForgeSemanticColors(
            lime = ForgePalette.CrimsonPrimary,
            limeSoft = ForgePalette.CrimsonMutedSurface,
            accentInk = ForgePalette.CrimsonTextBright,
            surfaceMuted = ForgePalette.ObsidianElevated,
            border = ForgePalette.ObsidianBorder,
            carbs = ForgePalette.Amber,
            protein = Color(0xFF34D399),
            fat = ForgePalette.CrimsonTextBright,
            water = ForgePalette.CoolSky,
            burned = Color(0xFFF59E0B),
            completedDot = ForgePalette.Emerald,
            restDot = Color(0xFF6B6B73),
            isDark = true
        )
    } else {
        ForgeSemanticColors(
            lime = ForgePalette.CrimsonPrimary,
            limeSoft = Color(0xFFFCE7E6),
            accentInk = ForgePalette.CrimsonPrimary,
            surfaceMuted = ForgePalette.SurfaceMutedLight,
            border = ForgePalette.BorderLight,
            carbs = Color(0xFFB47812),
            protein = ForgePalette.Emerald,
            fat = ForgePalette.CrimsonPrimary,
            water = Color(0xFF1D6FA8),
            burned = Color(0xFFC25E00),
            completedDot = ForgePalette.Emerald,
            restDot = Color(0xFF8C8582),
            isDark = false,
            elevatedSurface = Color(0xFFF3EEEC),
            pillSurface = Color(0xFFE7DFDC),
            emeraldSoft = Color(0xFFE3F5EC),
            amberSoft = Color(0xFFFAF0DA),
            lavenderSoft = Color(0xFFECE9FA)
        )
    }

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window
            if (window != null) {
                WindowCompat.getInsetsController(window, view).apply {
                    isAppearanceLightStatusBars = !dark
                    isAppearanceLightNavigationBars = !dark
                }
            }
        }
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
