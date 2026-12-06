package com.opennutritracker.app.forge.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.Mail
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.rounded.PlayArrow
import com.opennutritracker.app.forge.model.ExerciseCatalogEntry
import com.opennutritracker.app.forge.ui.components.ForgeCrimsonCtaButton
import com.opennutritracker.app.forge.ui.components.ForgeExerciseVideoPlayer
import com.opennutritracker.app.forge.ui.components.ForgeSemanticPill
import com.opennutritracker.app.forge.viewmodel.LoadState
import okhttp3.OkHttpClient
import com.opennutritracker.app.forge.ui.theme.ForgeDisplayFont
import com.opennutritracker.app.forge.ui.theme.ForgeNumericFont
import com.opennutritracker.app.forge.ui.theme.ForgePalette
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.ForgeUiState

private enum class TrainerPortalSubTab(val label: String) {
    DASHBOARD("Dashboard"),
    PROGRAMS("Programs & AI"),
    SCHEDULE("PT Schedule"),
    INBOX("Inbox")
}

private enum class PocketOwnerSectionTab(val label: String) {
    OVERVIEW("Overview"),
    FINANCE("Finance"),
    CRM("CRM"),
    OPERATIONS("Operations"),
    MORE("More")
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TrainerPortalM5HeaderAndPanels(
    state: ForgeUiState,
    onCreateStructuredProgram: (String, String, String, String) -> Unit,
    onAssignNutritionTargets: (String, Int, Int, Int, Int, Int, String) -> Unit,
    onDraftProgramWithAi: (String, String, Int, String) -> Unit,
    onUpdateAppointmentStatus: (String, String) -> Unit,
    mediaOkHttpClient: OkHttpClient? = null,
    onShareVideoToChat: ((String, ExerciseCatalogEntry) -> Unit)? = null,
    inboxContent: @Composable () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var activeSubTab by remember { mutableStateOf(TrainerPortalSubTab.DASHBOARD) }
    val dash = state.trainerDashboard
    val activePeer = state.trainerRoster.firstOrNull { it.clientId == state.selectedSpacePeerId }
        ?: state.trainerRoster.firstOrNull()

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // 4-tab Professional Trainer Workspace bar
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            TrainerPortalSubTab.entries.forEach { tab ->
                FilterChip(
                    selected = activeSubTab == tab,
                    onClick = { activeSubTab = tab },
                    leadingIcon = {
                        Icon(
                            imageVector = when (tab) {
                                TrainerPortalSubTab.DASHBOARD -> Icons.Rounded.Dashboard
                                TrainerPortalSubTab.PROGRAMS -> Icons.Rounded.FitnessCenter
                                TrainerPortalSubTab.SCHEDULE -> Icons.Rounded.CalendarMonth
                                TrainerPortalSubTab.INBOX -> Icons.Rounded.Mail
                            },
                            contentDescription = tab.label,
                            modifier = Modifier.size(16.dp)
                        )
                    },
                    label = { Text(tab.label) },
                    modifier = Modifier.testTag("trainer_subtab_${tab.name.lowercase()}")
                )
            }
        }

