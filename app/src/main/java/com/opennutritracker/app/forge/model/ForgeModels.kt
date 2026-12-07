package com.opennutritracker.app.forge.model

import kotlinx.serialization.Serializable
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.IsoFields
import kotlin.math.roundToInt

enum class ForgeUserRole(val label: String) {
    CLIENT("Member"),
    TRAINER("Trainer"),
    OWNER("Owner");

    companion object {
        fun fromRaw(raw: String?): ForgeUserRole = when (raw?.uppercase()) {
            "TRAINER" -> TRAINER
            "OWNER" -> OWNER
            else -> CLIENT
        }
    }
}

@Serializable
data class ForgeSession(
    val userId: String,
    val name: String,
    val email: String? = null,
    val phone: String? = null,
    val role: String = "CLIENT",
    val hidePhoneNumber: Boolean = true,
    val preferredUnits: String = "METRIC",
    val preferredTheme: String = "SYSTEM",
    val isOfflineLocal: Boolean = false,
    val clerkLinked: Boolean = false,
    val avatarUrl: String? = null,
    val artworkAvatarId: String? = null,
    val onboardingCompleted: Boolean = false
)

enum class ForgeOnboardingGoal(val apiValue: String, val label: String, val subtitle: String) {
    FAT_LOSS("FAT_LOSS", "Fat Loss", "Cut body fat while preserving lean strength"),
    MUSCLE_BUILDING("MUSCLE_BUILDING", "Muscle Building", "Progressive hypertrophy & protein surplus"),
    STRENGTH("STRENGTH", "Strength", "Heavier compound lifts & 1RM gains"),
    ENDURANCE("ENDURANCE", "Endurance", "Work capacity, stamina & conditioning");

    companion object {
        fun fromRaw(raw: String?): ForgeOnboardingGoal =
            entries.firstOrNull { it.apiValue.equals(raw, ignoreCase = true) } ?: MUSCLE_BUILDING
    }
}

enum class ForgeExperienceLevel(val apiValue: String, val label: String, val subtitle: String) {
    BEGINNER("BEGINNER", "Beginner", "New to structured lifting (< 6 months)"),
    INTERMEDIATE("INTERMEDIATE", "Intermediate", "Consistent training (6–24 months)"),
    ADVANCED("ADVANCED", "Advanced", "2+ years of structured periodization");

    companion object {
        fun fromRaw(raw: String?): ForgeExperienceLevel =
            entries.firstOrNull { it.apiValue.equals(raw, ignoreCase = true) } ?: INTERMEDIATE
    }
}

@Serializable
data class ForgeOnboardingProfile(
    val goal: String = ForgeOnboardingGoal.MUSCLE_BUILDING.apiValue,
    val experience: String = ForgeExperienceLevel.INTERMEDIATE.apiValue,
    val equipment: List<String> = listOf("Dumbbells", "Machines", "Bodyweight"),
    val daysPerWeek: Int = 4,
    val weekdays: List<Int> = listOf(1, 3, 5, 6),
    val birthdayIso: String = "2000-01-01",
    val heightCm: Double = 175.0,
    val weightKg: Double = 72.0,
    val artworkAvatarId: String = "avt_08_01",
    val completed: Boolean = false
)

@Serializable
data class ForgeNutritionTargets(
    val dailyCalories: Int = 2200,
    val proteinGrams: Int = 150,
    val carbsGrams: Int = 230,
    val fatsGrams: Int = 70,
    val isDefaultFallback: Boolean = true
)

enum class WorkoutCategory(val label: String, val defaultMets: Double) {
    PUSH("Push", 5.0),
    PULL("Pull", 5.0),
    LEGS("Legs", 6.0),
    UPPER("Upper", 5.0),
    LOWER("Lower", 5.5),
    FULL_BODY("Full Body", 5.5),
    CARDIO("Cardio", 7.5),
    MOBILITY("Mobility", 3.0),
    CUSTOM("Custom", 5.0),
    REST("Rest Day", 0.0);

    companion object {
        fun fromRaw(raw: String?): WorkoutCategory = entries.firstOrNull {
            it.name.equals(raw, ignoreCase = true)
        } ?: CUSTOM
    }
}

enum class WorkoutStatus {
    IN_PROGRESS,
    COMPLETED,
    REST;

    companion object {
        fun fromRaw(raw: String?): WorkoutStatus = entries.firstOrNull {
            it.name.equals(raw, ignoreCase = true)
        } ?: COMPLETED
    }
}

