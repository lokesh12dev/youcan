package com.opennutritracker.app.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey
import com.opennutritracker.app.domain.model.ActivityCategory
import com.opennutritracker.app.domain.model.AppThemeMode
import com.opennutritracker.app.domain.model.BodyWeightUnit
import com.opennutritracker.app.domain.model.CaloriesProfile
import com.opennutritracker.app.domain.model.Gender
import com.opennutritracker.app.domain.model.MealSource
import com.opennutritracker.app.domain.model.MealType
import com.opennutritracker.app.domain.model.PalCategory
import com.opennutritracker.app.domain.model.WeightGoal

@Entity(tableName = "user_profiles")
data class UserProfileEntity(
    @PrimaryKey val id: String,
    val name: String,
    val birthdayEpochDay: Long,
    val heightCm: Double,
    val weightKg: Double,
    val targetWeightKg: Double? = null,
    val weeklyWeightGoalKg: Double? = null,
    val caloriesTaperEnabled: Boolean = false,
    val gender: Gender,
    val caloriesProfile: CaloriesProfile? = null,
    val pal: PalCategory,
    val goal: WeightGoal,
    val avatarDrawable: String? = null,
    val isActive: Boolean = true
)

@Entity(tableName = "intake_records")
data class IntakeRecordEntity(
    @PrimaryKey val id: String,
    val profileId: String,
    val dateIso: String,
    val timestampMs: Long,
    val mealType: MealType,
    val amount: Double,
    val unit: String,
    val mealCode: String,
    val mealName: String,
    val mealBrands: String? = null,
    val imageUrl: String? = null,
    val drawableResName: String? = null,
    val kcal100: Double,
    val carbs100: Double,
    val fat100: Double,
    val protein100: Double,
    val sugars100: Double? = null,
    val saturatedFat100: Double? = null,
    val fiber100: Double? = null,
    val sodium100: Double? = null,
    val potassium100: Double? = null,
    val magnesium100: Double? = null,
    val calcium100: Double? = null,
    val iron100: Double? = null,
    val vitaminD100: Double? = null,
    val vitaminB12100: Double? = null
) {
    private val factor: Double get() = amount / 100.0
    val totalKcal: Double get() = kcal100 * factor
    val totalCarbs: Double get() = carbs100 * factor
    val totalFat: Double get() = fat100 * factor
    val totalProtein: Double get() = protein100 * factor
    val totalSugars: Double get() = (sugars100 ?: 0.0) * factor
    val totalSaturatedFat: Double get() = (saturatedFat100 ?: 0.0) * factor
    val totalFiber: Double get() = (fiber100 ?: 0.0) * factor
    val totalSodium: Double get() = (sodium100 ?: 0.0) * factor
    val totalPotassium: Double get() = (potassium100 ?: 0.0) * factor
    val totalMagnesium: Double get() = (magnesium100 ?: 0.0) * factor
    val totalCalcium: Double get() = (calcium100 ?: 0.0) * factor
    val totalIron: Double get() = (iron100 ?: 0.0) * factor
    val totalVitaminD: Double get() = (vitaminD100 ?: 0.0) * factor
    val totalVitaminB12: Double get() = (vitaminB12100 ?: 0.0) * factor
}

@Entity(tableName = "user_activities")
data class UserActivityRecordEntity(
    @PrimaryKey val id: String,
    val profileId: String,
    val dateIso: String,
    val timestampMs: Long,
    val activityCode: String,
    val activityName: String,
    val activityCategory: ActivityCategory,
    val mets: Double,
    val durationMin: Double,
    val burnedKcal: Double,
    val isCustom: Boolean = false
)

@Entity(tableName = "water_records")
data class WaterRecordEntity(
    @PrimaryKey val id: String,
    val profileId: String,
    val dateIso: String,
    val timestampMs: Long,
    val amountMl: Int
)

@Entity(tableName = "weight_records")
data class WeightRecordEntity(
    @PrimaryKey val id: String,
    val profileId: String,
    val dateIso: String,
    val weightKg: Double
)

@Entity(tableName = "custom_meals")
data class CustomMealEntity(
    @PrimaryKey val code: String,
    val profileId: String,
    val name: String,
    val brands: String? = null,
    val drawableResName: String? = null,
    val imageUrl: String? = null,
    val servingQuantity: Double = 100.0,
    val servingUnit: String = "g",
    val source: MealSource = MealSource.CUSTOM,
    val kcal100: Double,
    val carbs100: Double,
    val fat100: Double,
    val protein100: Double,
    val sugars100: Double? = null,
    val saturatedFat100: Double? = null,
    val fiber100: Double? = null,
    val sodium100: Double? = null,
    val potassium100: Double? = null,
    val magnesium100: Double? = null,
    val calcium100: Double? = null,
    val iron100: Double? = null,
    val vitaminD100: Double? = null,
    val vitaminB12100: Double? = null,
    val isFavourite: Boolean = false,
    val updatedAtMs: Long = System.currentTimeMillis()
)

@Entity(tableName = "recipes")
data class RecipeEntity(
    @PrimaryKey val id: String,
    val profileId: String,
    val name: String,
    val servings: Int = 1,
    val notes: String = "",
    val ingredientsJson: String,
    val totalWeightG: Double,
    val totalKcal: Double,
    val totalCarbs: Double,
    val totalFat: Double,
    val totalProtein: Double,
    val createdAtMs: Long = System.currentTimeMillis()
)

@Entity(tableName = "fasting_sessions")
data class FastingSessionEntity(
    @PrimaryKey val id: String,
    val profileId: String,
    val startedAtMs: Long,
    val targetMinutes: Int,
    val endedAtMs: Long? = null,
    val isCompleted: Boolean = false
)

@Entity(tableName = "custom_activity_templates")
data class CustomActivityTemplateEntity(
    @PrimaryKey val id: String,
    val profileId: String,
    val name: String,
    val defaultDurationMin: Double,
    val defaultKcal: Double
)

@Entity(tableName = "app_config")
data class AppConfigEntity(
    @PrimaryKey val id: Int = 1,
    val hasAcceptedDisclaimer: Boolean = false,
    val hasAcceptedFastingWarning: Boolean = false,
    val isDemoData: Boolean = false,
    val usesKilojoules: Boolean = false,
    val bodyWeightUnit: BodyWeightUnit = BodyWeightUnit.KG,
    val usesImperialHeight: Boolean = false,
    val usesImperialFood: Boolean = false,
    val themeMode: AppThemeMode = AppThemeMode.SYSTEM,
    val useMaterialYou: Boolean = false,
    val accentColorHex: Long = 0xFF0E7A4DL,
    val showActivityTracking: Boolean = true,
    val showMealMacros: Boolean = true,
    val showDriBars: Boolean = true,
    val kcalAdjustment: Double = 0.0,
    val carbsPct: Double = 0.60,
    val fatPct: Double = 0.25,
    val proteinPct: Double = 0.15,
    val breakfastSharePct: Int = 30,
    val lunchSharePct: Int = 35,
    val dinnerSharePct: Int = 25,
    val snackSharePct: Int = 10,
    val waterGoalMl: Int = 2500,
    val dayBoundaryHour: Int = 0,
    val openFoodFactsEnabled: Boolean = true,
    val hiddenNutrientsCsv: String = ""
)
