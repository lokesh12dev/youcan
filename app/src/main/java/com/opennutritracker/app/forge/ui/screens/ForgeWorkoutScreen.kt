package com.opennutritracker.app.forge.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Timer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opennutritracker.app.forge.model.ExerciseCatalogEntry
import com.opennutritracker.app.forge.model.ForgeWorkoutAnalytics
import com.opennutritracker.app.forge.model.PersonalRecordSummary
import com.opennutritracker.app.forge.model.WorkoutCategory
import com.opennutritracker.app.forge.model.WorkoutPlanExercise
import com.opennutritracker.app.forge.model.WorkoutPlanRecord
import com.opennutritracker.app.forge.model.WorkoutSessionRecord
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.LoadState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ForgeLiveWorkoutOverlay(
    draft: WorkoutSessionRecord,
    elapsedSec: Int,
    restRemainingSec: Int,
    restTotalSec: Int,
    isMetric: Boolean,
    history: List<WorkoutSessionRecord>,
    exercisesState: LoadState<List<ExerciseCatalogEntry>>,
    onCloseOverlay: () -> Unit,
    onAddExercise: (String, String) -> Unit,
    onAddSet: (String) -> Unit,
    onUpdateSet: (exerciseId: String, setId: String, reps: Int?, weightKg: Double?, isWarmup: Boolean?, completed: Boolean?, rpe: Double?) -> Unit,
    onUpdateNotes: (String) -> Unit = {},
    onStartRestTimer: (Int) -> Unit,
    onAdjustRestTimer: (Int) -> Unit,
    onSkipRestTimer: () -> Unit,
    onFinishWorkout: () -> Unit,
    onDiscardDraft: () -> Unit
) {
    BackHandler(onBack = onCloseOverlay)

    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var showAddExerciseSheet by remember { mutableStateOf(false) }
    var showDiscardConfirm by remember { mutableStateOf(false) }

    Surface(
        color = cs.background,
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Column(
                modifier = Modifier
                    .widthIn(max = 640.dp)
                    .fillMaxSize()
            ) {
                // Top Bar
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        IconButton(
                            onClick = onCloseOverlay,
                            modifier = Modifier
                                .size(48.dp)
                                .testTag("runner_back_button")
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Minimize workout")
                        }
                        Column {
                            Text(draft.title, style = MaterialTheme.typography.titleMedium, maxLines = 1)
                            Text(
                                text = "${draft.categoryEnum.label} · ${ForgeWorkoutAnalytics.formatDuration(elapsedSec)}",
                                style = MaterialTheme.typography.labelMedium,
                                color = forge.accentInk
                            )
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        TextButton(
                            onClick = { showDiscardConfirm = true },
                            modifier = Modifier.testTag("runner_discard_button")
                        ) {
                            Text("Discard", color = cs.error)
                        }
                        Button(
                            onClick = onFinishWorkout,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = forge.lime,
                                contentColor = Color(0xFF161616)
                            ),
                            modifier = Modifier
                                .height(48.dp)
                                .testTag("runner_finish_button")
                        ) {
                            Icon(Icons.Rounded.Check, contentDescription = "Finish workout")
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Finish", fontWeight = FontWeight.ExtraBold)
                        }
                    }
                }

                // Interactive Rest Timer Card
                Card(
                    shape = MaterialTheme.shapes.medium,
                    colors = CardDefaults.cardColors(
                        containerColor = if (restRemainingSec > 0) forge.limeSoft else cs.surface
                    ),
                    border = BorderStroke(1.dp, if (restRemainingSec > 0) forge.lime else forge.border),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.Timer, contentDescription = "Rest timer", tint = forge.accentInk)
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = if (restRemainingSec > 0) {
                                        "Rest Countdown: ${ForgeWorkoutAnalytics.formatDuration(restRemainingSec)} / ${restTotalSec}s"
                                    } else {
                                        "Rest Timer (auto-starts on set check)"
                                    },
                                    style = MaterialTheme.typography.titleSmall
                                )
                            }
                            if (restRemainingSec > 0) {
                                TextButton(onClick = onSkipRestTimer) {
                                    Text("Skip")
                                }
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            if (restRemainingSec > 0) {
                                OutlinedButton(
                                    onClick = { onAdjustRestTimer(-15) },
                                    contentPadding = PaddingValues(horizontal = 10.dp),
                                    modifier = Modifier.height(40.dp)
                                ) { Text("-15s") }
                                OutlinedButton(
                                    onClick = { onAdjustRestTimer(15) },
                                    contentPadding = PaddingValues(horizontal = 10.dp),
                                    modifier = Modifier.height(40.dp)
                                ) { Text("+15s") }
                            } else {
                                listOf(30, 60, 90, 120).forEach { preset ->
                                    FilterChip(
                                        selected = restTotalSec == preset,
                                        onClick = { onStartRestTimer(preset) },
                                        label = { Text("${preset}s") }
                                    )
                                }
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(10.dp))

                LazyColumn(
                    modifier = Modifier.weight(1f),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    items(draft.exercises, key = { it.id }) { ex ->
                        val overloadHint = remember(ex.exerciseName, history) {
                            ForgeWorkoutAnalytics.progressiveOverloadHint(ex.exerciseName, history)
                        }
                        Card(
                            shape = MaterialTheme.shapes.large,
                            colors = CardDefaults.cardColors(containerColor = cs.surface),
                            border = BorderStroke(1.dp, forge.border),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text(ex.exerciseName, style = MaterialTheme.typography.titleMedium)
                                if (ex.muscleGroup.isNotBlank()) {
                                    Text(
                                        text = ex.muscleGroup,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = cs.onSurfaceVariant
                                    )
                                }
                                if (overloadHint != null) {
                                    Surface(
                                        shape = CircleShape,
                                        color = forge.limeSoft
                                    ) {
                                        Text(
                                            text = overloadHint,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = forge.accentInk,
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                                        )
                                    }
                                }

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text("Set", style = MaterialTheme.typography.labelSmall, modifier = Modifier.width(40.dp))
                                    Text(if (isMetric) "kg" else "lb", style = MaterialTheme.typography.labelSmall, modifier = Modifier.width(72.dp))
                                    Text("Reps", style = MaterialTheme.typography.labelSmall, modifier = Modifier.width(64.dp))
                                    Text("RPE", style = MaterialTheme.typography.labelSmall, modifier = Modifier.width(50.dp))
                                    Text("Done", style = MaterialTheme.typography.labelSmall, modifier = Modifier.width(44.dp))
                                }

                                ex.sets.forEach { set ->
                                    val displayWeight = if (isMetric) set.weightKg else (set.weightKg * 2.20462)
                                    var weightText by remember(set.id, set.weightKg, isMetric) {
                                        mutableStateOf(
                                            if (displayWeight % 1.0 == 0.0) displayWeight.toInt().toString()
                                            else String.format("%.1f", displayWeight)
                                        )
                                    }
                                    var repsText by remember(set.id, set.reps) { mutableStateOf(set.reps.toString()) }

                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Surface(
                                            onClick = { onUpdateSet(ex.id, set.id, null, null, !set.isWarmup, null, null) },
                                            shape = RoundedCornerShape(8.dp),
                                            color = if (set.isWarmup) forge.limeSoft else forge.surfaceMuted,
                                            modifier = Modifier.size(40.dp)
                                        ) {
                                            Box(contentAlignment = Alignment.Center) {
                                                Text(
                                                    text = if (set.isWarmup) "W" else "${set.setOrder}",
                                                    fontWeight = FontWeight.Bold
                                                )
                                            }
                                        }

                                        OutlinedTextField(
                                            value = weightText,
                                            onValueChange = { raw ->
                                                weightText = raw
                                                val parsed = raw.toDoubleOrNull()
                                                if (parsed != null) {
                                                    val kg = if (isMetric) parsed else parsed / 2.20462
                                                    onUpdateSet(ex.id, set.id, null, kg, null, null, null)
                                                }
                                            },
                                            singleLine = true,
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                            modifier = Modifier.width(72.dp)
                                        )

                                        OutlinedTextField(
                                            value = repsText,
                                            onValueChange = { raw ->
                                                repsText = raw
                                                val parsed = raw.toIntOrNull()
                                                if (parsed != null) {
                                                    onUpdateSet(ex.id, set.id, parsed, null, null, null, null)
                                                }
                                            },
                                            singleLine = true,
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                            modifier = Modifier.width(64.dp)
                                        )

                                        // Cycle RPE: null -> 7 -> 8 -> 9 -> 10 -> null (auto-derives RIR = 10 - RPE)
                                        Surface(
                                            onClick = {
                                                val nextRpe = when (set.rpe?.toInt()) {
                                                    null -> 7.0
                                                    7 -> 8.0
                                                    8 -> 9.0
                                                    9 -> 10.0
                                                    else -> 0.0 // 0.0 clears RPE
                                                }
                                                onUpdateSet(ex.id, set.id, null, null, null, null, nextRpe)
                                            },
                                            shape = RoundedCornerShape(8.dp),
                                            color = if (set.rpe != null) forge.limeSoft else forge.surfaceMuted,
                                            modifier = Modifier
                                                .width(50.dp)
                                                .height(44.dp)
                                        ) {
                                            Column(
                                                horizontalAlignment = Alignment.CenterHorizontally,
                                                verticalArrangement = Arrangement.Center
                                            ) {
                                                Text(
                                                    text = set.rpe?.let { "${it.toInt()}" } ?: "—",
                                                    style = MaterialTheme.typography.labelMedium,
                                                    fontWeight = FontWeight.Bold,
                                                    color = if (set.rpe != null) forge.accentInk else cs.onSurfaceVariant
                                                )
                                                if (set.rir != null) {
                                                    Text(
                                                        text = "${set.rir}RIR",
                                                        style = MaterialTheme.typography.labelSmall,
                                                        fontSize = 9.sp,
                                                        color = cs.onSurfaceVariant
                                                    )
                                                }
                                            }
                                        }

                                        Checkbox(
                                            checked = set.completed,
                                            onCheckedChange = { checked ->
                                                onUpdateSet(ex.id, set.id, null, null, null, checked, null)
                                            },
                                            colors = CheckboxDefaults.colors(
                                                checkedColor = forge.lime,
                                                checkmarkColor = Color(0xFF161616)
                                            ),
                                            modifier = Modifier.size(44.dp)
                                        )
                                    }
                                }

                                TextButton(
                                    onClick = { onAddSet(ex.id) },
                                    modifier = Modifier.align(Alignment.Start)
                                ) {
                                    Icon(Icons.Rounded.Add, contentDescription = "Add set")
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Add Set")
                                }
                            }
                        }
                    }

                    item {
                        var notesText by remember(draft.id, draft.notes) { mutableStateOf(draft.notes.orEmpty()) }
                        OutlinedTextField(
                            value = notesText,
                            onValueChange = {
                                notesText = it
                                onUpdateNotes(it)
                            },
                            label = { Text("Workout notes (energy, grip, cues)") },
                            maxLines = 3,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("runner_notes_input")
                        )
                    }

                    item {
                        OutlinedButton(
                            onClick = { showAddExerciseSheet = true },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                                .testTag("runner_add_exercise_button")
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = "Add exercise")
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Add Exercise")
                        }
                    }
                }
            }
        }
    }

    if (showAddExerciseSheet) {
        ModalBottomSheet(onDismissRequest = { showAddExerciseSheet = false }) {
            var search by remember { mutableStateOf("") }
            var customName by remember { mutableStateOf("") }
            val catalog = (exercisesState as? LoadState.Success)?.data.orEmpty()
            val matches = remember(search, catalog) {
                val q = search.trim().lowercase()
                catalog.filter {
                    q.isEmpty() || it.name.lowercase().contains(q) || it.muscleGroup.lowercase().contains(q)
                }.take(40)
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text("Add Exercise", style = MaterialTheme.typography.headlineSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = customName,
                        onValueChange = { customName = it },
                        singleLine = true,
                        label = { Text("Quick custom movement") },
                        modifier = Modifier.weight(1f)
                    )
                    Button(
                        onClick = {
                            if (customName.isNotBlank()) {
                                onAddExercise(customName, "Custom")
                                showAddExerciseSheet = false
                            }
                        },
                        modifier = Modifier.height(48.dp)
                    ) { Text("Add") }
                }
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    singleLine = true,
                    label = { Text("Filter exercise library") },
                    modifier = Modifier.fillMaxWidth()
                )
                LazyColumn(modifier = Modifier.height(260.dp)) {
                    items(matches, key = { it.id }) { ex ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    onAddExercise(ex.name, ex.muscleGroup)
                                    showAddExerciseSheet = false
                                }
                                .padding(vertical = 10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(ex.name, style = MaterialTheme.typography.bodyLarge)
                                Text(ex.muscleGroup, style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                            }
                            Icon(Icons.Rounded.Add, contentDescription = "Pick ${ex.name}")
                        }
                    }
                }
                Spacer(modifier = Modifier.height(12.dp))
            }
        }
    }

    if (showDiscardConfirm) {
        AlertDialog(
            onDismissRequest = { showDiscardConfirm = false },
            title = { Text("Discard workout draft?") },
            text = { Text("This active session draft will be cleared without saving sets to your history.") },
            confirmButton = {
                TextButton(
                    onClick = {
                        showDiscardConfirm = false
                        onDiscardDraft()
                    }
                ) { Text("Discard", color = cs.error) }
            },
            dismissButton = {
                TextButton(onClick = { showDiscardConfirm = false }) { Text("Keep Training") }
            }
        )
    }
}

