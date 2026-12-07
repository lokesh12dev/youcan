package com.opennutritracker.app.forge.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.opennutritracker.app.forge.model.CustomFoodItem
import com.opennutritracker.app.forge.model.ExerciseCatalogEntry
import com.opennutritracker.app.forge.model.ForgeOnboardingProfile
import com.opennutritracker.app.forge.model.ForgeSession
import com.opennutritracker.app.forge.model.GymDirectoryEntry
import com.opennutritracker.app.forge.model.WeeklyMealPlanEntry
import com.opennutritracker.app.forge.model.WorkoutCategory
import com.opennutritracker.app.forge.model.WorkoutPlanExercise
import com.opennutritracker.app.forge.model.WorkoutPlanRecord
import com.opennutritracker.app.forge.model.WorkoutSessionRecord
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.BufferedReader
import java.io.InputStreamReader

private val Context.forgeDataStore by preferencesDataStore(name = "forge_fitness_store")

class ForgeStorage(private val context: Context) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    private val keySession = stringPreferencesKey("session_json")
    private val keyToken = stringPreferencesKey("access_token")
    private val keyServerUrl = stringPreferencesKey("server_url")
    private val keyWeightUnit = stringPreferencesKey("weight_unit")
    private val keyWorkoutsPrefix = "workouts_"
    private val keyPlansPrefix = "plans_"
    private val keyDraftPrefix = "draft_"
    private val keyOnboardingPrefix = "onboarding_"
    private val keyFavExercisesPrefix = "fav_exercises_"
    private val keyCustomFoodsPrefix = "custom_foods_"
    private val keyMealPlanPrefix = "meal_plan_"
    private val keyCheckedGroceriesPrefix = "checked_groceries_"
    private val keyCustomExercisesPrefix = "custom_exercises_"
    private val keyFavGymsPrefix = "fav_gyms_"
    private val keyLearnBookmarksPrefix = "learn_bookmarks_"

    companion object {
        const val DEFAULT_EMULATOR_URL = "http://10.0.2.2:3030/api/v1"
    }

    suspend fun loadServerUrl(): String {
        val prefs = context.forgeDataStore.data.first()
        return prefs[keyServerUrl]?.takeIf { it.isNotBlank() } ?: DEFAULT_EMULATOR_URL
    }

    suspend fun saveServerUrl(url: String) {
        context.forgeDataStore.edit { prefs ->
            prefs[keyServerUrl] = url.trim().ifBlank { DEFAULT_EMULATOR_URL }
        }
    }

    suspend fun loadWeightUnit(): String {
        val prefs = context.forgeDataStore.data.first()
        return prefs[keyWeightUnit] ?: "METRIC"
    }

    suspend fun saveWeightUnit(unit: String) {
        context.forgeDataStore.edit { prefs ->
            prefs[keyWeightUnit] = unit
        }
    }

    suspend fun saveAuth(session: ForgeSession, accessToken: String, persistSession: Boolean) {
        context.forgeDataStore.edit { prefs ->
            if (persistSession) {
                prefs[keySession] = json.encodeToString(session)
                prefs[keyToken] = accessToken
            } else {
                prefs.remove(keySession)
                prefs.remove(keyToken)
            }
        }
    }

    suspend fun loadSavedAuth(): Pair<ForgeSession, String>? {
        val prefs = context.forgeDataStore.data.first()
        val sessionRaw = prefs[keySession] ?: return null
        val token = prefs[keyToken] ?: return null
        val session = runCatching { json.decodeFromString<ForgeSession>(sessionRaw) }.getOrNull()
            ?: return null
        return session to token
    }

    suspend fun clearAuth() {
        context.forgeDataStore.edit { prefs ->
            prefs.remove(keySession)
            prefs.remove(keyToken)
        }
    }

    suspend fun loadWorkouts(userId: String): List<WorkoutSessionRecord> {
        val prefs = context.forgeDataStore.data.first()
        val raw = prefs[stringPreferencesKey("$keyWorkoutsPrefix$userId")] ?: return emptyList()
        return runCatching { json.decodeFromString<List<WorkoutSessionRecord>>(raw) }.getOrDefault(emptyList())
    }

    suspend fun saveWorkouts(userId: String, sessions: List<WorkoutSessionRecord>) {
        context.forgeDataStore.edit { prefs ->
            prefs[stringPreferencesKey("$keyWorkoutsPrefix$userId")] = json.encodeToString(sessions)
        }
    }

    suspend fun loadPlans(userId: String): List<WorkoutPlanRecord> {
        val prefs = context.forgeDataStore.data.first()
        val raw = prefs[stringPreferencesKey("$keyPlansPrefix$userId")]
        if (raw == null) {
            return defaultStarterPlans()
        }
        return runCatching { json.decodeFromString<List<WorkoutPlanRecord>>(raw) }
            .getOrDefault(defaultStarterPlans())
    }

    suspend fun savePlans(userId: String, plans: List<WorkoutPlanRecord>) {
        context.forgeDataStore.edit { prefs ->
            prefs[stringPreferencesKey("$keyPlansPrefix$userId")] = json.encodeToString(plans)
        }
    }

    suspend fun loadDraft(userId: String): WorkoutSessionRecord? {
        val prefs = context.forgeDataStore.data.first()
        val raw = prefs[stringPreferencesKey("$keyDraftPrefix$userId")] ?: return null
        return runCatching { json.decodeFromString<WorkoutSessionRecord>(raw) }.getOrNull()
    }

    suspend fun saveDraft(userId: String, draft: WorkoutSessionRecord?) {
        context.forgeDataStore.edit { prefs ->
            val key = stringPreferencesKey("$keyDraftPrefix$userId")
            if (draft == null) {
                prefs.remove(key)
            } else {
                prefs[key] = json.encodeToString(draft)
            }
        }
    }

    suspend fun loadOnboarding(userId: String): ForgeOnboardingProfile {
        val prefs = context.forgeDataStore.data.first()
        val raw = prefs[stringPreferencesKey("$keyOnboardingPrefix$userId")] ?: return ForgeOnboardingProfile()
        return runCatching { json.decodeFromString<ForgeOnboardingProfile>(raw) }
            .getOrDefault(ForgeOnboardingProfile())
    }

    suspend fun saveOnboarding(userId: String, profile: ForgeOnboardingProfile) {
        context.forgeDataStore.edit { prefs ->
            prefs[stringPreferencesKey("$keyOnboardingPrefix$userId")] = json.encodeToString(profile)
        }
    }

    suspend fun loadFavoriteExercises(userId: String): Set<String> {
        val prefs = context.forgeDataStore.data.first()
        val raw = prefs[stringPreferencesKey("$keyFavExercisesPrefix$userId")] ?: return emptySet()
        return runCatching { json.decodeFromString<List<String>>(raw).toSet() }.getOrDefault(emptySet())
    }

    suspend fun saveFavoriteExercises(userId: String, ids: Set<String>) {
        context.forgeDataStore.edit { prefs ->
            prefs[stringPreferencesKey("$keyFavExercisesPrefix$userId")] = json.encodeToString(ids.toList())
        }
    }

    suspend fun loadCustomFoods(userId: String): List<CustomFoodItem> {
        val prefs = context.forgeDataStore.data.first()
        val raw = prefs[stringPreferencesKey("$keyCustomFoodsPrefix$userId")] ?: return emptyList()
        return runCatching { json.decodeFromString<List<CustomFoodItem>>(raw) }.getOrDefault(emptyList())
    }

    suspend fun saveCustomFoods(userId: String, items: List<CustomFoodItem>) {
        context.forgeDataStore.edit { prefs ->
            prefs[stringPreferencesKey("$keyCustomFoodsPrefix$userId")] = json.encodeToString(items)
        }
    }

    suspend fun loadMealPlan(userId: String): List<WeeklyMealPlanEntry> {
        val prefs = context.forgeDataStore.data.first()
        val raw = prefs[stringPreferencesKey("$keyMealPlanPrefix$userId")] ?: return emptyList()
        return runCatching { json.decodeFromString<List<WeeklyMealPlanEntry>>(raw) }.getOrDefault(emptyList())
    }

    suspend fun saveMealPlan(userId: String, entries: List<WeeklyMealPlanEntry>) {
        context.forgeDataStore.edit { prefs ->
            prefs[stringPreferencesKey("$keyMealPlanPrefix$userId")] = json.encodeToString(entries)
        }
    }

    suspend fun loadCheckedGroceries(userId: String): Set<String> {
        val prefs = context.forgeDataStore.data.first()
        val raw = prefs[stringPreferencesKey("$keyCheckedGroceriesPrefix$userId")] ?: return emptySet()
        return runCatching { json.decodeFromString<List<String>>(raw).toSet() }.getOrDefault(emptySet())
    }

    suspend fun saveCheckedGroceries(userId: String, checkedKeys: Set<String>) {
        context.forgeDataStore.edit { prefs ->
            prefs[stringPreferencesKey("$keyCheckedGroceriesPrefix$userId")] = json.encodeToString(checkedKeys.toList())
        }
    }

    suspend fun loadCustomExercises(userId: String): List<ExerciseCatalogEntry> {
        val prefs = context.forgeDataStore.data.first()
        val raw = prefs[stringPreferencesKey("$keyCustomExercisesPrefix$userId")] ?: return emptyList()
        return runCatching { json.decodeFromString<List<ExerciseCatalogEntry>>(raw) }.getOrDefault(emptyList())
    }

    suspend fun saveCustomExercises(userId: String, entries: List<ExerciseCatalogEntry>) {
        context.forgeDataStore.edit { prefs ->
            prefs[stringPreferencesKey("$keyCustomExercisesPrefix$userId")] = json.encodeToString(entries)
        }
    }

    suspend fun loadFavoriteGyms(userId: String): Set<String> {
        val prefs = context.forgeDataStore.data.first()
        val raw = prefs[stringPreferencesKey("$keyFavGymsPrefix$userId")] ?: return emptySet()
        return runCatching { json.decodeFromString<List<String>>(raw).toSet() }.getOrDefault(emptySet())
    }

    suspend fun saveFavoriteGyms(userId: String, ids: Set<String>) {
        context.forgeDataStore.edit { prefs ->
            prefs[stringPreferencesKey("$keyFavGymsPrefix$userId")] = json.encodeToString(ids.toList())
        }
    }

    suspend fun loadLearnBookmarks(userId: String): Set<String> {
        val prefs = context.forgeDataStore.data.first()
        val raw = prefs[stringPreferencesKey("$keyLearnBookmarksPrefix$userId")] ?: return emptySet()
        return runCatching { json.decodeFromString<List<String>>(raw).toSet() }.getOrDefault(emptySet())
    }

    suspend fun saveLearnBookmarks(userId: String, ids: Set<String>) {
        context.forgeDataStore.edit { prefs ->
            prefs[stringPreferencesKey("$keyLearnBookmarksPrefix$userId")] = json.encodeToString(ids.toList())
        }
    }

    fun defaultStarterPlans(): List<WorkoutPlanRecord> = listOf(
        WorkoutPlanRecord(
            id = "starter_push",
            clientId = "starter_push",
            name = "Push Day (Chest, Shoulders, Triceps)",
            category = WorkoutCategory.PUSH.name,
            scheduledDaysCsv = "MON,THU",
            exercises = listOf(
                WorkoutPlanExercise("p1", "Seated Plate-Loaded Chest Press", "Chest", 3, 10, 40.0),
                WorkoutPlanExercise("p2", "Dumbbell Lateral Raise", "Shoulders", 3, 12, 10.0),
                WorkoutPlanExercise("p3", "Cable Triceps Pushdown", "Arms", 3, 12, 20.0)
            )
        ),
        WorkoutPlanRecord(
            id = "starter_pull",
            clientId = "starter_pull",
            name = "Pull Day (Back & Biceps)",
            category = WorkoutCategory.PULL.name,
            scheduledDaysCsv = "TUE,FRI",
            exercises = listOf(
                WorkoutPlanExercise("l1", "Seated Lat Pulldown", "Back", 3, 10, 45.0),
                WorkoutPlanExercise("l2", "Close-Grip V-Bar Seated Cable Row", "Back", 3, 10, 40.0),
                WorkoutPlanExercise("l3", "Dumbbell Bicep Curl", "Arms", 3, 12, 12.0)
            )
        ),
        WorkoutPlanRecord(
            id = "starter_legs",
            clientId = "starter_legs",
            name = "Lower Body & Posterior Chain",
            category = WorkoutCategory.LEGS.name,
            scheduledDaysCsv = "WED,SAT",
            exercises = listOf(
                WorkoutPlanExercise("g1", "Dumbbell Goblet Squat", "Legs and Glutes", 3, 10, 24.0),
                WorkoutPlanExercise("g2", "Two-Hand Kettlebell Swing", "Legs and Glutes", 3, 15, 16.0),
                WorkoutPlanExercise("g3", "Lying Single-Leg Cable Leg Curl", "Legs and Glutes", 3, 12, 15.0)
            )
        )
    )

    suspend fun loadBundledExercises(limit: Int = 500): List<ExerciseCatalogEntry> =
        withContext(Dispatchers.IO) {
            runCatching {
                context.assets.open("exercise_catalog.csv").use { stream ->
                    BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
                        val header = reader.readLine() ?: return@use emptyList()
                        val result = mutableListOf<ExerciseCatalogEntry>()
                        val seenNames = HashSet<String>()
                        var line = reader.readLine()
                        while (line != null && result.size < limit) {
                            val cols = parseCsvLine(line)
                            if (cols.size >= 14) {
                                val dupOf = cols[13].trim()
                                val name = cols[1].trim()
                                val section = cols[2].trim()
                                if (dupOf.isEmpty() && name.isNotEmpty() && !section.startsWith("09 ") && seenNames.add(name.lowercase())) {
                                    result.add(
                                        ExerciseCatalogEntry(
                                            id = cols[0].trim(),
                                            name = name,
                                            section = section.replace(Regex("^\\d+\\s+"), ""),
                                            muscleGroup = cols[3].trim(),
                                            primaryMuscles = cols[4].trim(),
                                            analysis = cols[5].trim(),
                                            mediaType = cols[7].trim().ifEmpty { "Reference" },
                                            source = "Bundled Exercise Catalog"
                                        )
                                    )
                                }
                            }
                            line = reader.readLine()
                        }
                        result
                    }
                }
            }.getOrDefault(emptyList())
        }

    suspend fun loadBundledGyms(limit: Int = 300): List<GymDirectoryEntry> =
        withContext(Dispatchers.IO) {
            runCatching {
                context.assets.open("chennai_gyms.csv").use { stream ->
                    BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
                        reader.readLine() ?: return@use emptyList()
                        val result = mutableListOf<GymDirectoryEntry>()
                        var line = reader.readLine()
                        while (line != null && result.size < limit) {
                            val cols = parseCsvLine(line)
                            if (cols.size >= 9) {
                                result.add(
                                    GymDirectoryEntry(
                                        id = cols[0].trim(),
                                        name = cols[1].trim(),
                                        locality = cols[2].trim(),
                                        address = cols[3].trim(),
                                        pinCode = cols[4].trim(),
                                        zone = cols[6].trim().replace(Regex("^\\d+\\s+"), ""),
                                        facilityType = cols[8].trim(),
                                        source = cols.getOrNull(14)?.trim().orEmpty().ifEmpty { "Chennai Directory" }
                                    )
                                )
                            }
                            line = reader.readLine()
                        }
                        result
                    }
                }
            }.getOrDefault(emptyList())
        }

    private fun parseCsvLine(line: String): List<String> {
        val out = mutableListOf<String>()
        val sb = StringBuilder()
        var inQuotes = false
        var i = 0
        while (i < line.length) {
            val ch = line[i]
            when {
                ch == '"' -> {
                    if (inQuotes && i + 1 < line.length && line[i + 1] == '"') {
                        sb.append('"')
                        i++
                    } else {
                        inQuotes = !inQuotes
                    }
                }
                ch == ',' && !inQuotes -> {
                    out.add(sb.toString())
                    sb.clear()
                }
                else -> sb.append(ch)
            }
            i++
        }
        out.add(sb.toString())
        return out
    }
}
