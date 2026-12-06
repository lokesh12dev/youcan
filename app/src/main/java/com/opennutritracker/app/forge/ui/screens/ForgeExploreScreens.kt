package com.opennutritracker.app.forge.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.Calculate
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.DeleteForever
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.MailOutline
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarOutline
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AlertDialog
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
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.opennutritracker.app.data.local.UserProfileEntity
import com.opennutritracker.app.domain.calc.BMICalc
import com.opennutritracker.app.domain.calc.TDEECalc
import com.opennutritracker.app.domain.model.AppThemeMode
import com.opennutritracker.app.domain.model.Gender
import com.opennutritracker.app.domain.model.PalCategory
import com.opennutritracker.app.domain.model.WeightGoal
import com.opennutritracker.app.forge.data.ForgeClerkBridge
import com.opennutritracker.app.forge.data.ForgeMediaHelper
import com.opennutritracker.app.forge.model.ClerkBackendStatus
import com.opennutritracker.app.forge.model.CloudinaryBackendStatus
import com.opennutritracker.app.forge.model.ExerciseCatalogEntry
import com.opennutritracker.app.forge.model.ForgeExperienceLevel
import com.opennutritracker.app.forge.model.ForgeOnboardingGoal
import com.opennutritracker.app.forge.model.ForgeOnboardingProfile
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Directions
import androidx.compose.ui.platform.LocalContext
import com.opennutritracker.app.forge.model.ForgeSession
import com.opennutritracker.app.forge.model.ForgeSmartExerciseMatcher
import com.opennutritracker.app.forge.model.ForgeWorkoutAnalytics
import com.opennutritracker.app.forge.model.GymDirectoryEntry
import com.opennutritracker.app.forge.model.LearnContentItem
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.ForgeUiState
import com.opennutritracker.app.forge.viewmodel.LoadState
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ForgeExercisesTab(
    state: ForgeUiState,
    onLoadExercises: (String, String) -> Unit,
    onToggleFavorite: (String) -> Unit = {},
    onAddCustomExercise: (String, String, String, String) -> Unit = { _, _, _, _ -> },
    onSubmitFeedback: suspend (String, String, Boolean) -> String
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var query by remember(state.exerciseQuery) { mutableStateOf(state.exerciseQuery) }
    var equipmentFilter by remember { mutableStateOf("All") }
    var difficultyFilter by remember { mutableStateOf("All") }
    var locationFilter by remember { mutableStateOf("All") }
    var favoritesOnly by remember { mutableStateOf(false) }
    var selectedExercise by remember { mutableStateOf<ExerciseCatalogEntry?>(null) }
    var showCreateCustom by remember { mutableStateOf(false) }

    val sections = listOf("All", "Chest", "Back", "Legs and Glutes", "Shoulders", "Arms", "Core", "Full Body and Functional")
    val equipments = listOf("All", "Barbell", "Dumbbell", "Bodyweight", "Machine", "Cable", "Kettlebell")
    val difficulties = listOf("All", "Beginner", "Intermediate", "Advanced")
    val locations = listOf("All", "Home", "Gym")

    fun inferEquipment(ex: ExerciseCatalogEntry): String = ForgeSmartExerciseMatcher.inferEquipment(ex)
    fun isHomeFriendly(ex: ExerciseCatalogEntry): Boolean = ForgeSmartExerciseMatcher.isHomeFriendly(ex)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(cs.background),
        contentAlignment = Alignment.TopCenter
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 640.dp)
                .fillMaxSize()
                .padding(horizontal = 16.dp, vertical = 12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Exercises", style = MaterialTheme.typography.headlineLarge)
                    Text(
                        text = "Smart biomechanical search, difficulty & custom movements",
                        style = MaterialTheme.typography.bodySmall,
                        color = cs.onSurfaceVariant
                    )
                }
                OutlinedButton(
                    onClick = { showCreateCustom = true },
                    modifier = Modifier
                        .height(48.dp)
                        .testTag("exercises_add_custom_button")
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = "Add custom exercise", modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Custom")
                }
            }
            Spacer(modifier = Modifier.height(10.dp))

            OutlinedTextField(
                value = query,
                onValueChange = {
                    query = it
                    onLoadExercises(state.exerciseSectionFilter, "")
                },
                singleLine = true,
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = "Search exercises") },
                label = { Text("Try \"knee friendly home glutes\" or \"beginner back\"") },
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("exercises_search_field")
            )

            Spacer(modifier = Modifier.height(8.dp))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                sections.forEach { sec ->
                    FilterChip(
                        selected = state.exerciseSectionFilter == sec,
                        onClick = { onLoadExercises(sec, "") },
                        label = { Text(sec) }
                    )
                }
            }

            Spacer(modifier = Modifier.height(4.dp))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                FilterChip(
                    selected = favoritesOnly,
                    onClick = { favoritesOnly = !favoritesOnly },
                    leadingIcon = {
                        Icon(
                            if (favoritesOnly) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                            contentDescription = "Favorites only",
                            modifier = Modifier.size(16.dp)
                        )
                    },
                    label = { Text("Favorites (${state.favoriteExerciseIds.size})") },
                    modifier = Modifier.testTag("exercises_favorites_chip")
                )
                difficulties.filter { it != "All" }.forEach { diff ->
                    FilterChip(
                        selected = difficultyFilter == diff,
                        onClick = { difficultyFilter = if (difficultyFilter == diff) "All" else diff },
                        label = { Text(diff) }
                    )
                }
                locations.forEach { loc ->
                    FilterChip(
                        selected = locationFilter == loc,
                        onClick = { locationFilter = loc },
                        label = { Text(if (loc == "All") "Any Setting" else loc) }
                    )
                }
                equipments.filter { it != "All" }.forEach { eq ->
                    FilterChip(
                        selected = equipmentFilter == eq,
                        onClick = { equipmentFilter = if (equipmentFilter == eq) "All" else eq },
                        label = { Text(eq) }
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            when (val load = state.exercisesState) {
                is LoadState.Loading, LoadState.Idle -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                }
                is LoadState.Error -> {
                    Text(load.message, color = cs.error)
                }
                is LoadState.Success -> {
                    val combinedCatalog = remember(load.data, state.customExercises) {
                        state.customExercises + load.data
                    }
                    val ranked = remember(
                        combinedCatalog,
                        query,
                        equipmentFilter,
                        difficultyFilter,
                        locationFilter,
                        favoritesOnly,
                        state.favoriteExerciseIds
                    ) {
                        ForgeSmartExerciseMatcher.rankExercises(
                            catalog = combinedCatalog,
                            rawQuery = query,
                            equipmentFilter = equipmentFilter,
                            difficultyFilter = difficultyFilter,
                            locationFilter = locationFilter,
                            favoriteIds = state.favoriteExerciseIds,
                            favoritesOnly = favoritesOnly
                        )
                    }
                    Text(
                        text = "${ranked.size} movements shown${if (query.isNotBlank()) " · Smart-ranked" else ""}",
                        style = MaterialTheme.typography.labelSmall,
                        color = cs.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        contentPadding = PaddingValues(bottom = 16.dp)
                    ) {
                        items(ranked, key = { "${it.entry.id}_${it.entry.name}" }) { match ->
                            val ex = match.entry
                            val isFav = state.favoriteExerciseIds.contains(ex.id)
                            Card(
                                onClick = { selectedExercise = ex },
                                shape = MaterialTheme.shapes.medium,
                                colors = CardDefaults.cardColors(containerColor = cs.surface),
                                border = BorderStroke(1.dp, forge.border),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Image(
                                        painter = painterResource(
                                            id = ForgeMediaHelper.anatomyDrawableForSection("${ex.section} ${ex.muscleGroup}")
                                        ),
                                        contentDescription = "Target muscle anatomy for ${ex.name}",
                                        contentScale = ContentScale.Fit,
                                        modifier = Modifier
                                            .size(44.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(forge.surfaceMuted)
                                            .padding(4.dp)
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(ex.name, style = MaterialTheme.typography.titleSmall)
                                        Text(
                                            text = "${ex.section} · ${match.equipment} · ${match.difficulty}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onSurfaceVariant
                                        )
                                        if (!match.matchedReason.isNullOrBlank()) {
                                            Text(
                                                text = match.matchedReason,
                                                style = MaterialTheme.typography.labelSmall,
                                                color = forge.accentInk,
                                                fontWeight = FontWeight.SemiBold
                                            )
                                        }
                                    }
                                    IconButton(
                                        onClick = { onToggleFavorite(ex.id) },
                                        modifier = Modifier.size(48.dp)
                                    ) {
                                        Icon(
                                            imageVector = if (isFav) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                                            contentDescription = if (isFav) "Remove favorite" else "Favorite exercise",
                                            tint = if (isFav) forge.accentInk else cs.onSurfaceVariant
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

    if (showCreateCustom) {
        var customName by remember { mutableStateOf("") }
        var customSection by remember { mutableStateOf("Chest") }
        var customMuscle by remember { mutableStateOf("") }
        var customNotes by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showCreateCustom = false },
            title = { Text("Create Custom Exercise") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = customName,
                        onValueChange = { customName = it },
                        singleLine = true,
                        label = { Text("Exercise name") },
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        sections.filter { it != "All" }.forEach { sec ->
                            FilterChip(
                                selected = customSection == sec,
                                onClick = { customSection = sec },
                                label = { Text(sec) }
                            )
                        }
                    }
                    OutlinedTextField(
                        value = customMuscle,
                        onValueChange = { customMuscle = it },
                        singleLine = true,
                        label = { Text("Primary muscles") },
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = customNotes,
                        onValueChange = { customNotes = it },
                        label = { Text("Form cues / equipment notes") },
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    enabled = customName.trim().length >= 2,
                    onClick = {
                        onAddCustomExercise(customName, customSection, customMuscle, customNotes)
                        showCreateCustom = false
                    }
                ) {
                    Text("Save Exercise")
                }
            },
            dismissButton = {
                TextButton(onClick = { showCreateCustom = false }) { Text("Cancel") }
            }
        )
    }

    if (selectedExercise != null) {
        val ex = selectedExercise!!
        val scope = rememberCoroutineScope()
        val allCatalog = (state.exercisesState as? LoadState.Success)?.data.orEmpty()
        val alternatives = remember(ex.id, allCatalog) {
            allCatalog.filter { it.id != ex.id && it.section.equals(ex.section, ignoreCase = true) }.take(3)
        }
        val isFav = state.favoriteExerciseIds.contains(ex.id)
        val eqTag = inferEquipment(ex)
        var feltZone by remember(ex.id) { mutableStateOf(ex.muscleGroup.ifBlank { "Target Muscle" }) }
        var isPain by remember(ex.id) { mutableStateOf(false) }
        var feedbackCue by remember(ex.id) { mutableStateOf<String?>(null) }

        ModalBottomSheet(onDismissRequest = { selectedExercise = null }) {
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp),
                contentPadding = PaddingValues(vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    Image(
                        painter = painterResource(id = ForgeMediaHelper.exerciseHeroForSection("${ex.section} ${ex.name}")),
                        contentDescription = "${ex.name} reference banner",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(140.dp)
                            .clip(RoundedCornerShape(16.dp))
                    )
                }
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Image(
                            painter = painterResource(
                                id = ForgeMediaHelper.anatomyDrawableForSection("${ex.section} ${ex.muscleGroup}")
                            ),
                            contentDescription = "Muscle targeting illustration",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .size(58.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(forge.surfaceMuted)
                                .padding(6.dp)
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(ex.name, style = MaterialTheme.typography.headlineSmall)
                            Text(
                                "${ex.section} · $eqTag · ${if (isHomeFriendly(ex)) "Home & Gym" else "Gym Equipment"}",
                                style = MaterialTheme.typography.labelMedium,
                                color = forge.accentInk
                            )
                        }
                        IconButton(onClick = { onToggleFavorite(ex.id) }, modifier = Modifier.size(48.dp)) {
                            Icon(
                                imageVector = if (isFav) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                                contentDescription = "Toggle favorite",
                                tint = if (isFav) forge.accentInk else cs.onSurfaceVariant
                            )
                        }
                    }
                }
                item {
                    if (ex.primaryMuscles.isNotBlank()) {
                        Text("Primary muscles: ${ex.primaryMuscles}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                    }
                    if (ex.analysis.isNotBlank()) {
                        Spacer(Modifier.height(4.dp))
                        Text(ex.analysis, style = MaterialTheme.typography.bodyMedium, color = cs.onSurfaceVariant)
                    }
                }
                item {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = forge.surfaceMuted,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Execution Checklist", style = MaterialTheme.typography.titleSmall)
                            Text("1. Set stable stance/grip and brace core before initiating movement.", style = MaterialTheme.typography.bodySmall)
                            Text("2. Lower with a controlled 2–3s eccentric phase through comfortable ROM.", style = MaterialTheme.typography.bodySmall)
                            Text("3. Common mistakes: rushing reps, swinging momentum, or locking joints abruptly.", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                        }
                    }
                }
                if (alternatives.isNotEmpty()) {
                    item {
                        Text("Suggested Alternatives", style = MaterialTheme.typography.titleSmall)
                        Spacer(Modifier.height(4.dp))
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            alternatives.forEach { alt ->
                                FilterChip(
                                    selected = false,
                                    onClick = { selectedExercise = alt },
                                    label = { Text(alt.name) }
                                )
                            }
                        }
                    }
                }
                item {
                    HorizontalDivider()
                    Spacer(Modifier.height(4.dp))
                    Text("Safety Check — Where did you feel this?", style = MaterialTheme.typography.titleSmall)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = !isPain,
                            onClick = { isPain = false; feltZone = ex.muscleGroup.ifBlank { "Target Muscle" } },
                            label = { Text("Target Muscle Effort") }
                        )
                        FilterChip(
                            selected = isPain,
                            onClick = { isPain = true; feltZone = "Lower Back / Joint" },
                            label = { Text("Joint / Pain Warning") }
                        )
                    }
                    Spacer(Modifier.height(6.dp))
                    Button(
                        onClick = {
                            scope.launch {
                                feedbackCue = onSubmitFeedback(ex.id, feltZone, isPain)
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                    ) {
                        Text("Get Safe Technique Cue")
                    }
                    if (feedbackCue != null) {
                        Spacer(Modifier.height(6.dp))
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = if (isPain) cs.errorContainer else forge.limeSoft
                        ) {
                            Text(
                                text = feedbackCue!!,
                                color = if (isPain) cs.onErrorContainer else forge.accentInk,
                                style = MaterialTheme.typography.bodyMedium,
                                modifier = Modifier.padding(12.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ForgeLearnTab(
    state: ForgeUiState,
    onLoadLearnSection: (String) -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val tabs = listOf("Workouts" to "workouts", "Articles" to "articles", "Diets" to "diets", "Recipes" to "recipes", "Tools" to "tools")
    var selectedTab by remember { mutableStateOf("Tools") }

    val endpoint = tabs.firstOrNull { it.first == selectedTab }?.second ?: "tools"
    LaunchedEffect(selectedTab, state.session?.userId) {
        if (endpoint != "tools" && state.learnStates[endpoint] == null) {
            onLoadLearnSection(endpoint)
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(cs.background),
        contentAlignment = Alignment.TopCenter
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 640.dp)
                .fillMaxSize()
                .padding(horizontal = 16.dp, vertical = 12.dp)
        ) {
            Text("Learn", style = MaterialTheme.typography.headlineLarge)
            Text(
                text = "Published FORGE guides, nutrition plans & validated calculators",
                style = MaterialTheme.typography.bodyMedium,
                color = cs.onSurfaceVariant
            )
            Spacer(modifier = Modifier.height(10.dp))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                tabs.forEach { (label, _) ->
                    FilterChip(
                        selected = selectedTab == label,
                        onClick = { selectedTab = label },
                        label = { Text(label) }
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))

            if (selectedTab == "Tools") {
                ForgeCalculatorsList(profile = state.nutriProfile, isMetric = state.weightUnit == "METRIC")
            } else {
                when (val load = state.learnStates[endpoint] ?: LoadState.Idle) {
                    is LoadState.Loading, LoadState.Idle -> {
                        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator()
                        }
                    }
                    is LoadState.Error -> {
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
                                Text(load.message, style = MaterialTheme.typography.bodyMedium)
                                OutlinedButton(onClick = { onLoadLearnSection(endpoint) }) {
                                    Text("Retry")
                                }
                            }
                        }
                    }
                    is LoadState.Success -> {
                        if (load.data.isEmpty()) {
                            Text("No published $selectedTab items yet.", color = cs.onSurfaceVariant)
                        } else {
                            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                items(load.data, key = { it.id }) { item ->
                                    LearnArticleCard(item)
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
private fun LearnArticleCard(item: LearnContentItem) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    Card(
        shape = MaterialTheme.shapes.large,
        colors = CardDefaults.cardColors(containerColor = cs.surface),
        border = BorderStroke(1.dp, forge.border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(item.title, style = MaterialTheme.typography.titleMedium)
            if (item.subtitle.isNotBlank()) {
                Text(
                    text = "${item.subtitle} · ${item.location}",
                    style = MaterialTheme.typography.labelMedium,
                    color = forge.accentInk
                )
            }
            if (item.body.isNotBlank()) {
                Text(item.body, style = MaterialTheme.typography.bodyMedium, color = cs.onSurfaceVariant)
            }
            if (item.calories != null || item.proteinG != null) {
                Text(
                    text = listOfNotNull(
                        item.calories?.let { "$it kcal" },
                        item.proteinG?.let { "${it}g protein" }
                    ).joinToString(" · "),
                    style = MaterialTheme.typography.labelMedium
                )
            }
        }
    }
}

@Composable
private fun ForgeCalculatorsList(profile: UserProfileEntity?, isMetric: Boolean) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current

    var bmiWeight by remember(profile) { mutableStateOf((profile?.weightKg ?: 72.0).toInt().toString()) }
    var bmiHeight by remember(profile) { mutableStateOf((profile?.heightCm ?: 175.0).toInt().toString()) }

    var bmrAge by remember { mutableStateOf("26") }
    var bmrGender by remember(profile) { mutableStateOf(profile?.gender ?: Gender.MALE) }
    var bmrPal by remember(profile) { mutableStateOf(profile?.pal ?: PalCategory.ACTIVE) }
    var calorieGoalMode by remember { mutableStateOf("MAINTAIN") } // CUT, MAINTAIN, BULK
    var proteinPerKg by remember { mutableStateOf("1.8") }

    var oneRmWeight by remember { mutableStateOf("60") }
    var oneRmReps by remember { mutableStateOf("8") }
    var plateTarget by remember { mutableStateOf("100") }

    var convertWeightInput by remember { mutableStateOf("75") }
    var convertHeightCmInput by remember { mutableStateOf("175") }

    val w = bmiWeight.toDoubleOrNull() ?: 72.0
    val h = bmiHeight.toDoubleOrNull() ?: 175.0
    val age = (bmrAge.toIntOrNull() ?: 26).coerceIn(14, 100)
    val mifflinBmr = when (bmrGender) {
        Gender.MALE -> (10.0 * w + 6.25 * h - 5.0 * age + 5.0)
        Gender.FEMALE -> (10.0 * w + 6.25 * h - 5.0 * age - 161.0)
        Gender.NON_BINARY -> (10.0 * w + 6.25 * h - 5.0 * age - 78.0)
    }
    val iomTdee = when (bmrGender) {
        Gender.MALE -> TDEECalc.iom2005MaleReferenceKcal(age, w, h, bmrPal)
        Gender.FEMALE -> TDEECalc.iom2005FemaleReferenceKcal(age, w, h, bmrPal)
        Gender.NON_BINARY -> (
            TDEECalc.iom2005MaleReferenceKcal(age, w, h, bmrPal) +
                TDEECalc.iom2005FemaleReferenceKcal(age, w, h, bmrPal)
            ) / 2.0
    }
    val targetCalories = when (calorieGoalMode) {
        "CUT" -> (iomTdee - 400.0).coerceAtLeast(1200.0)
        "BULK" -> iomTdee + 250.0
        else -> iomTdee
    }

    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 16.dp)) {
        // 1. BMI Calculator
        item {
            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border)
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.Calculate, contentDescription = "BMI calculator", tint = forge.accentInk)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("1. BMI & Healthy Range", style = MaterialTheme.typography.titleMedium)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = bmiWeight,
                            onValueChange = { bmiWeight = it },
                            label = { Text("Weight (kg)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = bmiHeight,
                            onValueChange = { bmiHeight = it },
                            label = { Text("Height (cm)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                    }
                    if (w > 0 && h > 0) {
                        val bmi = BMICalc.getBmi(w, h)
                        val status = BMICalc.getStatus(bmi)
                        val range = BMICalc.healthyWeightRangeKg(h)
                        Text(
                            text = String.format("BMI: %.1f · %s (Healthy ref: %.1f–%.1f kg)", bmi, status.label, range.first, range.second),
                            style = MaterialTheme.typography.titleSmall,
                            color = forge.accentInk
                        )
                        Text(
                            text = "Formula: kg / m². Limitation: BMI does not distinguish lean muscle mass from body fat; South Asian metabolic risk cut-offs may be lower.",
                            style = MaterialTheme.typography.labelSmall,
                            color = cs.onSurfaceVariant
                        )
                    }
                }
            }
        }

        // 2 & 3. BMR & TDEE Calculator
        item {
            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border)
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("2 & 3. BMR (Mifflin-St Jeor) & TDEE (IOM 2005)", style = MaterialTheme.typography.titleMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = bmrAge,
                            onValueChange = { bmrAge = it },
                            label = { Text("Age (years)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        Gender.entries.forEach { g ->
                            FilterChip(
                                selected = bmrGender == g,
                                onClick = { bmrGender = g },
                                label = { Text(g.label) }
                            )
                        }
                    }
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        PalCategory.entries.forEach { pal ->
                            FilterChip(
                                selected = bmrPal == pal,
                                onClick = { bmrPal = pal },
                                label = { Text(pal.label) }
                            )
                        }
                    }
                    Text(
                        text = "BMR ${mifflinBmr.roundToInt()} kcal/day · TDEE ${iomTdee.roundToInt()} kcal/day",
                        style = MaterialTheme.typography.titleSmall,
                        color = forge.accentInk
                    )
                    Text(
                        text = "Assumption: Population regression estimate (±10% variance). Adjust based on 2–3 week bodyweight trend.",
                        style = MaterialTheme.typography.labelSmall,
                        color = cs.onSurfaceVariant
                    )
                }
            }
        }

        // 4 & 5. Calorie Targets & Macronutrient Split Calculator
        item {
            val pFactor = (proteinPerKg.toDoubleOrNull() ?: 1.8).coerceIn(1.0, 2.6)
            val proteinG = (w * pFactor).roundToInt()
            val fatKcal = targetCalories * 0.25
            val fatG = (fatKcal / 9.0).roundToInt().coerceAtLeast(35)
            val carbsG = ((targetCalories - proteinG * 4.0 - fatG * 9.0) / 4.0).roundToInt().coerceAtLeast(50)

            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border)
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("4 & 5. Calorie & Macronutrient Targets", style = MaterialTheme.typography.titleMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("CUT" to "Fat Loss (-400)", "MAINTAIN" to "Maintain", "BULK" to "Lean Bulk (+250)").forEach { (id, label) ->
                            FilterChip(
                                selected = calorieGoalMode == id,
                                onClick = { calorieGoalMode = id },
                                label = { Text(label) }
                            )
                        }
                    }
                    OutlinedTextField(
                        value = proteinPerKg,
                        onValueChange = { proteinPerKg = it },
                        label = { Text("Protein target (g/kg body weight, e.g. 1.6–2.2)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Text(
                        text = "${targetCalories.roundToInt()} kcal · Protein ${proteinG}g · Carbs ${carbsG}g · Fat ${fatG}g",
                        style = MaterialTheme.typography.titleSmall,
                        color = forge.accentInk
                    )
                    Text(
                        text = "Formula: Protein = 4 kcal/g, Carbs = 4 kcal/g, Fat = 9 kcal/g (25% fat baseline). Not medical nutrition therapy.",
                        style = MaterialTheme.typography.labelSmall,
                        color = cs.onSurfaceVariant
                    )
                }
            }
        }

        // 6 & 7. Estimated 1RM (Epley) & Barbell Plate Loader
        item {
            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border)
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("6 & 7. Epley 1RM & Barbell Plate Loader", style = MaterialTheme.typography.titleMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = oneRmWeight,
                            onValueChange = { oneRmWeight = it },
                            label = { Text("Load (kg)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = oneRmReps,
                            onValueChange = { oneRmReps = it },
                            label = { Text("Reps (1–12)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                    }
                    val rm = ForgeWorkoutAnalytics.epley1Rm(
                        oneRmWeight.toDoubleOrNull() ?: 0.0,
                        oneRmReps.toIntOrNull() ?: 0
                    )
                    Text(
                        text = "Estimated 1RM: ${ForgeWorkoutAnalytics.formatWeight(rm, isMetric)} · 80% working load: ${ForgeWorkoutAnalytics.formatWeight(rm * 0.8, isMetric)}",
                        style = MaterialTheme.typography.titleSmall,
                        color = forge.accentInk
                    )
                    Text(
                        text = "Formula: weight × (1 + reps/30). Most accurate for 2–10 reps; avoid testing true 1RM without a spotter.",
                        style = MaterialTheme.typography.labelSmall,
                        color = cs.onSurfaceVariant
                    )

                    HorizontalDivider(color = forge.border)
                    OutlinedTextField(
                        value = plateTarget,
                        onValueChange = { plateTarget = it },
                        label = { Text("Target barbell total (kg, 20 kg Olympic bar)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    val (achievable, perSide) = ForgeWorkoutAnalytics.computeBarbellPlates(
                        plateTarget.toDoubleOrNull() ?: 20.0
                    )
                    Text(
                        text = if (perSide.isEmpty()) {
                            "Empty 20 kg Olympic barbell"
                        } else {
                            "Load ${achievable} kg: ${perSide.joinToString(" + ") { "${it}kg" }} per side"
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = cs.onSurfaceVariant
                    )
                }
            }
        }

        // 8. Unit Converter (kg <-> lb, cm <-> ft/in)
        item {
            val kgVal = convertWeightInput.toDoubleOrNull() ?: 0.0
            val lbFromKg = kgVal * 2.20462262
            val kgFromLb = kgVal / 2.20462262
            val cmVal = convertHeightCmInput.toDoubleOrNull() ?: 0.0
            val totalInches = cmVal / 2.54
            val feet = (totalInches / 12.0).toInt()
            val remInches = totalInches - (feet * 12)

            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border)
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("8. Unit Converter (Weight & Height)", style = MaterialTheme.typography.titleMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = convertWeightInput,
                            onValueChange = { convertWeightInput = it },
                            label = { Text("Value (kg or lb)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = convertHeightCmInput,
                            onValueChange = { convertHeightCmInput = it },
                            label = { Text("Height (cm)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                    }
                    Text(
                        text = String.format("%.1f kg = %.1f lb  ·  %.1f lb = %.1f kg", kgVal, lbFromKg, kgVal, kgFromLb),
                        style = MaterialTheme.typography.bodyMedium,
                        color = forge.accentInk
                    )
                    Text(
                        text = String.format("%.1f cm = %d ft %.1f in", cmVal, feet, remInches),
                        style = MaterialTheme.typography.bodySmall,
                        color = cs.onSurfaceVariant
                    )
                }
            }
        }
    }
}

@Composable
fun ForgeInboxTab(onOpenFindGym: () -> Unit) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(cs.background),
        contentAlignment = Alignment.TopCenter
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 640.dp)
                .fillMaxSize()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Text("Inbox", style = MaterialTheme.typography.headlineLarge)
            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.MailOutline, contentDescription = "Inbox status", tint = forge.accentInk)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Individual Member Pilot (Phase 1)", style = MaterialTheme.typography.titleMedium)
                    }
                    Text(
                        text = "Trainer coaching messaging, workout assignments, and gym workspace threads activate in Stage 9 when Phase 2 Workspaces are enabled on the backend. No synthetic chat messages are shown.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = cs.onSurfaceVariant
                    )
                    Button(
                        onClick = onOpenFindGym,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = forge.lime,
                            contentColor = Color(0xFF161616)
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("inbox_find_gym_button")
                    ) {
                        Icon(Icons.Rounded.LocationOn, contentDescription = "Find a gym")
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Browse Gym Directory", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
fun FindGymOverlay(
    gymsState: LoadState<List<GymDirectoryEntry>>,
    query: String,
    favoriteGymIds: Set<String> = emptySet(),
    onToggleFavoriteGym: (String) -> Unit = {},
    onSearchGyms: (String) -> Unit,
    onClose: () -> Unit
) {
    BackHandler(onBack = onClose)
    val context = LocalContext.current
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var q by remember(query) { mutableStateOf(query) }
    var selectedZone by remember { mutableStateOf("All") }
    var favoritesOnly by remember { mutableStateOf(false) }
    var areaSummaryMode by remember { mutableStateOf(false) }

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
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onClose, modifier = Modifier.size(48.dp)) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                    }
                    Text("Find a Gym", style = MaterialTheme.typography.titleLarge)
                }
                FilterChip(
                    selected = areaSummaryMode,
                    onClick = { areaSummaryMode = !areaSummaryMode },
                    label = { Text(if (areaSummaryMode) "List View" else "Areas") },
                    modifier = Modifier.testTag("find_gym_view_toggle")
                )
            }

            OutlinedTextField(
                value = q,
                onValueChange = {
                    q = it
                    onSearchGyms(it)
                },
                singleLine = true,
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = "Search gyms") },
                label = { Text("Search gym, locality, or PIN code") },
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
            )

            Spacer(modifier = Modifier.height(8.dp))

            when (gymsState) {
                is LoadState.Loading, LoadState.Idle -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                }
                is LoadState.Error -> {
                    Text(gymsState.message, color = cs.error, modifier = Modifier.padding(16.dp))
                }
                is LoadState.Success -> {
                    val zones = remember(gymsState.data) {
                        listOf("All") + gymsState.data
                            .mapNotNull { it.zone.trim().takeIf(String::isNotBlank) }
                            .distinct()
                            .sorted()
                            .take(10)
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        FilterChip(
                            selected = favoritesOnly,
                            onClick = { favoritesOnly = !favoritesOnly },
                            leadingIcon = {
                                Icon(
                                    if (favoritesOnly) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                                    contentDescription = "Saved gyms",
                                    modifier = Modifier.size(16.dp)
                                )
                            },
                            label = { Text("Saved (${favoriteGymIds.size})") },
                            modifier = Modifier.testTag("find_gym_favorites_chip")
                        )
                        zones.forEach { z ->
                            FilterChip(
                                selected = selectedZone == z,
                                onClick = { selectedZone = z },
                                label = { Text(z) }
                            )
                        }
                    }

                    val filteredGyms = remember(gymsState.data, selectedZone, favoritesOnly, favoriteGymIds) {
                        gymsState.data.filter { g ->
                            val zOk = selectedZone == "All" || g.zone.equals(selectedZone, ignoreCase = true)
                            val fOk = !favoritesOnly || favoriteGymIds.contains(g.id)
                            zOk && fOk
                        }
                    }

                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "${filteredGyms.size} gyms · Verified Chennai directory (no synthetic pricing or live occupancy)",
                        style = MaterialTheme.typography.labelSmall,
                        color = cs.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 16.dp)
                    )

                    if (areaSummaryMode) {
                        val areaCounts = remember(filteredGyms) {
                            filteredGyms
                                .groupingBy { it.locality.ifBlank { it.zone.ifBlank { "Chennai" } } }
                                .eachCount()
                                .entries
                                .sortedByDescending { it.value }
                        }
                        LazyColumn(
                            contentPadding = PaddingValues(16.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            items(areaCounts, key = { it.key }) { (area, count) ->
                                Card(
                                    onClick = {
                                        q = area
                                        onSearchGyms(area)
                                        areaSummaryMode = false
                                    },
                                    shape = MaterialTheme.shapes.medium,
                                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                                    border = BorderStroke(1.dp, forge.border),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier.padding(14.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(area, style = MaterialTheme.typography.titleSmall)
                                        Text("$count verified gyms", style = MaterialTheme.typography.labelMedium, color = forge.accentInk)
                                    }
                                }
                            }
                        }
                    } else {
                        LazyColumn(
                            contentPadding = PaddingValues(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            items(filteredGyms, key = { "${it.id}_${it.name}" }) { gym ->
                                val isFav = favoriteGymIds.contains(gym.id)
                                Card(
                                    shape = MaterialTheme.shapes.medium,
                                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                                    border = BorderStroke(1.dp, forge.border),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Text(gym.name, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                                            IconButton(
                                                onClick = { onToggleFavoriteGym(gym.id) },
                                                modifier = Modifier.size(48.dp)
                                            ) {
                                                Icon(
                                                    imageVector = if (isFav) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                                                    contentDescription = if (isFav) "Remove saved gym" else "Save gym",
                                                    tint = if (isFav) forge.accentInk else cs.onSurfaceVariant
                                                )
                                            }
                                        }
                                        Text(
                                            text = listOf(gym.locality, gym.zone, gym.pinCode).filter { it.isNotBlank() }.joinToString(" · "),
                                            style = MaterialTheme.typography.labelMedium,
                                            color = forge.accentInk
                                        )
                                        if (gym.address.isNotBlank()) {
                                            Text(gym.address, style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                                        }
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Text(
                                                text = "${gym.facilityType.ifBlank { "Gym" }} · ${gym.source}",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = cs.onSurfaceVariant,
                                                modifier = Modifier.weight(1f)
                                            )
                                            OutlinedButton(
                                                onClick = {
                                                    val mapQuery = Uri.encode("${gym.name}, ${gym.locality}, Chennai ${gym.pinCode}")
                                                    val intent = Intent(
                                                        Intent.ACTION_VIEW,
                                                        Uri.parse("https://www.google.com/maps/search/?api=1&query=$mapQuery")
                                                    )
                                                    runCatching { context.startActivity(intent) }
                                                },
                                                modifier = Modifier.height(40.dp)
                                            ) {
                                                Icon(Icons.Rounded.Directions, contentDescription = "Directions", modifier = Modifier.size(16.dp))
                                                Spacer(Modifier.width(4.dp))
                                                Text("Directions")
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
fun ForgeSettingsTab(
    session: ForgeSession?,
    onboardingProfile: ForgeOnboardingProfile,
    serverUrl: String,
    weightUnit: String,
    themeMode: AppThemeMode,
    profile: UserProfileEntity?,
    clerkBackendStatus: ClerkBackendStatus? = null,
    cloudinaryBackendStatus: CloudinaryBackendStatus? = null,
    myMediaAssetsCount: Int = 0,
    mediaUploadBusy: Boolean = false,
    mediaStatusMessage: String? = null,
    onOpenOnboarding: () -> Unit,
    onSetWeightUnit: (String) -> Unit,
    onSetThemeMode: (AppThemeMode) -> Unit,
    onUpdateMetrics: (String, Double, Double, WeightGoal, PalCategory) -> Unit,
    onUpdateServerUrl: (String) -> Unit,
    onTestHealth: suspend () -> String,
    onRefreshIntegrations: () -> Unit = {},
    onUploadMedia: (Uri, String) -> Unit = { _, _ -> },
    onLinkClerkToken: (String?) -> Unit = {},
    onUnlinkClerk: () -> Unit = {},
    onSetHidePhoneNumber: (Boolean) -> Unit = {},
    onDeleteAccount: ((Result<String>) -> Unit) -> Unit = {},
    onLogout: () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var showServerDialog by remember { mutableStateOf(false) }
    var showClerkLinkDialog by remember { mutableStateOf(false) }
    var showDeleteDialog by remember { mutableStateOf(false) }
    var deleteConfirmInput by remember { mutableStateOf("") }
    var deleteBusy by remember { mutableStateOf(false) }
    var deleteError by remember { mutableStateOf<String?>(null) }
    var pendingUploadCategory by remember { mutableStateOf("AVATAR") }

    val photoPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            onUploadMedia(uri, pendingUploadCategory)
        }
    }

    var nameField by remember(profile?.name) { mutableStateOf(profile?.name ?: session?.name ?: "Athlete") }
    var weightField by remember(profile?.weightKg) { mutableStateOf((profile?.weightKg ?: 72.0).toInt().toString()) }
    var heightField by remember(profile?.heightCm) { mutableStateOf((profile?.heightCm ?: 175.0).toInt().toString()) }
    var goal by remember(profile?.goal) { mutableStateOf(profile?.goal ?: WeightGoal.MAINTAIN_WEIGHT) }
    var pal by remember(profile?.pal) { mutableStateOf(profile?.pal ?: PalCategory.ACTIVE) }
    var savedBanner by remember { mutableStateOf(false) }

    val selectedAvatarId = session?.artworkAvatarId ?: onboardingProfile.artworkAvatarId

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(cs.background),
        contentAlignment = Alignment.TopCenter
    ) {
        LazyColumn(
            modifier = Modifier
                .widthIn(max = 640.dp)
                .fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            item {
                Text("Settings", style = MaterialTheme.typography.headlineLarge)
            }

            item {
                Card(
                    shape = MaterialTheme.shapes.large,
                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                    border = BorderStroke(1.dp, forge.border)
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Image(
                                painter = painterResource(id = ForgeMediaHelper.avatarDrawableRes(selectedAvatarId)),
                                contentDescription = "Selected FORGE avatar",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(56.dp)
                                    .clip(CircleShape)
                            )
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(session?.name ?: "FORGE Member", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    text = session?.email ?: session?.phone ?: "Local Vault",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant
                                )
                                Text(
                                    text = if (session?.isOfflineLocal == true) {
                                        "Offline Local Vault · No server account linked"
                                    } else {
                                        "Role: ${session?.role ?: "CLIENT"} · Phone privacy firewall: ${if (session?.hidePhoneNumber != false) "ON" else "OFF"}"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = forge.accentInk
                                )
                            }
                        }

                        HorizontalDivider(color = forge.border)

                        val goalLabel = ForgeOnboardingGoal.fromRaw(onboardingProfile.goal).label
                        val expLabel = ForgeExperienceLevel.fromRaw(onboardingProfile.experience).label
                        Text(
                            text = "Goal: $goalLabel · $expLabel · ${onboardingProfile.daysPerWeek}d/week",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )

                        OutlinedButton(
                            onClick = onOpenOnboarding,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                                .testTag("settings_onboarding_button")
                        ) {
                            Icon(Icons.Rounded.Tune, contentDescription = "Training setup and avatar")
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Training Setup & Avatar")
                        }
                    }
                }
            }

            item {
                Card(
                    shape = MaterialTheme.shapes.large,
                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                    border = BorderStroke(1.dp, forge.border)
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Body Metrics & Calorie Targets", style = MaterialTheme.typography.titleMedium)
                        OutlinedTextField(
                            value = nameField,
                            onValueChange = { nameField = it },
                            label = { Text("Display Name") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = weightField,
                                onValueChange = { weightField = it },
                                label = { Text("Weight (kg)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = heightField,
                                onValueChange = { heightField = it },
                                label = { Text("Height (cm)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                            WeightGoal.entries.forEach { g ->
                                FilterChip(selected = goal == g, onClick = { goal = g }, label = { Text(g.label) })
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                            PalCategory.entries.forEach { p ->
                                FilterChip(selected = pal == p, onClick = { pal = p }, label = { Text(p.label) })
                            }
                        }
                        Button(
                            onClick = {
                                onUpdateMetrics(
                                    nameField,
                                    weightField.toDoubleOrNull() ?: 72.0,
                                    heightField.toDoubleOrNull() ?: 175.0,
                                    goal,
                                    pal
                                )
                                savedBanner = true
                            },
                            colors = ButtonDefaults.buttonColors(
                                containerColor = forge.lime,
                                contentColor = Color(0xFF161616)
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                        ) {
                            Text("Update Nutrition Targets", fontWeight = FontWeight.Bold)
                        }
                        if (savedBanner) {
                            Text("Targets updated.", style = MaterialTheme.typography.labelSmall, color = forge.accentInk)
                        }
                    }
                }
            }

            item {
                Card(
                    shape = MaterialTheme.shapes.large,
                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                    border = BorderStroke(1.dp, forge.border)
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Preferences & FORGE Server", style = MaterialTheme.typography.titleMedium)
                        Text("Weight Unit", style = MaterialTheme.typography.labelMedium)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(
                                selected = weightUnit == "METRIC",
                                onClick = { onSetWeightUnit("METRIC") },
                                label = { Text("Metric (kg)") }
                            )
                            FilterChip(
                                selected = weightUnit == "IMPERIAL",
                                onClick = { onSetWeightUnit("IMPERIAL") },
                                label = { Text("Imperial (lb)") }
                            )
                        }

                        Text("Theme", style = MaterialTheme.typography.labelMedium)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            AppThemeMode.entries.forEach { mode ->
                                FilterChip(
                                    selected = themeMode == mode,
                                    onClick = { onSetThemeMode(mode) },
                                    label = { Text(mode.label) }
                                )
                            }
                        }

                        HorizontalDivider(color = forge.border)

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                                Text("Phone Privacy Firewall", style = MaterialTheme.typography.titleSmall)
                                Text(
                                    text = "Hide your phone number from trainers and gym directory lookups.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant
                                )
                            }
                            Switch(
                                checked = session?.hidePhoneNumber != false,
                                onCheckedChange = onSetHidePhoneNumber,
                                modifier = Modifier.testTag("settings_phone_privacy_switch")
                            )
                        }

                        OutlinedButton(
                            onClick = { showServerDialog = true },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                        ) {
                            Icon(Icons.Rounded.Dns, contentDescription = "Configure server")
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Backend URL: $serverUrl")
                        }
                    }
                }
            }

            item {
                Card(
                    shape = MaterialTheme.shapes.large,
                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.testTag("settings_integrations_card")
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text("Identity & Cloudinary Dev Mode", style = MaterialTheme.typography.titleMedium)
                            IconButton(
                                onClick = onRefreshIntegrations,
                                modifier = Modifier
                                    .size(48.dp)
                                    .testTag("settings_refresh_integrations_button")
                            ) {
                                Icon(Icons.Rounded.Refresh, contentDescription = "Refresh integration status")
                            }
                        }

                        Text(
                            text = ForgeClerkBridge.statusSummary(),
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                        if (clerkBackendStatus != null) {
                            Text(
                                text = "Backend Clerk: ${clerkBackendStatus.mode} · ${clerkBackendStatus.detail}",
                                style = MaterialTheme.typography.bodySmall,
                                color = forge.accentInk
                            )
                        }
                        Text(
                            text = ForgeMediaHelper.cloudinaryStatusLabel(),
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                        if (cloudinaryBackendStatus != null) {
                            Text(
                                text = "Backend Cloudinary: ${cloudinaryBackendStatus.fallbackMode} · Connected=${cloudinaryBackendStatus.connected} · Cloud=${cloudinaryBackendStatus.cloudName ?: "unset"}",
                                style = MaterialTheme.typography.bodySmall,
                                color = forge.accentInk
                            )
                        }
                        Text(
                            text = "Clerk linked: ${if (session?.clerkLinked == true) "Yes" else "No"} · Private media assets: $myMediaAssetsCount",
                            style = MaterialTheme.typography.labelSmall,
                            color = cs.onSurfaceVariant
                        )

                        if (!mediaStatusMessage.isNullOrBlank()) {
                            Surface(
                                shape = MaterialTheme.shapes.small,
                                color = forge.limeSoft,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = mediaStatusMessage,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = forge.accentInk,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            OutlinedButton(
                                enabled = !mediaUploadBusy,
                                onClick = {
                                    pendingUploadCategory = "AVATAR"
                                    photoPickerLauncher.launch(
                                        PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                                    )
                                },
                                modifier = Modifier
                                    .weight(1f)
                                    .height(48.dp)
                                    .testTag("settings_upload_avatar_button")
                            ) {
                                Icon(Icons.Rounded.CloudUpload, contentDescription = "Upload avatar", modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(if (mediaUploadBusy) "Uploading..." else "Upload Avatar")
                            }
                            OutlinedButton(
                                enabled = !mediaUploadBusy,
                                onClick = {
                                    pendingUploadCategory = "PROGRESS_PHOTO"
                                    photoPickerLauncher.launch(
                                        PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                                    )
                                },
                                modifier = Modifier
                                    .weight(1f)
                                    .height(48.dp)
                                    .testTag("settings_upload_progress_button")
                            ) {
                                Text("Progress Photo")
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            OutlinedButton(
                                onClick = { showClerkLinkDialog = true },
                                modifier = Modifier
                                    .weight(1f)
                                    .height(48.dp)
                                    .testTag("settings_link_clerk_button")
                            ) {
                                Icon(Icons.Rounded.Link, contentDescription = "Link Clerk account", modifier = Modifier.size(18.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Link Clerk")
                            }
                            if (session?.clerkLinked == true) {
                                OutlinedButton(
                                    onClick = onUnlinkClerk,
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(48.dp)
                                ) {
                                    Text("Unlink Clerk")
                                }
                            }
                        }
                    }
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedButton(
                        onClick = onLogout,
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = cs.error),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                            .testTag("settings_logout_button")
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = "Sign out")
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Sign Out")
                    }
                    OutlinedButton(
                        onClick = {
                            deleteError = null
                            deleteConfirmInput = ""
                            showDeleteDialog = true
                        },
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = cs.error),
                        border = BorderStroke(1.dp, cs.error.copy(alpha = 0.6f)),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                            .testTag("settings_delete_account_button")
                    ) {
                        Icon(Icons.Rounded.DeleteForever, contentDescription = "Delete account")
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(if (session?.isOfflineLocal == true) "Clear Local Vault & Reset" else "Delete FORGE Account")
                    }
                }
            }
        }
    }

    if (showDeleteDialog) {
        val confirmMatched = deleteConfirmInput.trim().equals("DELETE", ignoreCase = false)
        AlertDialog(
            onDismissRequest = { if (!deleteBusy) showDeleteDialog = false },
            title = {
                Text(if (session?.isOfflineLocal == true) "Clear Local Vault?" else "Delete Your FORGE Account?")
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = if (session?.isOfflineLocal == true) {
                            "This permanently clears your offline workouts, plans, and local session on this device. Type DELETE to confirm."
                        } else {
                            "This permanently deletes your authenticated FORGE account on the server (DELETE /api/v1/auth/me) and clears local session data. Type DELETE to confirm."
                        },
                        style = MaterialTheme.typography.bodySmall
                    )
                    OutlinedTextField(
                        value = deleteConfirmInput,
                        onValueChange = { deleteConfirmInput = it; deleteError = null },
                        singleLine = true,
                        label = { Text("Type DELETE to confirm") },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("settings_delete_confirm_input")
                    )
                    if (!deleteError.isNullOrBlank()) {
                        Text(
                            text = deleteError!!,
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.error
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !deleteBusy && confirmMatched,
                    onClick = {
                        deleteBusy = true
                        deleteError = null
                        onDeleteAccount { res ->
                            deleteBusy = false
                            res.onSuccess {
                                showDeleteDialog = false
                                deleteConfirmInput = ""
                            }.onFailure { err ->
                                deleteError = err.message ?: "Could not delete account right now."
                            }
                        }
                    },
                    modifier = Modifier.testTag("settings_confirm_delete_account_button")
                ) {
                    Text(
                        if (deleteBusy) "Deleting..." else "Delete Permanently",
                        color = if (confirmMatched && !deleteBusy) cs.error else cs.onSurfaceVariant,
                        fontWeight = FontWeight.Bold
                    )
                }
            },
            dismissButton = {
                TextButton(
                    enabled = !deleteBusy,
                    onClick = { showDeleteDialog = false }
                ) { Text("Cancel") }
            }
        )
    }

    if (showClerkLinkDialog) {
        var jwtInput by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showClerkLinkDialog = false },
            title = { Text("Link Clerk External Identity") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "Links a verified Clerk session JWT to your current FORGE profile via POST /api/v1/auth/clerk/link. Never merges by email.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    OutlinedTextField(
                        value = jwtInput,
                        onValueChange = { jwtInput = it },
                        singleLine = true,
                        label = { Text("Clerk Session JWT (optional if SDK active)") },
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showClerkLinkDialog = false
                        onLinkClerkToken(jwtInput.trim().ifBlank { null })
                    }
                ) { Text("Link Account") }
            },
            dismissButton = {
                TextButton(onClick = { showClerkLinkDialog = false }) { Text("Cancel") }
            }
        )
    }

    if (showServerDialog) {
        ServerConfigDialog(
            currentUrl = serverUrl,
            onDismiss = { showServerDialog = false },
            onSave = {
                onUpdateServerUrl(it)
                showServerDialog = false
            },
            onTestHealth = onTestHealth
        )
    }
}
