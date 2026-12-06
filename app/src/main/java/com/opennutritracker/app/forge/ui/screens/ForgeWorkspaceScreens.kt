package com.opennutritracker.app.forge.ui.screens

import android.net.Uri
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
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.QrCode2
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.TrendingUp
import androidx.compose.material.icons.rounded.VideocamOff
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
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
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.opennutritracker.app.forge.model.ForgeWorkspaceMode
import com.opennutritracker.app.forge.model.WorkoutStatus
import com.opennutritracker.app.forge.model.WorkspaceAccessStatus
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.ForgeUiState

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
    onShareFoodSummary: (String, String) -> Unit = { _, _ -> },
    onUploadCoachingPhoto: (Uri, String) -> Unit = { _, _ -> },
    onAllocatePlan: (String, String, String) -> Unit = { _, _, _ -> },
    onSelectOwnerScope: (String, String?) -> Unit,
    onCreateTrainerProgram: (String, String, String, String) -> Unit = { _, _, _, _ -> },
    onAssignTrainerNutrition: (String, Int, Int, Int, Int, Int, String) -> Unit = { _, _, _, _, _, _, _ -> },
    onDraftTrainerProgramAi: (String, String, Int, String) -> Unit = { _, _, _, _ -> },
    onUpdateTrainerAppointment: (String, String) -> Unit = { _, _ -> },
    onAskOwnerAssistant: (String, String?, String) -> Unit = { _, _, _ -> }
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(cs.background),
        contentAlignment = Alignment.TopCenter
    ) {
        LazyColumn(
            modifier = Modifier
                .widthIn(max = 680.dp)
                .fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Workspaces & Access", style = MaterialTheme.typography.headlineMedium)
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
                            .testTag("workspaces_refresh_button")
                    ) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Refresh server permissions")
                    }
                }
            }

            // Role workspace selector chips with live server verification indicators
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    ForgeWorkspaceMode.entries.forEach { mode ->
                        val status = when (mode) {
                            ForgeWorkspaceMode.CLIENT -> state.memberPortalStatus
                            ForgeWorkspaceMode.TRAINER -> state.trainerWorkspaceStatus
                            ForgeWorkspaceMode.OWNER -> state.ownerWorkspaceStatus
                        }
                        val verified = status is WorkspaceAccessStatus.Verified
                        FilterChip(
                            selected = state.selectedWorkspace == mode,
                            onClick = { onSelectWorkspace(mode) },
                            label = { Text(mode.label) },
                            leadingIcon = {
                                Icon(
                                    imageVector = when {
                                        verified -> Icons.Rounded.CheckCircle
                                        mode == ForgeWorkspaceMode.CLIENT -> Icons.Rounded.Badge
                                        mode == ForgeWorkspaceMode.TRAINER -> Icons.Rounded.Groups
                                        else -> Icons.Rounded.Business
                                    },
                                    contentDescription = mode.label,
                                    modifier = Modifier.size(16.dp),
                                    tint = if (verified) forge.accentInk else cs.onSurfaceVariant
                                )
                            },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("workspace_tab_${mode.name.lowercase()}")
                        )
                    }
                }
            }

            if (!state.workspaceActionMessage.isNullOrBlank()) {
                item {
                    Surface(
                        shape = MaterialTheme.shapes.medium,
                        color = forge.limeSoft,
                        border = BorderStroke(1.dp, forge.lime),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = state.workspaceActionMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = forge.accentInk,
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
                            onAcceptInvite = onAcceptMemberInvite,
                            onRefresh = onRefresh
                        )
                    }
                }

                ForgeWorkspaceMode.TRAINER -> {
                    item {
                        TrainerWorkspaceSection(
                            state = state,
                            onSelectPeer = onSelectTrainerPeer,
                            onSendTypedMessage = onSendTypedSpaceMessage,
                            onShareFoodSummary = onShareFoodSummary,
                            onUploadCoachingPhoto = onUploadCoachingPhoto,
                            onAllocatePlan = onAllocatePlan,
                            onCreateTrainerProgram = onCreateTrainerProgram,
                            onAssignTrainerNutrition = onAssignTrainerNutrition,
                            onDraftTrainerProgramAi = onDraftTrainerProgramAi,
                            onUpdateTrainerAppointment = onUpdateTrainerAppointment,
                            onRefresh = onRefresh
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

@Composable
private fun WorkspaceStatusBanner(
    title: String,
    status: WorkspaceAccessStatus,
    onRetry: () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    Card(
        shape = MaterialTheme.shapes.large,
        colors = CardDefaults.cardColors(containerColor = cs.surface),
        border = BorderStroke(1.dp, forge.border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                when (status) {
                    WorkspaceAccessStatus.Loading -> CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                    is WorkspaceAccessStatus.ServerDenied -> Icon(Icons.Rounded.Lock, contentDescription = "Access denied", tint = cs.error)
                    is WorkspaceAccessStatus.Offline -> Icon(Icons.Rounded.WarningAmber, contentDescription = "Offline", tint = cs.onSurfaceVariant)
                    else -> Icon(Icons.Rounded.Shield, contentDescription = "Status", tint = forge.accentInk)
                }
                Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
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
                    modifier = Modifier.height(48.dp)
                ) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Retry verification")
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Verify with Server")
                }
            }
        }
    }
}

