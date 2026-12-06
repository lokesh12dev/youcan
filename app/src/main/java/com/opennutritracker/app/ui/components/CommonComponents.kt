package com.opennutritracker.app.ui.components

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Fastfood
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Restaurant
import androidx.compose.material.icons.filled.WaterDrop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.opennutritracker.app.domain.calc.UnitCalc
import com.opennutritracker.app.domain.model.BodyWeightUnit
import com.opennutritracker.app.ui.theme.LocalNutriColors
import kotlin.math.roundToInt

@Composable
fun NutriCard(
    modifier: Modifier = Modifier,
    containerColor: Color = MaterialTheme.colorScheme.surface,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val border = BorderStroke(1.dp, LocalNutriColors.current.cardBorder)
    if (onClick != null) {
        Card(
            onClick = onClick,
            modifier = modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = containerColor),
            border = border,
            elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
            content = content
        )
    } else {
        Card(
            modifier = modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = containerColor),
            border = border,
            elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
            content = content
        )
    }
}

@Composable
fun FoodThumbnail(
    drawableResName: String?,
    imageUrl: String?,
    contentDescription: String,
    modifier: Modifier = Modifier,
    size: Dp = 48.dp
) {
    val context = LocalContext.current
    val resId = remember(drawableResName) {
        if (!drawableResName.isNullOrBlank()) {
            context.resources.getIdentifier(drawableResName, "drawable", context.packageName)
        } else {
            0
        }
    }
    Surface(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(12.dp)),
        color = MaterialTheme.colorScheme.surfaceVariant
    ) {
        when {
            resId != 0 -> {
                Image(
                    painter = painterResource(id = resId),
                    contentDescription = contentDescription,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            }
            !imageUrl.isNullOrBlank() -> {
                AsyncImage(
                    model = imageUrl,
                    contentDescription = contentDescription,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            }
            else -> {
                Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxSize()) {
                    Icon(
                        imageVector = Icons.Filled.Restaurant,
                        contentDescription = contentDescription,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(size * 0.48f)
                    )
                }
            }
        }
    }
}

@Composable
fun ProfileAvatar(
    drawableResName: String?,
    name: String,
    size: Dp = 44.dp,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val resId = remember(drawableResName) {
        if (!drawableResName.isNullOrBlank()) {
            context.resources.getIdentifier(drawableResName, "drawable", context.packageName)
        } else {
            0
        }
    }
    Surface(
        modifier = modifier
            .size(size)
            .clip(CircleShape),
        color = MaterialTheme.colorScheme.primaryContainer
    ) {
        if (resId != 0) {
            Image(
                painter = painterResource(id = resId),
                contentDescription = "$name avatar",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxSize()) {
                val initial = name.trim().firstOrNull()?.uppercaseChar()?.toString() ?: ""
                if (initial.isNotEmpty()) {
                    Text(
                        text = initial,
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                        fontWeight = FontWeight.Bold
                    )
                } else {
                    Icon(
                        imageVector = Icons.Filled.Person,
                        contentDescription = "$name avatar",
                        tint = MaterialTheme.colorScheme.onPrimaryContainer
                    )
                }
            }
        }
    }
}

@Composable
fun CalorieRingGauge(
    suppliedKcal: Double,
    goalKcal: Double,
    usesKilojoules: Boolean,
    modifier: Modifier = Modifier,
    size: Dp = 156.dp
) {
    val remaining = goalKcal - suppliedKcal
    val isOver = remaining < 0
    val rawRatio = if (goalKcal > 0.0) (suppliedKcal / goalKcal).toFloat().coerceIn(0f, 1.25f) else 0f
    val animRatio by animateFloatAsState(
        targetValue = rawRatio.coerceIn(0f, 1f),
        animationSpec = tween(durationMillis = 550),
        label = "calorieRingProgress"
    )
    val trackColor = MaterialTheme.colorScheme.surfaceVariant
    val activeColor = if (isOver) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary

    Box(
        modifier = modifier.size(size),
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val strokeWidth = 14.dp.toPx()
            drawArc(
                color = trackColor,
                startAngle = 140f,
                sweepAngle = 260f,
                useCenter = false,
                style = Stroke(width = strokeWidth, cap = StrokeCap.Round)
            )
            if (animRatio > 0f) {
                drawArc(
                    color = activeColor,
                    startAngle = 140f,
                    sweepAngle = 260f * animRatio,
                    useCenter = false,
                    style = Stroke(width = strokeWidth, cap = StrokeCap.Round)
                )
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            val displayVal = if (isOver) kotlin.math.abs(remaining) else remaining.coerceAtLeast(0.0)
            Text(
                text = UnitCalc.formatEnergy(displayVal, usesKilojoules),
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold,
                color = if (isOver) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
            )
            Text(
                text = UnitCalc.energyUnitLabel(usesKilojoules),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = if (isOver) "over" else "left",
                style = MaterialTheme.typography.labelMedium,
                color = if (isOver) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary
            )
        }
    }
}

@Composable
fun LinearGoalBar(
    progress: Float,
    color: Color,
    modifier: Modifier = Modifier,
    height: Dp = 8.dp
) {
    val animated by animateFloatAsState(
        targetValue = progress.coerceIn(0f, 1f),
        animationSpec = tween(durationMillis = 450),
        label = "linearBar"
    )
    val track = MaterialTheme.colorScheme.surfaceVariant
    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(RoundedCornerShape(50))
    ) {
        drawRect(color = track)
        drawRect(
            color = color,
            size = androidx.compose.ui.geometry.Size(width = size.width * animated, height = size.height)
        )
    }
}

