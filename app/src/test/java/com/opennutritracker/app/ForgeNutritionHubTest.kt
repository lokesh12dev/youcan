package com.opennutritracker.app

import com.opennutritracker.app.data.catalog.CuratedFoodCatalog
import com.opennutritracker.app.forge.model.ForgeNutritionHubCatalog
import com.opennutritracker.app.forge.model.WeeklyMealPlanEntry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ForgeNutritionHubTest {

    @Test
    fun `computeRecipeMacros sums traceable ingredient values dynamically`() {
        val paneerRecipe = ForgeNutritionHubCatalog.curatedIndianRecipes.first { it.id == "ind_paneer_bhurji_roti" }
        val macros = ForgeNutritionHubCatalog.computeRecipeMacros(paneerRecipe)

        // Manual verification:
        // Paneer 120g @ 257 kcal = 308.4 | Atta 60g @ 320 = 192.0 | Onion-Tomato 100g @ 31 = 31.0 | Oil 5g @ 884 = 44.2
        // Total = 575.6 -> 576 kcal
        // Protein: 1.2*18.8 + 0.6*10.6 + 1.0*1.1 = 22.56 + 6.36 + 1.1 = 30.02 -> 30.0g
        assertEquals(285.0, macros.totalGrams, 0.01)
        assertEquals(576, macros.perServingCalories)
        assertEquals(30.0, macros.perServingProteinG, 0.1)

        val chickenRecipe = ForgeNutritionHubCatalog.curatedIndianRecipes.first { it.id == "ind_chicken_rice_curd" }
        val chickenMacros = ForgeNutritionHubCatalog.computeRecipeMacros(chickenRecipe)
        // Chicken 150g @ 120 = 180 | Rice 200g @ 130 = 260 | Curd 100g @ 60 = 60 | Oil 6g @ 884 = 53.04 -> 553 kcal
        // Protein: 1.5*22.5 + 2.0*2.7 + 1.0*3.5 = 33.75 + 5.4 + 3.5 = 42.65 -> 42.7g
        assertEquals(553, chickenMacros.perServingCalories)
        assertEquals(42.7, chickenMacros.perServingProteinG, 0.1)
    }

    @Test
    fun `buildGroceryList aggregates duplicate ingredients across days and preserves weight states`() {
        val plan = listOf(
            WeeklyMealPlanEntry(
                dayOfWeek = "Mon",
                mealType = "Lunch",
                recipeId = "ind_chicken_rice_curd",
                recipeTitle = "Pepper Chicken Breast, Steamed Ponni Rice & Curd",
                servings = 1.0
            ),
            WeeklyMealPlanEntry(
                dayOfWeek = "Tue",
                mealType = "Lunch",
                recipeId = "ind_chicken_rice_curd",
                recipeTitle = "Pepper Chicken Breast, Steamed Ponni Rice & Curd",
                servings = 2.0
            )
        )
        val grocery = ForgeNutritionHubCatalog.buildGroceryList(plan)
        val chicken = grocery.firstOrNull { it.ingredientName.contains("Chicken Breast", ignoreCase = true) }
        val rice = grocery.firstOrNull { it.ingredientName.contains("Ponni Boiled Rice", ignoreCase = true) }

        assertNotNull(chicken)
        assertNotNull(rice)
        // 1 + 2 = 3 servings -> 450g RAW chicken breast, 600g COOKED Ponni rice
        assertEquals(450.0, chicken!!.totalGrams, 0.01)
        assertEquals("RAW", chicken.weightState)
        assertEquals(600.0, rice!!.totalGrams, 0.01)
        assertEquals("COOKED", rice.weightState)
    }

    @Test
    fun `curated food catalog exposes IFCT 2017 Indian staples with raw or cooked clarity`() {
        val allFoods = CuratedFoodCatalog.allFoods
        val indianFoods = allFoods.filter { it.brands?.contains("IFCT 2017", ignoreCase = true) == true }
        assertTrue("Expected at least 10 IFCT 2017 Indian staples", indianFoods.size >= 10)
        assertTrue(indianFoods.any { it.name.contains("Idli", ignoreCase = true) && it.name.contains("cooked", ignoreCase = true) })
        assertTrue(indianFoods.any { it.name.contains("Paneer", ignoreCase = true) })
        assertTrue(indianFoods.any { it.name.contains("Soya Chunks", ignoreCase = true) && it.name.contains("raw", ignoreCase = true) })
    }
}
