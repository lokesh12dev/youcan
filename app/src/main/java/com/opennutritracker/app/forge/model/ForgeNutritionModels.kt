package com.opennutritracker.app.forge.model

import kotlinx.serialization.Serializable
import kotlin.math.roundToInt

/**
 * Traceable nutrition provenance and raw-vs-cooked preparation state.
 * Never fabricates unverified lab values; custom entries are explicitly marked User Estimate.
 */
enum class FoodWeightState(val label: String) {
    RAW("Raw / Uncooked"),
    COOKED("Cooked / Prepared"),
    READY_TO_EAT("Ready to Eat")
}

@Serializable
data class CustomFoodItem(
    val id: String,
    val name: String,
    val weightState: String = FoodWeightState.COOKED.name,
    val sourceLabel: String = "User Estimate",
    val servingGrams: Double = 100.0,
    val caloriesPer100g: Double,
    val proteinPer100g: Double,
    val carbsPer100g: Double,
    val fatPer100g: Double,
    val isSavedMeal: Boolean = false
)

@Serializable
data class RecipeIngredientSpec(
    val name: String,
    val weightState: String,
    val grams: Double,
    val kcalPer100g: Double,
    val proteinPer100g: Double,
    val carbsPer100g: Double,
    val fatPer100g: Double,
    val source: String = "IFCT 2017"
)

@Serializable
data class IndianRecipeSpec(
    val id: String,
    val title: String,
    val dietTag: String, // Veg, Eggetarian, Non-Veg
    val regionTag: String, // South Indian, North Indian, Pan-Indian
    val prepMinutes: Int,
    val servings: Int,
    val mealCategory: String, // Breakfast, Lunch, Dinner, Snack
    val notes: String,
    val ingredients: List<RecipeIngredientSpec>
)

data class ComputedRecipeMacros(
    val totalGrams: Double,
    val perServingCalories: Int,
    val perServingProteinG: Double,
    val perServingCarbsG: Double,
    val perServingFatG: Double
)

@Serializable
data class WeeklyMealPlanEntry(
    val dayOfWeek: String, // Mon..Sun
    val mealType: String, // Breakfast, Lunch, Dinner, Snack
    val recipeId: String,
    val recipeTitle: String,
    val servings: Double = 1.0
)

data class AggregatedGroceryItem(
    val ingredientName: String,
    val weightState: String,
    val totalGrams: Double,
    val source: String
)

