package com.opennutritracker.app.data.repository

import com.opennutritracker.app.data.catalog.ActivityCatalog
import com.opennutritracker.app.data.catalog.CuratedFoodCatalog
import com.opennutritracker.app.data.local.AppConfigEntity
import com.opennutritracker.app.data.local.AppDatabase
import com.opennutritracker.app.data.local.CustomActivityTemplateEntity
import com.opennutritracker.app.data.local.CustomMealEntity
import com.opennutritracker.app.data.local.FastingSessionEntity
import com.opennutritracker.app.data.local.IntakeRecordEntity
import com.opennutritracker.app.data.local.RecipeEntity
import com.opennutritracker.app.data.local.UserActivityRecordEntity
import com.opennutritracker.app.data.local.UserProfileEntity
import com.opennutritracker.app.data.local.WaterRecordEntity
import com.opennutritracker.app.data.local.WeightRecordEntity
import com.opennutritracker.app.data.remote.OpenFoodFactsClient
import com.opennutritracker.app.domain.calc.METCalc
import com.opennutritracker.app.domain.model.ActivityCategory
import com.opennutritracker.app.domain.model.MealItem
import com.opennutritracker.app.domain.model.MealSource
import com.opennutritracker.app.domain.model.MealType
import com.opennutritracker.app.domain.model.Nutriments
import com.opennutritracker.app.domain.model.PhysicalActivityItem
import com.opennutritracker.app.domain.model.RecipeIngredient
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.time.LocalDate
import java.util.UUID

@Serializable
data class ExportBundle(
    val version: Int = 1,
    val exportedAtMs: Long = System.currentTimeMillis(),
    val intakes: List<ExportIntake> = emptyList(),
    val activities: List<ExportActivity> = emptyList(),
    val weights: List<ExportWeight> = emptyList(),
    val recipes: List<ExportRecipe> = emptyList()
)

@Serializable
data class ExportIntake(
    val dateIso: String,
    val mealType: String,
    val amount: Double,
    val unit: String,
    val mealName: String,
    val kcal100: Double,
    val carbs100: Double,
    val fat100: Double,
    val protein100: Double
)

@Serializable
data class ExportActivity(
    val dateIso: String,
    val activityName: String,
    val durationMin: Double,
    val burnedKcal: Double
)

@Serializable
data class ExportWeight(
    val dateIso: String,
    val weightKg: Double
)

@Serializable
data class ExportRecipe(
    val name: String,
    val servings: Int,
    val notes: String,
    val ingredientsJson: String,
    val totalWeightG: Double,
    val totalKcal: Double,
    val totalCarbs: Double,
    val totalFat: Double,
    val totalProtein: Double
)

