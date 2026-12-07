package com.opennutritracker.app.forge.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.Badge
import androidx.compose.material.icons.rounded.Business
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Done
import androidx.compose.material.icons.rounded.DoneAll
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayCircleOutline
import androidx.compose.material.icons.rounded.QrCode2
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.TrendingUp
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.rounded.VideocamOff
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import org.json.JSONArray
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import coil.ImageLoader
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.opennutritracker.app.forge.model.ExerciseCatalogEntry
import com.opennutritracker.app.forge.model.ForgeWorkspaceMode
import com.opennutritracker.app.forge.model.SpaceMessageItem
import com.opennutritracker.app.forge.model.WorkoutStatus
import com.opennutritracker.app.forge.model.WorkspaceAccessStatus
import com.opennutritracker.app.forge.ui.components.ForgeAtmosphericBackdrop
import com.opennutritracker.app.forge.ui.components.ForgeCrimsonCtaButton
import com.opennutritracker.app.forge.ui.components.ForgeExerciseVideoPlayer
import com.opennutritracker.app.forge.ui.components.ForgeSemanticPill
import okhttp3.OkHttpClient
import com.opennutritracker.app.forge.ui.theme.ForgeDisplayFont
import com.opennutritracker.app.forge.ui.theme.ForgeNumericFont
import com.opennutritracker.app.forge.ui.theme.ForgePalette
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.ForgeUiState
import com.opennutritracker.app.forge.viewmodel.LoadState
import org.json.JSONObject

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ForgeWorkspacesTab(
    state: ForgeUiState,
    onSelectWorkspace: (ForgeWorkspaceMode) -> Unit,
    onRefresh: () -> Unit,
    onAcceptMemberInvite: (String) -> Unit,
    onSelectTrainerPeer: (String) -> Unit,
    onSendSpaceMessage: (String, String) -> Unit,
    onSendTypedSpaceMessage: (String, String, String) -> Unit = { peerId, body, _ -> onSendSpaceMessage(peerId, body) },
    onSendRichSpaceMessage: (String, String, String, String?) -> Unit = { peerId, body, type, _ -> onSendTypedSpaceMessage(peerId, body, type) },
    onShareFoodSummary: (String, String) -> Unit = { _, _ -> },
    onUploadCoachingPhoto: (Uri, String) -> Unit = { _, _ -> },
    onAllocatePlan: (String, String, String) -> Unit = { _, _, _ -> },
    onSelectOwnerScope: (String, String?) -> Unit,
    onCreateTrainerProgram: (String, String, String, String) -> Unit = { _, _, _, _ -> },
    onAssignTrainerNutrition: (String, Int, Int, Int, Int, Int, String) -> Unit = { _, _, _, _, _, _, _ -> },
    onDraftTrainerProgramAi: (String, String, Int, String) -> Unit = { _, _, _, _ -> },
    onUpdateTrainerAppointment: (String, String) -> Unit = { _, _ -> },
    onAskOwnerAssistant: (String, String?, String) -> Unit = { _, _, _ -> },
    mediaOkHttpClient: OkHttpClient? = null
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current

    ForgeAtmosphericBackdrop {
        Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.TopCenter
        ) {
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
                                text = "FORGE CONNECT · MULTI-ROLE PORTAL",
                                style = MaterialTheme.typography.labelSmall,
                                color = forge.accentInk,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                "Inbox & Workspaces",
                                style = MaterialTheme.typography.headlineMedium,
                                fontFamily = ForgeDisplayFont,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "Server-verified permissions · Account role: ${state.session?.role ?: "UNKNOWN"}",
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onSurfaceVariant
                            )
                        }
                        IconButton(
                            onClick = onRefresh,
                            modifier = Modifier
                                .size(48.dp)
                                .clip(CircleShape)
                                .background(ForgePalette.ObsidianElevated)
                                .testTag("workspaces_refresh_button")
                        ) {
                            Icon(Icons.Rounded.Refresh, contentDescription = "Refresh server permissions", tint = cs.onSurface)
                        }
                    }
                }

                // Signature Crimson Obsidian Role Mode Bar
                item {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = ForgePalette.ObsidianElevated,
                        border = BorderStroke(1.dp, forge.border),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(4.dp),
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            ForgeWorkspaceMode.entries.forEach { mode ->
                                val status = when (mode) {
                                    ForgeWorkspaceMode.CLIENT -> state.memberPortalStatus
                                    ForgeWorkspaceMode.TRAINER -> state.trainerWorkspaceStatus
                                    ForgeWorkspaceMode.OWNER -> state.ownerWorkspaceStatus
                                }
                                val verified = status is WorkspaceAccessStatus.Verified
                                val selected = state.selectedWorkspace == mode
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = if (selected) forge.crimsonPrimary else Color.Transparent,
                                    modifier = Modifier
                                        .weight(1f)
                                        .clickable { onSelectWorkspace(mode) }
                                        .testTag("workspace_tab_${mode.name.lowercase()}")
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 10.dp),
                                        horizontalArrangement = Arrangement.Center,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(
                                            imageVector = when {
                                                verified -> Icons.Rounded.CheckCircle
                                                mode == ForgeWorkspaceMode.CLIENT -> Icons.Rounded.Badge
                                                mode == ForgeWorkspaceMode.TRAINER -> Icons.Rounded.Groups
                                                else -> Icons.Rounded.Business
                                            },
                                            contentDescription = mode.label,
                                            modifier = Modifier.size(15.dp),
                                            tint = when {
                                                selected -> Color.White
                                                verified -> forge.emerald
                                                else -> cs.onSurfaceVariant
                                            }
                                        )
                                        Spacer(Modifier.width(5.dp))
                                        Text(
                                            text = mode.label,
                                            style = MaterialTheme.typography.labelMedium,
                                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                            color = if (selected) Color.White else cs.onSurfaceVariant,
                                            maxLines = 1
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                if (!state.workspaceActionMessage.isNullOrBlank()) {
                    item {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = forge.emeraldSoft,
                            border = BorderStroke(1.dp, forge.emerald.copy(alpha = 0.55f)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = state.workspaceActionMessage,
                                style = MaterialTheme.typography.bodySmall,
                                color = forge.emerald,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(12.dp)
                            )
                        }
                    }
                }

                when (state.selectedWorkspace) {
                    ForgeWorkspaceMode.CLIENT -> {
                        item {
                            ClientMemberPortalSection(
                                state = state,
                                onSelectCoachPeer = onSelectTrainerPeer,
                                onSendRichMessage = onSendRichSpaceMessage,
                                onShareFoodSummary = onShareFoodSummary,
                                onUploadCoachingPhoto = onUploadCoachingPhoto,
                                onAcceptInvite = onAcceptMemberInvite,
                                onRefresh = onRefresh,
                                mediaOkHttpClient = mediaOkHttpClient
                            )
                        }
                    }

                    ForgeWorkspaceMode.TRAINER -> {
                        item {
                            TrainerWorkspaceSection(
                                state = state,
                                onSelectPeer = onSelectTrainerPeer,
                                onSendRichMessage = onSendRichSpaceMessage,
                                onShareFoodSummary = onShareFoodSummary,
                                onUploadCoachingPhoto = onUploadCoachingPhoto,
                                onAllocatePlan = onAllocatePlan,
                                onCreateTrainerProgram = onCreateTrainerProgram,
                                onAssignTrainerNutrition = onAssignTrainerNutrition,
                                onDraftTrainerProgramAi = onDraftTrainerProgramAi,
                                onUpdateTrainerAppointment = onUpdateTrainerAppointment,
                                onRefresh = onRefresh,
                                mediaOkHttpClient = mediaOkHttpClient
                            )
                        }
                    }

                    ForgeWorkspaceMode.OWNER -> {
                        item {
                            OwnerWorkspaceSection(
                                state = state,
                                onSelectScope = onSelectOwnerScope,
                                onAskOwnerAssistant = onAskOwnerAssistant,
                                onRefresh = onRefresh
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WorkspaceStatusBanner(
    title: String,
    status: WorkspaceAccessStatus,
    onRetry: () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    Card(
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
        border = BorderStroke(1.dp, forge.border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                when (status) {
                    WorkspaceAccessStatus.Loading -> CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp, color = forge.accentInk)
                    is WorkspaceAccessStatus.ServerDenied -> Icon(Icons.Rounded.Lock, contentDescription = "Access denied", tint = cs.error)
                    is WorkspaceAccessStatus.Offline -> Icon(Icons.Rounded.WarningAmber, contentDescription = "Offline", tint = forge.amber)
                    else -> Icon(Icons.Rounded.Shield, contentDescription = "Status", tint = forge.accentInk)
                }
                Text(title, style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
            }
            val msg = when (status) {
                WorkspaceAccessStatus.Idle -> "Tap Verify to query server-enforced permissions."
                WorkspaceAccessStatus.Loading -> "Verifying server RBAC permissions..."
                is WorkspaceAccessStatus.ServerDenied -> "Server rejected access (HTTP ${status.statusCode}): ${status.message}"
                is WorkspaceAccessStatus.Offline -> status.message
                WorkspaceAccessStatus.Verified -> "Access verified by server."
            }
            Text(msg, style = MaterialTheme.typography.bodyMedium, color = cs.onSurfaceVariant)
            if (status !is WorkspaceAccessStatus.Loading) {
                OutlinedButton(
                    onClick = onRetry,
                    border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.65f)),
                    modifier = Modifier.height(48.dp)
                ) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Retry verification", tint = forge.accentInk)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Verify with Server", color = cs.onSurface)
                }
            }
        }
    }
}

