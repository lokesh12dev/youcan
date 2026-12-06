package com.opennutritracker.app.data.repository

import com.opennutritracker.app.data.catalog.ActivityCatalog
import com.opennutritracker.app.data.catalog.CuratedFoodCatalog
import com.opennutritracker.app.data.local.AppConfigEntity
import com.opennutritracker.app.data.local.AppDatabase
import com.opennutritracker.app.data.local.CustomActivityTemplateEntity
import com.opennutritracker.app.data.local.IntakeRecordEntity
import com.opennutritracker.app.data.local.RecipeEntity
import com.opennutritracker.app.data.local.UserActivityRecordEntity
import com.opennutritracker.app.data.local.UserProfileEntity
import com.opennutritracker.app.data.local.WaterRecordEntity
import com.opennutritracker.app.data.local.WeightRecordEntity
import com.opennutritracker.app.domain.calc.METCalc
import com.opennutritracker.app.domain.model.CaloriesProfile
import com.opennutritracker.app.domain.model.Gender
import com.opennutritracker.app.domain.model.MealItem
import com.opennutritracker.app.domain.model.MealType
import com.opennutritracker.app.domain.model.PalCategory
import com.opennutritracker.app.domain.model.RecipeIngredient
import com.opennutritracker.app.domain.model.WeightGoal
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import kotlin.random.Random

