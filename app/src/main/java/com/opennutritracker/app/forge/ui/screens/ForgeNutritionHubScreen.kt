package com.opennutritracker.app.forge.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.ShoppingCart
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import com.opennutritracker.app.domain.model.MealType
import com.opennutritracker.app.forge.data.ForgeMediaHelper
import com.opennutritracker.app.forge.model.CustomFoodItem
import com.opennutritracker.app.forge.model.FoodWeightState
import com.opennutritracker.app.forge.model.ForgeNutritionHubCatalog
import com.opennutritracker.app.forge.model.IndianRecipeSpec
import com.opennutritracker.app.forge.model.WeeklyMealPlanEntry
import com.opennutritracker.app.forge.ui.theme.LocalForgeColors
import com.opennutritracker.app.forge.viewmodel.ForgeUiState
import java.util.UUID
import kotlin.math.roundToInt

/**
 * M4 Indian-First Nutrition Hub:
 * 1) Curated Indian Veg/Eggetarian/Non-Veg recipes with live ingredient-summed macros (IFCT 2017 / USDA FDC)
 * 2) Custom Foods & Saved Meals (explicit Raw/Cooked + User Estimate provenance)
 * 3) Weekly Meal Planner & Auto-Aggregated Checkable Grocery List
 */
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
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                    }
                    Column {
                        Text("Indian Nutrition Hub", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Text(
                            text = "Raw/Cooked provenance · IFCT 2017 & USDA FDC",
                            style = MaterialTheme.typography.bodySmall,
                            color = cs.onSurfaceVariant
                        )
                    }
                }

                TabRow(selectedTabIndex = activeTab) {
                    Tab(
                        selected = activeTab == 0,
                        onClick = { activeTab = 0 },
                        text = { Text("Recipes & Plans") },
                        modifier = Modifier.testTag("nutrition_tab_recipes")
                    )
                    Tab(
                        selected = activeTab == 1,
                        onClick = { activeTab = 1 },
                        text = { Text("Custom Foods") },
                        modifier = Modifier.testTag("nutrition_tab_custom")
                    )
                    Tab(
                        selected = activeTab == 2,
                        onClick = { activeTab = 2 },
                        text = { Text("Planner & Shop") },
                        modifier = Modifier.testTag("nutrition_tab_planner")
                    )
                }

                if (!statusBanner.isNullOrBlank()) {
                    Surface(
                        color = forge.limeSoft,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Text(
                            text = statusBanner!!,
                            style = MaterialTheme.typography.bodySmall,
                            color = forge.accentInk,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(10.dp)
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
}

@Composable
private fun RecipesAndDietPlansPane(
    onLogRecipe: (IndianRecipeSpec, Double) -> Unit,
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
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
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
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Indian Veg & Non-Veg Day Templates", style = MaterialTheme.typography.titleMedium)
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
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Rounded.CalendarMonth, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Apply $title → $targetDay")
                        }
                    }
                }
            }
        }

        items(recipes, key = { it.id }) { recipe ->
            val macros = remember(recipe.id) { ForgeNutritionHubCatalog.computeRecipeMacros(recipe) }
            var servingMult by remember(recipe.id) { mutableStateOf(1.0) }

            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = cs.surface),
                border = BorderStroke(1.dp, forge.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Image(
                            painter = painterResource(id = ForgeMediaHelper.mealPhotoDrawable("${recipe.mealCategory} ${recipe.title}")),
                            contentDescription = recipe.title,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(54.dp)
                                .clip(RoundedCornerShape(12.dp))
                        )
                        Column(Modifier.weight(1f)) {
                            Text(recipe.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                            Text(
                                "${recipe.regionTag} · ${recipe.dietTag} · ${recipe.mealCategory} · ${recipe.prepMinutes}m",
                                style = MaterialTheme.typography.labelSmall,
                                color = forge.accentInk
                            )
                        }
                    }

                    // Dynamically calculated per-serving totals (zero hardcoded numbers)
                    Surface(
                        color = forge.surfaceMuted,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = "Computed (${servingMult}x): ${(macros.perServingCalories * servingMult).roundToInt()} kcal · P ${(macros.perServingProteinG * servingMult).roundToInt()}g · C ${(macros.perServingCarbsG * servingMult).roundToInt()}g · F ${(macros.perServingFatG * servingMult).roundToInt()}g",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(10.dp)
                        )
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
                        Button(
                            onClick = { onLogRecipe(recipe, servingMult) },
                            colors = ButtonDefaults.buttonColors(
                                containerColor = forge.lime,
                                contentColor = Color(0xFF161616)
                            ),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Rounded.Restaurant, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Log Diary", fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(
                            onClick = { onAddRecipeToDay(targetDay, recipe) },
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Plan ($targetDay)")
                        }
                    }
                }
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
                            containerColor = forge.lime,
                            contentColor = Color(0xFF161616)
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
                    shape = RoundedCornerShape(10.dp),
                    color = if (checked) forge.limeSoft else cs.surface,
                    border = BorderStroke(1.dp, forge.border),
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
                            onCheckedChange = { onToggleGrocery(key) }
                        )
                        Column(Modifier.weight(1f)) {
                            Text(item.ingredientName, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                            Text(
                                "${item.totalGrams.roundToInt()} g (${item.weightState}) · ${item.source}",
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