@Composable
fun WorkoutCompletionSummaryDialog(
    completed: WorkoutSessionRecord,
    isMetric: Boolean,
    onDismiss: () -> Unit
) {
    val forge = LocalForgeColors.current
    AlertDialog(
        onDismissRequest = onDismiss,
        icon = {
            Icon(
                Icons.Rounded.EmojiEvents,
                contentDescription = "Workout complete",
                tint = forge.accentInk,
                modifier = Modifier.size(32.dp)
            )
        },
        title = { Text("Workout Complete", fontWeight = FontWeight.ExtraBold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(completed.title, style = MaterialTheme.typography.titleMedium)
                HorizontalDivider()
                SummaryLine("Duration", ForgeWorkoutAnalytics.formatDuration(completed.durationSec))
                SummaryLine("Working Sets", "${completed.workingSetCount}")
                SummaryLine("Total Volume", ForgeWorkoutAnalytics.formatWeight(completed.totalVolumeKg, isMetric))
                SummaryLine("Estimated Burn", "${completed.caloriesBurned} kcal")
            }
        },
        confirmButton = {
            Button(
                onClick = onDismiss,
                colors = ButtonDefaults.buttonColors(
                    containerColor = forge.lime,
                    contentColor = Color(0xFF161616)
                )
            ) { Text("Done", fontWeight = FontWeight.Bold) }
        }
    )
}

