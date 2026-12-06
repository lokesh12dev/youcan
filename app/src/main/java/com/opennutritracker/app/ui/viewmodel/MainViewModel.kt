package com.opennutritracker.app.ui.viewmodel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.opennutritracker.app.NutriTrackerApp
import com.opennutritracker.app.data.local.AppConfigEntity
import com.opennutritracker.app.data.local.CustomActivityTemplateEntity
import com.opennutritracker.app.data.local.FastingSessionEntity
import com.opennutritracker.app.data.local.IntakeRecordEntity
import com.opennutritracker.app.data.local.RecipeEntity
import com.opennutritracker.app.data.local.UserActivityRecordEntity
import com.opennutritracker.app.data.local.UserProfileEntity
import com.opennutritracker.app.data.local.WaterRecordEntity
import com.opennutritracker.app.data.local.WeightRecordEntity
import com.opennutritracker.app.domain.calc.CalorieGoalCalc
import com.opennutritracker.app.domain.calc.DayBoundaryCalc
import com.opennutritracker.app.domain.calc.WeightProjection
import com.opennutritracker.app.domain.calc.WeightTrendCalc
import com.opennutritracker.app.domain.model.ActivityCategory
import com.opennutritracker.app.domain.model.DayRating
import com.opennutritracker.app.domain.model.KcalGoalBreakdown
import com.opennutritracker.app.domain.model.MealItem
import com.opennutritracker.app.domain.model.MealType
import com.opennutritracker.app.domain.model.NutrientKeys
import com.opennutritracker.app.domain.model.PhysicalActivityItem
import com.opennutritracker.app.domain.model.RecipeIngredient
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.LocalDate
import kotlin.math.roundToInt

enum class TrendsRange(val label: String, val days: Int?) {
    DAYS_7("7d", 7),
    DAYS_30("30d", 30),
    DAYS_90("90d", 90),
    ALL("All", null)
}

data class DailyPoint(
    val date: LocalDate,
    val kcal: Double,
    val burnedKcal: Double,
    val goalKcal: Double,
    val carbsG: Double,
    val fatG: Double,
    val proteinG: Double,
    val waterMl: Int
)

data class TrendsSummary(
    val points: List<DailyPoint> = emptyList(),
    val avgKcal: Double = 0.0,
    val prevAvgKcal: Double = 0.0,
    val avgCarbsG: Double = 0.0,
    val avgFatG: Double = 0.0,
    val avgProteinG: Double = 0.0,
    val avgWaterMl: Double = 0.0,
    val currentStreakDays: Int = 0,
    val bestStreakDays: Int = 0
)

sealed interface AsyncSearchState<out T> {
    data object Idle : AsyncSearchState<Nothing>
    data object Loading : AsyncSearchState<Nothing>
    data class Success<T>(val data: T) : AsyncSearchState<T>
    data class Error(val message: String) : AsyncSearchState<Nothing>
}

data class ProfileScopedBundle(
    val allIntakes: List<IntakeRecordEntity> = emptyList(),
    val allActivities: List<UserActivityRecordEntity> = emptyList(),
    val allWaters: List<WaterRecordEntity> = emptyList(),
    val weights: List<WeightRecordEntity> = emptyList(),
    val recipes: List<RecipeEntity> = emptyList(),
    val customMeals: List<MealItem> = emptyList(),
    val favouriteMeals: List<MealItem> = emptyList(),
    val activityTemplates: List<CustomActivityTemplateEntity> = emptyList(),
    val activeFast: FastingSessionEntity? = null,
    val fastHistory: List<FastingSessionEntity> = emptyList()
)

