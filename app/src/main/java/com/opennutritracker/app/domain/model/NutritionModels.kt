package com.opennutritracker.app.domain.model

import kotlinx.serialization.Serializable

enum class Gender(val label: String) {
    MALE("Male"),
    FEMALE("Female"),
    NON_BINARY("Non-binary")
}

enum class CaloriesProfile(val label: String, val subtitle: String) {
    AVERAGED("Averaged midpoint", "Neutral midpoint of both reference equations"),
    ESTROGEN_TYPICAL("Estrogen-typical", "Uses female reference equations"),
    TESTOSTERONE_TYPICAL("Testosterone-typical", "Uses male reference equations")
}

enum class PalCategory(val label: String, val description: String, val palValue: Double) {
    SEDENTARY("Sedentary", "Little or no exercise, desk job (PAL 1.25)", 1.25),
    LOW_ACTIVE("Low active", "Light exercise 1–3 days/week (PAL 1.50)", 1.50),
    ACTIVE("Active", "Moderate exercise 3–5 days/week (PAL 1.75)", 1.75),
    VERY_ACTIVE("Very active", "Hard exercise 6–7 days/week (PAL 2.20)", 2.20)
}

enum class WeightGoal(val label: String) {
    LOSE_WEIGHT("Lose weight"),
    MAINTAIN_WEIGHT("Maintain weight"),
    GAIN_WEIGHT("Gain weight")
}

enum class BodyWeightUnit(val label: String) {
    KG("kg"),
    LB("lb"),
    ST("st")
}

enum class AppThemeMode(val label: String) {
    SYSTEM("System"),
    LIGHT("Light"),
    DARK("Dark")
}

enum class MealType(val label: String) {
    BREAKFAST("Breakfast"),
    LUNCH("Lunch"),
    DINNER("Dinner"),
    SNACK("Snack")
}

enum class MealPattern(
    val label: String,
    val breakfastPct: Int,
    val lunchPct: Int,
    val dinnerPct: Int,
    val snackPct: Int
) {
    STANDARD("Standard", 30, 35, 25, 10),
    OMAD("One meal a day", 0, 0, 100, 0),
    TWO_MEAL("Two-meal", 0, 50, 50, 0),
    FIVE_SMALL("Five small meals", 20, 25, 25, 30),
    MEDITERRANEAN("Mediterranean", 25, 35, 30, 10)
}

enum class BmiStatus(val label: String) {
    UNDERWEIGHT("Underweight"),
    NORMAL_WEIGHT("Healthy weight"),
    PRE_OBESITY("Overweight"),
    OBESITY_CLASS_I("Obesity class I"),
    OBESITY_CLASS_II("Obesity class II"),
    OBESITY_CLASS_III("Obesity class III")
}

enum class DayRating {
    ON_TRACK,
    SLIGHTLY_OFF,
    OFF_TRACK,
    NONE
}

enum class ActivityCategory(val label: String) {
    BICYCLING("Bicycling"),
    CONDITIONING("Conditioning & Gym"),
    RUNNING("Running"),
    WALKING("Walking"),
    SWIMMING("Water & Swimming"),
    SPORTS("Sports & Racquet"),
    HOME_DAILY("Home & Daily"),
    CUSTOM("Custom")
}

enum class MealSource {
    CURATED,
    OPEN_FOOD_FACTS,
    CUSTOM,
    RECIPE,
    QUICK_ADD
}

@Serializable
data class Nutriments(
    val energyKcal100: Double = 0.0,
    val carbohydrates100: Double = 0.0,
    val fat100: Double = 0.0,
    val proteins100: Double = 0.0,
    val sugars100: Double? = null,
    val saturatedFat100: Double? = null,
    val fiber100: Double? = null,
    val sodium100: Double? = null, // mg per 100g
    val potassium100: Double? = null, // mg per 100g
    val magnesium100: Double? = null, // mg per 100g
    val calcium100: Double? = null, // mg per 100g
    val iron100: Double? = null, // mg per 100g
    val vitaminD100: Double? = null, // µg per 100g
    val vitaminB12100: Double? = null // µg per 100g
)

data class MealItem(
    val code: String,
    val name: String,
    val brands: String? = null,
    val imageUrl: String? = null,
    val drawableResName: String? = null,
    val servingQuantity: Double? = 100.0,
    val servingUnit: String? = "g",
    val servingSize: String? = "100 g",
    val source: MealSource = MealSource.CURATED,
    val nutriments: Nutriments,
    val isFavourite: Boolean = false
)

data class PhysicalActivityItem(
    val code: String,
    val name: String,
    val description: String,
    val mets: Double,
    val category: ActivityCategory,
    val isCustom: Boolean = false
)

@Serializable
data class RecipeIngredient(
    val mealCode: String,
    val name: String,
    val grams: Double,
    val nutriments: Nutriments
)

data class KcalGoalBreakdown(
    val tdeeKcal: Double,
    val maleReferenceKcal: Double?,
    val femaleReferenceKcal: Double?,
    val baseGoalAdjustmentKcal: Double,
    val taperedGoalAdjustmentKcal: Double,
    val userOffsetKcal: Double,
    val activityBurnedKcal: Double,
    val totalGoalKcal: Double,
    val carbsGoalG: Double,
    val fatGoalG: Double,
    val proteinGoalG: Double
)

data class DriReference(
    val amount: Double,
    val unit: String,
    val basis: String
)

object NutrientKeys {
    const val FIBER = "fiber"
    const val SATURATED_FAT = "saturated_fat"
    const val SUGARS = "sugars"
    const val SODIUM = "sodium"
    const val CALCIUM = "calcium"
    const val IRON = "iron"
    const val POTASSIUM = "potassium"
    const val VITAMIN_D = "vitamin_d"
    const val VITAMIN_B12 = "vitamin_b12"
    const val MAGNESIUM = "magnesium"

    val allOrdered = listOf(
        FIBER, SATURATED_FAT, SUGARS, SODIUM, CALCIUM,
        IRON, POTASSIUM, VITAMIN_D, VITAMIN_B12, MAGNESIUM
    )
}
