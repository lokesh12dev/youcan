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
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.MenuBook
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Mail
import androidx.compose.material.icons.rounded.MenuBook
import androidx.compose.material.icons.rounded.Settings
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
import com.opennutritracker.app.forge.ui.screens.FindGymOverlay
import com.opennutritracker.app.forge.ui.screens.ForgeAuthScreen
import com.opennutritracker.app.forge.ui.screens.ForgeCameraPoseCoachScreen
import com.opennutritracker.app.forge.ui.screens.ForgeExercisesTab
import com.opennutritracker.app.forge.ui.screens.ForgeHomeScreen
import com.opennutritracker.app.forge.ui.screens.ForgeLearnTab
import com.opennutritracker.app.forge.ui.screens.ForgeLiveWorkoutOverlay
import com.opennutritracker.app.forge.ui.screens.ForgeNutritionHubScreen
import com.opennutritracker.app.forge.ui.screens.ForgeNutritionScannerAndAssistantOverlay
import com.opennutritracker.app.forge.ui.screens.ForgeOnboardingScreen
import com.opennutritracker.app.forge.ui.screens.ForgeProgressAnalyticsOverlay
import com.opennutritracker.app.forge.ui.screens.ForgeSettingsTab
import com.opennutritracker.app.forge.ui.screens.ForgeWorkspacesTab
import com.opennutritracker.app.forge.ui.screens.WorkoutCompletionSummaryDialog
import com.opennutritracker.app.forge.ui.screens.WorkoutHistoryOverlay
import com.opennutritracker.app.forge.ui.screens.WorkoutPlansOverlay
import com.opennutritracker.app.forge.ui.theme.ForgeTheme
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.ForgeViewModel

enum class ForgeTab(
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val testTag: String
) {
    HOME("Home", Icons.Rounded.Home, Icons.Outlined.Home, "nav_home"),
    EXERCISES("Exercises", Icons.Rounded.FitnessCenter, Icons.Outlined.FitnessCenter, "nav_exercises"),
    LEARN("Learn", Icons.Rounded.MenuBook, Icons.Outlined.MenuBook, "nav_learn"),
    INBOX("Inbox", Icons.Rounded.Mail, Icons.Outlined.MailOutline, "nav_inbox"),
    SETTINGS("Settings", Icons.Rounded.Settings, Icons.Outlined.Settings, "nav_settings")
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
                        Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                CircularProgressIndicator()
                            }
                        }
                    }
                    state.session == null -> {
                        ForgeAuthScreen(
                            serverUrl = state.serverUrl,
                            submitting = state.authSubmitting,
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
                    else -> {
                        ForgeMainShell(vm = vm)
                    }
                }
            }
        }
    }
}

@Composable
private fun ForgeMainShell(vm: ForgeViewModel) {
    val state by vm.state.collectAsStateWithLifecycle()
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme

    var activeTab by rememberSaveable { mutableStateOf(ForgeTab.HOME) }
    var activeOverlay by rememberSaveable { mutableStateOf(ForgeOverlay.NONE) }

    if (activeTab != ForgeTab.HOME && activeOverlay == ForgeOverlay.NONE) {
        BackHandler { activeTab = ForgeTab.HOME }
    }

    Scaffold(
        contentWindowInsets = WindowInsets.statusBars,
        containerColor = cs.background,
        bottomBar = {
            NavigationBar(
                containerColor = cs.surface,
                windowInsets = WindowInsets.navigationBars
            ) {
                ForgeTab.entries.forEach { tab ->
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
                ForgeTab.HOME -> ForgeHomeScreen(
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
                    onOpenCoachingInbox = { activeTab = ForgeTab.INBOX },
                    onAddWater = vm::addWater,
                    onSearchCuratedFoods = vm::searchCuratedFoods,
                    onSearchRemoteFoods = vm::searchRemoteFoods,
                    onLogMeal = vm::logMeal,
                    onQuickAddFood = vm::quickAddFood,
                    onDeleteIntake = vm::deleteIntake,
                    mediaOkHttpClient = vm.mediaHttpClient()
                )
                ForgeTab.EXERCISES -> ForgeExercisesTab(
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
                    mediaOkHttpClient = vm.mediaHttpClient()
                )
                ForgeTab.LEARN -> ForgeLearnTab(
                    state = state,
                    onLoadLearnSection = vm::loadLearnSection,
                    mediaOkHttpClient = vm.mediaHttpClient()
                )
                ForgeTab.INBOX -> ForgeWorkspacesTab(
                    state = state,
                    onSelectWorkspace = vm::selectWorkspace,
                    onRefresh = vm::refreshWorkspacesAndIntegrations,
                    onAcceptMemberInvite = vm::acceptMemberInvitation,
                    onSelectTrainerPeer = vm::selectTrainerPeer,
                    onSendSpaceMessage = { peerId, body -> vm.sendSpaceMessage(peerId, body, "TEXT") },
                    onSendTypedSpaceMessage = vm::sendSpaceMessage,
                    onSendRichSpaceMessage = vm::sendRichSpaceMessage,
                    onShareFoodSummary = vm::shareAuthorizedFoodDiarySummary,
                    onUploadCoachingPhoto = { uri, _ -> vm.uploadPickedMedia(uri, "COACHING_ATTACHMENT") },
                    onAllocatePlan = vm::allocateTrainerPlan,
                    onSelectOwnerScope = vm::selectOwnerScope,
                    onCreateTrainerProgram = vm::createTrainerStructuredProgram,
                    onAssignTrainerNutrition = vm::assignTrainerNutritionTargets,
                    onDraftTrainerProgramAi = vm::draftTrainerProgramWithAi,
                    onUpdateTrainerAppointment = vm::updateTrainerAppointmentStatus,
                    onAskOwnerAssistant = vm::askOwnerExecutiveAssistant,
                    mediaOkHttpClient = vm.mediaHttpClient()
                )
                ForgeTab.SETTINGS -> ForgeSettingsTab(
                    session = state.session,
                    onboardingProfile = state.onboardingProfile,
                    serverUrl = state.serverUrl,
                    weightUnit = state.weightUnit,
                    themeMode = state.themeMode,
                    profile = state.nutriProfile,
                    clerkBackendStatus = state.clerkBackendStatus,
                    cloudinaryBackendStatus = state.cloudinaryBackendStatus,
                    myMediaAssetsCount = state.myMediaAssets.size,
                    mediaUploadBusy = state.mediaUploadBusy,
                    mediaStatusMessage = state.mediaStatusMessage,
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