data class AppUiState(
    val isReady: Boolean = false,
    val config: AppConfigEntity = AppConfigEntity(),
    val activeProfile: UserProfileEntity? = null,
    val allProfiles: List<UserProfileEntity> = emptyList(),
    val logicalToday: LocalDate = LocalDate.now(),
    val selectedDiaryDate: LocalDate = LocalDate.now(),
    val trendsRange: TrendsRange = TrendsRange.DAYS_7,
    val todayIntakes: List<IntakeRecordEntity> = emptyList(),
    val todayActivities: List<UserActivityRecordEntity> = emptyList(),
    val todayWaterRecords: List<WaterRecordEntity> = emptyList(),
    val todayWaterMl: Int = 0,
    val todayBreakdown: KcalGoalBreakdown? = null,
    val selectedDayIntakes: List<IntakeRecordEntity> = emptyList(),
    val selectedDayActivities: List<UserActivityRecordEntity> = emptyList(),
    val selectedDayWaterMl: Int = 0,
    val selectedDayBreakdown: KcalGoalBreakdown? = null,
    val selectedDayNutrients: Map<String, Double> = emptyMap(),
    val rollingWeekNutrients: Map<String, Double> = emptyMap(),
    val dayRatingsByDate: Map<LocalDate, DayRating> = emptyMap(),
    val weightHistory: List<WeightRecordEntity> = emptyList(),
    val weightProjection: WeightProjection? = null,
    val recipes: List<RecipeEntity> = emptyList(),
    val customMeals: List<MealItem> = emptyList(),
    val favouriteMeals: List<MealItem> = emptyList(),
    val recentMeals: List<MealItem> = emptyList(),
    val activityTemplates: List<CustomActivityTemplateEntity> = emptyList(),
    val activeFast: FastingSessionEntity? = null,
    val fastHistory: List<FastingSessionEntity> = emptyList(),
    val trendsSummary: TrendsSummary = TrendsSummary()
)

@OptIn(ExperimentalCoroutinesApi::class)
class MainViewModel(application: Application) : AndroidViewModel(application) {
    private val repo = (application as NutriTrackerApp).repository

    private val _selectedDiaryDate = MutableStateFlow(LocalDate.now())
    private val _trendsRange = MutableStateFlow(TrendsRange.DAYS_7)

    private val _remoteFoodSearch = MutableStateFlow<AsyncSearchState<List<MealItem>>>(AsyncSearchState.Idle)
    val remoteFoodSearch: StateFlow<AsyncSearchState<List<MealItem>>> = _remoteFoodSearch.asStateFlow()

    private val _barcodeState = MutableStateFlow<AsyncSearchState<MealItem?>>(AsyncSearchState.Idle)
    val barcodeState: StateFlow<AsyncSearchState<MealItem?>> = _barcodeState.asStateFlow()

    init {
        viewModelScope.launch {
            repo.ensureDefaults()
            val cfg = repo.getConfig()
            _selectedDiaryDate.value = DayBoundaryCalc.logicalToday(cfg.dayBoundaryHour)
        }
    }

    private val scopedDataFlow: Flow<ProfileScopedBundle> = repo.activeProfileFlow.flatMapLatest { profile ->
        if (profile == null) {
            flowOf(ProfileScopedBundle())
        } else {
            val partA = combine(
                repo.observeAllIntakes(profile.id),
                repo.observeAllActivities(profile.id),
                repo.observeAllWater(profile.id),
                repo.observeWeightHistory(profile.id),
                repo.observeRecipes(profile.id)
            ) { intakes, activities, waters, weights, recipes ->
                ProfileScopedBundle(
                    allIntakes = intakes,
                    allActivities = activities,
                    allWaters = waters,
                    weights = weights,
                    recipes = recipes
                )
            }
            val partB = combine(
                repo.observeCustomMeals(profile.id),
                repo.observeFavouriteMeals(profile.id),
                repo.observeActivityTemplates(profile.id),
                repo.observeActiveFast(profile.id),
                repo.observeFastHistory(profile.id)
            ) { custom, favs, templates, activeFast, fastHistory ->
                ProfileScopedBundle(
                    customMeals = custom,
                    favouriteMeals = favs,
                    activityTemplates = templates,
                    activeFast = activeFast,
                    fastHistory = fastHistory
                )
            }
            combine(partA, partB) { a, b ->
                a.copy(
                    customMeals = b.customMeals,
                    favouriteMeals = b.favouriteMeals,
                    activityTemplates = b.activityTemplates,
                    activeFast = b.activeFast,
                    fastHistory = b.fastHistory
                )
            }
        }
    }

