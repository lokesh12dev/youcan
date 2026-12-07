package com.opennutritracker.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.FitnessCenter
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.MenuBook
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Today
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Mail
import androidx.compose.material.icons.rounded.MenuBook
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Today
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.opennutritracker.app.forge.model.AuthPortal
import com.opennutritracker.app.forge.model.AuthRoutingState
import com.opennutritracker.app.forge.model.WorkoutCategory
import com.opennutritracker.app.forge.ui.screens.FindGymOverlay
import com.opennutritracker.app.forge.ui.screens.ForgeAccessRecoveryScreen
import com.opennutritracker.app.forge.ui.screens.ForgeAuthScreen
import com.opennutritracker.app.forge.ui.screens.ForgeCameraPoseCoachScreen
import com.opennutritracker.app.forge.ui.screens.ForgeClientInboxScreen
import com.opennutritracker.app.forge.ui.screens.ForgeClientProfileScreen
import com.opennutritracker.app.forge.ui.screens.ForgeClientTrainHubScreen
import com.opennutritracker.app.forge.ui.screens.ForgeExercisesTab
import com.opennutritracker.app.forge.ui.screens.ForgeHomeScreen
import com.opennutritracker.app.forge.ui.screens.ForgeLearnTab
import com.opennutritracker.app.forge.ui.screens.ForgeLiveWorkoutOverlay
import com.opennutritracker.app.forge.ui.screens.ForgeMultiWorkspacePickerScreen
import com.opennutritracker.app.forge.ui.screens.ForgeNutritionHubScreen
import com.opennutritracker.app.forge.ui.screens.ForgeNutritionScannerAndAssistantOverlay
import com.opennutritracker.app.forge.ui.screens.ForgeOnboardingScreen
import com.opennutritracker.app.forge.ui.screens.ForgeOwnerWebHandoffScreen
import com.opennutritracker.app.forge.ui.screens.ForgeProgressAnalyticsOverlay
import com.opennutritracker.app.forge.ui.screens.ForgeResolvingIdentityScreen
import com.opennutritracker.app.forge.ui.screens.ForgeSettingsTab
import com.opennutritracker.app.forge.ui.screens.ForgeTrainerClientsScreen
import com.opennutritracker.app.forge.ui.screens.ForgeTrainerInboxScreen
import com.opennutritracker.app.forge.ui.screens.ForgeTrainerMoreScreen
import com.opennutritracker.app.forge.ui.screens.ForgeTrainerProgramsScreen
import com.opennutritracker.app.forge.ui.screens.ForgeTrainerTodayScreen
import com.opennutritracker.app.forge.ui.screens.WorkoutCompletionSummaryDialog
import com.opennutritracker.app.forge.ui.screens.WorkoutHistoryOverlay
import com.opennutritracker.app.forge.ui.screens.WorkoutPlansOverlay
import com.opennutritracker.app.forge.ui.theme.ForgeTheme
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.ForgeViewModel
import org.json.JSONObject

enum class ClientTab(
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val testTag: String
) {
    HOME("Home", Icons.Rounded.Home, Icons.Outlined.Home, "nav_home"),
    TRAIN("Train", Icons.Rounded.FitnessCenter, Icons.Outlined.FitnessCenter, "nav_train"),
    LEARN("Learn", Icons.Rounded.MenuBook, Icons.Outlined.MenuBook, "nav_learn"),
    INBOX("Inbox", Icons.Rounded.Mail, Icons.Outlined.MailOutline, "nav_inbox"),
    PROFILE("Profile", Icons.Rounded.Person, Icons.Outlined.Person, "nav_profile")
}

enum class TrainerTab(
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val testTag: String
) {
    TODAY("Today", Icons.Rounded.Today, Icons.Outlined.Today, "trainer_nav_today"),
    CLIENTS("Clients", Icons.Rounded.Groups, Icons.Outlined.Groups, "trainer_nav_clients"),
    PROGRAMS("Programs", Icons.Rounded.FitnessCenter, Icons.Outlined.FitnessCenter, "trainer_nav_programs"),
    INBOX("Inbox", Icons.Rounded.Mail, Icons.Outlined.MailOutline, "trainer_nav_inbox"),
    MORE("More", Icons.Rounded.MoreHoriz, Icons.Outlined.MoreHoriz, "trainer_nav_more")
}

