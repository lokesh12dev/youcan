package com.opennutritracker.app.forge.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Timer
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
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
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
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.opennutritracker.app.domain.calc.BMICalc
import com.opennutritracker.app.domain.model.MealType
import com.opennutritracker.app.forge.data.ClientIntelligenceReply
import com.opennutritracker.app.forge.data.ForgeMediaHelper
import com.opennutritracker.app.forge.data.NutritionAssistantResponse
import com.opennutritracker.app.forge.data.NutritionScanCandidate
import com.opennutritracker.app.forge.model.ForgeWorkoutAnalytics
import com.opennutritracker.app.forge.model.WorkoutStatus
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.ForgeUiState
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/**
 * M3 Client Progress Analytics Screen:
 * Weight/BMI baseline, strength PRs, muscle group volume breakdown, and derived achievements.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ForgeProgressAnalyticsOverlay(
    state: ForgeUiState,
    onQuickUpdateWeight: (Double) -> Unit,
    onClose: () -> Unit
) {
    BackHandler { onClose() }
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val completedSessions = remember(state.workouts) {
        state.workouts.filter { it.statusEnum == WorkoutStatus.COMPLETED }
    }
    val totalSets = remember(completedSessions) {
        completedSessions.sumOf { it.workingSetCount }
    }
    val totalVolumeKg = remember(completedSessions) {
        completedSessions.sumOf { it.totalVolumeKg }
    }
    val muscleCounts = remember(completedSessions) {
        completedSessions
            .flatMap { it.exercises }
            .groupingBy { it.muscleGroup.ifBlank { "Full Body" } }
            .eachCount()
            .entries
            .sortedByDescending { it.value }
            .take(6)
    }

    val currentWeight = state.nutriProfile?.weightKg ?: state.onboardingProfile.weightKg
    val currentHeight = state.nutriProfile?.heightCm ?: state.onboardingProfile.heightCm
    val bmi = BMICalc.getBmi(currentWeight, currentHeight)
    var weightInput by remember(currentWeight) { mutableStateOf(String.format("%.1f", currentWeight)) }

    Surface(
        color = cs.background,
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(
                modifier = Modifier
                    .widthIn(max = 640.dp)
                    .fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = onClose,
                            modifier = Modifier
                                .size(48.dp)
                                .testTag("progress_back_button")
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                        }
                        Column {
                            Text("Progress & Analytics", style = MaterialTheme.typography.headlineSmall)
                            Text(
                                text = "Derived strictly from your logged workouts and metrics",
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onSurfaceVariant
                            )
                        }
                    }
                }

                // Consistency Summary Card + Weekly/Monthly/Streak Analytics
                item {
                    val today = remember { java.time.LocalDate.now() }
                    val thisWeekStart = remember(today) { ForgeWorkoutAnalytics.startOfWeekMonday(today) }
                    val prevWeekStart = remember(thisWeekStart) { thisWeekStart.minusWeeks(1) }
                    val monthStart = remember(today) { today.minusDays(30) }

                    val thisWeekSessions = remember(completedSessions, thisWeekStart) {
                        completedSessions.filter {
                            runCatching { java.time.LocalDate.parse(it.performedDate) }.getOrNull()
                                ?.let { d -> !d.isBefore(thisWeekStart) } == true
                        }
                    }
                    val prevWeekSessions = remember(completedSessions, thisWeekStart, prevWeekStart) {
                        completedSessions.filter {
                            runCatching { java.time.LocalDate.parse(it.performedDate) }.getOrNull()
                                ?.let { d -> !d.isBefore(prevWeekStart) && d.isBefore(thisWeekStart) } == true
                        }
                    }
                    val last30Sessions = remember(completedSessions, monthStart) {
                        completedSessions.filter {
                            runCatching { java.time.LocalDate.parse(it.performedDate) }.getOrNull()
                                ?.let { d -> !d.isBefore(monthStart) } == true
                        }
                    }
                    val streakDays = remember(completedSessions, today) {
                        val activeDates = completedSessions.map { it.performedDate }.toSet()
                        var cursor = today
                        var count = 0
                        while (activeDates.contains(cursor.toString())) {
                            count++
                            cursor = cursor.minusDays(1)
                        }
                        count
                    }

                    val thisWeekVol = thisWeekSessions.sumOf { it.totalVolumeKg }.roundToInt()
                    val prevWeekVol = prevWeekSessions.sumOf { it.totalVolumeKg }.roundToInt()
                    val volDelta = thisWeekVol - prevWeekVol

                    val todayEatenKcal = state.selectedDayIntakes.sumOf { it.totalKcal }.roundToInt()
                    val goalKcal = (state.selectedDayBreakdown?.totalGoalKcal ?: 2200.0).roundToInt().coerceAtLeast(1)
                    val kcalAdherencePct = ((todayEatenKcal.toDouble() / goalKcal.toDouble()) * 100.0).roundToInt().coerceIn(0, 150)

                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Card(
                            shape = MaterialTheme.shapes.large,
                            colors = CardDefaults.cardColors(containerColor = cs.surface),
                            border = BorderStroke(1.dp, forge.border),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Text("Training Consistency & Streak", style = MaterialTheme.typography.titleMedium)
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    ProgressStatCol("Sessions", "${completedSessions.size}")
                                    ProgressStatCol("30d Count", "${last30Sessions.size}")
                                    ProgressStatCol("Streak", "${streakDays}d")
                                    ProgressStatCol("PRs", "${state.personalRecords.size}")
                                }
                                HorizontalDivider(color = forge.border)
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    ProgressStatCol("This Week", "${thisWeekSessions.size} sess")
                                    ProgressStatCol("Prev Week", "${prevWeekSessions.size} sess")
                                    ProgressStatCol("Week Vol", "$thisWeekVol kg")
                                    ProgressStatCol("Delta", "${if (volDelta >= 0) "+" else ""}$volDelta kg")
                                }
                            }
                        }

                        Card(
                            shape = MaterialTheme.shapes.large,
                            colors = CardDefaults.cardColors(containerColor = cs.surface),
                            border = BorderStroke(1.dp, forge.border),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text("Nutrition Consistency", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    text = "Selected Day: $todayEatenKcal / $goalKcal kcal ($kcalAdherencePct% of target) · ${state.selectedDayIntakes.size} logged entries · ${state.selectedDayWaterMl} ml water",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = forge.accentInk
                                )
                                Text(
                                    text = "All analytics use logged workouts, food diary entries, and bodyweight logs only. FORGE never estimates body-fat % or muscle growth from unvalidated photos.",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = cs.onSurfaceVariant
                                )
                            }
                        }
                    }
                }

                // Body Weight & BMI Check-In
                item {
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
                            Text("Weight & BMI Baseline", style = MaterialTheme.typography.titleMedium)
                            Text(
                                text = String.format("Current: %.1f kg · Height %.0f cm · BMI %.1f (%s)", currentWeight, currentHeight, bmi, BMICalc.getStatus(bmi).label),
                                style = MaterialTheme.typography.bodyMedium,
                                color = forge.accentInk
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                OutlinedTextField(
                                    value = weightInput,
                                    onValueChange = { weightInput = it },
                                    singleLine = true,
                                    label = { Text("Update weight (kg)") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                    modifier = Modifier.weight(1f)
                                )
                                Button(
                                    onClick = {
                                        weightInput.toDoubleOrNull()?.let { w ->
                                            if (w in 25.0..350.0) onQuickUpdateWeight(w)
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = forge.lime,
                                        contentColor = Color(0xFF161616)
                                    ),
                                    modifier = Modifier.height(52.dp)
                                ) {
                                    Text("Log", fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }

                // Muscle Group Activity Breakdown
                item {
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
                            Text("Muscle Activity Distribution", style = MaterialTheme.typography.titleMedium)
                            if (muscleCounts.isEmpty()) {
                                Text(
                                    text = "Complete your first workout to populate muscle group training frequency.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = cs.onSurfaceVariant
                                )
                            } else {
                                val maxCount = muscleCounts.first().value.coerceAtLeast(1)
                                muscleCounts.forEach { (muscle, count) ->
                                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween
                                        ) {
                                            Text(muscle, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                                            Text("$count exercises", style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
                                        }
                                        LinearProgressIndicator(
                                            progress = { count.toFloat() / maxCount.toFloat() },
                                            color = forge.lime,
                                            trackColor = forge.surfaceMuted,
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .height(7.dp)
                                                .clip(CircleShape)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                // Personal Records
                item {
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
                            Text("Strength PR Progression", style = MaterialTheme.typography.titleMedium)
                            if (state.personalRecords.isEmpty()) {
                                Text(
                                    text = "No PRs logged yet. Finish weighted working sets in the live runner to track estimated 1RM.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = cs.onSurfaceVariant
                                )
                            } else {
                                state.personalRecords.take(8).forEachIndexed { idx, pr ->
                                    if (idx > 0) HorizontalDivider(color = forge.border)
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(pr.exerciseName, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                            Text("Last: ${pr.achievedDate}", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                                        }
                                        Column(horizontalAlignment = Alignment.End) {
                                            Text(
                                                text = "e1RM ${String.format("%.1f", pr.estimated1RmKg)} kg",
                                                style = MaterialTheme.typography.titleSmall,
                                                color = forge.accentInk,
                                                fontWeight = FontWeight.ExtraBold
                                            )
                                            Text(
                                                text = "Max ${String.format("%.1f", pr.bestWeightKg)} kg × ${pr.bestReps}",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = cs.onSurfaceVariant
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Derived Achievements
                item {
                    val badges = listOf(
                        Triple("First Workout", completedSessions.isNotEmpty(), "Complete 1 workout"),
                        Triple("5-Session Builder", completedSessions.size >= 5, "Complete 5 sessions"),
                        Triple("50 Working Sets", totalSets >= 50, "Log 50 working sets"),
                        Triple("PR Tracker", state.personalRecords.isNotEmpty(), "Record your first PR")
                    )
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
                            Text("Derived Achievements", style = MaterialTheme.typography.titleMedium)
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                badges.forEach { (title, unlocked, desc) ->
                                    Surface(
                                        shape = RoundedCornerShape(12.dp),
                                        color = if (unlocked) forge.limeSoft else forge.surfaceMuted,
                                        border = BorderStroke(1.dp, if (unlocked) forge.lime else forge.border)
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                                        ) {
                                            Icon(
                                                imageVector = if (unlocked) Icons.Rounded.EmojiEvents else Icons.Rounded.CheckCircle,
                                                contentDescription = title,
                                                tint = if (unlocked) forge.accentInk else cs.onSurfaceVariant,
                                                modifier = Modifier.size(16.dp)
                                            )
                                            Column {
                                                Text(title, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                                                Text(desc, style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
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
private fun ProgressStatCol(label: String, value: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold)
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/**
 * M3 Nutrition Scanner (Barcode + Label/Photo via Backend Gemini Vision with mandatory User Confirmation)
 * & Contextual Nutrition Assistant (backed by server-side Gemini; fails closed cleanly when unconfigured).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ForgeNutritionScannerAndAssistantOverlay(
    state: ForgeUiState,
    onScanBarcode: suspend (String) -> Result<NutritionScanCandidate>,
    onScanImageUri: suspend (mode: String, uri: Uri, hint: String?) -> Result<NutritionScanCandidate>,
    onAskAssistant: suspend (String) -> Result<NutritionAssistantResponse>,
    onAskClientIntelligence: (suspend (String, String, List<Pair<String, String>>) -> Result<ClientIntelligenceReply>)? = null,
    onConfirmAndLogFood: (MealType, String, Double, Double, Double, Double) -> Unit,
    onClose: () -> Unit
) {
    BackHandler { onClose() }
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val scope = rememberCoroutineScope()

    var activePane by remember { mutableStateOf("SCANNER") }
    var barcodeInput by remember { mutableStateOf("") }
    var scanMode by remember { mutableStateOf("LABEL") }
    var scanBusy by remember { mutableStateOf(false) }
    var scanError by remember { mutableStateOf<String?>(null) }
    var candidate by remember { mutableStateOf<NutritionScanCandidate?>(null) }
    var editableName by remember { mutableStateOf("") }
    var editableKcal by remember { mutableStateOf("") }
    var editableProtein by remember { mutableStateOf("") }
    var editableCarbs by remember { mutableStateOf("") }
    var editableFat by remember { mutableStateOf("") }
    var selectedMealType by remember { mutableStateOf(MealType.LUNCH) }
    var loggedMessage by remember { mutableStateOf<String?>(null) }

    var questionInput by remember { mutableStateOf("") }
    var assistantLang by remember { mutableStateOf("en") }
    var assistantBusy by remember { mutableStateOf(false) }
    var assistantError by remember { mutableStateOf<String?>(null) }
    var assistantThread by remember { mutableStateOf<List<Triple<String, String, String>>>(emptyList()) } // role, text, meta

    val imagePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            scope.launch {
                scanBusy = true
                scanError = null
                loggedMessage = null
                val res = onScanImageUri(scanMode, uri, null)
                res.onSuccess { c ->
                    candidate = c
                    editableName = c.itemName
                    editableKcal = c.calories.toString()
                    editableProtein = c.proteinGrams.toString()
                    editableCarbs = c.carbsGrams.toString()
                    editableFat = c.fatsGrams.toString()
                }.onFailure { err ->
                    scanError = err.message ?: "Scan unavailable."
                }
                scanBusy = false
            }
        }
    }

    Surface(
        color = cs.background,
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(
                modifier = Modifier
                    .widthIn(max = 640.dp)
                    .fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = onClose,
                            modifier = Modifier
                                .size(48.dp)
                                .testTag("scanner_back_button")
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                        }
                        Column {
                            Text("Nutrition Scanner & AI", style = MaterialTheme.typography.headlineSmall)
                            Text(
                                text = "Barcode lookup, food label/photo scan & contextual nutrition Q&A",
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onSurfaceVariant
                            )
                        }
                    }
                }

                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = activePane == "SCANNER",
                            onClick = { activePane = "SCANNER" },
                            label = { Text("Food Scanner") },
                            leadingIcon = { Icon(Icons.Rounded.QrCodeScanner, contentDescription = null, modifier = Modifier.size(16.dp)) },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("pane_food_scanner")
                        )
                        FilterChip(
                            selected = activePane == "ASSISTANT",
                            onClick = { activePane = "ASSISTANT" },
                            label = { Text("Nutrition Assistant") },
                            leadingIcon = { Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp)) },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("pane_nutrition_assistant")
                        )
                    }
                }

                if (activePane == "SCANNER") {
                    item {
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
                                Text("1. Barcode Lookup (Open Food Facts)", style = MaterialTheme.typography.titleMedium)
                                OutlinedTextField(
                                    value = barcodeInput,
                                    onValueChange = { barcodeInput = it.filter { ch -> ch.isDigit() } },
                                    singleLine = true,
                                    label = { Text("EAN / UPC Barcode (8–14 digits)") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("scanner_barcode_input")
                                )
                                Button(
                                    enabled = !scanBusy && barcodeInput.length >= 8,
                                    onClick = {
                                        scope.launch {
                                            scanBusy = true
                                            scanError = null
                                            loggedMessage = null
                                            onScanBarcode(barcodeInput).onSuccess { c ->
                                                if (!c.found) {
                                                    scanError = "Barcode not found in Open Food Facts. Enter values manually."
                                                    candidate = null
                                                } else {
                                                    candidate = c
                                                    editableName = c.itemName
                                                    editableKcal = c.calories.toString()
                                                    editableProtein = c.proteinGrams.toString()
                                                    editableCarbs = c.carbsGrams.toString()
                                                    editableFat = c.fatsGrams.toString()
                                                }
                                            }.onFailure { err ->
                                                scanError = err.message ?: "Barcode lookup failed."
                                            }
                                            scanBusy = false
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = forge.lime,
                                        contentColor = Color(0xFF161616)
                                    ),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(48.dp)
                                        .testTag("scanner_barcode_lookup_button")
                                ) {
                                    Text("Lookup Barcode", fontWeight = FontWeight.Bold)
                                }

                                HorizontalDivider(color = forge.border)

                                Text("2. Food Label or Meal Photo Scan (Server Gemini Vision)", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    text = "Uses zero-permission Android Photo Picker. Server-side Gemini Vision returns draft values for your confirmation (fails closed when unconfigured).",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(
                                        enabled = !scanBusy,
                                        onClick = {
                                            scanMode = "LABEL"
                                            imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                        },
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(48.dp)
                                    ) {
                                        Icon(Icons.Rounded.PhotoLibrary, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text("Scan Label")
                                    }
                                    OutlinedButton(
                                        enabled = !scanBusy,
                                        onClick = {
                                            scanMode = "PHOTO"
                                            imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                        },
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(48.dp)
                                    ) {
                                        Icon(Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text("Scan Meal Photo")
                                    }
                                }

                                if (scanBusy) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                                        Text("Analyzing with FORGE backend...", style = MaterialTheme.typography.bodySmall)
                                    }
                                }
                                if (!scanError.isNullOrBlank()) {
                                    Surface(shape = MaterialTheme.shapes.medium, color = cs.errorContainer) {
                                        Text(
                                            text = scanError!!,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onErrorContainer,
                                            modifier = Modifier.padding(12.dp)
                                        )
                                    }
                                }
                                if (!loggedMessage.isNullOrBlank()) {
                                    Surface(shape = MaterialTheme.shapes.medium, color = forge.limeSoft) {
                                        Text(
                                            text = loggedMessage!!,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = forge.accentInk,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier.padding(12.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // Mandatory User Confirmation Card before logging scanned items
                    val currentCandidate = candidate
                    if (currentCandidate != null) {
                        item {
                            Card(
                                shape = MaterialTheme.shapes.large,
                                colors = CardDefaults.cardColors(containerColor = cs.surface),
                                border = BorderStroke(1.5.dp, forge.lime),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("scanner_confirmation_card")
                            ) {
                                Column(
                                    modifier = Modifier.padding(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Text("Confirm Nutrition Before Logging", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                    Text(
                                        text = "Source: ${currentCandidate.source} · Serving: ${currentCandidate.servingDescription} · Confidence: ${currentCandidate.confidence}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = forge.accentInk
                                    )
                                    Text(currentCandidate.notes, style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                                    OutlinedTextField(
                                        value = editableName,
                                        onValueChange = { editableName = it },
                                        singleLine = true,
                                        label = { Text("Food / Meal Name") },
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedTextField(
                                            value = editableKcal,
                                            onValueChange = { editableKcal = it },
                                            label = { Text("kcal") },
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                            modifier = Modifier.weight(1f)
                                        )
                                        OutlinedTextField(
                                            value = editableProtein,
                                            onValueChange = { editableProtein = it },
                                            label = { Text("Protein g") },
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                            modifier = Modifier.weight(1f)
                                        )
                                    }
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedTextField(
                                            value = editableCarbs,
                                            onValueChange = { editableCarbs = it },
                                            label = { Text("Carbs g") },
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                            modifier = Modifier.weight(1f)
                                        )
                                        OutlinedTextField(
                                            value = editableFat,
                                            onValueChange = { editableFat = it },
                                            label = { Text("Fat g") },
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                            modifier = Modifier.weight(1f)
                                        )
                                    }
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        MealType.entries.forEach { mt ->
                                            FilterChip(
                                                selected = selectedMealType == mt,
                                                onClick = { selectedMealType = mt },
                                                label = { Text(mt.label) }
                                            )
                                        }
                                    }
                                    Button(
                                        onClick = {
                                            onConfirmAndLogFood(
                                                selectedMealType,
                                                editableName.ifBlank { "Scanned Meal" },
                                                editableKcal.toDoubleOrNull() ?: 0.0,
                                                editableProtein.toDoubleOrNull() ?: 0.0,
                                                editableCarbs.toDoubleOrNull() ?: 0.0,
                                                editableFat.toDoubleOrNull() ?: 0.0
                                            )
                                            loggedMessage = "Saved \"$editableName\" to your ${selectedMealType.label} diary."
                                            candidate = null
                                        },
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = forge.lime,
                                            contentColor = Color(0xFF161616)
                                        ),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(48.dp)
                                            .testTag("scanner_confirm_log_button")
                                    ) {
                                        Text("Confirm & Add to Food Diary", fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                } else {
                    // Multi-turn English / Tamil Client AI Fitness & Nutrition Assistant
                    item {
                        Card(
                            shape = MaterialTheme.shapes.large,
                            colors = CardDefaults.cardColors(containerColor = cs.surface),
                            border = BorderStroke(1.dp, forge.border),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                                ) {
                                    Image(
                                        painter = painterResource(id = ForgeMediaHelper.assistantAvatarDrawable()),
                                        contentDescription = "FORGE AI Fitness & Nutrition Assistant",
                                        modifier = Modifier
                                            .size(48.dp)
                                            .clip(CircleShape)
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("FORGE AI Coach & Nutrition", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                        Text(
                                            text = "Grounded in your logged workouts & daily macros (EN / தமிழ்). Not medical advice.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onSurfaceVariant
                                        )
                                    }
                                }

                                // Language toggle (English / Tamil)
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    FilterChip(
                                        selected = assistantLang == "en",
                                        onClick = { assistantLang = "en" },
                                        label = { Text("English") },
                                        modifier = Modifier.testTag("assistant_lang_en")
                                    )
                                    FilterChip(
                                        selected = assistantLang == "ta",
                                        onClick = { assistantLang = "ta" },
                                        label = { Text("தமிழ் (Tamil)") },
                                        modifier = Modifier.testTag("assistant_lang_ta")
                                    )
                                }

                                val quickPrompts = if (assistantLang == "ta") {
                                    listOf(
                                        "இன்று மீதமுள்ள புரத இலக்கை எவ்வாறு அடைவது?",
                                        "சைவ உயர் புரத இரவு உணவு பரிந்துரை",
                                        "எனது வாராந்திர பயிற்சி நிலை சுருக்கம்"
                                    )
                                } else {
                                    listOf(
                                        "How can I hit my remaining protein today?",
                                        "High-protein South Indian vegetarian dinner ideas",
                                        "Summarize my training consistency this week"
                                    )
                                }

                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    quickPrompts.forEach { prompt ->
                                        FilterChip(
                                            selected = false,
                                            onClick = { questionInput = prompt },
                                            label = { Text(prompt, maxLines = 1) }
                                        )
                                    }
                                }

                                // Multi-turn thread bubbles with provenance pills
                                if (assistantThread.isNotEmpty()) {
                                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        assistantThread.takeLast(8).forEach { (role, text, meta) ->
                                            val isUser = role == "user"
                                            Surface(
                                                shape = RoundedCornerShape(12.dp),
                                                color = if (isUser) forge.surfaceMuted else forge.limeSoft,
                                                modifier = Modifier.fillMaxWidth()
                                            ) {
                                                Column(
                                                    modifier = Modifier.padding(12.dp),
                                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                                ) {
                                                    Text(
                                                        text = if (isUser) "You" else meta,
                                                        style = MaterialTheme.typography.labelSmall,
                                                        fontWeight = FontWeight.Bold,
                                                        color = if (isUser) cs.onSurfaceVariant else forge.accentInk
                                                    )
                                                    Text(text, style = MaterialTheme.typography.bodyMedium)
                                                }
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
                                        value = questionInput,
                                        onValueChange = { questionInput = it },
                                        label = { Text(if (assistantLang == "ta") "உணவு அல்லது பயிற்சி கேள்வி கேளுங்கள்" else "Ask about meals, macros, or workouts") },
                                        modifier = Modifier
                                            .weight(1f)
                                            .testTag("assistant_question_input")
                                    )
                                    IconButton(
                                        enabled = !assistantBusy && questionInput.trim().length >= 2,
                                        onClick = {
                                            val q = questionInput.trim()
                                            questionInput = ""
                                            val historyPairs = assistantThread.map { it.first to it.second }
                                            assistantThread = assistantThread + Triple("user", q, "You")
                                            scope.launch {
                                                assistantBusy = true
                                                assistantError = null
                                                val result = if (onAskClientIntelligence != null) {
                                                    onAskClientIntelligence(q, assistantLang, historyPairs)
                                                } else {
                                                    onAskAssistant(q).map { legacy ->
                                                        ClientIntelligenceReply(
                                                            reply = legacy.answer,
                                                            provider = "GEMINI",
                                                            provenance = "RECOMMENDATION",
                                                            language = assistantLang,
                                                            disclaimer = legacy.disclaimer
                                                        )
                                                    }
                                                }
                                                result.onSuccess { reply ->
                                                    val badge = "${reply.provenance} · ${reply.provider}"
                                                    assistantThread = assistantThread + Triple(
                                                        "assistant",
                                                        "${reply.reply}\n\n${reply.disclaimer}",
                                                        badge
                                                    )
                                                }.onFailure { err ->
                                                    assistantError = err.message ?: "Assistant unavailable."
                                                }
                                                assistantBusy = false
                                            }
                                        },
                                        modifier = Modifier
                                            .size(48.dp)
                                            .testTag("assistant_send_button")
                                    ) {
                                        Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send question")
                                    }
                                }

                                if (assistantBusy) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                                        Text("Asking FORGE Intelligence Layer...", style = MaterialTheme.typography.bodySmall)
                                    }
                                }
                                if (!assistantError.isNullOrBlank()) {
                                    Surface(shape = MaterialTheme.shapes.medium, color = cs.errorContainer) {
                                        Text(
                                            text = assistantError!!,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onErrorContainer,
                                            modifier = Modifier.padding(12.dp)
                                        )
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

/**
 * M3 Camera Form Coach Overlay:
 * Requests runtime CAMERA permission cleanly and runs deterministic tempo/rep cues
 * with honest disclosure (no fabricated pose estimation or medical claims).
 */
