package com.opennutritracker.app.forge.data

import com.opennutritracker.app.forge.model.BackendFoodLog
import com.opennutritracker.app.forge.model.ExerciseCatalogEntry
import com.opennutritracker.app.forge.model.ExerciseMediaAssetItem
import com.opennutritracker.app.forge.model.ForgeNutritionTargets
import com.opennutritracker.app.forge.model.ForgeOnboardingProfile
import com.opennutritracker.app.forge.model.ForgeSession
import com.opennutritracker.app.forge.model.GymDirectoryEntry
import com.opennutritracker.app.forge.model.LearnContentItem
import com.opennutritracker.app.forge.model.WorkoutExerciseLog
import com.opennutritracker.app.forge.model.WorkoutPlanExercise
import com.opennutritracker.app.forge.model.WorkoutPlanRecord
import com.opennutritracker.app.forge.model.WorkoutSessionRecord
import com.opennutritracker.app.forge.model.WorkoutSetLog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

open class ForgeApiException(
    val statusCode: Int,
    override val message: String,
    val isNetworkError: Boolean = false
) : Exception(message)

class ForgeUnauthorizedException(
    message: String = "Session expired. Please sign in again."
) : ForgeApiException(401, message)

class ForgeApiClient(
    private val baseUrlProvider: () -> String,
    private val tokenProvider: () -> String?,
    private val onUnauthorized: suspend () -> Unit = {}
) {
    internal val client = OkHttpClient.Builder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .writeTimeout(8, TimeUnit.SECONDS)
        .followRedirects(false)
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private val localLoopbackHosts = setOf("localhost", "127.0.0.1", "::1", "10.0.2.2")

    internal val authenticatedMediaClient: OkHttpClient = client.newBuilder()
        .readTimeout(20, TimeUnit.SECONDS)
        .followRedirects(false)
        .addInterceptor { chain ->
            val orig = chain.request()
            val reqBuilder = orig.newBuilder()
            val token = tokenProvider()?.trim()
            if (!token.isNullOrEmpty() && orig.header("Authorization") == null) {
                reqBuilder.addHeader("Authorization", "Bearer $token")
            }
            chain.proceed(reqBuilder.build())
        }
        .build()

    fun resolveApiRelativeUrl(pathOrUrl: String?): String? {
        val raw = pathOrUrl?.trim().orEmpty()
        if (raw.isEmpty()) return null
        if (raw.startsWith("https://")) return raw
        if (raw.startsWith("http://")) {
            val host = raw.toHttpUrlOrNull()?.host
            return if (host != null && localLoopbackHosts.contains(host)) raw else null
        }
        val base = normalizeBaseUrl() // e.g. http://10.0.2.2:3030/api/v1
        val origin = base.removeSuffix("/api/v1")
        return when {
            raw.startsWith("/api/v1/") -> "$origin$raw"
            raw.startsWith("/") -> "$base$raw"
            else -> "$base/$raw"
        }
    }

    private fun normalizeBaseUrl(): String {
        val raw = baseUrlProvider().trim().trimEnd('/')
        return if (raw.endsWith("/api/v1")) raw else "$raw/api/v1"
    }

    fun spaceSocketConnectionInfo(): Pair<String, String>? {
        val token = tokenProvider()?.trim()?.takeIf { it.isNotBlank() } ?: return null
        val apiBase = normalizeBaseUrl()
        runCatching { validateTransport(apiBase) }.getOrNull() ?: return null
        val origin = apiBase.removeSuffix("/api/v1")
        val wsOrigin = when {
            origin.startsWith("https://") -> "wss://" + origin.removePrefix("https://")
            origin.startsWith("http://") -> "ws://" + origin.removePrefix("http://")
            else -> return null
        }
        return "$wsOrigin/socket.io/?EIO=4&transport=websocket" to token
    }

    private fun validateTransport(url: String) {
        val parsed = url.toHttpUrlOrNull()
            ?: throw ForgeApiException(0, "Invalid server URL configuration.")
        if (parsed.scheme != "https" && !localLoopbackHosts.contains(parsed.host)) {
            throw ForgeApiException(0, "A secure HTTPS connection is required for non-local servers.")
        }
    }

    internal suspend fun execute(
        method: String,
        path: String,
        body: JSONObject? = null,
        authenticated: Boolean = true,
        notifyOn401: Boolean = true
    ): String = withContext(Dispatchers.IO) {
        val url = "${normalizeBaseUrl()}$path"
        validateTransport(url)

        val builder = Request.Builder().url(url)
        if (authenticated) {
            val token = tokenProvider()?.trim()
            if (!token.isNullOrEmpty()) {
                builder.addHeader("Authorization", "Bearer $token")
            }
        }
        builder.addHeader("Content-Type", "application/json")

        val reqBody = body?.toString()?.toRequestBody(jsonMediaType)
        when (method) {
            "GET" -> builder.get()
            "POST" -> builder.post(reqBody ?: "{}".toRequestBody(jsonMediaType))
            "PUT" -> builder.put(reqBody ?: "{}".toRequestBody(jsonMediaType))
            "PATCH" -> builder.patch(reqBody ?: "{}".toRequestBody(jsonMediaType))
            "DELETE" -> builder.delete(reqBody)
        }

        val response = try {
            client.newCall(builder.build()).execute()
        } catch (e: IOException) {
            throw ForgeApiException(
                statusCode = 0,
                message = "Cannot reach FORGE server (${e.message ?: "offline"}).",
                isNetworkError = true
            )
        }

        val rawBody = response.body?.string().orEmpty()
        if (response.code == 401) {
            if (notifyOn401) {
                onUnauthorized()
            }
            throw ForgeUnauthorizedException(extractMessage(rawBody, "Invalid credentials or expired session."))
        }
        if (response.code !in 200..299) {
            throw ForgeApiException(
                statusCode = response.code,
                message = extractMessage(rawBody, "Request failed (${response.code}).")
            )
        }
        rawBody
    }

    private fun extractMessage(rawBody: String, fallback: String): String {
        return runCatching {
            val obj = JSONObject(rawBody)
            when (val msg = obj.opt("message")) {
                is JSONArray -> if (msg.length() > 0) msg.getString(0) else fallback
                is String -> msg.ifBlank { fallback }
                else -> fallback
            }
        }.getOrDefault(fallback)
    }

    private fun parseSession(userObj: JSONObject): ForgeSession = ForgeSession(
        userId = userObj.getString("id"),
        name = userObj.optString("name", "Member"),
        email = userObj.optString("email").takeIf { it.isNotBlank() && it != "null" },
        phone = userObj.optString("phone").takeIf { it.isNotBlank() && it != "null" },
        role = userObj.optString("role", "CLIENT"),
        hidePhoneNumber = userObj.optBoolean("hidePhoneNumber", true),
        preferredUnits = userObj.optString("preferredUnits", "METRIC"),
        preferredTheme = userObj.optString("preferredTheme", "SYSTEM"),
        isOfflineLocal = false,
        clerkLinked = userObj.optBoolean("clerkLinked", false),
        avatarUrl = userObj.optString("avatarUrl").takeIf { it.isNotBlank() && it != "null" },
        artworkAvatarId = userObj.optString("artworkAvatarId").takeIf { it.isNotBlank() && it != "null" },
        onboardingCompleted = userObj.optBoolean("onboardingCompleted", false)
    )

    fun parseOnboardingFromUser(userObj: JSONObject): ForgeOnboardingProfile? {
        if (!userObj.has("onboardingGoal") && !userObj.has("artworkAvatarId") && !userObj.optBoolean("onboardingCompleted", false)) {
            return null
        }
        val equipmentArr = userObj.optJSONArray("onboardingEquipment")
        val equipment = buildList {
            if (equipmentArr != null) {
                for (i in 0 until equipmentArr.length()) {
                    val item = equipmentArr.optString(i).trim()
                    if (item.isNotEmpty()) add(item)
                }
            }
        }
        val weekdaysArr = userObj.optJSONArray("onboardingWeekdays")
        val weekdays = buildList {
            if (weekdaysArr != null) {
                for (i in 0 until weekdaysArr.length()) {
                    val day = weekdaysArr.optInt(i, -1)
                    if (day in 1..7) add(day)
                }
            }
        }
        return ForgeOnboardingProfile(
            goal = userObj.optString("onboardingGoal").takeIf { it.isNotBlank() && it != "null" } ?: "MUSCLE_BUILDING",
            experience = userObj.optString("onboardingExperience").takeIf { it.isNotBlank() && it != "null" } ?: "INTERMEDIATE",
            equipment = if (equipment.isNotEmpty()) equipment else listOf("Dumbbells", "Machines", "Bodyweight"),
            daysPerWeek = userObj.optInt("onboardingDaysPerWeek", 4).coerceIn(1, 7),
            weekdays = if (weekdays.isNotEmpty()) weekdays else listOf(1, 3, 5, 6),
            birthdayIso = userObj.optString("onboardingBirthday").takeIf { it.isNotBlank() && it != "null" } ?: "2000-01-01",
            heightCm = userObj.optDouble("heightCm", 175.0).takeIf { !it.isNaN() && it in 50.0..300.0 } ?: 175.0,
            weightKg = userObj.optDouble("weightKg", 72.0).takeIf { !it.isNaN() && it in 20.0..400.0 } ?: 72.0,
            artworkAvatarId = userObj.optString("artworkAvatarId").takeIf { it.isNotBlank() && it != "null" } ?: "avt_08_01",
            completed = userObj.optBoolean("onboardingCompleted", false)
        )
    }

    suspend fun login(identifier: String, password: String): Pair<ForgeSession, String> {
        val raw = execute(
            method = "POST",
            path = "/auth/login",
            body = JSONObject().put("identifier", identifier).put("password", password),
            authenticated = false,
            notifyOn401 = false
        )
        val json = JSONObject(raw)
        val token = json.optString("accessToken")
        val user = json.optJSONObject("user")
            ?: throw ForgeApiException(0, "Invalid authentication response from server.")
        if (token.isBlank()) throw ForgeApiException(0, "Missing access token.")
        return parseSession(user) to token
    }

    suspend fun register(
        name: String,
        email: String?,
        phone: String?,
        password: String,
        inviteCode: String?
    ): Pair<ForgeSession, String> {
        val payload = JSONObject()
            .put("name", name)
            .put("password", password)
        if (!email.isNullOrBlank()) payload.put("email", email)
        if (!phone.isNullOrBlank()) payload.put("phone", phone)
        if (!inviteCode.isNullOrBlank()) payload.put("inviteCode", inviteCode)

        val raw = execute(
            method = "POST",
            path = "/auth/register",
            body = payload,
            authenticated = false,
            notifyOn401 = false
        )
        val json = JSONObject(raw)
        val token = json.optString("accessToken")
        val user = json.optJSONObject("user")
            ?: throw ForgeApiException(0, "Invalid registration response from server.")
        if (token.isBlank()) throw ForgeApiException(0, "Missing access token.")
        return parseSession(user) to token
    }

    suspend fun updateMe(
        name: String? = null,
        preferredUnits: String? = null,
        preferredTheme: String? = null,
        hidePhoneNumber: Boolean? = null,
        onboarding: ForgeOnboardingProfile? = null,
        onboardingCompleted: Boolean? = null,
        avatarUrl: String? = null
    ): ForgeSession {
        val payload = JSONObject()
        if (name != null) payload.put("name", name)
        if (preferredUnits != null) payload.put("preferredUnits", preferredUnits)
        if (preferredTheme != null) payload.put("preferredTheme", preferredTheme)
        if (hidePhoneNumber != null) payload.put("hidePhoneNumber", hidePhoneNumber)
        if (avatarUrl != null) payload.put("avatarUrl", avatarUrl)
        if (onboarding != null) {
            payload.put("onboardingGoal", onboarding.goal)
            payload.put("onboardingExperience", onboarding.experience)
            payload.put("onboardingEquipment", JSONArray(onboarding.equipment.take(8)))
            payload.put("onboardingDaysPerWeek", onboarding.daysPerWeek.coerceIn(1, 7))
            payload.put("onboardingWeekdays", JSONArray(onboarding.weekdays.filter { it in 1..7 }.take(7)))
            payload.put("onboardingBirthday", onboarding.birthdayIso)
            payload.put("heightCm", onboarding.heightCm)
            payload.put("weightKg", onboarding.weightKg)
            payload.put("artworkAvatarId", onboarding.artworkAvatarId)
            payload.put("onboardingCompleted", onboardingCompleted ?: onboarding.completed)
        } else if (onboardingCompleted != null) {
            payload.put("onboardingCompleted", onboardingCompleted)
        }
        val raw = execute("PATCH", "/auth/me", payload)
        return parseSession(JSONObject(raw))
    }

    suspend fun fetchMeWithOnboarding(): Pair<ForgeSession, ForgeOnboardingProfile?> {
        val raw = execute("GET", "/auth/me")
        val obj = JSONObject(raw)
        return parseSession(obj) to parseOnboardingFromUser(obj)
    }

    suspend fun exchangeClerkToken(clerkToken: String): Pair<ForgeSession, String> {
        val raw = execute(
            method = "POST",
            path = "/auth/clerk/exchange",
            body = JSONObject().put("clerkToken", clerkToken),
            authenticated = false,
            notifyOn401 = false
        )
        val json = JSONObject(raw)
        val token = json.optString("accessToken")
        val user = json.optJSONObject("user")
            ?: throw ForgeApiException(0, "Invalid Clerk exchange response from server.")
        if (token.isBlank()) throw ForgeApiException(0, "Missing access token from Clerk exchange.")
        return parseSession(user) to token
    }

    suspend fun linkClerkToken(clerkToken: String): ForgeSession {
        val raw = execute(
            method = "POST",
            path = "/auth/clerk/link",
            body = JSONObject().put("clerkToken", clerkToken)
        )
        val json = JSONObject(raw)
        val user = json.optJSONObject("user") ?: json
        return parseSession(user)
    }

    suspend fun fetchNutritionTargets(): ForgeNutritionTargets {
        val raw = execute("GET", "/learn/nutrition-targets")
        val obj = JSONObject(raw)
        return ForgeNutritionTargets(
            dailyCalories = obj.optInt("dailyCalories", 2200),
            proteinGrams = obj.optInt("proteinGrams", 150),
            carbsGrams = obj.optInt("carbsGrams", 230),
            fatsGrams = obj.optInt("fatsGrams", 70),
            isDefaultFallback = obj.optBoolean("isDefaultFallback", false)
        )
    }

    suspend fun updateNutritionTargets(targets: ForgeNutritionTargets): ForgeNutritionTargets {
        val payload = JSONObject()
            .put("dailyCalories", targets.dailyCalories.coerceIn(800, 10000))
            .put("proteinGrams", targets.proteinGrams.coerceIn(20, 600))
            .put("carbsGrams", targets.carbsGrams.coerceIn(0, 1200))
            .put("fatsGrams", targets.fatsGrams.coerceIn(10, 400))
        val raw = execute("PUT", "/learn/nutrition-targets", payload)
        val obj = JSONObject(raw)
        return ForgeNutritionTargets(
            dailyCalories = obj.optInt("dailyCalories", targets.dailyCalories),
            proteinGrams = obj.optInt("proteinGrams", targets.proteinGrams),
            carbsGrams = obj.optInt("carbsGrams", targets.carbsGrams),
            fatsGrams = obj.optInt("fatsGrams", targets.fatsGrams),
            isDefaultFallback = false
        )
    }

    suspend fun logout() {
        runCatching {
            execute("POST", "/auth/logout", notifyOn401 = false)
        }
    }

    suspend fun deleteAccount() {
        execute("DELETE", "/auth/me", authenticated = true, notifyOn401 = false)
    }

    suspend fun checkHealth(): String {
        val raw = execute("GET", "/health", authenticated = false, notifyOn401 = false)
        val json = JSONObject(raw)
        val status = json.optString("status", "ok")
        val phase = json.optInt("pilotPhase", 1)
        return "Connected ($status · Pilot Phase $phase)"
    }

    private fun parseJsonStringList(rawJson: String?): List<String> {
        val raw = rawJson?.trim().orEmpty()
        if (raw.isEmpty() || raw == "null") return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val item = arr.optString(i).trim()
                    if (item.isNotEmpty()) add(item)
                }
            }
        }.getOrDefault(emptyList())
    }

    suspend fun fetchExercises(section: String?, query: String?): List<ExerciseCatalogEntry> {
        val params = buildList {
            if (!section.isNullOrBlank() && section != "All") add("section=${java.net.URLEncoder.encode(section, "UTF-8")}")
            if (!query.isNullOrBlank()) add("q=${java.net.URLEncoder.encode(query, "UTF-8")}")
            add("includeMedia=true")
            add("limit=500")
        }.joinToString("&")
        val raw = execute("GET", "/exercises?$params")
        val arr = JSONArray(raw)
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                val mediaArr = obj.optJSONArray("mediaAssets")
                val parsedMedia = buildList {
                    if (mediaArr != null) {
                        for (m in 0 until mediaArr.length()) {
                            val mObj = mediaArr.getJSONObject(m)
                            val mid = mObj.optString("mediaId").trim()
                            if (mid.isNotEmpty()) {
                                add(
                                    ExerciseMediaAssetItem(
                                        mediaId = mid,
                                        mediaType = mObj.optString("mediaType", "VIDEO"),
                                        variation = mObj.optString("variation").takeIf { it.isNotBlank() && it != "null" },
                                        cameraAngle = mObj.optString("cameraAngle").takeIf { it.isNotBlank() && it != "null" },
                                        durationSeconds = mObj.optDouble("durationSeconds").takeIf { !it.isNaN() && it > 0.0 },
                                        width = mObj.optInt("width").takeIf { it > 0 },
                                        height = mObj.optInt("height").takeIf { it > 0 },
                                        thumbnailUrl = resolveApiRelativeUrl("/exercises/media/$mid/thumbnail"),
                                        streamUrl = resolveApiRelativeUrl("/exercises/media/$mid/stream"),
                                        playbackKey = mObj.optString("playbackKey", ""),
                                        isPrimary = mObj.optBoolean("isPrimary", false)
                                    )
                                )
                            }
                        }
                    }
                }
                val assetIdVal = obj.optString("assetId").ifBlank { obj.optString("id") }
                val rawSec = obj.optString("section", "General").replace(Regex("^\\d+\\s+"), "")
                val hasVid = parsedMedia.any { it.mediaType.equals("VIDEO", ignoreCase = true) && !it.streamUrl.isNullOrBlank() } ||
                    obj.optString("videoPath").isNotBlank()
                add(
                    ExerciseCatalogEntry(
                        id = obj.optString("id"),
                        assetId = assetIdVal,
                        name = obj.optString("name", obj.optString("title", "Exercise")),
                        section = rawSec,
                        muscleGroup = obj.optString("muscleSection", obj.optString("muscleGroup", obj.optString("targetMuscle", ""))),
                        primaryMuscles = obj.optString("primaryMuscles", ""),
                        analysis = obj.optString("analysis", obj.optString("instructions", obj.optString("description", ""))),
                        mediaType = if (hasVid) "Video" else obj.optString("mediaType", "Text"),
                        source = "FORGE Verified Media",
                        equipment = obj.optString("equipment", "").takeIf { it != "null" }.orEmpty(),
                        difficulty = obj.optString("difficulty", "Intermediate").takeIf { it.isNotBlank() && it != "null" } ?: "Intermediate",
                        category = obj.optString("category", "Strength").takeIf { it.isNotBlank() && it != "null" } ?: "Strength",
                        durationSeconds = obj.optDouble("durationSeconds").takeIf { !it.isNaN() && it > 0.0 },
                        secondaryMuscles = parseJsonStringList(obj.optString("secondaryMusclesJson")),
                        stabilizingMuscles = parseJsonStringList(obj.optString("stabilizingMusclesJson")),
                        instructions = parseJsonStringList(obj.optString("instructionsJson")),
                        commonMistakes = parseJsonStringList(obj.optString("commonMistakesJson")),
                        correctiveCues = parseJsonStringList(obj.optString("correctiveCuesJson")),
                        isWarmup = obj.optBoolean("isWarmup", false),
                        isCooldown = obj.optBoolean("isCooldown", false),
                        mediaAssets = parsedMedia
                    )
                )
            }
        }
    }

    suspend fun submitExerciseFeedback(
        exerciseId: String,
        feltZone: String,
        isWarningZone: Boolean
    ): String {
        val raw = execute(
            "POST",
            "/exercises/$exerciseId/feedback",
            JSONObject()
                .put("feltZone", feltZone)
                .put("isWarningZone", isWarningZone)
        )
        return JSONObject(raw).optString("cueReturned", "Feedback recorded.")
    }

    suspend fun fetchLearnList(endpoint: String): List<LearnContentItem> {
        val raw = execute("GET", "/learn/$endpoint")
        val arr = JSONArray(raw)
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                val rawSummary = obj.optString("summary", "").trim()
                val rawBody = obj.optString(
                    "body",
                    obj.optString("content", obj.optString("description", ""))
                ).trim()
                val readMinutes = obj.optInt("readMinutes", 0).takeIf { obj.has("readMinutes") && it > 0 }
                add(
                    LearnContentItem(
                        id = obj.optString("id", "$endpoint-$i"),
                        title = obj.optString("title", obj.optString("name", "Untitled")),
                        subtitle = obj.optString("category", obj.optString("difficulty", obj.optString("goal", ""))),
                        body = rawBody.ifBlank { rawSummary },
                        location = obj.optString("location", "Both"),
                        calories = obj.optInt("calories").takeIf { obj.has("calories") },
                        proteinG = obj.optInt("proteinGrams").takeIf { obj.has("proteinGrams") },
                        summary = rawSummary.ifBlank { rawBody },
                        readMinutes = readMinutes
                    )
                )
            }
        }
    }

    suspend fun fetchGyms(query: String?): List<GymDirectoryEntry> {
        val qParam = if (!query.isNullOrBlank()) "?q=${java.net.URLEncoder.encode(query, "UTF-8")}&limit=60" else "?limit=60"
        val raw = execute("GET", "/gyms$qParam")
        val arr = JSONArray(raw)
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                add(
                    GymDirectoryEntry(
                        id = obj.optString("id"),
                        name = obj.optString("name", "Gym"),
                        locality = obj.optString("locality", obj.optString("zone", "")),
                        address = obj.optString("address", ""),
                        pinCode = obj.optString("pinCode", ""),
                        zone = obj.optString("zone", ""),
                        facilityType = obj.optString("facilityType", "Gym"),
                        source = "FORGE Server"
                    )
                )
            }
        }
    }

    suspend fun fetchFoodLogs(loggedDate: String): List<BackendFoodLog> {
        val raw = execute("GET", "/learn/food-logs?date=$loggedDate")
        val arr = JSONArray(raw)
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                add(
                    BackendFoodLog(
                        id = obj.optString("id"),
                        clientId = obj.optString("clientId").takeIf { it.isNotBlank() && it != "null" },
                        mealType = obj.optString("mealType", "SNACK"),
                        itemName = obj.optString("itemName", "Meal"),
                        calories = obj.optInt("calories"),
                        proteinGrams = obj.optInt("proteinGrams"),
                        carbsGrams = obj.optInt("carbsGrams"),
                        fatsGrams = obj.optInt("fatsGrams"),
                        loggedDate = obj.optString("loggedDate", loggedDate)
                    )
                )
            }
        }
    }

    suspend fun logFood(
        clientId: String,
        mealType: String,
        itemName: String,
        calories: Int,
        proteinGrams: Int,
        carbsGrams: Int,
        fatsGrams: Int,
        loggedDate: String
    ) {
        execute(
            "POST",
            "/learn/food-logs",
            JSONObject()
                .put("clientId", clientId)
                .put("mealType", mealType)
                .put("itemName", itemName)
                .put("calories", calories)
                .put("proteinGrams", proteinGrams)
                .put("carbsGrams", carbsGrams)
                .put("fatsGrams", fatsGrams)
                .put("loggedDate", loggedDate)
        )
    }

    suspend fun fetchWorkoutSessions(): List<WorkoutSessionRecord> {
        val raw = execute("GET", "/workouts/sessions")
        val arr = JSONArray(raw)
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                val exArr = obj.optJSONArray("exercises") ?: JSONArray()
                val exercises = buildList {
                    for (j in 0 until exArr.length()) {
                        val exObj = exArr.getJSONObject(j)
                        val setsArr = exObj.optJSONArray("sets") ?: JSONArray()
                        val sets = buildList {
                            for (k in 0 until setsArr.length()) {
                                val sObj = setsArr.getJSONObject(k)
                                add(
                                    WorkoutSetLog(
                                        id = sObj.optString("id", "s-$k"),
                                        setOrder = sObj.optInt("setOrder", k + 1),
                                        reps = sObj.optInt("reps", 0),
                                        weightKg = sObj.optDouble("weightKg", 0.0),
                                        isWarmup = sObj.optBoolean("isWarmup", false),
                                        completed = sObj.optBoolean("completed", true)
                                    )
                                )
                            }
                        }
                        add(
                            WorkoutExerciseLog(
                                id = exObj.optString("id", "ex-$j"),
                                exerciseName = exObj.optString("exerciseName", "Exercise"),
                                muscleGroup = exObj.optString("muscleGroup", ""),
                                orderIndex = exObj.optInt("orderIndex", j),
                                sets = sets
                            )
                        )
                    }
                }
                add(
                    WorkoutSessionRecord(
                        id = obj.optString("id"),
                        clientId = obj.optString("clientId", obj.optString("id")),
                        title = obj.optString("title", "Workout"),
                        category = obj.optString("category", "FULL_BODY"),
                        status = obj.optString("status", "COMPLETED"),
                        performedDate = obj.optString("performedDate").take(10),
                        durationSec = obj.optInt("durationSec", 0),
                        caloriesBurned = obj.optInt("caloriesBurned", 0),
                        notes = obj.optString("notes").takeIf { it.isNotBlank() && it != "null" },
                        exercises = exercises,
                        synced = true
                    )
                )
            }
        }
    }

    suspend fun upsertWorkoutSession(session: WorkoutSessionRecord) {
        val exercisesJson = JSONArray()
        session.exercises.forEachIndexed { idx, ex ->
            val setsJson = JSONArray()
            ex.sets.forEachIndexed { sIdx, set ->
                setsJson.put(
                    JSONObject()
                        .put("setOrder", sIdx + 1)
                        .put("reps", set.reps)
                        .put("weightKg", set.weightKg)
                        .put("isWarmup", set.isWarmup)
                        .put("completed", set.completed)
                )
            }
            exercisesJson.put(
                JSONObject()
                    .put("exerciseName", ex.exerciseName)
                    .put("muscleGroup", ex.muscleGroup)
                    .put("orderIndex", idx)
                    .put("sets", setsJson)
            )
        }
        val payload = JSONObject()
            .put("clientId", session.clientId)
            .put("title", session.title)
            .put("category", session.category)
            .put("status", session.status)
            .put("performedDate", session.performedDate)
            .put("durationSec", session.durationSec)
            .put("caloriesBurned", session.caloriesBurned)
            .put("notes", session.notes ?: "")
            .put("exercises", exercisesJson)
        execute("POST", "/workouts/sessions", payload)
    }

    suspend fun deleteWorkoutSession(idOrClientId: String) {
        execute("DELETE", "/workouts/sessions/$idOrClientId")
    }

    suspend fun fetchWorkoutPlans(): List<WorkoutPlanRecord> {
        val raw = execute("GET", "/workouts/plans")
        val arr = JSONArray(raw)
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                val exArr = obj.optJSONArray("exercises") ?: JSONArray()
                val exercises = buildList {
                    for (j in 0 until exArr.length()) {
                        val exObj = exArr.getJSONObject(j)
                        add(
                            WorkoutPlanExercise(
                                id = exObj.optString("id", "pe-$j"),
                                exerciseName = exObj.optString("exerciseName", "Exercise"),
                                muscleGroup = exObj.optString("muscleGroup", ""),
                                targetSets = exObj.optInt("targetSets", 3),
                                targetReps = exObj.optInt("targetReps", 10),
                                targetWeightKg = exObj.optDouble("targetWeightKg", 20.0)
                            )
                        )
                    }
                }
                add(
                    WorkoutPlanRecord(
                        id = obj.optString("id"),
                        clientId = obj.optString("clientId", obj.optString("id")),
                        name = obj.optString("name", "Workout Plan"),
                        category = obj.optString("category", "FULL_BODY"),
                        scheduledDaysCsv = obj.optString("scheduledDaysCsv", "MON,WED,FRI"),
                        exercises = exercises,
                        synced = true
                    )
                )
            }
        }
    }

    suspend fun requestEmailOtp(email: String): String {
        val raw = execute(
            method = "POST",
            path = "/auth/otp/request",
            body = JSONObject()
                .put("channel", "EMAIL")
                .put("target", email.trim().lowercase()),
            authenticated = false,
            notifyOn401 = false
        )
        val obj = JSONObject(raw)
        val expires = obj.optInt("expiresInSeconds", 300)
        return "Email verification code sent (valid for ${expires / 60} min)."
    }

    suspend fun verifyEmailOtp(email: String, code: String): Pair<ForgeSession, String> {
        val raw = execute(
            method = "POST",
            path = "/auth/otp/verify",
            body = JSONObject()
                .put("channel", "EMAIL")
                .put("target", email.trim().lowercase())
                .put("code", code.trim()),
            authenticated = false,
            notifyOn401 = false
        )
        val json = JSONObject(raw)
        val token = json.optString("accessToken")
        val user = json.optJSONObject("user")
            ?: throw ForgeApiException(0, "Invalid OTP response from server.")
        if (token.isBlank()) throw ForgeApiException(0, "Missing access token.")
        return parseSession(user) to token
    }

    suspend fun scanBarcode(barcode: String): NutritionScanCandidate {
        val clean = barcode.trim()
        val raw = execute("GET", "/learn/scan/barcode/${java.net.URLEncoder.encode(clean, "UTF-8")}")
        return parseScanCandidate(JSONObject(raw), fallbackMode = "BARCODE")
    }

    suspend fun scanNutritionImage(
        mode: String,
        mimeType: String,
        imageBase64: String,
        hint: String? = null
    ): NutritionScanCandidate {
        val path = if (mode.uppercase() == "LABEL") "/learn/scan/label" else "/learn/scan/photo"
        val payload = JSONObject()
            .put("mimeType", mimeType)
            .put("imageBase64", imageBase64)
        if (!hint.isNullOrBlank()) payload.put("hint", hint.take(140))
        val raw = execute("POST", path, payload)
        return parseScanCandidate(JSONObject(raw), fallbackMode = mode.uppercase())
    }

    suspend fun askNutritionAssistant(question: String): NutritionAssistantResponse {
        val raw = execute(
            "POST",
            "/learn/assistant/ask",
            JSONObject().put("question", question.trim())
        )
        val obj = JSONObject(raw)
        return NutritionAssistantResponse(
            provider = obj.optString("provider", "GEMINI"),
            answer = obj.optString("answer", ""),
            disclaimer = obj.optString(
                "disclaimer",
                "Educational nutrition guidance only — not medical advice."
            )
        )
    }

    suspend fun createPlanFromProgram(programId: String): WorkoutPlanRecord {
        val raw = execute(
            "POST",
            "/workouts/plans/from-program",
            JSONObject().put("programId", programId)
        )
        val obj = JSONObject(raw)
        val exArr = obj.optJSONArray("exercises") ?: JSONArray()
        val exercises = buildList {
            for (j in 0 until exArr.length()) {
                val exObj = exArr.getJSONObject(j)
                add(
                    WorkoutPlanExercise(
                        id = exObj.optString("id", "pe-$j"),
                        exerciseName = exObj.optString("exerciseName", "Exercise"),
                        muscleGroup = "",
                        targetSets = exObj.optInt("targetSets", 3),
                        targetReps = exObj.optInt("targetReps", 10),
                        targetWeightKg = 20.0
                    )
                )
            }
        }
        return WorkoutPlanRecord(
            id = obj.optString("id"),
            clientId = obj.optString("clientId", obj.optString("id")),
            name = obj.optString("name", "Program Plan"),
            category = obj.optString("splitType", "FULL_BODY"),
            exercises = exercises,
            synced = true
        )
    }

    private fun parseScanCandidate(obj: JSONObject, fallbackMode: String): NutritionScanCandidate {
        val found = if (obj.has("found")) obj.optBoolean("found", false) else true
        return NutritionScanCandidate(
            found = found,
            mode = obj.optString("mode", fallbackMode),
            source = obj.optString("provider", obj.optString("source", "FORGE_BACKEND")),
            itemName = obj.optString("itemName", ""),
            servingDescription = obj.optString("servingDescription", "1 serving"),
            calories = obj.optInt("calories", 0),
            proteinGrams = obj.optInt("proteinGrams", 0),
            carbsGrams = obj.optInt("carbsGrams", 0),
            fatsGrams = obj.optInt("fatsGrams", 0),
            confidence = obj.optString("confidence", if (found) "VERIFIED" else "NONE"),
            notes = obj.optString("notes", "Confirm nutrition facts before logging to your Food Diary.")
        )
    }
}

data class NutritionScanCandidate(
    val found: Boolean,
    val mode: String,
    val source: String,
    val itemName: String,
    val servingDescription: String,
    val calories: Int,
    val proteinGrams: Int,
    val carbsGrams: Int,
    val fatsGrams: Int,
    val confidence: String,
    val notes: String
)

data class NutritionAssistantResponse(
    val provider: String,
    val answer: String,
    val disclaimer: String
)
