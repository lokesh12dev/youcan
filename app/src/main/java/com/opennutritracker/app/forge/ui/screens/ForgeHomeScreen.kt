package com.opennutritracker.app.forge.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Insights
import androidx.compose.material.icons.rounded.LocalDrink
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import coil.ImageLoader
import coil.compose.AsyncImage
import coil.request.ImageRequest
import okhttp3.OkHttpClient
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.SelfImprovement
import androidx.compose.material.icons.rounded.WaterDrop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opennutritracker.app.domain.model.MealItem
import com.opennutritracker.app.domain.model.MealType
import com.opennutritracker.app.forge.data.ForgeMediaHelper
import com.opennutritracker.app.forge.model.ForgeSmartExerciseMatcher
import com.opennutritracker.app.forge.model.ForgeWorkoutAnalytics
import com.opennutritracker.app.forge.model.ExerciseCatalogEntry
import com.opennutritracker.app.forge.model.WorkoutCategory
import com.opennutritracker.app.forge.model.WorkoutPlanRecord
import com.opennutritracker.app.forge.model.WorkoutStatus
import com.opennutritracker.app.forge.ui.components.ForgeAtmosphericBackdrop
import com.opennutritracker.app.forge.ui.components.ForgeExerciseVideoPlayer
import com.opennutritracker.app.forge.ui.theme.ForgeDisplayFont
import com.opennutritracker.app.forge.ui.theme.ForgeNumericFont
import com.opennutritracker.app.forge.ui.theme.ForgePalette
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.ForgeUiState
import com.opennutritracker.app.forge.viewmodel.LoadState
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ForgeHomeScreen(
    state: ForgeUiState,
    onSelectDate: (LocalDate) -> Unit,
    onShiftWeek: (Int) -> Unit,
    onJumpToToday: () -> Unit,
    onStartFreestyle: (String, WorkoutCategory) -> Unit,
    onStartPlan: (com.opennutritracker.app.forge.model.WorkoutPlanRecord) -> Unit,
    onResumeDraft: () -> Unit,
    onMarkRestDay: () -> Unit,
    onOpenPlans: () -> Unit,
    onOpenHistory: () -> Unit,
    onOpenFindGym: () -> Unit,
    onOpenProgress: () -> Unit = {},
    onOpenScannerAssistant: () -> Unit = {},
    onOpenCameraCoach: () -> Unit = {},
    onOpenNutritionHub: () -> Unit = {},
    onOpenCoachingInbox: () -> Unit = {},
    onAddWater: (Int) -> Unit,
    onSearchCuratedFoods: (String) -> List<MealItem>,
    onSearchRemoteFoods: (String) -> Unit,
    onLogMeal: (MealType, MealItem, Double) -> Unit,
    onQuickAddFood: (MealType, String, Double, Double, Double, Double) -> Unit,
    onDeleteIntake: (String) -> Unit,
    mediaOkHttpClient: OkHttpClient? = null
) {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    var showLogWorkoutSheet by remember { mutableStateOf(false) }
    var showLogFoodSheet by remember { mutableStateOf(false) }
    var showPreviewSheet by remember { mutableStateOf(false) }
    var previewVideoExercise by remember { mutableStateOf<ExerciseCatalogEntry?>(null) }
    val plannedWeekdays = remember(state.onboardingProfile.weekdays) {
        state.onboardingProfile.weekdays.toSet()
    }

    val selectedIso = state.selectedDate.toString()
    val selectedDayWorkouts = remember(state.workouts, selectedIso) {
        state.workouts.filter { it.performedDate == selectedIso }
    }
    val completedToday = selectedDayWorkouts.filter { it.statusEnum == WorkoutStatus.COMPLETED }
    val setsToday = completedToday.sumOf { it.workingSetCount }
    val burnedToday = completedToday.sumOf { it.caloriesBurned }
    val durationTodaySec = completedToday.sumOf { it.durationSec }

    val eatenKcal = state.selectedDayIntakes.sumOf { it.totalKcal }.roundToInt()
    val eatenCarbs = state.selectedDayIntakes.sumOf { it.totalCarbs }
    val eatenProtein = state.selectedDayIntakes.sumOf { it.totalProtein }
    val eatenFat = state.selectedDayIntakes.sumOf { it.totalFat }

    val goalKcal = (state.selectedDayBreakdown?.totalGoalKcal ?: 2200.0).roundToInt().coerceAtLeast(1)
    val carbsGoal = (state.selectedDayBreakdown?.carbsGoalG ?: 250.0).coerceAtLeast(1.0)
    val proteinGoal = (state.selectedDayBreakdown?.proteinGoalG ?: 140.0).coerceAtLeast(1.0)
    val fatGoal = (state.selectedDayBreakdown?.fatGoalG ?: 70.0).coerceAtLeast(1.0)

    val weekDays = remember(state.weekStart) {
        (0..6).map { state.weekStart.plusDays(it.toLong()) }
    }
    val weekNum = ForgeWorkoutAnalytics.isoWeekNumber(state.weekStart)
    val firstName = state.session?.name?.trim()?.split(" ")?.firstOrNull()?.ifBlank { "Athlete" } ?: "Athlete"

    ForgeAtmosphericBackdrop(
        modifier = Modifier.fillMaxSize()
    ) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(
            modifier = Modifier
                .widthIn(max = 640.dp)
                .fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Greeting + Primary CTA
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Hi, $firstName",
                            style = MaterialTheme.typography.headlineLarge,
                            color = cs.onBackground
                        )
                        Text(
                            text = LocalDate.now().format(DateTimeFormatter.ofPattern("EEEE, d MMM yyyy")),
                            style = MaterialTheme.typography.bodyMedium,
                            color = cs.onSurfaceVariant
                        )
                        if (!state.syncStatus.isNullOrBlank()) {
                            Text(
                                text = state.syncStatus,
                                style = MaterialTheme.typography.labelSmall,
                                color = forge.accentInk
                            )
                        }
                    }

                    Button(
                        onClick = {
                            if (state.activeDraft != null) onResumeDraft() else showLogWorkoutSheet = true
                        },
                        shape = CircleShape,
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 0.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color.Transparent,
                            contentColor = Color.White
                        ),
                        modifier = Modifier
                            .height(46.dp)
                            .clip(CircleShape)
                            .background(ForgePalette.CrimsonCtaBrush, CircleShape)
                            .testTag("home_log_workout_button")
                    ) {
                        Icon(
                            imageVector = if (state.activeDraft != null) Icons.Rounded.PlayArrow else Icons.Rounded.Add,
                            contentDescription = "Log workout",
                            tint = Color.White
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = if (state.activeDraft != null) "Resume" else "Log workout",
                            fontWeight = FontWeight.Bold,
                            color = Color.White
                        )
                    }
                }
            }

            // Trainer Unread Notification Strip (only when real unread messages exist)
            if (state.unreadSpaceMessagesCount > 0) {
                item {
                    Surface(
                        onClick = onOpenCoachingInbox,
                        shape = RoundedCornerShape(14.dp),
                        color = forge.limeSoft,
                        border = BorderStroke(1.dp, forge.lime),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("home_unread_coach_banner")
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "${state.unreadSpaceMessagesCount} unread message(s) in Coaching Inbox",
                                style = MaterialTheme.typography.labelLarge,
                                color = forge.accentInk,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "Open →",
                                style = MaterialTheme.typography.labelMedium,
                                color = forge.accentInk,
                                fontWeight = FontWeight.ExtraBold
                            )
                        }
                    }
                }
            }

            // Member Home Workout Hero Card with crimson gradient scrim, preview sheet, & PR pill
            item {
                val activePlan = state.plans.firstOrNull()
                val topPr = state.personalRecords.firstOrNull()
                val verifiedGym = state.memberPortalOverview?.activeMemberships?.firstOrNull()
                val previewNames = remember(state.activeDraft, activePlan) {
                    when {
                        state.activeDraft != null -> state.activeDraft.exercises.map { it.exerciseName }
                        activePlan != null -> activePlan.exercises.map { it.exerciseName }
                        else -> listOf("Incline Dumbbell Press", "Barbell Row", "Lateral Raise")
                    }
                }
                Card(
                    onClick = {
                        if (state.activeDraft != null) onResumeDraft()
                        else if (activePlan != null) onStartPlan(activePlan)
                        else showLogWorkoutSheet = true
                    },
                    shape = RoundedCornerShape(22.dp),
                    border = BorderStroke(1.dp, ForgePalette.CrimsonBorder.copy(alpha = 0.4f)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(216.dp)
                        .testTag("home_hero_workout_card")
                ) {
                    Box(modifier = Modifier.fillMaxSize()) {
                        Image(
                            painter = painterResource(id = com.opennutritracker.app.R.drawable.img_hero_strength_back_1796403223409),
                            contentDescription = "FORGE training hero photograph",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(
                                    Brush.verticalGradient(
                                        colors = listOf(
                                            Color(0x40141414),
                                            Color(0x9945120F),
                                            Color(0xEE141414)
                                        )
                                    )
                                )
                        )
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(16.dp),
                            verticalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Surface(
                                    shape = CircleShape,
                                    color = ForgePalette.CrimsonPrimary,
                                    border = BorderStroke(1.dp, ForgePalette.CrimsonBorder)
                                ) {
                                    Text(
                                        text = if (state.activeDraft != null) "RESUME SESSION" else "TODAY'S WORKOUT",
                                        style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.1.sp),
                                        color = Color.White,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                                    )
                                }
                                if (verifiedGym != null) {
                                    Surface(
                                        shape = CircleShape,
                                        color = Color(0xCC141414),
                                        border = BorderStroke(1.dp, ForgePalette.ObsidianBorder)
                                    ) {
                                        Text(
                                            text = "Member · ${verifiedGym.organizationName}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = Color.White,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                                        )
                                    }
                                }
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(
                                        text = state.activeDraft?.title ?: activePlan?.name ?: "Build Your Strength Session",
                                        style = MaterialTheme.typography.titleLarge.copy(fontFamily = ForgeDisplayFont),
                                        color = Color.White,
                                        fontWeight = FontWeight.ExtraBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = if (topPr != null) {
                                            "Top PR: ${topPr.exerciseName} · e1RM ${ForgeWorkoutAnalytics.formatWeight(topPr.estimated1RmKg, state.weightUnit == "METRIC")}"
                                        } else {
                                            "${previewNames.size} movements ready · Guided demos & set timer"
                                        },
                                        style = MaterialTheme.typography.bodySmall,
                                        color = Color(0xFFDCDCE2),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Surface(
                                        onClick = {
                                            if (state.activeDraft != null) onResumeDraft()
                                            else if (activePlan != null) onStartPlan(activePlan)
                                            else showLogWorkoutSheet = true
                                        },
                                        shape = CircleShape,
                                        color = Color.Transparent,
                                        modifier = Modifier
                                            .height(36.dp)
                                            .clip(CircleShape)
                                            .background(ForgePalette.CrimsonCtaBrush, CircleShape)
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 14.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                                            Spacer(Modifier.width(4.dp))
                                            Text(
                                                if (state.activeDraft != null) "Resume" else "Start",
                                                style = MaterialTheme.typography.labelLarge,
                                                color = Color.White,
                                                fontWeight = FontWeight.Bold
                                            )
                                        }
                                    }
                                    Surface(
                                        onClick = { showPreviewSheet = true },
                                        shape = CircleShape,
                                        color = Color(0xD8222226),
                                        border = BorderStroke(1.dp, Color(0xFF42424A)),
                                        modifier = Modifier
                                            .height(36.dp)
                                            .testTag("home_preview_workout_button")
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 14.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Icon(Icons.Rounded.Visibility, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                                            Spacer(Modifier.width(5.dp))
                                            Text("Preview", style = MaterialTheme.typography.labelLarge, color = Color.White)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Active draft banner
            if (state.activeDraft != null) {
                item {
                    Card(
                        onClick = onResumeDraft,
                        shape = MaterialTheme.shapes.medium,
                        colors = CardDefaults.cardColors(containerColor = forge.limeSoft),
                        border = BorderStroke(1.dp, forge.lime),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("home_active_draft_card")
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "LIVE SESSION IN PROGRESS",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = forge.accentInk
                                )
                                Text(
                                    text = state.activeDraft.title,
                                    style = MaterialTheme.typography.titleMedium,
                                    color = cs.onSurface
                                )
                                Text(
                                    text = "${ForgeWorkoutAnalytics.formatDuration(state.runnerElapsedSec)} · ${state.activeDraft.exercises.size} exercises",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant
                                )
                            }
                            Icon(
                                imageVector = Icons.Rounded.PlayArrow,
                                contentDescription = "Resume workout",
                                tint = forge.accentInk,
                                modifier = Modifier.size(28.dp)
                            )
                        }
                    }
                }
            }

            // Your Week Card
            item {
                Card(
                    shape = MaterialTheme.shapes.large,
                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "Your week",
                                style = MaterialTheme.typography.titleMedium,
                                color = cs.onSurface
                            )
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconButton(
                                    onClick = { onShiftWeek(-1) },
                                    modifier = Modifier
                                        .size(48.dp)
                                        .testTag("week_prev_button")
                                ) {
                                    Icon(
                                        Icons.AutoMirrored.Rounded.KeyboardArrowLeft,
                                        contentDescription = "Previous week"
                                    )
                                }
                                Surface(
                                    onClick = onJumpToToday,
                                    shape = CircleShape,
                                    color = forge.surfaceMuted,
                                    modifier = Modifier.testTag("week_today_chip")
                                ) {
                                    Text(
                                        text = "Week $weekNum",
                                        style = MaterialTheme.typography.labelMedium,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                                    )
                                }
                                IconButton(
                                    onClick = { onShiftWeek(1) },
                                    modifier = Modifier
                                        .size(48.dp)
                                        .testTag("week_next_button")
                                ) {
                                    Icon(
                                        Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                                        contentDescription = "Next week"
                                    )
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(10.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            val today = LocalDate.now()
                            weekDays.forEach { day ->
                                val iso = day.toString()
                                val selected = day == state.selectedDate
                                val hasCompleted = state.workouts.any {
                                    it.performedDate == iso && it.statusEnum == WorkoutStatus.COMPLETED
                                }
                                val hasRest = !hasCompleted && state.workouts.any {
                                    it.performedDate == iso && it.statusEnum == WorkoutStatus.REST
                                }
                                val isPlanned = !hasCompleted && !hasRest && !day.isBefore(today) && plannedWeekdays.contains(day.dayOfWeek.value)
                                Surface(
                                    onClick = { onSelectDate(day) },
                                    shape = RoundedCornerShape(14.dp),
                                    color = if (selected) ForgePalette.CrimsonGlow.copy(alpha = 0.38f) else ForgePalette.ObsidianElevated,
                                    border = BorderStroke(
                                        width = if (selected) 1.5.dp else 1.dp,
                                        color = if (selected) ForgePalette.CrimsonBorder else forge.border
                                    ),
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("calendar_day_$iso")
                                ) {
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 8.dp)
                                    ) {
                                        Text(
                                            text = day.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.getDefault()),
                                            style = MaterialTheme.typography.labelSmall,
                                            color = if (selected) Color.White else cs.onSurfaceVariant
                                        )
                                        Spacer(modifier = Modifier.height(4.dp))
                                        Text(
                                            text = "${day.dayOfMonth}",
                                            style = MaterialTheme.typography.titleSmall.copy(fontFamily = ForgeNumericFont),
                                            fontWeight = FontWeight.Bold,
                                            color = if (selected) Color.White else cs.onSurface
                                        )
                                        Spacer(modifier = Modifier.height(5.dp))
                                        Box(
                                            modifier = Modifier
                                                .size(7.dp)
                                                .clip(CircleShape)
                                                .background(
                                                    when {
                                                        hasCompleted -> forge.emerald
                                                        hasRest -> forge.restDot
                                                        isPlanned -> ForgePalette.CrimsonTextBright
                                                        else -> forge.border
                                                    }
                                                )
                                        )
                                    }
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(14.dp))
                        HorizontalDivider(color = forge.border)
                        Spacer(modifier = Modifier.height(12.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            WeekMetricCol("Sets", "$setsToday")
                            WeekMetricCol("Burned", "$burnedToday kcal")
                            WeekMetricCol("Eaten", "$eatenKcal kcal")
                            WeekMetricCol("Duration", ForgeWorkoutAnalytics.formatDuration(durationTodaySec))
                        }
                    }
                }
            }

            // Quick Actions Row (Plans, History, Rest, Find Gym)
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    QuickActionTile(
                        icon = Icons.Rounded.FitnessCenter,
                        label = "Plans",
                        modifier = Modifier
                            .weight(1f)
                            .testTag("home_plans_button"),
                        onClick = onOpenPlans
                    )
                    QuickActionTile(
                        icon = Icons.Rounded.History,
                        label = "History",
                        modifier = Modifier
                            .weight(1f)
                            .testTag("home_history_button"),
                        onClick = onOpenHistory
                    )
                    QuickActionTile(
                        icon = Icons.Rounded.SelfImprovement,
                        label = "Rest Day",
                        modifier = Modifier
                            .weight(1f)
                            .testTag("home_rest_day_button"),
                        onClick = onMarkRestDay
                    )
                    QuickActionTile(
                        icon = Icons.Rounded.Bolt,
                        label = "Find Gym",
                        modifier = Modifier
                            .weight(1f)
                            .testTag("home_find_gym_button"),
                        onClick = onOpenFindGym
                    )
                }
            }

            // Secondary M4 Quick Actions Row (Progress, Nutrition Hub, Scan & AI, Pose Coach)
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    QuickActionTile(
                        icon = Icons.Rounded.Insights,
                        label = "Progress",
                        modifier = Modifier
                            .weight(1f)
                            .testTag("home_progress_button"),
                        onClick = onOpenProgress
                    )
                    QuickActionTile(
                        icon = Icons.Rounded.Restaurant,
                        label = "Indian Diet",
                        modifier = Modifier
                            .weight(1f)
                            .testTag("home_nutrition_hub_button"),
                        onClick = onOpenNutritionHub
                    )
                    QuickActionTile(
                        icon = Icons.Rounded.AutoAwesome,
                        label = "Scan & AI",
                        modifier = Modifier
                            .weight(1f)
                            .testTag("home_scanner_ai_button"),
                        onClick = onOpenScannerAssistant
                    )
                    QuickActionTile(
                        icon = Icons.Rounded.CameraAlt,
                        label = "Pose Coach",
                        modifier = Modifier
                            .weight(1f)
                            .testTag("home_form_coach_button"),
                        onClick = onOpenCameraCoach
                    )
                }
            }

            // Nutrition & Macro Rings Card
            item {
                val waterGoal = state.nutriConfig.waterGoalMl.coerceAtLeast(1)
                val waterProgress = (state.selectedDayWaterMl.toFloat() / waterGoal.toFloat()).coerceIn(0f, 1f)
                Card(
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "FORGE FUEL · NUTRITION",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = forge.accentInk,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = "Nutrition & Macros",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontFamily = ForgeDisplayFont,
                                    fontWeight = FontWeight.Bold,
                                    color = cs.onSurface
                                )
                                Text(
                                    text = "Goal $goalKcal kcal (includes +$burnedToday burned)",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = cs.onSurfaceVariant
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Box(
                                modifier = Modifier
                                    .height(44.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(ForgePalette.CrimsonCtaBrush)
                                    .clickable { showLogFoodSheet = true }
                                    .padding(horizontal = 14.dp)
                                    .testTag("home_log_food_button"),
                                contentAlignment = Alignment.Center
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Icon(
                                        Icons.Rounded.Restaurant,
                                        contentDescription = "Log food",
                                        tint = Color.White,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Text(
                                        "Log Food",
                                        color = Color.White,
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(18.dp)
                        ) {
                            CalorieRingGauge(
                                eaten = eatenKcal,
                                goal = goalKcal,
                                ringColor = forge.crimsonPrimary,
                                trackColor = ForgePalette.ObsidianElevated
                            )
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                MacroProgressBar(
                                    label = "Protein",
                                    grams = eatenProtein,
                                    goalG = proteinGoal,
                                    color = forge.emerald,
                                    trackColor = ForgePalette.ObsidianElevated
                                )
                                MacroProgressBar(
                                    label = "Carbs",
                                    grams = eatenCarbs,
                                    goalG = carbsGoal,
                                    color = forge.amber,
                                    trackColor = ForgePalette.ObsidianElevated
                                )
                                MacroProgressBar(
                                    label = "Fat",
                                    grams = eatenFat,
                                    goalG = fatGoal,
                                    color = forge.lavender,
                                    trackColor = ForgePalette.ObsidianElevated
                                )
                            }
                        }

                        HorizontalDivider(color = forge.border)

                        // Hydration row with interactive progress bar
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Box(
                                        modifier = Modifier
                                            .size(34.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(forge.water.copy(alpha = 0.16f)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.WaterDrop,
                                            contentDescription = "Water intake",
                                            tint = forge.water,
                                            modifier = Modifier.size(18.dp)
                                        )
                                    }
                                    Spacer(modifier = Modifier.width(10.dp))
                                    Column {
                                        Text(
                                            text = "${state.selectedDayWaterMl} / ${state.nutriConfig.waterGoalMl} ml",
                                            style = MaterialTheme.typography.titleSmall,
                                            fontFamily = ForgeNumericFont,
                                            fontWeight = FontWeight.Bold
                                        )
                                        Text(
                                            text = "${(waterProgress * 100f).roundToInt()}% Daily Hydration",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onSurfaceVariant
                                        )
                                    }
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    OutlinedButton(
                                        onClick = { onAddWater(250) },
                                        border = BorderStroke(1.dp, forge.water.copy(alpha = 0.5f)),
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                        modifier = Modifier
                                            .height(44.dp)
                                            .testTag("water_add_250_button")
                                    ) {
                                        Icon(
                                            Icons.Rounded.LocalDrink,
                                            contentDescription = "Add 250ml water",
                                            tint = forge.water,
                                            modifier = Modifier.size(15.dp)
                                        )
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text("+250ml", color = cs.onSurface)
                                    }
                                    OutlinedButton(
                                        onClick = { onAddWater(500) },
                                        border = BorderStroke(1.dp, forge.water.copy(alpha = 0.5f)),
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                        modifier = Modifier
                                            .height(44.dp)
                                            .testTag("water_add_500_button")
                                    ) {
                                        Text("+500ml", color = forge.water, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                            LinearProgressIndicator(
                                progress = { waterProgress },
                                color = forge.water,
                                trackColor = ForgePalette.ObsidianElevated,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(6.dp)
                                    .clip(CircleShape)
                            )
                        }
                    }
                }
            }

            // Food Diary Entries
            if (state.selectedDayIntakes.isNotEmpty()) {
                item {
                    Card(
                        shape = MaterialTheme.shapes.large,
                        colors = CardDefaults.cardColors(containerColor = cs.surface),
                        border = BorderStroke(1.dp, forge.border),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Text(
                                text = "Food Diary (${state.selectedDayIntakes.size})",
                                style = MaterialTheme.typography.titleMedium
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            state.selectedDayIntakes.forEachIndexed { index, intake ->
                                if (index > 0) HorizontalDivider(color = forge.border, modifier = Modifier.padding(vertical = 8.dp))
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Image(
                                        painter = painterResource(id = ForgeMediaHelper.mealPhotoDrawable(intake.mealType.label)),
                                        contentDescription = "${intake.mealType.label} photo",
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .size(40.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                    )
                                    Spacer(modifier = Modifier.width(10.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = intake.mealName,
                                            style = MaterialTheme.typography.bodyLarge,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = "${intake.mealType.label} · ${intake.amount.roundToInt()} ${intake.unit} · P ${intake.totalProtein.roundToInt()}g C ${intake.totalCarbs.roundToInt()}g F ${intake.totalFat.roundToInt()}g",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onSurfaceVariant
                                        )
                                    }
                                    Text(
                                        text = "${intake.totalKcal.roundToInt()} kcal",
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.Bold
                                    )
                                    IconButton(
                                        onClick = { onDeleteIntake(intake.id) },
                                        modifier = Modifier.size(48.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.DeleteOutline,
                                            contentDescription = "Delete meal entry",
                                            tint = cs.onSurfaceVariant
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Weekly Insight Bar Chart
            item {
                Card(
                    shape = MaterialTheme.shapes.large,
                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text(
                            text = "Weekly Training Volume",
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            text = "Completed sets per day (Mon–Sun)",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.height(14.dp))
                        val daySets = weekDays.map { day ->
                            val iso = day.toString()
                            day to state.workouts
                                .filter { it.performedDate == iso && it.statusEnum == WorkoutStatus.COMPLETED }
                                .sumOf { it.workingSetCount }
                        }
                        val maxSets = (daySets.maxOfOrNull { it.second } ?: 0).coerceAtLeast(10)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(110.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.Bottom
                        ) {
                            daySets.forEach { (day, sets) ->
                                val fraction = (sets.toFloat() / maxSets.toFloat()).coerceIn(0.06f, 1f)
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.Bottom,
                                    modifier = Modifier.weight(1f)
                                ) {
                                    if (sets > 0) {
                                        Text(
                                            text = "$sets",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = cs.onSurfaceVariant
                                        )
                                    }
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Box(
                                        modifier = Modifier
                                            .width(22.dp)
                                            .height((74 * fraction).dp)
                                            .clip(RoundedCornerShape(topStart = 8.dp, topEnd = 8.dp))
                                            .background(if (sets > 0) forge.lime else forge.surfaceMuted)
                                    )
                                    Spacer(modifier = Modifier.height(6.dp))
                                    Text(
                                        text = day.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.getDefault()),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = cs.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Selected Day Workouts
            item {
                Card(
                    shape = MaterialTheme.shapes.large,
                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            text = "Sessions on ${state.selectedDate}",
                            style = MaterialTheme.typography.titleMedium
                        )
                        if (selectedDayWorkouts.isEmpty()) {
                            Text(
                                text = "No sessions logged for this date yet. Tap Log workout to start freestyle or pick a split.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = cs.onSurfaceVariant
                            )
                        } else {
                            selectedDayWorkouts.forEach { wk ->
                                Surface(
                                    shape = MaterialTheme.shapes.medium,
                                    color = forge.surfaceMuted,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(12.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(wk.title, style = MaterialTheme.typography.titleSmall)
                                            Text(
                                                text = if (wk.statusEnum == WorkoutStatus.REST) {
                                                    "Recovery · Rest day"
                                                } else {
                                                    "${wk.categoryEnum.label} · ${wk.workingSetCount} sets · ${ForgeWorkoutAnalytics.formatDuration(wk.durationSec)} · ${wk.caloriesBurned} kcal"
                                                },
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
            }
        }
    }
    }

    if (showPreviewSheet) {
        val activePlan = state.plans.firstOrNull()
        val movementNames = remember(state.activeDraft, activePlan) {
            when {
                state.activeDraft != null -> state.activeDraft.exercises.map { it.exerciseName }
                activePlan != null -> activePlan.exercises.map { it.exerciseName }
                else -> listOf("Incline Dumbbell Press", "Barbell Row", "Lateral Raise", "Goblet Squat")
            }
        }
        val catalog = (state.exercisesState as? LoadState.Success)?.data.orEmpty()
        var previewTab by remember { mutableStateOf("MAIN") }
        val matched = remember(movementNames, catalog) {
            movementNames.map { title ->
                title to ForgeSmartExerciseMatcher.rankExercises(catalog = catalog, rawQuery = title).firstOrNull()?.entry
            }
        }
        val warmupPreview = remember(catalog) {
            catalog.filter { it.isWarmup && it.hasVerifiedVideo }.take(8).map { it.name to it }
        }
        val cooldownPreview = remember(catalog) {
            catalog.filter { it.isCooldown && it.hasVerifiedVideo }.take(8).map { it.name to it }
        }
        val activeRows = when (previewTab) {
            "WARMUP" -> warmupPreview
            "COOLDOWN" -> cooldownPreview
            else -> matched
        }
        val context = LocalContext.current
        val coilLoader = remember(mediaOkHttpClient, context) {
            mediaOkHttpClient?.let { client ->
                ImageLoader.Builder(context).okHttpClient(client).build()
            }
        }
        ModalBottomSheet(
            onDismissRequest = {
                showPreviewSheet = false
                previewVideoExercise = null
            },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = ForgePalette.ObsidianSurface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "WORKOUT PREVIEW",
                            style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.4.sp),
                            color = ForgePalette.CrimsonTextBright
                        )
                        Text(
                            text = state.activeDraft?.title ?: activePlan?.name ?: "Today's Strength Session",
                            style = MaterialTheme.typography.titleLarge.copy(fontFamily = ForgeDisplayFont),
                            color = Color.White
                        )
                    }
                    Surface(
                        onClick = {
                            showPreviewSheet = false
                            previewVideoExercise = null
                            if (state.activeDraft != null) onResumeDraft()
                            else if (activePlan != null) onStartPlan(activePlan)
                            else showLogWorkoutSheet = true
                        },
                        shape = CircleShape,
                        color = Color.Transparent,
                        modifier = Modifier
                            .height(38.dp)
                            .clip(CircleShape)
                            .background(ForgePalette.CrimsonCtaBrush, CircleShape)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                if (state.activeDraft != null) "Resume" else "Launch",
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                style = MaterialTheme.typography.labelLarge
                            )
                        }
                    }
                }

                if (previewVideoExercise != null && mediaOkHttpClient != null) {
                    ForgeExerciseVideoPlayer(
                        mediaAssets = previewVideoExercise!!.mediaAssets,
                        okHttpClient = mediaOkHttpClient,
                        exerciseTitle = previewVideoExercise!!.name,
                        autoPlay = true,
                        defaultMuted = true,
                        compactMode = true
                    )
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    listOf(
                        "MAIN" to "Main (${matched.size})",
                        "WARMUP" to "Warm-Up (${warmupPreview.size})",
                        "COOLDOWN" to "Cool-Down (${cooldownPreview.size})"
                    ).forEach { (key, label) ->
                        val selected = previewTab == key
                        FilterChip(
                            selected = selected,
                            onClick = {
                                previewTab = key
                                previewVideoExercise = when (key) {
                                    "WARMUP" -> warmupPreview.firstOrNull()?.second
                                    "COOLDOWN" -> cooldownPreview.firstOrNull()?.second
                                    else -> matched.firstOrNull()?.second
                                }
                            },
                            label = { Text(label) },
                            modifier = Modifier.testTag("preview_tab_${key.lowercase()}")
                        )
                    }
                }

                LazyColumn(
                    modifier = Modifier.height(if (previewVideoExercise != null) 170.dp else 280.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(count = activeRows.size) { index ->
                        val (title, ex) = activeRows[index]
                        val thumbUrl = ex?.primaryMedia?.thumbnailUrl
                            ?: ex?.mediaAssets?.firstOrNull { !it.thumbnailUrl.isNullOrBlank() }?.thumbnailUrl
                        Surface(
                            onClick = { if (ex != null) previewVideoExercise = ex },
                            shape = RoundedCornerShape(14.dp),
                            color = ForgePalette.ObsidianElevated,
                            border = BorderStroke(
                                1.dp,
                                if (previewVideoExercise?.id == ex?.id && ex != null) ForgePalette.CrimsonBorder else forge.border
                            ),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(56.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(ForgePalette.ObsidianSurface),
                                    contentAlignment = Alignment.Center
                                ) {
                                    if (!thumbUrl.isNullOrBlank() && coilLoader != null) {
                                        AsyncImage(
                                            model = ImageRequest.Builder(context).data(thumbUrl).crossfade(true).build(),
                                            imageLoader = coilLoader,
                                            contentDescription = title,
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.fillMaxSize()
                                        )
                                    } else {
                                        Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = ForgePalette.CrimsonTextBright)
                                    }
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(title, color = Color.White, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        text = ex?.let { "${it.primaryMuscles} · ${it.equipment ?: "Studio"}" } ?: "Form video matched on load",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = cs.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                if (ex != null && ex.mediaAssets.isNotEmpty()) {
                                    Icon(
                                        Icons.Rounded.PlayArrow,
                                        contentDescription = "Preview video",
                                        tint = ForgePalette.CrimsonTextBright
                                    )
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(12.dp))
            }
        }
    }

    if (showLogWorkoutSheet) {
        ModalBottomSheet(onDismissRequest = { showLogWorkoutSheet = false }) {
            LogWorkoutChooserSheet(
                plans = state.plans,
                onStartFreestyle = { title, category ->
                    showLogWorkoutSheet = false
                    onStartFreestyle(title, category)
                },
                onStartPlan = { plan ->
                    showLogWorkoutSheet = false
                    onStartPlan(plan)
                },
                onMarkRest = {
                    showLogWorkoutSheet = false
                    onMarkRestDay()
                }
            )
        }
    }

    if (showLogFoodSheet) {
        ModalBottomSheet(onDismissRequest = { showLogFoodSheet = false }) {
            LogFoodSheet(
                remoteFoodState = state.remoteFoodState,
                onSearchCurated = onSearchCuratedFoods,
                onSearchRemote = onSearchRemoteFoods,
                onLogMeal = { mealType, meal, grams ->
                    onLogMeal(mealType, meal, grams)
                    showLogFoodSheet = false
                },
                onQuickAdd = { mealType, title, kcal, p, c, f ->
                    onQuickAddFood(mealType, title, kcal, p, c, f)
                    showLogFoodSheet = false
                }
            )
        }
    }
}

@Composable
private fun WeekMetricCol(label: String, value: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun QuickActionTile(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val forge = LocalForgeColors.current
    Surface(
        onClick = onClick,
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, forge.border),
        modifier = modifier.height(72.dp)
    ) {
        Column(
            modifier = Modifier.fillMaxSize(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Icon(icon, contentDescription = label, tint = MaterialTheme.colorScheme.onSurface, modifier = Modifier.size(20.dp))
            Spacer(modifier = Modifier.height(4.dp))
            Text(label, style = MaterialTheme.typography.labelMedium, maxLines = 1)
        }
    }
}

@Composable
private fun CalorieRingGauge(
    eaten: Int,
    goal: Int,
    ringColor: Color,
    trackColor: Color
) {
    val progress = (eaten.toFloat() / goal.toFloat()).coerceIn(0f, 1f)
    val remaining = (goal - eaten).coerceAtLeast(0)
    Box(
        modifier = Modifier.size(116.dp),
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val strokeWidth = 12.dp.toPx()
            val inset = strokeWidth / 2f
            val arcSize = Size(size.width - strokeWidth, size.height - strokeWidth)
            drawArc(
                color = trackColor,
                startAngle = -90f,
                sweepAngle = 360f,
                useCenter = false,
                topLeft = Offset(inset, inset),
                size = arcSize,
                style = Stroke(width = strokeWidth, cap = StrokeCap.Round)
            )
            drawArc(
                color = ringColor,
                startAngle = -90f,
                sweepAngle = 360f * progress,
                useCenter = false,
                topLeft = Offset(inset, inset),
                size = arcSize,
                style = Stroke(width = strokeWidth, cap = StrokeCap.Round)
            )
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                text = "$remaining",
                style = MaterialTheme.typography.titleLarge,
                fontFamily = ForgeNumericFont,
                fontWeight = FontWeight.ExtraBold,
                color = MaterialTheme.colorScheme.onSurface
            )
            Text(
                text = "kcal left",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun MacroProgressBar(
    label: String,
    grams: Double,
    goalG: Double,
    color: Color,
    trackColor: Color
) {
    val pct = (grams / goalG).toFloat().coerceIn(0f, 1f)
    Column {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, style = MaterialTheme.typography.labelMedium)
            Text(
                "${grams.roundToInt()} / ${goalG.roundToInt()} g",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Spacer(modifier = Modifier.height(4.dp))
        LinearProgressIndicator(
            progress = { pct },
            color = color,
            trackColor = trackColor,
            modifier = Modifier
                .fillMaxWidth()
                .height(7.dp)
                .clip(CircleShape)
        )
    }
}

@Composable
private fun LogWorkoutChooserSheet(
    plans: List<com.opennutritracker.app.forge.model.WorkoutPlanRecord>,
    onStartFreestyle: (String, WorkoutCategory) -> Unit,
    onStartPlan: (com.opennutritracker.app.forge.model.WorkoutPlanRecord) -> Unit,
    onMarkRest: () -> Unit
) {
    var title by remember { mutableStateOf("Strength Training") }
    var category by remember { mutableStateOf(WorkoutCategory.FULL_BODY) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Start Workout", style = MaterialTheme.typography.headlineSmall)
        OutlinedTextField(
            value = title,
            onValueChange = { title = it },
            singleLine = true,
            label = { Text("Session title") },
            modifier = Modifier.fillMaxWidth()
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(
                WorkoutCategory.FULL_BODY,
                WorkoutCategory.PUSH,
                WorkoutCategory.PULL,
                WorkoutCategory.LEGS
            ).forEach { cat ->
                FilterChip(
                    selected = category == cat,
                    onClick = { category = cat },
                    label = { Text(cat.label) }
                )
            }
        }
        Button(
            onClick = { onStartFreestyle(title, category) },
            colors = ButtonDefaults.buttonColors(
                containerColor = LocalForgeColors.current.lime,
                contentColor = Color.White
            ),
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp)
                .testTag("start_freestyle_workout_button")
        ) {
            Text("Start Empty / Freestyle Workout", fontWeight = FontWeight.Bold)
        }

        if (plans.isNotEmpty()) {
            Text("Or start from a saved split", style = MaterialTheme.typography.titleSmall)
            plans.take(4).forEach { plan ->
                OutlinedButton(
                    onClick = { onStartPlan(plan) },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("${plan.name} (${plan.exercises.size} exercises)")
                }
            }
        }

        TextButton(
            onClick = onMarkRest,
            modifier = Modifier.align(Alignment.CenterHorizontally)
        ) {
            Text("Mark selected day as Rest Day")
        }
        Spacer(modifier = Modifier.height(16.dp))
    }
}

@Composable
private fun LogFoodSheet(
    remoteFoodState: LoadState<List<MealItem>>,
    onSearchCurated: (String) -> List<MealItem>,
    onSearchRemote: (String) -> Unit,
    onLogMeal: (MealType, MealItem, Double) -> Unit,
    onQuickAdd: (MealType, String, Double, Double, Double, Double) -> Unit
) {
    var selectedMealType by remember { mutableStateOf(MealType.LUNCH) }
    var query by remember { mutableStateOf("") }
    var quickMode by remember { mutableStateOf(false) }
    var quickTitle by remember { mutableStateOf("") }
    var quickKcal by remember { mutableStateOf("450") }
    var quickProtein by remember { mutableStateOf("35") }
    var quickCarbs by remember { mutableStateOf("45") }
    var quickFat by remember { mutableStateOf("14") }
    var chosenMeal by remember { mutableStateOf<MealItem?>(null) }
    var gramsText by remember { mutableStateOf("150") }

    val curated = remember(query) { onSearchCurated(query).take(12) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Log Food", style = MaterialTheme.typography.headlineSmall)
            TextButton(onClick = { quickMode = !quickMode }) {
                Text(if (quickMode) "Food Catalog" else "Quick Add Macros")
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            MealType.entries.forEach { mt ->
                FilterChip(
                    selected = selectedMealType == mt,
                    onClick = { selectedMealType = mt },
                    label = { Text(mt.label) }
                )
            }
        }

        if (quickMode) {
            OutlinedTextField(
                value = quickTitle,
                onValueChange = { quickTitle = it },
                label = { Text("Meal name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = quickKcal,
                    onValueChange = { quickKcal = it },
                    label = { Text("kcal") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(1f)
                )
                OutlinedTextField(
                    value = quickProtein,
                    onValueChange = { quickProtein = it },
                    label = { Text("Protein g") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(1f)
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = quickCarbs,
                    onValueChange = { quickCarbs = it },
                    label = { Text("Carbs g") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(1f)
                )
                OutlinedTextField(
                    value = quickFat,
                    onValueChange = { quickFat = it },
                    label = { Text("Fat g") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(1f)
                )
            }
            Button(
                onClick = {
                    onQuickAdd(
                        selectedMealType,
                        quickTitle.ifBlank { "Quick meal" },
                        quickKcal.toDoubleOrNull() ?: 0.0,
                        quickProtein.toDoubleOrNull() ?: 0.0,
                        quickCarbs.toDoubleOrNull() ?: 0.0,
                        quickFat.toDoubleOrNull() ?: 0.0
                    )
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            ) {
                Text("Save Meal Entry")
            }
        } else {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                singleLine = true,
                label = { Text("Search curated foods or Open Food Facts") },
                trailingIcon = {
                    TextButton(onClick = { onSearchRemote(query) }) { Text("Online") }
                },
                modifier = Modifier.fillMaxWidth()
            )
            if (remoteFoodState is LoadState.Loading) {
                LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            } else if (remoteFoodState is LoadState.Error) {
                Text(remoteFoodState.message, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            }
            val combined = buildList {
                if (remoteFoodState is LoadState.Success) addAll(remoteFoodState.data.take(8))
                addAll(curated)
            }
            LazyColumn(modifier = Modifier.height(260.dp)) {
                items(combined, key = { "${it.source}_${it.code}_${it.name}" }) { item ->
                    ListItemFoodRow(
                        item = item,
                        onPick = { chosenMeal = item }
                    )
                }
            }
        }
        Spacer(modifier = Modifier.height(16.dp))
    }

    if (chosenMeal != null) {
        val meal = chosenMeal!!
        AlertDialog(
            onDismissRequest = { chosenMeal = null },
            title = { Text(meal.name) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "${meal.nutriments.energyKcal100.roundToInt()} kcal / 100g · P ${meal.nutriments.proteins100.roundToInt()}g C ${meal.nutriments.carbohydrates100.roundToInt()}g F ${meal.nutriments.fat100.roundToInt()}g",
                        style = MaterialTheme.typography.bodySmall
                    )
                    OutlinedTextField(
                        value = gramsText,
                        onValueChange = { gramsText = it },
                        label = { Text("Amount (${meal.servingUnit ?: "g"})") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val amt = gramsText.toDoubleOrNull()?.coerceIn(1.0, 5000.0) ?: 100.0
                        chosenMeal = null
                        onLogMeal(selectedMealType, meal, amt)
                    }
                ) { Text("Log") }
            },
            dismissButton = {
                TextButton(onClick = { chosenMeal = null }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun ListItemFoodRow(item: MealItem, onPick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onPick)
            .padding(vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(item.name, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                text = "${item.nutriments.energyKcal100.roundToInt()} kcal/100g · P ${item.nutriments.proteins100.roundToInt()}g",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Icon(Icons.Rounded.Add, contentDescription = "Select food")
    }
}
