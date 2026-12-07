package com.opennutritracker.app.forge.viewmodel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.opennutritracker.app.NutriTrackerApp
import com.opennutritracker.app.data.local.AppConfigEntity
import com.opennutritracker.app.data.local.IntakeRecordEntity
import com.opennutritracker.app.data.local.UserProfileEntity
import com.opennutritracker.app.domain.calc.CalorieGoalCalc
import com.opennutritracker.app.domain.model.AppThemeMode
import com.opennutritracker.app.domain.model.BodyWeightUnit
import com.opennutritracker.app.domain.model.Gender
import com.opennutritracker.app.domain.model.KcalGoalBreakdown
import com.opennutritracker.app.domain.model.MealItem
import com.opennutritracker.app.domain.model.MealType
import com.opennutritracker.app.domain.model.PalCategory
import com.opennutritracker.app.domain.model.WeightGoal
import com.opennutritracker.app.forge.data.ForgeApiClient
import com.opennutritracker.app.forge.data.ForgeApiException
import com.opennutritracker.app.forge.data.ForgeClerkBridge
import com.opennutritracker.app.forge.data.ForgeStorage
import com.opennutritracker.app.forge.data.ForgeUnauthorizedException
import com.opennutritracker.app.forge.model.ExerciseCatalogEntry
import com.opennutritracker.app.forge.model.ForgeNutritionTargets
import com.opennutritracker.app.forge.model.ForgeOnboardingGoal
import com.opennutritracker.app.forge.model.ForgeOnboardingProfile
import com.opennutritracker.app.forge.model.ForgeSession
import com.opennutritracker.app.forge.model.ForgeWorkoutAnalytics
import com.opennutritracker.app.forge.model.GymDirectoryEntry
import com.opennutritracker.app.forge.model.LearnContentItem
import com.opennutritracker.app.forge.model.PersonalRecordSummary
import com.opennutritracker.app.forge.model.WorkoutCategory
import com.opennutritracker.app.forge.model.WorkoutExerciseLog
import com.opennutritracker.app.forge.model.WorkoutPlanExercise
import com.opennutritracker.app.forge.model.WorkoutPlanRecord
import com.opennutritracker.app.forge.model.WorkoutSessionRecord
import com.opennutritracker.app.forge.model.WorkoutSetLog
import com.opennutritracker.app.forge.model.WorkoutStatus
import android.net.Uri
import android.util.Base64
import com.opennutritracker.app.forge.data.ClientIntelligenceReply
import com.opennutritracker.app.forge.data.ForgeWorkspaceApi
import com.opennutritracker.app.forge.data.NutritionAssistantResponse
import com.opennutritracker.app.forge.data.NutritionScanCandidate
import com.opennutritracker.app.forge.data.OwnerBiSnapshot
import com.opennutritracker.app.forge.data.OwnerExecutiveAiReply
import com.opennutritracker.app.forge.data.OwnerHrmsSnapshot
import com.opennutritracker.app.forge.data.OwnerInventorySnapshot
import com.opennutritracker.app.forge.data.TrainerAiProgramDraft
import com.opennutritracker.app.forge.data.TrainerDashboardSnapshot
import com.opennutritracker.app.forge.model.AuthPortal
import com.opennutritracker.app.forge.model.AuthPortalContext
import com.opennutritracker.app.forge.model.AuthRoutingState
import com.opennutritracker.app.forge.model.ClerkBackendStatus
import com.opennutritracker.app.forge.model.CloudinaryBackendStatus
import com.opennutritracker.app.forge.model.CustomFoodItem
import com.opennutritracker.app.forge.model.ForgeNutritionHubCatalog
import com.opennutritracker.app.forge.model.ForgeWorkspaceMode
import com.opennutritracker.app.forge.model.MemberCoachItem
import com.opennutritracker.app.forge.model.MemberDigitalCard
import okhttp3.WebSocket
import com.opennutritracker.app.forge.model.MemberPortalOverview
import com.opennutritracker.app.forge.model.OwnerOverviewSummary
import com.opennutritracker.app.forge.model.OwnerWorkspaceContextItem
import com.opennutritracker.app.forge.model.RegisteredMediaAsset
import com.opennutritracker.app.forge.model.SpaceMessageItem
import com.opennutritracker.app.forge.model.TrainerRosterClient
import com.opennutritracker.app.forge.model.WeeklyMealPlanEntry
import com.opennutritracker.app.forge.model.WorkspaceAccessStatus
import com.opennutritracker.app.forge.pose.PoseSessionSummary
import org.json.JSONArray
import org.json.JSONObject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.util.UUID

sealed interface LoadState<out T> {
    data object Idle : LoadState<Nothing>
    data object Loading : LoadState<Nothing>
    data class Success<T>(val data: T) : LoadState<T>
    data class Error(val message: String) : LoadState<Nothing>
}

data class ForgeUiState(
    val initialized: Boolean = false,
    val session: ForgeSession? = null,
    val authRoutingState: AuthRoutingState = AuthRoutingState.Unauthenticated,
    val portalContext: AuthPortalContext? = null,
    val serverUrl: String = ForgeStorage.DEFAULT_EMULATOR_URL,
    val authSubmitting: Boolean = false,
    val authError: String? = null,
    val syncStatus: String? = null,
    val selectedDate: LocalDate = LocalDate.now(),
    val weekStart: LocalDate = ForgeWorkoutAnalytics.startOfWeekMonday(LocalDate.now()),
    val workouts: List<WorkoutSessionRecord> = emptyList(),
    val plans: List<WorkoutPlanRecord> = emptyList(),
    val activeDraft: WorkoutSessionRecord? = null,
    val runnerElapsedSec: Int = 0,
    val restTimerRemainingSec: Int = 0,
    val restTimerTotalSec: Int = 90,
    val lastCompletedSummary: WorkoutSessionRecord? = null,
    val personalRecords: List<PersonalRecordSummary> = emptyList(),
    val weightUnit: String = "METRIC",
    val themeMode: AppThemeMode = AppThemeMode.SYSTEM,
    val nutriProfile: UserProfileEntity? = null,
    val nutriConfig: AppConfigEntity = AppConfigEntity(),
    val selectedDayIntakes: List<IntakeRecordEntity> = emptyList(),
    val selectedDayWaterMl: Int = 0,
    val selectedDayBreakdown: KcalGoalBreakdown? = null,
    val exercisesState: LoadState<List<ExerciseCatalogEntry>> = LoadState.Idle,
    val exerciseSectionFilter: String = "All",
    val exerciseQuery: String = "",
    val learnStates: Map<String, LoadState<List<LearnContentItem>>> = emptyMap(),
    val gymsState: LoadState<List<GymDirectoryEntry>> = LoadState.Idle,
    val gymQuery: String = "",
    val remoteFoodState: LoadState<List<MealItem>> = LoadState.Idle,
    val onboardingProfile: ForgeOnboardingProfile = ForgeOnboardingProfile(),
    val showOnboardingPrompt: Boolean = false,
    val nutritionTargets: ForgeNutritionTargets? = null,
    // Server-verified multi-role workspaces (Client Portal, Trainer Space, Owner Console)
    val selectedWorkspace: ForgeWorkspaceMode = ForgeWorkspaceMode.CLIENT,
    val memberPortalStatus: WorkspaceAccessStatus = WorkspaceAccessStatus.Idle,
    val memberPortalOverview: MemberPortalOverview? = null,
    val memberDigitalCard: MemberDigitalCard? = null,
    val trainerWorkspaceStatus: WorkspaceAccessStatus = WorkspaceAccessStatus.Idle,
    val memberCoaches: List<MemberCoachItem> = emptyList(),
    val trainerRoster: List<TrainerRosterClient> = emptyList(),
    val selectedSpacePeerId: String? = null,
    val spaceMessages: List<SpaceMessageItem> = emptyList(),
    val spaceSocketConnected: Boolean = false,
    val ownerWorkspaceStatus: WorkspaceAccessStatus = WorkspaceAccessStatus.Idle,
    val ownerContexts: List<OwnerWorkspaceContextItem> = emptyList(),
    val selectedOwnerOrgId: String? = null,
    val selectedOwnerBranchId: String? = null,
    val ownerOverview: OwnerOverviewSummary? = null,
    val ownerInventorySnapshot: OwnerInventorySnapshot? = null,
    val workspaceActionMessage: String? = null,
    // Clerk & Cloudinary dev-mode server diagnostics + signed media uploads
    val clerkBackendStatus: ClerkBackendStatus? = null,
    val cloudinaryBackendStatus: CloudinaryBackendStatus? = null,
    val myMediaAssets: List<RegisteredMediaAsset> = emptyList(),
    val mediaUploadBusy: Boolean = false,
    val mediaStatusMessage: String? = null,
    // M4 Client Experience: Exercise Favorites, Indian Nutrition Hub, Coaching Inbox Unread & Retry
    val favoriteExerciseIds: Set<String> = emptySet(),
    val customFoods: List<CustomFoodItem> = emptyList(),
    val weeklyMealPlan: List<WeeklyMealPlanEntry> = emptyList(),
    val checkedGroceryKeys: Set<String> = emptySet(),
    val unreadSpaceMessagesCount: Int = 0,
    val lastFailedSpaceMessage: Triple<String, String, String>? = null,
    // M5–M7 Trainer Command Center, Pocket Owner BI/HRMS/AI, Custom Exercises & Gym Favorites
    val trainerDashboard: TrainerDashboardSnapshot? = null,
    val trainerAiDraft: TrainerAiProgramDraft? = null,
    val ownerBiSnapshot: OwnerBiSnapshot? = null,
    val ownerHrmsSnapshot: OwnerHrmsSnapshot? = null,
    val ownerAiReply: OwnerExecutiveAiReply? = null,
    val customExercises: List<ExerciseCatalogEntry> = emptyList(),
    val favoriteGymIds: Set<String> = emptySet(),
    val learnBookmarkIds: Set<String> = emptySet()
)

class ForgeViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as NutriTrackerApp
    private val nutriRepo = app.repository
    private val storage = ForgeStorage(application)

    private var accessToken: String? = null
    private var currentServerUrl: String = ForgeStorage.DEFAULT_EMULATOR_URL

    private val api = ForgeApiClient(
        baseUrlProvider = { currentServerUrl },
        tokenProvider = { accessToken },
        onUnauthorized = { handleSessionExpired() }
    )
    private val workspaceApi = ForgeWorkspaceApi(api)

    fun mediaHttpClient() = api.authenticatedMediaClient
    fun resolveApiMediaUrl(pathOrUrl: String?): String? = api.resolveApiRelativeUrl(pathOrUrl)

    private val _state = MutableStateFlow(ForgeUiState())
    val state: StateFlow<ForgeUiState> = _state.asStateFlow()

    private val _selectedDate = MutableStateFlow(LocalDate.now())
    private var stopwatchJob: Job? = null
    private var restTimerJob: Job? = null
    private var spaceWebSocket: WebSocket? = null
    private var spaceWebSocketToken: String? = null
    private var bundledExercisesCache: List<ExerciseCatalogEntry> = emptyList()
    private var bundledGymsCache: List<GymDirectoryEntry> = emptyList()

    init {
        ForgeClerkBridge.initializeIfEnabled(application)
        viewModelScope.launch {
            nutriRepo.ensureDefaults()
            currentServerUrl = storage.loadServerUrl()
            val weightUnit = storage.loadWeightUnit()
            val savedAuth = storage.loadSavedAuth()
            _state.update {
                it.copy(
                    initialized = true,
                    serverUrl = currentServerUrl,
                    weightUnit = weightUnit,
                    session = savedAuth?.first,
                    authRoutingState = when {
                        savedAuth == null -> AuthRoutingState.Unauthenticated
                        savedAuth.first.isOfflineLocal -> AuthRoutingState.ClientReady
                        else -> AuthRoutingState.ResolvingIdentity
                    }
                )
            }
            if (savedAuth != null) {
                accessToken = savedAuth.second
                resolvePortalAndRoute(savedAuth.first)
            }
            observeNutritionState()
        }
    }

    private fun observeNutritionState() {
        viewModelScope.launch {
            val workoutsFlow = _state.map { it.workouts }.distinctUntilChanged()
            combine(
                nutriRepo.configFlow,
                nutriRepo.activeProfileFlow,
                _selectedDate
            ) { config, profile, selectedDate ->
                Triple(config, profile, selectedDate)
            }.collectLatest { (config, profile, selectedDate) ->
                val dateIso = selectedDate.toString()
                val effectiveProfile = profile ?: defaultNutritionProfile()

                if (profile == null) {
                    _state.update {
                        it.copy(
                            themeMode = config.themeMode,
                            nutriConfig = config,
                            nutriProfile = effectiveProfile,
                            selectedDayBreakdown = CalorieGoalCalc.computeBreakdown(
                                user = effectiveProfile,
                                activityBurnedKcal = 0.0,
                                userOffsetKcal = config.kcalAdjustment,
                                carbsPct = config.carbsPct,
                                fatPct = config.fatPct,
                                proteinPct = config.proteinPct
                            )
                        )
                    }
                } else {
                    combine(
                        nutriRepo.observeIntakesForDay(profile.id, dateIso),
                        nutriRepo.observeWaterForDay(profile.id, dateIso),
                        workoutsFlow
                    ) { dayIntakes, dayWaters, workouts ->
                        Triple(dayIntakes, dayWaters.sumOf { w -> w.amountMl }, workouts)
                    }.collect { (dayIntakes, waterMl, workouts) ->
                        val burnedToday = workouts
                            .filter { it.performedDate == dateIso && it.statusEnum == WorkoutStatus.COMPLETED }
                            .sumOf { it.caloriesBurned }
                            .toDouble()
                        val breakdown = CalorieGoalCalc.computeBreakdown(
                            user = profile,
                            activityBurnedKcal = burnedToday,
                            userOffsetKcal = config.kcalAdjustment,
                            carbsPct = config.carbsPct,
                            fatPct = config.fatPct,
                            proteinPct = config.proteinPct
                        )
                        _state.update {
                            it.copy(
                                themeMode = config.themeMode,
                                nutriConfig = config,
                                nutriProfile = profile,
                                selectedDayIntakes = dayIntakes,
                                selectedDayWaterMl = waterMl,
                                selectedDayBreakdown = breakdown
                            )
                        }
                    }
                }
            }
        }
    }

    private fun defaultNutritionProfile(): UserProfileEntity = UserProfileEntity(
        id = "forge_default_profile",
        name = _state.value.session?.name ?: "Athlete",
        birthdayEpochDay = LocalDate.now().minusYears(26).toEpochDay(),
        heightCm = 175.0,
        weightKg = 72.0,
        targetWeightKg = 70.0,
        gender = Gender.MALE,
        pal = PalCategory.ACTIVE,
        goal = WeightGoal.MAINTAIN_WEIGHT,
        isActive = true
    )

    private suspend fun ensureNutritionProfile(name: String) {
        val existing = nutriRepo.activeProfileFlow.firstOrNull()
        if (existing == null || existing.id == "forge_default_profile") {
            nutriRepo.saveProfile(defaultNutritionProfile().copy(name = name))
        }
    }

    // --- Authentication ---
    fun clearAuthError() {
        _state.update { it.copy(authError = null) }
    }

    fun updateServerUrl(url: String) {
        viewModelScope.launch {
            val cleaned = url.trim().ifBlank { ForgeStorage.DEFAULT_EMULATOR_URL }
            currentServerUrl = cleaned
            storage.saveServerUrl(cleaned)
            _state.update { it.copy(serverUrl = cleaned) }
        }
    }

    suspend fun testServerHealth(): String {
        return try {
            api.checkHealth()
        } catch (e: Exception) {
            "Offline: ${e.message}"
        }
    }

    fun submitAuth(
        signUp: Boolean,
        name: String,
        identifier: String,
        password: String,
        inviteCode: String,
        keepSignedIn: Boolean
    ) {
        val trimmedId = identifier.trim()
        val trimmedName = name.trim()
        val trimmedInvite = inviteCode.trim()
        val emailRegex = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")
        val phoneRegex = Regex("^\\+?[0-9 ()-]{7,24}$")
        val isEmail = emailRegex.matches(trimmedId)
        val isPhone = phoneRegex.matches(trimmedId) && trimmedId.count { it.isDigit() } >= 7

        val validationError = when {
            signUp && (trimmedName.isEmpty() || trimmedName.length > 80) ->
                "Enter a full name of up to 80 characters."
            trimmedId.isEmpty() || (signUp && !isEmail && !isPhone) ->
                "Enter a valid email or phone number."
            password.isEmpty() ->
                "Enter your password."
            signUp && password.length < 8 ->
                "Use at least 8 characters for your password."
            signUp && password.toByteArray(Charsets.UTF_8).size > 72 ->
                "Use a shorter password (72 UTF-8 byte limit)."
            else -> null
        }

        if (validationError != null) {
            _state.update { it.copy(authError = validationError) }
            return
        }

        viewModelScope.launch {
            _state.update {
                it.copy(
                    authSubmitting = true,
                    authError = null,
                    authRoutingState = AuthRoutingState.Authenticating
                )
            }
            try {
                val (session, token) = if (signUp) {
                    api.register(
                        name = trimmedName,
                        email = if (isEmail) trimmedId else null,
                        phone = if (isEmail) null else trimmedId,
                        password = password,
                        inviteCode = trimmedInvite.ifBlank { null }
                    )
                } else {
                    api.login(trimmedId, password)
                }
                accessToken = token
                storage.saveAuth(session, token, persistSession = !signUp && keepSignedIn)
                ensureNutritionProfile(session.name)
                _state.update {
                    it.copy(
                        session = session,
                        authSubmitting = false,
                        authError = null,
                        authRoutingState = AuthRoutingState.ResolvingIdentity,
                        weightUnit = session.preferredUnits,
                        showOnboardingPrompt = signUp && !session.onboardingCompleted
                    )
                }
                resolvePortalAndRoute(session)
            } catch (e: ForgeApiException) {
                val friendly = when (e.statusCode) {
                    0 -> e.message
                    401, 403 -> if (signUp) "Couldn't create your account." else "The email, phone number, or password is incorrect."
                    409 -> "An account already exists for those details. Try logging in."
                    429 -> "Too many attempts. Wait a moment and try again."
                    400 -> if (signUp) "Check your account details and gym invite code." else "Check your credentials and try again."
                    else -> e.message
                }
                _state.update {
                    it.copy(
                        authSubmitting = false,
                        authError = friendly,
                        authRoutingState = AuthRoutingState.Unauthenticated
                    )
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        authSubmitting = false,
                        authError = "Couldn't complete sign-in. Please try again.",
                        authRoutingState = AuthRoutingState.Unauthenticated
                    )
                }
            }
        }
    }

    fun enterOfflineLocalMode() {
        viewModelScope.launch {
            val localSession = ForgeSession(
                userId = "local_offline_athlete",
                name = "Athlete",
                email = "offline@local.forge",
                role = "CLIENT",
                isOfflineLocal = true
            )
            accessToken = null
            storage.saveAuth(localSession, "offline", persistSession = true)
            ensureNutritionProfile(localSession.name)
            _state.update {
                it.copy(
                    session = localSession,
                    authRoutingState = AuthRoutingState.ClientReady,
                    portalContext = null,
                    authError = null,
                    syncStatus = "Offline local vault active (server sync disabled)"
                )
            }
            loadAuthenticatedData(localSession)
        }
    }

    private suspend fun handleSessionExpired() {
        accessToken = null
        storage.clearAuth()
        _state.update {
            it.copy(
                session = null,
                portalContext = null,
                authRoutingState = AuthRoutingState.SessionExpired("Your session expired. Sign in again to sync."),
                authError = "Your session expired. Sign in again to sync."
            )
        }
    }

    fun logout() {
        viewModelScope.launch {
            val current = _state.value.session
            if (current != null && !current.isOfflineLocal) {
                api.logout()
            }
            ForgeClerkBridge.signOutIfInitialized()
            accessToken = null
            storage.clearAuth()
            stopwatchJob?.cancel()
            restTimerJob?.cancel()
            spaceWebSocket?.close(1000, "Logged out")
            spaceWebSocket = null
            _state.update {
                it.copy(
                    session = null,
                    portalContext = null,
                    authRoutingState = AuthRoutingState.Unauthenticated,
                    authError = null,
                    syncStatus = null,
                    activeDraft = null,
                    selectedWorkspace = ForgeWorkspaceMode.CLIENT,
                    memberPortalStatus = WorkspaceAccessStatus.Idle,
                    memberPortalOverview = null,
                    memberDigitalCard = null,
                    trainerWorkspaceStatus = WorkspaceAccessStatus.Idle,
                    memberCoaches = emptyList(),
                    trainerRoster = emptyList(),
                    selectedSpacePeerId = null,
                    spaceMessages = emptyList(),
                    spaceSocketConnected = false,
                    ownerWorkspaceStatus = WorkspaceAccessStatus.Idle,
                    ownerContexts = emptyList(),
                    selectedOwnerOrgId = null,
                    selectedOwnerBranchId = null,
                    ownerOverview = null,
                    ownerInventorySnapshot = null,
                    myMediaAssets = emptyList(),
                    mediaStatusMessage = null,
                    workspaceActionMessage = null,
                    favoriteExerciseIds = emptySet(),
                    customFoods = emptyList(),
                    weeklyMealPlan = emptyList(),
                    checkedGroceryKeys = emptySet(),
                    unreadSpaceMessagesCount = 0,
                    lastFailedSpaceMessage = null
                )
            }
        }
    }

    fun deleteAccount(onResult: (Result<String>) -> Unit = {}) {
        viewModelScope.launch {
            val current = _state.value.session
            if (current == null) {
                onResult(Result.failure(IllegalStateException("No active account session.")))
                return@launch
            }
            if (!current.isOfflineLocal && accessToken.isNullOrBlank()) {
                onResult(Result.failure(IllegalStateException("Active authentication token required before account deletion.")))
                return@launch
            }
            try {
                if (!current.isOfflineLocal) {
                    api.deleteAccount()
                }
                ForgeClerkBridge.signOutIfInitialized()
                accessToken = null
                storage.saveDraft(current.userId, null)
                storage.saveWorkouts(current.userId, emptyList())
                storage.savePlans(current.userId, emptyList())
                storage.clearAuth()
                stopwatchJob?.cancel()
                restTimerJob?.cancel()
                _state.update {
                    it.copy(
                        session = null,
                        portalContext = null,
                        authRoutingState = AuthRoutingState.Unauthenticated,
                        authError = null,
                        syncStatus = null,
                        activeDraft = null,
                        workouts = emptyList(),
                        plans = emptyList(),
                        personalRecords = emptyList(),
                        selectedWorkspace = ForgeWorkspaceMode.CLIENT,
                        memberPortalStatus = WorkspaceAccessStatus.Idle,
                        memberPortalOverview = null,
                        memberDigitalCard = null,
                        trainerWorkspaceStatus = WorkspaceAccessStatus.Idle,
                        memberCoaches = emptyList(),
                        trainerRoster = emptyList(),
                        selectedSpacePeerId = null,
                        spaceMessages = emptyList(),
                        spaceSocketConnected = false,
                        ownerWorkspaceStatus = WorkspaceAccessStatus.Idle,
                        ownerContexts = emptyList(),
                        selectedOwnerOrgId = null,
                        selectedOwnerBranchId = null,
                        ownerOverview = null,
                        ownerInventorySnapshot = null,
                        myMediaAssets = emptyList(),
                        mediaStatusMessage = null,
                        workspaceActionMessage = null,
                        favoriteExerciseIds = emptySet(),
                        customFoods = emptyList(),
                        weeklyMealPlan = emptyList(),
                        checkedGroceryKeys = emptySet(),
                        unreadSpaceMessagesCount = 0,
                        lastFailedSpaceMessage = null
                    )
                }
                onResult(
                    Result.success(
                        if (current.isOfflineLocal) {
                            "Offline local vault data cleared."
                        } else {
                            "Your FORGE account and local device session have been deleted."
                        }
                    )
                )
            } catch (e: Exception) {
                onResult(Result.failure(e))
            }
        }
    }

    private fun preferredOwnerWebOrigin(serverOriginFallback: String): String {
        val srv = currentServerUrl.lowercase()
        val isLocal = srv.contains("10.0.2.2") || srv.contains("127.0.0.1") || srv.contains("localhost")
        return if (isLocal) "http://127.0.0.1:3100" else serverOriginFallback
    }

    fun retryPortalResolution() {
        val current = _state.value.session ?: return
        viewModelScope.launch {
            _state.update { it.copy(authRoutingState = AuthRoutingState.ResolvingIdentity) }
            resolvePortalAndRoute(current)
        }
    }

    fun selectAuthorizedPortal(portal: AuthPortal) {
        val session = _state.value.session ?: return
        val ctx = _state.value.portalContext ?: return
        if (portal !in ctx.authorizedPortals) {
            _state.update {
                it.copy(
                    authRoutingState = AuthRoutingState.AccessDenied(
                        "Account is not authorized for ${portal.displayTitle}."
                    )
                )
            }
            return
        }
        viewModelScope.launch {
            routeIntoPortal(session, ctx, portal)
        }
    }

    fun launchOwnerWebHandoff() {
        val ctx = _state.value.portalContext
        val targetOrigin = preferredOwnerWebOrigin(ctx?.ownerWebOrigin ?: "http://127.0.0.1:3100")
        viewModelScope.launch {
            _state.update {
                it.copy(
                    authRoutingState = AuthRoutingState.OwnerHandoff(
                        targetOrigin = targetOrigin,
                        handoffUrl = null,
                        issuing = true,
                        autoLaunchAttempted = false,
                        error = null
                    )
                )
            }
            try {
                val res = workspaceApi.issueOwnerWebHandoffCode(targetOrigin)
                _state.update {
                    it.copy(
                        authRoutingState = AuthRoutingState.OwnerHandoff(
                            targetOrigin = res.targetOrigin,
                            handoffUrl = res.handoffUrl,
                            issuing = false,
                            autoLaunchAttempted = false,
                            error = null
                        )
                    )
                }
            } catch (_: ForgeUnauthorizedException) {
                // handled globally
            } catch (e: ForgeApiException) {
                _state.update {
                    it.copy(
                        authRoutingState = AuthRoutingState.OwnerHandoff(
                            targetOrigin = targetOrigin,
                            handoffUrl = null,
                            issuing = false,
                            autoLaunchAttempted = false,
                            error = e.message
                        )
                    )
                }
            }
        }
    }

    fun markOwnerHandoffLaunched() {
        _state.update { current ->
            val h = current.authRoutingState as? AuthRoutingState.OwnerHandoff ?: return@update current
            if (h.autoLaunchAttempted) current else current.copy(authRoutingState = h.copy(autoLaunchAttempted = true))
        }
    }

    private suspend fun resolvePortalAndRoute(session: ForgeSession) {
        if (session.isOfflineLocal) {
            _state.update {
                it.copy(
                    portalContext = null,
                    authRoutingState = AuthRoutingState.ClientReady,
                    selectedWorkspace = ForgeWorkspaceMode.CLIENT
                )
            }
            loadAuthenticatedData(session)
            return
        }
        try {
            val ctx = workspaceApi.fetchPortalContext()
            _state.update { it.copy(portalContext = ctx) }

            when {
                ctx.authorizedPortals.isEmpty() -> {
                    val reason = ctx.blockedReason ?: "No workspace access authorized for this account."
                    val blocked = if (ctx.accountRole.equals("TRAINER", ignoreCase = true) && !ctx.phase2WorkspacesEnabled) {
                        AuthRoutingState.VerificationPending(reason)
                    } else {
                        AuthRoutingState.AccessDenied(reason)
                    }
                    _state.update { it.copy(authRoutingState = blocked) }
                }
                ctx.authorizedPortals.size > 1 -> {
                    _state.update {
                        it.copy(authRoutingState = AuthRoutingState.MultiWorkspaceSelection(ctx.authorizedPortals))
                    }
                }
                else -> {
                    routeIntoPortal(session, ctx, ctx.authorizedPortals.first())
                }
            }
        } catch (_: ForgeUnauthorizedException) {
            // handled globally by handleSessionExpired()
        } catch (e: ForgeApiException) {
            if (e.isNetworkError || e.statusCode == 0) {
                // Only offline-eligible CLIENT accounts may enter cached offline ClientReady!
                if (session.role.equals("CLIENT", ignoreCase = true)) {
                    _state.update {
                        it.copy(
                            authRoutingState = AuthRoutingState.ClientReady,
                            selectedWorkspace = ForgeWorkspaceMode.CLIENT,
                            syncStatus = "Offline mode · cached workouts available"
                        )
                    }
                    loadAuthenticatedData(session)
                } else {
                    _state.update {
                        it.copy(
                            authRoutingState = AuthRoutingState.VerificationPending(
                                "Cannot verify ${session.role} permissions while offline (${e.message}). Connect to FORGE server to continue."
                            )
                        )
                    }
                }
            } else {
                _state.update {
                    it.copy(
                        authRoutingState = AuthRoutingState.AccessDenied(
                            "Server verification rejected (${e.statusCode}): ${e.message}"
                        )
                    )
                }
            }
        }
    }

    private suspend fun routeIntoPortal(
        session: ForgeSession,
        ctx: AuthPortalContext,
        portal: AuthPortal
    ) {
        when (portal) {
            AuthPortal.CLIENT -> {
                _state.update {
                    it.copy(
                        authRoutingState = AuthRoutingState.ClientReady,
                        selectedWorkspace = ForgeWorkspaceMode.CLIENT
                    )
                }
                loadAuthenticatedData(session)
            }
            AuthPortal.TRAINER -> {
                _state.update {
                    it.copy(
                        authRoutingState = AuthRoutingState.TrainerReady,
                        selectedWorkspace = ForgeWorkspaceMode.TRAINER
                    )
                }
                loadTrainerAuthenticatedData(session)
            }
            AuthPortal.OWNER -> {
                val origin = preferredOwnerWebOrigin(ctx.ownerWebOrigin)
                _state.update {
                    it.copy(
                        selectedWorkspace = ForgeWorkspaceMode.OWNER,
                        authRoutingState = AuthRoutingState.OwnerHandoff(
                            targetOrigin = origin,
                            handoffUrl = null,
                            issuing = true
                        )
                    )
                }
                refreshWorkspacesAndIntegrations()
                launchOwnerWebHandoff()
            }
        }
    }

    private suspend fun loadTrainerAuthenticatedData(session: ForgeSession) {
        loadExercises(section = _state.value.exerciseSectionFilter, query = _state.value.exerciseQuery)
        runCatching { api.fetchMeWithOnboarding() }.onSuccess { (updatedSession, _) ->
            _state.update {
                it.copy(
                    session = updatedSession,
                    syncStatus = "Synced with FORGE Coaching Server"
                )
            }
        }
        refreshWorkspacesAndIntegrations()
    }

    // --- Dashboard & Data Loading ---
    private suspend fun loadAuthenticatedData(session: ForgeSession) {
        val cachedWorkouts = storage.loadWorkouts(session.userId)
        val cachedPlans = storage.loadPlans(session.userId)
        val draft = storage.loadDraft(session.userId)
        val cachedOnboarding = storage.loadOnboarding(session.userId)
        val favExercises = storage.loadFavoriteExercises(session.userId)
        val savedCustomFoods = storage.loadCustomFoods(session.userId)
        val savedMealPlan = storage.loadMealPlan(session.userId)
        val savedGroceryChecks = storage.loadCheckedGroceries(session.userId)
        val savedCustomExercises = storage.loadCustomExercises(session.userId)
        val savedFavoriteGyms = storage.loadFavoriteGyms(session.userId)
        val savedLearnBookmarks = storage.loadLearnBookmarks(session.userId)
        _state.update {
            it.copy(
                workouts = cachedWorkouts,
                plans = cachedPlans,
                activeDraft = draft,
                onboardingProfile = cachedOnboarding,
                favoriteExerciseIds = favExercises,
                customFoods = savedCustomFoods,
                weeklyMealPlan = savedMealPlan,
                checkedGroceryKeys = savedGroceryChecks,
                customExercises = savedCustomExercises,
                favoriteGymIds = savedFavoriteGyms,
                learnBookmarkIds = savedLearnBookmarks,
                personalRecords = ForgeWorkoutAnalytics.computePersonalRecords(cachedWorkouts)
            )
        }
        if (draft != null) startStopwatchLoop()

        loadExercises(section = _state.value.exerciseSectionFilter, query = _state.value.exerciseQuery)
        loadGyms(query = _state.value.gymQuery)

        if (session.isOfflineLocal) {
            _state.update {
                it.copy(
                    memberPortalStatus = WorkspaceAccessStatus.Offline("Offline vault active — connect to FORGE server to view memberships."),
                    trainerWorkspaceStatus = WorkspaceAccessStatus.Offline("Offline vault active — server verification required for Trainer Space."),
                    ownerWorkspaceStatus = WorkspaceAccessStatus.Offline("Offline vault active — server RBAC verification required for Owner Console.")
                )
            }
            return
        }

        try {
            val remoteWorkouts = api.fetchWorkoutSessions()
            val remotePlans = api.fetchWorkoutPlans()
            val remoteProfilePair = runCatching { api.fetchMeWithOnboarding() }.getOrNull()
            val remoteTargets = runCatching { api.fetchNutritionTargets() }.getOrNull()

            val effectiveSession = remoteProfilePair?.first ?: session
            val effectiveOnboarding = remoteProfilePair?.second ?: cachedOnboarding
            if (remoteProfilePair?.second != null) {
                storage.saveOnboarding(session.userId, remoteProfilePair.second!!)
            }

            val mergedWorkouts = mergeWorkouts(cachedWorkouts, remoteWorkouts)
            val mergedPlans = if (remotePlans.isNotEmpty()) remotePlans else cachedPlans
            storage.saveWorkouts(session.userId, mergedWorkouts)
            storage.savePlans(session.userId, mergedPlans)
            _state.update {
                it.copy(
                    session = effectiveSession,
                    onboardingProfile = effectiveOnboarding,
                    nutritionTargets = remoteTargets ?: it.nutritionTargets,
                    workouts = mergedWorkouts,
                    plans = mergedPlans,
                    personalRecords = ForgeWorkoutAnalytics.computePersonalRecords(mergedWorkouts),
                    syncStatus = "Synced with FORGE server"
                )
            }
            refreshWorkspacesAndIntegrations()
        } catch (_: ForgeUnauthorizedException) {
            // handled globally
        } catch (e: ForgeApiException) {
            _state.update { it.copy(syncStatus = "Offline mode · ${e.message}") }
        }
    }

    private fun mergeWorkouts(
        local: List<WorkoutSessionRecord>,
        remote: List<WorkoutSessionRecord>
    ): List<WorkoutSessionRecord> {
        val byClient = linkedMapOf<String, WorkoutSessionRecord>()
        remote.forEach { byClient[it.clientId] = it }
        local.filter { !it.synced }.forEach { byClient[it.clientId] = it }
        return byClient.values.sortedByDescending { it.performedDate }
    }

    fun selectDate(date: LocalDate) {
        _selectedDate.value = date
        _state.update {
            it.copy(
                selectedDate = date,
                weekStart = ForgeWorkoutAnalytics.startOfWeekMonday(date)
            )
        }
    }

    fun shiftWeek(deltaWeeks: Int) {
        selectDate(_state.value.weekStart.plusWeeks(deltaWeeks.toLong()))
    }

    fun jumpToToday() {
        selectDate(LocalDate.now())
    }

    // --- Workout Engine & Live Runner ---
    fun startFreestyleWorkout(title: String = "Freestyle Training", category: WorkoutCategory = WorkoutCategory.FULL_BODY) {
        val session = _state.value.session ?: return
        val cid = "wk_${UUID.randomUUID()}"
        val draft = WorkoutSessionRecord(
            id = cid,
            clientId = cid,
            title = title,
            category = category.name,
            status = WorkoutStatus.IN_PROGRESS.name,
            performedDate = _state.value.selectedDate.toString(),
            startedAtMs = System.currentTimeMillis(),
            exercises = listOf(
                WorkoutExerciseLog(
                    id = UUID.randomUUID().toString(),
                    exerciseName = "Dumbbell Goblet Squat",
                    muscleGroup = "Legs and Glutes",
                    orderIndex = 0,
                    sets = listOf(
                        WorkoutSetLog(UUID.randomUUID().toString(), 1, 10, 20.0, completed = false),
                        WorkoutSetLog(UUID.randomUUID().toString(), 2, 10, 20.0, completed = false),
                        WorkoutSetLog(UUID.randomUUID().toString(), 3, 10, 20.0, completed = false)
                    )
                )
            )
        )
        setDraft(session.userId, draft)
    }

    fun startOrAppendExerciseWorkout(
        exerciseName: String,
        muscleGroup: String,
        category: WorkoutCategory = WorkoutCategory.FULL_BODY
    ) {
        val session = _state.value.session ?: return
        val existingDraft = _state.value.activeDraft
        if (existingDraft != null) {
            addExerciseToDraft(exerciseName, muscleGroup)
            return
        }
        val cid = "wk_${UUID.randomUUID()}"
        val draft = WorkoutSessionRecord(
            id = cid,
            clientId = cid,
            title = exerciseName.trim().ifBlank { "Strength Session" },
            category = category.name,
            status = WorkoutStatus.IN_PROGRESS.name,
            performedDate = _state.value.selectedDate.toString(),
            startedAtMs = System.currentTimeMillis(),
            exercises = listOf(
                WorkoutExerciseLog(
                    id = UUID.randomUUID().toString(),
                    exerciseName = exerciseName.trim().ifBlank { "Exercise" },
                    muscleGroup = muscleGroup,
                    orderIndex = 0,
                    sets = listOf(
                        WorkoutSetLog(UUID.randomUUID().toString(), 1, 10, 20.0, completed = false),
                        WorkoutSetLog(UUID.randomUUID().toString(), 2, 10, 20.0, completed = false),
                        WorkoutSetLog(UUID.randomUUID().toString(), 3, 10, 20.0, completed = false)
                    )
                )
            )
        )
        setDraft(session.userId, draft)
    }

    fun startWorkoutFromPlan(plan: WorkoutPlanRecord) {
        val session = _state.value.session ?: return
        val cid = "wk_${UUID.randomUUID()}"
        val exercises = plan.exercises.mapIndexed { idx, p ->
            WorkoutExerciseLog(
                id = UUID.randomUUID().toString(),
                exerciseName = p.exerciseName,
                muscleGroup = p.muscleGroup,
                orderIndex = idx,
                sets = (1..p.targetSets).map { sIdx ->
                    WorkoutSetLog(
                        id = UUID.randomUUID().toString(),
                        setOrder = sIdx,
                        reps = p.targetReps,
                        weightKg = p.targetWeightKg,
                        completed = false
                    )
                }
            )
        }
        val draft = WorkoutSessionRecord(
            id = cid,
            clientId = cid,
            title = plan.name,
            category = plan.category,
            status = WorkoutStatus.IN_PROGRESS.name,
            performedDate = _state.value.selectedDate.toString(),
            startedAtMs = System.currentTimeMillis(),
            exercises = exercises
        )
        setDraft(session.userId, draft)
    }

    private fun setDraft(userId: String, draft: WorkoutSessionRecord?) {
        viewModelScope.launch {
            storage.saveDraft(userId, draft)
            _state.update { it.copy(activeDraft = draft, runnerElapsedSec = draft?.durationSec ?: 0) }
            if (draft != null) startStopwatchLoop() else stopwatchJob?.cancel()
        }
    }

    private fun startStopwatchLoop() {
        stopwatchJob?.cancel()
        stopwatchJob = viewModelScope.launch {
            while (true) {
                delay(1000)
                val draft = _state.value.activeDraft ?: break
                val nextSec = _state.value.runnerElapsedSec + 1
                _state.update { it.copy(runnerElapsedSec = nextSec, activeDraft = draft.copy(durationSec = nextSec)) }
            }
        }
    }

    fun updateDraftTitle(title: String, category: WorkoutCategory) {
        val session = _state.value.session ?: return
        val draft = _state.value.activeDraft ?: return
        val updated = draft.copy(title = title, category = category.name)
        viewModelScope.launch {
            storage.saveDraft(session.userId, updated)
            _state.update { it.copy(activeDraft = updated) }
        }
    }

    fun addExerciseToDraft(exerciseName: String, muscleGroup: String = "") {
        val session = _state.value.session ?: return
        val draft = _state.value.activeDraft ?: return
        val nextEx = WorkoutExerciseLog(
            id = UUID.randomUUID().toString(),
            exerciseName = exerciseName.trim().ifBlank { "Exercise" },
            muscleGroup = muscleGroup,
            orderIndex = draft.exercises.size,
            sets = listOf(
                WorkoutSetLog(UUID.randomUUID().toString(), 1, 10, 20.0, completed = false),
                WorkoutSetLog(UUID.randomUUID().toString(), 2, 10, 20.0, completed = false),
                WorkoutSetLog(UUID.randomUUID().toString(), 3, 10, 20.0, completed = false)
            )
        )
        val updated = draft.copy(exercises = draft.exercises + nextEx)
        viewModelScope.launch {
            storage.saveDraft(session.userId, updated)
            _state.update { it.copy(activeDraft = updated) }
        }
    }

    fun addSetToExercise(exerciseId: String) {
        val session = _state.value.session ?: return
        val draft = _state.value.activeDraft ?: return
        val updated = draft.copy(
            exercises = draft.exercises.map { ex ->
                if (ex.id != exerciseId) ex
                else {
                    val last = ex.sets.lastOrNull()
                    val newSet = WorkoutSetLog(
                        id = UUID.randomUUID().toString(),
                        setOrder = ex.sets.size + 1,
                        reps = last?.reps ?: 10,
                        weightKg = last?.weightKg ?: 20.0,
                        completed = false
                    )
                    ex.copy(sets = ex.sets + newSet)
                }
            }
        )
        viewModelScope.launch {
            storage.saveDraft(session.userId, updated)
            _state.update { it.copy(activeDraft = updated) }
        }
    }

    fun updateDraftNotes(notes: String) {
        val session = _state.value.session ?: return
        val draft = _state.value.activeDraft ?: return
        val updated = draft.copy(notes = notes.take(500))
        viewModelScope.launch {
            storage.saveDraft(session.userId, updated)
            _state.update { it.copy(activeDraft = updated) }
        }
    }

    fun updateSet(
        exerciseId: String,
        setId: String,
        reps: Int? = null,
        weightKg: Double? = null,
        isWarmup: Boolean? = null,
        completed: Boolean? = null,
        rpe: Double? = null
    ) {
        val session = _state.value.session ?: return
        val draft = _state.value.activeDraft ?: return
        var justCompleted = false
        val updated = draft.copy(
            exercises = draft.exercises.map { ex ->
                if (ex.id != exerciseId) ex
                else ex.copy(
                    sets = ex.sets.map { s ->
                        if (s.id != setId) s
                        else {
                            val nextCompleted = completed ?: s.completed
                            if (!s.completed && nextCompleted) justCompleted = true
                            val nextRpe = when {
                                rpe == null -> s.rpe
                                rpe <= 0.0 -> null
                                else -> rpe.coerceIn(5.0, 10.0)
                            }
                            val nextRir = nextRpe?.let { (10 - it.toInt()).coerceIn(0, 5) }
                            s.copy(
                                reps = (reps ?: s.reps).coerceIn(0, 500),
                                weightKg = (weightKg ?: s.weightKg).coerceIn(0.0, 1000.0),
                                isWarmup = isWarmup ?: s.isWarmup,
                                completed = nextCompleted,
                                rpe = nextRpe,
                                rir = nextRir
                            )
                        }
                    }
                )
            }
        )
        viewModelScope.launch {
            storage.saveDraft(session.userId, updated)
            _state.update { it.copy(activeDraft = updated) }
        }
        if (justCompleted) {
            startRestTimer(_state.value.restTimerTotalSec)
        }
    }

    fun startRestTimer(seconds: Int = 90) {
        restTimerJob?.cancel()
        _state.update { it.copy(restTimerRemainingSec = seconds, restTimerTotalSec = seconds) }
        restTimerJob = viewModelScope.launch {
            while (_state.value.restTimerRemainingSec > 0) {
                delay(1000)
                _state.update { it.copy(restTimerRemainingSec = (it.restTimerRemainingSec - 1).coerceAtLeast(0)) }
            }
        }
    }

    fun adjustRestTimer(deltaSec: Int) {
        val next = (_state.value.restTimerRemainingSec + deltaSec).coerceAtLeast(0)
        _state.update { it.copy(restTimerRemainingSec = next) }
        if (next == 0) restTimerJob?.cancel()
    }

    fun skipRestTimer() {
        restTimerJob?.cancel()
        _state.update { it.copy(restTimerRemainingSec = 0) }
    }

    fun discardDraft() {
        val session = _state.value.session ?: return
        restTimerJob?.cancel()
        setDraft(session.userId, null)
    }

    fun finishActiveWorkout() {
        val session = _state.value.session ?: return
        val draft = _state.value.activeDraft ?: return
        stopwatchJob?.cancel()
        restTimerJob?.cancel()
        val duration = _state.value.runnerElapsedSec.coerceAtLeast(60)
        val weightKg = _state.value.nutriProfile?.weightKg
        val burned = ForgeWorkoutAnalytics.estimateCaloriesBurned(draft.categoryEnum, duration, weightKg)
        val completed = draft.copy(
            status = WorkoutStatus.COMPLETED.name,
            endedAtMs = System.currentTimeMillis(),
            durationSec = duration,
            caloriesBurned = burned,
            synced = false
        )
        viewModelScope.launch {
            val nextList = listOf(completed) + _state.value.workouts.filter { it.clientId != completed.clientId }
            storage.saveDraft(session.userId, null)
            storage.saveWorkouts(session.userId, nextList)
            _state.update {
                it.copy(
                    activeDraft = null,
                    runnerElapsedSec = 0,
                    restTimerRemainingSec = 0,
                    workouts = nextList,
                    lastCompletedSummary = completed,
                    personalRecords = ForgeWorkoutAnalytics.computePersonalRecords(nextList)
                )
            }
            if (!session.isOfflineLocal) {
                runCatching { api.upsertWorkoutSession(completed) }.onSuccess {
                    val syncedList = nextList.map { if (it.clientId == completed.clientId) it.copy(synced = true) else it }
                    storage.saveWorkouts(session.userId, syncedList)
                    _state.update { it.copy(workouts = syncedList, syncStatus = "Workout synced") }
                }
            }
        }
    }

    fun dismissCompletedSummary() {
        _state.update { it.copy(lastCompletedSummary = null) }
    }

    fun markSelectedDayAsRest() {
        val session = _state.value.session ?: return
        val dateIso = _state.value.selectedDate.toString()
        val cid = "rest_$dateIso"
        val restRecord = WorkoutSessionRecord(
            id = cid,
            clientId = cid,
            title = "Scheduled Rest Day",
            category = WorkoutCategory.REST.name,
            status = WorkoutStatus.REST.name,
            performedDate = dateIso,
            durationSec = 0,
            caloriesBurned = 0
        )
        viewModelScope.launch {
            val nextList = listOf(restRecord) + _state.value.workouts.filter { it.clientId != cid }
            storage.saveWorkouts(session.userId, nextList)
            _state.update { it.copy(workouts = nextList) }
            if (!session.isOfflineLocal) {
                runCatching { api.upsertWorkoutSession(restRecord) }
            }
        }
    }

    fun deleteWorkout(workout: WorkoutSessionRecord) {
        val session = _state.value.session ?: return
        viewModelScope.launch {
            val nextList = _state.value.workouts.filter { it.clientId != workout.clientId }
            storage.saveWorkouts(session.userId, nextList)
            _state.update {
                it.copy(
                    workouts = nextList,
                    personalRecords = ForgeWorkoutAnalytics.computePersonalRecords(nextList)
                )
            }
            if (!session.isOfflineLocal) {
                runCatching { api.deleteWorkoutSession(workout.clientId) }
            }
        }
    }

    fun createPlan(name: String, category: WorkoutCategory, exercises: List<WorkoutPlanExercise>) {
        val session = _state.value.session ?: return
        val plan = WorkoutPlanRecord(
            id = "plan_${UUID.randomUUID()}",
            clientId = "plan_${UUID.randomUUID()}",
            name = name.trim().ifBlank { "Custom Split" },
            category = category.name,
            exercises = exercises
        )
        viewModelScope.launch {
            val next = listOf(plan) + _state.value.plans
            storage.savePlans(session.userId, next)
            _state.update { it.copy(plans = next) }
        }
    }

    // --- Nutrition & Hydration ---
    fun searchCuratedFoods(query: String): List<MealItem> =
        nutriRepo.searchLocalCuratedFoods(query)

    fun searchRemoteFoods(query: String) {
        if (query.trim().length < 2) {
            _state.update { it.copy(remoteFoodState = LoadState.Idle) }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(remoteFoodState = LoadState.Loading) }
            val res = nutriRepo.searchRemoteFoods(query)
            _state.update {
                it.copy(
                    remoteFoodState = res.fold(
                        onSuccess = { list -> LoadState.Success(list) },
                        onFailure = { err -> LoadState.Error(err.message ?: "Unable to reach Open Food Facts") }
                    )
                )
            }
        }
    }

    fun logMeal(mealType: MealType, meal: MealItem, amount: Double) {
        val profile = _state.value.nutriProfile ?: defaultNutritionProfile()
        val date = _state.value.selectedDate
        val session = _state.value.session
        viewModelScope.launch {
            if (nutriRepo.activeProfileFlow.firstOrNull() == null) {
                nutriRepo.saveProfile(profile)
            }
            nutriRepo.logMeal(profile.id, date, mealType, meal, amount, meal.servingUnit ?: "g")
            if (session != null && !session.isOfflineLocal) {
                val factor = amount / 100.0
                runCatching {
                    api.logFood(
                        clientId = "food_${UUID.randomUUID()}",
                        mealType = mealType.name,
                        itemName = meal.name,
                        calories = (meal.nutriments.energyKcal100 * factor).toInt(),
                        proteinGrams = (meal.nutriments.proteins100 * factor).toInt(),
                        carbsGrams = (meal.nutriments.carbohydrates100 * factor).toInt(),
                        fatsGrams = (meal.nutriments.fat100 * factor).toInt(),
                        loggedDate = date.toString()
                    )
                }
            }
        }
    }

    fun quickAddFood(mealType: MealType, title: String, kcal: Double, proteinG: Double, carbsG: Double, fatG: Double) {
        val profile = _state.value.nutriProfile ?: defaultNutritionProfile()
        val date = _state.value.selectedDate
        val session = _state.value.session
        viewModelScope.launch {
            nutriRepo.saveProfile(profile)
            nutriRepo.quickAddCalories(profile.id, date, mealType, title, kcal, carbsG, fatG, proteinG)
            if (session != null && !session.isOfflineLocal) {
                runCatching {
                    api.logFood(
                        clientId = "food_${UUID.randomUUID()}",
                        mealType = mealType.name,
                        itemName = title.ifBlank { "Quick add" },
                        calories = kcal.toInt(),
                        proteinGrams = proteinG.toInt(),
                        carbsGrams = carbsG.toInt(),
                        fatsGrams = fatG.toInt(),
                        loggedDate = date.toString()
                    )
                }
            }
        }
    }

    fun deleteIntake(id: String) {
        viewModelScope.launch { nutriRepo.deleteIntake(id) }
    }

    fun addWater(amountMl: Int) {
        val profile = _state.value.nutriProfile ?: defaultNutritionProfile()
        val date = _state.value.selectedDate
        viewModelScope.launch {
            nutriRepo.saveProfile(profile)
            nutriRepo.addWater(profile.id, date, amountMl)
        }
    }

    // --- Exercises ---
    fun loadExercises(section: String = _state.value.exerciseSectionFilter, query: String = _state.value.exerciseQuery) {
        _state.update { it.copy(exerciseSectionFilter = section, exerciseQuery = query, exercisesState = LoadState.Loading) }
        viewModelScope.launch {
            val session = _state.value.session
            if (session != null && !session.isOfflineLocal) {
                try {
                    val remote = api.fetchExercises(section, query)
                    _state.update { it.copy(exercisesState = LoadState.Success(remote)) }
                    return@launch
                } catch (_: ForgeUnauthorizedException) {
                    return@launch
                } catch (_: Exception) {
                    // Fall back cleanly to local bundled catalog with explicit source label
                }
            }
            if (bundledExercisesCache.isEmpty()) {
                bundledExercisesCache = storage.loadBundledExercises(500)
            }
            val q = query.trim().lowercase()
            val filtered = bundledExercisesCache.filter { ex ->
                (section == "All" || ex.section.equals(section, ignoreCase = true)) &&
                    (q.isEmpty() || ex.name.lowercase().contains(q) || ex.muscleGroup.lowercase().contains(q) || ex.primaryMuscles.lowercase().contains(q))
            }
            _state.update { it.copy(exercisesState = LoadState.Success(filtered)) }
        }
    }

    suspend fun submitExerciseFeedback(exerciseId: String, feltZone: String, isPain: Boolean): String {
        val session = _state.value.session
        if (session != null && !session.isOfflineLocal) {
            return runCatching {
                api.submitExerciseFeedback(exerciseId, feltZone, isPain)
            }.getOrElse {
                safeFeedbackGuidance(feltZone, isPain)
            }
        }
        return safeFeedbackGuidance(feltZone, isPain)
    }

    private fun safeFeedbackGuidance(feltZone: String, isPain: Boolean): String {
        return if (isPain) {
            "Pain noted in $feltZone. Stop this movement if you feel sharp or worsening pain, rest, and consult a qualified coach or clinician before resuming."
        } else {
            "Effort noted in $feltZone. Keep controlled tempo and full range of motion on your next working set."
        }
    }

    // --- Learn ---
    fun loadLearnSection(endpoint: String) {
        val session = _state.value.session
        _state.update { it.copy(learnStates = it.learnStates + (endpoint to LoadState.Loading)) }
        viewModelScope.launch {
            if (session == null || session.isOfflineLocal) {
                _state.update {
                    it.copy(
                        learnStates = it.learnStates + (
                            endpoint to LoadState.Error("Connect to the FORGE server in Settings to load published $endpoint.")
                        )
                    )
                }
                return@launch
            }
            try {
                val items = api.fetchLearnList(endpoint)
                _state.update { it.copy(learnStates = it.learnStates + (endpoint to LoadState.Success(items))) }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(learnStates = it.learnStates + (endpoint to LoadState.Error(e.message))) }
            }
        }
    }

    // --- Find Gym ---
    fun loadGyms(query: String = _state.value.gymQuery) {
        _state.update { it.copy(gymQuery = query, gymsState = LoadState.Loading) }
        viewModelScope.launch {
            val session = _state.value.session
            if (session != null && !session.isOfflineLocal) {
                try {
                    val remote = api.fetchGyms(query)
                    _state.update { it.copy(gymsState = LoadState.Success(remote)) }
                    return@launch
                } catch (_: ForgeUnauthorizedException) {
                    return@launch
                } catch (_: Exception) {
                    // Fall back to verified local Chennai directory CSV
                }
            }
            if (bundledGymsCache.isEmpty()) {
                bundledGymsCache = storage.loadBundledGyms(350)
            }
            val q = query.trim().lowercase()
            val filtered = bundledGymsCache.filter { g ->
                q.isEmpty() ||
                    g.name.lowercase().contains(q) ||
                    g.locality.lowercase().contains(q) ||
                    g.pinCode.contains(q) ||
                    g.zone.lowercase().contains(q)
            }
            _state.update { it.copy(gymsState = LoadState.Success(filtered)) }
        }
    }

    // --- Settings ---
    fun setWeightUnit(unit: String) {
        viewModelScope.launch {
            storage.saveWeightUnit(unit)
            val bwUnit = if (unit == "IMPERIAL") BodyWeightUnit.LB else BodyWeightUnit.KG
            nutriRepo.updateConfig { it.copy(bodyWeightUnit = bwUnit) }
            _state.update { it.copy(weightUnit = unit) }
            val session = _state.value.session
            if (session != null && !session.isOfflineLocal) {
                runCatching { api.updateMe(preferredUnits = unit) }
            }
        }
    }

    fun setThemeMode(mode: AppThemeMode) {
        viewModelScope.launch {
            nutriRepo.updateConfig { it.copy(themeMode = mode) }
            _state.update { it.copy(themeMode = mode) }
            val session = _state.value.session
            if (session != null && !session.isOfflineLocal) {
                runCatching { api.updateMe(preferredTheme = mode.name) }
            }
        }
    }

    fun setHidePhoneNumber(hide: Boolean) {
        val current = _state.value.session ?: return
        val updatedSession = current.copy(hidePhoneNumber = hide)
        _state.update { it.copy(session = updatedSession) }
        viewModelScope.launch {
            val token = accessToken
            if (token != null) {
                storage.saveAuth(updatedSession, token, persistSession = true)
            }
            if (!current.isOfflineLocal) {
                runCatching { api.updateMe(hidePhoneNumber = hide) }
                    .onSuccess { synced ->
                        _state.update { it.copy(session = synced, syncStatus = "Privacy setting synced") }
                    }
                    .onFailure {
                        _state.update { it.copy(syncStatus = "Privacy setting saved locally (pending server sync)") }
                    }
            }
        }
    }

    fun updateProfileMetrics(name: String, weightKg: Double, heightCm: Double, goal: WeightGoal, pal: PalCategory) {
        val current = _state.value.nutriProfile ?: defaultNutritionProfile()
        val cleanWeight = weightKg.coerceIn(30.0, 250.0)
        val cleanHeight = heightCm.coerceIn(100.0, 240.0)
        val updatedProfile = current.copy(
            name = name.trim().ifBlank { current.name },
            weightKg = cleanWeight,
            heightCm = cleanHeight,
            goal = goal,
            pal = pal
        )
        viewModelScope.launch {
            nutriRepo.saveProfile(updatedProfile)
            val session = _state.value.session
            if (session != null && !session.isOfflineLocal) {
                val breakdown = CalorieGoalCalc.computeBreakdown(
                    user = updatedProfile,
                    activityBurnedKcal = 0.0,
                    userOffsetKcal = _state.value.nutriConfig.kcalAdjustment,
                    carbsPct = _state.value.nutriConfig.carbsPct,
                    fatPct = _state.value.nutriConfig.fatPct,
                    proteinPct = _state.value.nutriConfig.proteinPct
                )
                runCatching {
                    api.updateMe(
                        name = updatedProfile.name,
                        onboarding = _state.value.onboardingProfile.copy(
                            heightCm = cleanHeight,
                            weightKg = cleanWeight
                        )
                    )
                    api.updateNutritionTargets(
                        ForgeNutritionTargets(
                            dailyCalories = breakdown.totalGoalKcal.toInt().coerceIn(800, 10000),
                            proteinGrams = breakdown.proteinGoalG.toInt().coerceIn(20, 600),
                            carbsGrams = breakdown.carbsGoalG.toInt().coerceIn(0, 1200),
                            fatsGrams = breakdown.fatGoalG.toInt().coerceIn(10, 400),
                            isDefaultFallback = false
                        )
                    )
                }.onSuccess { savedTargets ->
                    _state.update { it.copy(nutritionTargets = savedTargets) }
                }
            }
        }
    }

    fun dismissOnboardingPrompt() {
        _state.update { it.copy(showOnboardingPrompt = false) }
    }

    fun reopenOnboarding() {
        _state.update { it.copy(showOnboardingPrompt = true) }
    }

    fun saveOnboarding(
        profile: ForgeOnboardingProfile,
        preferredUnits: String = _state.value.weightUnit
    ) {
        val session = _state.value.session ?: return
        val completedProfile = profile.copy(completed = true)
        val normalizedUnits = if (preferredUnits.equals("IMPERIAL", ignoreCase = true)) "IMPERIAL" else "METRIC"
        viewModelScope.launch {
            storage.saveOnboarding(session.userId, completedProfile)
            storage.saveWeightUnit(normalizedUnits)
            val bwUnit = if (normalizedUnits == "IMPERIAL") BodyWeightUnit.LB else BodyWeightUnit.KG
            nutriRepo.updateConfig { it.copy(bodyWeightUnit = bwUnit) }
            val currentNutri = _state.value.nutriProfile ?: defaultNutritionProfile()
            val mappedGoal = when (ForgeOnboardingGoal.fromRaw(completedProfile.goal)) {
                ForgeOnboardingGoal.FAT_LOSS -> WeightGoal.LOSE_WEIGHT
                ForgeOnboardingGoal.MUSCLE_BUILDING, ForgeOnboardingGoal.STRENGTH -> WeightGoal.GAIN_WEIGHT
                ForgeOnboardingGoal.ENDURANCE -> WeightGoal.MAINTAIN_WEIGHT
            }
            val parsedEpoch = runCatching { LocalDate.parse(completedProfile.birthdayIso).toEpochDay() }
                .getOrDefault(currentNutri.birthdayEpochDay)
            val updatedNutri = currentNutri.copy(
                heightCm = completedProfile.heightCm.coerceIn(100.0, 240.0),
                weightKg = completedProfile.weightKg.coerceIn(30.0, 250.0),
                goal = mappedGoal,
                birthdayEpochDay = parsedEpoch
            )
            nutriRepo.saveProfile(updatedNutri)

            val updatedSession = session.copy(
                preferredUnits = normalizedUnits,
                artworkAvatarId = completedProfile.artworkAvatarId,
                onboardingCompleted = true
            )
            _state.update {
                it.copy(
                    session = updatedSession,
                    weightUnit = normalizedUnits,
                    onboardingProfile = completedProfile,
                    showOnboardingPrompt = false
                )
            }
            if (!session.isOfflineLocal) {
                runCatching {
                    val syncedSession = api.updateMe(
                        preferredUnits = normalizedUnits,
                        onboarding = completedProfile,
                        onboardingCompleted = true
                    )
                    _state.update { it.copy(session = syncedSession, syncStatus = "Profile & avatar synced") }
                }
            }
        }
    }

    fun quickUpdateBodyWeight(weightKg: Double) {
        val cleanWeight = weightKg.coerceIn(25.0, 350.0)
        val current = _state.value.nutriProfile ?: defaultNutritionProfile()
        val updatedOnboarding = _state.value.onboardingProfile.copy(weightKg = cleanWeight)
        viewModelScope.launch {
            nutriRepo.saveProfile(current.copy(weightKg = cleanWeight))
            val session = _state.value.session
            if (session != null) {
                storage.saveOnboarding(session.userId, updatedOnboarding)
            }
            _state.update { it.copy(onboardingProfile = updatedOnboarding) }
            if (session != null && !session.isOfflineLocal) {
                runCatching { api.updateMe(onboarding = updatedOnboarding) }
            }
        }
    }

    suspend fun requestEmailOtpRecovery(email: String): Result<String> {
        val cleaned = email.trim().lowercase()
        if (!cleaned.contains("@") || !cleaned.contains(".")) {
            return Result.failure(IllegalArgumentException("Enter a valid email address."))
        }
        return runCatching { api.requestEmailOtp(cleaned) }
    }

    suspend fun verifyEmailOtpLogin(email: String, code: String): Result<String> {
        val cleanedEmail = email.trim().lowercase()
        val cleanedCode = code.trim()
        if (cleanedCode.length < 4) {
            return Result.failure(IllegalArgumentException("Enter the verification code sent to your email."))
        }
        return runCatching {
            val (session, token) = api.verifyEmailOtp(cleanedEmail, cleanedCode)
            accessToken = token
            storage.saveAuth(session, token, persistSession = true)
            ensureNutritionProfile(session.name)
            _state.update {
                it.copy(
                    session = session,
                    authSubmitting = false,
                    authError = null,
                    authRoutingState = AuthRoutingState.ResolvingIdentity,
                    weightUnit = session.preferredUnits,
                    syncStatus = "Recovered session via Email OTP"
                )
            }
            resolvePortalAndRoute(session)
            "Signed in as ${session.name}."
        }
    }

    suspend fun scanBarcode(barcode: String): Result<NutritionScanCandidate> {
        val session = _state.value.session
        if (session == null || session.isOfflineLocal) {
            return Result.failure(IllegalStateException("Connect to the FORGE server to run live barcode lookups."))
        }
        return runCatching { api.scanBarcode(barcode) }
    }

    suspend fun scanNutritionImageUri(
        mode: String,
        uri: Uri,
        hint: String? = null
    ): Result<NutritionScanCandidate> {
        val session = _state.value.session
        if (session == null || session.isOfflineLocal) {
            return Result.failure(IllegalStateException("Connect to the FORGE server to use Gemini food scanning."))
        }
        return runCatching {
            val (encoded, mimeType) = withContext(Dispatchers.IO) {
                val resolver = app.contentResolver
                val detected = resolver.getType(uri)?.lowercase()?.takeIf {
                    it in setOf("image/jpeg", "image/png", "image/webp")
                } ?: "image/jpeg"
                val bytes = resolver.openInputStream(uri)?.use { it.readBytes() }
                    ?: throw ForgeApiException(0, "Unable to read selected photo.")
                if (bytes.isEmpty() || bytes.size > 4 * 1024 * 1024) {
                    throw ForgeApiException(400, "Selected photo must be under 4 MB for Vision scanning.")
                }
                Base64.encodeToString(bytes, Base64.NO_WRAP) to detected
            }
            api.scanNutritionImage(mode = mode, mimeType = mimeType, imageBase64 = encoded, hint = hint)
        }
    }

    suspend fun askNutritionAssistant(question: String): Result<NutritionAssistantResponse> {
        val session = _state.value.session
        if (session == null || session.isOfflineLocal) {
            return Result.failure(IllegalStateException("Connect to the FORGE server to ask the Nutrition Assistant."))
        }
        return runCatching { api.askNutritionAssistant(question) }
    }

    // --- Server-Verified Multi-Role Workspaces (Client, Trainer, Owner) ---
    fun selectWorkspace(mode: ForgeWorkspaceMode) {
        _state.update { it.copy(selectedWorkspace = mode, workspaceActionMessage = null) }
    }

    fun refreshIntegrationDiagnostics() {
        viewModelScope.launch {
            val clerk = runCatching { workspaceApi.fetchClerkStatus() }.getOrNull()
            val media = runCatching { workspaceApi.fetchMediaStatus() }.getOrNull()
            _state.update {
                it.copy(
                    clerkBackendStatus = clerk,
                    cloudinaryBackendStatus = media
                )
            }
        }
    }

    fun refreshWorkspacesAndIntegrations() {
        val session = _state.value.session
        viewModelScope.launch {
            val clerk = runCatching { workspaceApi.fetchClerkStatus() }.getOrNull()
            val media = runCatching { workspaceApi.fetchMediaStatus() }.getOrNull()
            _state.update {
                it.copy(
                    clerkBackendStatus = clerk,
                    cloudinaryBackendStatus = media
                )
            }
            if (session == null || session.isOfflineLocal) {
                _state.update {
                    it.copy(
                        memberPortalStatus = WorkspaceAccessStatus.Offline("Connect to FORGE server to verify memberships."),
                        trainerWorkspaceStatus = WorkspaceAccessStatus.Offline("Connect to FORGE server to verify Trainer Space."),
                        ownerWorkspaceStatus = WorkspaceAccessStatus.Offline("Connect to FORGE server to verify Owner RBAC.")
                    )
                }
                return@launch
            }

            _state.update {
                it.copy(
                    memberPortalStatus = WorkspaceAccessStatus.Loading,
                    trainerWorkspaceStatus = WorkspaceAccessStatus.Loading,
                    ownerWorkspaceStatus = WorkspaceAccessStatus.Loading
                )
            }

            // 1. Client Membership Portal (self-scoped JWT) + Assigned Coaches (Phase 2)
            try {
                val overview = workspaceApi.fetchMemberPortalOverview()
                val card = if (overview.linked) {
                    runCatching { workspaceApi.fetchMemberDigitalCard() }.getOrNull()
                } else null
                val coaches = runCatching { workspaceApi.fetchMemberCoaches() }.getOrNull().orEmpty()
                _state.update {
                    it.copy(
                        memberPortalStatus = WorkspaceAccessStatus.Verified,
                        memberPortalOverview = overview,
                        memberDigitalCard = card,
                        memberCoaches = coaches
                    )
                }
            } catch (_: ForgeUnauthorizedException) {
                return@launch
            } catch (e: ForgeApiException) {
                val status = if (e.isNetworkError || e.statusCode == 0) {
                    WorkspaceAccessStatus.Offline(e.message)
                } else {
                    WorkspaceAccessStatus.ServerDenied(e.statusCode, e.message)
                }
                _state.update {
                    it.copy(
                        memberPortalStatus = status,
                        memberPortalOverview = null,
                        memberDigitalCard = null,
                        memberCoaches = emptyList()
                    )
                }
            }

            // 2. Trainer Space (server-verified role + Phase 2 guard)
            try {
                val roster = workspaceApi.fetchTrainerRoster()
                val dash = runCatching { workspaceApi.fetchTrainerDashboard() }.getOrNull()
                _state.update {
                    it.copy(
                        trainerWorkspaceStatus = WorkspaceAccessStatus.Verified,
                        trainerRoster = roster,
                        trainerDashboard = dash
                    )
                }
            } catch (_: ForgeUnauthorizedException) {
                return@launch
            } catch (e: ForgeApiException) {
                val status = if (e.isNetworkError || e.statusCode == 0) {
                    WorkspaceAccessStatus.Offline(e.message)
                } else {
                    WorkspaceAccessStatus.ServerDenied(e.statusCode, e.message)
                }
                _state.update { it.copy(trainerWorkspaceStatus = status, trainerRoster = emptyList(), trainerDashboard = null) }
            }

            // 3. Owner Console (server-verified OrgMembership + OwnerConsoleOnly guard)
            try {
                val contexts = workspaceApi.fetchOwnerContext()
                if (contexts.isEmpty()) {
                    _state.update {
                        it.copy(
                            ownerWorkspaceStatus = WorkspaceAccessStatus.ServerDenied(
                                403,
                                "No active Organization RBAC membership assigned to this account."
                            ),
                            ownerContexts = emptyList(),
                            ownerOverview = null
                        )
                    }
                } else {
                    val chosenOrg = contexts.firstOrNull { it.orgId == _state.value.selectedOwnerOrgId }
                        ?: contexts.first()
                    val overview = runCatching {
                        workspaceApi.fetchOwnerOverview(chosenOrg.orgId, _state.value.selectedOwnerBranchId)
                    }.getOrNull()
                    val invSnap = runCatching {
                        workspaceApi.fetchOwnerInventorySnapshot(chosenOrg.orgId, _state.value.selectedOwnerBranchId)
                    }.getOrNull()
                    val biSnap = runCatching {
                        workspaceApi.fetchOwnerBiSnapshot(chosenOrg.orgId, _state.value.selectedOwnerBranchId, 30)
                    }.getOrNull()
                    val hrmsSnap = runCatching {
                        workspaceApi.fetchOwnerHrmsSnapshot(chosenOrg.orgId, _state.value.selectedOwnerBranchId)
                    }.getOrNull()
                    _state.update {
                        it.copy(
                            ownerWorkspaceStatus = WorkspaceAccessStatus.Verified,
                            ownerContexts = contexts,
                            selectedOwnerOrgId = chosenOrg.orgId,
                            ownerOverview = overview,
                            ownerInventorySnapshot = invSnap,
                            ownerBiSnapshot = biSnap,
                            ownerHrmsSnapshot = hrmsSnap
                        )
                    }
                }
            } catch (_: ForgeUnauthorizedException) {
                return@launch
            } catch (e: ForgeApiException) {
                val status = if (e.isNetworkError || e.statusCode == 0) {
                    WorkspaceAccessStatus.Offline(e.message)
                } else {
                    WorkspaceAccessStatus.ServerDenied(e.statusCode, e.message)
                }
                _state.update {
                    it.copy(
                        ownerWorkspaceStatus = status,
                        ownerContexts = emptyList(),
                        ownerOverview = null,
                        ownerInventorySnapshot = null
                    )
                }
            }

            // 4. User's registered Cloudinary media assets & Space unread badge count
            runCatching { workspaceApi.fetchMyMediaAssets() }.onSuccess { assets ->
                _state.update { it.copy(myMediaAssets = assets) }
            }
            runCatching { workspaceApi.fetchSpaceUnreadCount() }.onSuccess { unread ->
                _state.update { it.copy(unreadSpaceMessagesCount = unread) }
            }

            val autoPeer = _state.value.selectedSpacePeerId
                ?: _state.value.memberCoaches.firstOrNull()?.trainerId
                ?: _state.value.trainerRoster.firstOrNull()?.clientId
            if (!autoPeer.isNullOrBlank()) {
                selectTrainerPeer(autoPeer)
            }
            ensureSpaceRealtime()
        }
    }

    // --- M4 Exercise Favorites, Indian Nutrition Hub & On-Device Pose Coach ---
    fun toggleFavoriteExercise(exerciseId: String) {
        val session = _state.value.session ?: return
        val current = _state.value.favoriteExerciseIds
        val updated = if (exerciseId in current) current - exerciseId else current + exerciseId
        _state.update { it.copy(favoriteExerciseIds = updated) }
        viewModelScope.launch { storage.saveFavoriteExercises(session.userId, updated) }
    }

    fun addCustomFood(item: CustomFoodItem) {
        val session = _state.value.session ?: return
        val updated = listOf(item) + _state.value.customFoods.filterNot { it.id == item.id }
        _state.update { it.copy(customFoods = updated) }
        viewModelScope.launch { storage.saveCustomFoods(session.userId, updated) }
    }

    fun deleteCustomFood(id: String) {
        val session = _state.value.session ?: return
        val updated = _state.value.customFoods.filterNot { it.id == id }
        _state.update { it.copy(customFoods = updated) }
        viewModelScope.launch { storage.saveCustomFoods(session.userId, updated) }
    }

    fun addMealPlanSlot(entry: WeeklyMealPlanEntry) {
        val session = _state.value.session ?: return
        val updated = _state.value.weeklyMealPlan
            .filterNot { it.dayOfWeek == entry.dayOfWeek && it.mealType == entry.mealType } + entry
        _state.update { it.copy(weeklyMealPlan = updated) }
        viewModelScope.launch { storage.saveMealPlan(session.userId, updated) }
    }

    fun removeMealPlanSlot(entry: WeeklyMealPlanEntry) {
        val session = _state.value.session ?: return
        val updated = _state.value.weeklyMealPlan.filterNot {
            it.dayOfWeek == entry.dayOfWeek && it.mealType == entry.mealType && it.recipeId == entry.recipeId
        }
        _state.update { it.copy(weeklyMealPlan = updated) }
        viewModelScope.launch { storage.saveMealPlan(session.userId, updated) }
    }

    fun applyIndianDayTemplate(day: String, recipeIds: List<String>) {
        val session = _state.value.session ?: return
        val slots = listOf("Breakfast", "Lunch", "Snack", "Dinner")
        val newEntries = recipeIds.mapIndexedNotNull { idx, recipeId ->
            val recipe = ForgeNutritionHubCatalog.curatedIndianRecipes.firstOrNull { it.id == recipeId }
                ?: return@mapIndexedNotNull null
            WeeklyMealPlanEntry(
                dayOfWeek = day,
                mealType = slots.getOrElse(idx) { "Snack" },
                recipeId = recipe.id,
                recipeTitle = recipe.title,
                servings = 1.0
            )
        }
        val retained = _state.value.weeklyMealPlan.filterNot { it.dayOfWeek == day }
        val updated = retained + newEntries
        _state.update { it.copy(weeklyMealPlan = updated) }
        viewModelScope.launch { storage.saveMealPlan(session.userId, updated) }
    }

    fun toggleGroceryChecked(key: String) {
        val session = _state.value.session ?: return
        val current = _state.value.checkedGroceryKeys
        val updated = if (key in current) current - key else current + key
        _state.update { it.copy(checkedGroceryKeys = updated) }
        viewModelScope.launch { storage.saveCheckedGroceries(session.userId, updated) }
    }

    fun savePoseCoachSession(summary: PoseSessionSummary) {
        val session = _state.value.session ?: return
        if (session.isOfflineLocal) {
            _state.update {
                it.copy(
                    syncStatus = "Pose set recorded locally (${summary.exerciseName}: ${summary.totalReps} reps · score ${summary.avgFormScore}%)"
                )
            }
            return
        }
        viewModelScope.launch {
            val tempoJson = JSONObject()
                .put("avgEccentricMs", summary.avgEccentricMs)
                .put("avgConcentricMs", summary.avgConcentricMs)
                .put("shallowAttempts", summary.shallowAttempts)
                .toString()
            val faultsJson = JSONArray(summary.faults).toString()
            runCatching {
                workspaceApi.saveFormCoachSession(
                    exerciseName = summary.exerciseName,
                    totalReps = summary.totalReps,
                    avgFormScore = summary.avgFormScore,
                    source = summary.source,
                    avgConfidence = summary.avgConfidence,
                    tempoSummaryJson = tempoJson,
                    faultsJson = faultsJson
                )
            }.onSuccess {
                _state.update {
                    it.copy(
                        syncStatus = "Pose session saved to server (${summary.exerciseName}: ${summary.totalReps} reps)"
                    )
                }
            }.onFailure { err ->
                _state.update {
                    it.copy(
                        syncStatus = "Pose session captured locally (server sync pending: ${err.message ?: "offline"})"
                    )
                }
            }
        }
    }

    fun acceptMemberInvitation(token: String) {
        val cleaned = token.trim()
        if (cleaned.length < 6) {
            _state.update { it.copy(workspaceActionMessage = "Enter the full gym invitation token.") }
            return
        }
        viewModelScope.launch {
            try {
                val msg = workspaceApi.acceptMemberInvitation(cleaned)
                _state.update { it.copy(workspaceActionMessage = msg) }
                refreshWorkspacesAndIntegrations()
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = e.message) }
            }
        }
    }

    private fun ensureSpaceRealtime() {
        val session = _state.value.session
        val token = accessToken?.trim()
        if (session == null || session.isOfflineLocal || token.isNullOrBlank()) {
            spaceWebSocket?.close(1000, "No active session")
            spaceWebSocket = null
            spaceWebSocketToken = null
            _state.update { it.copy(spaceSocketConnected = false) }
            return
        }
        if (spaceWebSocket != null && spaceWebSocketToken == token) return
        spaceWebSocket?.close(1000, "Reconnect")
        spaceWebSocketToken = token
        spaceWebSocket = workspaceApi.openSpaceWebSocket(
            onConnectedChange = { connected ->
                _state.update { it.copy(spaceSocketConnected = connected) }
            },
            onSpaceEvent = {
                val peer = _state.value.selectedSpacePeerId
                if (!peer.isNullOrBlank()) {
                    selectTrainerPeer(peer)
                }
            }
        )
    }

    fun selectTrainerPeer(peerId: String) {
        val peerChanged = _state.value.selectedSpacePeerId != peerId
        _state.update {
            it.copy(
                selectedSpacePeerId = peerId,
                spaceMessages = if (peerChanged) emptyList() else it.spaceMessages
            )
        }
        viewModelScope.launch {
            try {
                val msgs = workspaceApi.fetchSpaceMessages(peerId)
                val myUserId = _state.value.session?.userId
                val updatedMsgs = if (myUserId != null) {
                    msgs.map { msg ->
                        if (msg.receiverId == myUserId && msg.readAt == null) {
                            runCatching { workspaceApi.markSpaceMessageRead(msg.id) }.getOrElse { msg }
                        } else msg
                    }
                } else msgs
                val unread = runCatching { workspaceApi.fetchSpaceUnreadCount() }.getOrNull()
                _state.update {
                    it.copy(
                        spaceMessages = updatedMsgs,
                        unreadSpaceMessagesCount = unread ?: it.unreadSpaceMessagesCount
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = e.message) }
            }
        }
    }

    fun sendSpaceMessage(peerId: String, body: String, type: String = "TEXT") {
        sendRichSpaceMessage(peerId, body, type, null)
    }

    fun sendRichSpaceMessage(
        peerId: String,
        body: String,
        type: String = "TEXT",
        metadataJson: String? = null,
        replyToMessageId: String? = null
    ) {
        if (body.isBlank()) return
        val cleaned = body.trim()
        val inferredReplyId = replyToMessageId ?: runCatching {
            metadataJson?.takeIf { it.isNotBlank() }?.let { JSONObject(it).optString("replyToId").takeIf(String::isNotBlank) }
        }.getOrNull()
        viewModelScope.launch {
            try {
                val sent = workspaceApi.sendSpaceMessage(peerId, cleaned, type, metadataJson, inferredReplyId)
                _state.update {
                    it.copy(
                        spaceMessages = (it.spaceMessages + sent).distinctBy { m -> m.id },
                        workspaceActionMessage = null,
                        lastFailedSpaceMessage = null
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update {
                    it.copy(
                        workspaceActionMessage = e.message,
                        lastFailedSpaceMessage = Triple(peerId, cleaned, type)
                    )
                }
            }
        }
    }

    fun reactToSpaceMessage(messageId: String, emoji: String) {
        viewModelScope.launch {
            try {
                val updated = workspaceApi.toggleSpaceReaction(messageId, emoji)
                _state.update { cur ->
                    cur.copy(
                        spaceMessages = cur.spaceMessages.map { m -> if (m.id == updated.id) updated else m }
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = e.message) }
            }
        }
    }

    fun searchSpaceMessages(peerId: String, query: String) {
        viewModelScope.launch {
            try {
                val found = workspaceApi.fetchSpaceMessages(peerId, query.ifBlank { null })
                _state.update { it.copy(spaceMessages = found, workspaceActionMessage = null) }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = e.message) }
            }
        }
    }

    fun uploadSpaceAttachmentUri(uri: android.net.Uri, peerId: String, kind: String) {
        viewModelScope.launch {
            try {
                val resolver = getApplication<Application>().contentResolver
                val mime = resolver.getType(uri) ?: when (kind) {
                    "DOCUMENT" -> "application/pdf"
                    "VOICE_NOTE" -> "audio/m4a"
                    else -> "image/jpeg"
                }
                val bytes = resolver.openInputStream(uri)?.use { it.readBytes() }
                    ?: throw ForgeApiException(400, "Unable to read selected file.")
                val ext = when {
                    mime.contains("pdf") -> "pdf"
                    mime.contains("png") -> "png"
                    mime.contains("webp") -> "webp"
                    mime.contains("audio") -> "m4a"
                    else -> "jpg"
                }
                val filename = "coaching-${System.currentTimeMillis()}.$ext"
                val sent = workspaceApi.uploadSpaceAttachment(peerId, kind, filename, mime, bytes)
                _state.update {
                    it.copy(
                        spaceMessages = (it.spaceMessages + sent).distinctBy { m -> m.id },
                        workspaceActionMessage = "Shared ${kind.lowercase().replace('_', ' ')} securely."
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = e.message) }
            }
        }
    }

    fun uploadSpaceVoiceNote(peerId: String, bytes: ByteArray, durationSec: Int) {
        viewModelScope.launch {
            try {
                val sent = workspaceApi.uploadSpaceAttachment(
                    receiverId = peerId,
                    kind = "VOICE_NOTE",
                    filename = "voice-${System.currentTimeMillis()}.m4a",
                    mimeType = "audio/m4a",
                    bytes = bytes,
                    durationSec = durationSec.coerceAtLeast(1)
                )
                _state.update {
                    it.copy(
                        spaceMessages = (it.spaceMessages + sent).distinctBy { m -> m.id },
                        workspaceActionMessage = "Voice note sent (${durationSec}s)."
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = e.message) }
            }
        }
    }

    fun shareAuthorizedFoodDiarySummary(peerId: String, note: String) {
        val dateIso = _state.value.selectedDate.toString()
        viewModelScope.launch {
            try {
                val sent = workspaceApi.shareFoodDiarySummary(
                    receiverId = peerId,
                    loggedDate = dateIso,
                    note = note.trim().ifBlank { null }
                )
                _state.update {
                    it.copy(
                        spaceMessages = (it.spaceMessages + sent).distinctBy { m -> m.id },
                        workspaceActionMessage = "Authorized food diary summary shared for $dateIso."
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = "Food diary share failed: ${e.message}") }
            }
        }
    }

    fun allocateTrainerPlan(clientId: String, planTitle: String, notes: String) {
        if (planTitle.isBlank()) {
            _state.update { it.copy(workspaceActionMessage = "Enter a workout plan title before assigning.") }
            return
        }
        viewModelScope.launch {
            try {
                val msg = workspaceApi.allocateTrainerWorkoutPlan(clientId, planTitle, notes)
                _state.update { it.copy(workspaceActionMessage = msg) }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = e.message) }
            }
        }
    }

    fun selectOwnerScope(orgId: String, branchId: String?) {
        _state.update { it.copy(selectedOwnerOrgId = orgId, selectedOwnerBranchId = branchId) }
        viewModelScope.launch {
            try {
                val overview = workspaceApi.fetchOwnerOverview(orgId, branchId)
                val invSnap = runCatching { workspaceApi.fetchOwnerInventorySnapshot(orgId, branchId) }.getOrNull()
                val biSnap = runCatching { workspaceApi.fetchOwnerBiSnapshot(orgId, branchId, 30) }.getOrNull()
                val hrmsSnap = runCatching { workspaceApi.fetchOwnerHrmsSnapshot(orgId, branchId) }.getOrNull()
                _state.update {
                    it.copy(
                        ownerOverview = overview,
                        ownerInventorySnapshot = invSnap,
                        ownerBiSnapshot = biSnap,
                        ownerHrmsSnapshot = hrmsSnap,
                        workspaceActionMessage = null
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = e.message) }
            }
        }
    }

    // --- M5 Trainer Structured Program, Nutrition Targets, Appointments & AI Draft ---
    fun createTrainerStructuredProgram(clientId: String, title: String, category: String, notes: String) {
        viewModelScope.launch {
            try {
                val defaultEx = listOf(
                    Triple("Incline Dumbbell Press", 3, 10),
                    Triple("Seated Cable Row", 3, 10),
                    Triple("Dumbbell Goblet Squat", 3, 10)
                )
                val msg = workspaceApi.createTrainerStructuredProgram(clientId, title, category, notes, defaultEx)
                _state.update { it.copy(workspaceActionMessage = msg, trainerAiDraft = null) }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = e.message) }
            }
        }
    }

    fun assignTrainerNutritionTargets(
        clientId: String,
        kcal: Int,
        protein: Int,
        carbs: Int,
        fat: Int,
        waterMl: Int,
        note: String
    ) {
        viewModelScope.launch {
            try {
                val msg = workspaceApi.assignTrainerNutritionTargets(clientId, kcal, protein, carbs, fat, waterMl, note)
                _state.update { it.copy(workspaceActionMessage = msg) }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = e.message) }
            }
        }
    }

    fun draftTrainerProgramWithAi(clientId: String, goal: String, daysPerWeek: Int, equipment: String) {
        viewModelScope.launch {
            try {
                val draft = workspaceApi.draftTrainerProgramWithAi(clientId, goal, daysPerWeek, equipment, null)
                _state.update {
                    it.copy(
                        trainerAiDraft = draft,
                        workspaceActionMessage = "AI Co-Pilot draft ready for your review — approve before assigning."
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = "AI draft unavailable: ${e.message}") }
            }
        }
    }

    fun updateTrainerAppointmentStatus(appointmentId: String, status: String) {
        viewModelScope.launch {
            try {
                val msg = workspaceApi.updateTrainerAppointmentStatus(appointmentId, status)
                val dash = runCatching { workspaceApi.fetchTrainerDashboard() }.getOrNull()
                _state.update {
                    it.copy(
                        trainerDashboard = dash ?: it.trainerDashboard,
                        workspaceActionMessage = msg
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = e.message) }
            }
        }
    }

    fun askOwnerExecutiveAssistant(orgId: String, branchId: String?, question: String) {
        viewModelScope.launch {
            try {
                val reply = workspaceApi.askOwnerExecutiveAssistant(orgId, branchId, question)
                _state.update { it.copy(ownerAiReply = reply, workspaceActionMessage = null) }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(workspaceActionMessage = "Owner AI unavailable: ${e.message}") }
            }
        }
    }

    // --- M4/M7 Client Multi-Turn Intelligence Assistant (EN / TA) + Custom Exercise & Gym Favorites ---
    suspend fun askClientIntelligence(
        message: String,
        language: String,
        history: List<Pair<String, String>>
    ): Result<ClientIntelligenceReply> {
        val session = _state.value.session
        val todayKcal = _state.value.selectedDayIntakes.sumOf { it.totalKcal }.toInt()
        val todayProtein = _state.value.selectedDayIntakes.sumOf { it.totalProtein }.toInt()
        val goalKcal = (_state.value.selectedDayBreakdown?.totalGoalKcal ?: 2200.0).toInt()
        val completedWorkouts = _state.value.workouts.count { it.statusEnum == WorkoutStatus.COMPLETED }

        if (session == null || session.isOfflineLocal) {
            val offlineText = if (language == "ta") {
                "ஆஃப்லைன் பதிவு சுருக்கம்: இன்று $todayKcal / $goalKcal kcal மற்றும் ${todayProtein}g புரதம் பதிவு செய்யப்பட்டுள்ளது; மொத்தம் $completedWorkouts பயிற்சிகள் முடிந்துள்ளன. முழு AI ஆலோசனைக்கு FORGE சேவையகத்துடன் இணையவும்."
            } else {
                "Offline Verified Log Summary: Today you logged $todayKcal / $goalKcal kcal and ${todayProtein}g protein across ${_state.value.selectedDayIntakes.size} entries, with $completedWorkouts completed workouts. Connect to the FORGE server for live Gemini coaching."
            }
            return Result.success(
                ClientIntelligenceReply(
                    reply = offlineText,
                    provider = "LOCAL_VERIFIED_FALLBACK",
                    provenance = "VERIFIED_DATA",
                    language = language,
                    disclaimer = "Educational fitness & nutrition guidance only — not medical advice.",
                    suggestedActions = listOf("Log your next meal in Nutrition Hub", "Track progressive overload in Live Runner")
                )
            )
        }
        return runCatching {
            workspaceApi.askClientIntelligenceAssistant(message, language, history)
        }
    }

    fun addCustomExercise(name: String, section: String, muscleGroup: String, analysis: String) {
        val session = _state.value.session ?: return
        val cleaned = name.trim()
        if (cleaned.length < 2) return
        val entry = ExerciseCatalogEntry(
            id = "custom_${UUID.randomUUID().toString().take(8)}",
            name = cleaned,
            section = section,
            muscleGroup = muscleGroup.ifBlank { section },
            primaryMuscles = muscleGroup.ifBlank { section },
            analysis = analysis.ifBlank { "Custom user movement added to local FORGE catalog." },
            mediaType = "Custom",
            source = "USER_CUSTOM"
        )
        val updated = listOf(entry) + _state.value.customExercises
        _state.update { it.copy(customExercises = updated) }
        viewModelScope.launch { storage.saveCustomExercises(session.userId, updated) }
    }

    fun toggleFavoriteGym(gymId: String) {
        val session = _state.value.session ?: return
        val cur = _state.value.favoriteGymIds
        val updated = if (gymId in cur) cur - gymId else cur + gymId
        _state.update { it.copy(favoriteGymIds = updated) }
        viewModelScope.launch { storage.saveFavoriteGyms(session.userId, updated) }
    }

    fun toggleLearnBookmark(articleId: String) {
        val session = _state.value.session ?: return
        val cur = _state.value.learnBookmarkIds
        val updated = if (articleId in cur) cur - articleId else cur + articleId
        _state.update { it.copy(learnBookmarkIds = updated) }
        viewModelScope.launch { storage.saveLearnBookmarks(session.userId, updated) }
    }

    // --- Clerk Authentication Dev-Mode Exchange & Account Linking ---
    fun exchangeClerkToken(clerkTokenInput: String? = null) {
        viewModelScope.launch {
            _state.update { it.copy(authSubmitting = true, authError = null) }
            val token = clerkTokenInput?.trim()?.takeIf { it.isNotBlank() }
                ?: ForgeClerkBridge.currentSessionToken()
            if (token.isNullOrBlank()) {
                _state.update {
                    it.copy(
                        authSubmitting = false,
                        authError = ForgeClerkBridge.statusSummary()
                    )
                }
                return@launch
            }
            try {
                val (session, jwt) = api.exchangeClerkToken(token)
                accessToken = jwt
                storage.saveAuth(session, jwt, persistSession = true)
                ensureNutritionProfile(session.name)
                _state.update {
                    it.copy(
                        session = session,
                        authSubmitting = false,
                        authError = null,
                        authRoutingState = AuthRoutingState.ResolvingIdentity,
                        weightUnit = session.preferredUnits,
                        syncStatus = "Signed in via verified Clerk exchange"
                    )
                }
                resolvePortalAndRoute(session)
            } catch (e: ForgeApiException) {
                _state.update {
                    it.copy(
                        authSubmitting = false,
                        authError = "Clerk sign-in rejected (${e.statusCode}): ${e.message}"
                    )
                }
            }
        }
    }

    fun linkClerkToken(clerkTokenInput: String? = null) {
        viewModelScope.launch {
            val token = clerkTokenInput?.trim()?.takeIf { it.isNotBlank() }
                ?: ForgeClerkBridge.currentSessionToken()
            if (token.isNullOrBlank()) {
                _state.update { it.copy(mediaStatusMessage = ForgeClerkBridge.statusSummary()) }
                return@launch
            }
            try {
                val updated = api.linkClerkToken(token)
                _state.update {
                    it.copy(
                        session = updated,
                        mediaStatusMessage = "Clerk external identity linked to FORGE profile."
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(mediaStatusMessage = "Clerk link rejected: ${e.message}") }
            }
        }
    }

    fun unlinkClerkAccount() {
        viewModelScope.launch {
            try {
                workspaceApi.unlinkClerkAccount()
                _state.update {
                    it.copy(
                        session = it.session?.copy(clerkLinked = false),
                        mediaStatusMessage = "Clerk external identity unlinked."
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update { it.copy(mediaStatusMessage = "Clerk unlink failed: ${e.message}") }
            }
        }
    }

    // --- Cloudinary Dev-Mode Signed Upload via Zero-Permission Android Photo Picker ---
    fun uploadPickedMedia(uri: Uri, category: String = "AVATAR") {
        val session = _state.value.session
        if (session == null || session.isOfflineLocal) {
            _state.update {
                it.copy(mediaStatusMessage = "Sign in to the FORGE backend to upload media via Cloudinary.")
            }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(mediaUploadBusy = true, mediaStatusMessage = "Requesting signed upload parameters...") }
            try {
                val (bytes, mimeType) = withContext(Dispatchers.IO) {
                    val resolver = app.contentResolver
                    val detectedMime = resolver.getType(uri)?.lowercase()?.takeIf {
                        it in setOf("image/jpeg", "image/png", "image/webp", "image/avif")
                    } ?: "image/jpeg"
                    val rawBytes = resolver.openInputStream(uri)?.use { it.readBytes() }
                        ?: throw ForgeApiException(0, "Unable to read selected image.")
                    if (rawBytes.isEmpty() || rawBytes.size > 10 * 1024 * 1024) {
                        throw ForgeApiException(400, "Image must be between 1 byte and 10 MB.")
                    }
                    rawBytes to detectedMime
                }

                val sig = workspaceApi.requestMediaUploadSignature(
                    category = category,
                    resourceType = "image",
                    mimeType = mimeType,
                    sizeBytes = bytes.size,
                    visibility = "PRIVATE",
                    fileNameHint = "${category.lowercase()}.jpg"
                )
                _state.update { it.copy(mediaStatusMessage = "Uploading directly to Cloudinary (${sig.folder})...") }
                val (publicId, secureUrl) = workspaceApi.uploadImageWithSignedParams(
                    params = sig,
                    fileName = "${category.lowercase()}.jpg",
                    mimeType = mimeType,
                    bytes = bytes
                )
                val registered = workspaceApi.registerUploadedMedia(
                    cloudinaryPublicId = publicId,
                    category = category,
                    resourceType = sig.resourceType,
                    deliveryType = sig.deliveryType,
                    visibility = sig.visibility,
                    mimeType = mimeType,
                    bytes = bytes,
                    secureUrl = secureUrl
                )
                val updatedAssets = listOf(registered) + _state.value.myMediaAssets.filterNot { it.id == registered.id }
                _state.update {
                    it.copy(
                        mediaUploadBusy = false,
                        myMediaAssets = updatedAssets,
                        mediaStatusMessage = "Uploaded & registered private ${category.lowercase()} (${registered.cloudinaryPublicId})."
                    )
                }
            } catch (e: ForgeApiException) {
                _state.update {
                    it.copy(
                        mediaUploadBusy = false,
                        mediaStatusMessage = "Upload blocked (${e.statusCode}): ${e.message}"
                    )
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        mediaUploadBusy = false,
                        mediaStatusMessage = "Upload error: ${e.message ?: "unexpected failure"}"
                    )
                }
            }
        }
    }

    override fun onCleared() {
        spaceWebSocket?.close(1000, "ViewModel cleared")
        spaceWebSocket = null
        super.onCleared()
    }
}