class NutriRepository(
    private val db: AppDatabase,
    private val offClient: OpenFoodFactsClient
) {
    private val json = Json { prettyPrint = true; ignoreUnknownKeys = true }

    val configFlow: Flow<AppConfigEntity> = db.configDao().observe().map { it ?: AppConfigEntity() }
    val activeProfileFlow: Flow<UserProfileEntity?> = db.profileDao().observeActive()
    val allProfilesFlow: Flow<List<UserProfileEntity>> = db.profileDao().observeAll()

    suspend fun ensureDefaults() {
        if (db.configDao().getOnce() == null) {
            db.configDao().upsert(AppConfigEntity())
        }
    }

    suspend fun getConfig(): AppConfigEntity = db.configDao().getOnce() ?: AppConfigEntity()

    suspend fun updateConfig(transform: (AppConfigEntity) -> AppConfigEntity) {
        val current = getConfig()
        db.configDao().upsert(transform(current))
    }

    suspend fun saveProfile(profile: UserProfileEntity) {
        val existing = db.profileDao().getAllOnce()
        if (existing.isEmpty() || profile.isActive) {
            existing.filter { it.id != profile.id && it.isActive }.forEach {
                db.profileDao().upsert(it.copy(isActive = false))
            }
        }
        db.profileDao().upsert(profile)
        // Ensure initial weight entry
        val weights = db.weightDao().getAllOnce(profile.id)
        if (weights.isEmpty()) {
            db.weightDao().upsert(
                WeightRecordEntity(
                    id = UUID.randomUUID().toString(),
                    profileId = profile.id,
                    dateIso = LocalDate.now().toString(),
                    weightKg = profile.weightKg
                )
            )
        }
    }

    suspend fun switchProfile(profileId: String) {
        db.profileDao().setActive(profileId)
    }

    suspend fun deleteProfile(profileId: String) {
        db.intakeDao().deleteForProfile(profileId)
        db.activityDao().deleteForProfile(profileId)
        db.activityDao().deleteTemplatesForProfile(profileId)
        db.waterDao().deleteForProfile(profileId)
        db.weightDao().deleteForProfile(profileId)
        db.customMealDao().deleteForProfile(profileId)
        db.recipeDao().deleteForProfile(profileId)
        db.fastingDao().deleteForProfile(profileId)
        db.profileDao().deleteById(profileId)
        val remaining = db.profileDao().getAllOnce()
        if (remaining.isNotEmpty() && remaining.none { it.isActive }) {
            db.profileDao().setActive(remaining.first().id)
        }
    }

    suspend fun deleteAllData() {
        db.profileDao().getAllOnce().forEach { deleteProfile(it.id) }
        db.configDao().upsert(AppConfigEntity())
    }

    suspend fun loadDemoData() {
        DemoSeeder.seedDemoData(db)
    }

    // --- Intakes ---
    fun observeIntakesForDay(profileId: String, dateIso: String): Flow<List<IntakeRecordEntity>> =
        db.intakeDao().observeForDay(profileId, dateIso)

    fun observeAllIntakes(profileId: String): Flow<List<IntakeRecordEntity>> =
        db.intakeDao().observeAllForProfile(profileId)

    fun observeIntakesRange(profileId: String, startIso: String, endIso: String): Flow<List<IntakeRecordEntity>> =
        db.intakeDao().observeRange(profileId, startIso, endIso)

    fun observeRecentIntakes(profileId: String): Flow<List<IntakeRecordEntity>> =
        db.intakeDao().observeRecent(profileId)

    suspend fun logMeal(
        profileId: String,
        date: LocalDate,
        mealType: MealType,
        meal: MealItem,
        amount: Double,
        unit: String = meal.servingUnit ?: "g"
    ) {
        db.intakeDao().upsert(
            IntakeRecordEntity(
                id = UUID.randomUUID().toString(),
                profileId = profileId,
                dateIso = date.toString(),
                timestampMs = System.currentTimeMillis(),
                mealType = mealType,
                amount = amount,
                unit = unit,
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
        )
    }

    suspend fun quickAddCalories(
        profileId: String,
        date: LocalDate,
        mealType: MealType,
        title: String,
        kcal: Double,
        carbs: Double = 0.0,
        fat: Double = 0.0,
        protein: Double = 0.0
    ) {
        val meal = MealItem(
            code = "quick_${UUID.randomUUID()}",
            name = title.ifBlank { "Quick add" },
            servingQuantity = 100.0,
            servingUnit = "g",
            source = MealSource.QUICK_ADD,
            nutriments = Nutriments(
                energyKcal100 = kcal,
                carbohydrates100 = carbs,
                fat100 = fat,
                proteins100 = protein
            )
        )
        logMeal(profileId, date, mealType, meal, amount = 100.0, unit = "serving")
    }

    suspend fun updateIntakeAmount(id: String, newAmount: Double) =
        db.intakeDao().updateAmount(id, newAmount)

    suspend fun deleteIntake(id: String) = db.intakeDao().deleteById(id)

    suspend fun copyIntakeToToday(profileId: String, intake: IntakeRecordEntity) {
        db.intakeDao().upsert(
            intake.copy(
                id = UUID.randomUUID().toString(),
                profileId = profileId,
                dateIso = LocalDate.now().toString(),
                timestampMs = System.currentTimeMillis()
            )
        )
    }

    // --- Custom & Favourite Meals ---
    fun observeCustomMeals(profileId: String): Flow<List<MealItem>> =
        db.customMealDao().observeAllForProfile(profileId).map { list -> list.map { it.toMealItem() } }

    fun observeFavouriteMeals(profileId: String): Flow<List<MealItem>> =
        db.customMealDao().observeFavourites(profileId).map { list -> list.map { it.toMealItem() } }

    suspend fun saveCustomMeal(profileId: String, meal: MealItem) {
        db.customMealDao().upsert(
            CustomMealEntity(
                code = meal.code,
                profileId = profileId,
                name = meal.name,
                brands = meal.brands,
                drawableResName = meal.drawableResName,
                imageUrl = meal.imageUrl,
                servingQuantity = meal.servingQuantity ?: 100.0,
                servingUnit = meal.servingUnit ?: "g",
                source = meal.source,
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
                vitaminB12100 = meal.nutriments.vitaminB12100,
                isFavourite = meal.isFavourite
            )
        )
    }

    suspend fun toggleFavourite(profileId: String, meal: MealItem): Boolean {
        val existing = db.customMealDao().getByCode(meal.code)
        return if (existing != null) {
            val next = !existing.isFavourite
            db.customMealDao().setFavourite(meal.code, next)
            next
        } else {
            saveCustomMeal(profileId, meal.copy(isFavourite = true))
            true
        }
    }

    // --- Food Search ---
    suspend fun searchRemoteFoods(query: String): Result<List<MealItem>> {
        val cfg = getConfig()
        if (!cfg.openFoodFactsEnabled) {
            return Result.success(emptyList())
        }
        return offClient.searchProducts(query)
    }

    suspend fun lookupBarcode(barcode: String): Result<MealItem?> {
        val cfg = getConfig()
        if (!cfg.openFoodFactsEnabled) return Result.success(null)
        return offClient.fetchByBarcode(barcode)
    }

    fun searchLocalCuratedFoods(query: String): List<MealItem> {
        val q = query.trim().lowercase()
        if (q.isBlank()) return CuratedFoodCatalog.allFoods
        return CuratedFoodCatalog.allFoods.filter {
            it.name.lowercase().contains(q) || (it.brands?.lowercase()?.contains(q) == true)
        }
    }

    // --- Activities ---
    fun observeActivitiesForDay(profileId: String, dateIso: String): Flow<List<UserActivityRecordEntity>> =
        db.activityDao().observeForDay(profileId, dateIso)

    fun observeAllActivities(profileId: String): Flow<List<UserActivityRecordEntity>> =
        db.activityDao().observeAllForProfile(profileId)

    fun observeActivityTemplates(profileId: String): Flow<List<CustomActivityTemplateEntity>> =
        db.activityDao().observeTemplates(profileId)

    fun searchCatalogActivities(query: String, category: ActivityCategory? = null): List<PhysicalActivityItem> {
        val q = query.trim().lowercase()
        return ActivityCatalog.allActivities.filter { item ->
            (category == null || item.category == category) &&
                (q.isBlank() || item.name.lowercase().contains(q) || item.description.lowercase().contains(q))
        }
    }

    suspend fun logCatalogActivity(
        profile: UserProfileEntity,
        date: LocalDate,
        activity: PhysicalActivityItem,
        durationMin: Double
    ) {
        val burned = METCalc.getBurnedKcal(profile.weightKg, activity.mets, durationMin)
        db.activityDao().upsert(
            UserActivityRecordEntity(
                id = UUID.randomUUID().toString(),
                profileId = profile.id,
                dateIso = date.toString(),
                timestampMs = System.currentTimeMillis(),
                activityCode = activity.code,
                activityName = activity.name,
                activityCategory = activity.category,
                mets = activity.mets,
                durationMin = durationMin,
                burnedKcal = burned,
                isCustom = false
            )
        )
    }

    suspend fun logCustomActivity(
        profileId: String,
        date: LocalDate,
        name: String,
        durationMin: Double,
        burnedKcal: Double,
        saveAsTemplate: Boolean
    ) {
        db.activityDao().upsert(
            UserActivityRecordEntity(
                id = UUID.randomUUID().toString(),
                profileId = profileId,
                dateIso = date.toString(),
                timestampMs = System.currentTimeMillis(),
                activityCode = "custom_${UUID.randomUUID()}",
                activityName = name.ifBlank { "Custom workout" },
                activityCategory = ActivityCategory.CUSTOM,
                mets = 0.0,
                durationMin = durationMin,
                burnedKcal = burnedKcal,
                isCustom = true
            )
        )
        if (saveAsTemplate) {
            db.activityDao().upsertTemplate(
                CustomActivityTemplateEntity(
                    id = UUID.randomUUID().toString(),
                    profileId = profileId,
                    name = name.ifBlank { "Custom workout" },
                    defaultDurationMin = durationMin,
                    defaultKcal = burnedKcal
                )
            )
        }
    }

    suspend fun updateActivityDuration(profile: UserProfileEntity, activity: UserActivityRecordEntity, newDurationMin: Double) {
        val burned = if (activity.isCustom) {
            if (activity.durationMin > 0) activity.burnedKcal * (newDurationMin / activity.durationMin) else activity.burnedKcal
        } else {
            METCalc.getBurnedKcal(profile.weightKg, activity.mets, newDurationMin)
        }
        db.activityDao().upsert(activity.copy(durationMin = newDurationMin, burnedKcal = burned))
    }

    suspend fun deleteActivity(id: String) = db.activityDao().deleteById(id)

    suspend fun copyActivityToToday(profile: UserProfileEntity, activity: UserActivityRecordEntity) {
        val burned = if (activity.isCustom) activity.burnedKcal else METCalc.getBurnedKcal(profile.weightKg, activity.mets, activity.durationMin)
        db.activityDao().upsert(
            activity.copy(
                id = UUID.randomUUID().toString(),
                profileId = profile.id,
                dateIso = LocalDate.now().toString(),
                timestampMs = System.currentTimeMillis(),
                burnedKcal = burned
            )
        )
    }

    // --- Water ---
    fun observeWaterForDay(profileId: String, dateIso: String): Flow<List<WaterRecordEntity>> =
        db.waterDao().observeForDay(profileId, dateIso)

    fun observeAllWater(profileId: String): Flow<List<WaterRecordEntity>> =
        db.waterDao().observeAllForProfile(profileId)

    suspend fun addWater(profileId: String, date: LocalDate, amountMl: Int) {
        db.waterDao().upsert(
            WaterRecordEntity(
                id = UUID.randomUUID().toString(),
                profileId = profileId,
                dateIso = date.toString(),
                timestampMs = System.currentTimeMillis(),
                amountMl = amountMl
            )
        )
    }

    suspend fun undoLatestWater(latestRecordId: String) = db.waterDao().deleteById(latestRecordId)

    // --- Weight ---
    fun observeWeightHistory(profileId: String): Flow<List<WeightRecordEntity>> =
        db.weightDao().observeAllForProfile(profileId)

    suspend fun logWeight(profile: UserProfileEntity, date: LocalDate, weightKg: Double) {
        val existing = db.weightDao().getAllOnce(profile.id).firstOrNull { it.dateIso == date.toString() }
        db.weightDao().upsert(
            WeightRecordEntity(
                id = existing?.id ?: UUID.randomUUID().toString(),
                profileId = profile.id,
                dateIso = date.toString(),
                weightKg = weightKg
            )
        )
        if (!date.isBefore(LocalDate.now())) {
            db.profileDao().upsert(profile.copy(weightKg = weightKg))
        }
    }

    suspend fun deleteWeight(id: String) = db.weightDao().deleteById(id)

    // --- Recipes ---
    fun observeRecipes(profileId: String): Flow<List<RecipeEntity>> =
        db.recipeDao().observeAllForProfile(profileId)

    suspend fun saveRecipe(
        profileId: String,
        id: String?,
        name: String,
        servings: Int,
        notes: String,
        ingredients: List<RecipeIngredient>
    ) {
        val totalWeight = ingredients.sumOf { it.grams }.coerceAtLeast(1.0)
        val totalKcal = ingredients.sumOf { it.nutriments.energyKcal100 * it.grams / 100.0 }
        val totalCarbs = ingredients.sumOf { it.nutriments.carbohydrates100 * it.grams / 100.0 }
        val totalFat = ingredients.sumOf { it.nutriments.fat100 * it.grams / 100.0 }
        val totalProtein = ingredients.sumOf { it.nutriments.proteins100 * it.grams / 100.0 }
        db.recipeDao().upsert(
            RecipeEntity(
                id = id ?: UUID.randomUUID().toString(),
                profileId = profileId,
                name = name.trim(),
                servings = servings.coerceAtLeast(1),
                notes = notes.trim(),
                ingredientsJson = Json.encodeToString(ingredients),
                totalWeightG = totalWeight,
                totalKcal = totalKcal,
                totalCarbs = totalCarbs,
                totalFat = totalFat,
                totalProtein = totalProtein
            )
        )
    }

    suspend fun logRecipeServing(profileId: String, recipe: RecipeEntity, date: LocalDate, mealType: MealType, servingsCount: Double) {
        val w = recipe.totalWeightG.coerceAtLeast(1.0)
        val perServingG = w / recipe.servings.coerceAtLeast(1)
        val gramsLogged = perServingG * servingsCount
        val meal = MealItem(
            code = "recipe_${recipe.id}",
            name = recipe.name,
            servingQuantity = perServingG,
            servingUnit = "g",
            servingSize = "1 serving (${perServingG.toInt()} g)",
            source = MealSource.RECIPE,
            nutriments = Nutriments(
                energyKcal100 = recipe.totalKcal * 100.0 / w,
                carbohydrates100 = recipe.totalCarbs * 100.0 / w,
                fat100 = recipe.totalFat * 100.0 / w,
                proteins100 = recipe.totalProtein * 100.0 / w
            )
        )
        logMeal(profileId, date, mealType, meal, amount = gramsLogged, unit = "g")
    }

    suspend fun deleteRecipe(id: String) = db.recipeDao().deleteById(id)

    // --- Fasting ---
    fun observeActiveFast(profileId: String): Flow<FastingSessionEntity?> =
        db.fastingDao().observeActive(profileId)

    fun observeFastHistory(profileId: String): Flow<List<FastingSessionEntity>> =
        db.fastingDao().observeHistory(profileId)

    suspend fun startFast(profileId: String, targetMinutes: Int) {
        db.fastingDao().upsert(
            FastingSessionEntity(
                id = UUID.randomUUID().toString(),
                profileId = profileId,
                startedAtMs = System.currentTimeMillis(),
                targetMinutes = targetMinutes
            )
        )
    }

    suspend fun endFast(session: FastingSessionEntity, completed: Boolean) {
        db.fastingDao().upsert(
            session.copy(
                endedAtMs = System.currentTimeMillis(),
                isCompleted = completed
            )
        )
    }

    // --- Export / Import ---
    suspend fun exportProfileJson(profileId: String): String {
        val intakes = db.intakeDao().getAllOnce(profileId).map {
            ExportIntake(
                dateIso = it.dateIso,
                mealType = it.mealType.name,
                amount = it.amount,
                unit = it.unit,
                mealName = it.mealName,
                kcal100 = it.kcal100,
                carbs100 = it.carbs100,
                fat100 = it.fat100,
                protein100 = it.protein100
            )
        }
        val activities = db.activityDao().getAllOnce(profileId).map {
            ExportActivity(it.dateIso, it.activityName, it.durationMin, it.burnedKcal)
        }
        val weights = db.weightDao().getAllOnce(profileId).map {
            ExportWeight(it.dateIso, it.weightKg)
        }
        val recipes = db.recipeDao().getAllOnce(profileId).map {
            ExportRecipe(it.name, it.servings, it.notes, it.ingredientsJson, it.totalWeightG, it.totalKcal, it.totalCarbs, it.totalFat, it.totalProtein)
        }
        return json.encodeToString(ExportBundle(intakes = intakes, activities = activities, weights = weights, recipes = recipes))
    }

    suspend fun importProfileJson(profileId: String, rawJson: String): Result<Int> = runCatching {
        val bundle = json.decodeFromString<ExportBundle>(rawJson)
        var count = 0
        val intakeEntities = bundle.intakes.map {
            count++
            IntakeRecordEntity(
                id = UUID.randomUUID().toString(),
                profileId = profileId,
                dateIso = it.dateIso,
                timestampMs = System.currentTimeMillis(),
                mealType = runCatching { MealType.valueOf(it.mealType) }.getOrDefault(MealType.SNACK),
                amount = it.amount,
                unit = it.unit,
                mealCode = "import_${UUID.randomUUID()}",
                mealName = it.mealName,
                kcal100 = it.kcal100,
                carbs100 = it.carbs100,
                fat100 = it.fat100,
                protein100 = it.protein100
            )
        }
        db.intakeDao().upsertAll(intakeEntities)
        val activityEntities = bundle.activities.map {
            count++
            UserActivityRecordEntity(
                id = UUID.randomUUID().toString(),
                profileId = profileId,
                dateIso = it.dateIso,
                timestampMs = System.currentTimeMillis(),
                activityCode = "import_${UUID.randomUUID()}",
                activityName = it.activityName,
                activityCategory = ActivityCategory.CUSTOM,
                mets = 0.0,
                durationMin = it.durationMin,
                burnedKcal = it.burnedKcal,
                isCustom = true
            )
        }
        db.activityDao().upsertAll(activityEntities)
        val weightEntities = bundle.weights.map {
            count++
            WeightRecordEntity(UUID.randomUUID().toString(), profileId, it.dateIso, it.weightKg)
        }
        db.weightDao().upsertAll(weightEntities)
        val recipeEntities = bundle.recipes.map {
            count++
            RecipeEntity(UUID.randomUUID().toString(), profileId, it.name, it.servings, it.notes, it.ingredientsJson, it.totalWeightG, it.totalKcal, it.totalCarbs, it.totalFat, it.totalProtein)
        }
        db.recipeDao().upsertAll(recipeEntities)
        count
    }

    private fun CustomMealEntity.toMealItem(): MealItem = MealItem(
        code = code,
        name = name,
        brands = brands,
        imageUrl = imageUrl,
        drawableResName = drawableResName,
        servingQuantity = servingQuantity,
        servingUnit = servingUnit,
        servingSize = "${servingQuantity.toInt()} $servingUnit",
        source = source,
        nutriments = Nutriments(
            energyKcal100 = kcal100,
            carbohydrates100 = carbs100,
            fat100 = fat100,
            proteins100 = protein100,
            sugars100 = sugars100,
            saturatedFat100 = saturatedFat100,
            fiber100 = fiber100,
            sodium100 = sodium100,
            potassium100 = potassium100,
            magnesium100 = magnesium100,
            calcium100 = calcium100,
            iron100 = iron100,
            vitaminD100 = vitaminD100,
            vitaminB12100 = vitaminB12100
        ),
        isFavourite = isFavourite
    )
}
