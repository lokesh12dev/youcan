package com.opennutritracker.app.forge.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ExitToApp
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Mail
import androidx.compose.material.icons.rounded.OpenInBrowser
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opennutritracker.app.R
import com.opennutritracker.app.data.local.UserProfileEntity
import com.opennutritracker.app.domain.model.AppThemeMode
import com.opennutritracker.app.domain.model.PalCategory
import com.opennutritracker.app.domain.model.WeightGoal
import com.opennutritracker.app.forge.data.ForgeMediaHelper
import com.opennutritracker.app.forge.model.AuthPortal
import com.opennutritracker.app.forge.model.AuthPortalContext
import com.opennutritracker.app.forge.model.AuthRoutingState
import com.opennutritracker.app.forge.model.ClerkBackendStatus
import com.opennutritracker.app.forge.model.CloudinaryBackendStatus
import com.opennutritracker.app.forge.model.ExerciseCatalogEntry
import com.opennutritracker.app.forge.model.ForgeExperienceLevel
import com.opennutritracker.app.forge.model.ForgeOnboardingGoal
import com.opennutritracker.app.forge.model.ForgeOnboardingProfile
import com.opennutritracker.app.forge.model.ForgeSession
import com.opennutritracker.app.forge.model.TrainerRosterClient
import com.opennutritracker.app.forge.model.WorkoutStatus
import com.opennutritracker.app.forge.model.WorkspaceAccessStatus
import com.opennutritracker.app.forge.ui.components.ForgeAtmosphericBackdrop
import com.opennutritracker.app.forge.ui.components.ForgeCrimsonCtaButton
import com.opennutritracker.app.forge.ui.components.ForgeExerciseVideoPlayer
import com.opennutritracker.app.forge.ui.components.ForgeSemanticPill
import com.opennutritracker.app.forge.ui.theme.ForgeDisplayFont
import com.opennutritracker.app.forge.ui.theme.ForgeNumericFont
import com.opennutritracker.app.forge.ui.theme.ForgePalette
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.ForgeUiState
import com.opennutritracker.app.forge.viewmodel.LoadState
import okhttp3.OkHttpClient
import org.json.JSONObject

@Composable
fun ForgeResolvingIdentityScreen() {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    ForgeAtmosphericBackdrop {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp)
                .testTag("resolving_identity_screen"),
            contentAlignment = Alignment.Center
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp),
                modifier = Modifier.widthIn(max = 360.dp)
            ) {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = forge.crimsonPrimary,
                    modifier = Modifier.size(64.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Rounded.FitnessCenter,
                            contentDescription = "FORGE FITNESS",
                            tint = Color.White,
                            modifier = Modifier.size(34.dp)
                        )
                    }
                }
                Text(
                    text = "FORGE FITNESS",
                    style = MaterialTheme.typography.titleMedium.copy(letterSpacing = 2.sp),
                    fontFamily = ForgeDisplayFont,
                    fontWeight = FontWeight.Bold,
                    color = Color.White
                )
                CircularProgressIndicator(color = ForgePalette.CrimsonTextBright)
                Text(
                    text = "Resolving server-verified portal access...",
                    style = MaterialTheme.typography.bodyMedium,
                    color = cs.onSurfaceVariant,
                    textAlign = TextAlign.Center
                )
            }
        }
    }
}