@Composable
internal fun ClientMemberPortalSection(
    state: ForgeUiState,
    onSelectCoachPeer: (String) -> Unit,
    onSendRichMessage: (String, String, String, String?) -> Unit,
    onShareFoodSummary: (String, String) -> Unit,
    onUploadCoachingPhoto: (Uri, String) -> Unit,
    onAcceptInvite: (String) -> Unit,
    onRefresh: () -> Unit,
    mediaOkHttpClient: OkHttpClient? = null,
    onReactToMessage: (String, String) -> Unit = { _, _ -> },
    onUploadSpaceFile: (Uri, String, String) -> Unit = { _, _, _ -> },
    onSendVoiceNote: (String, ByteArray, Int) -> Unit = { _, _, _ -> },
    onSearchMessages: (String, String) -> Unit = { _, _ -> }
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var inviteToken by remember { mutableStateOf("") }

    if (state.memberPortalStatus !is WorkspaceAccessStatus.Verified) {
        WorkspaceStatusBanner(
            title = "Client Membership Portal & Coach Inbox",
            status = state.memberPortalStatus,
            onRetry = onRefresh
        )
        return
    }

    val overview = state.memberPortalOverview
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        // Digital Access Card
        val card = state.memberDigitalCard
        if (card != null) {
            Card(
                shape = RoundedCornerShape(22.dp),
                border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.65f)),
                colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("member_digital_card")
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            Brush.linearGradient(
                                listOf(ForgePalette.ObsidianElevated, ForgePalette.CrimsonDeep)
                            )
                        )
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text(
                                    text = card.organizationName.uppercase(),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = forge.accentInk,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = card.memberName,
                                    style = MaterialTheme.typography.titleLarge,
                                    fontFamily = ForgeDisplayFont,
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                            Icon(
                                imageVector = Icons.Rounded.QrCode2,
                                contentDescription = "Member digital check-in code",
                                tint = forge.accentInk,
                                modifier = Modifier.size(38.dp)
                            )
                        }
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = Color(0x99141414),
                            border = BorderStroke(1.dp, Color(0x33FFFFFF))
                        ) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    text = "SHORT CHECK-IN CODE",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = cs.onSurfaceVariant
                                )
                                Text(
                                    text = card.shortCode.ifBlank { card.customerCode },
                                    style = MaterialTheme.typography.headlineSmall,
                                    fontFamily = ForgeNumericFont,
                                    color = Color.White,
                                    fontWeight = FontWeight.ExtraBold
                                )
                                Text(
                                    text = "Member ${card.customerCode}${card.homeBranchName?.let { " · $it" } ?: ""} · Valid until ${card.expiresAt.take(19)}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Color(0xFFD7DDD3)
                                )
                            }
                        }
                    }
                }
            }
        }

        // FORGE Connect: Client's Assigned Coaches & Private Messaging Inbox
        Card(
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
            border = BorderStroke(1.dp, forge.border),
            modifier = Modifier
                .fillMaxWidth()
                .testTag("member_coaches_card")
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            "FORGE CONNECT · MY COACHES",
                            style = MaterialTheme.typography.labelSmall,
                            color = forge.accentInk,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            "Assigned Coaches (${state.memberCoaches.size})",
                            style = MaterialTheme.typography.titleMedium,
                            fontFamily = ForgeDisplayFont,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    if (state.unreadSpaceMessagesCount > 0) {
                        ForgeSemanticPill(
                            text = "${state.unreadSpaceMessagesCount} unread",
                            accentColor = forge.accentInk,
                            containerColor = ForgePalette.CrimsonMutedSurface
                        )
                    }
                }
                if (state.memberCoaches.isEmpty()) {
                    Text(
                        text = "No coach messaging thread active yet. Assign a personal trainer at your gym desk or ensure Phase 2 Coaching Space is enabled on the backend.",
                        style = MaterialTheme.typography.bodySmall,
                        color = cs.onSurfaceVariant
                    )
                } else {
                    state.memberCoaches.forEach { coach ->
                        val selected = state.selectedSpacePeerId == coach.trainerId
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = if (selected) ForgePalette.CrimsonMutedSurface else ForgePalette.ObsidianElevated,
                            border = BorderStroke(1.dp, if (selected) forge.crimsonBorder else forge.border),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onSelectCoachPeer(coach.trainerId) }
                                .testTag("member_coach_row_${coach.trainerId}")
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(38.dp)
                                            .clip(CircleShape)
                                            .background(forge.crimsonPrimary),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = coach.trainerName.take(2).uppercase(),
                                            style = MaterialTheme.typography.labelLarge,
                                            color = Color.White,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                    Column {
                                        Text(coach.trainerName, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                        Text(coach.gymName, style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                                    }
                                }
                                ForgeSemanticPill(
                                    text = if (selected) "OPEN THREAD" else "MESSAGE",
                                    accentColor = if (selected) forge.emerald else forge.amber,
                                    containerColor = if (selected) forge.emeraldSoft else forge.amberSoft
                                )
                            }
                        }
                    }
                }
            }
        }

        val activeCoach = state.memberCoaches.firstOrNull { it.trainerId == state.selectedSpacePeerId }
            ?: state.memberCoaches.firstOrNull()
        if (activeCoach != null) {
            ForgeSpaceCoachingChatCard(
                state = state,
                peerId = activeCoach.trainerId,
                peerName = activeCoach.trainerName,
                peerSubtitle = "Certified Coach · ${activeCoach.gymName}",
                onSendRichMessage = onSendRichMessage,
                onShareFoodSummary = onShareFoodSummary,
                onUploadCoachingPhoto = onUploadCoachingPhoto,
                onRefreshMessages = { onSelectCoachPeer(activeCoach.trainerId) },
                mediaOkHttpClient = mediaOkHttpClient,
                onReactToMessage = onReactToMessage,
                onUploadSpaceFile = onUploadSpaceFile,
                onSendVoiceNote = onSendVoiceNote,
                onSearchMessages = onSearchMessages
            )
        }

        // Active Memberships
        Card(
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
            border = BorderStroke(1.dp, forge.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("Active Gym Memberships", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                if (overview == null || !overview.linked || overview.activeMemberships.isEmpty()) {
                    Text(
                        text = "Your FORGE account is not linked to an active gym contract yet. Enter a gym-issued invitation token below to link your membership securely.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = cs.onSurfaceVariant
                    )
                } else {
                    overview.activeMemberships.forEach { m ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = ForgePalette.ObsidianElevated,
                            border = BorderStroke(1.dp, forge.border),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text(m.planName, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                    ForgeSemanticPill(
                                        text = m.status,
                                        accentColor = forge.emerald,
                                        containerColor = forge.emeraldSoft
                                    )
                                }
                                Text(
                                    text = "${m.organizationName}${m.branchName?.let { " · $it" } ?: ""}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant
                                )
                                Text(
                                    text = "${m.startDate} → ${m.endDate} · ${m.priceFormatted} (${m.paymentStatus})",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = ForgeNumericFont
                                )
                            }
                        }
                    }
                }

                if (overview != null && overview.ptPackages.isNotEmpty()) {
                    HorizontalDivider(color = forge.border, modifier = Modifier.padding(vertical = 4.dp))
                    Text("Personal Training Credits", style = MaterialTheme.typography.titleSmall)
                    overview.ptPackages.forEach { pt ->
                        Text(
                            text = "• ${pt.packageName}: ${pt.availableSessions}/${pt.totalSessions} available · Trainer ${pt.trainerName ?: "Assigned"} · Exp ${pt.expiryDate}",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                    }
                }

                if (overview != null && overview.invoices.isNotEmpty()) {
                    HorizontalDivider(color = forge.border, modifier = Modifier.padding(vertical = 4.dp))
                    Text("Recent Invoices (${overview.invoices.size})", style = MaterialTheme.typography.titleSmall)
                    overview.invoices.take(5).forEach { inv ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text("${inv.number} · ${inv.paymentStatus}", style = MaterialTheme.typography.bodySmall)
                            Text(inv.grandTotalFormatted, style = MaterialTheme.typography.bodySmall, fontFamily = ForgeNumericFont, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }

        // Cryptographic Invite Token Redemption
        Card(
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
            border = BorderStroke(1.dp, forge.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text("Link Gym Invitation", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                Text(
                    text = "FORGE never auto-links accounts by email or phone. Paste the invitation token issued by your gym desk.",
                    style = MaterialTheme.typography.bodySmall,
                    color = cs.onSurfaceVariant
                )
                OutlinedTextField(
                    value = inviteToken,
                    onValueChange = { inviteToken = it },
                    singleLine = true,
                    label = { Text("Gym invitation token") },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("member_invite_token_input")
                )
                ForgeCrimsonCtaButton(
                    text = "Accept & Link Membership",
                    height = 48.dp,
                    onClick = {
                        onAcceptInvite(inviteToken)
                        inviteToken = ""
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("member_accept_invite_button")
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun ForgeSpaceCoachingChatCard(
    state: ForgeUiState,
    peerId: String,
    peerName: String,
    peerSubtitle: String,
    onSendRichMessage: (String, String, String, String?) -> Unit,
    onShareFoodSummary: (String, String) -> Unit,
    onUploadCoachingPhoto: (Uri, String) -> Unit,
    onRefreshMessages: () -> Unit,
    mediaOkHttpClient: OkHttpClient? = null,
    onReactToMessage: (String, String) -> Unit = { _, _ -> },
    onUploadSpaceFile: (Uri, String, String) -> Unit = { _, _, _ -> },
    onSendVoiceNote: (String, ByteArray, Int) -> Unit = { _, _, _ -> },
    onSearchMessages: (String, String) -> Unit = { _, _ -> }
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val context = LocalContext.current
    var draftMessage by remember { mutableStateOf("") }
    var threadSearchQuery by remember { mutableStateOf("") }
    var showSearchBar by remember { mutableStateOf(false) }
    var replyToMessage by remember { mutableStateOf<SpaceMessageItem?>(null) }
    var showFoodShareConsent by remember { mutableStateOf(false) }
    var foodShareNote by remember { mutableStateOf("") }
    var showExercisePicker by remember { mutableStateOf(false) }
    var exerciseQuery by remember { mutableStateOf("") }
    var playingExercise by remember { mutableStateOf<ExerciseCatalogEntry?>(null) }
    var recordingVoice by remember { mutableStateOf(false) }
    var recordingStartedMs by remember { mutableStateOf(0L) }
    var activeRecorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var activeVoiceFile by remember { mutableStateOf<File?>(null) }
    var micNotice by remember { mutableStateOf<String?>(null) }
    val catalog = (state.exercisesState as? LoadState.Success)?.data.orEmpty()

    DisposableEffect(Unit) {
        onDispose {
            runCatching { activeRecorder?.release() }
        }
    }

    fun beginVoiceRecording() {
        runCatching {
            val outFile = File(context.cacheDir, "voice_note_${System.currentTimeMillis()}.m4a")
            @Suppress("DEPRECATION")
            val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) MediaRecorder(context) else MediaRecorder()
            rec.setAudioSource(MediaRecorder.AudioSource.MIC)
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            rec.setOutputFile(outFile.absolutePath)
            rec.prepare()
            rec.start()
            activeRecorder = rec
            activeVoiceFile = outFile
            recordingStartedMs = System.currentTimeMillis()
            recordingVoice = true
            micNotice = null
        }.onFailure {
            micNotice = "Microphone unavailable on this device."
            recordingVoice = false
        }
    }

    fun stopAndSendVoiceRecording() {
        val rec = activeRecorder
        val file = activeVoiceFile
        recordingVoice = false
        activeRecorder = null
        activeVoiceFile = null
        val durationSec = ((System.currentTimeMillis() - recordingStartedMs) / 1000L).toInt().coerceAtLeast(1)
        runCatching { rec?.stop() }
        runCatching { rec?.release() }
        if (file != null && file.exists() && file.length() > 0) {
            val bytes = file.readBytes()
            onSendVoiceNote(peerId, bytes, durationSec)
            runCatching { file.delete() }
        }
    }

    val micPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) beginVoiceRecording() else micNotice = "Microphone permission is required to record voice notes."
    }

    val photoPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            onUploadSpaceFile(uri, peerId, "PHOTO")
            onUploadCoachingPhoto(uri, peerId)
        }
    }

    val documentPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            onUploadSpaceFile(uri, peerId, "DOCUMENT")
        }
    }

    Card(
        shape = RoundedCornerShape(22.dp),
        colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
        border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.45f)),
        modifier = Modifier
            .fillMaxWidth()
            .testTag("space_coaching_chat_card")
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        "Private Coaching Chat · $peerName",
                        style = MaterialTheme.typography.titleMedium,
                        fontFamily = ForgeDisplayFont,
                        fontWeight = FontWeight.Bold
                    )
                    Text(peerSubtitle, style = MaterialTheme.typography.bodySmall, color = forge.amber)
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    ForgeSemanticPill(
                        text = if (state.spaceSocketConnected) "LIVE SOCKET" else "SYNC READY",
                        accentColor = if (state.spaceSocketConnected) forge.emerald else forge.amber,
                        containerColor = if (state.spaceSocketConnected) forge.emeraldSoft else forge.amberSoft
                    )
                    IconButton(onClick = { showSearchBar = !showSearchBar }, modifier = Modifier.size(34.dp)) {
                        Icon(Icons.Rounded.Search, contentDescription = "Search thread", tint = cs.onSurfaceVariant, modifier = Modifier.size(18.dp))
                    }
                    IconButton(onClick = onRefreshMessages, modifier = Modifier.size(34.dp)) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Refresh thread", tint = cs.onSurfaceVariant, modifier = Modifier.size(18.dp))
                    }
                }
            }

            if (showSearchBar) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedTextField(
                        value = threadSearchQuery,
                        onValueChange = { threadSearchQuery = it },
                        singleLine = true,
                        label = { Text("Search messages in thread") },
                        modifier = Modifier.weight(1f).testTag("space_search_input")
                    )
                    TextButton(onClick = { onSearchMessages(peerId, threadSearchQuery) }) {
                        Text("Find", color = forge.accentInk, fontWeight = FontWeight.Bold)
                    }
                    if (threadSearchQuery.isNotBlank()) {
                        TextButton(onClick = {
                            threadSearchQuery = ""
                            onSearchMessages(peerId, "")
                        }) {
                            Text("All")
                        }
                    }
                }
            }

            Text(
                text = "Strictly separated from gym business WhatsApp/Instagram channels and protected by Member Privacy Firewall.",
                style = MaterialTheme.typography.labelSmall,
                color = cs.onSurfaceVariant
            )

            // Interactive Fitness Share Chips
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                AssistChip(
                    onClick = {
                        val latest = state.workouts.firstOrNull { it.statusEnum == WorkoutStatus.COMPLETED }
                        val summary = if (latest != null) {
                            "Workout Summary (${latest.performedDate}): ${latest.title} · ${latest.exercises.size} exercises · ${latest.durationSec / 60} min · ${latest.caloriesBurned} kcal"
                        } else {
                            "Workout Check-In: Ready for next assigned training session."
                        }
                        val meta = latest?.let {
                            JSONObject()
                                .put("kind", "WORKOUT_CARD")
                                .put("title", it.title)
                                .put("exercisesCount", it.exercises.size)
                                .put("calories", it.caloriesBurned)
                                .toString()
                        }
                        onSendRichMessage(peerId, summary, "WORKOUT_CARD", meta)
                    },
                    label = { Text("Workout") },
                    leadingIcon = { Icon(Icons.Rounded.FitnessCenter, contentDescription = null, modifier = Modifier.size(15.dp), tint = forge.accentInk) },
                    modifier = Modifier.testTag("inbox_share_workout_chip")
                )
                AssistChip(
                    onClick = { showExercisePicker = true },
                    label = { Text("Exercise Demo") },
                    leadingIcon = { Icon(Icons.Rounded.Videocam, contentDescription = null, modifier = Modifier.size(15.dp), tint = forge.accentInk) },
                    modifier = Modifier.testTag("inbox_share_exercise_chip")
                )
                AssistChip(
                    onClick = {
                        val wt = state.nutriProfile?.weightKg
                        val pr = state.personalRecords.firstOrNull()
                        val completedCount = state.workouts.count { it.statusEnum == WorkoutStatus.COMPLETED }
                        val msg = buildString {
                            append("Progress Check-In: $completedCount logged workouts")
                            if (wt != null) append(" · Current weight ${"%.1f".format(wt)} kg")
                            if (pr != null) append(" · Top PR: ${pr.exerciseName} (${pr.bestWeightKg} kg × ${pr.bestReps})")
                        }
                        onSendRichMessage(peerId, msg, "CHECKIN", null)
                    },
                    label = { Text("Progress") },
                    leadingIcon = { Icon(Icons.Rounded.TrendingUp, contentDescription = null, modifier = Modifier.size(15.dp), tint = forge.amber) },
                    modifier = Modifier.testTag("inbox_share_progress_chip")
                )
                AssistChip(
                    onClick = { showFoodShareConsent = true },
                    label = { Text("Food Diary") },
                    leadingIcon = { Icon(Icons.Rounded.Restaurant, contentDescription = null, modifier = Modifier.size(15.dp), tint = forge.emerald) },
                    modifier = Modifier.testTag("inbox_share_food_chip")
                )
                AssistChip(
                    onClick = {
                        photoPicker.launch(
                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                        )
                    },
                    label = { Text("Photo") },
                    leadingIcon = { Icon(Icons.Rounded.AttachFile, contentDescription = null, modifier = Modifier.size(15.dp)) },
                    modifier = Modifier.testTag("inbox_attach_photo_chip")
                )
                AssistChip(
                    onClick = {
                        documentPicker.launch(arrayOf("application/pdf", "text/plain"))
                    },
                    label = { Text("Doc / PDF") },
                    leadingIcon = { Icon(Icons.Rounded.Description, contentDescription = null, modifier = Modifier.size(15.dp)) },
                    modifier = Modifier.testTag("inbox_attach_doc_chip")
                )
                AssistChip(
                    onClick = {
                        if (recordingVoice) {
                            stopAndSendVoiceRecording()
                        } else if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                            beginVoiceRecording()
                        } else {
                            micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                        }
                    },
                    label = { Text(if (recordingVoice) "Stop & Send Voice" else "Voice Note") },
                    leadingIcon = {
                        Icon(
                            if (recordingVoice) Icons.Rounded.Stop else Icons.Rounded.Mic,
                            contentDescription = null,
                            tint = if (recordingVoice) forge.crimsonPrimary else forge.accentInk,
                            modifier = Modifier.size(15.dp)
                        )
                    },
                    modifier = Modifier.testTag("inbox_voice_note_chip")
                )
            }
            if (!micNotice.isNullOrBlank()) {
                Text(micNotice!!, style = MaterialTheme.typography.labelSmall, color = forge.amber)
            }

            // Honest capability notice for Voice & Video Calling
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = ForgePalette.ObsidianElevated,
                border = BorderStroke(1.dp, forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Rounded.VideocamOff,
                        contentDescription = "Calls unavailable",
                        tint = cs.onSurfaceVariant,
                        modifier = Modifier.size(17.dp)
                    )
                    Text(
                        text = "Voice & Video Calls are currently unavailable pending dedicated RTC infrastructure. Share Workouts, Exercise Video Cards, Food Diary summaries, and Photos below.",
                        style = MaterialTheme.typography.labelSmall,
                        color = cs.onSurfaceVariant
                    )
                }
            }

            val failed = state.lastFailedSpaceMessage
            if (failed != null && failed.first == peerId) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = cs.errorContainer,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Last message failed to send.",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onErrorContainer,
                            modifier = Modifier.weight(1f)
                        )
                        TextButton(
                            onClick = { onSendRichMessage(failed.first, failed.second, failed.third, null) },
                            modifier = Modifier.testTag("inbox_retry_send_button")
                        ) {
                            Text("Retry Send", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            val visibleMessages = remember(state.spaceMessages, threadSearchQuery) {
                val q = threadSearchQuery.trim()
                val base = if (q.isBlank()) state.spaceMessages else state.spaceMessages.filter {
                    it.body.contains(q, ignoreCase = true) || (it.metadataJson?.contains(q, ignoreCase = true) == true)
                }
                base.takeLast(24)
            }
            if (visibleMessages.isEmpty()) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = ForgePalette.ObsidianElevated,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = if (threadSearchQuery.isBlank()) {
                            "No messages with $peerName yet. Send a coaching note or tap a fitness card above to start."
                        } else {
                            "No messages matching \"$threadSearchQuery\"."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = cs.onSurfaceVariant,
                        modifier = Modifier.padding(14.dp)
                    )
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    visibleMessages.forEach { msg ->
                        val mine = msg.senderId == state.session?.userId
                        ForgeSpaceMessageBubble(
                            msg = msg,
                            mine = mine,
                            peerName = peerName,
                            serverBaseUrl = state.serverUrl,
                            catalog = catalog,
                            mediaOkHttpClient = mediaOkHttpClient,
                            onPlayExerciseVideo = { playingExercise = it },
                            onReply = { replyToMessage = msg },
                            onReact = { emoji -> onReactToMessage(msg.id, emoji) }
                        )
                    }
                }
            }

            replyToMessage?.let { quoted ->
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = ForgePalette.ObsidianElevated,
                    border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.6f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Replying to ${if (quoted.senderId == state.session?.userId) "yourself" else peerName}",
                                style = MaterialTheme.typography.labelSmall,
                                color = forge.accentInk,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = quoted.body,
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        TextButton(onClick = { replyToMessage = null }) {
                            Text("Clear", color = forge.accentInk)
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedTextField(
                    value = draftMessage,
                    onValueChange = { draftMessage = it },
                    singleLine = true,
                    label = { Text("Message $peerName") },
                    modifier = Modifier
                        .weight(1f)
                        .testTag("space_chat_input")
                )
                val ready = draftMessage.isNotBlank()
                IconButton(
                    enabled = ready,
                    onClick = {
                        val finalBody = replyToMessage?.let { q ->
                            "↩ \"${q.body.take(48)}\"\n${draftMessage.trim()}"
                        } ?: draftMessage.trim()
                        val meta = replyToMessage?.let { q ->
                            JSONObject().put("replyToId", q.id).put("replyPreview", q.body.take(80)).toString()
                        }
                        onSendRichMessage(peerId, finalBody, "TEXT", meta)
                        draftMessage = ""
                        replyToMessage = null
                    },
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .background(if (ready) forge.crimsonPrimary else ForgePalette.ObsidianElevated)
                        .testTag("space_chat_send_button")
                ) {
                    Icon(
                        Icons.AutoMirrored.Rounded.Send,
                        contentDescription = "Send coaching message",
                        tint = if (ready) Color.White else cs.onSurfaceVariant
                    )
                }
            }
        }
    }

    if (showFoodShareConsent) {
        val todayKcal = state.selectedDayIntakes.sumOf { it.totalKcal }.toInt()
        val todayProtein = state.selectedDayIntakes.sumOf { it.totalProtein }.toInt()
        AlertDialog(
            onDismissRequest = { showFoodShareConsent = false },
            title = { Text("Share Food Diary Summary?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "With your consent, FORGE will share a server-generated summary of your logged nutrition for ${state.selectedDate} (${state.selectedDayIntakes.size} entries · $todayKcal kcal · ${todayProtein}g protein) with $peerName. Your private notes remain hidden unless added below.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    OutlinedTextField(
                        value = foodShareNote,
                        onValueChange = { foodShareNote = it.take(280) },
                        label = { Text("Optional note") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        onShareFoodSummary(peerId, foodShareNote)
                        foodShareNote = ""
                        showFoodShareConsent = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = forge.crimsonPrimary, contentColor = Color.White),
                    modifier = Modifier.testTag("confirm_share_food_summary_button")
                ) {
                    Text("Authorize & Share")
                }
            },
            dismissButton = {
                TextButton(onClick = { showFoodShareConsent = false }) {
                    Text("Cancel")
                }
            }
        )
    }

    if (showExercisePicker) {
        val catalog = (state.exercisesState as? LoadState.Success)?.data.orEmpty()
        val filtered = remember(catalog, exerciseQuery) {
            val q = exerciseQuery.trim()
            catalog.filter { ex ->
                q.isBlank() || ex.name.contains(q, ignoreCase = true) || ex.section.contains(q, ignoreCase = true)
            }.take(24)
        }
        ModalBottomSheet(
            onDismissRequest = { showExercisePicker = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = ForgePalette.ObsidianSurface,
            contentColor = cs.onSurface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text("Share Exercise Video Card", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                OutlinedTextField(
                    value = exerciseQuery,
                    onValueChange = { exerciseQuery = it },
                    singleLine = true,
                    label = { Text("Search FORGE Exercise Library") },
                    modifier = Modifier.fillMaxWidth()
                )
                LazyColumn(
                    modifier = Modifier.height(340.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(filtered, key = { it.id }) { ex ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = ForgePalette.ObsidianElevated,
                            border = BorderStroke(1.dp, forge.border),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    val meta = JSONObject()
                                        .put("kind", "EXERCISE_VIDEO")
                                        .put("exerciseId", ex.id)
                                        .put("title", ex.name)
                                        .put("muscle", ex.muscleGroup.ifBlank { ex.section })
                                        .put("hasVideo", ex.hasVerifiedVideo)
                                        .toString()
                                    val body = "Exercise Video Card: ${ex.name} (${ex.muscleGroup.ifBlank { ex.section }})${if (ex.hasVerifiedVideo) " · HD Demo Available" else ""}"
                                    onSendRichMessage(peerId, body, "VIDEO_CARD", meta)
                                    showExercisePicker = false
                                }
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(ex.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                    Text("${ex.section} · ${ex.muscleGroup}", style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
                                }
                                if (ex.hasVerifiedVideo) {
                                    ForgeSemanticPill(
                                        text = "HD DEMO",
                                        accentColor = forge.accentInk,
                                        containerColor = ForgePalette.CrimsonMutedSurface
                                    )
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(10.dp))
            }
        }
    }

    val activePlayExercise = playingExercise
    if (activePlayExercise != null) {
        ModalBottomSheet(
            onDismissRequest = { playingExercise = null },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = ForgePalette.ObsidianSurface,
            contentColor = cs.onSurface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    text = "SHARED FORM DEMONSTRATION",
                    style = MaterialTheme.typography.labelSmall,
                    color = forge.accentInk,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = activePlayExercise.name,
                    style = MaterialTheme.typography.titleLarge,
                    fontFamily = ForgeDisplayFont,
                    fontWeight = FontWeight.Bold
                )
                if (activePlayExercise.mediaAssets.isNotEmpty() && mediaOkHttpClient != null) {
                    ForgeExerciseVideoPlayer(
                        mediaAssets = activePlayExercise.mediaAssets,
                        okHttpClient = mediaOkHttpClient,
                        exerciseTitle = activePlayExercise.name,
                        autoPlay = true,
                        defaultMuted = true
                    )
                }
                Text(
                    text = "${activePlayExercise.section} · ${activePlayExercise.primaryMuscles}",
                    style = MaterialTheme.typography.bodySmall,
                    color = cs.onSurfaceVariant
                )
                Spacer(Modifier.height(10.dp))
            }
        }
    }
}

@Composable
private fun ForgeSpaceMessageBubble(
    msg: SpaceMessageItem,
    mine: Boolean,
    peerName: String,
    serverBaseUrl: String = "",
    catalog: List<ExerciseCatalogEntry> = emptyList(),
    mediaOkHttpClient: OkHttpClient? = null,
    onPlayExerciseVideo: (ExerciseCatalogEntry) -> Unit = {},
    onReply: () -> Unit = {},
    onReact: (String) -> Unit = {}
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val coilLoader = remember(mediaOkHttpClient, context) {
        mediaOkHttpClient?.let { ImageLoader.Builder(context).okHttpClient(it).build() }
    }
    val metaObj = remember(msg.metadataJson) {
        runCatching {
            msg.metadataJson?.takeIf { it.isNotBlank() }?.let { JSONObject(it) }
        }.getOrNull()
    }
    val metaTitle = metaObj?.optString("title")?.takeIf(String::isNotBlank)
    val metaExerciseId = metaObj?.optString("exerciseId")?.takeIf(String::isNotBlank)
    val downloadPath = metaObj?.optString("downloadPath")?.takeIf(String::isNotBlank)
    val durationSec = metaObj?.optInt("durationSec", 0) ?: 0
    val resolvedDownloadUrl = remember(downloadPath, serverBaseUrl) {
        if (downloadPath.isNullOrBlank()) null
        else if (downloadPath.startsWith("http")) downloadPath
        else serverBaseUrl.trimEnd('/').removeSuffix("/api/v1") + downloadPath
    }
    var playingVoice by remember { mutableStateOf(false) }
    var voicePlayer by remember { mutableStateOf<MediaPlayer?>(null) }
    DisposableEffect(msg.id) {
        onDispose { runCatching { voicePlayer?.release() } }
    }
    val reactionsMap = remember(msg.reactionsJson) {
        val counts = linkedMapOf<String, Int>()
        runCatching {
            msg.reactionsJson?.takeIf { it.isNotBlank() }?.let { raw ->
                val arr = JSONArray(raw)
                for (i in 0 until arr.length()) {
                    val em = arr.getJSONObject(i).optString("emoji")
                    if (em.isNotBlank()) counts[em] = (counts[em] ?: 0) + 1
                }
            }
        }
        counts
    }
    val linkedExercise = remember(msg.type, metaExerciseId, metaTitle, catalog) {
        if (msg.type != "VIDEO_CARD") null
        else catalog.firstOrNull { it.id == metaExerciseId }
            ?: metaTitle?.let { t -> catalog.firstOrNull { it.name.equals(t, ignoreCase = true) } }
    }
    val bubbleBg = when (msg.type) {
        "DIET_CARD" -> forge.emeraldSoft
        "CHECKIN" -> forge.amberSoft
        "WORKOUT_CARD", "VIDEO_CARD" -> ForgePalette.CrimsonMutedSurface
        else -> if (mine) forge.crimsonDeep else ForgePalette.ObsidianElevated
    }
    val borderCol = when (msg.type) {
        "DIET_CARD" -> forge.emerald.copy(alpha = 0.55f)
        "CHECKIN" -> forge.amber.copy(alpha = 0.55f)
        "WORKOUT_CARD", "VIDEO_CARD" -> forge.crimsonBorder.copy(alpha = 0.7f)
        else -> if (mine) forge.crimsonBorder.copy(alpha = 0.6f) else forge.border
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start
    ) {
        Surface(
            shape = RoundedCornerShape(
                topStart = 16.dp,
                topEnd = 16.dp,
                bottomStart = if (mine) 16.dp else 4.dp,
                bottomEnd = if (mine) 4.dp else 16.dp
            ),
            color = bubbleBg,
            border = BorderStroke(1.dp, borderCol),
            modifier = Modifier
                .fillMaxWidth(0.90f)
                .clickable(onClick = onReply)
        ) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        when (msg.type) {
                            "WORKOUT_CARD" -> Icon(Icons.Rounded.FitnessCenter, contentDescription = null, tint = forge.accentInk, modifier = Modifier.size(14.dp))
                            "VIDEO_CARD" -> Icon(Icons.Rounded.PlayCircleOutline, contentDescription = null, tint = forge.accentInk, modifier = Modifier.size(14.dp))
                            "DIET_CARD" -> Icon(Icons.Rounded.Restaurant, contentDescription = null, tint = forge.emerald, modifier = Modifier.size(14.dp))
                            "CHECKIN" -> Icon(Icons.Rounded.TrendingUp, contentDescription = null, tint = forge.amber, modifier = Modifier.size(14.dp))
                        }
                        Text(
                            text = if (mine) "You · ${msg.type.replace('_', ' ')}" else "$peerName · ${msg.type.replace('_', ' ')}",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = when (msg.type) {
                                "DIET_CARD" -> forge.emerald
                                "CHECKIN" -> forge.amber
                                "WORKOUT_CARD", "VIDEO_CARD" -> forge.accentInk
                                else -> if (mine) Color(0xFFFFD8D5) else cs.onSurfaceVariant
                            }
                        )
                    }
                    if (mine) {
                        Icon(
                            imageVector = if (msg.readAt != null) Icons.Rounded.DoneAll else Icons.Rounded.Done,
                            contentDescription = if (msg.readAt != null) "Read" else "Sent",
                            tint = if (msg.readAt != null) forge.emerald else Color(0xAAFFFFFF),
                            modifier = Modifier.size(14.dp)
                        )
                    }
                }
                if (!metaTitle.isNullOrBlank()) {
                    Text(
                        text = metaTitle,
                        style = MaterialTheme.typography.titleSmall,
                        fontFamily = ForgeDisplayFont,
                        fontWeight = FontWeight.Bold,
                        color = Color.White
                    )
                }
                Text(msg.body, style = MaterialTheme.typography.bodyMedium, color = Color.White)
                if (msg.type == "VOICE_NOTE" && !resolvedDownloadUrl.isNullOrBlank() && mediaOkHttpClient != null) {
                    Surface(
                        onClick = {
                            if (playingVoice) {
                                runCatching { voicePlayer?.stop(); voicePlayer?.release() }
                                voicePlayer = null
                                playingVoice = false
                            } else {
                                playingVoice = true
                                scope.launch {
                                    val tempFile = withContext(Dispatchers.IO) {
                                        runCatching {
                                            val req = okhttp3.Request.Builder().url(resolvedDownloadUrl).build()
                                            mediaOkHttpClient.newCall(req).execute().use { resp ->
                                                if (!resp.isSuccessful) return@use null
                                                val bytes = resp.body?.bytes() ?: return@use null
                                                File(context.cacheDir, "play_${msg.id}.m4a").apply { writeBytes(bytes) }
                                            }
                                        }.getOrNull()
                                    }
                                    if (tempFile != null) {
                                        runCatching {
                                            val mp = MediaPlayer().apply {
                                                setDataSource(tempFile.absolutePath)
                                                setOnCompletionListener { playingVoice = false }
                                                prepare()
                                                start()
                                            }
                                            voicePlayer = mp
                                        }.onFailure { playingVoice = false }
                                    } else {
                                        playingVoice = false
                                    }
                                }
                            }
                        },
                        shape = RoundedCornerShape(12.dp),
                        color = ForgePalette.ObsidianSurface,
                        border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.6f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                if (playingVoice) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                contentDescription = "Play voice note",
                                tint = forge.accentInk
                            )
                            Icon(Icons.Rounded.GraphicEq, contentDescription = null, tint = Color.White)
                            Text(
                                text = if (playingVoice) "Playing voice note..." else "Play Voice Note (${durationSec.coerceAtLeast(1)}s)",
                                style = MaterialTheme.typography.labelMedium,
                                color = Color.White,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
                if (msg.type == "DOCUMENT") {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = ForgePalette.ObsidianSurface,
                        border = BorderStroke(1.dp, forge.border),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(Icons.Rounded.Description, contentDescription = null, tint = forge.accentInk)
                            Column(modifier = Modifier.weight(1f)) {
                                Text(metaObj?.optString("filename")?.ifBlank { "Document" } ?: "Document", style = MaterialTheme.typography.labelLarge, color = Color.White)
                                Text(
                                    "${((metaObj?.optInt("bytes", 0) ?: 0) / 1024).coerceAtLeast(1)} KB · Coaching Attachment",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = cs.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
                if (msg.type == "MEAL_PHOTO" && !resolvedDownloadUrl.isNullOrBlank() && coilLoader != null) {
                    AsyncImage(
                        model = ImageRequest.Builder(context).data(resolvedDownloadUrl).crossfade(true).build(),
                        imageLoader = coilLoader,
                        contentDescription = "Shared photo",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(160.dp)
                            .clip(RoundedCornerShape(12.dp))
                    )
                }
                if (msg.type == "VIDEO_CARD" && linkedExercise != null && linkedExercise.mediaAssets.isNotEmpty()) {
                    val thumbUrl = linkedExercise.primaryMedia?.thumbnailUrl
                        ?: linkedExercise.mediaAssets.firstOrNull { !it.thumbnailUrl.isNullOrBlank() }?.thumbnailUrl
                    Surface(
                        onClick = { onPlayExerciseVideo(linkedExercise) },
                        shape = RoundedCornerShape(12.dp),
                        color = ForgePalette.ObsidianSurface,
                        border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.7f)),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("inbox_play_video_${msg.id}")
                    ) {
                        Row(
                            modifier = Modifier.padding(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(48.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(ForgePalette.ObsidianElevated),
                                contentAlignment = Alignment.Center
                            ) {
                                if (!thumbUrl.isNullOrBlank() && coilLoader != null) {
                                    AsyncImage(
                                        model = ImageRequest.Builder(context).data(thumbUrl).crossfade(true).build(),
                                        imageLoader = coilLoader,
                                        contentDescription = linkedExercise.name,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxSize()
                                    )
                                }
                                Icon(Icons.Rounded.PlayArrow, contentDescription = "Play video", tint = Color.White, modifier = Modifier.size(20.dp))
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Play HD Demo", style = MaterialTheme.typography.labelLarge, color = forge.accentInk, fontWeight = FontWeight.Bold)
                                Text(
                                    "${linkedExercise.section} · ${linkedExercise.primaryMuscles}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = cs.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
                // Reactions & quick react row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        listOf("👍", "🔥", "💪", "❤️").forEach { em ->
                            val cnt = reactionsMap[em] ?: 0
                            Surface(
                                onClick = { onReact(em) },
                                shape = RoundedCornerShape(99.dp),
                                color = if (cnt > 0) ForgePalette.CrimsonMutedSurface else ForgePalette.ObsidianSurface.copy(alpha = 0.6f),
                                border = BorderStroke(1.dp, if (cnt > 0) forge.crimsonBorder else forge.border.copy(alpha = 0.5f))
                            ) {
                                Text(
                                    text = if (cnt > 0) "$em $cnt" else em,
                                    style = MaterialTheme.typography.labelSmall,
                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                                )
                            }
                        }
                    }
                }
                val ts = msg.createdAt.take(16).replace('T', ' ')
                if (ts.isNotBlank()) {
                    Text(
                        text = ts + if (mine && msg.readAt != null) " · Read" else "",
                        style = MaterialTheme.typography.labelSmall,
                        color = cs.onSurfaceVariant
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TrainerWorkspaceSection(
    state: ForgeUiState,
    onSelectPeer: (String) -> Unit,
    onSendRichMessage: (String, String, String, String?) -> Unit,
    onShareFoodSummary: (String, String) -> Unit,
    onUploadCoachingPhoto: (Uri, String) -> Unit,
    onAllocatePlan: (String, String, String) -> Unit,
    onCreateTrainerProgram: (String, String, String, String) -> Unit,
    onAssignTrainerNutrition: (String, Int, Int, Int, Int, Int, String) -> Unit,
    onDraftTrainerProgramAi: (String, String, Int, String) -> Unit,
    onUpdateTrainerAppointment: (String, String) -> Unit,
    onRefresh: () -> Unit,
    mediaOkHttpClient: OkHttpClient? = null,
    onReactToMessage: (String, String) -> Unit = { _, _ -> },
    onUploadSpaceFile: (Uri, String, String) -> Unit = { _, _, _ -> },
    onSendVoiceNote: (String, ByteArray, Int) -> Unit = { _, _, _ -> },
    onSearchMessages: (String, String) -> Unit = { _, _ -> }
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var assignPlanTitle by remember { mutableStateOf("") }
    var assignPlanNotes by remember { mutableStateOf("") }

    if (state.trainerWorkspaceStatus !is WorkspaceAccessStatus.Verified) {
        WorkspaceStatusBanner(
            title = "Trainer Coaching Workspace",
            status = state.trainerWorkspaceStatus,
            onRetry = onRefresh
        )
        return
    }

    TrainerPortalM5HeaderAndPanels(
        state = state,
        onCreateStructuredProgram = onCreateTrainerProgram,
        onAssignNutritionTargets = onAssignTrainerNutrition,
        onDraftProgramWithAi = onDraftTrainerProgramAi,
        onUpdateAppointmentStatus = onUpdateTrainerAppointment,
        mediaOkHttpClient = mediaOkHttpClient,
        onShareVideoToChat = { pid, ex ->
            val meta = JSONObject()
                .put("kind", "EXERCISE_VIDEO")
                .put("exerciseId", ex.id)
                .put("title", ex.name)
                .put("muscle", ex.muscleGroup.ifBlank { ex.section })
                .put("hasVideo", ex.hasVerifiedVideo)
                .toString()
            onSendRichMessage(
                pid,
                "Trainer Program Video Demo: ${ex.name} (${ex.muscleGroup.ifBlank { ex.section }})",
                "VIDEO_CARD",
                meta
            )
        }
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                border = BorderStroke(1.dp, forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            "Assigned Client Roster (${state.trainerRoster.size})",
                            style = MaterialTheme.typography.titleMedium,
                            fontFamily = ForgeDisplayFont,
                            fontWeight = FontWeight.Bold
                        )
                        if (state.unreadSpaceMessagesCount > 0) {
                            ForgeSemanticPill(
                                text = "${state.unreadSpaceMessagesCount} unread",
                                accentColor = forge.accentInk,
                                containerColor = ForgePalette.CrimsonMutedSurface
                            )
                        }
                    }
                    Text(
                        text = "Scoped strictly to clients assigned to you by server RBAC & Member Privacy Firewall.",
                        style = MaterialTheme.typography.bodySmall,
                        color = cs.onSurfaceVariant
                    )
                    if (state.trainerRoster.isEmpty()) {
                        Text(
                            text = "No clients currently assigned to your trainer profile.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = cs.onSurfaceVariant
                        )
                    } else {
                        state.trainerRoster.forEach { client ->
                            val selected = state.selectedSpacePeerId == client.clientId
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = if (selected) ForgePalette.CrimsonMutedSurface else ForgePalette.ObsidianElevated,
                                border = BorderStroke(1.dp, if (selected) forge.crimsonBorder else forge.border),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onSelectPeer(client.clientId) }
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(client.clientName, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                        Text(
                                            text = "${client.gymName}${client.planName?.let { " · $it" } ?: ""}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onSurfaceVariant
                                        )
                                    }
                                    ForgeSemanticPill(
                                        text = client.status,
                                        accentColor = forge.emerald,
                                        containerColor = forge.emeraldSoft
                                    )
                                }
                            }
                        }
                    }
                }
            }

            val activePeer = state.trainerRoster.firstOrNull { it.clientId == state.selectedSpacePeerId }
                ?: state.trainerRoster.firstOrNull()
            if (activePeer != null) {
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

                // Trainer Quick Plan Card Allocation (POST /space/trainer/allocate)
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text(
                            "Send Quick Workout Card to ${activePeer.clientName}",
                            style = MaterialTheme.typography.titleMedium,
                            fontFamily = ForgeDisplayFont,
                            fontWeight = FontWeight.Bold
                        )
                        OutlinedTextField(
                            value = assignPlanTitle,
                            onValueChange = { assignPlanTitle = it },
                            singleLine = true,
                            label = { Text("Plan title (e.g. 4-Day Upper/Lower)") },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("trainer_plan_title_input")
                        )
                        OutlinedTextField(
                            value = assignPlanNotes,
                            onValueChange = { assignPlanNotes = it },
                            label = { Text("Coaching notes & progression target") },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("trainer_plan_notes_input")
                        )
                        ForgeCrimsonCtaButton(
                            text = "Assign Plan via Server",
                            height = 48.dp,
                            onClick = {
                                if (assignPlanTitle.isNotBlank()) {
                                    onAllocatePlan(activePeer.clientId, assignPlanTitle, assignPlanNotes)
                                    assignPlanTitle = ""
                                    assignPlanNotes = ""
                                }
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("trainer_allocate_plan_button")
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OwnerWorkspaceSection(
    state: ForgeUiState,
    onSelectScope: (String, String?) -> Unit,
    onAskOwnerAssistant: (String, String?, String) -> Unit,
    onRefresh: () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current

    if (state.ownerWorkspaceStatus !is WorkspaceAccessStatus.Verified) {
        WorkspaceStatusBanner(
            title = "Pocket Owner Business OS",
            status = state.ownerWorkspaceStatus,
            onRetry = onRefresh
        )
        return
    }

    val activeOrg = state.ownerContexts.firstOrNull { it.orgId == state.selectedOwnerOrgId }
        ?: state.ownerContexts.firstOrNull()
    val overview = state.ownerOverview

    PocketOwnerFiveSectionEnhancement(
        state = state,
        onAskOwnerAssistant = onAskOwnerAssistant
    ) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (activeOrg != null) {
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.45f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(activeOrg.orgName, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text(
                        text = "Server-Verified Roles: ${activeOrg.roles.joinToString(", ")} · ${activeOrg.permissions.size} permissions",
                        style = MaterialTheme.typography.bodySmall,
                        color = forge.accentInk
                    )
                    if (state.ownerContexts.size > 1) {
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            state.ownerContexts.forEach { ctx ->
                                FilterChip(
                                    selected = ctx.orgId == activeOrg.orgId,
                                    onClick = { onSelectScope(ctx.orgId, null) },
                                    label = { Text(ctx.orgName) }
                                )
                            }
                        }
                    }
                    if (activeOrg.branches.isNotEmpty()) {
                        Text("Branch Scope", style = MaterialTheme.typography.labelMedium)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            if (activeOrg.hasAllBranchAccess) {
                                FilterChip(
                                    selected = state.selectedOwnerBranchId == null,
                                    onClick = { onSelectScope(activeOrg.orgId, null) },
                                    label = { Text("All Branches") }
                                )
                            }
                            activeOrg.branches.forEach { br ->
                                FilterChip(
                                    selected = state.selectedOwnerBranchId == br.id,
                                    onClick = { onSelectScope(activeOrg.orgId, br.id) },
                                    label = { Text(br.name) }
                                )
                            }
                        }
                    }
                }
            }
        }

        if (overview != null) {
            // Live Foundation Metrics
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                border = BorderStroke(1.dp, forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text("Live Owner KPIs (Phase ${overview.phase})", style = MaterialTheme.typography.titleMedium)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        OwnerStatPill("Active Branches", "${overview.activeBranchesCount}")
                        OwnerStatPill("Staff Roles", "${overview.staffRolesAssignedCount}")
                        OwnerStatPill("Audit Events", "${overview.auditEventsCount}")
                    }
                    HorizontalDivider(color = forge.border)
                    overview.kpiSlots.forEach { slot ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(slot.label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                                Text(
                                    text = slot.note,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Surface(
                                shape = CircleShape,
                                color = if (slot.status == "LIVE") forge.emeraldSoft else ForgePalette.ObsidianElevated
                            ) {
                                Text(
                                    text = if (slot.status == "LIVE" && slot.value != null) {
                                        "${slot.currency?.let { "$it " } ?: ""}${slot.value}"
                                    } else {
                                        "Phase ${slot.scheduledPhase}"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    fontFamily = ForgeNumericFont,
                                    color = if (slot.status == "LIVE") forge.emerald else cs.onSurfaceVariant,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                                )
                            }
                        }
                    }
                }
            }

            if (overview.todaysActions.isNotEmpty()) {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text("Today's Priority Actions", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                        overview.todaysActions.forEach { act ->
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = if (act.severity == "ACTION") ForgePalette.CrimsonMutedSurface else ForgePalette.ObsidianElevated,
                                border = BorderStroke(1.dp, if (act.severity == "ACTION") forge.crimsonBorder.copy(alpha = 0.5f) else forge.border),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.padding(12.dp)) {
                                    Text(act.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                    Text(act.detail, style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            }
        }

        state.ownerInventorySnapshot?.let { inv ->
            Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("owner_phase8_inventory_card")
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("Phase 8 Inventory & Valuation Snapshot", style = MaterialTheme.typography.titleMedium)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            OwnerStatPill("SKUs", "${inv.skuCount}")
                            OwnerStatPill("Balances", "${inv.trackedBranchBalances}")
                            OwnerStatPill("Low Stock", "${inv.lowStockCount}")
                        }
                        HorizontalDivider(color = forge.border)
                        Text(
                            text = "Moving-Average Stock Valuation: ${inv.totalValuationFormatted}",
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = forge.accentInk
                        )
                        Text(
                            text = "Full PO → GRN → Supplier Bill ERP, inter-branch transfers, and Equipment Maintenance workflows run in the FORGE Owner Web Console (forge-owner-web).",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                    }
                }
            }
        }
    }
}


@Composable
private fun OwnerStatPill(label: String, value: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.titleMedium, fontFamily = ForgeNumericFont, fontWeight = FontWeight.ExtraBold)
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