@Serializable
data class WorkoutSetLog(
    val id: String,
    val setOrder: Int,
    val reps: Int,
    val weightKg: Double,
    val isWarmup: Boolean = false,
    val completed: Boolean = true,
    val rpe: Double? = null,
    val rir: Int? = null
)

@Serializable
data class WorkoutExerciseLog(
    val id: String,
    val exerciseName: String,
    val muscleGroup: String = "",
    val orderIndex: Int = 0,
    val sets: List<WorkoutSetLog> = emptyList()
)

@Serializable
data class WorkoutSessionRecord(
    val id: String,
    val clientId: String,
    val title: String,
    val category: String = WorkoutCategory.FULL_BODY.name,
    val status: String = WorkoutStatus.COMPLETED.name,
    val performedDate: String, // YYYY-MM-DD
    val startedAtMs: Long = System.currentTimeMillis(),
    val endedAtMs: Long? = null,
    val durationSec: Int = 0,
    val caloriesBurned: Int = 0,
    val notes: String? = null,
    val exercises: List<WorkoutExerciseLog> = emptyList(),
    val synced: Boolean = false
) {
    val categoryEnum: WorkoutCategory get() = WorkoutCategory.fromRaw(category)
    val statusEnum: WorkoutStatus get() = WorkoutStatus.fromRaw(status)

    val workingSetCount: Int
        get() = exercises.sumOf { ex -> ex.sets.count { it.completed && !it.isWarmup } }

    val totalVolumeKg: Double
        get() = exercises.sumOf { ex ->
            ex.sets.filter { it.completed && !it.isWarmup }.sumOf { it.reps * it.weightKg }
        }
}

@Serializable
data class WorkoutPlanExercise(
    val id: String,
    val exerciseName: String,
    val muscleGroup: String = "",
    val targetSets: Int = 3,
    val targetReps: Int = 10,
    val targetWeightKg: Double = 20.0
)

@Serializable
data class WorkoutPlanRecord(
    val id: String,
    val clientId: String,
    val name: String,
    val category: String = WorkoutCategory.FULL_BODY.name,
    val scheduledDaysCsv: String = "MON,WED,FRI",
    val exercises: List<WorkoutPlanExercise> = emptyList(),
    val synced: Boolean = false
)

@Serializable
data class ExerciseMediaAssetItem(
    val mediaId: String,
    val mediaType: String = "VIDEO",
    val variation: String? = null,
    val cameraAngle: String? = null,
    val durationSeconds: Double? = null,
    val width: Int? = null,
    val height: Int? = null,
    val thumbnailUrl: String? = null,
    val streamUrl: String? = null,
    val playbackKey: String = "",
    val isPrimary: Boolean = false
)

data class ExerciseCatalogEntry(
    val id: String,
    val name: String,
    val section: String,
    val muscleGroup: String,
    val primaryMuscles: String,
    val analysis: String,
    val mediaType: String,
    val source: String,
    val assetId: String = id,
    val equipment: String = "",
    val difficulty: String = "Intermediate",
    val category: String = "Strength",
    val durationSeconds: Double? = null,
    val secondaryMuscles: List<String> = emptyList(),
    val stabilizingMuscles: List<String> = emptyList(),
    val instructions: List<String> = emptyList(),
    val commonMistakes: List<String> = emptyList(),
    val correctiveCues: List<String> = emptyList(),
    val isWarmup: Boolean = false,
    val isCooldown: Boolean = false,
    val mediaAssets: List<ExerciseMediaAssetItem> = emptyList()
) {
    val primaryMedia: ExerciseMediaAssetItem?
        get() = mediaAssets.firstOrNull { it.isPrimary && !it.streamUrl.isNullOrBlank() }
            ?: mediaAssets.firstOrNull { !it.streamUrl.isNullOrBlank() }
            ?: mediaAssets.firstOrNull()

    val hasVerifiedVideo: Boolean
        get() = mediaAssets.any { it.mediaType.equals("VIDEO", ignoreCase = true) && !it.streamUrl.isNullOrBlank() }
}

data class GymDirectoryEntry(
    val id: String,
    val name: String,
    val locality: String,
    val address: String,
    val pinCode: String,
    val zone: String,
    val facilityType: String,
    val source: String
)

data class LearnContentItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val body: String,
    val location: String = "Both",
    val calories: Int? = null,
    val proteinG: Int? = null,
    val summary: String = "",
    val readMinutes: Int? = null
)

data class PersonalRecordSummary(
    val exerciseName: String,
    val bestWeightKg: Double,
    val bestReps: Int,
    val estimated1RmKg: Double,
    val achievedDate: String
)