object DemoSeeder {
    suspend fun seedDemoData(db: AppDatabase) {
        val profileId = "demo_alex"
        val today = LocalDate.now()
        val birthday = today.minusYears(29).toEpochDay()
        val profile = UserProfileEntity(
            id = profileId,
            name = "Alex (Demo)",
            birthdayEpochDay = birthday,
            heightCm = 175.0,
            weightKg = 74.2,
            targetWeightKg = 70.0,
            weeklyWeightGoalKg = -0.45,
            caloriesTaperEnabled = false,
            gender = Gender.NON_BINARY,
            caloriesProfile = CaloriesProfile.AVERAGED,
            pal = PalCategory.ACTIVE,
            goal = WeightGoal.LOSE_WEIGHT,
            avatarDrawable = "img_demo_avatar",
            isActive = true
        )

        db.profileDao().deleteAll()
        db.profileDao().upsert(profile)

        val currentCfg = db.configDao().getOnce() ?: AppConfigEntity()
        db.configDao().upsert(
            currentCfg.copy(
                hasAcceptedDisclaimer = true,
                isDemoData = true,
                waterGoalMl = 2500
            )
        )

        val foods = CuratedFoodCatalog.demoFoods.associateBy { it.code }
        val rng = Random(1337)
        val intakes = mutableListOf<IntakeRecordEntity>()
        val activities = mutableListOf<UserActivityRecordEntity>()
        val waters = mutableListOf<WaterRecordEntity>()
        val weights = mutableListOf<WeightRecordEntity>()

        val activityPool = listOf(
            ActivityCatalog.allActivities.first { it.code == "17190" }, // brisk walking
            ActivityCatalog.allActivities.first { it.code == "12040" }, // running
            ActivityCatalog.allActivities.first { it.code == "02050" }, // resistance training
            ActivityCatalog.allActivities.first { it.code == "01015" }  // bicycling
        )

        for (daysAgo in 13 downTo 0) {
            val day = today.minusDays(daysAgo.toLong())
            val dateIso = day.toString()
            val baseMillis = day.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()

            fun addMeal(meal: MealItem, grams: Double, type: MealType, hour: Int) {
                intakes += IntakeRecordEntity(
                    id = UUID.randomUUID().toString(),
                    profileId = profileId,
                    dateIso = dateIso,
                    timestampMs = baseMillis + hour * 3_600_000L + rng.nextInt(40) * 60_000L,
                    mealType = type,
                    amount = grams,
                    unit = meal.servingUnit ?: "g",
                    mealCode = meal.code,
                    mealName = meal.name,
                    mealBrands = meal.brands,
                    imageUrl = meal.imageUrl,
                    drawableResName = meal.drawableResName,
                    kcal100 = meal.nutriments.energyKcal100,
                    carbs100 = meal.nutriments.carbohydrates100,
                    fat100 = meal.nutriments.fat100,
                    protein100 = meal.nutriments.proteins100,
                    sugars100 = meal.nutriments.sugars100,
                    saturatedFat100 = meal.nutriments.saturatedFat100,
                    fiber100 = meal.nutriments.fiber100,
                    sodium100 = meal.nutriments.sodium100,
                    potassium100 = meal.nutriments.potassium100,
                    magnesium100 = meal.nutriments.magnesium100,
                    calcium100 = meal.nutriments.calcium100,
                    iron100 = meal.nutriments.iron100,
                    vitaminD100 = meal.nutriments.vitaminD100,
                    vitaminB12100 = meal.nutriments.vitaminB12100
                )
            }

            // Breakfast
            addMeal(foods.getValue("curated_oatmeal"), 210.0 + rng.nextInt(-20, 30), MealType.BREAKFAST, 8)
            addMeal(foods.getValue("curated_banana"), 115.0, MealType.BREAKFAST, 8)
            if (daysAgo % 2 == 0) {
                addMeal(foods.getValue("curated_greek_yogurt"), 150.0, MealType.BREAKFAST, 9)
            }

            // Lunch
            addMeal(foods.getValue("curated_chicken_breast"), 160.0 + rng.nextInt(-15, 25), MealType.LUNCH, 12)
            addMeal(foods.getValue("curated_brown_rice"), 190.0, MealType.LUNCH, 12)
            addMeal(foods.getValue("curated_broccoli"), 140.0, MealType.LUNCH, 12)

            // Dinner (skip on today evening if we want room left, or keep partial today!)
            if (daysAgo > 0) {
                addMeal(foods.getValue("curated_salmon"), 155.0, MealType.DINNER, 19)
                addMeal(foods.getValue("curated_wholegrain_bread"), 70.0, MealType.DINNER, 19)
                addMeal(foods.getValue("curated_olive_oil"), 12.0, MealType.DINNER, 19)
            }

            // Snack
            addMeal(
                if (daysAgo % 2 == 0) foods.getValue("curated_almonds") else foods.getValue("curated_apple"),
                if (daysAgo % 2 == 0) 28.0 else 175.0,
                MealType.SNACK,
                15
            )

            // Activities (every other day + today)
            if (daysAgo % 2 == 0 || daysAgo == 0) {
                val act = activityPool[daysAgo % activityPool.size]
                val mins = if (daysAgo == 0) 35.0 else (30 + rng.nextInt(30)).toDouble()
                activities += UserActivityRecordEntity(
                    id = UUID.randomUUID().toString(),
                    profileId = profileId,
                    dateIso = dateIso,
                    timestampMs = baseMillis + 17 * 3_600_000L,
                    activityCode = act.code,
                    activityName = act.name,
                    activityCategory = act.category,
                    mets = act.mets,
                    durationMin = mins,
                    burnedKcal = METCalc.getBurnedKcal(profile.weightKg, act.mets, mins),
                    isCustom = false
                )
            }

            // Water
            val glasses = if (daysAgo == 0) 5 else rng.nextInt(7, 11)
            for (g in 0 until glasses) {
                waters += WaterRecordEntity(
                    id = UUID.randomUUID().toString(),
                    profileId = profileId,
                    dateIso = dateIso,
                    timestampMs = baseMillis + (8 + g) * 3_600_000L,
                    amountMl = 250
                )
            }

            // Weight trend gently downward toward target
            val weight = 75.4 - ((13 - daysAgo) * 0.09) + (rng.nextDouble(-0.15, 0.15))
            weights += WeightRecordEntity(
                id = UUID.randomUUID().toString(),
                profileId = profileId,
                dateIso = dateIso,
                weightKg = (weight * 10.0).toInt() / 10.0
            )
        }

        db.intakeDao().upsertAll(intakes)
        db.activityDao().upsertAll(activities)
        db.waterDao().upsertAll(waters)
        db.weightDao().upsertAll(weights)

        // Seed two reusable recipes
        val bowlIngredients = listOf(
            RecipeIngredient("curated_oatmeal", "Oatmeal (cooked)", 200.0, foods.getValue("curated_oatmeal").nutriments),
            RecipeIngredient("curated_banana", "Banana", 120.0, foods.getValue("curated_banana").nutriments),
            RecipeIngredient("curated_almonds", "Almonds (raw)", 20.0, foods.getValue("curated_almonds").nutriments)
        )
        val salmonIngredients = listOf(
            RecipeIngredient("curated_salmon", "Salmon fillet", 150.0, foods.getValue("curated_salmon").nutriments),
            RecipeIngredient("curated_brown_rice", "Brown rice (cooked)", 180.0, foods.getValue("curated_brown_rice").nutriments),
            RecipeIngredient("curated_broccoli", "Broccoli (steamed)", 150.0, foods.getValue("curated_broccoli").nutriments),
            RecipeIngredient("curated_olive_oil", "Extra virgin olive oil", 10.0, foods.getValue("curated_olive_oil").nutriments)
        )
        fun sumRecipe(id: String, name: String, notes: String, list: List<RecipeIngredient>): RecipeEntity {
            val w = list.sumOf { it.grams }
            val k = list.sumOf { it.nutriments.energyKcal100 * it.grams / 100.0 }
            val c = list.sumOf { it.nutriments.carbohydrates100 * it.grams / 100.0 }
            val f = list.sumOf { it.nutriments.fat100 * it.grams / 100.0 }
            val p = list.sumOf { it.nutriments.proteins100 * it.grams / 100.0 }
            return RecipeEntity(
                id = id,
                profileId = profileId,
                name = name,
                servings = 1,
                notes = notes,
                ingredientsJson = Json.encodeToString(list),
                totalWeightG = w,
                totalKcal = k,
                totalCarbs = c,
                totalFat = f,
                totalProtein = p
            )
        }
        db.recipeDao().upsertAll(
            listOf(
                sumRecipe("demo_recipe_1", "Morning Power Oats", "High-fibre breakfast bowl with banana and almonds", bowlIngredients),
                sumRecipe("demo_recipe_2", "Salmon & Brown Rice Bowl", "Omega-3 rich post-workout dinner", salmonIngredients)
            )
        )

        db.activityDao().upsertTemplate(
            CustomActivityTemplateEntity(
                id = "demo_tpl_1",
                profileId = profileId,
                name = "Morning Mobility Routine",
                defaultDurationMin = 20.0,
                defaultKcal = 75.0
            )
        )
    }
}