@Composable
private fun ClientMemberPortalSection(
    state: ForgeUiState,
    onAcceptInvite: (String) -> Unit,
    onRefresh: () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var inviteToken by remember { mutableStateOf("") }

    if (state.memberPortalStatus !is WorkspaceAccessStatus.Verified) {
        WorkspaceStatusBanner(
            title = "Client Membership Portal",
            status = state.memberPortalStatus,
            onRetry = onRefresh
        )
        return
    }

    val overview = state.memberPortalOverview
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // Digital Access Card
        val card = state.memberDigitalCard
        if (card != null) {
            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = Color(0xFF161616)),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("member_digital_card")
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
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
                                color = forge.lime
                            )
                            Text(
                                text = card.memberName,
                                style = MaterialTheme.typography.titleLarge,
                                color = Color.White,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        Icon(
                            imageVector = Icons.Rounded.QrCode2,
                            contentDescription = "Member digital check-in code",
                            tint = forge.lime,
                            modifier = Modifier.size(36.dp)
                        )
                    }
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color(0xFF242620)
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text(
                                text = "SHORT CHECK-IN CODE",
                                style = MaterialTheme.typography.labelSmall,
                                color = Color(0xFFA7B1A2)
                            )
                            Text(
                                text = card.shortCode.ifBlank { card.customerCode },
                                style = MaterialTheme.typography.headlineSmall,
                                color = forge.lime,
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

        // Active Memberships
        Card(
            shape = MaterialTheme.shapes.large,
            colors = CardDefaults.cardColors(containerColor = cs.surface),
            border = BorderStroke(1.dp, forge.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("Active Gym Memberships", style = MaterialTheme.typography.titleMedium)
                if (overview == null || !overview.linked || overview.activeMemberships.isEmpty()) {
                    Text(
                        text = "Your FORGE account is not linked to an active gym contract yet. Enter a gym-issued invitation token below to link your membership securely.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = cs.onSurfaceVariant
                    )
                } else {
                    overview.activeMemberships.forEach { m ->
                        Surface(
                            shape = MaterialTheme.shapes.medium,
                            color = forge.surfaceMuted,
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
                                    Text(m.status, style = MaterialTheme.typography.labelSmall, color = forge.accentInk)
                                }
                                Text(
                                    text = "${m.organizationName}${m.branchName?.let { " · $it" } ?: ""}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant
                                )
                                Text(
                                    text = "${m.startDate} → ${m.endDate} · ${m.priceFormatted} (${m.paymentStatus})",
                                    style = MaterialTheme.typography.bodySmall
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
                            Text(inv.grandTotalFormatted, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }

        // Cryptographic Invite Token Redemption
        Card(
            shape = MaterialTheme.shapes.large,
            colors = CardDefaults.cardColors(containerColor = cs.surface),
            border = BorderStroke(1.dp, forge.border),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text("Link Gym Invitation", style = MaterialTheme.typography.titleMedium)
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
                Button(
                    onClick = {
                        onAcceptInvite(inviteToken)
                        inviteToken = ""
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = forge.lime,
                        contentColor = Color(0xFF161616)
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                        .testTag("member_accept_invite_button")
                ) {
                    Text("Accept & Link Membership", fontWeight = FontWeight.Bold)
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
    onSendTypedMessage: (String, String, String) -> Unit,
    onShareFoodSummary: (String, String) -> Unit,
    onUploadCoachingPhoto: (Uri, String) -> Unit,
    onAllocatePlan: (String, String, String) -> Unit,
    onCreateTrainerProgram: (String, String, String, String) -> Unit,
    onAssignTrainerNutrition: (String, Int, Int, Int, Int, Int, String) -> Unit,
    onDraftTrainerProgramAi: (String, String, Int, String) -> Unit,
    onUpdateTrainerAppointment: (String, String) -> Unit,
    onRefresh: () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var draftMessage by remember { mutableStateOf("") }
    var assignPlanTitle by remember { mutableStateOf("") }
    var assignPlanNotes by remember { mutableStateOf("") }
    var showFoodShareConsent by remember { mutableStateOf(false) }
    var foodShareNote by remember { mutableStateOf("") }
    var pendingPhotoPeerId by remember { mutableStateOf<String?>(null) }

    val photoPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        val peerId = pendingPhotoPeerId
        pendingPhotoPeerId = null
        if (uri != null && peerId != null) {
            onUploadCoachingPhoto(uri, peerId)
        }
    }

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
        onUpdateAppointmentStatus = onUpdateTrainerAppointment
    ) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Card(
            shape = MaterialTheme.shapes.large,
            colors = CardDefaults.cardColors(containerColor = cs.surface),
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
                        style = MaterialTheme.typography.titleMedium
                    )
                    if (state.unreadSpaceMessagesCount > 0) {
                        Surface(
                            shape = CircleShape,
                            color = forge.lime
                        ) {
                            Text(
                                text = "${state.unreadSpaceMessagesCount} unread",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF161616),
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                            )
                        }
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
                            shape = MaterialTheme.shapes.medium,
                            color = if (selected) forge.limeSoft else forge.surfaceMuted,
                            border = if (selected) BorderStroke(1.dp, forge.lime) else null,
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
                                Text(client.status, style = MaterialTheme.typography.labelSmall, color = forge.accentInk)
                            }
                        }
                    }
                }
            }
        }

        val activePeer = state.trainerRoster.firstOrNull { it.clientId == state.selectedSpacePeerId }
        if (activePeer != null) {
            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text("Private Client-Trainer Coaching Inbox · ${activePeer.clientName}", style = MaterialTheme.typography.titleMedium)
                    Text(
                        text = "Strictly separated from gym business WhatsApp/Instagram channels and enforced by Member Privacy Firewall.",
                        style = MaterialTheme.typography.bodySmall,
                        color = cs.onSurfaceVariant
                    )

                    // Quick coaching share actions (Workout Card, Progress Check-In, Food Diary with Consent, Photo Attachment)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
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
                                onSendTypedMessage(activePeer.clientId, summary, "WORKOUT_CARD")
                            },
                            label = { Text("Share Workout") },
                            leadingIcon = {
                                Icon(Icons.Rounded.FitnessCenter, contentDescription = null, modifier = Modifier.size(16.dp))
                            },
                            modifier = Modifier.testTag("inbox_share_workout_chip")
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
                                onSendTypedMessage(activePeer.clientId, msg, "CHECKIN")
                            },
                            label = { Text("Share Progress") },
                            leadingIcon = {
                                Icon(Icons.Rounded.TrendingUp, contentDescription = null, modifier = Modifier.size(16.dp))
                            },
                            modifier = Modifier.testTag("inbox_share_progress_chip")
                        )
                        AssistChip(
                            onClick = { showFoodShareConsent = true },
                            label = { Text("Share Food Diary") },
                            leadingIcon = {
                                Icon(Icons.Rounded.Restaurant, contentDescription = null, modifier = Modifier.size(16.dp))
                            },
                            modifier = Modifier.testTag("inbox_share_food_chip")
                        )
                        AssistChip(
                            onClick = {
                                pendingPhotoPeerId = activePeer.clientId
                                photoPicker.launch(
                                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                                )
                            },
                            label = { Text("Attach Photo") },
                            leadingIcon = {
                                Icon(Icons.Rounded.AttachFile, contentDescription = null, modifier = Modifier.size(16.dp))
                            },
                            modifier = Modifier.testTag("inbox_attach_photo_chip")
                        )
                    }

                    // Honest capability notice for Voice & Video Calling
                    Surface(
                        shape = MaterialTheme.shapes.medium,
                        color = forge.surfaceMuted,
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
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = "Voice & Video Calls are currently unavailable pending dedicated real-time RTC infrastructure. Use Private Coaching Chat, Workout Cards, and Photo Attachments.",
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onSurfaceVariant
                            )
                        }
                    }

                    val failed = state.lastFailedSpaceMessage
                    if (failed != null && failed.first == activePeer.clientId) {
                        Surface(
                            shape = MaterialTheme.shapes.medium,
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
                                    onClick = { onSendTypedMessage(failed.first, failed.second, failed.third) },
                                    modifier = Modifier.testTag("inbox_retry_send_button")
                                ) {
                                    Text("Retry Send", fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }

                    if (state.spaceMessages.isEmpty()) {
                        Text(
                            text = "No coaching messages yet. Send a check-in or cue below.",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                    } else {
                        state.spaceMessages.takeLast(12).forEach { msg ->
                            val mine = msg.senderId == state.session?.userId
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = if (mine) forge.limeSoft else forge.surfaceMuted,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.padding(10.dp)) {
                                    Text(
                                        text = if (mine) "You · ${msg.type}" else "${activePeer.clientName} · ${msg.type}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = cs.onSurfaceVariant
                                    )
                                    Text(msg.body, style = MaterialTheme.typography.bodyMedium)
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
                            label = { Text("Message ${activePeer.clientName}") },
                            modifier = Modifier.weight(1f)
                        )
                        IconButton(
                            onClick = {
                                if (draftMessage.isNotBlank()) {
                                    onSendTypedMessage(activePeer.clientId, draftMessage, "TEXT")
                                    draftMessage = ""
                                }
                            },
                            modifier = Modifier.size(48.dp)
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send coaching message")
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
                                text = "With your consent, FORGE will share a server-generated summary of your logged nutrition for ${state.selectedDate} (${state.selectedDayIntakes.size} entries · $todayKcal kcal · ${todayProtein}g protein) with ${activePeer.clientName}. Your private personal notes remain private unless added below.",
                                style = MaterialTheme.typography.bodySmall
                            )
                            OutlinedTextField(
                                value = foodShareNote,
                                onValueChange = { foodShareNote = it.take(280) },
                                label = { Text("Optional note to coach") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    },
                    confirmButton = {
                        Button(
                            onClick = {
                                onShareFoodSummary(activePeer.clientId, foodShareNote)
                                foodShareNote = ""
                                showFoodShareConsent = false
                            },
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

            // Trainer Plan Allocation Card (POST /space/trainer/allocate)
            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text("Assign Workout Plan to ${activePeer.clientName}", style = MaterialTheme.typography.titleMedium)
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
                    Button(
                        onClick = {
                            if (assignPlanTitle.isNotBlank()) {
                                onAllocatePlan(activePeer.clientId, assignPlanTitle, assignPlanNotes)
                                assignPlanTitle = ""
                                assignPlanNotes = ""
                            }
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = forge.lime,
                            contentColor = Color(0xFF161616)
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("trainer_allocate_plan_button")
                    ) {
                        Text("Assign Plan via Server", fontWeight = FontWeight.Bold)
                    }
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
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border),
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
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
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
                                color = if (slot.status == "LIVE") forge.limeSoft else forge.surfaceMuted
                            ) {
                                Text(
                                    text = if (slot.status == "LIVE" && slot.value != null) {
                                        "${slot.currency?.let { "$it " } ?: ""}${slot.value}"
                                    } else {
                                        "Phase ${slot.scheduledPhase}"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (slot.status == "LIVE") forge.accentInk else cs.onSurfaceVariant,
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
                    shape = MaterialTheme.shapes.large,
                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text("Today's Priority Actions", style = MaterialTheme.typography.titleMedium)
                        overview.todaysActions.forEach { act ->
                            Surface(
                                shape = MaterialTheme.shapes.medium,
                                color = if (act.severity == "ACTION") forge.limeSoft else forge.surfaceMuted,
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
                    shape = MaterialTheme.shapes.large,
                    colors = CardDefaults.cardColors(containerColor = cs.surface),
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
        Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold)
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