@Composable
private fun SummaryLine(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, fontWeight = FontWeight.Bold)
    }
}

@Composable
fun WorkoutPlansOverlay(
    plans: List<WorkoutPlanRecord>,
    onStartPlan: (WorkoutPlanRecord) -> Unit,
    onCreatePlan: (String, WorkoutCategory, List<WorkoutPlanExercise>) -> Unit,
    onClose: () -> Unit
) {
    BackHandler(onBack = onClose)
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var showCreateDialog by remember { mutableStateOf(false) }

    Surface(
        color = cs.background,
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onClose, modifier = Modifier.size(48.dp)) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                    }
                    Text("Workout Plans & Splits", style = MaterialTheme.typography.titleLarge)
                }
                TextButton(onClick = { showCreateDialog = true }) {
                    Text("+ New Split")
                }
            }

            LazyColumn(
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(plans, key = { it.clientId }) { plan ->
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
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(plan.name, style = MaterialTheme.typography.titleMedium)
                                    Text(
                                        "${plan.scheduledDaysCsv} · ${plan.exercises.size} exercises",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = cs.onSurfaceVariant
                                    )
                                }
                                Button(
                                    onClick = { onStartPlan(plan) },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = forge.lime,
                                        contentColor = Color(0xFF161616)
                                    ),
                                    modifier = Modifier.height(48.dp)
                                ) {
                                    Icon(Icons.Rounded.PlayArrow, contentDescription = "Start ${plan.name}")
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Start", fontWeight = FontWeight.Bold)
                                }
                            }
                            plan.exercises.forEach { ex ->
                                Text(
                                    text = "• ${ex.exerciseName} (${ex.targetSets} x ${ex.targetReps})",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showCreateDialog) {
        var name by remember { mutableStateOf("") }
        var category by remember { mutableStateOf(WorkoutCategory.FULL_BODY) }
        var ex1 by remember { mutableStateOf("Barbell Back Squat") }
        var ex2 by remember { mutableStateOf("Dumbbell Bench Press") }
        AlertDialog(
            onDismissRequest = { showCreateDialog = false },
            title = { Text("Create Workout Split") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Split name") }, singleLine = true)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(WorkoutCategory.FULL_BODY, WorkoutCategory.UPPER, WorkoutCategory.LOWER).forEach { cat ->
                            FilterChip(selected = category == cat, onClick = { category = cat }, label = { Text(cat.label) })
                        }
                    }
                    OutlinedTextField(value = ex1, onValueChange = { ex1 = it }, label = { Text("Primary exercise") }, singleLine = true)
                    OutlinedTextField(value = ex2, onValueChange = { ex2 = it }, label = { Text("Secondary exercise") }, singleLine = true)
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onCreatePlan(
                            name.ifBlank { "Custom Split" },
                            category,
                            listOf(
                                WorkoutPlanExercise("e1", ex1.ifBlank { "Squat" }, "", 3, 10, 40.0),
                                WorkoutPlanExercise("e2", ex2.ifBlank { "Press" }, "", 3, 10, 30.0)
                            )
                        )
                        showCreateDialog = false
                    }
                ) { Text("Create") }
            },
            dismissButton = {
                TextButton(onClick = { showCreateDialog = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
fun WorkoutHistoryOverlay(
    workouts: List<WorkoutSessionRecord>,
    personalRecords: List<PersonalRecordSummary>,
    isMetric: Boolean,
    onDeleteWorkout: (WorkoutSessionRecord) -> Unit,
    onClose: () -> Unit
) {
    BackHandler(onBack = onClose)
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current

    Surface(
        color = cs.background,
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onClose, modifier = Modifier.size(48.dp)) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                }
                Text("History & Personal Records", style = MaterialTheme.typography.titleLarge)
            }

            LazyColumn(
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                item {
                    Text("Estimated 1RM Personal Records (Epley)", style = MaterialTheme.typography.titleMedium)
                }
                if (personalRecords.isEmpty()) {
                    item {
                        Text(
                            "Complete weighted sets in a workout to calculate estimated 1RM personal records.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = cs.onSurfaceVariant
                        )
                    }
                } else {
                    items(personalRecords.take(10), key = { it.exerciseName }) { pr ->
                        Card(
                            shape = MaterialTheme.shapes.medium,
                            colors = CardDefaults.cardColors(containerColor = cs.surface),
                            border = BorderStroke(1.dp, forge.border)
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(14.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(pr.exerciseName, style = MaterialTheme.typography.titleSmall)
                                    Text(
                                        "Best set: ${ForgeWorkoutAnalytics.formatWeight(pr.bestWeightKg, isMetric)} x ${pr.bestReps} (${pr.achievedDate})",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = cs.onSurfaceVariant
                                    )
                                }
                                Text(
                                    "1RM ${ForgeWorkoutAnalytics.formatWeight(pr.estimated1RmKg, isMetric)}",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = forge.accentInk,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }

                item {
                    Spacer(modifier = Modifier.height(6.dp))
                    Text("Workout History (${workouts.size})", style = MaterialTheme.typography.titleMedium)
                }

                items(workouts, key = { it.clientId }) { wk ->
                    Card(
                        shape = MaterialTheme.shapes.medium,
                        colors = CardDefaults.cardColors(containerColor = cs.surface),
                        border = BorderStroke(1.dp, forge.border)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(wk.title, style = MaterialTheme.typography.titleSmall)
                                Text(
                                    "${wk.performedDate} · ${wk.categoryEnum.label} · ${wk.workingSetCount} sets · ${wk.caloriesBurned} kcal",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant
                                )
                            }
                            IconButton(onClick = { onDeleteWorkout(wk) }, modifier = Modifier.size(48.dp)) {
                                Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete session")
                            }
                        }
                    }
                }
            }
        }
    }
}