private enum class ForgeOverlay {
    NONE,
    LIVE_RUNNER,
    PLANS,
    HISTORY,
    FIND_GYM,
    ONBOARDING,
    PROGRESS,
    SCANNER_ASSISTANT,
    CAMERA_COACH,
    NUTRITION_HUB
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val vm: ForgeViewModel = viewModel()
            val state by vm.state.collectAsStateWithLifecycle()

            ForgeTheme(themeMode = state.themeMode) {
                when {
                    !state.initialized -> {
                        ForgeResolvingIdentityScreen()
                    }
                    state.authRoutingState is AuthRoutingState.Unauthenticated ||
                        state.authRoutingState is AuthRoutingState.Authenticating ||
                        state.authRoutingState is AuthRoutingState.SessionExpired ||
                        state.session == null -> {
                        ForgeAuthScreen(
                            serverUrl = state.serverUrl,
                            submitting = state.authSubmitting || state.authRoutingState is AuthRoutingState.Authenticating,
                            error = state.authError,
                            onClearError = vm::clearAuthError,
                            onSubmit = vm::submitAuth,
                            onClerkExchange = vm::exchangeClerkToken,
                            onRequestEmailOtp = vm::requestEmailOtpRecovery,
                            onVerifyEmailOtp = vm::verifyEmailOtpLogin,
                            onEnterOfflineMode = vm::enterOfflineLocalMode,
                            onUpdateServerUrl = vm::updateServerUrl,
                            onTestHealth = vm::testServerHealth
                        )
                    }
                    state.authRoutingState is AuthRoutingState.ResolvingIdentity -> {
                        ForgeResolvingIdentityScreen()
                    }
                    state.authRoutingState is AuthRoutingState.OwnerHandoff -> {
                        val routing = state.authRoutingState as AuthRoutingState.OwnerHandoff
                        ForgeOwnerWebHandoffScreen(
                            state = state,
                            routing = routing,
                            onRetryHandoff = vm::launchOwnerWebHandoff,
                            onMarkAutoLaunched = vm::markOwnerHandoffLaunched,
                            onSwitchAccount = vm::logout
                        )
                    }
                    state.authRoutingState is AuthRoutingState.MultiWorkspaceSelection -> {
                        val routing = state.authRoutingState as AuthRoutingState.MultiWorkspaceSelection
                        val ctx = state.portalContext
                        if (ctx != null) {
                            ForgeMultiWorkspacePickerScreen(
                                context = ctx,
                                portals = routing.portals,
                                onSelectPortal = vm::selectAuthorizedPortal,
                                onLogout = vm::logout
                            )
                        } else {
                            ForgeResolvingIdentityScreen()
                        }
                    }
                    state.authRoutingState is AuthRoutingState.VerificationPending -> {
                        val routing = state.authRoutingState as AuthRoutingState.VerificationPending
                        ForgeAccessRecoveryScreen(
                            title = "Portal Verification Pending",
                            reason = routing.reason,
                            isPending = true,
                            onRetry = vm::retryPortalResolution,
                            onLogout = vm::logout
                        )
                    }
                    state.authRoutingState is AuthRoutingState.AccessDenied -> {
                        val routing = state.authRoutingState as AuthRoutingState.AccessDenied
                        ForgeAccessRecoveryScreen(
                            title = "Workspace Access Denied",
                            reason = routing.reason,
                            isPending = false,
                            onRetry = vm::retryPortalResolution,
                            onLogout = vm::logout
                        )
                    }
                    state.authRoutingState is AuthRoutingState.TrainerReady -> {
                        TrainerMainShell(vm = vm)
                    }
                    state.authRoutingState is AuthRoutingState.ClientReady -> {
                        ClientMainShell(vm = vm)
                    }
                }
            }
        }
    }
}