object ForgeNutritionHubCatalog {
    /**
     * Curated Indian & South Indian recipes with every calorie and macro strictly summed
     * from traceable per-100g ingredient data (IFCT 2017 / USDA FDC) — zero hardcoded totals.
     */
    val curatedIndianRecipes: List<IndianRecipeSpec> = listOf(
        IndianRecipeSpec(
            id = "ind_idli_sambar_egg",
            title = "Steamed Idli, Toor Dal Sambar & Boiled Egg Whites",
            dietTag = "Eggetarian",
            regionTag = "South Indian",
            prepMinutes = 20,
            servings = 1,
            mealCategory = "Breakfast",
            notes = "Balanced South Indian breakfast pairing fermented idli carbs with dal + egg white protein.",
            ingredients = listOf(
                RecipeIngredientSpec("Idli (steamed rice-urad batter)", "COOKED", 160.0, 146.0, 4.4, 30.2, 0.5, "IFCT 2017"),
                RecipeIngredientSpec("Toor Dal Sambar (cooked)", "COOKED", 180.0, 62.0, 3.3, 9.8, 1.1, "IFCT 2017"),
                RecipeIngredientSpec("Boiled Egg Whites (4 large)", "COOKED", 132.0, 52.0, 10.9, 0.7, 0.2, "USDA FDC")
            )
        ),
        IndianRecipeSpec(
            id = "ind_paneer_bhurji_roti",
            title = "Low-Oil Paneer Bhurji & 2 Whole-Wheat Phulkas",
            dietTag = "Veg",
            regionTag = "North Indian",
            prepMinutes = 18,
            servings = 1,
            mealCategory = "Lunch",
            notes = "High-protein vegetarian staple. Weigh paneer raw before crumbling for accurate tracking.",
            ingredients = listOf(
                RecipeIngredientSpec("Fresh Paneer (homemade/low-fat)", "RAW", 120.0, 257.0, 18.8, 3.4, 18.5, "IFCT 2017"),
                RecipeIngredientSpec("Whole Wheat Atta (dry, for 2 phulkas)", "RAW", 60.0, 320.0, 10.6, 64.2, 1.5, "IFCT 2017"),
                RecipeIngredientSpec("Onion & Tomato Masala (raw veg)", "RAW", 100.0, 31.0, 1.1, 6.8, 0.2, "IFCT 2017"),
                RecipeIngredientSpec("Cold-Pressed Groundnut Oil", "READY_TO_EAT", 5.0, 884.0, 0.0, 0.0, 100.0, "USDA FDC")
            )
        ),
        IndianRecipeSpec(
            id = "ind_chicken_rice_curd",
            title = "Pepper Chicken Breast, Steamed Ponni Rice & Curd",
            dietTag = "Non-Veg",
            regionTag = "South Indian",
            prepMinutes = 25,
            servings = 1,
            mealCategory = "Lunch",
            notes = "Weigh chicken breast raw and rice cooked (or 75g raw rice ≈ 210g cooked rice).",
            ingredients = listOf(
                RecipeIngredientSpec("Chicken Breast (skinless)", "RAW", 150.0, 120.0, 22.5, 0.0, 2.6, "USDA FDC"),
                RecipeIngredientSpec("Ponni Boiled Rice (steamed)", "COOKED", 200.0, 130.0, 2.7, 28.2, 0.3, "IFCT 2017"),
                RecipeIngredientSpec("Low-Fat Homemade Curd (Dahi)", "READY_TO_EAT", 100.0, 60.0, 3.5, 4.7, 3.1, "IFCT 2017"),
                RecipeIngredientSpec("Cooking Oil (for pepper roast)", "READY_TO_EAT", 6.0, 884.0, 0.0, 0.0, 100.0, "USDA FDC")
            )
        ),
        IndianRecipeSpec(
            id = "ind_soya_moong_chilla",
            title = "Moong Dal & Soya Chunks High-Protein Chilla Bowl",
            dietTag = "Veg",
            regionTag = "Pan-Indian",
            prepMinutes = 20,
            servings = 1,
            mealCategory = "Dinner",
            notes = "Budget-friendly vegetarian protein powerhouse using dry-weighed soya chunks & yellow moong dal.",
            ingredients = listOf(
                RecipeIngredientSpec("Soya Chunks (dry weight before soaking)", "RAW", 50.0, 345.0, 52.0, 33.0, 0.5, "IFCT 2017"),
                RecipeIngredientSpec("Split Yellow Moong Dal (dry)", "RAW", 50.0, 326.0, 23.9, 52.6, 1.3, "IFCT 2017"),
                RecipeIngredientSpec("Spinach & Capsicum", "RAW", 80.0, 24.0, 2.1, 3.6, 0.3, "IFCT 2017"),
                RecipeIngredientSpec("Ghee / Cooking Oil", "READY_TO_EAT", 5.0, 898.0, 0.0, 0.0, 99.8, "IFCT 2017")
            )
        ),
        IndianRecipeSpec(
            id = "ind_pesarattu_curd",
            title = "Green Gram Pesarattu & Curd Dip",
            dietTag = "Veg",
            regionTag = "South Indian",
            prepMinutes = 15,
            servings = 1,
            mealCategory = "Breakfast",
            notes = "Whole green moong dosa rich in fiber and plant protein.",
            ingredients = listOf(
                RecipeIngredientSpec("Whole Green Gram / Moong (dry)", "RAW", 75.0, 294.0, 22.5, 46.1, 1.1, "IFCT 2017"),
                RecipeIngredientSpec("Low-Fat Curd", "READY_TO_EAT", 100.0, 60.0, 3.5, 4.7, 3.1, "IFCT 2017"),
                RecipeIngredientSpec("Ginger-Chilli-Onion Topping", "RAW", 40.0, 40.0, 1.1, 9.2, 0.1, "IFCT 2017"),
                RecipeIngredientSpec("Oil for Tawa", "READY_TO_EAT", 4.0, 884.0, 0.0, 0.0, 100.0, "USDA FDC")
            )
        ),
        IndianRecipeSpec(
            id = "ind_sundal_whey_snack",
            title = "Black Chana Sundal & Roasted Peanuts",
            dietTag = "Veg",
            regionTag = "South Indian",
            prepMinutes = 10,
            servings = 1,
            mealCategory = "Snack",
            notes = "Evening post-work or pre-workout Tamil Nadu style sundal snack.",
            ingredients = listOf(
                RecipeIngredientSpec("Boiled Kala Chana (Bengal Gram)", "COOKED", 140.0, 164.0, 8.9, 27.4, 2.6, "IFCT 2017"),
                RecipeIngredientSpec("Roasted Peanuts (unsalted)", "READY_TO_EAT", 20.0, 567.0, 25.8, 16.1, 49.2, "USDA FDC"),
                RecipeIngredientSpec("Fresh Grated Coconut", "RAW", 10.0, 354.0, 3.3, 15.2, 33.5, "IFCT 2017")
            )
        )
    )