@Composable
fun MacroTile(
    label: String,
    currentG: Double,
    goalG: Double,
    color: Color,
    modifier: Modifier = Modifier
) {
    val pct = if (goalG > 0.0) (currentG / goalG).toFloat() else 0f
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerLow)
            .padding(horizontal = 10.dp, vertical = 10.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = color,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = "${currentG.roundToInt()} / ${goalG.roundToInt()} g",
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.Bold,
            maxLines = 1
        )
        Spacer(modifier = Modifier.height(6.dp))
        LinearGoalBar(progress = pct, color = color, height = 6.dp)
    }
}

@Composable
fun QuickWaterDialog(
    currentMl: Int,
    goalMl: Int,
    usesImperial: Boolean,
    canUndo: Boolean,
    onAddWater: (Int) -> Unit,
    onUndo: () -> Unit,
    onDismiss: () -> Unit
) {
    var customText by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        icon = {
            Icon(
                imageVector = Icons.Filled.WaterDrop,
                contentDescription = "Water intake",
                tint = LocalNutriColors.current.water
            )
        },
        title = { Text("Log Water") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = "Today: ${UnitCalc.formatWater(currentMl, usesImperial)} / ${UnitCalc.formatWater(goalMl, usesImperial)}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    listOf(200, 250, 500).forEach { ml ->
                        FilterChip(
                            selected = false,
                            onClick = {
                                onAddWater(ml)
                                onDismiss()
                            },
                            label = {
                                Text(if (usesImperial) "+${UnitCalc.mlToFlOz(ml.toDouble()).roundToInt()} oz" else "+$ml ml")
                            },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("water_preset_$ml")
                        )
                    }
                }
                OutlinedTextField(
                    value = customText,
                    onValueChange = { customText = it.filter { ch -> ch.isDigit() || ch == '.' } },
                    label = { Text(if (usesImperial) "Custom amount (fl oz)" else "Custom amount (ml)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("water_custom_input")
                )
                if (canUndo) {
                    TextButton(
                        onClick = {
                            onUndo()
                            onDismiss()
                        },
                        modifier = Modifier.testTag("water_undo_button")
                    ) {
                        Text("Undo last entry")
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val value = customText.toDoubleOrNull()
                    if (value != null && value > 0) {
                        val ml = if (usesImperial) UnitCalc.flOzToMl(value).roundToInt() else value.roundToInt()
                        onAddWater(ml.coerceIn(10, 5000))
                        onDismiss()
                    }
                },
                enabled = (customText.toDoubleOrNull() ?: 0.0) > 0.0,
                modifier = Modifier.testTag("water_save_button")
            ) {
                Text("Add")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
}

@Composable
fun QuickWeightDialog(
    currentWeightKg: Double,
    unit: BodyWeightUnit,
    onSaveWeightKg: (Double) -> Unit,
    onDismiss: () -> Unit
) {
    var kgOrLbText by remember {
        mutableStateOf(
            when (unit) {
                BodyWeightUnit.KG -> String.format("%.1f", currentWeightKg)
                BodyWeightUnit.LB -> String.format("%.1f", UnitCalc.kgToLb(currentWeightKg))
                BodyWeightUnit.ST -> ""
            }
        )
    }
    var stText by remember {
        mutableStateOf(UnitCalc.kgToStLb(currentWeightKg).first.toString())
    }
    var stLbText by remember {
        mutableStateOf(String.format("%.1f", UnitCalc.kgToStLb(currentWeightKg).second))
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Log Body Weight") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Current: ${UnitCalc.formatBodyWeight(currentWeightKg, unit)}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                if (unit == BodyWeightUnit.ST) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = stText,
                            onValueChange = { stText = it.filter(Char::isDigit) },
                            label = { Text("Stones") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            modifier = Modifier.weight(1f).testTag("weight_stone_input")
                        )
                        OutlinedTextField(
                            value = stLbText,
                            onValueChange = { stLbText = it.filter { c -> c.isDigit() || c == '.' } },
                            label = { Text("Pounds") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.weight(1f).testTag("weight_stone_lb_input")
                        )
                    }
                } else {
                    OutlinedTextField(
                        value = kgOrLbText,
                        onValueChange = { kgOrLbText = it.filter { c -> c.isDigit() || c == '.' } },
                        label = { Text("Weight (${unit.label})") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth().testTag("weight_input")
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val kg = when (unit) {
                        BodyWeightUnit.KG -> kgOrLbText.toDoubleOrNull()
                        BodyWeightUnit.LB -> kgOrLbText.toDoubleOrNull()?.let(UnitCalc::lbToKg)
                        BodyWeightUnit.ST -> {
                            val st = stText.toIntOrNull()
                            val lb = stLbText.toDoubleOrNull() ?: 0.0
                            if (st != null) UnitCalc.stLbToKg(st, lb) else null
                        }
                    }
                    if (kg != null && kg in 20.0..350.0) {
                        onSaveWeightKg(kg)
                        onDismiss()
                    }
                },
                modifier = Modifier.testTag("weight_save_button")
            ) {
                Text("Save")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
fun DisclaimerDialog(
    onAccept: () -> Unit,
    onDismiss: (() -> Unit)? = null
) {
    AlertDialog(
        onDismissRequest = { onDismiss?.invoke() },
        title = { Text("Important Health Note") },
        text = {
            Text(
                "NutriTracker estimates daily energy expenditure and nutrient reference values from published scientific formulas (IOM 2005 DRI and the 2024 Adult Compendium of Physical Activities). These estimates are for informational tracking only and are not a substitute for professional medical or dietetic advice.",
                style = MaterialTheme.typography.bodyMedium
            )
        },
        confirmButton = {
            Button(
                onClick = onAccept,
                modifier = Modifier.testTag("disclaimer_accept_button")
            ) {
                Text("Got it")
            }
        }
    )
}