@Composable
fun ForgeOwnerWebHandoffScreen(
    state: ForgeUiState,
    routing: AuthRoutingState.OwnerHandoff,
    onRetryHandoff: () -> Unit,
    onMarkAutoLaunched: () -> Unit,
    onSwitchAccount: () -> Unit
) {
    val context = LocalContext.current
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current

    fun openBrowser(url: String) {
        runCatching {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
            context.startActivity(intent)
        }
    }

    LaunchedEffect(routing.handoffUrl, routing.autoLaunchAttempted) {
        val url = routing.handoffUrl
        if (!url.isNullOrBlank() && !routing.autoLaunchAttempted) {
            onMarkAutoLaunched()
            openBrowser(url)
        }
    }

    ForgeAtmosphericBackdrop {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(20.dp)
                .testTag("owner_handoff_screen"),
            contentAlignment = Alignment.Center
        ) {
            Card(
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.55f)),
                modifier = Modifier.widthIn(max = 460.dp)
            ) {
                Column(
                    modifier = Modifier.padding(24.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = ForgePalette.CrimsonMutedSurface,
                            modifier = Modifier.size(44.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Rounded.VerifiedUser, contentDescription = null, tint = forge.accentInk)
                            }
                        }
                        Column {
                            Text(
                                text = "OWNER CRM WEB HANDOFF",
                                style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.2.sp),
                                color = forge.accentInk,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = state.portalContext?.organizations?.firstOrNull() ?: "FORGE Owner Console",
                                style = MaterialTheme.typography.titleLarge,
                                fontFamily = ForgeDisplayFont,
                                fontWeight = FontWeight.Bold,
                                color = Color.White
                            )
                        }
                    }

                    Text(
                        text = "Your account (${state.session?.email ?: state.session?.name}) is verified as ${state.portalContext?.accountRole ?: "OWNER"}. FORGE routes Owner operations directly into the authenticated Owner CRM Web Console using a single-use 90-second authorization code.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = cs.onSurfaceVariant
                    )

                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = ForgePalette.ObsidianElevated,
                        border = BorderStroke(1.dp, forge.border),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Target Origin", style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
                            Text(routing.targetOrigin, style = MaterialTheme.typography.bodyMedium, fontFamily = ForgeNumericFont, color = Color.White)
                            Text(
                                text = "Zero access tokens in URLs · HttpOnly SameSite cookie session",
                                style = MaterialTheme.typography.labelSmall,
                                color = forge.emerald
                            )
                        }
                    }

                    if (routing.issuing) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), color = forge.accentInk)
                            Text("Generating single-use authorization code...", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                        }
                    }

                    if (!routing.error.isNullOrBlank()) {
                        Surface(shape = RoundedCornerShape(12.dp), color = cs.errorContainer, modifier = Modifier.fillMaxWidth()) {
                            Text(
                                text = routing.error,
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onErrorContainer,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }

                    if (!routing.handoffUrl.isNullOrBlank()) {
                        ForgeCrimsonCtaButton(
                            text = "Open Owner CRM Web",
                            height = 50.dp,
                            onClick = { openBrowser(routing.handoffUrl) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("open_owner_web_button")
                        )
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = onRetryHandoff,
                            border = BorderStroke(1.dp, forge.border),
                            modifier = Modifier.weight(1f).height(46.dp)
                        ) {
                            Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("New Code")
                        }
                        OutlinedButton(
                            onClick = onSwitchAccount,
                            border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.6f)),
                            modifier = Modifier.weight(1f).height(46.dp).testTag("owner_signout_button")
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.ExitToApp, contentDescription = null, tint = forge.accentInk, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Sign Out")
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ForgeMultiWorkspacePickerScreen(
    context: AuthPortalContext,
    portals: List<AuthPortal>,
    onSelectPortal: (AuthPortal) -> Unit,
    onLogout: () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    ForgeAtmosphericBackdrop {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(20.dp)
                .testTag("multi_workspace_picker_screen"),
            contentAlignment = Alignment.Center
        ) {
            Column(
                modifier = Modifier.widthIn(max = 460.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text("Select Authorized Portal", style = MaterialTheme.typography.headlineMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                Text(
                    text = "${context.name} has multiple authorized workspaces. Choose where to enter:",
                    style = MaterialTheme.typography.bodyMedium,
                    color = cs.onSurfaceVariant
                )
                portals.forEach { portal ->
                    Surface(
                        onClick = { onSelectPortal(portal) },
                        shape = RoundedCornerShape(18.dp),
                        color = ForgePalette.ObsidianSurface,
                        border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.5f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(portal.displayTitle, style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold, color = Color.White)
                            Text(portal.subtitle, style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                        }
                    }
                }
                OutlinedButton(
                    onClick = onLogout,
                    modifier = Modifier.fillMaxWidth().height(48.dp)
                ) {
                    Text("Sign Out")
                }
            }
        }
    }
}

@Composable
fun ForgeAccessRecoveryScreen(
    title: String,
    reason: String,
    isPending: Boolean,
    onRetry: () -> Unit,
    onLogout: () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    ForgeAtmosphericBackdrop {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp)
                .testTag("access_recovery_screen"),
            contentAlignment = Alignment.Center
        ) {
            Card(
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                border = BorderStroke(1.dp, if (isPending) forge.amber else forge.crimsonBorder),
                modifier = Modifier.widthIn(max = 440.dp)
            ) {
                Column(modifier = Modifier.padding(22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Icon(
                        imageVector = if (isPending) Icons.Rounded.Lock else Icons.Rounded.WarningAmber,
                        contentDescription = null,
                        tint = if (isPending) forge.amber else forge.accentInk,
                        modifier = Modifier.size(32.dp)
                    )
                    Text(title, style = MaterialTheme.typography.titleLarge, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                    Text(reason, style = MaterialTheme.typography.bodyMedium, color = cs.onSurfaceVariant)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(onClick = onRetry, modifier = Modifier.weight(1f).height(46.dp)) {
                            Text("Retry")
                        }
                        Button(
                            onClick = onLogout,
                            colors = ButtonDefaults.buttonColors(containerColor = forge.crimsonPrimary, contentColor = Color.White),
                            modifier = Modifier.weight(1f).height(46.dp)
                        ) {
                            Text("Sign Out")
                        }
                    }
                }
            }
        }
    }
}

/**
 * Client "Train" Hub: Exercise Library, Muscle Explorer, Programs, Builder, History & Live Camera Coach.
 */
@Composable
fun ForgeClientTrainHubScreen(
    state: ForgeUiState,
    onLoadExercises: (String, String) -> Unit,
    onSubmitFeedback: suspend (String, String, Boolean) -> String,
    onToggleFavorite: (String) -> Unit,
    onAddCustomExercise: (String, String, String, String) -> Unit,
    onAddExerciseToWorkout: (ExerciseCatalogEntry) -> Unit,
    onOpenPlans: () -> Unit,
    onOpenHistory: () -> Unit,
    onOpenCameraCoach: () -> Unit,
    onStartWorkout: () -> Unit,
    mediaOkHttpClient: OkHttpClient?
) {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    Column(modifier = Modifier.fillMaxSize()) {
        Surface(
            color = ForgePalette.ObsidianSurface,
            border = BorderStroke(1.dp, forge.border),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 8.dp),
            shape = RoundedCornerShape(16.dp)
        ) {
            Row(
                modifier = Modifier
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                FilterChip(
                    selected = state.activeDraft != null,
                    onClick = onStartWorkout,
                    leadingIcon = { Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text(if (state.activeDraft != null) "Resume Workout" else "Quick Start") }
                )
                FilterChip(
                    selected = false,
                    onClick = onOpenPlans,
                    leadingIcon = { Icon(Icons.Rounded.FitnessCenter, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text("Programs (${state.plans.size})") }
                )
                FilterChip(
                    selected = false,
                    onClick = onOpenCameraCoach,
                    leadingIcon = { Icon(Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text("AI Form Coach") }
                )
                FilterChip(
                    selected = false,
                    onClick = onOpenHistory,
                    leadingIcon = { Icon(Icons.Rounded.History, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text("History (${state.workouts.size})") }
                )
            }
        }
        Box(modifier = Modifier.weight(1f)) {
            ForgeExercisesTab(
                state = state,
                onLoadExercises = onLoadExercises,
                onSubmitFeedback = onSubmitFeedback,
                onToggleFavorite = onToggleFavorite,
                onAddCustomExercise = onAddCustomExercise,
                onAddExerciseToWorkout = onAddExerciseToWorkout,
                mediaOkHttpClient = mediaOkHttpClient
            )
        }
    }
}

/**
 * Dedicated Client Connect Inbox (My Coaches, Private Chat, Gym Membership & Invite Redemption ONLY).
 */
@Composable
fun ForgeClientInboxScreen(
    state: ForgeUiState,
    onRefresh: () -> Unit,
    onAcceptMemberInvite: (String) -> Unit,
    onSelectCoachPeer: (String) -> Unit,
    onSendRichMessage: (String, String, String, String?) -> Unit,
    onShareFoodSummary: (String, String) -> Unit,
    onUploadCoachingPhoto: (Uri, String) -> Unit,
    mediaOkHttpClient: OkHttpClient?,
    onReactToMessage: (String, String) -> Unit = { _, _ -> },
    onUploadSpaceFile: (Uri, String, String) -> Unit = { _, _, _ -> },
    onSendVoiceNote: (String, ByteArray, Int) -> Unit = { _, _, _ -> },
    onSearchMessages: (String, String) -> Unit = { _, _ -> }
) {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    ForgeAtmosphericBackdrop {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(
                modifier = Modifier
                    .widthIn(max = 680.dp)
                    .fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "FORGE CONNECT · PRIVATE COACHING",
                                style = MaterialTheme.typography.labelSmall,
                                color = forge.accentInk,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "Coaching Inbox",
                                style = MaterialTheme.typography.headlineSmall,
                                fontFamily = ForgeDisplayFont,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "Direct channel with your assigned coach & gym desk pass",
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onSurfaceVariant
                            )
                        }
                        IconButton(onClick = onRefresh) {
                            Icon(Icons.Rounded.Refresh, contentDescription = "Refresh coaching inbox", tint = forge.accentInk)
                        }
                    }
                }
                item {
                    ClientMemberPortalSection(
                        state = state,
                        onSelectCoachPeer = onSelectCoachPeer,
                        onSendRichMessage = onSendRichMessage,
                        onShareFoodSummary = onShareFoodSummary,
                        onUploadCoachingPhoto = onUploadCoachingPhoto,
                        onAcceptInvite = onAcceptMemberInvite,
                        onRefresh = onRefresh,
                        mediaOkHttpClient = mediaOkHttpClient,
                        onReactToMessage = onReactToMessage,
                        onUploadSpaceFile = onUploadSpaceFile,
                        onSendVoiceNote = onSendVoiceNote,
                        onSearchMessages = onSearchMessages
                    )
                }
            }
        }
    }
}

