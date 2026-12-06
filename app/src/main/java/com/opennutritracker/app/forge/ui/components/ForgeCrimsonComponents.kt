package com.opennutritracker.app.forge.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opennutritracker.app.forge.ui.theme.ForgeNumericFont
import com.opennutritracker.app.forge.ui.theme.ForgePalette
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

@Composable
fun ForgeAtmosphericBackdrop(
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(cs.background)
            .then(
                if (forge.isDark) {
                    Modifier.background(
                        Brush.radialGradient(
                            colors = listOf(Color(0x45801B16), Color(0x00141414)),
                            center = Offset(480f, 120f),
                            radius = 960f
                        )
                    )
                } else {
                    Modifier
                }
            )
    ) {
        CompositionLocalProvider(LocalContentColor provides cs.onBackground) {
            content()
        }
    }
}

@Composable
fun ForgeCrimsonCtaButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    height: Dp = 52.dp,
    leadingIcon: (@Composable () -> Unit)? = null
) {
    val brush = if (enabled) {
        ForgePalette.CrimsonCtaBrush
    } else {
        Brush.horizontalGradient(listOf(ForgePalette.ObsidianElevated, ForgePalette.ObsidianElevated))
    }
    val shape = CircleShape
    Button(
        onClick = onClick,
        enabled = enabled,
        shape = shape,
        contentPadding = PaddingValues(0.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = Color.Transparent,
            disabledContainerColor = Color.Transparent,
            contentColor = Color.White,
            disabledContentColor = ForgePalette.TextSecondaryObsidian
        ),
        modifier = modifier
            .height(height)
            .clip(shape)
            .background(brush, shape)
            .then(
                if (enabled) Modifier.border(1.dp, ForgePalette.CrimsonBorder.copy(alpha = 0.65f), shape)
                else Modifier.border(1.dp, ForgePalette.ObsidianBorder, shape)
            )
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center
        ) {
            if (leadingIcon != null) {
                leadingIcon()
                Spacer(modifier = Modifier.width(8.dp))
            }
            Text(
                text = text,
                style = MaterialTheme.typography.labelLarge.copy(
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp
                ),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
fun ForgeSelectableCrimsonCard(
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 18.dp,
    content: @Composable BoxScope.() -> Unit
) {
    val forge = LocalForgeColors.current
    val cs = MaterialTheme.colorScheme
    val container by animateColorAsState(
        targetValue = if (selected) ForgePalette.CrimsonGlow.copy(alpha = 0.28f) else cs.surface,
        label = "crimson_card_bg"
    )
    val stroke by animateColorAsState(
        targetValue = if (selected) ForgePalette.CrimsonBorder else forge.border,
        label = "crimson_card_stroke"
    )
    Surface(
        shape = RoundedCornerShape(cornerRadius),
        color = container,
        border = BorderStroke(if (selected) 1.5.dp else 1.dp, stroke),
        modifier = modifier.clickable(onClick = onClick)
    ) {
        Box(content = content)
    }
}

@Composable
fun ForgeSemanticPill(
    text: String,
    accentColor: Color,
    containerColor: Color,
    modifier: Modifier = Modifier
) {
    Surface(
        shape = CircleShape,
        color = containerColor,
        border = BorderStroke(1.dp, accentColor.copy(alpha = 0.45f)),
        modifier = modifier
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
            color = accentColor,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
        )
    }
}

@Composable
fun ForgeWeeklyRingStrip(
    weekStart: LocalDate,
    selectedDate: LocalDate,
    completedDates: Set<String>,
    restDates: Set<String>,
    plannedWeekdays: Set<Int>,
    onSelectDate: (LocalDate) -> Unit,
    modifier: Modifier = Modifier
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val today = LocalDate.now()

    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        for (offset in 0..6) {
            val day = weekStart.plusDays(offset.toLong())
            val iso = day.toString()
            val isSelected = day == selectedDate
            val isToday = day == today
            val isCompleted = completedDates.contains(iso)
            val isRest = restDates.contains(iso)
            val isPlanned = !day.isBefore(today) && plannedWeekdays.contains(day.dayOfWeek.value)

            val pillBg = when {
                isSelected -> ForgePalette.CrimsonGlow.copy(alpha = 0.36f)
                else -> cs.surface
            }
            val pillBorder = when {
                isSelected -> ForgePalette.CrimsonBorder
                isToday -> ForgePalette.CrimsonPrimary.copy(alpha = 0.55f)
                else -> forge.border
            }

            Surface(
                shape = RoundedCornerShape(14.dp),
                color = pillBg,
                border = BorderStroke(if (isSelected) 1.5.dp else 1.dp, pillBorder),
                modifier = Modifier
                    .weight(1f)
                    .clickable { onSelectDate(day) }
            ) {
                Column(
                    modifier = Modifier.padding(vertical = 8.dp, horizontal = 2.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(5.dp)
                ) {
                    Text(
                        text = day.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.getDefault()),
                        style = MaterialTheme.typography.labelSmall,
                        color = if (isSelected) cs.onSurface else cs.onSurfaceVariant
                    )
                    Text(
                        text = day.dayOfMonth.toString(),
                        style = MaterialTheme.typography.titleSmall.copy(
                            fontFamily = ForgeNumericFont,
                            fontWeight = FontWeight.Bold
                        ),
                        color = if (isSelected) Color.White else cs.onSurface
                    )
                    when {
                        isCompleted -> Box(
                            modifier = Modifier
                                .size(16.dp)
                                .clip(CircleShape)
                                .background(forge.emerald),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Check,
                                contentDescription = "Completed",
                                tint = Color.White,
                                modifier = Modifier.size(11.dp)
                            )
                        }
                        isRest -> Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(forge.restDot)
                        )
                        isPlanned -> Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(ForgePalette.CrimsonTextBright)
                        )
                        else -> Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(forge.border)
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun ForgeConsistencyHeatmap(
    dateIntensity: Map<String, Int>,
    weeksCount: Int = 14,
    modifier: Modifier = Modifier
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val today = LocalDate.now()
    // Anchor on Monday of (weeksCount - 1) weeks ago
    val endMonday = today.minusDays((today.dayOfWeek.value - 1).toLong())
    val startMonday = endMonday.minusWeeks((weeksCount - 1).toLong())
    val dayLabels = listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        for (dowIndex in 0..6) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    text = dayLabels[dowIndex],
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                    color = cs.onSurfaceVariant,
                    modifier = Modifier.width(28.dp)
                )
                for (w in 0 until weeksCount) {
                    val cellDate = startMonday.plusWeeks(w.toLong()).plusDays(dowIndex.toLong())
                    val level = if (cellDate.isAfter(today)) -1 else (dateIntensity[cellDate.toString()] ?: 0)
                    val cellColor = when {
                        level < 0 -> Color.Transparent
                        level == 0 -> forge.surfaceMuted
                        level == 1 -> forge.emerald.copy(alpha = 0.42f)
                        level == 2 -> forge.emerald.copy(alpha = 0.72f)
                        else -> forge.emerald
                    }
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(14.dp)
                            .clip(RoundedCornerShape(4.dp))
                            .background(cellColor)
                            .then(
                                if (cellDate == today) {
                                    Modifier.border(1.dp, ForgePalette.CrimsonTextBright, RoundedCornerShape(4.dp))
                                } else {
                                    Modifier
                                }
                            )
                    )
                }
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Less ", style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
            listOf(
                forge.surfaceMuted,
                forge.emerald.copy(alpha = 0.42f),
                forge.emerald.copy(alpha = 0.72f),
                forge.emerald
            ).forEach { shade ->
                Box(
                    modifier = Modifier
                        .padding(horizontal = 2.dp)
                        .size(10.dp)
                        .clip(RoundedCornerShape(3.dp))
                        .background(shade)
                )
            }
            Text(" More", style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
        }
    }
}

@Composable
fun ForgeSkeletonShimmer(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 16.dp
) {
    val transition = rememberInfiniteTransition(label = "forge_shimmer")
    val alpha by transition.animateFloat(
        initialValue = 0.35f,
        targetValue = 0.75f,
        animationSpec = infiniteRepeatable(
            animation = tween(900, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "forge_shimmer_alpha"
    )
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(cornerRadius))
            .background(ForgePalette.ObsidianElevated.copy(alpha = alpha))
    )
}