@Composable
private fun TrainerMainShell(vm: ForgeViewModel) {
    val state by vm.state.collectAsStateWithLifecycle()
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    var activeTab by rememberSaveable { mutableStateOf(TrainerTab.TODAY) }
    var showExerciseReference by rememberSaveable { mutableStateOf(false) }

    if (showExerciseReference) {
        BackHandler { showExerciseReference = false }
        Scaffold(
            contentWindowInsets = WindowInsets.statusBars,
            containerColor = cs.background
        ) { pad ->
            Box(Modifier.fillMaxSize().padding(pad)) {
                ForgeExercisesTab(
                    state = state,
                    onLoadExercises = vm::loadExercises,
                    onSubmitFeedback = vm::submitExerciseFeedback,
                    onToggleFavorite = vm::toggleFavoriteExercise,
                    mediaOkHttpClient = vm.mediaHttpClient()
                )
            }
        }
        return
    }

    if (activeTab != TrainerTab.TODAY) {
        BackHandler { activeTab = TrainerTab.TODAY }
    }

    Scaffold(
        contentWindowInsets = WindowInsets.statusBars,
        containerColor = cs.background,
        bottomBar = {
            NavigationBar(
                containerColor = cs.surface,
                windowInsets = WindowInsets.navigationBars
            ) {
                TrainerTab.entries.forEach { tab ->
                    val selected = activeTab == tab
                    NavigationBarItem(
                        selected = selected,
                        onClick = { activeTab = tab },
                        icon = {
                            Icon(
                                imageVector = if (selected) tab.selectedIcon else tab.unselectedIcon,
                                contentDescription = tab.label
                            )
                        },
                        label = { Text(tab.label) },
                        colors = NavigationBarItemDefaults.colors(
                            indicatorColor = forge.lime,
                            selectedIconColor = Color.White,
                            selectedTextColor = cs.onSurface,
                            unselectedIconColor = cs.onSurfaceVariant,
                            unselectedTextColor = cs.onSurfaceVariant
                        ),
                        modifier = Modifier.testTag(tab.testTag)
                    )
                }
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            when (activeTab) {
                TrainerTab.TODAY -> ForgeTrainerTodayScreen(
                    state = state,
                    onOpenClients = { activeTab = TrainerTab.CLIENTS },
                    onOpenPrograms = { activeTab = TrainerTab.PROGRAMS },
                    onOpenInbox = { activeTab = TrainerTab.INBOX },
                    onUpdateAppointmentStatus = vm::updateTrainerAppointmentStatus,
                    onRefresh = vm::refreshWorkspacesAndIntegrations
                )
                TrainerTab.CLIENTS -> ForgeTrainerClientsScreen(
                    state = state,
                    onSelectPeer = vm::selectTrainerPeer,
                    onOpenInboxForClient = { cid ->
                        vm.selectTrainerPeer(cid)
                        activeTab = TrainerTab.INBOX
                    },
                    onOpenProgramsForClient = { cid ->
                        vm.selectTrainerPeer(cid)
                        activeTab = TrainerTab.PROGRAMS
                    }
                )
                TrainerTab.PROGRAMS -> ForgeTrainerProgramsScreen(
                    state = state,
                    onCreateStructuredProgram = vm::createTrainerStructuredProgram,
                    onAssignNutritionTargets = vm::assignTrainerNutritionTargets,
                    onDraftProgramWithAi = vm::draftTrainerProgramWithAi,
                    onShareVideoToChat = { pid, ex ->
                        val meta = JSONObject()
                            .put("kind", "EXERCISE_VIDEO")
                            .put("exerciseId", ex.id)
                            .put("title", ex.name)
                            .put("muscle", ex.muscleGroup.ifBlank { ex.section })
                            .put("hasVideo", ex.hasVerifiedVideo)
                            .toString()
                        vm.sendRichSpaceMessage(
                            pid,
                            "Trainer Program Video Demo: ${ex.name} (${ex.muscleGroup.ifBlank { ex.section }})",
                            "VIDEO_CARD",
                            meta
                        )
                    },
                    mediaOkHttpClient = vm.mediaHttpClient()
                )
                TrainerTab.INBOX -> ForgeTrainerInboxScreen(
                    state = state,
                    onSelectPeer = vm::selectTrainerPeer,
                    onSendRichMessage = { peerId, body, type, meta ->
                        vm.sendRichSpaceMessage(peerId, body, type, meta)
                    },
                    onShareFoodSummary = vm::shareAuthorizedFoodDiarySummary,
                    onUploadCoachingPhoto = { uri, peerId -> vm.uploadSpaceAttachmentUri(uri, peerId, "PHOTO") },
                    onRefresh = vm::refreshWorkspacesAndIntegrations,
                    mediaOkHttpClient = vm.mediaHttpClient(),
                    onReactToMessage = vm::reactToSpaceMessage,
                    onUploadSpaceFile = vm::uploadSpaceAttachmentUri,
                    onSendVoiceNote = vm::uploadSpaceVoiceNote,
                    onSearchMessages = vm::searchSpaceMessages
                )
                TrainerTab.MORE -> ForgeTrainerMoreScreen(
                    state = state,
                    onSwitchToPortal = vm::selectAuthorizedPortal,
                    onOpenExercisesReference = { showExerciseReference = true },
                    onLogout = vm::logout
                )
            }
        }
    }
}

@Composable
private fun ClientMainShell(vm: ForgeViewModel) {
    val state by vm.state.collectAsStateWithLifecycle()
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme

    var activeTab by rememberSaveable { mutableStateOf(ClientTab.HOME) }
    var activeOverlay by rememberSaveable { mutableStateOf(ForgeOverlay.NONE) }

    if (activeTab != ClientTab.HOME && activeOverlay == ForgeOverlay.NONE) {
        BackHandler { activeTab = ClientTab.HOME }
    }

    Scaffold(
        contentWindowInsets = WindowInsets.statusBars,
        containerColor = cs.background,
        bottomBar = {
            NavigationBar(
                containerColor = cs.surface,
                windowInsets = WindowInsets.navigationBars
            ) {
                ClientTab.entries.forEach { tab ->
                    val selected = activeTab == tab
                    NavigationBarItem(
                        selected = selected,
                        onClick = { activeTab = tab },
                        icon = {
                            Icon(
                                imageVector = if (selected) tab.selectedIcon else tab.unselectedIcon,
                                contentDescription = tab.label
                            )
                        },
                        label = { Text(tab.label) },
                        colors = NavigationBarItemDefaults.colors(
                            indicatorColor = forge.lime,
                            selectedIconColor = Color.White,
                            selectedTextColor = cs.onSurface,
                            unselectedIconColor = cs.onSurfaceVariant,
                            unselectedTextColor = cs.onSurfaceVariant
                        ),
                        modifier = Modifier.testTag(tab.testTag)
                    )
                }
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            when (activeTab) {
                ClientTab.HOME -> ForgeHomeScreen(
                    state = state,
                    onSelectDate = vm::selectDate,
                    onShiftWeek = vm::shiftWeek,
                    onJumpToToday = vm::jumpToToday,
                    onStartFreestyle = { title, cat ->
                        vm.startFreestyleWorkout(title, cat)
                        activeOverlay = ForgeOverlay.LIVE_RUNNER
                    },
                    onStartPlan = { plan ->
                        vm.startWorkoutFromPlan(plan)
                        activeOverlay = ForgeOverlay.LIVE_RUNNER
                    },
                    onResumeDraft = { activeOverlay = ForgeOverlay.LIVE_RUNNER },
                    onMarkRestDay = vm::markSelectedDayAsRest,
                    onOpenPlans = { activeOverlay = ForgeOverlay.PLANS },
                    onOpenHistory = { activeOverlay = ForgeOverlay.HISTORY },
                    onOpenFindGym = { activeOverlay = ForgeOverlay.FIND_GYM },
                    onOpenProgress = { activeOverlay = ForgeOverlay.PROGRESS },
                    onOpenScannerAssistant = { activeOverlay = ForgeOverlay.SCANNER_ASSISTANT },
                    onOpenCameraCoach = { activeOverlay = ForgeOverlay.CAMERA_COACH },
                    onOpenNutritionHub = { activeOverlay = ForgeOverlay.NUTRITION_HUB },
                    onOpenCoachingInbox = { activeTab = ClientTab.INBOX },
                    onAddWater = vm::addWater,
                    onSearchCuratedFoods = vm::searchCuratedFoods,
                    onSearchRemoteFoods = vm::searchRemoteFoods,
                    onLogMeal = vm::logMeal,
                    onQuickAddFood = vm::quickAddFood,
                    onDeleteIntake = vm::deleteIntake,
                    mediaOkHttpClient = vm.mediaHttpClient()
                )
                ClientTab.TRAIN -> ForgeClientTrainHubScreen(
                    state = state,
                    onLoadExercises = vm::loadExercises,
                    onSubmitFeedback = vm::submitExerciseFeedback,
                    onToggleFavorite = vm::toggleFavoriteExercise,
                    onAddCustomExercise = vm::addCustomExercise,
                    onAddExerciseToWorkout = { ex ->
                        vm.startOrAppendExerciseWorkout(
                            exerciseName = ex.name,
                            muscleGroup = ex.muscleGroup.ifBlank { ex.section }
                        )
                        activeOverlay = ForgeOverlay.LIVE_RUNNER
                    },
                    onOpenPlans = { activeOverlay = ForgeOverlay.PLANS },
                    onOpenHistory = { activeOverlay = ForgeOverlay.HISTORY },
                    onOpenCameraCoach = { activeOverlay = ForgeOverlay.CAMERA_COACH },
                    onStartWorkout = {
                        if (state.activeDraft != null) {
                            activeOverlay = ForgeOverlay.LIVE_RUNNER
                        } else {
                            vm.startFreestyleWorkout("Strength Session", WorkoutCategory.CUSTOM)
                            activeOverlay = ForgeOverlay.LIVE_RUNNER
                        }
                    },
                    mediaOkHttpClient = vm.mediaHttpClient()
                )
                ClientTab.LEARN -> ForgeLearnTab(
                    state = state,
                    onLoadLearnSection = vm::loadLearnSection,
                    onOpenFindGym = { activeOverlay = ForgeOverlay.FIND_GYM },
                    onToggleLearnBookmark = vm::toggleLearnBookmark,
                    mediaOkHttpClient = vm.mediaHttpClient()
                )
                ClientTab.INBOX -> ForgeClientInboxScreen(
                    state = state,
                    onRefresh = vm::refreshWorkspacesAndIntegrations,
                    onAcceptMemberInvite = vm::acceptMemberInvitation,
                    onSelectCoachPeer = vm::selectTrainerPeer,
                    onSendRichMessage = { peerId, body, type, meta ->
                        vm.sendRichSpaceMessage(peerId, body, type, meta)
                    },
                    onShareFoodSummary = vm::shareAuthorizedFoodDiarySummary,
                    onUploadCoachingPhoto = { uri, peerId -> vm.uploadSpaceAttachmentUri(uri, peerId, "PHOTO") },
                    mediaOkHttpClient = vm.mediaHttpClient(),
                    onReactToMessage = vm::reactToSpaceMessage,
                    onUploadSpaceFile = vm::uploadSpaceAttachmentUri,
                    onSendVoiceNote = vm::uploadSpaceVoiceNote,
                    onSearchMessages = vm::searchSpaceMessages
                )
                ClientTab.PROFILE -> ForgeClientProfileScreen(
                    state = state,
                    onOpenProgress = { activeOverlay = ForgeOverlay.PROGRESS },
                    onOpenHistory = { activeOverlay = ForgeOverlay.HISTORY },
                    onOpenInbox = { activeTab = ClientTab.INBOX },
                    onOpenOnboarding = {
                        vm.reopenOnboarding()
                        activeOverlay = ForgeOverlay.ONBOARDING
                    },
                    onSetWeightUnit = vm::setWeightUnit,
                    onSetThemeMode = vm::setThemeMode,
                    onUpdateMetrics = vm::updateProfileMetrics,
                    onUpdateServerUrl = vm::updateServerUrl,
                    onTestHealth = vm::testServerHealth,
                    onRefreshIntegrations = vm::refreshIntegrationDiagnostics,
                    onUploadMedia = vm::uploadPickedMedia,
                    onLinkClerkToken = vm::linkClerkToken,
                    onUnlinkClerk = vm::unlinkClerkAccount,
                    onSetHidePhoneNumber = vm::setHidePhoneNumber,
                    onDeleteAccount = vm::deleteAccount,
                    onLogout = vm::logout
                )
            }
        }
    }

    when (activeOverlay) {
        ForgeOverlay.LIVE_RUNNER -> {
            val draft = state.activeDraft
            if (draft != null) {
                ForgeLiveWorkoutOverlay(
                    draft = draft,
                    elapsedSec = state.runnerElapsedSec,
                    restRemainingSec = state.restTimerRemainingSec,
                    restTotalSec = state.restTimerTotalSec,
                    isMetric = state.weightUnit == "METRIC",
                    history = state.workouts,
                    exercisesState = state.exercisesState,
                    onCloseOverlay = { activeOverlay = ForgeOverlay.NONE },
                    onAddExercise = vm::addExerciseToDraft,
                    onAddSet = vm::addSetToExercise,
                    onUpdateSet = vm::updateSet,
                    onUpdateNotes = vm::updateDraftNotes,
                    onStartRestTimer = vm::startRestTimer,
                    onAdjustRestTimer = vm::adjustRestTimer,
                    onSkipRestTimer = vm::skipRestTimer,
                    onFinishWorkout = {
                        vm.finishActiveWorkout()
                        activeOverlay = ForgeOverlay.NONE
                    },
                    onDiscardDraft = {
                        vm.discardDraft()
                        activeOverlay = ForgeOverlay.NONE
                    },
                    mediaOkHttpClient = vm.mediaHttpClient()
                )
            } else {
                activeOverlay = ForgeOverlay.NONE
            }
        }
        ForgeOverlay.PLANS -> WorkoutPlansOverlay(
            plans = state.plans,
            onStartPlan = { plan ->
                vm.startWorkoutFromPlan(plan)
                activeOverlay = ForgeOverlay.LIVE_RUNNER
            },
            onCreatePlan = vm::createPlan,
            onClose = { activeOverlay = ForgeOverlay.NONE }
        )
        ForgeOverlay.HISTORY -> WorkoutHistoryOverlay(
            workouts = state.workouts,
            personalRecords = state.personalRecords,
            isMetric = state.weightUnit == "METRIC",
            onDeleteWorkout = vm::deleteWorkout,
            onClose = { activeOverlay = ForgeOverlay.NONE }
        )
        ForgeOverlay.FIND_GYM -> FindGymOverlay(
            gymsState = state.gymsState,
            query = state.gymQuery,
            favoriteGymIds = state.favoriteGymIds,
            onToggleFavoriteGym = vm::toggleFavoriteGym,
            onSearchGyms = vm::loadGyms,
            onClose = { activeOverlay = ForgeOverlay.NONE }
        )
        ForgeOverlay.ONBOARDING -> ForgeOnboardingScreen(
            initialProfile = state.onboardingProfile,
            initialUnits = state.weightUnit,
            isOfflineLocal = state.session?.isOfflineLocal ?: true,
            allowDismiss = true,
            onUploadAvatarPhoto = { uri -> vm.uploadPickedMedia(uri, "AVATAR") },
            onComplete = { profile, units ->
                vm.saveOnboarding(profile, units)
                activeOverlay = ForgeOverlay.NONE
            },
            onSkip = {
                vm.dismissOnboardingPrompt()
                activeOverlay = ForgeOverlay.NONE
            }
        )
        ForgeOverlay.PROGRESS -> ForgeProgressAnalyticsOverlay(
            state = state,
            onQuickUpdateWeight = vm::quickUpdateBodyWeight,
            onClose = { activeOverlay = ForgeOverlay.NONE }
        )
        ForgeOverlay.SCANNER_ASSISTANT -> ForgeNutritionScannerAndAssistantOverlay(
            state = state,
            onScanBarcode = vm::scanBarcode,
            onScanImageUri = vm::scanNutritionImageUri,
            onAskAssistant = vm::askNutritionAssistant,
            onAskClientIntelligence = vm::askClientIntelligence,
            onConfirmAndLogFood = vm::quickAddFood,
            onClose = { activeOverlay = ForgeOverlay.NONE }
        )
        ForgeOverlay.CAMERA_COACH -> ForgeCameraPoseCoachScreen(
            onBack = { activeOverlay = ForgeOverlay.NONE },
            onSavePoseSession = vm::savePoseCoachSession
        )
        ForgeOverlay.NUTRITION_HUB -> ForgeNutritionHubScreen(
            state = state,
            onLogQuickFood = vm::quickAddFood,
            onAddCustomFood = vm::addCustomFood,
            onDeleteCustomFood = vm::deleteCustomFood,
            onAddMealPlanSlot = vm::addMealPlanSlot,
            onRemoveMealPlanSlot = vm::removeMealPlanSlot,
            onApplyDayTemplate = vm::applyIndianDayTemplate,
            onToggleGroceryChecked = vm::toggleGroceryChecked,
            onClose = { activeOverlay = ForgeOverlay.NONE }
        )
        ForgeOverlay.NONE -> {
            if (state.showOnboardingPrompt) {
                ForgeOnboardingScreen(
                    initialProfile = state.onboardingProfile,
                    initialUnits = state.weightUnit,
                    isOfflineLocal = state.session?.isOfflineLocal ?: true,
                    allowDismiss = true,
                    onUploadAvatarPhoto = { uri -> vm.uploadPickedMedia(uri, "AVATAR") },
                    onComplete = { profile, units ->
                        vm.saveOnboarding(profile, units)
                    },
                    onSkip = vm::dismissOnboardingPrompt
                )
            }
        }
    }

    val summary = state.lastCompletedSummary
    if (summary != null) {
        WorkoutCompletionSummaryDialog(
            completed = summary,
            isMetric = state.weightUnit == "METRIC",
            onDismiss = vm::dismissCompletedSummary
        )
    }
}