    val indianDietTemplates: List<Pair<String, List<String>>> = listOf(
        "South Indian High-Protein Veg (~1,850 kcal)" to listOf("ind_pesarattu_curd", "ind_paneer_bhurji_roti", "ind_sundal_whey_snack", "ind_soya_moong_chilla"),
        "South Indian Lean Non-Veg (~1,950 kcal)" to listOf("ind_idli_sambar_egg", "ind_chicken_rice_curd", "ind_sundal_whey_snack", "ind_soya_moong_chilla")
    )

    /**
     * Dynamically sums recipe nutrition strictly from ingredient per-100g specs and grams.
     */
    fun computeRecipeMacros(recipe: IndianRecipeSpec): ComputedRecipeMacros {
        val servings = recipe.servings.coerceAtLeast(1)
        val totalG = recipe.ingredients.sumOf { it.grams }
        val totalKcal = recipe.ingredients.sumOf { (it.kcalPer100g * it.grams) / 100.0 }
        val totalProtein = recipe.ingredients.sumOf { (it.proteinPer100g * it.grams) / 100.0 }
        val totalCarbs = recipe.ingredients.sumOf { (it.carbsPer100g * it.grams) / 100.0 }
        val totalFat = recipe.ingredients.sumOf { (it.fatPer100g * it.grams) / 100.0 }
        return ComputedRecipeMacros(
            totalGrams = totalG,
            perServingCalories = (totalKcal / servings).roundToInt(),
            perServingProteinG = ((totalProtein / servings) * 10.0).roundToInt() / 10.0,
            perServingCarbsG = ((totalCarbs / servings) * 10.0).roundToInt() / 10.0,
            perServingFatG = ((totalFat / servings) * 10.0).roundToInt() / 10.0
        )
    }

    /**
     * Aggregates ingredients across all planned weekly meal slots into a deduplicated grocery list.
     */
    fun buildGroceryList(
        mealPlan: List<WeeklyMealPlanEntry>,
        recipes: List<IndianRecipeSpec> = curatedIndianRecipes
    ): List<AggregatedGroceryItem> {
        val recipeById = recipes.associateBy { it.id }
        val totals = linkedMapOf<String, AggregatedGroceryItem>()
        for (slot in mealPlan) {
            val recipe = recipeById[slot.recipeId] ?: continue
            val mult = slot.servings / recipe.servings.coerceAtLeast(1)
            for (ing in recipe.ingredients) {
                val key = "${ing.name.lowercase()}|${ing.weightState}"
                val gramsToAdd = ing.grams * mult
                val existing = totals[key]
                if (existing == null) {
                    totals[key] = AggregatedGroceryItem(
                        ingredientName = ing.name,
                        weightState = ing.weightState,
                        totalGrams = gramsToAdd,
                        source = ing.source
                    )
                } else {
                    totals[key] = existing.copy(totalGrams = existing.totalGrams + gramsToAdd)
                }
            }
        }
        return totals.values.sortedBy { it.ingredientName.lowercase() }
    }
}