        when (activeSubTab) {
            TrainerPortalSubTab.DASHBOARD -> {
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
                        Text("Trainer Command Center", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            CompactMetricCol("Clients", "${dash?.assignedClientsCount ?: state.trainerRoster.size}")
                            CompactMetricCol("Active 7d", "${dash?.activeClientsLast7Days ?: 0}")
                            CompactMetricCol("Unread", "${dash?.unreadMessagesCount ?: state.unreadSpaceMessagesCount}")
                            CompactMetricCol("PT Credits", "${dash?.totalAvailablePtCredits ?: 0}")
                        }
                        if (!dash?.clientsNeedingAttention.isNullOrEmpty()) {
                            HorizontalDivider(color = forge.border)
                            Text("Clients Needing Attention", style = MaterialTheme.typography.labelLarge, color = forge.accentInk)
                            dash?.clientsNeedingAttention?.take(4)?.forEach { note ->
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = ForgePalette.ObsidianElevated,
                                    border = BorderStroke(1.dp, forge.border),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(
                                        text = "• $note",
                                        style = MaterialTheme.typography.bodySmall,
                                        modifier = Modifier.padding(10.dp)
                                    )
                                }
                            }
                        }
                    }
                }
                inboxContent()
            }

            TrainerPortalSubTab.PROGRAMS -> {
                if (activePeer == null) {
                    Card(
                        shape = MaterialTheme.shapes.large,
                        colors = CardDefaults.cardColors(containerColor = cs.surface),
                        border = BorderStroke(1.dp, forge.border),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = "Select an assigned client from the roster to build workout programs or assign nutrition targets.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = cs.onSurfaceVariant,
                            modifier = Modifier.padding(16.dp)
                        )
                    }
                } else {
                    var progTitle by remember(activePeer.clientId, state.trainerAiDraft?.suggestedTitle) {
                        mutableStateOf(state.trainerAiDraft?.suggestedTitle ?: "4-Day Progressive Hypertrophy")
                    }
                    var progCategory by remember { mutableStateOf("STRENGTH") }
                    var progNotes by remember(activePeer.clientId, state.trainerAiDraft?.narrativeDraft) {
                        mutableStateOf(state.trainerAiDraft?.narrativeDraft ?: "Progressive overload target: RPE 8 on primary compound lifts.")
                    }
                    var aiGoal by remember { mutableStateOf("Hypertrophy & Posture") }

                    var kcalInput by remember { mutableStateOf("2200") }
                    var protInput by remember { mutableStateOf("145") }
                    var carbInput by remember { mutableStateOf("230") }
                    var fatInput by remember { mutableStateOf("65") }
                    var waterInput by remember { mutableStateOf("3000") }
                    var nutriNote by remember { mutableStateOf("Hit protein target across 4 meals.") }

                    // AI Co-Pilot Draft Card (Always editable draft, trainer confirmation required)
                    Card(
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                        border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.65f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = forge.accentInk)
                                Text("Trainer AI Program Co-Pilot", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                            }
                            Text(
                                text = "Generates an editable workout draft for ${activePeer.clientName}. Trainer review and explicit approval are required before assigning.",
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onSurfaceVariant
                            )
                            OutlinedTextField(
                                value = aiGoal,
                                onValueChange = { aiGoal = it },
                                singleLine = true,
                                label = { Text("Client training goal") },
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedButton(
                                onClick = { onDraftProgramWithAi(activePeer.clientId, aiGoal, 4, "Standard gym") },
                                border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.65f)),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(48.dp)
                                    .testTag("trainer_ai_draft_button")
                            ) {
                                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = forge.accentInk, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Generate Editable Draft", color = cs.onSurface)
                            }
                            state.trainerAiDraft?.let { draft ->
                                Surface(shape = RoundedCornerShape(12.dp), color = forge.emeraldSoft) {
                                    Text(
                                        text = "${draft.provider}: ${draft.disclaimer}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = forge.emerald,
                                        modifier = Modifier.padding(10.dp)
                                    )
                                }
                            }
                        }
                    }

                    // Structured Versioned Program Builder + Exercise Video Demo Picker
                    val videoCatalog = remember(state.exercisesState) {
                        (state.exercisesState as? LoadState.Success)?.data.orEmpty()
                            .filter { it.hasVerifiedVideo && it.mediaAssets.isNotEmpty() }
                            .take(12)
                    }
                    var selectedDemoExercise by remember(activePeer.clientId, videoCatalog) {
                        mutableStateOf(videoCatalog.firstOrNull())
                    }
                    var showDemoPreview by remember(activePeer.clientId) { mutableStateOf(false) }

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
                            Text("Structured Workout Program · ${activePeer.clientName}", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                            OutlinedTextField(
                                value = progTitle,
                                onValueChange = { progTitle = it },
                                singleLine = true,
                                label = { Text("Program title") },
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = progNotes,
                                onValueChange = { progNotes = it },
                                label = { Text("Progression & coaching notes") },
                                modifier = Modifier.fillMaxWidth()
                            )
                            if (videoCatalog.isNotEmpty()) {
                                Text(
                                    text = "ATTACH HD FORM DEMO (${videoCatalog.size} Curated)",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = forge.accentInk,
                                    fontWeight = FontWeight.Bold
                                )
                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    videoCatalog.forEach { ex ->
                                        FilterChip(
                                            selected = selectedDemoExercise?.id == ex.id,
                                            onClick = {
                                                selectedDemoExercise = ex
                                                showDemoPreview = true
                                            },
                                            label = { Text(ex.name, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                                        )
                                    }
                                }
                                selectedDemoExercise?.let { demo ->
                                    if (showDemoPreview && mediaOkHttpClient != null) {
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
                                        OutlinedButton(
                                            onClick = { showDemoPreview = !showDemoPreview },
                                            border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.6f)),
                                            modifier = Modifier.weight(1f).testTag("trainer_program_preview_video_button")
                                        ) {
                                            Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = forge.accentInk, modifier = Modifier.size(16.dp))
                                            Spacer(Modifier.width(4.dp))
                                            Text(if (showDemoPreview) "Hide Video" else "Preview Demo", color = cs.onSurface)
                                        }
                                        if (onShareVideoToChat != null) {
                                            OutlinedButton(
                                                onClick = { onShareVideoToChat(activePeer.clientId, demo) },
                                                border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.6f)),
                                                modifier = Modifier.weight(1f).testTag("trainer_program_send_video_button")
                                            ) {
                                                Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = null, tint = forge.accentInk, modifier = Modifier.size(15.dp))
                                                Spacer(Modifier.width(4.dp))
                                                Text("Send Video", color = cs.onSurface)
                                            }
                                        }
                                    }
                                }
                            }
                            ForgeCrimsonCtaButton(
                                text = "Approve & Assign Structured Program",
                                height = 48.dp,
                                onClick = {
                                    if (progTitle.isNotBlank()) {
                                        val finalNotes = selectedDemoExercise?.let {
                                            "$progNotes\nVideo Demo: ${it.name} (${it.section})"
                                        } ?: progNotes
                                        onCreateStructuredProgram(activePeer.clientId, progTitle, progCategory, finalNotes)
                                    }
                                },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("trainer_assign_structured_program_button")
                            )
                        }
                    }

                    // Nutrition Targets Assignment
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
                            Text("Assign Nutrition Targets · ${activePeer.clientName}", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(
                                    value = kcalInput,
                                    onValueChange = { kcalInput = it.filter(Char::isDigit) },
                                    label = { Text("kcal") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier.weight(1f)
                                )
                                OutlinedTextField(
                                    value = protInput,
                                    onValueChange = { protInput = it.filter(Char::isDigit) },
                                    label = { Text("Protein g") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(
                                    value = carbInput,
                                    onValueChange = { carbInput = it.filter(Char::isDigit) },
                                    label = { Text("Carbs g") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier.weight(1f)
                                )
                                OutlinedTextField(
                                    value = fatInput,
                                    onValueChange = { fatInput = it.filter(Char::isDigit) },
                                    label = { Text("Fat g") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            OutlinedTextField(
                                value = nutriNote,
                                onValueChange = { nutriNote = it },
                                singleLine = true,
                                label = { Text("Coaching guidance note") },
                                modifier = Modifier.fillMaxWidth()
                            )
                            ForgeCrimsonCtaButton(
                                text = "Save Client Nutrition Targets",
                                height = 48.dp,
                                onClick = {
                                    onAssignNutritionTargets(
                                        activePeer.clientId,
                                        kcalInput.toIntOrNull() ?: 2200,
                                        protInput.toIntOrNull() ?: 140,
                                        carbInput.toIntOrNull() ?: 220,
                                        fatInput.toIntOrNull() ?: 65,
                                        waterInput.toIntOrNull() ?: 3000,
                                        nutriNote
                                    )
                                },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("trainer_assign_nutrition_button")
                            )
                        }
                    }
                }
            }

            TrainerPortalSubTab.SCHEDULE -> {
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
                        Text("PT Schedule & Authoritative Session Ledger", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                        Text(
                            text = "Completing a PT session writes a single idempotent SESSION_COMPLETED entry to the gym's PT Package Ledger.",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                        val appts = dash?.upcomingAppointments.orEmpty()
                        if (appts.isEmpty()) {
                            Text(
                                text = "No upcoming PT sessions scheduled.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = cs.onSurfaceVariant
                            )
                        } else {
                            appts.forEach { appt ->
                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = ForgePalette.ObsidianElevated,
                                    border = BorderStroke(1.dp, forge.border),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(
                                        modifier = Modifier.padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween
                                        ) {
                                            Text(appt.clientName, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                            ForgeSemanticPill(
                                                text = appt.status,
                                                accentColor = if (appt.status == "COMPLETED") forge.emerald else forge.amber,
                                                containerColor = if (appt.status == "COMPLETED") forge.emeraldSoft else forge.amberSoft
                                            )
                                        }
                                        Text(
                                            text = "${appt.scheduledStartAt.take(16).replace('T', ' ')} · ${appt.durationMinutes} min",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onSurfaceVariant
                                        )
                                        if (appt.status == "SCHEDULED" || appt.status == "CONFIRMED") {
                                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                Button(
                                                    onClick = { onUpdateAppointmentStatus(appt.id, "COMPLETED") },
                                                    colors = ButtonDefaults.buttonColors(containerColor = forge.emerald, contentColor = Color.White),
                                                    modifier = Modifier.weight(1f)
                                                ) {
                                                    Icon(Icons.Rounded.CheckCircle, contentDescription = null, modifier = Modifier.size(16.dp))
                                                    Spacer(Modifier.width(4.dp))
                                                    Text("Complete")
                                                }
                                                OutlinedButton(
                                                    onClick = { onUpdateAppointmentStatus(appt.id, "CANCELLED") },
                                                    modifier = Modifier.weight(1f)
                                                ) {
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

            TrainerPortalSubTab.INBOX -> {
                inboxContent()
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PocketOwnerFiveSectionEnhancement(
    state: ForgeUiState,
    onAskOwnerAssistant: (String, String?, String) -> Unit,
    overviewCoreContent: @Composable () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var section by remember { mutableStateOf(PocketOwnerSectionTab.OVERVIEW) }
    var aiPrompt by remember { mutableStateOf("Summarize cash flow, unpaid invoices, and low-stock risk.") }
    val activeOrg = state.ownerContexts.firstOrNull { it.orgId == state.selectedOwnerOrgId }
        ?: state.ownerContexts.firstOrNull()
    val bi = state.ownerBiSnapshot
    val hrms = state.ownerHrmsSnapshot

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // Canonical 5-section Pocket Owner navigation bar
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            PocketOwnerSectionTab.entries.forEach { tab ->
                FilterChip(
                    selected = section == tab,
                    onClick = { section = tab },
                    label = { Text(tab.label) },
                    modifier = Modifier.testTag("pocket_owner_tab_${tab.name.lowercase()}")
                )
            }
        }

        when (section) {
            PocketOwnerSectionTab.OVERVIEW -> {
                overviewCoreContent()
                if (activeOrg != null) {
                    Card(
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                        border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.65f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    "Executive AI Copilot",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontFamily = ForgeDisplayFont,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.weight(1f)
                                )
                                ForgeSemanticPill(
                                    text = "READ-ONLY · NO AUTO-POST",
                                    accentColor = forge.amber,
                                    containerColor = forge.amberSoft
                                )
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                OutlinedTextField(
                                    value = aiPrompt,
                                    onValueChange = { aiPrompt = it },
                                    singleLine = true,
                                    label = { Text("Ask about verified branch KPIs") },
                                    modifier = Modifier.weight(1f)
                                )
                                IconButton(
                                    onClick = {
                                        if (aiPrompt.isNotBlank()) {
                                            onAskOwnerAssistant(activeOrg.orgId, state.selectedOwnerBranchId, aiPrompt)
                                        }
                                    },
                                    modifier = Modifier
                                        .size(48.dp)
                                        .clip(CircleShape)
                                        .background(forge.crimsonPrimary)
                                        .testTag("pocket_owner_ai_send")
                                ) {
                                    Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Ask Owner AI", tint = Color.White)
                                }
                            }
                            state.ownerAiReply?.let { rep ->
                                Surface(shape = RoundedCornerShape(12.dp), color = ForgePalette.ObsidianElevated, border = BorderStroke(1.dp, forge.border)) {
                                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text("${rep.provenance} · ${rep.provider}", style = MaterialTheme.typography.labelSmall, color = forge.emerald)
                                        Text(rep.answer, style = MaterialTheme.typography.bodySmall)
                                        Text(rep.disclaimer, style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            PocketOwnerSectionTab.FINANCE -> {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Finance & Cash Flow (Phase 10 BI · ${bi?.windowDays ?: 30}d)", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            CompactMetricCol("Collected", bi?.cashCollectedFormatted ?: "—")
                            CompactMetricCol("Expenses", bi?.postedExpensesFormatted ?: "—")
                            CompactMetricCol("Margin", bi?.let { "${it.profitMarginPct}%" } ?: "—")
                        }
                        HorizontalDivider(color = forge.border)
                        Text(
                            text = "Net Operating Cash: ${bi?.netOperatingCashFormatted ?: "Verify server"} · Outstanding AR: ${bi?.outstandingReceivablesFormatted ?: "—"} (${bi?.unpaidInvoicesCount ?: 0} unpaid invoices)",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                    }
                }
            }

            PocketOwnerSectionTab.CRM -> {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("CRM & Member Retention", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            CompactMetricCol("Active", "${bi?.activeMemberships ?: 0}")
                            CompactMetricCol("Retention", bi?.let { "${it.retentionRatePct}%" } ?: "—")
                            CompactMetricCol("Leads", "${bi?.leadsInWindow ?: 0}")
                            CompactMetricCol("Conv.", bi?.let { "${it.leadConversionPct}%" } ?: "—")
                        }
                        Text(
                            text = "New memberships (${bi?.windowDays ?: 30}d): ${bi?.newMembershipsInWindow ?: 0} · Converted leads: ${bi?.convertedLeadsInWindow ?: 0}",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                    }
                }
            }

            PocketOwnerSectionTab.OPERATIONS -> {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Operations, Inventory & Equipment", style = MaterialTheme.typography.titleMedium, fontFamily = ForgeDisplayFont, fontWeight = FontWeight.Bold)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            CompactMetricCol("Check-Ins", "${bi?.memberCheckinsInWindow ?: 0}")
                            CompactMetricCol("SKUs", "${state.ownerInventorySnapshot?.skuCount ?: 0}")
                            CompactMetricCol("Low Stock", "${state.ownerInventorySnapshot?.lowStockCount ?: 0}")
                            CompactMetricCol("Equip. Tickets", "${bi?.openEquipmentTickets ?: 0}")
                        }
                        Text(
                            text = "Inventory Valuation: ${state.ownerInventorySnapshot?.totalValuationFormatted ?: bi?.inventoryValuationFormatted ?: "—"}",
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = ForgeNumericFont,
                            color = forge.accentInk,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }

            PocketOwnerSectionTab.MORE -> {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Phase 9 HRMS & Payroll Summary", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            CompactMetricCol("Active Staff", "${hrms?.activeEmployees ?: bi?.activeStaffCount ?: 0}")
                            CompactMetricCol("Trainers", "${hrms?.activeTrainers ?: 0}")
                            CompactMetricCol("Pending Leaves", "${hrms?.pendingLeaveRequests ?: 0}")
                        }
                        Text(
                            text = "Scheduled Monthly Payroll: ${hrms?.monthlyScheduledPayrollFormatted ?: "Verify HR_READ permission"}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = forge.accentInk,
                            fontWeight = FontWeight.SemiBold
                        )
                        if (!hrms?.statutoryComplianceNotice.isNullOrBlank()) {
                            Text(
                                text = hrms!!.statutoryComplianceNotice,
                                style = MaterialTheme.typography.labelSmall,
                                color = cs.onSurfaceVariant
                            )
                        }
                        if (activeOrg != null) {
                            HorizontalDivider(color = forge.border)
                            Text("Verified Permissions (${activeOrg.permissions.size})", style = MaterialTheme.typography.labelLarge)
                            Text(
                                text = activeOrg.permissions.take(14).joinToString(" · "),
                                style = MaterialTheme.typography.labelSmall,
                                color = cs.onSurfaceVariant,
                                maxLines = 3,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CompactMetricCol(label: String, value: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.titleSmall, fontFamily = ForgeNumericFont, fontWeight = FontWeight.ExtraBold)
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
