package com.opennutritracker.app.forge.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opennutritracker.app.R
import com.opennutritracker.app.domain.calc.BMICalc
import com.opennutritracker.app.forge.data.ForgeMediaHelper
import com.opennutritracker.app.forge.model.ForgeExperienceLevel
import com.opennutritracker.app.forge.model.ForgeOnboardingGoal
import com.opennutritracker.app.forge.model.ForgeOnboardingProfile
import com.opennutritracker.app.forge.ui.components.ForgeAtmosphericBackdrop
import com.opennutritracker.app.forge.ui.components.ForgeSelectableCrimsonCard
import com.opennutritracker.app.forge.ui.theme.ForgeDisplayFont
import com.opennutritracker.app.forge.ui.theme.ForgeNumericFont
import com.opennutritracker.app.forge.ui.theme.ForgePalette
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import kotlin.math.roundToInt

private val EQUIPMENT_CHOICES = listOf(
    "Dumbbells",
    "Barbell",
    "Machines",
    "Cables",
    "Bodyweight",
    "Kettlebells",
    "Resistance Bands",
    "Cardio"
)

private val WEEKDAY_OPTIONS = listOf(
    1 to "Mon",
    2 to "Tue",
    3 to "Wed",
    4 to "Thu",
    5 to "Fri",
    6 to "Sat",
    7 to "Sun"
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ForgeOnboardingScreen(
    initialProfile: ForgeOnboardingProfile,
    initialUnits: String = "METRIC",
    isOfflineLocal: Boolean = true,
    allowDismiss: Boolean,
    onUploadAvatarPhoto: ((android.net.Uri) -> Unit)? = null,
    onComplete: (ForgeOnboardingProfile, String) -> Unit,
    onSkip: () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val totalSteps = 7

    var step by rememberSaveable { mutableIntStateOf(1) }
    var goal by rememberSaveable { mutableStateOf(initialProfile.goal) }
    var experience by rememberSaveable { mutableStateOf(initialProfile.experience) }
    var equipment by remember { mutableStateOf(initialProfile.equipment.ifEmpty { listOf("Dumbbells", "Machines", "Bodyweight") }) }
    var daysPerWeek by rememberSaveable { mutableIntStateOf(initialProfile.daysPerWeek.coerceIn(1, 7)) }
    var weekdays by remember { mutableStateOf(initialProfile.weekdays.ifEmpty { listOf(1, 3, 5, 6) }) }
    var preferredUnits by rememberSaveable { mutableStateOf(initialUnits) }
    var heightText by rememberSaveable { mutableStateOf(initialProfile.heightCm.toInt().toString()) }
    var weightText by rememberSaveable { mutableStateOf(initialProfile.weightKg.toInt().toString()) }
    var birthdayText by rememberSaveable { mutableStateOf(initialProfile.birthdayIso) }
    var artworkAvatarId by rememberSaveable { mutableStateOf(initialProfile.artworkAvatarId) }
    var validationError by remember { mutableStateOf<String?>(null) }

    val avatarPhotoPicker = androidx.activity.compose.rememberLauncherForActivityResult(
        contract = androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            onUploadAvatarPhoto?.invoke(uri)
        }
    }

    fun buildProfile(completed: Boolean): ForgeOnboardingProfile {
        val h = (heightText.toDoubleOrNull() ?: initialProfile.heightCm).coerceIn(50.0, 300.0)
        val w = (weightText.toDoubleOrNull() ?: initialProfile.weightKg).coerceIn(20.0, 400.0)
        val birthday = birthdayText.trim().takeIf { Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(it) }
            ?: initialProfile.birthdayIso
        return ForgeOnboardingProfile(
            goal = goal,
            experience = experience,
            equipment = equipment.ifEmpty { listOf("Bodyweight") },
            daysPerWeek = daysPerWeek.coerceIn(1, 7),
            weekdays = weekdays.sorted().distinct().ifEmpty { listOf(1, 3, 5) },
            birthdayIso = birthday,
            heightCm = h,
            weightKg = w,
            artworkAvatarId = artworkAvatarId,
            completed = completed
        )
    }

    BackHandler {
        if (step > 1) {
            validationError = null
            step -= 1
        } else if (allowDismiss) {
            onSkip()
        }
    }

    ForgeAtmosphericBackdrop(
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
    ) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Column(
                modifier = Modifier
                    .widthIn(max = 600.dp)
                    .fillMaxSize()
                    .padding(horizontal = 16.dp, vertical = 12.dp)
            ) {
                // Header bar
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (step > 1 || allowDismiss) {
                            Surface(
                                shape = CircleShape,
                                color = cs.surface,
                                border = BorderStroke(1.dp, forge.border),
                                modifier = Modifier.padding(end = 10.dp)
                            ) {
                                IconButton(
                                    onClick = {
                                        validationError = null
                                        if (step > 1) step -= 1 else onSkip()
                                    },
                                    modifier = Modifier
                                        .size(44.dp)
                                        .testTag("onboarding_back_button")
                                ) {
                                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = Color.White)
                                }
                            }
                        }
                        Column {
                            Text(
                                "FORGE PERFORMANCE SETUP",
                                style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.6.sp),
                                color = ForgePalette.CrimsonTextBright
                            )
                            Text(
                                text = "Step $step of $totalSteps",
                                style = MaterialTheme.typography.titleMedium.copy(fontFamily = ForgeDisplayFont),
                                color = cs.onSurface
                            )
                        }
                    }

                    TextButton(
                        onClick = onSkip,
                        modifier = Modifier.testTag("onboarding_skip_button")
                    ) {
                        Text(if (allowDismiss) "Close" else "Skip", color = cs.onSurfaceVariant)
                    }
                }

                Spacer(modifier = Modifier.height(10.dp))

                LinearProgressIndicator(
                    progress = { step / totalSteps.toFloat() },
                    color = ForgePalette.CrimsonPrimary,
                    trackColor = ForgePalette.ObsidianElevated,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(RoundedCornerShape(999.dp))
                )

                Spacer(modifier = Modifier.height(16.dp))

                Column(
                    modifier = Modifier
                        .weight(1f)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    when (step) {
                        1 -> {
                            Card(
                                shape = MaterialTheme.shapes.large,
                                colors = CardDefaults.cardColors(containerColor = cs.surface),
                                border = BorderStroke(1.dp, forge.border),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier.padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                                ) {
                                    Image(
                                        painter = painterResource(id = R.drawable.forge_ath_programs),
                                        contentDescription = "FORGE training programs",
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .size(64.dp)
                                            .clip(RoundedCornerShape(14.dp))
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("What is your primary goal?", style = MaterialTheme.typography.headlineSmall)
                                        Text(
                                            text = "Personalizes macro targets, workout splits, and progression cues.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = cs.onSurfaceVariant
                                        )
                                    }
                                }
                            }

                            ForgeOnboardingGoal.entries.forEach { option ->
                                val selected = goal == option.apiValue
                                SelectionOptionCard(
                                    title = option.label,
                                    subtitle = option.subtitle,
                                    selected = selected,
                                    testTag = "onboarding_goal_${option.apiValue.lowercase()}",
                                    onClick = { goal = option.apiValue }
                                )
                            }
                        }

                        2 -> {
                            Text("Your training experience", style = MaterialTheme.typography.headlineSmall)
                            Text(
                                text = "Helps calibrate weekly volume and recovery suggestions.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = cs.onSurfaceVariant
                            )
                            ForgeExperienceLevel.entries.forEach { level ->
                                SelectionOptionCard(
                                    title = level.label,
                                    subtitle = level.subtitle,
                                    selected = experience == level.apiValue,
                                    testTag = "onboarding_exp_${level.apiValue.lowercase()}",
                                    onClick = { experience = level.apiValue }
                                )
                            }
                        }

                        3 -> {
                            Text("Available equipment", style = MaterialTheme.typography.headlineSmall)
                            Text(
                                text = "Select all training gear you have access to.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = cs.onSurfaceVariant
                            )
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                EQUIPMENT_CHOICES.forEach { item ->
                                    val selected = equipment.contains(item)
                                    FilterChip(
                                        selected = selected,
                                        onClick = {
                                            equipment = if (selected && equipment.size > 1) {
                                                equipment - item
                                            } else if (!selected) {
                                                (equipment + item).distinct()
                                            } else {
                                                equipment
                                            }
                                        },
                                        label = { Text(item) },
                                        leadingIcon = if (selected) {
                                            { Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(16.dp)) }
                                        } else {
                                            { Icon(Icons.Rounded.FitnessCenter, contentDescription = null, modifier = Modifier.size(16.dp)) }
                                        },
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = forge.limeSoft,
                                            selectedLabelColor = forge.accentInk
                                        )
                                    )
                                }
                            }
                        }

                        4 -> {
                            Text("Weekly schedule", style = MaterialTheme.typography.headlineSmall)
                            Text(
                                text = "Choose target training days per week and preferred days.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = cs.onSurfaceVariant
                            )
                            Text("Target days per week: $daysPerWeek", style = MaterialTheme.typography.titleSmall)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                (2..6).forEach { count ->
                                    FilterChip(
                                        selected = daysPerWeek == count,
                                        onClick = { daysPerWeek = count },
                                        label = { Text("${count}d") }
                                    )
                                }
                            }

                            Spacer(modifier = Modifier.height(4.dp))
                            Text("Preferred training days", style = MaterialTheme.typography.titleSmall)
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                WEEKDAY_OPTIONS.forEach { (isoDay, label) ->
                                    val selected = weekdays.contains(isoDay)
                                    FilterChip(
                                        selected = selected,
                                        onClick = {
                                            weekdays = if (selected && weekdays.size > 1) {
                                                weekdays - isoDay
                                            } else if (!selected) {
                                                (weekdays + isoDay).sorted()
                                            } else {
                                                weekdays
                                            }
                                        },
                                        label = { Text(label) }
                                    )
                                }
                            }
                        }

                        5 -> {
                            val currentHeight = (heightText.toDoubleOrNull() ?: 175.0).coerceIn(120.0, 230.0)
                            val currentWeight = (weightText.toDoubleOrNull() ?: 72.0).coerceIn(35.0, 220.0)

                            Text("Body metrics & units", style = MaterialTheme.typography.headlineSmall.copy(fontFamily = ForgeDisplayFont))
                            Text(
                                text = "Drag the height dial & weight scale or enter exact figures for MET calorie accuracy.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = cs.onSurfaceVariant
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                FilterChip(
                                    selected = preferredUnits == "METRIC",
                                    onClick = { preferredUnits = "METRIC" },
                                    label = { Text("Metric (kg / cm)") }
                                )
                                FilterChip(
                                    selected = preferredUnits == "IMPERIAL",
                                    onClick = { preferredUnits = "IMPERIAL" },
                                    label = { Text("Imperial (lb / ft)") }
                                )
                            }

                            // Interactive Height Scroller Card (Matches Crimson Design Reference)
                            OnboardingHeightDialCard(
                                heightCm = currentHeight.roundToInt(),
                                isImperial = preferredUnits == "IMPERIAL",
                                onHeightChange = { newCm ->
                                    heightText = newCm.coerceIn(120, 230).toString()
                                    validationError = null
                                }
                            )

                            // Interactive Weight Ruler Scrubber Card (Matches Crimson Design Reference)
                            OnboardingWeightRulerCard(
                                weightKg = currentWeight,
                                isImperial = preferredUnits == "IMPERIAL",
                                onWeightChange = { newKg ->
                                    val clamped = newKg.coerceIn(35.0, 220.0)
                                    weightText = String.format("%.1f", clamped)
                                    validationError = null
                                }
                            )

                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                OutlinedTextField(
                                    value = heightText,
                                    onValueChange = { heightText = it; validationError = null },
                                    label = { Text("Exact Height (cm)") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                    singleLine = true,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("onboarding_height_input")
                                )
                                OutlinedTextField(
                                    value = weightText,
                                    onValueChange = { weightText = it; validationError = null },
                                    label = { Text("Exact Weight (kg)") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                    singleLine = true,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("onboarding_weight_input")
                                )
                            }
                            OutlinedTextField(
                                value = birthdayText,
                                onValueChange = { birthdayText = it; validationError = null },
                                label = { Text("Birthday (YYYY-MM-DD, optional)") },
                                singleLine = true,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("onboarding_birthday_input")
                            )

                            val hVal = heightText.toDoubleOrNull()
                            val wVal = weightText.toDoubleOrNull()
                            if (hVal != null && wVal != null && hVal in 50.0..300.0 && wVal in 20.0..400.0) {
                                val bmi = BMICalc.getBmi(wVal, hVal)
                                val imperialSuffix = if (preferredUnits == "IMPERIAL") {
                                    val totalIn = hVal / 2.54
                                    val ft = (totalIn / 12.0).toInt()
                                    val remIn = (totalIn - ft * 12).toInt()
                                    val lbs = wVal * 2.20462262
                                    String.format(" · %d'%d\" / %.1f lb", ft, remIn, lbs)
                                } else {
                                    ""
                                }
                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = forge.limeSoft,
                                    border = BorderStroke(1.dp, ForgePalette.CrimsonBorder.copy(alpha = 0.5f))
                                ) {
                                    Text(
                                        text = String.format("Computed BMI: %.1f · %s%s", bmi, BMICalc.getStatus(bmi).label, imperialSuffix),
                                        color = Color.White,
                                        style = MaterialTheme.typography.labelLarge,
                                        modifier = Modifier.padding(12.dp)
                                    )
                                }
                            }

                            if (validationError != null) {
                                Text(validationError!!, color = cs.error, style = MaterialTheme.typography.bodySmall)
                            }
                        }

                        6 -> {
                            Text("Choose your FORGE avatar", style = MaterialTheme.typography.headlineSmall)
                            Text(
                                text = "Illustrated athlete badges (app artwork) are kept separate from your private Cloudinary account photo.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = cs.onSurfaceVariant
                            )

                            if (onUploadAvatarPhoto != null) {
                                OutlinedButton(
                                    enabled = !isOfflineLocal,
                                    onClick = {
                                        avatarPhotoPicker.launch(
                                            androidx.activity.result.PickVisualMediaRequest(
                                                androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageOnly
                                            )
                                        )
                                    },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(48.dp)
                                        .testTag("onboarding_upload_photo_button")
                                ) {
                                    Text(
                                        if (isOfflineLocal) {
                                            "Profile photo upload requires server sign-in"
                                        } else {
                                            "Upload Private Profile Photo (Cloudinary)"
                                        }
                                    )
                                }
                            }

                            val pairs = ForgeMediaHelper.artworkAvatarOptions.chunked(2)
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                pairs.forEach { rowItems ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                                    ) {
                                        rowItems.forEach { item ->
                                            val selected = artworkAvatarId == item.id
                                            Card(
                                                onClick = { artworkAvatarId = item.id },
                                                shape = MaterialTheme.shapes.large,
                                                colors = CardDefaults.cardColors(
                                                    containerColor = if (selected) forge.limeSoft else cs.surface
                                                ),
                                                border = BorderStroke(
                                                    width = if (selected) 2.dp else 1.dp,
                                                    color = if (selected) forge.accentInk else forge.border
                                                ),
                                                modifier = Modifier
                                                    .weight(1f)
                                                    .testTag("onboarding_avatar_${item.id}")
                                            ) {
                                                Column(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .padding(12.dp),
                                                    horizontalAlignment = Alignment.CenterHorizontally,
                                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                                ) {
                                                    Box {
                                                        Image(
                                                            painter = painterResource(id = item.drawableRes),
                                                            contentDescription = item.label,
                                                            contentScale = ContentScale.Crop,
                                                            modifier = Modifier
                                                                .size(72.dp)
                                                                .clip(CircleShape)
                                                        )
                                                        if (selected) {
                                                            Icon(
                                                                imageVector = Icons.Rounded.CheckCircle,
                                                                contentDescription = "Selected",
                                                                tint = forge.accentInk,
                                                                modifier = Modifier
                                                                    .align(Alignment.BottomEnd)
                                                                    .size(22.dp)
                                                                    .background(cs.surface, CircleShape)
                                                            )
                                                        }
                                                    }
                                                    Text(item.label, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                                    Text(item.tagline, style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        7 -> {
                            val reviewProfile = buildProfile(completed = true)
                            val goalEnum = ForgeOnboardingGoal.fromRaw(reviewProfile.goal)
                            val expEnum = ForgeExperienceLevel.fromRaw(reviewProfile.experience)
                            val bmi = BMICalc.getBmi(reviewProfile.weightKg, reviewProfile.heightCm)
                            Text("Review your FORGE plan", style = MaterialTheme.typography.headlineSmall)
                            Text(
                                text = if (isOfflineLocal) {
                                    "Saved on this device — cloud sync will activate when connected to the FORGE server."
                                } else {
                                    "Your preferences will sync to your FORGE profile and personalize daily nutrition & workout defaults."
                                },
                                style = MaterialTheme.typography.bodyMedium,
                                color = cs.onSurfaceVariant
                            )

                            Card(
                                shape = MaterialTheme.shapes.large,
                                colors = CardDefaults.cardColors(containerColor = cs.surface),
                                border = BorderStroke(1.dp, forge.border),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("onboarding_review_card")
                            ) {
                                Column(
                                    modifier = Modifier.padding(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        Image(
                                            painter = painterResource(id = ForgeMediaHelper.avatarDrawableRes(reviewProfile.artworkAvatarId)),
                                            contentDescription = "Selected FORGE artwork avatar",
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier
                                                .size(56.dp)
                                                .clip(CircleShape)
                                        )
                                        Column {
                                            Text(goalEnum.label, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                            Text("${expEnum.label} · ${reviewProfile.daysPerWeek} days/week", style = MaterialTheme.typography.bodySmall, color = forge.accentInk)
                                        }
                                    }
                                    Text(
                                        text = "Equipment: ${reviewProfile.equipment.joinToString(", ")}",
                                        style = MaterialTheme.typography.bodyMedium
                                    )
                                    Text(
                                        text = String.format(
                                            "Metrics: %.0f cm · %.1f kg · BMI %.1f (%s) · Units: %s",
                                            reviewProfile.heightCm,
                                            reviewProfile.weightKg,
                                            bmi,
                                            BMICalc.getStatus(bmi).label,
                                            preferredUnits
                                        ),
                                        style = MaterialTheme.typography.bodyMedium
                                    )
                                    Text(
                                        text = "Preferred days: ${reviewProfile.weekdays.mapNotNull { d -> WEEKDAY_OPTIONS.firstOrNull { it.first == d }?.second }.joinToString(", ")}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = cs.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (step > 1) {
                        OutlinedButton(
                            onClick = { validationError = null; step -= 1 },
                            modifier = Modifier
                                .weight(1f)
                                .height(50.dp)
                        ) {
                            Text("Previous")
                        }
                    }
                    Button(
                        onClick = {
                            if (step == 5) {
                                val h = heightText.toDoubleOrNull()
                                val w = weightText.toDoubleOrNull()
                                if (h == null || h !in 50.0..300.0 || w == null || w !in 20.0..400.0) {
                                    validationError = "Enter height (50–300 cm) and weight (20–400 kg)."
                                    return@Button
                                }
                                if (birthdayText.isNotBlank() && !Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(birthdayText.trim())) {
                                    validationError = "Use YYYY-MM-DD birthday format (e.g. 2000-01-01)."
                                    return@Button
                                }
                            }
                            if (step < totalSteps) {
                                step += 1
                            } else {
                                onComplete(buildProfile(completed = true), preferredUnits)
                            }
                        },
                        shape = CircleShape,
                        contentPadding = PaddingValues(0.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color.Transparent,
                            contentColor = Color.White
                        ),
                        modifier = Modifier
                            .weight(if (step > 1) 1.5f else 1f)
                            .height(52.dp)
                            .clip(CircleShape)
                            .background(ForgePalette.CrimsonCtaBrush, CircleShape)
                            .border(1.dp, ForgePalette.CrimsonBorder.copy(alpha = 0.65f), CircleShape)
                            .testTag("onboarding_next_button")
                    ) {
                        Text(
                            text = if (step < totalSteps) "Continue" else "Save & Start Training",
                            fontWeight = FontWeight.Bold,
                            color = Color.White
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SelectionOptionCard(
    title: String,
    subtitle: String,
    selected: Boolean,
    testTag: String,
    onClick: () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    ForgeSelectableCrimsonCard(
        selected = selected,
        onClick = onClick,
        cornerRadius = 18.dp,
        modifier = Modifier
            .fillMaxWidth()
            .testTag(testTag)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = Color.White)
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)
            }
            if (selected) {
                Spacer(modifier = Modifier.width(8.dp))
                Icon(Icons.Rounded.CheckCircle, contentDescription = "Selected", tint = ForgePalette.CrimsonTextBright)
            }
        }
    }
}

@Composable
private fun OnboardingHeightDialCard(
    heightCm: Int,
    isImperial: Boolean,
    onHeightChange: (Int) -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var dragAccum by remember { mutableStateOf(0f) }

    Surface(
        shape = RoundedCornerShape(18.dp),
        color = cs.surface,
        border = BorderStroke(1.dp, forge.border),
        modifier = Modifier
            .fillMaxWidth()
            .pointerInput(heightCm) {
                detectVerticalDragGestures { _, dragAmount ->
                    dragAccum += dragAmount
                    if (kotlin.math.abs(dragAccum) >= 16f) {
                        val deltaCm = (-dragAccum / 16f).roundToInt()
                        dragAccum = 0f
                        if (deltaCm != 0) onHeightChange(heightCm + deltaCm)
                    }
                }
            }
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Text(
                text = "HEIGHT · DRAG OR STEP",
                style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.4.sp),
                color = cs.onSurfaceVariant
            )
            Text(
                text = "${heightCm - 1} cm",
                style = MaterialTheme.typography.bodyMedium.copy(fontFamily = ForgeNumericFont),
                color = cs.onSurfaceVariant.copy(alpha = 0.5f)
            )
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = ForgePalette.CrimsonGlow.copy(alpha = 0.25f),
                border = BorderStroke(1.dp, ForgePalette.CrimsonBorder.copy(alpha = 0.7f))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    OutlinedButton(
                        onClick = { onHeightChange(heightCm - 1) },
                        shape = CircleShape,
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                        modifier = Modifier.height(34.dp)
                    ) { Text("-1", color = Color.White, fontFamily = ForgeNumericFont) }

                    Text(
                        text = if (isImperial) {
                            val totalIn = heightCm / 2.54
                            val ft = (totalIn / 12.0).toInt()
                            val remIn = (totalIn - ft * 12).roundToInt()
                            "$ft'$remIn\" ($heightCm cm)"
                        } else {
                            "$heightCm cm"
                        },
                        style = MaterialTheme.typography.headlineSmall.copy(
                            fontFamily = ForgeNumericFont,
                            fontWeight = FontWeight.Bold
                        ),
                        color = Color.White
                    )

                    OutlinedButton(
                        onClick = { onHeightChange(heightCm + 1) },
                        shape = CircleShape,
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                        modifier = Modifier.height(34.dp)
                    ) { Text("+1", color = Color.White, fontFamily = ForgeNumericFont) }
                }
            }
            Text(
                text = "${heightCm + 1} cm",
                style = MaterialTheme.typography.bodyMedium.copy(fontFamily = ForgeNumericFont),
                color = cs.onSurfaceVariant.copy(alpha = 0.5f)
            )
        }
    }
}

@Composable
private fun OnboardingWeightRulerCard(
    weightKg: Double,
    isImperial: Boolean,
    onWeightChange: (Double) -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var dragAccum by remember { mutableStateOf(0f) }

    Surface(
        shape = RoundedCornerShape(18.dp),
        color = cs.surface,
        border = BorderStroke(1.dp, forge.border),
        modifier = Modifier
            .fillMaxWidth()
            .pointerInput(weightKg) {
                detectHorizontalDragGestures { _, dragAmount ->
                    dragAccum += dragAmount
                    if (kotlin.math.abs(dragAccum) >= 12f) {
                        val deltaKg = (-dragAccum / 24f)
                        dragAccum = 0f
                        onWeightChange(weightKg + deltaKg)
                    }
                }
            }
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                text = "CURRENT WEIGHT · SWIPE SCALE",
                style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.4.sp),
                color = cs.onSurfaceVariant
            )
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = ForgePalette.ObsidianElevated,
                border = BorderStroke(1.dp, ForgePalette.CrimsonBorder.copy(alpha = 0.5f))
            ) {
                Text(
                    text = if (isImperial) {
                        String.format("%.1f lb", weightKg * 2.20462262)
                    } else {
                        String.format("%.1f kg", weightKg)
                    },
                    style = MaterialTheme.typography.headlineMedium.copy(
                        fontFamily = ForgeNumericFont,
                        fontWeight = FontWeight.Bold
                    ),
                    color = Color.White,
                    modifier = Modifier.padding(horizontal = 24.dp, vertical = 10.dp)
                )
            }
            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(44.dp)
            ) {
                val centerX = size.width / 2f
                val pxPerHalfKg = 14f
                val baseUnits = (weightKg * 2.0).roundToInt()
                val visibleHalfKg = (size.width / pxPerHalfKg / 2f).toInt() + 2
                for (offset in -visibleHalfKg..visibleHalfKg) {
                    val tickUnit = baseUnits + offset
                    if (tickUnit < 70 || tickUnit > 440) continue
                    val x = centerX + offset * pxPerHalfKg
                    val isMajor = tickUnit % 10 == 0
                    val isHalf = tickUnit % 2 == 0
                    val tickH = when {
                        isMajor -> size.height * 0.72f
                        isHalf -> size.height * 0.48f
                        else -> size.height * 0.28f
                    }
                    drawLine(
                        color = if (isMajor) Color(0xFFD6D6DC) else Color(0xFF5A5A62),
                        start = Offset(x, size.height - tickH),
                        end = Offset(x, size.height),
                        strokeWidth = if (isMajor) 2.5f else 1.5f
                    )
                }
                drawLine(
                    color = Color(0xFFCF3A32),
                    start = Offset(centerX, 0f),
                    end = Offset(centerX, size.height),
                    strokeWidth = 4f
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                OutlinedButton(
                    onClick = { onWeightChange(weightKg - 0.5) },
                    shape = CircleShape,
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                    modifier = Modifier.height(34.dp)
                ) { Text("-0.5 kg", color = Color.White, fontFamily = ForgeNumericFont, fontSize = 12.sp) }
                OutlinedButton(
                    onClick = { onWeightChange(weightKg + 0.5) },
                    shape = CircleShape,
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                    modifier = Modifier.height(34.dp)
                ) { Text("+0.5 kg", color = Color.White, fontFamily = ForgeNumericFont, fontSize = 12.sp) }
            }
        }
    }
}