@Composable
fun ForgeCameraCoachOverlay(
    onClose: () -> Unit
) {
    BackHandler { onClose() }
    val context = LocalContext.current
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current

    var cameraGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        )
    }
    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        cameraGranted = granted
    }

    val drills = remember {
        listOf(
            Triple("Barbell Squat", "Legs", listOf("Brace core before descending", "Knees track over toes", "Control 3s eccentric, drive up strong")),
            Triple("Push-Up", "Chest", listOf("Keep ribs tucked and glutes braced", "Elbows ~45° from torso", "Full lockout at the top")),
            Triple("Romanian Deadlift", "Posterior", listOf("Soft knee bend, push hips back", "Keep bar close to shins", "Stop when hamstrings reach full stretch")),
            Triple("Forearm Plank", "Core", listOf("Stack elbows under shoulders", "Avoid lower-back sag", "Steady nasal breathing"))
        )
    }
    var selectedIdx by remember { mutableIntStateOf(0) }
    var tempoRunning by remember { mutableStateOf(false) }
    var repCount by remember { mutableIntStateOf(0) }
    var phaseText by remember { mutableStateOf("Ready") }

    LaunchedEffect(tempoRunning) {
        if (!tempoRunning) {
            phaseText = "Ready"
            return@LaunchedEffect
        }
        while (tempoRunning) {
            phaseText = "Lower · 3s controlled eccentric"
            delay(3000)
            phaseText = "Pause · 1s tension at bottom"
            delay(1000)
            phaseText = "Drive Up · 2s explosive concentric"
            delay(2000)
            repCount += 1
        }
    }

    val activeDrill = drills[selectedIdx]

    Surface(
        color = cs.background,
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(
                modifier = Modifier
                    .widthIn(max = 640.dp)
                    .fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = onClose,
                            modifier = Modifier
                                .size(48.dp)
                                .testTag("coach_back_button")
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                        }
                        Column {
                            Text("Form Coach & Tempo Cadence", style = MaterialTheme.typography.headlineSmall)
                            Text(
                                text = "Structured cues, camera permission check & deterministic rep tempo",
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onSurfaceVariant
                            )
                        }
                    }
                }

                item {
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
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Icon(Icons.Rounded.WarningAmber, contentDescription = "Coaching disclosure", tint = forge.accentInk)
                                Text("Honest Capability Boundary", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            }
                            Text(
                                text = "Deterministic tempo cadence and posture checklist mode. Automated ML joint-angle detection is not fabricated in this build; stop immediately if you feel sharp pain.",
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onSurfaceVariant
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = if (cameraGranted) "Camera Permission: Granted" else "Camera Permission: Not granted",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = if (cameraGranted) forge.accentInk else cs.onSurfaceVariant
                                )
                                if (!cameraGranted) {
                                    OutlinedButton(
                                        onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) },
                                        modifier = Modifier.height(48.dp)
                                    ) {
                                        Icon(Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text("Allow Camera")
                                    }
                                }
                            }
                        }
                    }
                }

                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        drills.forEachIndexed { idx, (name, _, _) ->
                            FilterChip(
                                selected = selectedIdx == idx,
                                onClick = {
                                    selectedIdx = idx
                                    tempoRunning = false
                                    repCount = 0
                                },
                                label = { Text(name.substringBefore(" ")) }
                            )
                        }
                    }
                }

                item {
                    Card(
                        shape = MaterialTheme.shapes.large,
                        colors = CardDefaults.cardColors(containerColor = cs.surface),
                        border = BorderStroke(1.dp, forge.border),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Image(
                                    painter = painterResource(id = ForgeMediaHelper.exerciseHeroForSection(activeDrill.second)),
                                    contentDescription = activeDrill.first,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .size(64.dp)
                                        .clip(RoundedCornerShape(14.dp))
                                )
                                Column {
                                    Text(activeDrill.first, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                                    Text("Focus: ${activeDrill.second}", style = MaterialTheme.typography.bodySmall, color = forge.accentInk)
                                }
                            }
                            activeDrill.third.forEach { cue ->
                                Text("• $cue", style = MaterialTheme.typography.bodyMedium)
                            }
                            HorizontalDivider(color = forge.border)
                            Surface(
                                shape = MaterialTheme.shapes.medium,
                                color = if (tempoRunning) forge.limeSoft else forge.surfaceMuted,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    modifier = Modifier.padding(14.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Icon(Icons.Rounded.Timer, contentDescription = "Tempo phase", tint = forge.accentInk)
                                    Text(phaseText, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                    Text("Completed tempo reps: $repCount", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    onClick = { tempoRunning = !tempoRunning },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = forge.lime,
                                        contentColor = Color(0xFF161616)
                                    ),
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(48.dp)
                                        .testTag("coach_toggle_tempo_button")
                                ) {
                                    Text(if (tempoRunning) "Pause Tempo" else "Start 3-1-2 Tempo", fontWeight = FontWeight.Bold)
                                }
                                OutlinedButton(
                                    onClick = {
                                        tempoRunning = false
                                        repCount = 0
                                    },
                                    modifier = Modifier.height(48.dp)
                                ) {
                                    Text("Reset")
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