data class BackendFoodLog(
    val id: String,
    val clientId: String?,
    val mealType: String,
    val itemName: String,
    val calories: Int,
    val proteinGrams: Int,
    val carbsGrams: Int,
    val fatsGrams: Int,
    val loggedDate: String
)

object ForgeWorkoutAnalytics {
    fun startOfWeekMonday(date: LocalDate): LocalDate =
        date.with(DayOfWeek.MONDAY)

    fun isoWeekNumber(date: LocalDate): Int =
        date.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR)

    fun epley1Rm(weightKg: Double, reps: Int): Double {
        if (weightKg <= 0.0 || reps <= 0) return 0.0
        if (reps == 1) return weightKg
        return weightKg * (1.0 + reps / 30.0)
    }

    fun estimateCaloriesBurned(
        category: WorkoutCategory,
        durationSec: Int,
        bodyWeightKg: Double?
    ): Int {
        if (category == WorkoutCategory.REST || durationSec <= 0) return 0
        val weight = bodyWeightKg ?: return 0
        val hours = durationSec / 3600.0
        return (category.defaultMets * weight * hours).roundToInt().coerceAtLeast(1)
    }

    fun progressiveOverloadHint(
        exerciseName: String,
        history: List<WorkoutSessionRecord>
    ): String? {
        val lastSets = history
            .filter { it.statusEnum == WorkoutStatus.COMPLETED }
            .sortedByDescending { it.performedDate }
            .flatMap { it.exercises }
            .firstOrNull { it.exerciseName.equals(exerciseName, ignoreCase = true) }
            ?.sets
            ?.filter { it.completed && !it.isWarmup }
            .orEmpty()
        if (lastSets.isEmpty()) return null
        val topSet = lastSets.maxByOrNull { it.weightKg * it.reps } ?: return null
        return if (topSet.reps >= 12) {
            "Last: ${formatWeight(topSet.weightKg, true)} x ${topSet.reps} · Try +2.5 kg"
        } else {
            "Last: ${formatWeight(topSet.weightKg, true)} x ${topSet.reps} · Aim for ${topSet.reps + 1} reps"
        }
    }

    fun computePersonalRecords(sessions: List<WorkoutSessionRecord>): List<PersonalRecordSummary> {
        val map = mutableMapOf<String, PersonalRecordSummary>()
        for (session in sessions) {
            if (session.statusEnum != WorkoutStatus.COMPLETED) continue
            for (ex in session.exercises) {
                for (set in ex.sets) {
                    if (!set.completed || set.isWarmup || set.weightKg <= 0 || set.reps <= 0) continue
                    val est = epley1Rm(set.weightKg, set.reps)
                    val existing = map[ex.exerciseName.lowercase()]
                    if (existing == null || est > existing.estimated1RmKg) {
                        map[ex.exerciseName.lowercase()] = PersonalRecordSummary(
                            exerciseName = ex.exerciseName,
                            bestWeightKg = set.weightKg,
                            bestReps = set.reps,
                            estimated1RmKg = est,
                            achievedDate = session.performedDate
                        )
                    }
                }
            }
        }
        return map.values.sortedByDescending { it.estimated1RmKg }
    }

    fun formatWeight(kg: Double, isMetric: Boolean): String {
        val value = if (isMetric) kg else kg * 2.20462
        val unit = if (isMetric) "kg" else "lb"
        val rounded = (value * 10.0).roundToInt() / 10.0
        return if (rounded % 1.0 == 0.0) "${rounded.toInt()} $unit" else "$rounded $unit"
    }

    fun formatDuration(seconds: Int): String {
        val mins = seconds / 60
        val secs = seconds % 60
        return if (mins >= 60) {
            val hrs = mins / 60
            val rem = mins % 60
            "${hrs}h ${rem}m"
        } else if (mins > 0) {
            "${mins}m ${secs.toString().padStart(2, '0')}s"
        } else {
            "${secs}s"
        }
    }

    fun computeBarbellPlates(
        targetKg: Double,
        barKg: Double = 20.0,
        availablePlates: List<Double> = listOf(25.0, 20.0, 15.0, 10.0, 5.0, 2.5, 1.25)
    ): Pair<Double, List<Double>> {
        if (targetKg <= barKg) return barKg to emptyList()
        var perSideRemaining = (targetKg - barKg) / 2.0
        val chosen = mutableListOf<Double>()
        for (plate in availablePlates.sortedDescending()) {
            while (perSideRemaining + 1e-6 >= plate) {
                chosen.add(plate)
                perSideRemaining -= plate
            }
        }
        val achievable = barKg + chosen.sum() * 2.0
        return achievable to chosen
    }
}
