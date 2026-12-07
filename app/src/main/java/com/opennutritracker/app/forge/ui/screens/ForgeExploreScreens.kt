package com.opennutritracker.app.forge.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.Timer
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.AccessibilityNew
import androidx.compose.material.icons.rounded.Calculate
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.DeleteForever
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.MailOutline
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarOutline
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Videocam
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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.sp
import coil.ImageLoader
import coil.compose.AsyncImage
import coil.request.ImageRequest
import okhttp3.OkHttpClient
import com.opennutritracker.app.forge.ui.components.ForgeAtmosphericBackdrop
import com.opennutritracker.app.forge.ui.components.ForgeCrimsonCtaButton
import com.opennutritracker.app.forge.ui.components.ForgeExerciseVideoPlayer
import com.opennutritracker.app.forge.ui.components.ForgeSemanticPill
import com.opennutritracker.app.R
import com.opennutritracker.app.forge.ui.theme.ForgeDisplayFont
import com.opennutritracker.app.forge.ui.theme.ForgeNumericFont
import com.opennutritracker.app.forge.ui.theme.ForgePalette
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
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

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun ForgeExercisesTab(
    state: ForgeUiState,
    onLoadExercises: (String, String) -> Unit,
    onToggleFavorite: (String) -> Unit = {},
    onAddCustomExercise: (String, String, String, String) -> Unit = { _, _, _, _ -> },
    onAddExerciseToWorkout: (ExerciseCatalogEntry) -> Unit = {},
    mediaOkHttpClient: OkHttpClient? = null,
    onSubmitFeedback: suspend (String, String, Boolean) -> String
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val context = LocalContext.current
    val coilLoader = remember(mediaOkHttpClient, context) {
        mediaOkHttpClient?.let { client -> ImageLoader.Builder(context).okHttpClient(client).build() }
    }
    var query by remember(state.exerciseQuery) { mutableStateOf(state.exerciseQuery) }
    var equipmentFilter by remember { mutableStateOf("All") }
    var difficultyFilter by remember { mutableStateOf("All") }
    var locationFilter by remember { mutableStateOf("All") }
    var favoritesOnly by remember { mutableStateOf(false) }
    var verifiedVideoOnly by remember { mutableStateOf(false) }
    var warmupsOnly by remember { mutableStateOf(false) }
    var cooldownsOnly by remember { mutableStateOf(false) }
    var showMuscleExplorer by remember { mutableStateOf(false) }
    var muscleMapBackView by remember { mutableStateOf(false) }
    var selectedExercise by remember { mutableStateOf<ExerciseCatalogEntry?>(null) }
    var showCreateCustom by remember { mutableStateOf(false) }

    val sections = listOf("All", "Chest", "Back", "Legs", "Shoulders", "Arms", "Core", "Conditioning", "Mobility", "Compound")
    val equipments = listOf("All", "Barbell", "Dumbbell", "Bodyweight", "Machine", "Cable", "Kettlebell")
    val difficulties = listOf("All", "Beginner", "Intermediate", "Advanced")
    val locations = listOf("All", "Home", "Gym")

    fun inferEquipment(ex: ExerciseCatalogEntry): String = ForgeSmartExerciseMatcher.inferEquipment(ex)
    fun isHomeFriendly(ex: ExerciseCatalogEntry): Boolean = ForgeSmartExerciseMatcher.isHomeFriendly(ex)

    val loadedCatalog = (state.exercisesState as? LoadState.Success)?.data.orEmpty()
    val combinedCatalog = remember(loadedCatalog, state.customExercises) {
        state.customExercises + loadedCatalog
    }
    val ranked = remember(
        combinedCatalog,
        query,
        equipmentFilter,
        difficultyFilter,
        locationFilter,
        favoritesOnly,
        verifiedVideoOnly,
        warmupsOnly,
        cooldownsOnly,
        state.favoriteExerciseIds
    ) {
        val base = ForgeSmartExerciseMatcher.rankExercises(
            catalog = combinedCatalog,
            rawQuery = query,
            equipmentFilter = equipmentFilter,
            difficultyFilter = difficultyFilter,
            locationFilter = locationFilter,
            favoriteIds = state.favoriteExerciseIds,
            favoritesOnly = favoritesOnly
        )
        base.filter {
            (!verifiedVideoOnly || it.entry.hasVerifiedVideo) &&
                (!warmupsOnly || it.entry.isWarmup) &&
                (!cooldownsOnly || it.entry.isCooldown)
        }
    }

    ForgeAtmosphericBackdrop(modifier = Modifier.fillMaxSize()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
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
                        Text(
                            "Exercise Library",
                            style = MaterialTheme.typography.headlineLarge.copy(fontFamily = ForgeDisplayFont),
                            color = Color.White
                        )
                        Text(
                            text = "${combinedCatalog.size} visually curated movements · Media3 HD demos",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(
                            onClick = { showMuscleExplorer = !showMuscleExplorer },
                            contentPadding = PaddingValues(horizontal = 10.dp),
                            border = BorderStroke(1.dp, if (showMuscleExplorer) ForgePalette.CrimsonBorder else forge.border),
                            modifier = Modifier
                                .height(44.dp)
                                .testTag("exercises_muscle_map_button")
                        ) {
                            Icon(
                                Icons.Rounded.AccessibilityNew,
                                contentDescription = "Muscle explorer",
                                tint = if (showMuscleExplorer) ForgePalette.CrimsonTextBright else Color.White,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(Modifier.width(4.dp))
                            Text("Map", color = Color.White, fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { showCreateCustom = true },
                            contentPadding = PaddingValues(horizontal = 10.dp),
                            modifier = Modifier
                                .height(44.dp)
                                .testTag("exercises_add_custom_button")
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = "Add custom exercise", modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Custom", fontSize = 12.sp)
                        }
                    }
                }
                Spacer(modifier = Modifier.height(10.dp))

                if (showMuscleExplorer) {
                    MuscleExplorerPanel(
                        selectedSection = state.exerciseSectionFilter,
                        isBackView = muscleMapBackView,
                        onToggleView = { muscleMapBackView = !muscleMapBackView },
                        onSelectSection = { sec -> onLoadExercises(sec, "") }
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                }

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
                    selected = verifiedVideoOnly,
                    onClick = { verifiedVideoOnly = !verifiedVideoOnly },
                    leadingIcon = {
                        Icon(
                            Icons.Rounded.Videocam,
                            contentDescription = "Verified video demos",
                            modifier = Modifier.size(16.dp)
                        )
                    },
                    label = { Text("HD Video") },
                    modifier = Modifier.testTag("exercises_video_only_chip")
                )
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
                FilterChip(
                    selected = warmupsOnly,
                    onClick = {
                        warmupsOnly = !warmupsOnly
                        if (warmupsOnly) cooldownsOnly = false
                    },
                    label = { Text("Warm-Ups") },
                    modifier = Modifier.testTag("exercises_warmups_chip")
                )
                FilterChip(
                    selected = cooldownsOnly,
                    onClick = {
                        cooldownsOnly = !cooldownsOnly
                        if (cooldownsOnly) warmupsOnly = false
                    },
                    label = { Text("Cool-Downs") },
                    modifier = Modifier.testTag("exercises_cooldowns_chip")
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
                            val thumbUrl = ex.primaryMedia?.thumbnailUrl
                                ?: ex.mediaAssets.firstOrNull { !it.thumbnailUrl.isNullOrBlank() }?.thumbnailUrl
                            Card(
                                onClick = { selectedExercise = ex },
                                shape = RoundedCornerShape(16.dp),
                                colors = CardDefaults.cardColors(containerColor = cs.surface),
                                border = BorderStroke(1.dp, if (ex.hasVerifiedVideo) ForgePalette.CrimsonBorder.copy(alpha = 0.35f) else forge.border),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier.padding(10.dp),
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(width = 72.dp, height = 56.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(ForgePalette.ObsidianElevated),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        if (!thumbUrl.isNullOrBlank() && coilLoader != null) {
                                            AsyncImage(
                                                model = ImageRequest.Builder(context).data(thumbUrl).crossfade(true).build(),
                                                imageLoader = coilLoader,
                                                contentDescription = "${ex.name} demo thumbnail",
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier.fillMaxSize()
                                            )
                                            Box(
                                                modifier = Modifier
                                                    .fillMaxSize()
                                                    .background(Color(0x38141414))
                                            )
                                        } else {
                                            Image(
                                                painter = painterResource(
                                                    id = ForgeMediaHelper.anatomyDrawableForSection("${ex.section} ${ex.muscleGroup}")
                                                ),
                                                contentDescription = "Target muscle anatomy for ${ex.name}",
                                                contentScale = ContentScale.Fit,
                                                modifier = Modifier
                                                    .fillMaxSize()
                                                    .padding(6.dp)
                                            )
                                        }
                                        if (ex.hasVerifiedVideo) {
                                            Box(
                                                modifier = Modifier
                                                    .align(Alignment.BottomEnd)
                                                    .padding(4.dp)
                                                    .size(20.dp)
                                                    .clip(CircleShape)
                                                    .background(ForgePalette.CrimsonPrimary.copy(alpha = 0.92f)),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Rounded.PlayArrow,
                                                    contentDescription = "Video available",
                                                    tint = Color.White,
                                                    modifier = Modifier.size(13.dp)
                                                )
                                            }
                                        }
                                    }
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(
                                            ex.name,
                                            style = MaterialTheme.typography.titleSmall,
                                            color = Color.White,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = "${ex.section} · ${ex.primaryMuscles.ifBlank { ex.muscleGroup }}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Row(
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Text(
                                                text = "${match.equipment} · ${match.difficulty}",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = forge.accentInk
                                            )
                                            if (ex.mediaAssets.size > 1) {
                                                Text(
                                                    text = "· ${ex.mediaAssets.size} angles",
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = Color(0xFF078348)
                                                )
                                            }
                                        }
                                        if (!match.matchedReason.isNullOrBlank()) {
                                            Text(
                                                text = match.matchedReason,
                                                style = MaterialTheme.typography.labelSmall,
                                                color = ForgePalette.CrimsonTextBright,
                                                fontWeight = FontWeight.SemiBold
                                            )
                                        }
                                    }
                                    IconButton(
                                        onClick = { onToggleFavorite(ex.id) },
                                        modifier = Modifier.size(44.dp)
                                    ) {
                                        Icon(
                                            imageVector = if (isFav) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                                            contentDescription = if (isFav) "Remove favorite" else "Favorite exercise",
                                            tint = if (isFav) ForgePalette.Amber else cs.onSurfaceVariant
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
        val playlistEntries = remember(ranked) { ranked.map { it.entry } }
        val currentIdx = playlistEntries.indexOfFirst { it.id == ex.id }
        val alternatives = remember(ex.id, combinedCatalog) {
            combinedCatalog.filter { it.id != ex.id && it.section.equals(ex.section, ignoreCase = true) }.take(3)
        }
        val isFav = state.favoriteExerciseIds.contains(ex.id)
        val eqTag = inferEquipment(ex)
        var feltZone by remember(ex.id) { mutableStateOf(ex.muscleGroup.ifBlank { "Target Muscle" }) }
        var isPain by remember(ex.id) { mutableStateOf(false) }
        var feedbackCue by remember(ex.id) { mutableStateOf<String?>(null) }

        ModalBottomSheet(
            onDismissRequest = { selectedExercise = null },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = ForgePalette.ObsidianSurface
        ) {
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp),
                contentPadding = PaddingValues(vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                item {
                    if (ex.mediaAssets.isNotEmpty() && mediaOkHttpClient != null) {
                        ForgeExerciseVideoPlayer(
                            mediaAssets = ex.mediaAssets,
                            okHttpClient = mediaOkHttpClient,
                            exerciseTitle = ex.name,
                            autoPlay = true,
                            defaultMuted = true,
                            onPreviousInPlaylist = if (currentIdx > 0) {
                                { selectedExercise = playlistEntries[currentIdx - 1] }
                            } else null,
                            onNextInPlaylist = if (currentIdx >= 0 && currentIdx < playlistEntries.lastIndex) {
                                { selectedExercise = playlistEntries[currentIdx + 1] }
                            } else null
                        )
                    } else {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(160.dp)
                                .clip(RoundedCornerShape(18.dp))
                                .background(ForgePalette.ObsidianElevated)
                        ) {
                            Image(
                                painter = painterResource(id = ForgeMediaHelper.exerciseHeroForSection("${ex.section} ${ex.name}")),
                                contentDescription = "${ex.name} anatomical banner",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize()
                            )
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .background(Color(0x88141414))
                            )
                            Text(
                                text = "Online server stream unavailable — showing reference guide",
                                style = MaterialTheme.typography.labelMedium,
                                color = Color.White,
                                modifier = Modifier
                                    .align(Alignment.BottomStart)
                                    .padding(12.dp)
                            )
                        }
                    }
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
                                .size(54.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(ForgePalette.ObsidianElevated)
                                .padding(6.dp)
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                ex.name,
                                style = MaterialTheme.typography.headlineSmall.copy(fontFamily = ForgeDisplayFont),
                                color = Color.White
                            )
                            Text(
                                "${ex.section} · $eqTag · ${ex.difficulty} · ${if (isHomeFriendly(ex)) "Home & Gym" else "Gym Equipment"}",
                                style = MaterialTheme.typography.labelMedium,
                                color = ForgePalette.CrimsonTextBright
                            )
                        }
                        IconButton(onClick = { onToggleFavorite(ex.id) }, modifier = Modifier.size(48.dp)) {
                            Icon(
                                imageVector = if (isFav) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                                contentDescription = "Toggle favorite",
                                tint = if (isFav) ForgePalette.Amber else cs.onSurfaceVariant
                            )
                        }
                    }
                }
                item {
                    ForgeCrimsonCtaButton(
                        text = "Add to Active Workout",
                        onClick = {
                            onAddExerciseToWorkout(ex)
                            selectedExercise = null
                        },
                        leadingIcon = { Icon(Icons.Rounded.Add, contentDescription = null, tint = Color.White) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("exercise_lab_add_to_workout")
                    )
                }
                item {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = ForgePalette.ObsidianElevated,
                        border = BorderStroke(1.dp, forge.border),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Biomechanical Muscle Map", style = MaterialTheme.typography.titleSmall, color = Color.White)
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                if (ex.primaryMuscles.isNotBlank()) {
                                    ForgeSemanticPill(
                                        text = "Primary: ${ex.primaryMuscles}",
                                        accentColor = Color.White,
                                        containerColor = ForgePalette.CrimsonGlow.copy(alpha = 0.6f)
                                    )
                                }
                                ex.secondaryMuscles.forEach { sec ->
                                    ForgeSemanticPill(
                                        text = "Secondary: $sec",
                                        accentColor = ForgePalette.Amber,
                                        containerColor = ForgePalette.Amber.copy(alpha = 0.16f)
                                    )
                                }
                                ex.stabilizingMuscles.forEach { stab ->
                                    ForgeSemanticPill(
                                        text = "Stabilizer: $stab",
                                        accentColor = ForgePalette.Lavender,
                                        containerColor = ForgePalette.Lavender.copy(alpha = 0.16f)
                                    )
                                }
                            }
                            if (ex.analysis.isNotBlank()) {
                                Text(ex.analysis, style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                            }
                        }
                    }
                }
                item {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = ForgePalette.ObsidianElevated,
                        border = BorderStroke(1.dp, forge.border),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("Form Execution Steps", style = MaterialTheme.typography.titleSmall, color = Color.White)
                            val steps = ex.instructions.ifEmpty {
                                listOf(
                                    "Establish stable stance/grip and brace core before initiating movement.",
                                    "Control a 2–3s eccentric lowering phase through full joint-safe range of motion.",
                                    "Drive smoothly through the primary concentric line without momentum swing."
                                )
                            }
                            steps.forEachIndexed { idx, line ->
                                Text("${idx + 1}. $line", style = MaterialTheme.typography.bodySmall, color = Color(0xFFDCDCE2))
                            }
                            if (ex.commonMistakes.isNotEmpty()) {
                                Spacer(Modifier.height(4.dp))
                                Text("Avoid Common Mistakes", style = MaterialTheme.typography.labelLarge, color = ForgePalette.Amber)
                                ex.commonMistakes.forEach { mistake ->
                                    Text("• $mistake", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                                }
                            }
                            if (ex.correctiveCues.isNotEmpty()) {
                                Spacer(Modifier.height(4.dp))
                                Text("Corrective Cues", style = MaterialTheme.typography.labelLarge, color = Color(0xFF078348))
                                ex.correctiveCues.forEach { cue ->
                                    Text("✓ $cue", style = MaterialTheme.typography.bodySmall, color = Color(0xFFDCDCE2))
                                }
                            }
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
private fun MuscleExplorerPanel(
    selectedSection: String,
    isBackView: Boolean,
    onToggleView: () -> Unit,
    onSelectSection: (String) -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val zones = if (!isBackView) {
        listOf(
            "Chest" to "Pectoralis",
            "Shoulders" to "Front/Lat Delts",
            "Arms" to "Biceps & Forearms",
            "Core" to "Abs & Obliques",
            "Legs" to "Quads & Hip Flexors",
            "Compound" to "Full Body"
        )
    } else {
        listOf(
            "Back" to "Lats & Mid Back",
            "Shoulders" to "Rear Delts & Traps",
            "Arms" to "Triceps",
            "Core" to "Lower Back / Erectors",
            "Legs" to "Glutes, Hams & Calves",
            "Mobility" to "Spine & Joint Flow"
        )
    }

    Surface(
        shape = RoundedCornerShape(18.dp),
        color = ForgePalette.ObsidianSurface,
        border = BorderStroke(1.dp, ForgePalette.CrimsonBorder.copy(alpha = 0.4f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = if (isBackView) "POSTERIOR ANATOMY MAP" else "ANTERIOR ANATOMY MAP",
                        style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.2.sp),
                        color = ForgePalette.CrimsonTextBright
                    )
                    Text("Tap a target zone to filter exercises", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    FilterChip(selected = !isBackView, onClick = { if (isBackView) onToggleView() }, label = { Text("Front", fontSize = 11.sp) })
                    FilterChip(selected = isBackView, onClick = { if (!isBackView) onToggleView() }, label = { Text("Back", fontSize = 11.sp) })
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Canvas(
                    modifier = Modifier
                        .size(width = 76.dp, height = 132.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(ForgePalette.ObsidianElevated)
                ) {
                    val activeColor = Color(0xFFCF3A32)
                    val mutedColor = Color(0xFF3E3E46)
                    val cx = size.width / 2f
                    drawCircle(color = mutedColor, radius = 9.dp.toPx(), center = Offset(cx, 16.dp.toPx()))
                    drawRoundRect(
                        color = if (selectedSection.equals("Shoulders", true)) activeColor else mutedColor,
                        topLeft = Offset(cx - 24.dp.toPx(), 28.dp.toPx()),
                        size = Size(48.dp.toPx(), 12.dp.toPx()),
                        cornerRadius = CornerRadius(6.dp.toPx())
                    )
                    drawRoundRect(
                        color = if ((!isBackView && selectedSection.equals("Chest", true)) || (isBackView && selectedSection.equals("Back", true))) activeColor else mutedColor,
                        topLeft = Offset(cx - 16.dp.toPx(), 42.dp.toPx()),
                        size = Size(32.dp.toPx(), 18.dp.toPx()),
                        cornerRadius = CornerRadius(6.dp.toPx())
                    )
                    val armsColor = if (selectedSection.equals("Arms", true)) activeColor else mutedColor
                    drawRoundRect(color = armsColor, topLeft = Offset(cx - 27.dp.toPx(), 42.dp.toPx()), size = Size(8.dp.toPx(), 34.dp.toPx()), cornerRadius = CornerRadius(4.dp.toPx()))
                    drawRoundRect(color = armsColor, topLeft = Offset(cx + 19.dp.toPx(), 42.dp.toPx()), size = Size(8.dp.toPx(), 34.dp.toPx()), cornerRadius = CornerRadius(4.dp.toPx()))
                    drawRoundRect(
                        color = if (selectedSection.equals("Core", true)) activeColor else mutedColor,
                        topLeft = Offset(cx - 14.dp.toPx(), 62.dp.toPx()),
                        size = Size(28.dp.toPx(), 20.dp.toPx()),
                        cornerRadius = CornerRadius(5.dp.toPx())
                    )
                    val legsColor = if (selectedSection.equals("Legs", true)) activeColor else mutedColor
                    drawRoundRect(color = legsColor, topLeft = Offset(cx - 15.dp.toPx(), 84.dp.toPx()), size = Size(13.dp.toPx(), 40.dp.toPx()), cornerRadius = CornerRadius(5.dp.toPx()))
                    drawRoundRect(color = legsColor, topLeft = Offset(cx + 2.dp.toPx(), 84.dp.toPx()), size = Size(13.dp.toPx(), 40.dp.toPx()), cornerRadius = CornerRadius(5.dp.toPx()))
                }

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    zones.chunked(2).forEach { pair ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            pair.forEach { (sectionKey, label) ->
                                val active = selectedSection.equals(sectionKey, ignoreCase = true)
                                Surface(
                                    onClick = { onSelectSection(if (active) "All" else sectionKey) },
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (active) ForgePalette.CrimsonGlow.copy(alpha = 0.55f) else ForgePalette.ObsidianElevated,
                                    border = BorderStroke(1.dp, if (active) ForgePalette.CrimsonBorder else forge.border),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Column(modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp)) {
                                        Text(sectionKey, style = MaterialTheme.typography.labelMedium, color = Color.White, fontWeight = FontWeight.Bold)
                                        Text(label, style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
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

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun ForgeLearnTab(
    state: ForgeUiState,
    onLoadLearnSection: (String) -> Unit,
    onOpenFindGym: () -> Unit = {},
    onToggleLearnBookmark: (String) -> Unit = {},
    mediaOkHttpClient: OkHttpClient? = null
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val context = LocalContext.current
    val tabs = listOf(
        "Hub" to "hub",
        "Articles" to "articles",
        "Videos" to "videos",
        "Workouts" to "workouts",
        "Diets" to "diets",
        "Recipes" to "recipes",
        "Tools" to "tools"
    )
    var selectedTab by rememberSaveable { mutableStateOf("Hub") }
    var searchQuery by rememberSaveable { mutableStateOf("") }
    var articleCategoryFilter by rememberSaveable { mutableStateOf("All") }
    var videoMuscleFilter by rememberSaveable { mutableStateOf("All") }
    var openedItem by remember { mutableStateOf<LearnContentItem?>(null) }
    var selectedLearnVideo by remember { mutableStateOf<ExerciseCatalogEntry?>(null) }
    var localBookmarkedIds by rememberSaveable { mutableStateOf(listOf<String>()) }
    val bookmarkedIds = remember(state.session?.userId, state.learnBookmarkIds, localBookmarkedIds) {
        if (state.session != null) state.learnBookmarkIds else localBookmarkedIds.toSet()
    }
    val handleToggleBookmark: (String) -> Unit = { id ->
        if (state.session != null) {
            onToggleLearnBookmark(id)
        } else {
            localBookmarkedIds = if (localBookmarkedIds.contains(id)) localBookmarkedIds - id else localBookmarkedIds + id
        }
    }

    val learnCatalog = (state.exercisesState as? LoadState.Success)?.data.orEmpty()
    val allVerifiedVideos = remember(learnCatalog) {
        learnCatalog.filter { it.hasVerifiedVideo && it.mediaAssets.isNotEmpty() }
    }
    val videoFormGuides = remember(allVerifiedVideos) {
        val warmups = allVerifiedVideos.filter { it.isWarmup }.take(6)
        val cooldowns = allVerifiedVideos.filter { it.isCooldown }.take(4)
        val compounds = allVerifiedVideos.filter { !it.isWarmup && !it.isCooldown }.take(8)
        (warmups + cooldowns + compounds).distinctBy { it.id }
    }
    val learnCoilLoader = remember(mediaOkHttpClient, context) {
        mediaOkHttpClient?.let { ImageLoader.Builder(context).okHttpClient(it).build() }
    }

    val endpoint = tabs.firstOrNull { it.first == selectedTab }?.second ?: "hub"
    LaunchedEffect(selectedTab, state.session?.userId) {
        if (endpoint == "hub") {
            listOf("articles", "workouts", "diets", "recipes").forEach { sec ->
                if (state.learnStates[sec] == null) onLoadLearnSection(sec)
            }
        } else if (endpoint !in setOf("tools", "videos") && state.learnStates[endpoint] == null) {
            onLoadLearnSection(endpoint)
        }
    }

    val loadedArticles = (state.learnStates["articles"] as? LoadState.Success)?.data.orEmpty()
    val loadedWorkouts = (state.learnStates["workouts"] as? LoadState.Success)?.data.orEmpty()
    val loadedDiets = (state.learnStates["diets"] as? LoadState.Success)?.data.orEmpty()
    val loadedRecipes = (state.learnStates["recipes"] as? LoadState.Success)?.data.orEmpty()

    ForgeAtmosphericBackdrop {
        Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.TopCenter
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = 640.dp)
                    .fillMaxSize()
                    .padding(horizontal = 16.dp, vertical = 12.dp)
            ) {
                Text(
                    text = "FORGE ACADEMY · KNOWLEDGE & VIDEO GUIDES",
                    style = MaterialTheme.typography.labelSmall,
                    color = forge.accentInk,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    "Learn",
                    style = MaterialTheme.typography.headlineLarge,
                    fontFamily = ForgeDisplayFont,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Structured articles, HD exercise technique, Indian nutrition & precision tools",
                    style = MaterialTheme.typography.bodyMedium,
                    color = cs.onSurfaceVariant
                )
                Spacer(modifier = Modifier.height(10.dp))

                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = ForgePalette.ObsidianElevated,
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(4.dp),
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        tabs.forEach { (label, _) ->
                            val selected = selectedTab == label
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = if (selected) forge.crimsonPrimary else Color.Transparent,
                                modifier = Modifier
                                    .clickable { selectedTab = label }
                                    .testTag("learn_tab_$label")
                            ) {
                                Box(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(
                                        text = label,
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

                Spacer(modifier = Modifier.height(12.dp))

                when (selectedTab) {
                    "Tools" -> {
                        ForgeCalculatorsList(profile = state.nutriProfile, isMetric = state.weightUnit == "METRIC")
                    }
                    "Videos" -> {
                        val videoFilters = listOf("All", "Warm-Up", "Cool-Down", "Chest", "Back", "Legs", "Shoulders", "Arms", "Core")
                        val filteredVideos = remember(allVerifiedVideos, videoMuscleFilter, searchQuery) {
                            val q = searchQuery.trim()
                            allVerifiedVideos.filter { ex ->
                                val matchesFilter = when (videoMuscleFilter) {
                                    "All" -> true
                                    "Warm-Up" -> ex.isWarmup
                                    "Cool-Down" -> ex.isCooldown
                                    else -> ex.section.contains(videoMuscleFilter, true) || ex.muscleGroup.contains(videoMuscleFilter, true)
                                }
                                val matchesQuery = q.isBlank() ||
                                    ex.name.contains(q, true) ||
                                    ex.primaryMuscles.contains(q, true) ||
                                    ex.equipment.contains(q, true)
                                matchesFilter && matchesQuery
                            }.take(48)
                        }
                        LazyColumn(
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                            contentPadding = PaddingValues(bottom = 18.dp)
                        ) {
                            item {
                                OutlinedTextField(
                                    value = searchQuery,
                                    onValueChange = { searchQuery = it },
                                    singleLine = true,
                                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                                    label = { Text("Search ${allVerifiedVideos.size} verified exercise videos") },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Spacer(Modifier.height(8.dp))
                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    videoFilters.forEach { f ->
                                        FilterChip(
                                            selected = videoMuscleFilter == f,
                                            onClick = { videoMuscleFilter = f },
                                            label = { Text(f) }
                                        )
                                    }
                                }
                            }
                            items(filteredVideos, key = { it.id }) { ex ->
                                val thumbUrl = ex.primaryMedia?.thumbnailUrl
                                    ?: ex.mediaAssets.firstOrNull { !it.thumbnailUrl.isNullOrBlank() }?.thumbnailUrl
                                Surface(
                                    onClick = { selectedLearnVideo = ex },
                                    shape = RoundedCornerShape(16.dp),
                                    color = ForgePalette.ObsidianSurface,
                                    border = BorderStroke(1.dp, forge.border),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier.padding(10.dp),
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(width = 96.dp, height = 64.dp)
                                                .clip(RoundedCornerShape(12.dp))
                                                .background(ForgePalette.ObsidianElevated),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            if (!thumbUrl.isNullOrBlank() && learnCoilLoader != null) {
                                                AsyncImage(
                                                    model = ImageRequest.Builder(context).data(thumbUrl).crossfade(true).build(),
                                                    imageLoader = learnCoilLoader,
                                                    contentDescription = ex.name,
                                                    contentScale = ContentScale.Crop,
                                                    modifier = Modifier.fillMaxSize()
                                                )
                                            }
                                            Box(
                                                modifier = Modifier
                                                    .size(28.dp)
                                                    .clip(CircleShape)
                                                    .background(Color(0xCC141414)),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Icon(Icons.Rounded.PlayArrow, contentDescription = "Play video", tint = Color.White, modifier = Modifier.size(16.dp))
                                            }
                                        }
                                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                            Text(ex.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text("${ex.section} · ${ex.primaryMuscles.ifBlank { ex.equipment }}", style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            if (ex.isWarmup || ex.isCooldown) {
                                                ForgeSemanticPill(
                                                    text = if (ex.isWarmup) "WARM-UP DRILL" else "COOL-DOWN",
                                                    accentColor = forge.amber,
                                                    containerColor = forge.amberSoft
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    "Hub" -> {
                        val combinedLearn = (loadedArticles + loadedWorkouts + loadedDiets + loadedRecipes)
                        val q = searchQuery.trim()
                        val searchMatches = remember(combinedLearn, q) {
                            if (q.isBlank()) emptyList()
                            else combinedLearn.filter {
                                it.title.contains(q, true) || it.subtitle.contains(q, true) || it.body.contains(q, true)
                            }.take(12)
                        }
                        LazyColumn(
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                            contentPadding = PaddingValues(bottom = 18.dp)
                        ) {
                            item {
                                OutlinedTextField(
                                    value = searchQuery,
                                    onValueChange = { searchQuery = it },
                                    singleLine = true,
                                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                                    label = { Text("Search articles, workouts, diets & videos") },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("learn_hub_search")
                                )
                            }

                            if (q.isNotBlank()) {
                                item {
                                    Text(
                                        "SEARCH RESULTS (${searchMatches.size} GUIDES)",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = forge.accentInk,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                                items(searchMatches, key = { "search_${it.id}" }) { item ->
                                    val isSaved = bookmarkedIds.contains(item.id)
                                    LearnArticleCard(
                                        item = item,
                                        isBookmarked = isSaved,
                                        onToggleBookmark = { handleToggleBookmark(item.id) },
                                        onOpenReader = { openedItem = item }
                                    )
                                }
                            } else {
                                // Featured Learning Path
                                item {
                                    Card(
                                        shape = RoundedCornerShape(22.dp),
                                        border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.6f)),
                                        colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Box(modifier = Modifier.fillMaxWidth().height(152.dp)) {
                                            Image(
                                                painter = painterResource(id = R.drawable.img_hero_strength_back_1796403223409),
                                                contentDescription = "First 30 Days Learning Path",
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier.fillMaxSize()
                                            )
                                            Box(
                                                modifier = Modifier
                                                    .fillMaxSize()
                                                    .background(Brush.verticalGradient(listOf(Color(0x44121212), Color(0xF0121212))))
                                            )
                                            Column(
                                                modifier = Modifier.align(Alignment.BottomStart).padding(16.dp),
                                                verticalArrangement = Arrangement.spacedBy(5.dp)
                                            ) {
                                                ForgeSemanticPill(
                                                    text = "FEATURED LEARNING PATH · START HERE",
                                                    accentColor = Color.White,
                                                    containerColor = forge.crimsonPrimary
                                                )
                                                Text(
                                                    text = "First 30 Days: Build Strength, Form & Nutrition",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontFamily = ForgeDisplayFont,
                                                    fontWeight = FontWeight.Bold,
                                                    color = Color.White
                                                )
                                                Text(
                                                    text = "Follow 4 evidence-backed foundations · Tap any guide below to begin",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = Color(0xFFD0D4DC)
                                                )
                                            }
                                        }
                                    }
                                }

                                // Learning Categories Grid
                                item {
                                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text(
                                            "EXPLORE CATEGORIES",
                                            style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.1.sp),
                                            color = forge.accentInk,
                                            fontWeight = FontWeight.Bold
                                        )
                                        val categories = listOf(
                                            Triple("Articles", "${loadedArticles.size.coerceAtLeast(9)} guides", Icons.AutoMirrored.Rounded.MenuBook),
                                            Triple("Videos", "${allVerifiedVideos.size} HD demos", Icons.Rounded.Videocam),
                                            Triple("Diets", "${loadedDiets.size.coerceAtLeast(3)} Indian plans", Icons.Rounded.Restaurant),
                                            Triple("Tools", "BMI · TDEE · 1RM", Icons.Rounded.Calculate)
                                        )
                                        FlowRow(
                                            maxItemsInEachRow = 2,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            verticalArrangement = Arrangement.spacedBy(8.dp),
                                            modifier = Modifier.fillMaxWidth()
                                        ) {
                                            categories.forEach { (tabName, subtitle, iconVec) ->
                                                Surface(
                                                    onClick = { selectedTab = tabName },
                                                    shape = RoundedCornerShape(16.dp),
                                                    color = ForgePalette.ObsidianSurface,
                                                    border = BorderStroke(1.dp, forge.border),
                                                    modifier = Modifier.weight(1f)
                                                ) {
                                                    Row(
                                                        modifier = Modifier.padding(12.dp),
                                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                                        verticalAlignment = Alignment.CenterVertically
                                                    ) {
                                                        Box(
                                                            modifier = Modifier
                                                                .size(34.dp)
                                                                .clip(RoundedCornerShape(10.dp))
                                                                .background(forge.crimsonDeep.copy(alpha = 0.5f)),
                                                            contentAlignment = Alignment.Center
                                                        ) {
                                                            Icon(iconVec, contentDescription = null, tint = forge.accentInk, modifier = Modifier.size(18.dp))
                                                        }
                                                        Column {
                                                            Text(tabName, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                                            Text(subtitle, style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant, maxLines = 1)
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                        OutlinedButton(
                                            onClick = onOpenFindGym,
                                            border = BorderStroke(1.dp, forge.border),
                                            modifier = Modifier.fillMaxWidth()
                                        ) {
                                            Icon(Icons.Rounded.LocationOn, contentDescription = null, tint = forge.accentInk, modifier = Modifier.size(16.dp))
                                            Spacer(Modifier.width(8.dp))
                                            Text("Find Verified FORGE Gyms Near You")
                                        }
                                    }
                                }

                                // Video Form Academy Preview
                                if (videoFormGuides.isNotEmpty()) {
                                    item {
                                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                Text(
                                                    text = "VIDEO FORM ACADEMY",
                                                    style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.1.sp),
                                                    color = forge.accentInk,
                                                    fontWeight = FontWeight.Bold
                                                )
                                                Text(
                                                    text = "See all →",
                                                    style = MaterialTheme.typography.labelMedium,
                                                    color = forge.accentInk,
                                                    modifier = Modifier.clickable { selectedTab = "Videos" }
                                                )
                                            }
                                            Row(
                                                modifier = Modifier.horizontalScroll(rememberScrollState()),
                                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                videoFormGuides.take(8).forEach { ex ->
                                                    val thumbUrl = ex.primaryMedia?.thumbnailUrl
                                                        ?: ex.mediaAssets.firstOrNull { !it.thumbnailUrl.isNullOrBlank() }?.thumbnailUrl
                                                    Surface(
                                                        onClick = { selectedLearnVideo = ex },
                                                        shape = RoundedCornerShape(16.dp),
                                                        color = ForgePalette.ObsidianElevated,
                                                        border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.45f)),
                                                        modifier = Modifier.width(172.dp).testTag("learn_video_card_${ex.id}")
                                                    ) {
                                                        Column {
                                                            Box(
                                                                modifier = Modifier.fillMaxWidth().height(94.dp).background(ForgePalette.ObsidianSurface),
                                                                contentAlignment = Alignment.Center
                                                            ) {
                                                                if (!thumbUrl.isNullOrBlank() && learnCoilLoader != null) {
                                                                    AsyncImage(
                                                                        model = ImageRequest.Builder(context).data(thumbUrl).crossfade(true).build(),
                                                                        imageLoader = learnCoilLoader,
                                                                        contentDescription = ex.name,
                                                                        contentScale = ContentScale.Crop,
                                                                        modifier = Modifier.fillMaxSize()
                                                                    )
                                                                }
                                                                Box(
                                                                    modifier = Modifier.size(32.dp).clip(CircleShape).background(Color(0xBB141414)),
                                                                    contentAlignment = Alignment.Center
                                                                ) {
                                                                    Icon(Icons.Rounded.PlayArrow, contentDescription = "Play guide", tint = Color.White, modifier = Modifier.size(18.dp))
                                                                }
                                                            }
                                                            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                                Text(ex.name, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                                Text(ex.muscleGroup.ifBlank { ex.section }, style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }

                                // Featured Editorial Articles
                                item {
                                    Text(
                                        text = if (bookmarkedIds.isNotEmpty()) "BOOKMARKED & RECOMMENDED GUIDES" else "ESSENTIAL EVIDENCE GUIDES",
                                        style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.1.sp),
                                        color = forge.accentInk,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                                val prioritizedArticles = loadedArticles.sortedByDescending { bookmarkedIds.contains(it.id) }
                                if (prioritizedArticles.isEmpty()) {
                                    item {
                                        Box(modifier = Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                                            CircularProgressIndicator(color = forge.accentInk, modifier = Modifier.size(26.dp))
                                        }
                                    }
                                } else {
                                    items(prioritizedArticles, key = { "hub_${it.id}" }) { item ->
                                        val isSaved = bookmarkedIds.contains(item.id)
                                        LearnArticleCard(
                                            item = item,
                                            isBookmarked = isSaved,
                                            onToggleBookmark = { handleToggleBookmark(item.id) },
                                            onOpenReader = { openedItem = item }
                                        )
                                    }
                                }
                            }
                        }
                    }
                    else -> {
                        when (val load = state.learnStates[endpoint] ?: LoadState.Idle) {
                            is LoadState.Loading, LoadState.Idle -> {
                                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                    CircularProgressIndicator(color = forge.accentInk)
                                }
                            }
                            is LoadState.Error -> {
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
                                        Text(load.message, style = MaterialTheme.typography.bodyMedium)
                                        ForgeCrimsonCtaButton(
                                            text = "Retry Loading",
                                            height = 44.dp,
                                            onClick = { onLoadLearnSection(endpoint) }
                                        )
                                    }
                                }
                            }
                            is LoadState.Success -> {
                                if (load.data.isEmpty()) {
                                    Text("No published $selectedTab items yet.", color = cs.onSurfaceVariant)
                                } else {
                                    val availableCategories = remember(load.data, selectedTab) {
                                        if (selectedTab != "Articles") emptyList()
                                        else listOf("All", "Saved") + load.data
                                            .map { it.subtitle.trim() }
                                            .filter { it.isNotBlank() }
                                            .distinct()
                                            .sorted()
                                    }
                                    val filteredItems = remember(load.data, selectedTab, articleCategoryFilter, searchQuery, bookmarkedIds) {
                                        if (selectedTab != "Articles") load.data
                                        else {
                                            val q = searchQuery.trim()
                                            load.data.filter { item ->
                                                val matchesCat = when (articleCategoryFilter) {
                                                    "All" -> true
                                                    "Saved" -> bookmarkedIds.contains(item.id)
                                                    else -> item.subtitle.equals(articleCategoryFilter, ignoreCase = true)
                                                }
                                                val matchesQuery = q.isBlank() ||
                                                    item.title.contains(q, ignoreCase = true) ||
                                                    item.subtitle.contains(q, ignoreCase = true) ||
                                                    item.summary.contains(q, ignoreCase = true) ||
                                                    item.body.contains(q, ignoreCase = true)
                                                matchesCat && matchesQuery
                                            }
                                        }
                                    }
                                    LazyColumn(
                                        verticalArrangement = Arrangement.spacedBy(12.dp),
                                        contentPadding = PaddingValues(bottom = 16.dp)
                                    ) {
                                        item {
                                            val isNutrition = selectedTab == "Diets" || selectedTab == "Recipes"
                                            Card(
                                                shape = RoundedCornerShape(22.dp),
                                                border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.55f)),
                                                colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .height(136.dp)
                                            ) {
                                                Box(modifier = Modifier.fillMaxSize()) {
                                                    Image(
                                                        painter = painterResource(
                                                            id = if (isNutrition) R.drawable.img_hero_indian_meal_1796403221404 else R.drawable.img_hero_strength_back_1796403223409
                                                        ),
                                                        contentDescription = "FORGE Editorial Featured Story",
                                                        contentScale = ContentScale.Crop,
                                                        modifier = Modifier.fillMaxSize()
                                                    )
                                                    Box(
                                                        modifier = Modifier
                                                            .fillMaxSize()
                                                            .background(
                                                                Brush.verticalGradient(
                                                                    listOf(Color(0x33141414), Color(0xEC141414))
                                                                )
                                                            )
                                                    )
                                                    Column(
                                                        modifier = Modifier
                                                            .align(Alignment.BottomStart)
                                                            .padding(14.dp),
                                                        verticalArrangement = Arrangement.spacedBy(4.dp)
                                                    ) {
                                                        ForgeSemanticPill(
                                                            text = "EDITORIAL SERIES · ${filteredItems.size} GUIDES",
                                                            accentColor = forge.accentInk,
                                                            containerColor = forge.crimsonDeep.copy(alpha = 0.72f)
                                                        )
                                                        Text(
                                                            text = if (isNutrition) "Evidence-Based Indian Nutrition & Recovery" else "Biomechanics, Splits & Progressive Overload",
                                                            style = MaterialTheme.typography.titleMedium,
                                                            fontFamily = ForgeDisplayFont,
                                                            fontWeight = FontWeight.Bold,
                                                            color = Color.White
                                                        )
                                                    }
                                                }
                                            }
                                        }

                                        if (selectedTab == "Articles" && availableCategories.isNotEmpty()) {
                                            item {
                                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                                    OutlinedTextField(
                                                        value = searchQuery,
                                                        onValueChange = { searchQuery = it },
                                                        singleLine = true,
                                                        leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                                                        label = { Text("Search ${load.data.size} articles by muscle, diet or topic") },
                                                        modifier = Modifier
                                                            .fillMaxWidth()
                                                            .testTag("learn_articles_search")
                                                    )
                                                    Row(
                                                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                    ) {
                                                        availableCategories.forEach { cat ->
                                                            val chipLabel = if (cat == "Saved") {
                                                                val savedInCat = load.data.count { bookmarkedIds.contains(it.id) }
                                                                "Saved ($savedInCat)"
                                                            } else if (cat == "All") {
                                                                "All (${load.data.size})"
                                                            } else {
                                                                cat
                                                            }
                                                            FilterChip(
                                                                selected = articleCategoryFilter == cat,
                                                                onClick = { articleCategoryFilter = cat },
                                                                label = { Text(chipLabel, maxLines = 1) },
                                                                modifier = Modifier.testTag("learn_article_cat_${cat.replace(" ", "_")}")
                                                            )
                                                        }
                                                    }
                                                }
                                            }
                                        }

                                        if (selectedTab == "Workouts" && videoFormGuides.isNotEmpty()) {
                                            item {
                                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                                    Text(
                                                        text = "VIDEO FORM GUIDES & WARM-UPS",
                                                        style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.2.sp),
                                                        color = forge.accentInk,
                                                        fontWeight = FontWeight.Bold
                                                    )
                                                    Row(
                                                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                                                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                                                    ) {
                                                        videoFormGuides.forEach { ex ->
                                                            val thumbUrl = ex.primaryMedia?.thumbnailUrl
                                                                ?: ex.mediaAssets.firstOrNull { !it.thumbnailUrl.isNullOrBlank() }?.thumbnailUrl
                                                            Surface(
                                                                onClick = { selectedLearnVideo = ex },
                                                                shape = RoundedCornerShape(16.dp),
                                                                color = ForgePalette.ObsidianElevated,
                                                                border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.45f)),
                                                                modifier = Modifier
                                                                    .width(176.dp)
                                                                    .testTag("learn_video_card_${ex.id}")
                                                            ) {
                                                                Column {
                                                                    Box(
                                                                        modifier = Modifier
                                                                            .fillMaxWidth()
                                                                            .height(98.dp)
                                                                            .background(ForgePalette.ObsidianSurface),
                                                                        contentAlignment = Alignment.Center
                                                                    ) {
                                                                        if (!thumbUrl.isNullOrBlank() && learnCoilLoader != null) {
                                                                            AsyncImage(
                                                                                model = ImageRequest.Builder(context).data(thumbUrl).crossfade(true).build(),
                                                                                imageLoader = learnCoilLoader,
                                                                                contentDescription = ex.name,
                                                                                contentScale = ContentScale.Crop,
                                                                                modifier = Modifier.fillMaxSize()
                                                                            )
                                                                        }
                                                                        Box(
                                                                            modifier = Modifier
                                                                                .size(34.dp)
                                                                                .clip(CircleShape)
                                                                                .background(Color(0xBB141414)),
                                                                            contentAlignment = Alignment.Center
                                                                        ) {
                                                                            Icon(
                                                                                Icons.Rounded.PlayArrow,
                                                                                contentDescription = "Play guide",
                                                                                tint = Color.White,
                                                                                modifier = Modifier.size(20.dp)
                                                                            )
                                                                        }
                                                                    }
                                                                    Column(
                                                                        modifier = Modifier.padding(10.dp),
                                                                        verticalArrangement = Arrangement.spacedBy(2.dp)
                                                                    ) {
                                                                        Text(ex.name, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                                        Text(ex.muscleGroup.ifBlank { ex.section }, style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }

                                        items(filteredItems, key = { it.id }) { item ->
                                            val isSaved = bookmarkedIds.contains(item.id)
                                            LearnArticleCard(
                                                item = item,
                                                isBookmarked = isSaved,
                                                onToggleBookmark = { handleToggleBookmark(item.id) },
                                                onOpenReader = { openedItem = item }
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

    val activeLearnVideo = selectedLearnVideo
    if (activeLearnVideo != null) {
        ModalBottomSheet(
            onDismissRequest = { selectedLearnVideo = null },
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
                    text = if (activeLearnVideo.isWarmup) "WARM-UP FORM GUIDE" else if (activeLearnVideo.isCooldown) "COOL-DOWN MOBILITY" else "TECHNIQUE VIDEO GUIDE",
                    style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.2.sp),
                    color = forge.accentInk,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = activeLearnVideo.name,
                    style = MaterialTheme.typography.titleLarge,
                    fontFamily = ForgeDisplayFont,
                    fontWeight = FontWeight.Bold
                )
                if (activeLearnVideo.mediaAssets.isNotEmpty() && mediaOkHttpClient != null) {
                    ForgeExerciseVideoPlayer(
                        mediaAssets = activeLearnVideo.mediaAssets,
                        okHttpClient = mediaOkHttpClient,
                        exerciseTitle = activeLearnVideo.name,
                        autoPlay = true,
                        defaultMuted = true
                    )
                }
                Text(
                    text = "${activeLearnVideo.section} · ${activeLearnVideo.primaryMuscles}",
                    style = MaterialTheme.typography.bodySmall,
                    color = cs.onSurfaceVariant
                )
                Spacer(Modifier.height(10.dp))
            }
        }
    }

    val currentItem = openedItem
    if (currentItem != null) {
        val relatedDemos = remember(currentItem.id, allVerifiedVideos) {
            val haystack = "${currentItem.title} ${currentItem.subtitle} ${currentItem.body}".lowercase()
            when {
                haystack.contains("chest") || haystack.contains("bench") || haystack.contains("pec") ->
                    allVerifiedVideos.filter { it.section.contains("Chest", true) || it.name.contains("Bench", true) }.take(4)
                haystack.contains("back") || haystack.contains("row") || haystack.contains("pulldown") || haystack.contains("lat") ->
                    allVerifiedVideos.filter { it.section.contains("Back", true) }.take(4)
                haystack.contains("squat") || haystack.contains("leg") || haystack.contains("glute") || haystack.contains("hamstring") || haystack.contains("deadlift") ->
                    allVerifiedVideos.filter { it.section.contains("Leg", true) || it.muscleGroup.contains("Leg", true) }.take(4)
                haystack.contains("shoulder") || haystack.contains("delt") || haystack.contains("overhead") || haystack.contains("lateral") ->
                    allVerifiedVideos.filter { it.section.contains("Shoulder", true) }.take(4)
                haystack.contains("bicep") || haystack.contains("tricep") || haystack.contains("curl") || haystack.contains("arm") ->
                    allVerifiedVideos.filter { it.section.contains("Arm", true) || it.name.contains("Curl", true) }.take(4)
                haystack.contains("core") || haystack.contains("plank") || haystack.contains("abs") || haystack.contains("spine") ->
                    allVerifiedVideos.filter { it.section.contains("Core", true) }.take(4)
                haystack.contains("warm") || haystack.contains("mobility") || haystack.contains("stretch") ->
                    allVerifiedVideos.filter { it.isWarmup || it.isCooldown }.take(4)
                else -> allVerifiedVideos.take(4)
            }
        }
        ModalBottomSheet(
            onDismissRequest = { openedItem = null },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = ForgePalette.ObsidianSurface,
            contentColor = cs.onSurface
        ) {
            val words = currentItem.body.trim().split(Regex("\\s+")).size
            val readMins = currentItem.readMinutes ?: ((words / 180.0).roundToInt()).coerceAtLeast(1)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    ForgeSemanticPill(
                        text = "${currentItem.location.uppercase()} · ${readMins} MIN READ",
                        accentColor = forge.amber,
                        containerColor = forge.amberSoft
                    )
                    IconButton(
                        onClick = { handleToggleBookmark(currentItem.id) }
                    ) {
                        Icon(
                            if (bookmarkedIds.contains(currentItem.id)) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                            contentDescription = "Save article",
                            tint = forge.accentInk
                        )
                    }
                }
                Text(
                    currentItem.title,
                    style = MaterialTheme.typography.headlineSmall,
                    fontFamily = ForgeDisplayFont,
                    fontWeight = FontWeight.Bold
                )
                if (currentItem.subtitle.isNotBlank()) {
                    Text(currentItem.subtitle, style = MaterialTheme.typography.titleSmall, color = forge.accentInk)
                }
                if (currentItem.summary.isNotBlank() && currentItem.summary != currentItem.body) {
                    Text(currentItem.summary, style = MaterialTheme.typography.bodyMedium, color = cs.onSurfaceVariant)
                }
                if (currentItem.calories != null || currentItem.proteinG != null) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = forge.emeraldSoft,
                        border = BorderStroke(1.dp, forge.emerald.copy(alpha = 0.4f))
                    ) {
                        Text(
                            text = listOfNotNull(
                                currentItem.calories?.let { "$it kcal" },
                                currentItem.proteinG?.let { "${it}g protein" }
                            ).joinToString(" · "),
                            style = MaterialTheme.typography.labelLarge,
                            fontFamily = ForgeNumericFont,
                            color = forge.emerald,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                        )
                    }
                }
                HorizontalDivider(color = forge.border)

                val paragraphs = currentItem.body.ifBlank { "Published FORGE reference guide." }.split("\n")
                paragraphs.forEach { rawLine ->
                    val line = rawLine.trim()
                    when {
                        line.isBlank() -> Spacer(Modifier.height(2.dp))
                        line.startsWith("## ") -> {
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = line.removePrefix("## ").trim(),
                                style = MaterialTheme.typography.titleMedium,
                                fontFamily = ForgeDisplayFont,
                                fontWeight = FontWeight.Bold,
                                color = forge.accentInk
                            )
                        }
                        line.startsWith("- ") || line.matches(Regex("^\\d+\\.\\s+.*")) -> {
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = ForgePalette.ObsidianElevated,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = if (line.startsWith("- ")) "• ${line.removePrefix("- ")}" else line,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = cs.onSurface,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                                )
                            }
                        }
                        else -> {
                            Text(
                                text = line,
                                style = MaterialTheme.typography.bodyMedium,
                                color = cs.onSurface
                            )
                        }
                    }
                }

                if (relatedDemos.isNotEmpty()) {
                    HorizontalDivider(color = forge.border)
                    Text(
                        text = "RELATED FORM VIDEOS",
                        style = MaterialTheme.typography.labelSmall,
                        color = forge.accentInk,
                        fontWeight = FontWeight.Bold
                    )
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        relatedDemos.forEach { ex ->
                            FilterChip(
                                selected = false,
                                onClick = {
                                    openedItem = null
                                    selectedLearnVideo = ex
                                },
                                leadingIcon = { Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(16.dp), tint = forge.accentInk) },
                                label = { Text(ex.name, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(6.dp))
                ForgeCrimsonCtaButton(
                    text = "Done Reading",
                    height = 48.dp,
                    onClick = { openedItem = null },
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(10.dp))
            }
        }
    }
}

@Composable
private fun LearnArticleCard(
    item: LearnContentItem,
    isBookmarked: Boolean = false,
    onToggleBookmark: () -> Unit = {},
    onOpenReader: () -> Unit = {}
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    Card(
        onClick = onOpenReader,
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
        border = BorderStroke(1.dp, forge.border),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top
            ) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        item.title,
                        style = MaterialTheme.typography.titleMedium,
                        fontFamily = ForgeDisplayFont,
                        fontWeight = FontWeight.Bold
                    )
                    if (item.subtitle.isNotBlank()) {
                        Text(
                            text = "${item.subtitle} · ${item.location}",
                            style = MaterialTheme.typography.labelMedium,
                            color = forge.amber
                        )
                    }
                }
                IconButton(onClick = onToggleBookmark, modifier = Modifier.size(38.dp)) {
                    Icon(
                        if (isBookmarked) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                        contentDescription = "Bookmark guide",
                        tint = if (isBookmarked) forge.accentInk else cs.onSurfaceVariant,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
            val cardPreview = item.summary.ifBlank { item.body }
            if (cardPreview.isNotBlank()) {
                Text(
                    cardPreview,
                    style = MaterialTheme.typography.bodySmall,
                    color = cs.onSurfaceVariant,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (item.calories != null || item.proteinG != null) {
                    ForgeSemanticPill(
                        text = listOfNotNull(
                            item.calories?.let { "$it kcal" },
                            item.proteinG?.let { "${it}g protein" }
                        ).joinToString(" · "),
                        accentColor = forge.emerald,
                        containerColor = forge.emeraldSoft
                    )
                } else {
                    Spacer(Modifier.width(1.dp))
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(Icons.AutoMirrored.Rounded.MenuBook, contentDescription = null, tint = forge.accentInk, modifier = Modifier.size(14.dp))
                    Text("Read Guide", style = MaterialTheme.typography.labelSmall, color = forge.accentInk, fontWeight = FontWeight.Bold)
                }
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
                    OutlinedTextField(
                        value = bmrAge,
                        onValueChange = { bmrAge = it },
                        label = { Text("Age (years)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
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
                        style = MaterialTheme.typography.labelLarge,
                        fontFamily = ForgeNumericFont,
                        color = forge.amber
                    )
                    // Interactive Visual Olympic Barbell Sleeve & Bumper Plate Stack
                    Canvas(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(64.dp)
                    ) {
                        val cy = size.height / 2f
                        // Center bar shaft
                        drawLine(
                            color = Color(0xFF70757D),
                            start = Offset(12.dp.toPx(), cy),
                            end = Offset(size.width - 12.dp.toPx(), cy),
                            strokeWidth = 6.dp.toPx(),
                            cap = StrokeCap.Round
                        )
                        val shaftSpan = size.width * 0.34f
                        val leftInner = (size.width - shaftSpan) / 2f
                        val rightInner = leftInner + shaftSpan
                        // Inside collars
                        drawRoundRect(
                            color = Color(0xFF9EA5AF),
                            topLeft = Offset(leftInner - 6.dp.toPx(), cy - 11.dp.toPx()),
                            size = Size(6.dp.toPx(), 22.dp.toPx()),
                            cornerRadius = CornerRadius(2.dp.toPx())
                        )
                        drawRoundRect(
                            color = Color(0xFF9EA5AF),
                            topLeft = Offset(rightInner, cy - 11.dp.toPx()),
                            size = Size(6.dp.toPx(), 22.dp.toPx()),
                            cornerRadius = CornerRadius(2.dp.toPx())
                        )
                        var lx = leftInner - 9.dp.toPx()
                        var rx = rightInner + 9.dp.toPx()
                        perSide.take(8).forEach { plateKg ->
                            val (plateColor, plateH, plateW) = when {
                                plateKg >= 25.0 -> Triple(forge.crimsonPrimary, 52.dp.toPx(), 10.dp.toPx())
                                plateKg >= 20.0 -> Triple(forge.lavender, 48.dp.toPx(), 9.dp.toPx())
                                plateKg >= 15.0 -> Triple(forge.amber, 44.dp.toPx(), 8.dp.toPx())
                                plateKg >= 10.0 -> Triple(forge.emerald, 38.dp.toPx(), 7.dp.toPx())
                                plateKg >= 5.0 -> Triple(Color(0xFFD5D9E0), 30.dp.toPx(), 6.dp.toPx())
                                else -> Triple(Color(0xFF8C919B), 24.dp.toPx(), 5.dp.toPx())
                            }
                            if (lx - plateW >= 8.dp.toPx()) {
                                drawRoundRect(
                                    color = plateColor,
                                    topLeft = Offset(lx - plateW, cy - plateH / 2f),
                                    size = Size(plateW, plateH),
                                    cornerRadius = CornerRadius(2.5.dp.toPx())
                                )
                                drawRoundRect(
                                    color = plateColor,
                                    topLeft = Offset(rx, cy - plateH / 2f),
                                    size = Size(plateW, plateH),
                                    cornerRadius = CornerRadius(2.5.dp.toPx())
                                )
                            }
                            lx -= (plateW + 2.5.dp.toPx())
                            rx += (plateW + 2.5.dp.toPx())
                        }
                    }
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
                            contentColor = Color.White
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

    ForgeAtmosphericBackdrop {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onClose, modifier = Modifier.size(48.dp)) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = cs.onSurface)
                    }
                    Column {
                        Text(
                            text = "CHENNAI DIRECTORY · VERIFIED LISTINGS",
                            style = MaterialTheme.typography.labelSmall,
                            color = forge.accentInk,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            "Find a Gym",
                            style = MaterialTheme.typography.titleLarge,
                            fontFamily = ForgeDisplayFont,
                            fontWeight = FontWeight.Bold
                        )
                    }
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
                        CircularProgressIndicator(color = forge.accentInk)
                    }
                }
                is LoadState.Error -> {
                    Text(gymsState.message, color = cs.error, modifier = Modifier.padding(16.dp))
                }
                is LoadState.Success -> {
                    val zoneCounts = remember(gymsState.data) {
                        gymsState.data
                            .groupingBy {
                                val z = it.zone.trim()
                                val loc = it.locality.trim()
                                when {
                                    z.isNotBlank() && !z.equals("null", ignoreCase = true) -> z
                                    loc.isNotBlank() && !loc.equals("null", ignoreCase = true) -> loc
                                    else -> "Chennai Metro"
                                }
                            }
                            .eachCount()
                            .entries
                            .sortedByDescending { it.value }
                    }
                    val zones = remember(gymsState.data) {
                        listOf("All") + gymsState.data
                            .mapNotNull {
                                val z = it.zone.trim()
                                z.takeIf { s -> s.isNotBlank() && !s.equals("null", ignoreCase = true) && !s.equals("undefined", ignoreCase = true) }
                            }
                            .distinct()
                            .sorted()
                            .take(10)
                    }

                    // Interactive Chennai Zone Density Radar Preview Card (strictly derived from real DB counts)
                    if (zoneCounts.isNotEmpty()) {
                        Card(
                            shape = RoundedCornerShape(20.dp),
                            colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                            border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.45f)),
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 6.dp)
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Canvas(modifier = Modifier.size(72.dp)) {
                                    val center = Offset(size.width / 2f, size.height / 2f)
                                    val maxR = size.minDimension / 2f
                                    listOf(0.95f, 0.65f, 0.35f).forEach { factor ->
                                        drawCircle(
                                            color = forge.crimsonBorder.copy(alpha = 0.35f),
                                            radius = maxR * factor,
                                            center = center,
                                            style = Stroke(width = 1.dp.toPx())
                                        )
                                    }
                                    drawLine(
                                        color = forge.crimsonBorder.copy(alpha = 0.25f),
                                        start = Offset(0f, center.y),
                                        end = Offset(size.width, center.y),
                                        strokeWidth = 1.dp.toPx()
                                    )
                                    drawLine(
                                        color = forge.crimsonBorder.copy(alpha = 0.25f),
                                        start = Offset(center.x, 0f),
                                        end = Offset(center.x, size.height),
                                        strokeWidth = 1.dp.toPx()
                                    )
                                    val topClusters = zoneCounts.take(6)
                                    val maxCount = (topClusters.maxOfOrNull { it.value } ?: 1).coerceAtLeast(1)
                                    topClusters.forEachIndexed { idx, entry ->
                                        val angle = (idx * 60.0) * Math.PI / 180.0
                                        val dist = maxR * (0.38f + 0.42f * ((idx % 2) * 0.5f + 0.25f))
                                        val px = center.x + (Math.cos(angle) * dist).toFloat()
                                        val py = center.y + (Math.sin(angle) * dist).toFloat()
                                        val pinR = 3.5.dp.toPx() + (entry.value.toFloat() / maxCount.toFloat()) * 4.dp.toPx()
                                        val activePin = selectedZone.equals(entry.key, ignoreCase = true)
                                        drawCircle(
                                            color = if (activePin) forge.emerald else forge.crimsonPrimary,
                                            radius = pinR,
                                            center = Offset(px, py)
                                        )
                                    }
                                }
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(
                                        "Chennai Geo-Cluster Radar",
                                        style = MaterialTheme.typography.titleSmall,
                                        fontFamily = ForgeDisplayFont,
                                        fontWeight = FontWeight.Bold
                                    )
                                    val topSummary = zoneCounts.take(3).joinToString(" · ") { "${it.key}: ${it.value}" }
                                    Text(
                                        text = topSummary,
                                        style = MaterialTheme.typography.labelSmall,
                                        fontFamily = ForgeNumericFont,
                                        color = forge.amber
                                    )
                                    Text(
                                        text = "Tap a zone pill below to focus verified local listings.",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = cs.onSurfaceVariant
                                    )
                                }
                            }
                        }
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
                                .groupingBy {
                                    val loc = it.locality.trim()
                                    val z = it.zone.trim()
                                    when {
                                        loc.isNotBlank() && !loc.equals("null", ignoreCase = true) -> loc
                                        z.isNotBlank() && !z.equals("null", ignoreCase = true) -> z
                                        else -> "Chennai Metro"
                                    }
                                }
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
                                        q = if (area == "Chennai Metro") "" else area
                                        onSearchGyms(q)
                                        areaSummaryMode = false
                                    },
                                    shape = RoundedCornerShape(16.dp),
                                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                                    border = BorderStroke(1.dp, forge.border),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(14.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(area, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                        Text(
                                            "$count verified gyms",
                                            style = MaterialTheme.typography.labelMedium,
                                            fontFamily = ForgeNumericFont,
                                            color = forge.accentInk
                                        )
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
                                    shape = RoundedCornerShape(18.dp),
                                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                                    border = BorderStroke(1.dp, if (isFav) forge.crimsonBorder else forge.border),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Text(
                                                gym.name,
                                                style = MaterialTheme.typography.titleSmall,
                                                fontFamily = ForgeDisplayFont,
                                                fontWeight = FontWeight.Bold,
                                                modifier = Modifier.weight(1f)
                                            )
                                            IconButton(
                                                onClick = { onToggleFavoriteGym(gym.id) },
                                                modifier = Modifier.size(48.dp)
                                            ) {
                                                Icon(
                                                    imageVector = if (isFav) Icons.Rounded.Star else Icons.Rounded.StarOutline,
                                                    contentDescription = if (isFav) "Remove saved gym" else "Save gym",
                                                    tint = if (isFav) forge.amber else cs.onSurfaceVariant
                                                )
                                            }
                                        }
                                        Text(
                                            text = listOf(gym.locality, gym.zone, gym.pinCode)
                                                .map { it.trim() }
                                                .filter { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
                                                .joinToString(" · "),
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
                                                border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.65f)),
                                                modifier = Modifier.height(40.dp)
                                            ) {
                                                Icon(Icons.Rounded.Directions, contentDescription = "Directions", tint = forge.accentInk, modifier = Modifier.size(16.dp))
                                                Spacer(Modifier.width(4.dp))
                                                Text("Directions", color = cs.onSurface)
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
                                contentColor = Color.White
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