    val uiState: StateFlow<AppUiState> = combine(
        repo.configFlow,
        repo.activeProfileFlow,
        repo.allProfilesFlow,
        scopedDataFlow,
        combine(_selectedDiaryDate, _trendsRange) { d, r -> d to r }
    ) { config, activeProfile, allProfiles, bundle, (selectedDate, range) ->
        val today = DayBoundaryCalc.logicalToday(config.dayBoundaryHour)
        val todayIso = today.toString()
        val selectedIso = selectedDate.toString()

        val intakesByDay = bundle.allIntakes.groupBy { it.dateIso }
        val activitiesByDay = bundle.allActivities.groupBy { it.dateIso }
        val watersByDay = bundle.allWaters.groupBy { it.dateIso }

        val todayIntakes = intakesByDay[todayIso].orEmpty().sortedBy { it.timestampMs }
        val todayActivities = activitiesByDay[todayIso].orEmpty().sortedBy { it.timestampMs }
        val todayWaters = watersByDay[todayIso].orEmpty().sortedByDescending { it.timestampMs }
        val todayWaterMl = todayWaters.sumOf { it.amountMl }

        val selectedIntakes = intakesByDay[selectedIso].orEmpty().sortedBy { it.timestampMs }
        val selectedActivities = activitiesByDay[selectedIso].orEmpty().sortedBy { it.timestampMs }
        val selectedWaters = watersByDay[selectedIso].orEmpty()
        val selectedWaterMl = selectedWaters.sumOf { it.amountMl }

        val todayBreakdown = activeProfile?.let { profile ->
            CalorieGoalCalc.computeBreakdown(
                user = profile,
                activityBurnedKcal = todayActivities.sumOf { it.burnedKcal },
                userOffsetKcal = config.kcalAdjustment,
                carbsPct = config.carbsPct,
                fatPct = config.fatPct,
                proteinPct = config.proteinPct
            )
        }

        val selectedBreakdown = activeProfile?.let { profile ->
            CalorieGoalCalc.computeBreakdown(
                user = profile,
                activityBurnedKcal = selectedActivities.sumOf { it.burnedKcal },
                userOffsetKcal = config.kcalAdjustment,
                carbsPct = config.carbsPct,
                fatPct = config.fatPct,
                proteinPct = config.proteinPct
            )
        }

        val selectedNutrients = aggregateNutrients(selectedIntakes)
        val weekStart = selectedDate.minusDays(6)
        val weekIntakes = bundle.allIntakes.filter { rec ->
            val d = runCatching { LocalDate.parse(rec.dateIso) }.getOrNull()
            d != null && !d.isBefore(weekStart) && !d.isAfter(selectedDate)
        }
        val weekNutrients = aggregateNutrients(weekIntakes)

        val dayRatings = if (activeProfile != null) {
            val allDates = (intakesByDay.keys + activitiesByDay.keys).distinct()
            allDates.mapNotNull { iso ->
                val d = runCatching { LocalDate.parse(iso) }.getOrNull() ?: return@mapNotNull null
                val dayIntakes = intakesByDay[iso].orEmpty()
                val dayBurned = activitiesByDay[iso].orEmpty().sumOf { it.burnedKcal }
                val goal = CalorieGoalCalc.computeBreakdown(
                    user = activeProfile,
                    activityBurnedKcal = dayBurned,
                    userOffsetKcal = config.kcalAdjustment,
                    carbsPct = config.carbsPct,
                    fatPct = config.fatPct,
                    proteinPct = config.proteinPct
                ).totalGoalKcal
                val tracked = dayIntakes.sumOf { it.totalKcal }
                d to CalorieGoalCalc.dayRating(tracked, goal)
            }.toMap()
        } else {
            emptyMap()
        }

        val recentMeals = bundle.allIntakes
            .distinctBy { it.mealCode }
            .take(25)
            .map { rec ->
                MealItem(
                    code = rec.mealCode,
                    name = rec.mealName,
                    brands = rec.mealBrands,
                    imageUrl = rec.imageUrl,
                    drawableResName = rec.drawableResName,
                    servingQuantity = rec.amount,
                    servingUnit = rec.unit,
                    servingSize = "${rec.amount.roundToInt()} ${rec.unit}",
                    nutriments = com.opennutritracker.app.domain.model.Nutriments(
                        energyKcal100 = rec.kcal100,
                        carbohydrates100 = rec.carbs100,
                        fat100 = rec.fat100,
                        proteins100 = rec.protein100,
                        sugars100 = rec.sugars100,
                        saturatedFat100 = rec.saturatedFat100,
                        fiber100 = rec.fiber100,
                        sodium100 = rec.sodium100,
                        potassium100 = rec.potassium100,
                        magnesium100 = rec.magnesium100,
                        calcium100 = rec.calcium100,
                        iron100 = rec.iron100,
                        vitaminD100 = rec.vitaminD100,
                        vitaminB12100 = rec.vitaminB12100
                    ),
                    isFavourite = bundle.favouriteMeals.any { it.code == rec.mealCode }
                )
            }

        val weightPairs = bundle.weights.mapNotNull { w ->
            runCatching { LocalDate.parse(w.dateIso) to w.weightKg }.getOrNull()
        }
        val projection = WeightTrendCalc.project(weightPairs, activeProfile?.targetWeightKg)

        val trendsSummary = computeTrends(
            profile = activeProfile,
            config = config,
            today = today,
            range = range,
            intakesByDay = intakesByDay,
            activitiesByDay = activitiesByDay,
            watersByDay = watersByDay
        )

        AppUiState(
            isReady = true,
            config = config,
            activeProfile = activeProfile,
            allProfiles = allProfiles,
            logicalToday = today,
            selectedDiaryDate = selectedDate,
            trendsRange = range,
            todayIntakes = todayIntakes,
            todayActivities = todayActivities,
            todayWaterRecords = todayWaters,
            todayWaterMl = todayWaterMl,
            todayBreakdown = todayBreakdown,
            selectedDayIntakes = selectedIntakes,
            selectedDayActivities = selectedActivities,
            selectedDayWaterMl = selectedWaterMl,
            selectedDayBreakdown = selectedBreakdown,
            selectedDayNutrients = selectedNutrients,
            rollingWeekNutrients = weekNutrients,
            dayRatingsByDate = dayRatings,
            weightHistory = bundle.weights,
            weightProjection = projection,
            recipes = bundle.recipes,
            customMeals = bundle.customMeals,
            favouriteMeals = bundle.favouriteMeals,
            recentMeals = recentMeals,
            activityTemplates = bundle.activityTemplates,
            activeFast = bundle.activeFast,
            fastHistory = bundle.fastHistory,
            trendsSummary = trendsSummary
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = AppUiState()
    )

    private fun aggregateNutrients(intakes: List<IntakeRecordEntity>): Map<String, Double> = mapOf(
        NutrientKeys.FIBER to intakes.sumOf { it.totalFiber },
        NutrientKeys.SATURATED_FAT to intakes.sumOf { it.totalSaturatedFat },
        NutrientKeys.SUGARS to intakes.sumOf { it.totalSugars },
        NutrientKeys.SODIUM to intakes.sumOf { it.totalSodium },
        NutrientKeys.CALCIUM to intakes.sumOf { it.totalCalcium },
        NutrientKeys.IRON to intakes.sumOf { it.totalIron },
        NutrientKeys.POTASSIUM to intakes.sumOf { it.totalPotassium },
        NutrientKeys.VITAMIN_D to intakes.sumOf { it.totalVitaminD },
        NutrientKeys.VITAMIN_B12 to intakes.sumOf { it.totalVitaminB12 },
        NutrientKeys.MAGNESIUM to intakes.sumOf { it.totalMagnesium }
    )

    private fun computeTrends(
        profile: UserProfileEntity?,
        config: AppConfigEntity,
        today: LocalDate,
        range: TrendsRange,
        intakesByDay: Map<String, List<IntakeRecordEntity>>,
        activitiesByDay: Map<String, List<UserActivityRecordEntity>>,
        watersByDay: Map<String, List<WaterRecordEntity>>
    ): TrendsSummary {
        if (profile == null) return TrendsSummary()
        val earliestDate = (intakesByDay.keys + activitiesByDay.keys + watersByDay.keys)
            .mapNotNull { runCatching { LocalDate.parse(it) }.getOrNull() }
            .minOrNull() ?: today
        val daysCount = range.days ?: ((today.toEpochDay() - earliestDate.toEpochDay()).toInt() + 1).coerceIn(7, 365)
        val start = today.minusDays((daysCount - 1).toLong())

        fun pointFor(date: LocalDate): DailyPoint {
            val iso = date.toString()
            val dayIntakes = intakesByDay[iso].orEmpty()
            val dayActs = activitiesByDay[iso].orEmpty()
            val burned = dayActs.sumOf { it.burnedKcal }
            val goal = CalorieGoalCalc.computeBreakdown(
                user = profile,
                activityBurnedKcal = burned,
                userOffsetKcal = config.kcalAdjustment,
                carbsPct = config.carbsPct,
                fatPct = config.fatPct,
                proteinPct = config.proteinPct
            ).totalGoalKcal
            return DailyPoint(
                date = date,
                kcal = dayIntakes.sumOf { it.totalKcal },
                burnedKcal = burned,
                goalKcal = goal,
                carbsG = dayIntakes.sumOf { it.totalCarbs },
                fatG = dayIntakes.sumOf { it.totalFat },
                proteinG = dayIntakes.sumOf { it.totalProtein },
                waterMl = watersByDay[iso].orEmpty().sumOf { it.amountMl }
            )
        }

        val points = (0 until daysCount).map { offset -> pointFor(start.plusDays(offset.toLong())) }
        val activePoints = points.filter { it.kcal > 0.0 }
        val avgKcal = if (activePoints.isNotEmpty()) activePoints.map { it.kcal }.average() else 0.0
        val avgCarbs = if (activePoints.isNotEmpty()) activePoints.map { it.carbsG }.average() else 0.0
        val avgFat = if (activePoints.isNotEmpty()) activePoints.map { it.fatG }.average() else 0.0
        val avgProtein = if (activePoints.isNotEmpty()) activePoints.map { it.proteinG }.average() else 0.0
        val waterPoints = points.filter { it.waterMl > 0 }
        val avgWater = if (waterPoints.isNotEmpty()) waterPoints.map { it.waterMl.toDouble() }.average() else 0.0

        val prevStart = start.minusDays(daysCount.toLong())
        val prevPoints = (0 until daysCount).map { offset -> pointFor(prevStart.plusDays(offset.toLong())) }.filter { it.kcal > 0.0 }
        val prevAvg = if (prevPoints.isNotEmpty()) prevPoints.map { it.kcal }.average() else 0.0

        // Calculate logging streaks across all known dates
        val loggedDates = intakesByDay.filterValues { it.isNotEmpty() }.keys
            .mapNotNull { runCatching { LocalDate.parse(it) }.getOrNull() }
            .toSet()

        var currentStreak = 0
        var cursor = if (loggedDates.contains(today)) today else today.minusDays(1)
        while (loggedDates.contains(cursor)) {
            currentStreak++
            cursor = cursor.minusDays(1)
        }

        val sortedDates = loggedDates.sorted()
        var bestStreak = 0
        var run = 0
        var prevDate: LocalDate? = null
        for (d in sortedDates) {
            run = if (prevDate != null && prevDate.plusDays(1) == d) run + 1 else 1
            if (run > bestStreak) bestStreak = run
            prevDate = d
        }

        return TrendsSummary(
            points = points,
            avgKcal = avgKcal,
            prevAvgKcal = prevAvg,
            avgCarbsG = avgCarbs,
            avgFatG = avgFat,
            avgProteinG = avgProtein,
            avgWaterMl = avgWater,
            currentStreakDays = currentStreak,
            bestStreakDays = bestStreak
        )
    }

    // --- Navigation & Selection ---
    fun selectDiaryDate(date: LocalDate) {
        _selectedDiaryDate.value = date
    }

    fun selectTrendsRange(range: TrendsRange) {
        _trendsRange.value = range
    }

    // --- Onboarding, Profiles & Demo ---
    fun saveProfile(profile: UserProfileEntity, acceptDisclaimer: Boolean = true) {
        viewModelScope.launch {
            repo.saveProfile(profile)
            repo.updateConfig {
                it.copy(
                    hasAcceptedDisclaimer = if (acceptDisclaimer) true else it.hasAcceptedDisclaimer,
                    isDemoData = false
                )
            }
        }
    }

    fun loadDemoData() {
        viewModelScope.launch {
            repo.loadDemoData()
            val cfg = repo.getConfig()
            _selectedDiaryDate.value = DayBoundaryCalc.logicalToday(cfg.dayBoundaryHour)
        }
    }

    fun exitDemoAndReset() {
        viewModelScope.launch {
            repo.deleteAllData()
        }
    }

    fun switchProfile(profileId: String) {
        viewModelScope.launch { repo.switchProfile(profileId) }
    }

    fun deleteProfile(profileId: String) {
        viewModelScope.launch { repo.deleteProfile(profileId) }
    }

    fun acceptDisclaimer() {
        viewModelScope.launch { repo.updateConfig { it.copy(hasAcceptedDisclaimer = true) } }
    }

    fun acceptFastingWarning() {
        viewModelScope.launch { repo.updateConfig { it.copy(hasAcceptedFastingWarning = true) } }
    }

    // --- Intakes & Foods ---
    fun searchLocalCuratedFoods(query: String): List<MealItem> = repo.searchLocalCuratedFoods(query)

    fun searchRemoteFoods(query: String) {
        if (query.trim().length < 2) {
            _remoteFoodSearch.value = AsyncSearchState.Idle
            return
        }
        viewModelScope.launch {
            _remoteFoodSearch.value = AsyncSearchState.Loading
            val res = repo.searchRemoteFoods(query)
            _remoteFoodSearch.value = res.fold(
                onSuccess = { AsyncSearchState.Success(it) },
                onFailure = { AsyncSearchState.Error(it.message ?: "Unable to reach Open Food Facts") }
            )
        }
    }

    fun clearRemoteSearch() {
        _remoteFoodSearch.value = AsyncSearchState.Idle
    }

    fun lookupBarcode(barcode: String) {
        if (barcode.isBlank()) return
        viewModelScope.launch {
            _barcodeState.value = AsyncSearchState.Loading
            val res = repo.lookupBarcode(barcode)
            _barcodeState.value = res.fold(
                onSuccess = { AsyncSearchState.Success(it) },
                onFailure = { AsyncSearchState.Error(it.message ?: "Barcode lookup failed") }
            )
        }
    }

    fun clearBarcodeState() {
        _barcodeState.value = AsyncSearchState.Idle
    }

    fun logMeal(date: LocalDate, mealType: MealType, meal: MealItem, amount: Double, unit: String) {
        val profileId = uiState.value.activeProfile?.id ?: return
        viewModelScope.launch {
            repo.logMeal(profileId, date, mealType, meal, amount, unit)
        }
    }

    fun quickAddCalories(date: LocalDate, mealType: MealType, title: String, kcal: Double, carbs: Double, fat: Double, protein: Double) {
        val profileId = uiState.value.activeProfile?.id ?: return
        viewModelScope.launch {
            repo.quickAddCalories(profileId, date, mealType, title, kcal, carbs, fat, protein)
        }
    }

    fun updateIntakeAmount(id: String, newAmount: Double) {
        viewModelScope.launch { repo.updateIntakeAmount(id, newAmount) }
    }

    fun deleteIntake(id: String) {
        viewModelScope.launch { repo.deleteIntake(id) }
    }

    fun copyIntakeToToday(intake: IntakeRecordEntity) {
        val profileId = uiState.value.activeProfile?.id ?: return
        viewModelScope.launch { repo.copyIntakeToToday(profileId, intake) }
    }

    fun saveCustomMeal(meal: MealItem) {
        val profileId = uiState.value.activeProfile?.id ?: return
        viewModelScope.launch { repo.saveCustomMeal(profileId, meal) }
    }

    fun toggleFavourite(meal: MealItem) {
        val profileId = uiState.value.activeProfile?.id ?: return
        viewModelScope.launch { repo.toggleFavourite(profileId, meal) }
    }

    // --- Activities ---
    fun searchCatalogActivities(query: String, category: ActivityCategory?): List<PhysicalActivityItem> =
        repo.searchCatalogActivities(query, category)

    fun logCatalogActivity(date: LocalDate, activity: PhysicalActivityItem, durationMin: Double) {
        val profile = uiState.value.activeProfile ?: return
        viewModelScope.launch { repo.logCatalogActivity(profile, date, activity, durationMin) }
    }

    fun logCustomActivity(date: LocalDate, name: String, durationMin: Double, burnedKcal: Double, saveAsTemplate: Boolean) {
        val profileId = uiState.value.activeProfile?.id ?: return
        viewModelScope.launch { repo.logCustomActivity(profileId, date, name, durationMin, burnedKcal, saveAsTemplate) }
    }

    fun updateActivityDuration(activity: UserActivityRecordEntity, newDurationMin: Double) {
        val profile = uiState.value.activeProfile ?: return
        viewModelScope.launch { repo.updateActivityDuration(profile, activity, newDurationMin) }
    }

    fun deleteActivity(id: String) {
        viewModelScope.launch { repo.deleteActivity(id) }
    }

    fun copyActivityToToday(activity: UserActivityRecordEntity) {
        val profile = uiState.value.activeProfile ?: return
        viewModelScope.launch { repo.copyActivityToToday(profile, activity) }
    }

    // --- Water ---
    fun addWater(date: LocalDate, amountMl: Int) {
        val profileId = uiState.value.activeProfile?.id ?: return
        viewModelScope.launch { repo.addWater(profileId, date, amountMl) }
    }

    fun undoLatestWater() {
        val latest = uiState.value.todayWaterRecords.firstOrNull() ?: return
        viewModelScope.launch { repo.undoLatestWater(latest.id) }
    }

    // --- Weight ---
    fun logWeight(date: LocalDate, weightKg: Double) {
        val profile = uiState.value.activeProfile ?: return
        viewModelScope.launch { repo.logWeight(profile, date, weightKg) }
    }

    fun deleteWeight(id: String) {
        viewModelScope.launch { repo.deleteWeight(id) }
    }

    // --- Recipes ---
    fun saveRecipe(id: String?, name: String, servings: Int, notes: String, ingredients: List<RecipeIngredient>) {
        val profileId = uiState.value.activeProfile?.id ?: return
        viewModelScope.launch { repo.saveRecipe(profileId, id, name, servings, notes, ingredients) }
    }

    fun logRecipeServing(recipe: RecipeEntity, date: LocalDate, mealType: MealType, servingsCount: Double) {
        val profileId = uiState.value.activeProfile?.id ?: return
        viewModelScope.launch { repo.logRecipeServing(profileId, recipe, date, mealType, servingsCount) }
    }

    fun deleteRecipe(id: String) {
        viewModelScope.launch { repo.deleteRecipe(id) }
    }

    // --- Fasting ---
    fun startFast(targetMinutes: Int) {
        val profileId = uiState.value.activeProfile?.id ?: return
        viewModelScope.launch { repo.startFast(profileId, targetMinutes) }
    }

    fun endFast(session: FastingSessionEntity, completed: Boolean) {
        viewModelScope.launch { repo.endFast(session, completed) }
    }

    // --- Config & Backup ---
    fun updateConfig(transform: (AppConfigEntity) -> AppConfigEntity) {
        viewModelScope.launch { repo.updateConfig(transform) }
    }

    fun updateActiveProfile(transform: (UserProfileEntity) -> UserProfileEntity) {
        val profile = uiState.value.activeProfile ?: return
        viewModelScope.launch { repo.saveProfile(transform(profile)) }
    }

    suspend fun exportJson(): String? {
        val profileId = uiState.value.activeProfile?.id ?: return null
        return repo.exportProfileJson(profileId)
    }

    suspend fun importJson(rawJson: String): Result<Int> {
        val profileId = uiState.value.activeProfile?.id
            ?: return Result.failure(IllegalStateException("Create a profile first"))
        return repo.importProfileJson(profileId, rawJson)
    }

    fun deleteAllData() {
        viewModelScope.launch { repo.deleteAllData() }
    }
}