/**
 * Independent 5-tab Trainer screens: Today | Clients | Programs | Inbox | More
 */
@Composable
fun ForgeTrainerTodayScreen(
    state: ForgeUiState,
    onOpenClients: () -> Unit,
    onOpenPrograms: () -> Unit,
    onOpenInbox: () -> Unit,
    onUpdateAppointmentStatus: (String, String) -> Unit,
    onRefresh: () -> Unit
) {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    val dash = state.trainerDashboard
    ForgeAtmosphericBackdrop {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = 680.dp),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column {
                        Text("FORGE TRAINER · TODAY", style = MaterialTheme.typography.labelSmall, color = forge.accentInk, fontWeight = FontWeight.Bold)
                        Text("Coach ${state.session?.name?.split(" ")?.firstOrNull() ?: "Studio"}", style = MaterialTheme.typography.headlineMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                        Text("Client schedule, reviews, & active coaching queue", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                    }
                    IconButton(onClick = onRefresh) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Refresh trainer workspace", tint = forge.accentInk)
                    }
                }
            }
            item {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                    border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.45f)),
                    modifier = Modifier.fillMaxWidth().testTag("trainer_today_command_card")
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Daily Coaching Metrics", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            TrainerMetricCell("Clients", "${dash?.assignedClientsCount ?: state.trainerRoster.size}")
                            TrainerMetricCell("Active 7d", "${dash?.activeClientsLast7Days ?: 0}")
                            TrainerMetricCell("Unread", "${dash?.unreadMessagesCount ?: state.unreadSpaceMessagesCount}")
                            TrainerMetricCell("PT Credits", "${dash?.totalAvailablePtCredits ?: 0}")
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            OutlinedButton(
                                onClick = onOpenClients,
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Roster (${state.trainerRoster.size})", maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            OutlinedButton(
                                onClick = onOpenPrograms,
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Programs", maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            OutlinedButton(
                                onClick = onOpenInbox,
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Inbox", maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
            }
            item {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Clients Needing Attention", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                        if (dash?.clientsNeedingAttention.isNullOrEmpty()) {
                            Text("All assigned clients are on track this week.", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                        } else {
                            dash!!.clientsNeedingAttention.forEach { alert ->
                                Surface(shape = RoundedCornerShape(12.dp), color = ForgePalette.ObsidianElevated, modifier = Modifier.fillMaxWidth()) {
                                    Text(alert, style = MaterialTheme.typography.bodySmall, color = Color.White, modifier = Modifier.padding(12.dp))
                                }
                            }
                        }
                    }
                }
            }
            item {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Today's Appointments & PT Sessions", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                        val appts = dash?.upcomingAppointments.orEmpty()
                        if (appts.isEmpty()) {
                            Text("No PT sessions booked today.", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                        } else {
                            appts.forEach { appt ->
                                Surface(shape = RoundedCornerShape(14.dp), color = ForgePalette.ObsidianElevated, border = BorderStroke(1.dp, forge.border), modifier = Modifier.fillMaxWidth()) {
                                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                            Text(appt.clientName, fontWeight = FontWeight.Bold)
                                            ForgeSemanticPill(text = appt.status, accentColor = forge.emerald, containerColor = forge.emeraldSoft)
                                        }
                                        Text("${appt.scheduledStartAt.take(16).replace('T', ' ')} · ${appt.durationMinutes} min", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                                        if (appt.status in setOf("SCHEDULED", "CONFIRMED")) {
                                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                OutlinedButton(onClick = { onUpdateAppointmentStatus(appt.id, "COMPLETED") }, modifier = Modifier.weight(1f)) {
                                                    Text("Complete PT")
                                                }
                                                OutlinedButton(onClick = { onUpdateAppointmentStatus(appt.id, "CANCELLED") }, modifier = Modifier.weight(1f)) {
                                                    Text("Cancel")
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TrainerMetricCell(label: String, value: String) {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.titleLarge, fontFamily = ForgeNumericFont, fontWeight = FontWeight.ExtraBold, color = forge.accentInk)
        Text(label, style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
    }
}

@Composable
fun ForgeTrainerClientsScreen(
    state: ForgeUiState,
    onSelectPeer: (String) -> Unit,
    onOpenInboxForClient: (String) -> Unit,
    onOpenProgramsForClient: (String) -> Unit
) {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    var search by remember { mutableStateOf("") }
    val filteredRoster = remember(state.trainerRoster, search) {
        val q = search.trim()
        state.trainerRoster.filter { q.isBlank() || it.clientName.contains(q, true) || it.gymName.contains(q, true) }
    }
    val activePeer: TrainerRosterClient? = filteredRoster.firstOrNull { it.clientId == state.selectedSpacePeerId }
        ?: filteredRoster.firstOrNull()
    var privateTrainerNote by remember(activePeer?.clientId) { mutableStateOf("") }

    ForgeAtmosphericBackdrop {
        LazyColumn(
            modifier = Modifier.fillMaxSize().widthIn(max = 680.dp),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Text("ASSIGNED ROSTER & CLIENT 360", style = MaterialTheme.typography.labelSmall, color = forge.accentInk, fontWeight = FontWeight.Bold)
                Text("Clients (${state.trainerRoster.size})", style = MaterialTheme.typography.headlineMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                    label = { Text("Search assigned clients") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
            if (filteredRoster.isEmpty()) {
                item {
                    Card(shape = RoundedCornerShape(18.dp), colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface), modifier = Modifier.fillMaxWidth()) {
                        Text("No assigned clients match your search.", style = MaterialTheme.typography.bodyMedium, color = cs.onSurfaceVariant, modifier = Modifier.padding(16.dp))
                    }
                }
            } else {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        filteredRoster.forEach { client ->
                            val selected = activePeer?.clientId == client.clientId
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = if (selected) ForgePalette.CrimsonMutedSurface else ForgePalette.ObsidianSurface,
                                border = BorderStroke(1.dp, if (selected) forge.crimsonBorder else forge.border),
                                modifier = Modifier.fillMaxWidth().clickable { onSelectPeer(client.clientId) }
                            ) {
                                Row(modifier = Modifier.padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text(client.clientName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                        Text("${client.gymName}${client.planName?.let { " · $it" } ?: ""}", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                                    }
                                    ForgeSemanticPill(text = client.status, accentColor = forge.emerald, containerColor = forge.emeraldSoft)
                                }
                            }
                        }
                    }
                }
            }
            if (activePeer != null) {
                item {
                    Card(
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                        border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.45f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Client 360 · ${activePeer.clientName}", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                            Text("Membership: ${activePeer.planName ?: "Active Coaching"} (${activePeer.status}) · Studio: ${activePeer.gymName}", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                            OutlinedTextField(
                                value = privateTrainerNote,
                                onValueChange = { privateTrainerNote = it },
                                label = { Text("Trainer-only observation note") },
                                modifier = Modifier.fillMaxWidth()
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                OutlinedButton(onClick = { onOpenProgramsForClient(activePeer.clientId) }, modifier = Modifier.weight(1f)) { Text("Assign Program") }
                                Button(
                                    onClick = { onOpenInboxForClient(activePeer.clientId) },
                                    colors = ButtonDefaults.buttonColors(containerColor = forge.crimsonPrimary, contentColor = Color.White),
                                    modifier = Modifier.weight(1f)
                                ) { Text("Open Thread") }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ForgeTrainerProgramsScreen(
    state: ForgeUiState,
    onCreateStructuredProgram: (String, String, String, String) -> Unit,
    onAssignNutritionTargets: (String, Int, Int, Int, Int, Int, String) -> Unit,
    onDraftProgramWithAi: (String, String, Int, String) -> Unit,
    onShareVideoToChat: (String, ExerciseCatalogEntry) -> Unit,
    mediaOkHttpClient: OkHttpClient?
) {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    val activePeer = state.trainerRoster.firstOrNull { it.clientId == state.selectedSpacePeerId }
        ?: state.trainerRoster.firstOrNull()

    ForgeAtmosphericBackdrop {
        LazyColumn(
            modifier = Modifier.fillMaxSize().widthIn(max = 680.dp),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Text("TRAINER PROGRAM & NUTRITION STUDIO", style = MaterialTheme.typography.labelSmall, color = forge.accentInk, fontWeight = FontWeight.Bold)
                Text("Programs & Plans", style = MaterialTheme.typography.headlineMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
            }
            if (activePeer == null) {
                item {
                    Card(shape = RoundedCornerShape(18.dp), colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface), modifier = Modifier.fillMaxWidth()) {
                        Text("Select or link an assigned client to author structured programs and nutrition targets.", style = MaterialTheme.typography.bodyMedium, color = cs.onSurfaceVariant, modifier = Modifier.padding(16.dp))
                    }
                }
            } else {
                item {
                    var progTitle by remember(activePeer.clientId, state.trainerAiDraft?.suggestedTitle) {
                        mutableStateOf(state.trainerAiDraft?.suggestedTitle ?: "4-Day Progressive Hypertrophy")
                    }
                    var progNotes by remember(activePeer.clientId, state.trainerAiDraft?.narrativeDraft) {
                        mutableStateOf(state.trainerAiDraft?.narrativeDraft ?: "Progressive overload target: RPE 8 on primary compound lifts.")
                    }
                    var aiGoal by remember { mutableStateOf("Hypertrophy & Posture") }
                    var kcalInput by remember { mutableStateOf("2200") }
                    var protInput by remember { mutableStateOf("145") }
                    var carbInput by remember { mutableStateOf("230") }
                    var fatInput by remember { mutableStateOf("65") }
                    var nutriNote by remember { mutableStateOf("Hit protein target across 4 meals.") }

                    val videoCatalog = remember(state.exercisesState) {
                        (state.exercisesState as? LoadState.Success)?.data.orEmpty()
                            .filter { it.hasVerifiedVideo && it.mediaAssets.isNotEmpty() }
                            .take(15)
                    }
                    var selectedDemo by remember(activePeer.clientId, videoCatalog) { mutableStateOf(videoCatalog.firstOrNull()) }
                    var showPreview by remember(activePeer.clientId) { mutableStateOf(false) }

                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface), border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.5f)), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = forge.accentInk)
                                    Text("Trainer AI Co-Pilot · ${activePeer.clientName}", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                                }
                                OutlinedTextField(value = aiGoal, onValueChange = { aiGoal = it }, singleLine = true, label = { Text("Client training goal") }, modifier = Modifier.fillMaxWidth())
                                OutlinedButton(onClick = { onDraftProgramWithAi(activePeer.clientId, aiGoal, 4, "Standard gym") }, modifier = Modifier.fillMaxWidth()) {
                                    Text("Generate Editable Draft")
                                }
                            }
                        }

                        Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface), border = BorderStroke(1.dp, forge.border), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("Structured Program Builder · ${activePeer.clientName}", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                                OutlinedTextField(value = progTitle, onValueChange = { progTitle = it }, singleLine = true, label = { Text("Program title") }, modifier = Modifier.fillMaxWidth())
                                OutlinedTextField(value = progNotes, onValueChange = { progNotes = it }, label = { Text("Progression & coaching notes") }, modifier = Modifier.fillMaxWidth())
                                if (videoCatalog.isNotEmpty()) {
                                    Text("ATTACH CANONICAL HD DEMO", style = MaterialTheme.typography.labelSmall, color = forge.accentInk, fontWeight = FontWeight.Bold)
                                    Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        videoCatalog.forEach { ex ->
                                            FilterChip(
                                                selected = selectedDemo?.id == ex.id,
                                                onClick = { selectedDemo = ex; showPreview = true },
                                                label = { Text(ex.name, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                                            )
                                        }
                                    }
                                    selectedDemo?.let { demo ->
                                        if (showPreview && mediaOkHttpClient != null) {
                                            ForgeExerciseVideoPlayer(
                                                mediaAssets = demo.mediaAssets,
                                                okHttpClient = mediaOkHttpClient,
                                                exerciseTitle = demo.name,
                                                autoPlay = true,
                                                defaultMuted = true,
                                                compactMode = true
                                            )
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            OutlinedButton(onClick = { showPreview = !showPreview }, modifier = Modifier.weight(1f)) {
                                                Text(if (showPreview) "Hide Demo" else "Preview Demo")
                                            }
                                            OutlinedButton(onClick = { onShareVideoToChat(activePeer.clientId, demo) }, modifier = Modifier.weight(1f)) {
                                                Text("Send Video")
                                            }
                                        }
                                    }
                                }
                                ForgeCrimsonCtaButton(
                                    text = "Approve & Assign Program",
                                    height = 48.dp,
                                    onClick = { onCreateStructuredProgram(activePeer.clientId, progTitle, "STRENGTH", progNotes) },
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }

                        Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface), border = BorderStroke(1.dp, forge.border), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("Client Nutrition Targets · ${activePeer.clientName}", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedTextField(value = kcalInput, onValueChange = { kcalInput = it.filter(Char::isDigit) }, label = { Text("kcal") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.weight(1f))
                                    OutlinedTextField(value = protInput, onValueChange = { protInput = it.filter(Char::isDigit) }, label = { Text("Protein g") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.weight(1f))
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedTextField(value = carbInput, onValueChange = { carbInput = it.filter(Char::isDigit) }, label = { Text("Carbs g") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.weight(1f))
                                    OutlinedTextField(value = fatInput, onValueChange = { fatInput = it.filter(Char::isDigit) }, label = { Text("Fat g") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.weight(1f))
                                }
                                OutlinedTextField(value = nutriNote, onValueChange = { nutriNote = it }, label = { Text("Nutrition coaching note") }, modifier = Modifier.fillMaxWidth())
                                ForgeCrimsonCtaButton(
                                    text = "Save Nutrition Targets",
                                    height = 48.dp,
                                    onClick = {
                                        onAssignNutritionTargets(
                                            activePeer.clientId,
                                            kcalInput.toIntOrNull() ?: 2200,
                                            protInput.toIntOrNull() ?: 145,
                                            carbInput.toIntOrNull() ?: 230,
                                            fatInput.toIntOrNull() ?: 65,
                                            3000,
                                            nutriNote
                                        )
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ForgeTrainerInboxScreen(
    state: ForgeUiState,
    onSelectPeer: (String) -> Unit,
    onSendRichMessage: (String, String, String, String?) -> Unit,
    onShareFoodSummary: (String, String) -> Unit,
    onUploadCoachingPhoto: (Uri, String) -> Unit,
    onRefresh: () -> Unit,
    mediaOkHttpClient: OkHttpClient?,
    onReactToMessage: (String, String) -> Unit = { _, _ -> },
    onUploadSpaceFile: (Uri, String, String) -> Unit = { _, _, _ -> },
    onSendVoiceNote: (String, ByteArray, Int) -> Unit = { _, _, _ -> },
    onSearchMessages: (String, String) -> Unit = { _, _ -> }
) {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    val activePeer = state.trainerRoster.firstOrNull { it.clientId == state.selectedSpacePeerId }
        ?: state.trainerRoster.firstOrNull()

    ForgeAtmosphericBackdrop {
        LazyColumn(
            modifier = Modifier.fillMaxSize().widthIn(max = 680.dp),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column {
                        Text("FORGE CONNECT · COACHING THREADS", style = MaterialTheme.typography.labelSmall, color = forge.accentInk, fontWeight = FontWeight.Bold)
                        Text("Trainer Inbox", style = MaterialTheme.typography.headlineMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                    }
                    IconButton(onClick = onRefresh) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Refresh trainer inbox", tint = forge.accentInk)
                    }
                }
            }
            if (state.trainerRoster.isNotEmpty()) {
                item {
                    var rosterQuery by rememberSaveable { mutableStateOf("") }
                    var activeOnly by rememberSaveable { mutableStateOf(false) }
                    val filteredPeers = remember(state.trainerRoster, rosterQuery, activeOnly) {
                        val q = rosterQuery.trim()
                        state.trainerRoster.filter { c ->
                            (q.isBlank() || c.clientName.contains(q, true)) &&
                                (!activeOnly || c.status.equals("ACTIVE", true))
                        }
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = rosterQuery,
                            onValueChange = { rosterQuery = it },
                            singleLine = true,
                            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                            label = { Text("Search client threads (${state.trainerRoster.size})") },
                            modifier = Modifier.fillMaxWidth()
                        )
                        Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(selected = !activeOnly, onClick = { activeOnly = false }, label = { Text("All (${state.trainerRoster.size})") })
                            FilterChip(selected = activeOnly, onClick = { activeOnly = true }, label = { Text("Active") })
                            filteredPeers.forEach { client ->
                                FilterChip(
                                    selected = activePeer?.clientId == client.clientId,
                                    onClick = { onSelectPeer(client.clientId) },
                                    label = { Text(client.clientName) }
                                )
                            }
                        }
                    }
                }
            }
            item {
                if (activePeer == null) {
                    Card(shape = RoundedCornerShape(18.dp), colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface), modifier = Modifier.fillMaxWidth()) {
                        Text("No assigned client coaching threads yet.", style = MaterialTheme.typography.bodyMedium, color = cs.onSurfaceVariant, modifier = Modifier.padding(16.dp))
                    }
                } else {
                    ForgeSpaceCoachingChatCard(
                        state = state,
                        peerId = activePeer.clientId,
                        peerName = activePeer.clientName,
                        peerSubtitle = "${activePeer.gymName}${activePeer.planName?.let { " · $it" } ?: ""}",
                        onSendRichMessage = onSendRichMessage,
                        onShareFoodSummary = onShareFoodSummary,
                        onUploadCoachingPhoto = onUploadCoachingPhoto,
                        onRefreshMessages = { onSelectPeer(activePeer.clientId) },
                        mediaOkHttpClient = mediaOkHttpClient,
                        onReactToMessage = onReactToMessage,
                        onUploadSpaceFile = onUploadSpaceFile,
                        onSendVoiceNote = onSendVoiceNote,
                        onSearchMessages = onSearchMessages
                    )
                }
            }
        }
    }
}

@Composable
fun ForgeTrainerMoreScreen(
    state: ForgeUiState,
    onSwitchToPortal: (AuthPortal) -> Unit,
    onOpenExercisesReference: () -> Unit,
    onLogout: () -> Unit
) {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    ForgeAtmosphericBackdrop {
        LazyColumn(
            modifier = Modifier.fillMaxSize().widthIn(max = 680.dp),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Text("COACH ACCOUNT & STUDIO TOOLS", style = MaterialTheme.typography.labelSmall, color = forge.accentInk, fontWeight = FontWeight.Bold)
                Text("More", style = MaterialTheme.typography.headlineMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
            }
            item {
                Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface), border = BorderStroke(1.dp, forge.border), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(state.session?.name ?: "Trainer", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Text(state.session?.email ?: "", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                        Text("Role: ${state.portalContext?.accountRole ?: state.session?.role ?: "TRAINER"} · Organizations: ${state.portalContext?.organizations?.joinToString().orEmpty().ifBlank { "Studio Coach" }}", style = MaterialTheme.typography.labelSmall, color = forge.accentInk)
                    }
                }
            }
            item {
                OutlinedButton(
                    onClick = onOpenExercisesReference,
                    modifier = Modifier.fillMaxWidth().height(48.dp)
                ) {
                    Icon(Icons.Rounded.FitnessCenter, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Browse Canonical Exercise Demo Library")
                }
            }
            val switchables = state.portalContext?.authorizedPortals.orEmpty().filter { it != AuthPortal.TRAINER }
            if (switchables.isNotEmpty()) {
                item {
                    Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface), border = BorderStroke(1.dp, forge.border), modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Authorized Workspaces", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            switchables.forEach { p ->
                                OutlinedButton(onClick = { onSwitchToPortal(p) }, modifier = Modifier.fillMaxWidth()) {
                                    Text("Switch to ${p.displayTitle}")
                                }
                            }
                        }
                    }
                }
            }
            item {
                Button(
                    onClick = onLogout,
                    colors = ButtonDefaults.buttonColors(containerColor = forge.crimsonPrimary, contentColor = Color.White),
                    modifier = Modifier.fillMaxWidth().height(48.dp).testTag("trainer_signout_button")
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ExitToApp, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Sign Out")
                }
            }
        }
    }
}

/**
 * Client "Profile" Hub: Athlete Overview, Goals, Body Metrics, Progress & PRs, Connected Coach/Studio + App Settings.
 */
@Composable
fun ForgeClientProfileScreen(
    state: ForgeUiState,
    onOpenProgress: () -> Unit,
    onOpenHistory: () -> Unit,
    onOpenInbox: () -> Unit,
    onOpenOnboarding: () -> Unit,
    onSetWeightUnit: (String) -> Unit,
    onSetThemeMode: (AppThemeMode) -> Unit,
    onUpdateMetrics: (String, Double, Double, WeightGoal, PalCategory) -> Unit,
    onUpdateServerUrl: (String) -> Unit,
    onTestHealth: suspend () -> String,
    onRefreshIntegrations: () -> Unit,
    onUploadMedia: (Uri, String) -> Unit,
    onLinkClerkToken: (String?) -> Unit,
    onUnlinkClerk: () -> Unit,
    onSetHidePhoneNumber: (Boolean) -> Unit,
    onDeleteAccount: ((Result<String>) -> Unit) -> Unit,
    onLogout: () -> Unit
) {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    var sectionTab by rememberSaveable { mutableStateOf("Overview") }
    val completedWorkouts = state.workouts.count { it.statusEnum == WorkoutStatus.COMPLETED }
    val totalLoggedSets = state.workouts.sumOf { w -> w.exercises.sumOf { it.sets.size } }
    val selectedAvatarId = state.session?.artworkAvatarId ?: state.onboardingProfile.artworkAvatarId

    ForgeAtmosphericBackdrop {
        Column(modifier = Modifier.fillMaxSize()) {
            Surface(
                color = ForgePalette.ObsidianElevated,
                border = BorderStroke(1.dp, forge.border),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    listOf("Overview", "Settings & Account").forEach { tabName ->
                        val selected = sectionTab == tabName
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = if (selected) forge.crimsonPrimary else Color.Transparent,
                            modifier = Modifier
                                .weight(1f)
                                .clickable { sectionTab = tabName }
                        ) {
                            Box(modifier = Modifier.padding(vertical = 9.dp), contentAlignment = Alignment.Center) {
                                Text(
                                    text = tabName,
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                    color = if (selected) Color.White else cs.onSurfaceVariant,
                                    maxLines = 1
                                )
                            }
                        }
                    }
                }
            }

            if (sectionTab == "Settings & Account") {
                ForgeSettingsTab(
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
                    onOpenOnboarding = onOpenOnboarding,
                    onSetWeightUnit = onSetWeightUnit,
                    onSetThemeMode = onSetThemeMode,
                    onUpdateMetrics = onUpdateMetrics,
                    onUpdateServerUrl = onUpdateServerUrl,
                    onTestHealth = onTestHealth,
                    onRefreshIntegrations = onRefreshIntegrations,
                    onUploadMedia = onUploadMedia,
                    onLinkClerkToken = onLinkClerkToken,
                    onUnlinkClerk = onUnlinkClerk,
                    onSetHidePhoneNumber = onSetHidePhoneNumber,
                    onDeleteAccount = onDeleteAccount,
                    onLogout = onLogout
                )
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize().widthIn(max = 680.dp),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    item {
                        Card(
                            shape = RoundedCornerShape(22.dp),
                            colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                            border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.55f)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                    Image(
                                        painter = painterResource(id = ForgeMediaHelper.avatarDrawableRes(selectedAvatarId)),
                                        contentDescription = "Member avatar",
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.size(64.dp).clip(CircleShape)
                                    )
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                        Text(
                                            text = state.session?.name ?: "FORGE Athlete",
                                            style = MaterialTheme.typography.headlineSmall,
                                            fontFamily = ForgeDisplayFont,
                                            fontWeight = FontWeight.Bold
                                        )
                                        Text(
                                            text = state.session?.email ?: state.session?.phone ?: "Local Vault",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onSurfaceVariant
                                        )
                                        val goalLabel = ForgeOnboardingGoal.fromRaw(state.onboardingProfile.goal).label
                                        val expLabel = ForgeExperienceLevel.fromRaw(state.onboardingProfile.experience).label
                                        ForgeSemanticPill(
                                            text = "$goalLabel · $expLabel · ${state.onboardingProfile.daysPerWeek}d/wk",
                                            accentColor = forge.accentInk,
                                            containerColor = ForgePalette.CrimsonMutedSurface
                                        )
                                    }
                                }
                                HorizontalDivider(color = forge.border)
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    TrainerMetricCell("Workouts", "$completedWorkouts")
                                    TrainerMetricCell("Sets", "$totalLoggedSets")
                                    TrainerMetricCell("Saved Ex", "${state.favoriteExerciseIds.size}")
                                    TrainerMetricCell("PRs", "${state.personalRecords.size}")
                                }
                            }
                        }
                    }

                    item {
                        Card(
                            shape = RoundedCornerShape(20.dp),
                            colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                            border = BorderStroke(1.dp, forge.border),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("Performance & Progress", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                                val topPr = state.personalRecords.firstOrNull()
                                Text(
                                    text = if (topPr != null) {
                                        "Top PR: ${topPr.exerciseName} — ${topPr.bestWeightKg} kg × ${topPr.bestReps}"
                                    } else {
                                        "Log strength sets to unlock automated PR & volume tracking."
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                    ForgeCrimsonCtaButton(
                                        text = "Analytics",
                                        height = 44.dp,
                                        onClick = onOpenProgress,
                                        modifier = Modifier.weight(1f)
                                    )
                                    OutlinedButton(
                                        onClick = onOpenHistory,
                                        border = BorderStroke(1.dp, forge.border),
                                        modifier = Modifier.weight(1f).height(44.dp)
                                    ) {
                                        Text("History (${state.workouts.size})", maxLines = 1)
                                    }
                                }
                            }
                        }
                    }

                    val memberOverview = state.memberPortalOverview
                    val primaryCoach = state.memberCoaches.firstOrNull()
                    item {
                        Card(
                            shape = RoundedCornerShape(20.dp),
                            colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                            border = BorderStroke(1.dp, forge.border),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("Connected Studio & Coach", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                                if (memberOverview != null && memberOverview.linked) {
                                    val activePlan = memberOverview.activeMemberships.firstOrNull()
                                    val firstCustomer = memberOverview.customers.firstOrNull()
                                    val coach = firstCustomer?.assignedTrainerName
                                        ?: memberOverview.ptPackages.firstOrNull()?.trainerName
                                        ?: primaryCoach?.trainerName
                                        ?: "Studio Desk"
                                    Text(
                                        text = "${firstCustomer?.organizationName ?: "FORGE Gym"} · Coach: $coach",
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    Text(
                                        text = activePlan?.let { "${it.planName} · ${it.status}" } ?: "Member pass linked",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = forge.emerald
                                    )
                                    OutlinedButton(onClick = onOpenInbox, modifier = Modifier.fillMaxWidth()) {
                                        Text("Open Coaching Thread & Pass")
                                    }
                                } else if (primaryCoach != null) {
                                    Text(
                                        text = "${primaryCoach.gymName} · Coach ${primaryCoach.trainerName}",
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    Text(
                                        text = "Active personal training coaching link · ${primaryCoach.gymName}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = forge.emerald
                                    )
                                    OutlinedButton(onClick = onOpenInbox, modifier = Modifier.fillMaxWidth()) {
                                        Text("Message ${primaryCoach.trainerName} in Inbox")
                                    }
                                } else {
                                    Text(
                                        text = "Link a gym invitation in Inbox to sync PT credits and coach check-ins.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = cs.onSurfaceVariant
                                    )
                                    OutlinedButton(onClick = onOpenInbox, modifier = Modifier.fillMaxWidth()) {
                                        Text("Go to Inbox & Invitations")
                                    }
                                }
                            }
                        }
                    }

                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            OutlinedButton(
                                onClick = onOpenOnboarding,
                                border = BorderStroke(1.dp, forge.border),
                                modifier = Modifier.weight(1f).height(46.dp)
                            ) {
                                Text("Edit Goals & Avatar", maxLines = 1)
                            }
                            Button(
                                onClick = onLogout,
                                colors = ButtonDefaults.buttonColors(containerColor = forge.crimsonPrimary, contentColor = Color.White),
                                modifier = Modifier.weight(1f).height(46.dp).testTag("profile_signout_button")
                            ) {
                                Text("Sign Out", maxLines = 1)
                            }
                        }
                    }
                }
            }
        }
    }
}
