package com.opennutritracker.app.forge.ui.screens

import androidx.activity.compose.BackHandler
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
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.LocalFireDepartment
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.ShoppingCart
import androidx.compose.material.icons.rounded.Timer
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
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.opennutritracker.app.R
import com.opennutritracker.app.domain.model.MealType
import com.opennutritracker.app.forge.data.ForgeMediaHelper
import com.opennutritracker.app.forge.model.CustomFoodItem
import com.opennutritracker.app.forge.model.FoodWeightState
import com.opennutritracker.app.forge.model.ForgeNutritionHubCatalog
import com.opennutritracker.app.forge.model.IndianRecipeSpec
import com.opennutritracker.app.forge.model.WeeklyMealPlanEntry
import com.opennutritracker.app.forge.ui.components.ForgeAtmosphericBackdrop
import com.opennutritracker.app.forge.ui.components.ForgeCrimsonCtaButton
import com.opennutritracker.app.forge.ui.components.ForgeSemanticPill
import com.opennutritracker.app.forge.ui.theme.ForgeDisplayFont
import com.opennutritracker.app.forge.ui.theme.ForgeNumericFont
import com.opennutritracker.app.forge.ui.theme.ForgePalette
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.ForgeUiState
import kotlinx.coroutines.delay
import java.util.UUID
import kotlin.math.roundToInt

