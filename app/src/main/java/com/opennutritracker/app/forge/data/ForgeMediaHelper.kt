package com.opennutritracker.app.forge.data

import androidx.annotation.DrawableRes
import com.opennutritracker.app.BuildConfig
import com.opennutritracker.app.R

data class ArtworkAvatarOption(
    val id: String,
    val label: String,
    val tagline: String,
    @DrawableRes val drawableRes: Int
)

/**
 * Cloudinary CDN URL helper + bundled artwork fallback mapper.
 * Only non-secret cloud name (`CLOUDINARY_CLOUD_NAME`) is read from BuildConfig.
 * API secrets and signed upload params remain strictly on the NestJS backend.
 */
object ForgeMediaHelper {
    val artworkAvatarOptions: List<ArtworkAvatarOption> = listOf(
        ArtworkAvatarOption("avt_08_01", "Vanguard", "Focused strength", R.drawable.forge_avt_01),
        ArtworkAvatarOption("avt_08_02", "Kinetic", "Conditioning drive", R.drawable.forge_avt_02),
        ArtworkAvatarOption("avt_08_03", "Apex", "Hypertrophy specialist", R.drawable.forge_avt_03),
        ArtworkAvatarOption("avt_08_04", "Zenith", "Mobility & core", R.drawable.forge_avt_04),
        ArtworkAvatarOption("avt_08_05", "Pulse", "Endurance runner", R.drawable.forge_avt_05),
        ArtworkAvatarOption("avt_08_06", "Titan", "Power & barbell", R.drawable.forge_avt_06)
    )

    @DrawableRes
    fun avatarDrawableRes(avatarId: String?): Int {
        return artworkAvatarOptions.firstOrNull { it.id == avatarId }?.drawableRes
            ?: R.drawable.forge_avt_01
    }

    @DrawableRes
    fun anatomyDrawableForSection(sectionOrMuscle: String): Int {
        val norm = sectionOrMuscle.lowercase()
        return when {
            norm.contains("leg") || norm.contains("glute") || norm.contains("quad") || norm.contains("hamstring") ->
                R.drawable.forge_anatomy_legs
            norm.contains("back") || norm.contains("pull") || norm.contains("bicep") || norm.contains("lat") ->
                R.drawable.forge_anatomy_pull
            norm.contains("core") || norm.contains("ab") || norm.contains("oblique") ->
                R.drawable.forge_anatomy_core
            else -> R.drawable.forge_anatomy_push
        }
    }

    @DrawableRes
    fun exerciseHeroForSection(section: String): Int {
        val norm = section.lowercase()
        return when {
            norm.contains("leg") || norm.contains("glute") || norm.contains("squat") ->
                R.drawable.forge_exercise_squat
            norm.contains("lunge") || norm.contains("cardio") || norm.contains("lower") ->
                R.drawable.forge_exercise_lunge
            norm.contains("arm") || norm.contains("shoulder") || norm.contains("core") ->
                R.drawable.forge_exercise_dumbbell
            else -> R.drawable.forge_exercise_barbell
        }
    }

    @DrawableRes
    fun mealPhotoDrawable(mealTypeOrTitle: String): Int {
        val norm = mealTypeOrTitle.lowercase()
        return when {
            norm.contains("breakfast") || norm.contains("oat") || norm.contains("egg") ->
                R.drawable.forge_food_breakfast
            norm.contains("lunch") || norm.contains("dal") || norm.contains("rice") || norm.contains("thali") ->
                R.drawable.forge_food_lunch
            norm.contains("snack") || norm.contains("shake") || norm.contains("fruit") ->
                R.drawable.forge_food_snack
            norm.contains("protein") || norm.contains("chicken") || norm.contains("paneer") ->
                R.drawable.forge_meal_protein
            else -> R.drawable.forge_food_bowl
        }
    }

    @DrawableRes
    fun programHeroDrawable(goalOrTitle: String): Int {
        val norm = goalOrTitle.lowercase()
        return when {
            norm.contains("cardio") || norm.contains("endurance") || norm.contains("fat") ->
                R.drawable.forge_ath_cardio
            norm.contains("strength") || norm.contains("power") || norm.contains("barbell") ->
                R.drawable.forge_ath_strength
            else -> R.drawable.forge_ath_programs
        }
    }

    @DrawableRes
    fun assistantAvatarDrawable(): Int = R.drawable.forge_assistant_avatar

    fun isUploadsEnabled(
        enabled: Boolean = BuildConfig.ENABLE_CLOUDINARY_UPLOADS,
        cloudName: String = BuildConfig.CLOUDINARY_CLOUD_NAME
    ): Boolean = enabled && cloudName.trim().isNotEmpty()

    fun buildImageUrl(
        publicIdOrUrl: String?,
        widthPx: Int = 800,
        cloudName: String = BuildConfig.CLOUDINARY_CLOUD_NAME
    ): String? {
        val raw = publicIdOrUrl?.trim().orEmpty()
        if (raw.isEmpty() || raw.contains("..")) return null
        if (raw.startsWith("https://")) return raw
        if (raw.startsWith("http://")) return null

        val cleanCloud = cloudName.trim()
        if (cleanCloud.isEmpty()) return null
        val cleanId = raw.trimStart('/')
        val clampedWidth = widthPx.coerceIn(64, 2048)
        return "https://res.cloudinary.com/$cleanCloud/image/upload/f_auto,q_auto,w_$clampedWidth/$cleanId"
    }

    fun buildVideoPosterUrl(
        publicId: String?,
        widthPx: Int = 720,
        cloudName: String = BuildConfig.CLOUDINARY_CLOUD_NAME
    ): String? {
        val raw = publicId?.trim().orEmpty()
        if (raw.isEmpty() || raw.contains("..") || raw.startsWith("http")) return null
        val cleanCloud = cloudName.trim()
        if (cleanCloud.isEmpty()) return null
        val cleanId = raw.trimStart('/').substringBeforeLast('.')
        val clampedWidth = widthPx.coerceIn(64, 1920)
        return "https://res.cloudinary.com/$cleanCloud/video/upload/so_0,f_auto,q_auto,w_$clampedWidth/$cleanId.jpg"
    }

    fun cloudinaryStatusLabel(
        enabled: Boolean = BuildConfig.ENABLE_CLOUDINARY_UPLOADS,
        cloudName: String = BuildConfig.CLOUDINARY_CLOUD_NAME
    ): String {
        val cleanCloud = cloudName.trim().ifEmpty { "unset" }
        return if (enabled && cloudName.trim().isNotEmpty()) {
            "Cloudinary Media: Enabled (Cloud: $cleanCloud · signed upload flow)"
        } else {
            "Cloudinary Media: Uploads disabled by flag (NOT CONNECTED · Cloud: $cleanCloud · Bundled visuals active)"
        }
    }
}