/**
 * M4 Indian-First Nutrition Hub:
 * 1) Curated Indian Veg/Eggetarian/Non-Veg recipes with live ingredient-summed macros (IFCT 2017 / USDA FDC)
 * 2) Custom Foods & Saved Meals (explicit Raw/Cooked + User Estimate provenance)
 * 3) Weekly Meal Planner & Auto-Aggregated Checkable Grocery List
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ForgeNutritionHubScreen(
    state: ForgeUiState,
    onLogQuickFood: (MealType, String, Double, Double, Double, Double) -> Unit,
    onAddCustomFood: (CustomFoodItem) -> Unit,
    onDeleteCustomFood: (String) -> Unit,
    onAddMealPlanSlot: (WeeklyMealPlanEntry) -> Unit,
    onRemoveMealPlanSlot: (WeeklyMealPlanEntry) -> Unit,
    onApplyDayTemplate: (String, List<String>) -> Unit,
    onToggleGroceryChecked: (String) -> Unit,
    onClose: () -> Unit
) {
    BackHandler(onBack = onClose)
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current

    var activeTab by remember { mutableIntStateOf(0) }
    var statusBanner by remember { mutableStateOf<String?>(null) }
    var cookingRecipe by remember { mutableStateOf<Pair<IndianRecipeSpec, Double>?>(null) }

    ForgeAtmosphericBackdrop {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing),
            contentAlignment = Alignment.TopCenter
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = 640.dp)
                    .fillMaxSize()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(
                        onClick = onClose,
                        modifier = Modifier
                            .size(48.dp)
                            .testTag("nutrition_hub_back_button")
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = cs.onSurface)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "FORGE FUEL · INDIAN NUTRITION",
                            style = MaterialTheme.typography.labelSmall,
                            color = forge.accentInk,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            "Indian Nutrition Hub",
                            style = MaterialTheme.typography.titleLarge,
                            fontFamily = ForgeDisplayFont,
                            fontWeight = FontWeight.Bold,
                            color = cs.onSurface
                        )
                        Text(
                            text = "Raw/Cooked provenance · IFCT 2017 & USDA FDC",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                    }
                }

                // Signature Crimson Obsidian Segmented Tab Bar
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = ForgePalette.ObsidianElevated,
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(4.dp),
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        val hubTabs = listOf(
                            Triple(0, "Recipes & Plans", "nutrition_tab_recipes"),
                            Triple(1, "Custom Foods", "nutrition_tab_custom"),
                            Triple(2, "Planner & Shop", "nutrition_tab_planner")
                        )
                        hubTabs.forEach { (idx, label, tag) ->
                            val selected = activeTab == idx
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = if (selected) forge.crimsonPrimary else Color.Transparent,
                                modifier = Modifier
                                    .weight(1f)
                                    .clickable { activeTab = idx }
                                    .testTag(tag)
                            ) {
                                Box(
                                    modifier = Modifier.padding(vertical = 10.dp, horizontal = 6.dp),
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

                if (!statusBanner.isNullOrBlank()) {
                    Surface(
                        color = forge.emeraldSoft,
                        border = BorderStroke(1.dp, forge.emerald.copy(alpha = 0.55f)),
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text(
                            text = statusBanner!!,
                            style = MaterialTheme.typography.bodySmall,
                            color = forge.emerald,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(12.dp)
                        )
                    }
                }

                when (activeTab) {
                    0 -> RecipesAndDietPlansPane(
                        onLogRecipe = { recipe, servingsMult ->
                            val macros = ForgeNutritionHubCatalog.computeRecipeMacros(recipe)
                            val mealType = when (recipe.mealCategory.lowercase()) {
                                "breakfast" -> MealType.BREAKFAST
                                "lunch" -> MealType.LUNCH
                                "dinner" -> MealType.DINNER
                                else -> MealType.SNACK
                            }
                            onLogQuickFood(
                                mealType,
                                "${recipe.title} (${servingsMult}x)",
                                macros.perServingCalories * servingsMult,
                                macros.perServingProteinG * servingsMult,
                                macros.perServingCarbsG * servingsMult,
                                macros.perServingFatG * servingsMult
                            )
                            statusBanner = "Logged ${recipe.title} (${(macros.perServingCalories * servingsMult).roundToInt()} kcal) to ${mealType.label}."
                        },
                        onStartCookingMode = { recipe, servingsMult ->
                            cookingRecipe = recipe to servingsMult
                        },
                        onAddRecipeToDay = { day, recipe ->
                            onAddMealPlanSlot(
                                WeeklyMealPlanEntry(
                                    dayOfWeek = day,
                                    mealType = recipe.mealCategory,
                                    recipeId = recipe.id,
                                    recipeTitle = recipe.title,
                                    servings = 1.0
                                )
                            )
                            statusBanner = "Added ${recipe.title} to $day (${recipe.mealCategory})."
                        },
                        onApplyTemplate = { day, recipeIds ->
                            onApplyDayTemplate(day, recipeIds)
                            statusBanner = "Applied full Indian day plan to $day. Grocery list updated."
                        }
                    )

                    1 -> CustomFoodsPane(
                        customFoods = state.customFoods,
                        onAddCustomFood = { item ->
                            onAddCustomFood(item)
                            statusBanner = "Saved custom food \"${item.name}\" (${item.sourceLabel})."
                        },
                        onLogCustomFood = { item ->
                            val mult = item.servingGrams / 100.0
                            onLogQuickFood(
                                MealType.LUNCH,
                                "${item.name} (${item.servingGrams.roundToInt()}g ${item.weightState.lowercase()})",
                                item.caloriesPer100g * mult,
                                item.proteinPer100g * mult,
                                item.carbsPer100g * mult,
                                item.fatPer100g * mult
                            )
                            statusBanner = "Logged ${item.name} (${(item.caloriesPer100g * mult).roundToInt()} kcal)."
                        },
                        onDeleteCustomFood = onDeleteCustomFood
                    )

                    2 -> WeeklyPlannerAndGroceryPane(
                        mealPlan = state.weeklyMealPlan,
                        checkedGroceries = state.checkedGroceryKeys,
                        onRemoveSlot = onRemoveMealPlanSlot,
                        onToggleGrocery = onToggleGroceryChecked
                    )
                }
            }
        }
    }

    val activeCook = cookingRecipe
    if (activeCook != null) {
        ModalBottomSheet(
            onDismissRequest = { cookingRecipe = null },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = ForgePalette.ObsidianSurface,
            contentColor = cs.onSurface
        ) {
            RecipeCookingModeSheet(
                recipe = activeCook.first,
                servingsMult = activeCook.second,
                onFinishAndLog = { mult ->
                    val r = activeCook.first
                    val macros = ForgeNutritionHubCatalog.computeRecipeMacros(r)
                    val mealType = when (r.mealCategory.lowercase()) {
                        "breakfast" -> MealType.BREAKFAST
                        "lunch" -> MealType.LUNCH
                        "dinner" -> MealType.DINNER
                        else -> MealType.SNACK
                    }
                    onLogQuickFood(
                        mealType,
                        "${r.title} (${mult}x)",
                        macros.perServingCalories * mult,
                        macros.perServingProteinG * mult,
                        macros.perServingCarbsG * mult,
                        macros.perServingFatG * mult
                    )
                    statusBanner = "Cooked & logged ${r.title} (${(macros.perServingCalories * mult).roundToInt()} kcal) to ${mealType.label}."
                    cookingRecipe = null
                },
                onClose = { cookingRecipe = null }
            )
        }
    }
}

@Composable
private fun RecipesAndDietPlansPane(
    onLogRecipe: (IndianRecipeSpec, Double) -> Unit,
    onStartCookingMode: (IndianRecipeSpec, Double) -> Unit,
    onAddRecipeToDay: (String, IndianRecipeSpec) -> Unit,
    onApplyTemplate: (String, List<String>) -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    var dietFilter by remember { mutableStateOf("All") }
    var targetDay by remember { mutableStateOf("Mon") }
    val days = listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")

    val recipes = remember(dietFilter) {
        ForgeNutritionHubCatalog.curatedIndianRecipes.filter {
            dietFilter == "All" || it.dietTag.equals(dietFilter, ignoreCase = true)
        }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Cinematic Indian Fuel Hero Banner
        item {
            Card(
                shape = RoundedCornerShape(22.dp),
                border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.55f)),
                colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(148.dp)
            ) {
                Box(modifier = Modifier.fillMaxSize()) {
                    Image(
                        painter = painterResource(
                            id = if (dietFilter == "Non-Veg") {
                                R.drawable.img_hero_protein_salad_1796403221467
                            } else {
                                R.drawable.img_hero_indian_meal_1796403221404
                            }
                        ),
                        contentDescription = "High-protein Indian meal preparation",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(
                                    colors = listOf(
                                        Color(0x33141414),
                                        Color(0xEE141414)
                                    )
                                )
                            )
                    )
                    Column(
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        ForgeSemanticPill(
                            text = "VERIFIED IFCT 2017 · ${recipes.size} RECIPES",
                            accentColor = forge.amber,
                            containerColor = forge.amberSoft
                        )
                        Text(
                            text = "Precision South & North Indian Macros",
                            style = MaterialTheme.typography.titleMedium,
                            fontFamily = ForgeDisplayFont,
                            fontWeight = FontWeight.Bold,
                            color = Color.White
                        )
                    }
                }
            }
        }

        item {
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                listOf("All", "Veg", "Eggetarian", "Non-Veg").forEach { tag ->
                    FilterChip(
                        selected = dietFilter == tag,
                        onClick = { dietFilter = tag },
                        label = { Text(tag) }
                    )
                }
            }
        }

        // Quick Veg / Non-Veg Day Templates
        item {
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                border = BorderStroke(1.dp, forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        "1-Tap Indian Diet Plan Templates",
                        style = MaterialTheme.typography.titleMedium,
                        fontFamily = ForgeDisplayFont,
                        fontWeight = FontWeight.Bold
                    )
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        days.forEach { d ->
                            FilterChip(
                                selected = targetDay == d,
                                onClick = { targetDay = d },
                                label = { Text(d) }
                            )
                        }
                    }
                    ForgeNutritionHubCatalog.indianDietTemplates.forEach { (title, ids) ->
                        OutlinedButton(
                            onClick = { onApplyTemplate(targetDay, ids) },
                            border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.6f)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Rounded.CalendarMonth, contentDescription = null, tint = forge.accentInk, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Apply $title → $targetDay", color = cs.onSurface)
                        }
                    }
                }
            }
        }

        items(recipes, key = { it.id }) { recipe ->
            val macros = remember(recipe.id) { ForgeNutritionHubCatalog.computeRecipeMacros(recipe) }
            var servingMult by remember(recipe.id) { mutableStateOf(1.0) }

            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianSurface),
                border = BorderStroke(1.dp, forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Image(
                            painter = painterResource(id = ForgeMediaHelper.mealPhotoDrawable("${recipe.mealCategory} ${recipe.title}")),
                            contentDescription = recipe.title,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(62.dp)
                                .clip(RoundedCornerShape(14.dp))
                        )
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                recipe.title,
                                style = MaterialTheme.typography.titleSmall,
                                fontFamily = ForgeDisplayFont,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                "${recipe.regionTag} · ${recipe.dietTag} · ${recipe.mealCategory} · ${recipe.prepMinutes}m prep",
                                style = MaterialTheme.typography.labelSmall,
                                color = forge.amber
                            )
                        }
                    }

                    // Dynamically calculated per-serving macro strip (zero hardcoded numbers)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = forge.crimsonDeep.copy(alpha = 0.55f),
                            border = BorderStroke(1.dp, forge.crimsonBorder.copy(alpha = 0.45f)),
                            modifier = Modifier.weight(1f)
                        ) {
                            Column(Modifier.padding(horizontal = 8.dp, vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(
                                    "${(macros.perServingCalories * servingMult).roundToInt()}",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontFamily = ForgeNumericFont,
                                    fontWeight = FontWeight.Bold,
                                    color = Color.White
                                )
                                Text("kcal", style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = forge.emeraldSoft,
                            modifier = Modifier.weight(1f)
                        ) {
                            Column(Modifier.padding(horizontal = 8.dp, vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(
                                    "${(macros.perServingProteinG * servingMult).roundToInt()}g",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontFamily = ForgeNumericFont,
                                    fontWeight = FontWeight.Bold,
                                    color = forge.emerald
                                )
                                Text("Protein", style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = forge.amberSoft,
                            modifier = Modifier.weight(1f)
                        ) {
                            Column(Modifier.padding(horizontal = 8.dp, vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(
                                    "${(macros.perServingCarbsG * servingMult).roundToInt()}g",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontFamily = ForgeNumericFont,
                                    fontWeight = FontWeight.Bold,
                                    color = forge.amber
                                )
                                Text("Carbs", style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = forge.lavenderSoft,
                            modifier = Modifier.weight(1f)
                        ) {
                            Column(Modifier.padding(horizontal = 8.dp, vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(
                                    "${(macros.perServingFatG * servingMult).roundToInt()}g",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontFamily = ForgeNumericFont,
                                    fontWeight = FontWeight.Bold,
                                    color = forge.lavender
                                )
                                Text("Fat", style = MaterialTheme.typography.labelSmall, color = cs.onSurfaceVariant)
                            }
                        }
                    }

                    Text(recipe.notes, style = MaterialTheme.typography.bodySmall, color = cs.onSurfaceVariant)

                    recipe.ingredients.forEach { ing ->
                        val scaledG = (ing.grams * servingMult).roundToInt()
                        Text(
                            text = "• ${ing.name}: ${scaledG}g (${ing.weightState}) · ${ing.source}",
                            style = MaterialTheme.typography.labelSmall,
                            color = cs.onSurfaceVariant
                        )
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(0.5, 1.0, 1.5, 2.0).forEach { mult ->
                            FilterChip(
                                selected = servingMult == mult,
                                onClick = { servingMult = mult },
                                label = { Text("${mult}x") }
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        ForgeCrimsonCtaButton(
                            text = "Log Diary",
                            height = 44.dp,
                            onClick = { onLogRecipe(recipe, servingMult) },
                            modifier = Modifier.weight(1f),
                            leadingIcon = {
                                Icon(Icons.Rounded.Restaurant, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                            }
                        )
                        OutlinedButton(
                            onClick = { onStartCookingMode(recipe, servingMult) },
                            border = BorderStroke(1.dp, forge.amber.copy(alpha = 0.65f)),
                            modifier = Modifier
                                .weight(1f)
                                .height(44.dp)
                        ) {
                            Icon(Icons.Rounded.LocalFireDepartment, contentDescription = null, tint = forge.amber, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Cook Mode", color = forge.amber, fontWeight = FontWeight.Bold)
                        }
                    }
                    OutlinedButton(
                        onClick = { onAddRecipeToDay(targetDay, recipe) },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Schedule to $targetDay Plan")
                    }
                }
            }
        }
    }
}

@Composable
private fun RecipeCookingModeSheet(
    recipe: IndianRecipeSpec,
    servingsMult: Double,
    onFinishAndLog: (Double) -> Unit,
    onClose: () -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val macros = remember(recipe.id) { ForgeNutritionHubCatalog.computeRecipeMacros(recipe) }

    var checkedIngredients by remember(recipe.id) { mutableStateOf(setOf<Int>()) }
    var checkedSteps by remember(recipe.id) { mutableStateOf(setOf<Int>()) }
    val totalSeconds = (recipe.prepMinutes.coerceAtLeast(5) * 60)
    var remainingSeconds by remember(recipe.id) { mutableIntStateOf(totalSeconds) }
    var timerRunning by remember(recipe.id) { mutableStateOf(false) }

    LaunchedEffect(timerRunning, recipe.id) {
        while (timerRunning && remainingSeconds > 0) {
            delay(1000L)
            remainingSeconds -= 1
        }
        if (remainingSeconds <= 0) timerRunning = false
    }

    val steps = remember(recipe.id, servingsMult) {
        val weighText = recipe.ingredients.joinToString(", ") { ing ->
            "${ing.name} ${(ing.grams * servingsMult).roundToInt()}g (${ing.weightState.lowercase()})"
        }
        val prepMins = (recipe.prepMinutes * 0.4).roundToInt().coerceAtLeast(3)
        val cookMins = (recipe.prepMinutes * 0.6).roundToInt().coerceAtLeast(4)
        listOf(
            "Weigh & stage every ingredient accurately: $weighText.",
            "Prep base items cleanly for ~${prepMins}m following IFCT raw/cooked tracking rules.",
            "Cook / assemble your ${recipe.mealCategory.lowercase()} dish with measured heat/oil (~${cookMins}m).",
            "Plate ${servingsMult}x portion (${(macros.perServingCalories * servingsMult).roundToInt()} kcal · P ${(macros.perServingProteinG * servingsMult).roundToInt()}g) & log directly."
        )
    }

    val stepProgress = checkedSteps.size.toFloat() / steps.size.toFloat()

    LazyColumn(
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    "RECIPE COOKING MODE",
                    style = MaterialTheme.typography.labelSmall,
                    color = forge.accentInk,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    recipe.title,
                    style = MaterialTheme.typography.titleLarge,
                    fontFamily = ForgeDisplayFont,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    "${recipe.regionTag} · ${servingsMult}x serving · ${(macros.perServingCalories * servingsMult).roundToInt()} kcal · P ${(macros.perServingProteinG * servingsMult).roundToInt()}g",
                    style = MaterialTheme.typography.bodySmall,
                    color = forge.amber
                )
            }
        }

        // Interactive Countdown Prep Timer
        item {
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = ForgePalette.ObsidianElevated),
                border = BorderStroke(1.dp, if (timerRunning) forge.crimsonBorder else forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Icon(Icons.Rounded.Timer, contentDescription = "Prep timer", tint = forge.accentInk, modifier = Modifier.size(28.dp))
                        Column {
                            Text("Prep & Cook Timer", style = MaterialTheme.typography.labelMedium, color = cs.onSurfaceVariant)
                            val mm = remainingSeconds / 60
                            val ss = remainingSeconds % 60
                            Text(
                                text = String.format("%02d:%02d", mm, ss),
                                style = MaterialTheme.typography.headlineSmall,
                                fontFamily = ForgeNumericFont,
                                fontWeight = FontWeight.ExtraBold,
                                color = Color.White
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        IconButton(
                            onClick = { timerRunning = !timerRunning },
                            modifier = Modifier
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(forge.crimsonPrimary)
                        ) {
                            Icon(
                                if (timerRunning) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                contentDescription = if (timerRunning) "Pause timer" else "Start timer",
                                tint = Color.White
                            )
                        }
                        IconButton(
                            onClick = {
                                timerRunning = false
                                remainingSeconds = totalSeconds
                            },
                            modifier = Modifier
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(ForgePalette.ObsidianSurface)
                        ) {
                            Icon(Icons.Rounded.Refresh, contentDescription = "Reset timer", tint = cs.onSurface)
                        }
                    }
                }
            }
        }

        // Ingredient Check-off
        item {
            Text(
                "Ingredients (${checkedIngredients.size}/${recipe.ingredients.size} prepped)",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold
            )
        }
        items(recipe.ingredients.size) { idx ->
            val ing = recipe.ingredients[idx]
            val isChecked = checkedIngredients.contains(idx)
            val scaledG = (ing.grams * servingsMult).roundToInt()
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = if (isChecked) forge.emeraldSoft else ForgePalette.ObsidianElevated,
                border = BorderStroke(1.dp, if (isChecked) forge.emerald.copy(alpha = 0.5f) else forge.border),
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable {
                        checkedIngredients = if (isChecked) checkedIngredients - idx else checkedIngredients + idx
                    }
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Checkbox(
                        checked = isChecked,
                        onCheckedChange = {
                            checkedIngredients = if (isChecked) checkedIngredients - idx else checkedIngredients + idx
                        },
                        colors = CheckboxDefaults.colors(checkedColor = forge.emerald)
                    )
                    Column(Modifier.weight(1f)) {
                        Text(ing.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                        Text(
                            "${scaledG}g (${ing.weightState}) · ${ing.source}",
                            style = MaterialTheme.typography.labelSmall,
                            color = cs.onSurfaceVariant
                        )
                    }
                }
            }
        }

        // Guided Steps Check-off
        item {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    "Guided Cooking Steps (${checkedSteps.size}/${steps.size})",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                LinearProgressIndicator(
                    progress = { stepProgress },
                    color = forge.emerald,
                    trackColor = ForgePalette.ObsidianElevated,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(CircleShape)
                )
            }
        }
        items(steps.size) { idx ->
            val stepText = steps[idx]
            val done = checkedSteps.contains(idx)
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = if (done) forge.emeraldSoft else ForgePalette.ObsidianElevated,
                border = BorderStroke(1.dp, if (done) forge.emerald.copy(alpha = 0.5f) else forge.border),
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable {
                        checkedSteps = if (done) checkedSteps - idx else checkedSteps + idx
                    }
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        Icons.Rounded.CheckCircle,
                        contentDescription = null,
                        tint = if (done) forge.emerald else cs.onSurfaceVariant,
                        modifier = Modifier.size(22.dp)
                    )
                    Text(
                        "${idx + 1}. $stepText",
                        style = MaterialTheme.typography.bodySmall,
                        color = cs.onSurface
                    )
                }
            }
        }

        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = onClose,
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                ) {
                    Text("Close")
                }
                ForgeCrimsonCtaButton(
                    text = "Finish & Log Meal",
                    height = 48.dp,
                    onClick = { onFinishAndLog(servingsMult) },
                    modifier = Modifier.weight(1.6f)
                )
            }
        }
    }
}

@Composable
private fun CustomFoodsPane(
    customFoods: List<CustomFoodItem>,
    onAddCustomFood: (CustomFoodItem) -> Unit,
    onLogCustomFood: (CustomFoodItem) -> Unit,
    onDeleteCustomFood: (String) -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current

    var name by remember { mutableStateOf("") }
    var weightState by remember { mutableStateOf(FoodWeightState.COOKED) }
    var servingG by remember { mutableStateOf("100") }
    var kcal100 by remember { mutableStateOf("") }
    var protein100 by remember { mutableStateOf("") }
    var carbs100 by remember { mutableStateOf("") }
    var fat100 by remember { mutableStateOf("") }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Create Custom Food / Saved Meal", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Saved locally and clearly marked as User Estimate with raw/cooked weight clarity.",
                        style = MaterialTheme.typography.bodySmall,
                        color = cs.onSurfaceVariant
                    )
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        singleLine = true,
                        label = { Text("Food or saved meal name (e.g. Homemade Sambar)") },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("custom_food_name_input")
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FoodWeightState.entries.forEach { st ->
                            FilterChip(
                                selected = weightState == st,
                                onClick = { weightState = st },
                                label = { Text(st.label.substringBefore(" /")) }
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = servingG,
                            onValueChange = { servingG = it },
                            singleLine = true,
                            label = { Text("Serving (g)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = kcal100,
                            onValueChange = { kcal100 = it },
                            singleLine = true,
                            label = { Text("kcal / 100g") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.weight(1f)
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = protein100,
                            onValueChange = { protein100 = it },
                            singleLine = true,
                            label = { Text("Prot g/100g") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = carbs100,
                            onValueChange = { carbs100 = it },
                            singleLine = true,
                            label = { Text("Carb g/100g") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = fat100,
                            onValueChange = { fat100 = it },
                            singleLine = true,
                            label = { Text("Fat g/100g") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.weight(1f)
                        )
                    }
                    Button(
                        onClick = {
                            val kcalVal = kcal100.toDoubleOrNull() ?: return@Button
                            if (name.isBlank()) return@Button
                            onAddCustomFood(
                                CustomFoodItem(
                                    id = UUID.randomUUID().toString(),
                                    name = name.trim(),
                                    weightState = weightState.name,
                                    sourceLabel = "User Estimate",
                                    servingGrams = (servingG.toDoubleOrNull() ?: 100.0).coerceIn(1.0, 2000.0),
                                    caloriesPer100g = kcalVal.coerceAtLeast(0.0),
                                    proteinPer100g = (protein100.toDoubleOrNull() ?: 0.0).coerceAtLeast(0.0),
                                    carbsPer100g = (carbs100.toDoubleOrNull() ?: 0.0).coerceAtLeast(0.0),
                                    fatPer100g = (fat100.toDoubleOrNull() ?: 0.0).coerceAtLeast(0.0)
                                )
                            )
                            name = ""
                            kcal100 = ""
                            protein100 = ""
                            carbs100 = ""
                            fat100 = ""
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = forge.crimsonPrimary,
                            contentColor = Color.White
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("custom_food_save_button")
                    ) {
                        Text("Save Custom Food", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        item {
            Text("Saved Custom Foods (${customFoods.size})", style = MaterialTheme.typography.titleMedium)
        }

        if (customFoods.isEmpty()) {
            item {
                Text(
                    "No custom foods saved yet. Add home-cooked dishes or mess meals above for one-tap logging.",
                    style = MaterialTheme.typography.bodySmall,
                    color = cs.onSurfaceVariant
                )
            }
        } else {
            items(customFoods, key = { it.id }) { food ->
                val mult = food.servingGrams / 100.0
                Card(
                    shape = MaterialTheme.shapes.medium,
                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(food.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            Text(
                                "${food.servingGrams.roundToInt()}g (${food.weightState}) · ${(food.caloriesPer100g * mult).roundToInt()} kcal · P ${(food.proteinPer100g * mult).roundToInt()}g · ${food.sourceLabel}",
                                style = MaterialTheme.typography.bodySmall,
                                color = cs.onSurfaceVariant
                            )
                        }
                        OutlinedButton(onClick = { onLogCustomFood(food) }) {
                            Text("Log")
                        }
                        IconButton(onClick = { onDeleteCustomFood(food.id) }, modifier = Modifier.size(48.dp)) {
                            Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete custom food")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WeeklyPlannerAndGroceryPane(
    mealPlan: List<WeeklyMealPlanEntry>,
    checkedGroceries: Set<String>,
    onRemoveSlot: (WeeklyMealPlanEntry) -> Unit,
    onToggleGrocery: (String) -> Unit
) {
    val cs = MaterialTheme.colorScheme
    val forge = LocalForgeColors.current
    val groceries = remember(mealPlan) { ForgeNutritionHubCatalog.buildGroceryList(mealPlan) }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("Weekly Meal Plan (${mealPlan.size} planned meals)", style = MaterialTheme.typography.titleMedium)
        }
        if (mealPlan.isEmpty()) {
            item {
                Text(
                    "Your weekly planner is empty. Go to Recipes & Plans to apply an Indian Veg/Non-Veg template or schedule individual meals.",
                    style = MaterialTheme.typography.bodySmall,
                    color = cs.onSurfaceVariant
                )
            }
        } else {
            items(mealPlan, key = { "${it.dayOfWeek}_${it.mealType}_${it.recipeId}" }) { slot ->
                Card(
                    shape = MaterialTheme.shapes.medium,
                    colors = CardDefaults.cardColors(containerColor = cs.surface),
                    border = BorderStroke(1.dp, forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text("${slot.dayOfWeek} · ${slot.mealType}", style = MaterialTheme.typography.labelMedium, color = forge.accentInk)
                            Text(slot.recipeTitle, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                        }
                        IconButton(onClick = { onRemoveSlot(slot) }, modifier = Modifier.size(48.dp)) {
                            Icon(Icons.Rounded.DeleteOutline, contentDescription = "Remove planned meal")
                        }
                    }
                }
            }
        }

        item {
            HorizontalDivider(color = forge.border)
            Spacer(Modifier.height(6.dp))
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Rounded.ShoppingCart, contentDescription = null, tint = forge.accentInk)
                Text("Auto-Generated Grocery List (${groceries.size})", style = MaterialTheme.typography.titleMedium)
            }
        }

        if (groceries.isEmpty()) {
            item {
                Text(
                    "Schedule meals above to auto-calculate total ingredient grams for shopping.",
                    style = MaterialTheme.typography.bodySmall,
                    color = cs.onSurfaceVariant
                )
            }
        } else {
            items(groceries, key = { "${it.ingredientName}_${it.weightState}" }) { item ->
                val key = "${item.ingredientName.lowercase()}|${item.weightState}"
                val checked = checkedGroceries.contains(key)
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = if (checked) forge.emeraldSoft else ForgePalette.ObsidianSurface,
                    border = BorderStroke(1.dp, if (checked) forge.emerald.copy(alpha = 0.55f) else forge.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Checkbox(
                            checked = checked,
                            onCheckedChange = { onToggleGrocery(key) },
                            colors = CheckboxDefaults.colors(checkedColor = forge.emerald)
                        )
                        Column(Modifier.weight(1f)) {
                            Text(item.ingredientName, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                            Text(
                                "${item.totalGrams.roundToInt()} g (${item.weightState}) · ${item.source}",
                                style = MaterialTheme.typography.labelSmall,
                                fontFamily = ForgeNumericFont,
                                color = cs.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }
    }
}
