import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mime/mime.dart';
import 'package:uuid/uuid.dart';

import '../../core/config/app_config.dart';
import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/grocery_models.dart';
import '../../models/user_role.dart';
import '../../screens/nutrition/barcode_scanner_screen.dart';
import '../../screens/nutrition/cook_mode_screen.dart';
import '../../screens/nutrition/grocery_list_screen.dart';
import '../../screens/nutrition/ingredient_review_screen.dart';
import '../../screens/nutrition/recipe_video_player_screen.dart';
import '../../screens/nutrition/share_food_summary_dialog.dart';
import '../../services/api_client.dart';
import '../../services/grocery_list_store.dart';
import '../tokens/forge_assets.dart';
import '../tokens/forge_visual_tokens.dart';
import '../widgets/forge_components.dart';
import '../widgets/forge_icon.dart';
import '../widgets/forge_ring.dart';
import '../widgets/forge_scaffold.dart';

/// One row of `GET /learn/food-logs` (Prisma `FoodLog`).
@immutable
class FoodEntry {
  const FoodEntry({
    required this.id,
    required this.mealType,
    required this.itemName,
    required this.calories,
    required this.proteinGrams,
    required this.carbsGrams,
    required this.fatsGrams,
    this.fiberGrams,
    this.source,
    this.foodItemId,
    this.servingId,
    this.servingLabel,
    this.quantity = 1,
    this.notes,
    this.clientId,
    this.loggedDate,
    this.syncStatus = 'synced',
  });

  factory FoodEntry.fromJson(Map<String, dynamic> json) {
    int asInt(Object? value) {
      if (value is int) return value;
      if (value is num) return value.round();
      return int.tryParse('$value') ?? 0;
    }

    return FoodEntry(
      id: '${json['id'] ?? ''}',
      mealType: '${json['mealType'] ?? 'Meal'}',
      itemName: '${json['itemName'] ?? 'Logged item'}',
      calories: asInt(json['calories']),
      proteinGrams: asInt(json['proteinGrams']),
      carbsGrams: asInt(json['carbsGrams']),
      fatsGrams: asInt(json['fatsGrams']),
      fiberGrams: json['fiberGrams'] == null
          ? null
          : asInt(json['fiberGrams']),
      source: json['source']?.toString(),
      foodItemId: json['foodItemId']?.toString(),
      servingId: json['servingId']?.toString(),
      servingLabel: json['servingLabel']?.toString(),
      quantity: (json['quantity'] as num?)?.toDouble() ?? 1,
      notes: json['notes']?.toString(),
      clientId: json['clientId']?.toString(),
      loggedDate: json['loggedDate']?.toString(),
      syncStatus: '${json['syncStatus'] ?? 'synced'}',
    );
  }

  final String id;
  final String mealType;
  final String itemName;
  final int calories;
  final int proteinGrams;
  final int carbsGrams;
  final int fatsGrams;
  final int? fiberGrams;
  final String? source;
  final String? foodItemId;
  final String? servingId;
  final String? servingLabel;
  final double quantity;
  final String? notes;
  final String? clientId;
  final String? loggedDate;
  final String syncStatus;

  Map<String, dynamic> toPresetItem() => {
        'itemName': itemName,
        'calories': calories,
        'proteinGrams': proteinGrams,
        'carbsGrams': carbsGrams,
        'fatsGrams': fatsGrams,
        if (fiberGrams != null) 'fiberGrams': fiberGrams,
        'quantity': quantity,
        if (servingLabel != null) 'servingLabel': servingLabel,
        if (source != null) 'source': source,
        if (notes != null) 'notes': notes,
      };

  Map<String, dynamic> toVaultJson(String loggedDate) => {
        'id': id,
        if (clientId != null) 'clientId': clientId,
        'mealType': mealType,
        'itemName': itemName,
        'calories': calories,
        'proteinGrams': proteinGrams,
        'carbsGrams': carbsGrams,
        'fatsGrams': fatsGrams,
        if (fiberGrams != null) 'fiberGrams': fiberGrams,
        if (source != null) 'source': source,
        if (foodItemId != null) 'foodItemId': foodItemId,
        if (servingId != null) 'servingId': servingId,
        if (servingLabel != null) 'servingLabel': servingLabel,
        'quantity': quantity,
        if (notes != null) 'notes': notes,
        'loggedDate': this.loggedDate ?? loggedDate,
        'syncStatus': syncStatus,
      };
}

/// One row of `GET /learn/recipes` (Prisma `Recipe`).
@immutable
class RecipeEntry {
  const RecipeEntry({
    required this.id,
    required this.title,
    required this.mealType,
    required this.calories,
    required this.proteinGrams,
    required this.carbsGrams,
    required this.fatsGrams,
    required this.prepMinutes,
    this.imageAsset,
    this.description,
    this.servings = 1,
    this.fiberGrams,
    this.perServingCalories,
  });

  factory RecipeEntry.fromJson(Map<String, dynamic> json) {
    int asInt(Object? value) {
      if (value is int) return value;
      if (value is num) return value.round();
      return int.tryParse('$value') ?? 0;
    }

    return RecipeEntry(
      id: '${json['id'] ?? ''}',
      title: '${json['title'] ?? 'Recipe'}',
      mealType: '${json['mealType'] ?? 'Meal'}',
      calories: asInt(json['calories']),
      proteinGrams: asInt(json['proteinGrams']),
      carbsGrams: asInt(json['carbsGrams']),
      fatsGrams: asInt(json['fatsGrams']),
      prepMinutes: asInt(json['prepMinutes']),
      imageAsset: json['imageAsset']?.toString(),
      description: json['description']?.toString(),
      servings: asInt(json['servings']) == 0 ? 1 : asInt(json['servings']),
      fiberGrams: json['fiberGrams'] == null ? null : asInt(json['fiberGrams']),
      perServingCalories: (json['perServing'] is Map)
          ? asInt((json['perServing'] as Map)['calories'])
          : null,
    );
  }

  final String id;
  final String title;
  final String mealType;
  final int calories;
  final int proteinGrams;
  final int carbsGrams;
  final int fatsGrams;
  final int prepMinutes;
  final String? imageAsset;
  final String? description;
  final int servings;
  final int? fiberGrams;
  final int? perServingCalories;
}

/// Today's totals, derived only from logged entries.
@immutable
class NutritionTotals {
  const NutritionTotals({
    required this.calories,
    required this.proteinGrams,
    required this.carbsGrams,
    required this.fatsGrams,
    this.fiberGrams,
    this.fiberKnown = false,
  });

  factory NutritionTotals.from(Iterable<FoodEntry> entries) {
    var kcal = 0;
    var protein = 0;
    var carbs = 0;
    var fat = 0;
    var fiber = 0;
    var fiberKnown = false;
    for (final entry in entries) {
      kcal += entry.calories;
      protein += entry.proteinGrams;
      carbs += entry.carbsGrams;
      fat += entry.fatsGrams;
      if (entry.fiberGrams != null) {
        fiber += entry.fiberGrams!;
        fiberKnown = true;
      }
    }
    return NutritionTotals(
      calories: kcal,
      proteinGrams: protein,
      carbsGrams: carbs,
      fatsGrams: fat,
      fiberGrams: fiberKnown ? fiber : null,
      fiberKnown: fiberKnown,
    );
  }

  final int calories;
  final int proteinGrams;
  final int carbsGrams;
  final int fatsGrams;
  final int? fiberGrams;
  final bool fiberKnown;

  bool get isEmpty =>
      calories == 0 &&
      proteinGrams == 0 &&
      carbsGrams == 0 &&
      fatsGrams == 0;
}

/// Reference 11/12: segmented macro ring with the calorie total in the centre.
///
/// Every number is a real logged total. When nothing has been logged the ring
/// shows an empty track rather than a decorative arc.
class NutritionSummary extends StatelessWidget {
  const NutritionSummary({
    super.key,
    required this.totals,
    this.calorieGoal,
    this.targetProtein = 0,
    this.targetCarbs = 0,
    this.targetFats = 0,
    this.targetFiber,
  });

  final NutritionTotals totals;

  /// Only supplied when the user actually has a calorie goal. Never defaulted.
  final int? calorieGoal;
  final int targetProtein;
  final int targetCarbs;
  final int targetFats;
  final int? targetFiber;

  @override
  Widget build(BuildContext context) {
    final segments = <ForgeRingSegment>[
      if (totals.proteinGrams > 0)
        ForgeRingSegment(
          value: totals.proteinGrams.toDouble(),
          color: ForgeVisual.mossAccent,
        ),
      if (totals.carbsGrams > 0)
        ForgeRingSegment(
          value: totals.carbsGrams.toDouble(),
          color: ForgeVisual.limeDeep,
        ),
      if (totals.fatsGrams > 0)
        ForgeRingSegment(
          value: totals.fatsGrams.toDouble(),
          color: ForgeVisual.terracotta,
        ),
    ];

    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF232B1A), Color(0xFF12140F)],
        ),
        borderRadius: BorderRadius.circular(ForgeVisual.rXl),
        border: Border.all(color: ForgeVisual.hairline.withValues(alpha: 0.7)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: 132,
                height: 132,
                child: ForgeSegmentedRing(
                  size: 132,
                  stroke: 14,
                  segments: segments,
                  trackColor: const Color(0xFF2C3024),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        '${totals.calories}',
                        style: ForgeVisual.metric.copyWith(fontSize: 26),
                      ),
                      Text(
                        'kcal',
                        style: ForgeVisual.overline.copyWith(
                          color: ForgeVisual.mossAccent,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Today',
                      style: ForgeVisual.overline.copyWith(
                        color: ForgeVisual.textTertiary,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      calorieGoal == null
                          ? '${totals.calories} kcal logged'
                          : '${totals.calories} of $calorieGoal kcal',
                      style: ForgeVisual.headline.copyWith(fontSize: 17),
                    ),
                    const SizedBox(height: 12),
                    _MacroLine(
                      label: 'Protein',
                      value: totals.proteinGrams,
                      target: targetProtein,
                      color: ForgeVisual.mossAccent,
                    ),
                    const SizedBox(height: 8),
                    _MacroLine(
                      label: 'Carbs',
                      value: totals.carbsGrams,
                      target: targetCarbs,
                      color: ForgeVisual.limeDeep,
                    ),
                    const SizedBox(height: 8),
                    _MacroLine(
                      label: 'Fat',
                      value: totals.fatsGrams,
                      target: targetFats,
                      color: ForgeVisual.terracotta,
                    ),
                    if (totals.fiberKnown || targetFiber != null) ...[
                      const SizedBox(height: 8),
                      _MacroLine(
                        label: 'Fiber',
                        value: totals.fiberGrams ?? 0,
                        target: targetFiber ?? 0,
                        color: ForgeVisual.mossAccent,
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
          if (calorieGoal != null && calorieGoal! > 0) ...[
            const SizedBox(height: 16),
            ForgeMeter(
              value: totals.calories / calorieGoal!,
              color: ForgeVisual.mossAccent,
            ),
          ],
        ],
      ),
    );
  }
}

class _MacroLine extends StatelessWidget {
  const _MacroLine({
    required this.label,
    required this.value,
    required this.target,
    required this.color,
  });

  final String label;
  final int value;
  final int target;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 7,
          height: 7,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            label,
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textSecondary,
              fontWeight: FontWeight.w400,
            ),
          ),
        ),
        Text(
          target > 0 ? '$value / $target g' : '$value g',
          style: ForgeVisual.label.copyWith(
            color: ForgeVisual.textPrimary,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }
}

/// Reference 14: a journal row with the meal tag and its macros.
class FoodLogTile extends StatelessWidget {
  const FoodLogTile({
    super.key,
    required this.entry,
    this.onEdit,
    this.onDelete,
  });

  final FoodEntry entry;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: ForgeVisual.surface,
        borderRadius: BorderRadius.circular(ForgeVisual.rLg),
        border: Border.all(color: ForgeVisual.hairline.withValues(alpha: 0.6)),
      ),
      child: Row(
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: ForgeVisual.lime.withValues(alpha: 0.10),
              borderRadius: BorderRadius.circular(ForgeVisual.rSm),
            ),
            child: Center(
              child: ForgeIcon(
                _mealIcon(entry.mealType),
                size: 20,
                color: ForgeVisual.lime,
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  entry.itemName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: ForgeVisual.body.copyWith(
                    fontWeight: FontWeight.w600,
                    fontSize: 14.5,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  [
                    entry.mealType,
                    'P${entry.proteinGrams} C${entry.carbsGrams} F${entry.fatsGrams}',
                    if (entry.source == 'AI_ESTIMATED') 'AI estimate',
                    if (entry.source == 'AI_LABEL_SCAN') 'AI label scan',
                    if (entry.source == 'OPEN_FOOD_FACTS') 'Open Food Facts',
                  ].join(' · '),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: ForgeVisual.label.copyWith(
                    color: ForgeVisual.textTertiary,
                    fontWeight: FontWeight.w400,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Text(
            '${entry.calories}',
            style: ForgeVisual.headline.copyWith(
              fontSize: 17,
              color: ForgeVisual.lime,
            ),
          ),
          const SizedBox(width: 2),
          Text(
            'kcal',
            style: ForgeVisual.overline.copyWith(
              color: ForgeVisual.textTertiary,
            ),
          ),
          if (onEdit != null) ...[
            const SizedBox(width: 4),
            IconButton(
              onPressed: onEdit,
              tooltip: 'Edit entry',
              visualDensity: VisualDensity.compact,
              icon: const Icon(
                Icons.edit_outlined,
                size: 16,
                color: ForgeVisual.textTertiary,
              ),
            ),
          ],
          if (onDelete != null) ...[
            const SizedBox(width: 2),
            IconButton(
              onPressed: onDelete,
              tooltip: 'Delete entry',
              visualDensity: VisualDensity.compact,
              icon: const ForgeIcon(
                ForgeAssets.iTrash,
                size: 16,
                color: ForgeVisual.textTertiary,
              ),
            ),
          ],
        ],
      ),
    );
  }

  static String _mealIcon(String mealType) {
    final normalized = mealType.toLowerCase();
    if (normalized.contains('breakfast')) return ForgeAssets.iCalories;
    if (normalized.contains('lunch')) return ForgeAssets.iCarbs;
    if (normalized.contains('dinner')) return ForgeAssets.iFat;
    return ForgeAssets.iProtein;
  }
}

/// Reference 14 recipe card. The `Recipe` table has no image column, so the
/// card shows real macro data on a gradient tile instead of inventing a photo.
class RecipeTile extends StatelessWidget {
  const RecipeTile({super.key, required this.recipe, this.onTap});

  final RecipeEntry recipe;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(ForgeVisual.rLg),
      child: Container(
      width: 190,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        gradient: ForgeVisual.emberGlow,
        borderRadius: BorderRadius.circular(ForgeVisual.rLg),
        border: Border.all(color: ForgeVisual.terracotta.withValues(alpha: 0.28)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  recipe.mealType.toUpperCase(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: ForgeVisual.overline.copyWith(
                    color: const Color(0xFFFFC9B8),
                  ),
                ),
              ),
              Text(
                '${recipe.prepMinutes} min',
                style: ForgeVisual.overline.copyWith(
                  color: const Color(0xFFFFC9B8),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            recipe.title,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: ForgeVisual.headline.copyWith(fontSize: 16),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Text(
                '${recipe.calories}',
                style: ForgeVisual.headline.copyWith(
                  fontSize: 19,
                  color: const Color(0xFFFFD9C9),
                ),
              ),
              const SizedBox(width: 3),
              Text(
                'kcal',
                style: ForgeVisual.overline.copyWith(
                  color: const Color(0xFFFFC9B8),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'P${recipe.proteinGrams} C${recipe.carbsGrams}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.end,
                  style: ForgeVisual.overline.copyWith(
                    color: const Color(0xFFFFC9B8),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
      ),
    );
  }
}

/// Reference 10/11/14 nutrition surface, backed by real contracts only.
class NutritionScreen extends StatefulWidget {
  const NutritionScreen({
    super.key,
    required this.api,
    this.calorieGoal,
    this.initialDate,
    this.session,
    this.sync,
    this.vault,
  });

  final ForgeApiClient api;
  final int? calorieGoal;
  final DateTime? initialDate;
  final ForgeSession? session;
  final SyncService? sync;
  final OfflineVault? vault;

  @override
  State<NutritionScreen> createState() => _NutritionScreenState();
}

class _NutritionScreenState extends State<NutritionScreen> {
  late DateTime _date;
  bool _loading = true;
  String? _error;
  int _pendingSyncCount = 0;
  int? _serverCalorieGoal;
  int _waterMl = 0;
  bool _waterBusy = false;
  List<Map<String, dynamic>> _waterItems = const [];
  bool _waterHasPending = false;
  Map<String, dynamic>? _target;
  Map<String, dynamic>? _analytics;
  List<Map<String, dynamic>> _plans = const [];
  Map<String, dynamic>? _activePlan;
  List<FoodEntry> _entries = const [];
  List<FoodEntry> _historyEntries = const [];
  List<RecipeEntry> _recipes = const [];
  List<Map<String, dynamic>> _mealPresets = const [];
  bool _copyBusy = false;
  bool _presetBusy = false;

  @override
  void initState() {
    super.initState();
    _date = widget.initialDate ?? DateTime.now();
    _load();
  }

  String get _dateKey =>
      '${_date.year.toString().padLeft(4, '0')}-'
      '${_date.month.toString().padLeft(2, '0')}-'
      '${_date.day.toString().padLeft(2, '0')}';

  OfflineVault? get _vault => widget.vault ?? widget.sync?.vault;

  Future<Map<String, dynamic>?> _tryMap(
    Future<Map<String, dynamic>> Function() request,
  ) async {
    try {
      final data = await request();
      return data.isEmpty ? null : data;
    } catch (_) {
      return null;
    }
  }

  Future<List<Map<String, dynamic>>?> _tryList(
    Future<List<Map<String, dynamic>>> Function() request,
  ) async {
    try {
      return await request();
    } catch (_) {
      return null;
    }
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final sync = widget.sync;
    final userId = widget.session?.userId;
    final vault = _vault;
    try {
      late final List<Map<String, dynamic>> logs;
      var pending = 0;
      String? logSyncError;
      Map<String, dynamic>? day;
      if (sync != null && userId != null) {
        final res = await sync.refreshFoodLogs(userId, _dateKey);
        logs = res.logs;
        pending = res.pendingCount;
        logSyncError = res.error;
      } else {
        logs = await widget.api.fetchLearnList(
          'food-logs',
          queryParameters: {'date': _dateKey},
        );
      }

      day = await _tryMap(() => widget.api.fetchNutritionDay(date: _dateKey));
      if (day != null && userId != null && vault != null) {
        await vault.saveJsonMap('nutrition_day_${userId}_$_dateKey', day);
      }
      day ??= (userId != null && vault != null)
          ? vault.loadJsonMap('nutrition_day_${userId}_$_dateKey')
          : null;

      // Recent/frequent foods need real history across days, not just today.
      // Fetch a bounded 30-day window and cache it so the picker still works
      // offline; today's rows (including pending offline writes) are merged in.
      final today = DateTime.now();
      final historyTo = DateTime(today.year, today.month, today.day);
      final historyFrom = historyTo.subtract(const Duration(days: 29));
      final historyKey = 'nutrition_history_${userId ?? 'local'}';
      List<Map<String, dynamic>> history = const [];
      if (userId != null) {
        final fetched = await _tryList(
          () => widget.api.fetchLearnList(
            'food-logs',
            queryParameters: {
              'from': _isoDate(historyFrom),
              'to': _isoDate(historyTo),
            },
          ),
        );
        if (fetched != null) {
          history = fetched;
          if (vault != null) {
            await vault.saveJsonList(historyKey, fetched);
          }
        } else if (vault != null) {
          history = vault.loadJsonList(historyKey);
        }
      }

      final historyEntries = <FoodEntry>[];
      final seenHistory = <String>{};
      for (final row in [...logs, ...history]) {
        final entry = FoodEntry.fromJson(row);
        if (seenHistory.add(entry.clientId ?? entry.id)) {
          historyEntries.add(entry);
        }
      }
      final mergedHistory = historyEntries.toList(growable: false);

      final recipesKey = 'nutrition_recipes_${userId ?? 'public'}';
      List<Map<String, dynamic>> themes = const [];
      final recipes = await _tryList(
        () => widget.api.fetchNutritionRecipes(),
      );
      if (recipes != null) {
        themes = recipes;
        if (vault != null) await vault.saveJsonList(recipesKey, recipes);
      } else {
        try {
          themes = await widget.api.fetchLearnList('recipes');
        } on ApiException {
          if (vault != null) themes = vault.loadJsonList(recipesKey);
        }
      }

      final presetsKey = 'nutrition_meal_presets_${userId ?? 'local'}';
      List<Map<String, dynamic>> mealPresets = const [];
      final fetchedPresets = await _tryList(
        () => widget.api.fetchNutritionMealPresets(),
      );
      if (fetchedPresets != null) {
        mealPresets = fetchedPresets;
        if (vault != null) {
          await vault.saveJsonList(presetsKey, fetchedPresets);
        }
      } else if (vault != null) {
        mealPresets = vault.loadJsonList(presetsKey);
      }

      Map<String, dynamic>? target = day?['target'] is Map
          ? Map<String, dynamic>.from(day!['target'] as Map)
          : null;
      if (widget.calorieGoal == null && target == null) {
        final state = await _tryMap(
          () => widget.api.fetchNutritionTargetState(),
        );
        if (state?['target'] is Map) {
          target = Map<String, dynamic>.from(state!['target'] as Map);
        }
      }
      if (target != null && vault != null && userId != null) {
        await vault.saveJsonMap('nutrition_targets_$userId', target);
      }
      target ??= (userId != null && vault != null)
          ? vault.loadJsonMap('nutrition_targets_$userId')
          : null;

      final analytics = await _tryMap(
        () => widget.api.fetchNutritionAnalytics(days: 7),
      );
      final plansRes = await _tryMap(() => widget.api.fetchNutritionDietPlans());
      final plans = plansRes?['items'] is List
          ? List<Map<String, dynamic>>.from(
              (plansRes!['items'] as List)
                  .whereType<Map>()
                  .map((row) => Map<String, dynamic>.from(row)),
            )
          : const <Map<String, dynamic>>[];
      final active = plansRes?['active'] is Map
          ? Map<String, dynamic>.from(plansRes!['active'] as Map)
          : null;

      var water = (userId != null && vault != null)
          ? vault.loadHydrationMl(userId, _dateKey)
          : 0;
      final waterMap = day?['water'] is Map
          ? Map<String, dynamic>.from(day!['water'] as Map)
          : null;
      final serverWater = (waterMap?['totalMl'] as num?)?.toInt();
      final waterItems = (waterMap?['items'] as List? ?? const [])
          .whereType<Map>()
          .map((row) => Map<String, dynamic>.from(row))
          .toList(growable: false);
      final pendingWater =
          (userId != null && sync != null) ? sync.pendingWaterMl(userId, _dateKey) : 0;
      if (serverWater != null) {
        water = serverWater + pendingWater;
        if (userId != null && vault != null) {
          await vault.saveHydrationMl(userId, _dateKey, water);
        }
      }

      if (!mounted) return;
      setState(() {
        _entries = logs.map(FoodEntry.fromJson).toList(growable: false);
        _historyEntries = mergedHistory;
        _recipes = themes.map(RecipeEntry.fromJson).toList(growable: false);
        _mealPresets = mealPresets;
        _target = target;
        _analytics = analytics;
        _plans = plans;
        _activePlan = active;
        _waterMl = water;
        _waterItems = waterItems;
        _waterHasPending = pendingWater > 0;
        final raw = (target?['dailyCalories'] as num?)?.toInt();
        _serverCalorieGoal = raw != null && raw > 0 ? raw : null;
        _pendingSyncCount = pending;
        _error = logSyncError != null && logs.isEmpty ? logSyncError : null;
        _loading = false;
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load nutrition data.';
        _loading = false;
      });
    }
  }

  Future<void> _delete(FoodEntry entry) async {
    final sync = widget.sync;
    final userId = widget.session?.userId;
    try {
      if (sync != null && userId != null) {
        await sync.deleteFoodOfflineFirst(
          userId: userId,
          loggedDate: _dateKey,
          entry: entry.toVaultJson(_dateKey),
        );
        final cached = (_vault?.loadFoodLogs(userId, _dateKey) ?? const [])
            .map(FoodEntry.fromJson)
            .toList(growable: false);
        if (!mounted) return;
        setState(() {
          _entries = cached;
          _pendingSyncCount = sync.pendingCount(userId);
        });
      } else {
        await widget.api.deleteFoodLog(entry.id);
        await _load();
      }
    } on ApiException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }

  List<FoodEntry> _entriesOn(String dateKey) => _historyEntries
      .where((entry) => entry.loggedDate == dateKey)
      .toList(growable: false);

  List<FoodEntry> _latestMealBefore(String mealType, String dateKey) {
    final candidates = _historyEntries
        .where(
          (entry) =>
              (entry.loggedDate ?? '').compareTo(dateKey) < 0 &&
              entry.mealType == mealType,
        )
        .toList(growable: false);
    if (candidates.isEmpty) return const [];
    final latest = candidates
        .map((entry) => entry.loggedDate!)
        .reduce((a, b) => a.compareTo(b) > 0 ? a : b);
    return candidates
        .where((entry) => entry.loggedDate == latest)
        .toList(growable: false);
  }

  Future<void> _copyEntries(
    List<FoodEntry> source, {
    required String label,
    String? mealTypeOverride,
    String? confirmTitle,
  }) async {
    if (_copyBusy || source.isEmpty) return;
    final totals = NutritionTotals.from(source);
    final count = source.length;
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(confirmTitle ?? 'Repeat $label?'),
        content: Text(
          'This adds $count entr${count == 1 ? 'y' : 'ies'} '
          '(${totals.calories} kcal) to $_dateKey as a new diary row'
          '${count == 1 ? '' : 's'}. The original log stays untouched, and '
          'you can edit or delete the new rows afterwards.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Add to diary'),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    final sync = widget.sync;
    final userId = widget.session?.userId;
    if (sync == null || userId == null) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Sign in to copy diary entries.')),
      );
      return;
    }

    setState(() => _copyBusy = true);
    var added = 0;
    final failures = <String>[];
    for (final entry in source) {
      try {
        await sync.logFoodOfflineFirst(
          userId: userId,
          loggedDate: _dateKey,
          mealType: mealTypeOverride ?? entry.mealType,
          itemName: entry.itemName,
          calories: entry.calories,
          proteinGrams: entry.proteinGrams,
          carbsGrams: entry.carbsGrams,
          fatsGrams: entry.fatsGrams,
          fiberGrams: entry.fiberGrams,
          servingLabel: entry.servingLabel,
          quantity: entry.quantity,
          source: entry.source,
          notes: entry.notes,
        );
        added++;
      } on ApiException catch (error) {
        failures.add(error.message);
      } catch (_) {
        failures.add('Could not add ${entry.itemName}.');
      }
    }
    if (!mounted) return;
    setState(() => _copyBusy = false);
    final message = added == count
        ? 'Added $added of $count entries to the $_dateKey diary.'
        : 'Added $added of $count entries. ${failures.first}';
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message)),
    );
    await _load();
  }

  String get _presetsKey =>
      'nutrition_meal_presets_${widget.session?.userId ?? 'local'}';

  Future<void> _saveMealPreset(String meal, List<FoodEntry> entries) async {
    if (_presetBusy || entries.isEmpty) return;
    var draftName = 'My $meal';
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Save $meal as a meal'),
        content: TextFormField(
          initialValue: draftName,
          autofocus: true,
          maxLength: 80,
          textCapitalization: TextCapitalization.sentences,
          decoration: const InputDecoration(labelText: 'Meal name'),
          onChanged: (value) => draftName = value,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, draftName.trim()),
            child: const Text('Save meal'),
          ),
        ],
      ),
    );
    if (name == null || name.isEmpty) return;

    setState(() => _presetBusy = true);
    try {
      final created = await widget.api.createNutritionMealPreset(
        name: name,
        mealType: meal,
        items: entries.map((entry) => entry.toPresetItem()).toList(),
      );
      final next = [created, ..._mealPresets];
      final vault = _vault;
      if (vault != null) await vault.saveJsonList(_presetsKey, next);
      if (!mounted) return;
      setState(() {
        _mealPresets = next;
        _presetBusy = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Saved "$name" with ${entries.length} items.')),
      );
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _presetBusy = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }

  Future<void> _replayMealPreset(Map<String, dynamic> preset) async {
    final rawItems = preset['items'];
    if (rawItems is! List || rawItems.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This saved meal has no items.')),
      );
      return;
    }
    final mealType = '${preset['mealType'] ?? 'Meal'}';
    final entries = rawItems
        .whereType<Map>()
        .map((item) => FoodEntry.fromJson(Map<String, dynamic>.from(item)))
        .map(
          (entry) => FoodEntry(
            id: entry.id,
            mealType: mealType,
            itemName: entry.itemName,
            calories: entry.calories,
            proteinGrams: entry.proteinGrams,
            carbsGrams: entry.carbsGrams,
            fatsGrams: entry.fatsGrams,
            fiberGrams: entry.fiberGrams,
            source: entry.source,
            servingLabel: entry.servingLabel,
            quantity: entry.quantity,
            notes: entry.notes,
          ),
        )
        .toList(growable: false);
    await _copyEntries(
      entries,
      label: '${preset['name'] ?? 'saved meal'}',
      mealTypeOverride: mealType,
      confirmTitle: 'Add "${preset['name'] ?? 'saved meal'}"?',
    );
  }

  Future<void> _deleteMealPreset(Map<String, dynamic> preset) async {
    final id = preset['id']?.toString();
    if (id == null || id.isEmpty || _presetBusy) return;
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete saved meal?'),
        content: Text(
          '"${preset['name'] ?? 'Saved meal'}" will be removed. Diary entries '
          'already logged from it stay untouched.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    setState(() => _presetBusy = true);
    try {
      await widget.api.deleteNutritionMealPreset(id);
      final next = _mealPresets
          .where((row) => row['id']?.toString() != id)
          .toList(growable: false);
      final vault = _vault;
      if (vault != null) await vault.saveJsonList(_presetsKey, next);
      if (!mounted) return;
      setState(() {
        _mealPresets = next;
        _presetBusy = false;
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _presetBusy = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }

  Future<void> _editEntry(FoodEntry entry) async {
    if (entry.foodItemId != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Catalogue entries keep their measured serving. Delete and re-log to change it.',
          ),
        ),
      );
      return;
    }
    final draft = await showModalBottomSheet<FoodEntry>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeVisual.canvasRaised,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) => _AddFoodSheet(
          api: widget.api,
          initial: entry,
          recentFoods: _historyEntries,
          frequentFoods: _historyEntries,
        ),
    );
    if (draft == null) return;
    final sync = widget.sync;
    final userId = widget.session?.userId;
    try {
      if (sync != null && userId != null) {
        final saved = await sync.updateFoodOfflineFirst(
          userId: userId,
          loggedDate: _dateKey,
          existingEntry: entry.toVaultJson(_dateKey),
          mealType: draft.mealType,
          itemName: draft.itemName,
          calories: draft.calories,
          proteinGrams: draft.proteinGrams,
          carbsGrams: draft.carbsGrams,
          fatsGrams: draft.fatsGrams,
        );
        final cached = (_vault?.loadFoodLogs(userId, _dateKey) ?? const [])
            .map(FoodEntry.fromJson)
            .toList(growable: false);
        if (!mounted) return;
        setState(() {
          _entries = cached;
          _pendingSyncCount = sync.pendingCount(userId);
        });
        if (saved['syncStatus'] == 'pending') {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Updated offline — will sync automatically when online.'),
            ),
          );
        }
      } else {
        await widget.api.updateFoodLog(
          entry.id,
          mealType: draft.mealType,
          itemName: draft.itemName,
          calories: draft.calories,
          proteinGrams: draft.proteinGrams,
          carbsGrams: draft.carbsGrams,
          fatsGrams: draft.fatsGrams,
          loggedDate: _dateKey,
        );
        await _load();
      }
    } on ApiException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }

  Future<void> _addEntry() async {
    final draft = await showModalBottomSheet<FoodEntry>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeVisual.canvasRaised,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) => _AddFoodSheet(
          api: widget.api,
          recentFoods: _historyEntries,
          frequentFoods: _historyEntries,
        ),
    );
    if (draft == null) return;
    final sync = widget.sync;
    final userId = widget.session?.userId;
    try {
      if (sync != null && userId != null) {
        final saved = await sync.logFoodOfflineFirst(
          userId: userId,
          loggedDate: _dateKey,
          mealType: draft.mealType,
          itemName: draft.itemName,
          calories: draft.calories,
          proteinGrams: draft.proteinGrams,
          carbsGrams: draft.carbsGrams,
          fatsGrams: draft.fatsGrams,
          fiberGrams: draft.fiberGrams,
          foodItemId: draft.foodItemId,
          servingId: draft.servingId,
          servingLabel: draft.servingLabel,
          quantity: draft.foodItemId != null ? draft.quantity : null,
          source: draft.source,
          notes: draft.notes,
        );
        final cached = (_vault?.loadFoodLogs(userId, _dateKey) ?? const [])
            .map(FoodEntry.fromJson)
            .toList(growable: false);
        if (!mounted) return;
        setState(() {
          _entries = cached;
          _pendingSyncCount = sync.pendingCount(userId);
        });
        if (saved['syncStatus'] == 'pending') {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Saved offline — will sync automatically when online.'),
            ),
          );
        }
      } else if (draft.foodItemId != null) {
        await widget.api.logNutritionFood(
          foodId: draft.foodItemId!,
          servingId: draft.servingId,
          quantity: draft.quantity,
          mealType: draft.mealType,
          itemName: draft.itemName,
          notes: draft.notes,
          loggedDate: _dateKey,
        );
        await _load();
      } else {
        await widget.api.logFood(
          mealType: draft.mealType,
          itemName: draft.itemName,
          calories: draft.calories,
          proteinGrams: draft.proteinGrams,
          carbsGrams: draft.carbsGrams,
          fatsGrams: draft.fatsGrams,
          fiberGrams: draft.fiberGrams,
          servingLabel: draft.servingLabel,
          source: draft.source,
          notes: draft.notes,
          loggedDate: _dateKey,
        );
        await _load();
      }
    } on ApiException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }

  bool _sharingDiary = false;

  Future<void> _shareDiary() async {
    if (_sharingDiary) return;
    final date = _dateKey;
    if (!_entries.any((entry) => entry.syncStatus == 'synced')) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Sync a food entry for this day first.')),
      );
      return;
    }
    setState(() => _sharingDiary = true);
    try {
      final coaches = await widget.api.fetchMemberCoaches();
      if (!mounted) return;
      if (coaches.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No active coach to share with.')),
        );
        return;
      }
      final coach = coaches.length == 1
          ? coaches.single
          : await showDialog<Map<String, dynamic>>(
              context: context,
              builder: (context) => SimpleDialog(
                title: const Text('Choose a coach'),
                children: [
                  for (final row in coaches)
                    SimpleDialogOption(
                      onPressed: () => Navigator.pop(context, row),
                      child: Text('${row['trainerName']} · ${row['gymName']}'),
                    ),
                ],
              ),
            );
      if (!mounted || coach == null) return;
      final confirmed = await confirmFoodSummaryShare(
        context,
        coachName: '${coach['trainerName']}',
        date: date,
      );
      if (!mounted || !confirmed) return;
      await widget.api.shareFoodSummary(
        receiverId: coach['trainerId'] as String,
        gymId: coach['gymId'] as String,
        loggedDate: date,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Summary shared in YOUCAN Connect.')),
      );
    } on ApiException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    } finally {
      if (mounted) setState(() => _sharingDiary = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final totals = NutritionTotals.from(_entries);
    final todayKey = _isoDate(DateTime.now());
    final repeatEntries = _entriesOn(_previousDateKey(_dateKey));
    return ForgeScaffold(
      title: 'Nutrition',
      subtitle: _pendingSyncCount > 0
          ? '$_dateKey · $_pendingSyncCount pending sync'
          : _dateKey,
      showBack: true,
      glow: ForgeVisual.moss,
      actions: [
        if (_vault case final vault? when widget.session?.userId.isNotEmpty == true)
          IconButton(
            tooltip: 'Grocery list',
            icon: const Icon(Icons.shopping_cart_outlined),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
              builder: (_) => GroceryListScreen(vault: vault, userId: widget.session!.userId),
            )),
          ),
        if (AppConfig.enablePhase2Workspaces &&
            widget.session?.role == UserRole.client)
          IconButton(
            tooltip: 'Share diary summary with coach',
            icon: const Icon(Icons.share_outlined),
            onPressed: _sharingDiary ? null : _shareDiary,
          ),
        ForgeIconButton(
          asset: ForgeAssets.iCalendar,
          tooltip: 'Change day',
          onTap: _pickDate,
        ),
      ],
      floatingActionButton: FloatingActionButton(
        onPressed: _addEntry,
        backgroundColor: ForgeVisual.lime,
        foregroundColor: ForgeVisual.onLime,
        child: const Icon(Icons.add, size: 26),
      ),
      body: RefreshIndicator(
        color: ForgeVisual.lime,
        backgroundColor: ForgeVisual.surface,
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(
            parent: BouncingScrollPhysics(),
          ),
          padding: const EdgeInsets.fromLTRB(
            ForgeVisual.pagePadding,
            4,
            ForgeVisual.pagePadding,
            120,
          ),
          children: [
            if (_error != null) ...[
              ForgeErrorNotice(message: _error!, onRetry: _load),
              const SizedBox(height: 14),
            ],
            if (_loading)
              const ForgeSkeleton(height: 210, radius: ForgeVisual.rXl)
            else
              NutritionSummary(
                totals: totals,
                calorieGoal: widget.calorieGoal ?? _serverCalorieGoal,
                targetProtein: (_target?['proteinGrams'] as num?)?.toInt() ?? 0,
                targetCarbs: (_target?['carbsGrams'] as num?)?.toInt() ?? 0,
                targetFats: (_target?['fatsGrams'] as num?)?.toInt() ?? 0,
                targetFiber: (_target?['fiberGrams'] as num?)?.toInt(),
              ),
            if (_target?['source'] == 'TRAINER') ...[
              const SizedBox(height: 12),
              _CoachTargetNotice(target: _target!),
            ],
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: ForgeGhostButton(
                    label: _target == null ? 'Set targets' : 'Edit targets',
                    onPressed: _openTargets,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: ForgeGhostButton(
                    label: _activePlan == null ? 'Diet plans' : 'View plan',
                    onPressed: _openPlans,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 18),
            _HydrationCard(
              totalMl: _waterMl,
              targetMl: (_target?['waterMl'] as num?)?.toInt() ?? 2500,
              busy: _waterBusy,
              onAdd: _logWater,
              onUndo: _waterHasPending || _waterItems.isEmpty
                  ? null
                  : _undoWater,
            ),
            if (_analytics != null) ...[
              const SizedBox(height: 24),
              _NutritionAnalytics(
                initialAnalytics: _analytics!,
                targetCalories: widget.calorieGoal ?? _serverCalorieGoal,
                api: widget.api,
                session: widget.session,
              ),
            ],
            if (_plans.isNotEmpty) ...[
              const SizedBox(height: 24),
              ForgeSectionHeader(
                'Nutrition plans',
                actionLabel: 'Browse',
                onAction: _openPlans,
              ),
              _PlanStrip(
                plans: _plans,
                activePlan: _activePlan,
                onOpen: (plan) => _openPlanDetail(plan),
              ),
            ],
            const SizedBox(height: 24),
            ForgeSectionHeader(
              'Diary',
              actionLabel: _entries.isEmpty ? null : '${_entries.length} entries',
            ),
            if (repeatEntries.isNotEmpty)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  key: const Key('nutrition-repeat-previous'),
                  onPressed: _copyBusy
                      ? null
                      : () => _copyEntries(
                            repeatEntries,
                            label: _dateKey == todayKey
                                ? 'yesterday'
                                : 'the previous day',
                          ),
                  icon: const Icon(
                    Icons.replay,
                    size: 17,
                    color: ForgeVisual.lime,
                  ),
                  label: Text(
                    '${_dateKey == todayKey ? 'Repeat yesterday' : 'Repeat previous day'}'
                    ' · ${repeatEntries.length} item'
                    '${repeatEntries.length == 1 ? '' : 's'}'
                    ' · ${NutritionTotals.from(repeatEntries).calories} kcal',
                    style: ForgeVisual.label.copyWith(
                      color: ForgeVisual.lime,
                      fontSize: 12,
                    ),
                  ),
                ),
              ),
            if (_mealPresets.isNotEmpty) ...[
              Padding(
                padding: const EdgeInsets.only(top: 8, bottom: 6),
                child: Row(
                  children: [
                    Text(
                      'Saved meals',
                      style: ForgeVisual.label.copyWith(
                        color: ForgeVisual.textSecondary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const Spacer(),
                    Text(
                      '${_mealPresets.length}',
                      style: ForgeVisual.label.copyWith(
                        color: ForgeVisual.textTertiary,
                      ),
                    ),
                  ],
                ),
              ),
              ..._mealPresets.map((preset) {
                final rawItems = preset['items'];
                final items = rawItems is List ? rawItems : const [];
                final kcal = items.whereType<Map>().fold<int>(
                      0,
                      (sum, item) =>
                          sum + ((item['calories'] as num?)?.toInt() ?? 0),
                    );
                final presetId = '${preset['id'] ?? ''}';
                return Container(
                  key: Key('nutrition-preset-$presetId'),
                  margin: const EdgeInsets.only(bottom: 6),
                  decoration: BoxDecoration(
                    color: ForgeVisual.canvasRaised,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: ForgeVisual.hairline),
                  ),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: _presetBusy
                        ? null
                        : () => _replayMealPreset(preset),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
                      child: Row(
                        children: [
                          const Icon(
                            Icons.bookmark,
                            size: 16,
                            color: ForgeVisual.lime,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${preset['name'] ?? 'Saved meal'}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: ForgeVisual.body.copyWith(
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                Text(
                                  '${preset['mealType'] ?? 'Meal'} · '
                                  '${items.length} item'
                                  '${items.length == 1 ? '' : 's'} · '
                                  '$kcal kcal',
                                  style: ForgeVisual.label.copyWith(
                                    color: ForgeVisual.textTertiary,
                                    fontSize: 11,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            key: Key('nutrition-preset-delete-$presetId'),
                            tooltip: 'Delete saved meal',
                            onPressed: _presetBusy
                                ? null
                                : () => _deleteMealPreset(preset),
                            color: ForgeVisual.textTertiary,
                            icon: const Icon(Icons.delete_outline, size: 18),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              }),
            ],
            if (!_loading && _entries.isEmpty)
              const ForgeEmptyState(
                title: 'Nothing logged yet',
                message:
                    'Meals you add appear here with their measured macros. '
                    'Nothing is filled in for you.',
                icon: ForgeAssets.iCalories,
              )
            else
              ..._mealGroups(totals),
            const SizedBox(height: 20),
             ForgeSectionHeader(
               'Recipes',
               actionLabel: 'New recipe',
               onAction: _createRecipe,
             ),
            if (!_loading && _recipes.isEmpty)
              const ForgeEmptyState(
                compact: true,
                title: 'No recipes available',
                message: 'The recipe catalogue is empty on this server.',
                icon: ForgeAssets.iRecipes,
              )
            else
              SizedBox(
                height: 168,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  physics: const BouncingScrollPhysics(),
                  itemCount: _recipes.length,
                  separatorBuilder: (_, _) => const SizedBox(width: 12),
                  itemBuilder: (context, index) => RecipeTile(
                    recipe: _recipes[index],
                    onTap: () => _openRecipe(_recipes[index]),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  List<Widget> _mealGroups(NutritionTotals totals) {
    const order = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];
    final buckets = <String, List<FoodEntry>>{};
    for (final entry in _entries) {
      final key = entry.mealType.trim().isEmpty ? 'Other' : entry.mealType;
      (buckets[key] ??= []).add(entry);
    }
    final keys = [
      ...order.where(buckets.containsKey),
      ...buckets.keys.where((key) => !order.contains(key)),
    ];
    final widgets = <Widget>[];
    for (final meal in keys) {
      final entries = buckets[meal]!;
      final mealTotals = NutritionTotals.from(entries);
      final previousMeal = _latestMealBefore(meal, _dateKey);
      widgets.add(
        Padding(
          padding: const EdgeInsets.only(top: 10, bottom: 4),
          child: Row(
            children: [
              Text(
                meal,
                style: ForgeVisual.label.copyWith(
                  color: ForgeVisual.textSecondary,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const Spacer(),
              Text(
                '${mealTotals.calories} kcal',
                style: ForgeVisual.label.copyWith(
                  color: ForgeVisual.textTertiary,
                ),
              ),
              if (previousMeal.isNotEmpty)
                IconButton(
                  key: Key('nutrition-copy-meal-$meal'),
                  tooltip: 'Copy previous $meal',
                  onPressed: _copyBusy
                      ? null
                      : () => _copyEntries(
                            previousMeal,
                            label: 'previous $meal',
                            mealTypeOverride: meal,
                          ),
                  color: ForgeVisual.textTertiary,
                  icon: const Icon(Icons.copy_all, size: 18),
                ),
              IconButton(
                key: Key('nutrition-save-meal-$meal'),
                tooltip: 'Save $meal as a meal',
                onPressed: _presetBusy
                    ? null
                    : () => _saveMealPreset(meal, entries),
                color: ForgeVisual.textTertiary,
                icon: const Icon(Icons.bookmark_add_outlined, size: 18),
              ),
            ],
          ),
        ),
      );
      for (final entry in entries) {
        widgets.add(
          FoodLogTile(
            entry: entry,
            onEdit: () => _editEntry(entry),
            onDelete: () => _delete(entry),
          ),
        );
      }
    }
    return widgets;
  }

  Future<void> _logWater(int amountMl, {String? intakeType, String? bottlePreset}) async {
    if (_waterBusy) return;
    setState(() => _waterBusy = true);
    final sync = widget.sync;
    final userId = widget.session?.userId;
    final vault = _vault;
    try {
      if (sync != null && userId != null) {
        final total = await sync.addWaterOfflineFirst(
          userId: userId,
          loggedDate: _dateKey,
          amountMl: amountMl,
          intakeType: intakeType,
          bottlePreset: bottlePreset,
        );
        if (!mounted) return;
        setState(() {
          _waterMl = total;
          _waterHasPending = true;
          _pendingSyncCount = sync.pendingCount(userId);
          _waterBusy = false;
        });
      } else {
        final item = await widget.api.logNutritionWater(
          amountMl: amountMl,
          loggedDate: _dateKey,
          intakeType: intakeType,
          bottlePreset: bottlePreset,
        );
        if (!mounted) return;
        setState(() {
          _waterMl += amountMl;
          _waterItems = [..._waterItems, item];
          _waterBusy = false;
        });
        if (vault != null && userId != null) {
          await vault.saveHydrationMl(userId, _dateKey, _waterMl);
        }
      }
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _waterBusy = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }

  Future<void> _undoWater() async {
    if (_waterBusy || _waterHasPending || _waterItems.isEmpty) return;
    final last = _waterItems.last;
    final id = last['id']?.toString();
    final amount = (last['amountMl'] as num?)?.toInt() ?? 0;
    if (id == null || id.isEmpty || amount <= 0) return;
    setState(() => _waterBusy = true);
    try {
      await widget.api.deleteNutritionWater(id);
      if (!mounted) return;
      final userId = widget.session?.userId;
      final vault = _vault;
      setState(() {
        _waterItems =
            _waterItems.where((row) => row['id']?.toString() != id).toList();
        _waterMl = (_waterMl - amount).clamp(0, 20000);
        _waterBusy = false;
      });
      if (vault != null && userId != null) {
        await vault.saveHydrationMl(userId, _dateKey, _waterMl);
      }
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _waterBusy = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }

  Future<void> _openTargets() async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeVisual.canvasRaised,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => _TargetsSheet(api: widget.api, target: _target),
    );
    if (saved == true) await _load();
  }

  Future<void> _openPlans() async {
    final assigned = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeVisual.canvasRaised,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => _PlansSheet(
        api: widget.api,
        plans: _plans,
        activePlan: _activePlan,
        vault: _vault,
        sync: widget.sync,
        dateKey: _dateKey,
        session: widget.session,
      ),
    );
    if (assigned == true) await _load();
  }

  Future<void> _openPlanDetail(Map<String, dynamic> plan) async {
    final assigned = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeVisual.canvasRaised,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => _PlanDetailSheet(
        api: widget.api,
        plan: plan,
        vault: _vault,
        sync: widget.sync,
        dateKey: _dateKey,
        session: widget.session,
      ),
    );
    if (assigned == true) await _load();
  }

  Future<void> _createRecipe() async {
    final created = await Navigator.of(context).push<Map<String, dynamic>>(
      MaterialPageRoute(builder: (_) => IngredientReviewScreen.recipe(api: widget.api)),
    );
    if (!mounted || created == null) return;
    final recipe = RecipeEntry.fromJson(created);
    setState(() => _recipes = [recipe, ..._recipes.where((row) => row.id != recipe.id)]);
    await _openRecipe(recipe);
  }

  Future<void> _openRecipe(RecipeEntry recipe) async {
    final logged = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeVisual.canvasRaised,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => _RecipeDetailSheet(
        api: widget.api,
        recipe: recipe,
        vault: _vault,
        sync: widget.sync,
        dateKey: _dateKey,
        session: widget.session,
      ),
    );
    if (logged == true) await _load();
  }

  Future<void> _pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(2020),
      lastDate: DateTime.now().add(const Duration(days: 1)),
      builder: (context, child) => Theme(
        data: Theme.of(context).copyWith(
          colorScheme: const ColorScheme.dark(
            primary: ForgeVisual.lime,
            surface: ForgeVisual.surface,
          ),
        ),
        child: child!,
      ),
    );
    if (picked == null || !mounted) return;
    setState(() => _date = picked);
    await _load();
  }
}

/// Bottom sheet that collects a real entry. It posts exactly what the user
/// types; no defaults are invented for calories or macros.
class _AddFoodSheet extends StatefulWidget {
  const _AddFoodSheet({
    required this.api,
    this.initial,
    this.recentFoods = const [],
    this.frequentFoods = const [],
  });

  final ForgeApiClient api;
  final FoodEntry? initial;
  final List<FoodEntry> recentFoods;
  final List<FoodEntry> frequentFoods;

  @override
  State<_AddFoodSheet> createState() => _AddFoodSheetState();
}

class _AddFoodSheetState extends State<_AddFoodSheet> {
  final _name = TextEditingController();
  final _calories = TextEditingController();
  final _protein = TextEditingController();
  final _carbs = TextEditingController();
  final _fats = TextEditingController();
  final _barcode = TextEditingController();
  final _servingDescription = TextEditingController();
  String _meal = 'Breakfast';
  String? _manualSource;
  String? _reviewNote;
  FoodEntry? _snapshot;
  bool _captureBusy = false;
  String? _captureError;
  String? _error;
  final _search = TextEditingController();
  final _customName = TextEditingController();
  final _customCategory = TextEditingController(text: 'Custom');
  final _customKcal = TextEditingController();
  final _customProtein = TextEditingController();
  final _customCarbs = TextEditingController();
  final _customFats = TextEditingController();
  final _customFiber = TextEditingController();
  final _customServingGrams = TextEditingController(text: '100');
  List<Map<String, dynamic>> _results = const [];
  List<Map<String, dynamic>> _favorites = const [];
  List<Map<String, dynamic>> _categories = const [];
  final Set<String> _favoriteIds = <String>{};
  Map<String, dynamic>? _selectedFood;
  List<FoodEntry> _recentFoods = const [];
  List<FoodEntry> _frequentFoods = const [];
  String? _servingId;
  double _quantity = 1;
  bool _catalogBusy = false;
  bool _customOpen = false;
  String? _catalogError;
  int _mode = 0; // 0 = catalogue, 1 = manual
  String? _category;
  Timer? _searchDebounce;
  int _searchGeneration = 0;

  static const _meals = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

  @override
  void initState() {
    super.initState();
    final initial = widget.initial;
    if (initial != null) {
      _mode = 1;
      _manualSource = initial.source;
      _servingDescription.text = initial.servingLabel ?? '';
      _name.text = initial.itemName;
      _calories.text = '${initial.calories}';
      _protein.text = '${initial.proteinGrams}';
      _carbs.text = '${initial.carbsGrams}';
      _fats.text = '${initial.fatsGrams}';
      if (_meals.contains(initial.mealType)) {
        _meal = initial.mealType;
      }
    }
    _loadFavorites();
    _loadCategories();
    _computeRecentAndFrequent();
    _searchFoods('');
  }

  void _computeRecentAndFrequent() {
    // Recent foods: last 10 unique foods logged (most recent first)
    String key(FoodEntry entry) =>
        entry.foodItemId ?? entry.itemName.trim().toLowerCase();
    final seen = <String>{};
    _recentFoods = widget.recentFoods
        .where((entry) => seen.add(key(entry)))
        .take(10)
        .toList(growable: false);

    final groups = <String, List<FoodEntry>>{};
    for (final entry in widget.frequentFoods) {
      groups.putIfAbsent(key(entry), () => []).add(entry);
    }
    final ranked = groups.values.toList()
      ..sort((a, b) => b.length.compareTo(a.length));
    _frequentFoods = ranked.take(10).map((group) => group.first).toList();
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _name.dispose();
    _calories.dispose();
    _protein.dispose();
    _carbs.dispose();
    _fats.dispose();
    _barcode.dispose();
    _servingDescription.dispose();
    _search.dispose();
    _customName.dispose();
    _customCategory.dispose();
    _customKcal.dispose();
    _customProtein.dispose();
    _customCarbs.dispose();
    _customFats.dispose();
    _customFiber.dispose();
    _customServingGrams.dispose();
    super.dispose();
  }

  Future<void> _loadFavorites() async {
    try {
      final rows = await widget.api.fetchNutritionFavorites();
      if (!mounted) return;
      setState(() {
        _favorites = rows;
        _favoriteIds
          ..clear()
          ..addAll(rows.map((row) => '${row['foodId']}'));
      });
    } catch (_) {
      // The catalogue still works without favourites.
    }
  }

  Future<void> _loadCategories() async {
    try {
      final rows = await widget.api.fetchNutritionCategories();
      if (!mounted) return;
      setState(() => _categories = rows);
    } catch (_) {
      // Filters are optional; search still works without them.
    }
  }

  void _onSearchChanged(String value) {
    _searchDebounce?.cancel();
    _searchDebounce = Timer(
      const Duration(milliseconds: 350),
      () => _searchFoods(value),
    );
  }

  Future<void> _searchFoods(String query) async {
    final generation = ++_searchGeneration;
    setState(() {
      _catalogBusy = true;
      _catalogError = null;
    });
    try {
      final res = await widget.api.searchNutritionFoods(
        query: query,
        category: _category,
        limit: 24,
      );
      final items = (res['items'] as List? ?? const [])
          .whereType<Map>()
          .map((row) => Map<String, dynamic>.from(row))
          .toList(growable: false);
      if (!mounted || generation != _searchGeneration) return;
      setState(() {
        _results = items;
        _catalogBusy = false;
      });
    } catch (error) {
      if (!mounted || generation != _searchGeneration) return;
      setState(() {
        _catalogBusy = false;
        _catalogError = error is ApiException
            ? error.message
            : 'Catalogue search is unavailable. Enter the meal manually.';
      });
    }
  }

  void _selectCategory(String? category) {
    setState(() => _category = category);
    _searchFoods(_search.text);
  }

  Future<void> _toggleFavorite(Map<String, dynamic> food) async {
    final id = '${food['id']}';
    final favorite = !_favoriteIds.contains(id);
    try {
      await widget.api.setNutritionFavorite(id, favorite);
      if (!mounted) return;
      setState(() {
        if (favorite) {
          _favoriteIds.add(id);
        } else {
          _favoriteIds.remove(id);
        }
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _error = error.message);
    }
  }

  String _provenanceLabel(Object? source) {
    switch ('$source') {
      case 'USDA_FDC':
        return 'USDA FoodData Central';
      case 'IFCT':
        return 'IFCT India';
      case 'CALCULATED_RECIPE':
        return 'Curated recipe (calculated)';
      case 'MANUFACTURER':
        return 'Manufacturer label';
      case 'USER_ENTERED':
        return 'Your entry';
      case 'AI_ESTIMATED':
        return 'AI estimate — verify';
      case 'AI_LABEL_SCAN':
        return 'AI label scan — verify';
      case 'OPEN_FOOD_FACTS':
        return 'Open Food Facts';
      default:
        return source == null ? 'Catalogue' : '$source';
    }
  }

  Map<String, dynamic>? _servingFor(Map<String, dynamic> food) {
    final servings = (food['servings'] as List? ?? const [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList();
    if (servings.isEmpty) return null;
    for (final serving in servings) {
      if (serving['id']?.toString() == _servingId) return serving;
    }
    if (food['defaultServing'] is Map) {
      return Map<String, dynamic>.from(food['defaultServing'] as Map);
    }
    return servings.first;
  }

  ({
    String label,
    double grams,
    int calories,
    int proteinGrams,
    int carbsGrams,
    int fatsGrams,
    int? fiberGrams,
  }) _previewFor(Map<String, dynamic> food) {
    final serving = _servingFor(food);
    final grams = (serving?['gramsEquivalent'] as num?)?.toDouble() ?? 100;
    final factor = grams * _quantity / 100;
    int scaled(Object? per100) =>
        (((per100 as num?)?.toDouble() ?? 0) * factor).round();
    final fiber = food['fiberPer100'] == null
        ? null
        : scaled(food['fiberPer100']);
    return (
      label: '${serving?['label'] ?? '100 g'}',
      grams: grams * _quantity,
      calories: scaled(food['caloriesPer100']),
      proteinGrams: scaled(food['proteinPer100']),
      carbsGrams: scaled(food['carbsPer100']),
      fatsGrams: scaled(food['fatsPer100']),
      fiberGrams: fiber,
    );
  }

  void _selectFood(Map<String, dynamic> food) {
    final servings = (food['servings'] as List? ?? const [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList();
    final defaultServing = food['defaultServing'] is Map
        ? Map<String, dynamic>.from(food['defaultServing'] as Map)
        : (servings.isNotEmpty ? servings.first : null);
    setState(() {
      _selectedFood = food;
      _servingId = defaultServing?['id']?.toString();
      _quantity = 1;
      _error = null;
      _catalogError = null;
    });
  }

  Future<void> _selectRecentFood(FoodEntry entry) async {
    if (entry.foodItemId == null || entry.foodItemId!.isEmpty) {
      // For manual entries, just apply as preset
      _applyPresetFromEntry(entry);
      return;
    }
    // For catalogue foods, re-read the live serving so macros stay current.
    setState(() {
      _catalogBusy = true;
      _catalogError = null;
    });
    try {
      final res = await widget.api.searchNutritionFoods(
        query: entry.itemName,
        limit: 5,
      );
      final items = (res['items'] as List? ?? const [])
          .whereType<Map>()
          .map((row) => Map<String, dynamic>.from(row))
          .toList(growable: false);
      Map<String, dynamic>? match;
      for (final food in items) {
        if (food['id']?.toString() == entry.foodItemId) {
          match = food;
          break;
        }
      }
      if (match == null) {
        // The id is gone (deleted/merged). Only accept an exact name match;
        // never quietly log a different food from the search results.
        final wanted = entry.itemName.trim().toLowerCase();
        for (final food in items) {
          final name = (food['name']?.toString() ?? '').trim().toLowerCase();
          if (name.isNotEmpty && name == wanted) {
            match = food;
            break;
          }
        }
      }
      if (!mounted) return;
      if (match == null) {
        setState(() => _catalogBusy = false);
        _applyPresetFromEntry(entry, provenanceLabel: 'Saved log values');
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              '“${entry.itemName}” is no longer in the catalogue. '
              'Using the values you logged before — adjust them if needed.',
            ),
          ),
        );
        return;
      }
      setState(() {
        _catalogBusy = false;
        _selectedFood = match;
        _servingId = entry.servingId;
        _quantity = entry.quantity;
        _error = null;
        _catalogError = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _catalogBusy = false);
      _applyPresetFromEntry(entry, provenanceLabel: 'Saved log values');
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Could not reach the catalogue. Using the values you logged for '
            '“${entry.itemName}” — they stay editable before saving.',
          ),
        ),
      );
    }
  }

  void _applyPresetFromEntry(FoodEntry entry, {String? provenanceLabel}) {
    setState(() {
      _mode = 1;
      _selectedFood = null;
      _name.text = entry.itemName;
      _calories.text = '${entry.calories}';
      _protein.text = '${entry.proteinGrams}';
      _carbs.text = '${entry.carbsGrams}';
      _fats.text = '${entry.fatsGrams}';
      _servingDescription.text = entry.servingLabel ?? '';
      _manualSource = entry.source;
      _snapshot = entry;
      _reviewNote = provenanceLabel;
      _error = null;
    });
  }

  void _changeQuantity(double delta) {
    setState(
      () => _quantity = (_quantity + delta).clamp(0.25, 20.0).toDouble(),
    );
  }

  Future<void> _saveCustomFood() async {
    final name = _customName.text.trim();
    final kcal = double.tryParse(_customKcal.text.trim());
    final protein = double.tryParse(_customProtein.text.trim());
    final carbs = double.tryParse(_customCarbs.text.trim());
    final fats = double.tryParse(_customFats.text.trim());
    final grams = double.tryParse(_customServingGrams.text.trim()) ?? 100;
    if (name.length < 2) {
      setState(() => _catalogError = 'Give the food a real name.');
      return;
    }
    if (kcal == null || protein == null || carbs == null || fats == null) {
      setState(() => _catalogError =
          'Enter the label values per 100 g. Missing values are not assumed to be zero.');
      return;
    }
    if ([kcal, protein, carbs, fats].any((value) => value < 0 || value > 1000) ||
        grams <= 0 ||
        grams > 5000) {
      setState(() => _catalogError = 'Check the values and the serving weight.');
      return;
    }
    setState(() {
      _catalogBusy = true;
      _catalogError = null;
    });
    try {
      final created = await widget.api.createNutritionFood(
        name: name,
        category: _customCategory.text.trim().isEmpty
            ? 'Custom'
            : _customCategory.text.trim(),
        caloriesPer100: kcal,
        proteinPer100: protein,
        carbsPer100: carbs,
        fatsPer100: fats,
        fiberPer100: double.tryParse(_customFiber.text.trim()),
        servings: [
          {
            'label': grams == 100 ? '100 g' : '${grams.round()} g serving',
            'unit': 'gram',
            'quantity': 1,
            'gramsEquivalent': grams,
            'isDefault': true,
          },
        ],
      );
      if (!mounted) return;
      setState(() {
        _catalogBusy = false;
        _customOpen = false;
        _results = [created, ..._results];
      });
      _selectFood(created);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Custom food saved with your own label values.'),
        ),
      );
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _catalogBusy = false;
        _catalogError = error.message;
      });
    }
  }

  Future<void> _scanBarcode() async {
    final code = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const BarcodeScannerScreen()),
    );
    if (code == null || !mounted) return;
    _barcode.text = code;
    await _lookupBarcode();
  }

  Future<void> _lookupBarcode() async {
    final code = _barcode.text.trim();
    if (!RegExp(r'^\d{8,14}$').hasMatch(code)) {
      setState(
        () => _captureError = 'Enter the 8–14 digits printed on the barcode.',
      );
      return;
    }
    await _runCapture(() async {
      final result = await widget.api.lookupBarcode(code);
      if (result['found'] != true) {
        throw const FormatException(
          'Open Food Facts has no result for this barcode. Try the label scan '
          'or enter the values manually.',
        );
      }
      if (!mounted) return;
      _showCaptureResult(result, source: 'OPEN_FOOD_FACTS');
    });
  }

  Future<void> _captureImage({required bool isLabel}) async {
    final source = await showDialog<ImageSource>(
      context: context,
      builder: (context) => SimpleDialog(
        title: Text(isLabel ? 'Scan a nutrition label' : 'Estimate from a photo'),
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 0, 24, 8),
            child: Text(
              'You can preview the image before sending it to Gemini. '
              '${isLabel ? 'Include the serving size and nutrition facts.' : 'Show the full portion you ate.'} '
              'Review the values before saving.',
            ),
          ),
          SimpleDialogOption(
            onPressed: () => Navigator.pop(context, ImageSource.camera),
            child: const Text('Take photo'),
          ),
          SimpleDialogOption(
            onPressed: () => Navigator.pop(context, ImageSource.gallery),
            child: const Text('Choose from gallery'),
          ),
        ],
      ),
    );
    if (source == null || !mounted) return;
    await _runCapture(() async {
      final image = await ImagePicker().pickImage(
        source: source,
        maxWidth: 2000,
        maxHeight: 2000,
        imageQuality: 85,
        requestFullMetadata: false,
      );
      if (image == null || !mounted) return;
      if (await image.length() > 4500000) {
        throw const FormatException('Choose an image smaller than 4.5 MB.');
      }
      final bytes = await image.readAsBytes();
      final mimeType = lookupMimeType('', headerBytes: bytes);
      if (mimeType == null ||
          !const {'image/jpeg', 'image/png', 'image/webp'}.contains(mimeType)) {
        throw const FormatException('Choose a JPEG, PNG, or WebP image.');
      }
      if (!mounted) return;
      final approved = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Review photo'),
          scrollable: true,
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Image.memory(bytes, height: 220, fit: BoxFit.contain, semanticLabel: 'Selected meal or label photo'),
              const SizedBox(height: 12),
              const Text('Send this photo to Gemini for nutrition analysis? Crop out or avoid including private information.'),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Analyze photo')),
          ],
        ),
      );
      if (approved != true || !mounted) return;
      final result = await widget.api.scanNutritionImage(
        isLabel: isLabel,
        mimeType: mimeType,
        imageBase64: base64Encode(bytes),
      );
      if (!mounted) return;
      _showCaptureResult(
        result,
        source: isLabel ? 'AI_LABEL_SCAN' : 'AI_ESTIMATED',
      );
    });
  }

  Future<void> _describeMeal() async {
    var description = '';
    final text = await showDialog<String>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Describe your meal'),
          scrollable: true,
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'Include portions and how the food was prepared. '
                'Your description is sent to Gemini for an editable estimate.',
              ),
              TextField(
                key: const Key('nutrition-meal-description'),
                maxLines: 3,
                maxLength: 500,
                decoration: const InputDecoration(
                  labelText: 'What did you eat?',
                  hintText: '2 idlis, 1 cup sambar, 1 tbsp chutney',
                ),
                onChanged: (value) =>
                    setDialogState(() => description = value.trim()),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: description.length < 3
                  ? null
                  : () => Navigator.pop(context, description),
              child: const Text('Get estimate'),
            ),
          ],
        ),
      ),
    );
    if (text == null || !mounted) return;
    await _runCapture(() async {
      final result = await widget.api.estimateTextMeal(description: text);
      if (!mounted) return;
      _showCaptureResult(result, source: 'AI_ESTIMATED');
    });
  }

  Future<void> _runCapture(Future<void> Function() capture) async {
    if (_captureBusy) return;
    setState(() {
      _captureBusy = true;
      _error = null;
      _captureError = null;
    });
    try {
      await capture();
    } catch (error) {
      if (mounted) {
        setState(() {
          _captureError = switch (error) {
            ApiException(:final statusCode) when statusCode == 503 =>
              'This lookup or estimate is unavailable right now. '
                  'You can enter the values manually or try again later.',
            ApiException(:final message) => message,
            FormatException(:final message) => message,
            PlatformException(:final code) when
                code.contains('access') || code.contains('permission') =>
              'Photo access was denied. Check your device settings or enter '
                  'nutrition values manually.',
            _ => 'Could not complete capture. Try again or enter values manually.',
          };
        });
      }
    } finally {
      if (mounted) setState(() => _captureBusy = false);
    }
  }

  void _showCaptureResult(Map<String, dynamic> result, {required String source}) {
    String value(String key) {
      final number = result[key];
      return number is num && number.isFinite && number >= 0
          ? '${number.round()}'
          : '';
    }

    final notes = result['notes'];
    final confidence = result['confidence'];
    setState(() {
      _mode = 1;
      _selectedFood = null;
      _snapshot = null;
      _manualSource = source;
      _name.text = result['itemName'] as String? ?? '';
      _servingDescription.text = result['servingDescription'] as String? ?? '';
      _calories.text = value('calories');
      _protein.text = value('proteinGrams');
      _carbs.text = value('carbsGrams');
      _fats.text = value('fatsGrams');
      _reviewNote = [
        'Check the portion and nutrition values, and fill in any blanks.',
        if (confidence is String) 'Confidence: ${confidence.toLowerCase()}.',
        if (notes is String && notes.isNotEmpty) notes,
      ].join(' ');
    });
  }

  void _submit() {
    if (_captureBusy) return;
    final food = _selectedFood;
    if (_mode == 0 && food == null) {
      setState(
        () => _error =
            'Choose a food from the catalogue, or switch to Manual entry.',
      );
      return;
    }
    if (_mode == 0 && food != null) {
      final preview = _previewFor(food);
      final quantityLabel = _quantity == _quantity.roundToDouble()
          ? _quantity.round().toString()
          : _quantity.toStringAsFixed(2);
      final servingLabel = _quantity == 1
          ? preview.label
          : '$quantityLabel × ${preview.label}';
      Navigator.of(context).pop(
        FoodEntry(
          id: '',
          mealType: _meal,
          itemName: '${food['name'] ?? 'Catalogue food'}',
          calories: preview.calories,
          proteinGrams: preview.proteinGrams,
          carbsGrams: preview.carbsGrams,
          fatsGrams: preview.fatsGrams,
          fiberGrams: preview.fiberGrams,
          source: '${food['source'] ?? 'CATALOGUE'}',
          foodItemId: '${food['id']}',
          servingId: _servingFor(food)?['id']?.toString(),
          servingLabel: servingLabel,
          quantity: _quantity,
        ),
      );
      return;
    }

    final name = _name.text.trim();
    final calories = int.tryParse(_calories.text.trim());
    final protein = int.tryParse(_protein.text.trim());
    final carbs = int.tryParse(_carbs.text.trim());
    final fats = int.tryParse(_fats.text.trim());
    if (name.isEmpty || name.length > 160) {
      setState(() => _error = 'Enter a food name up to 160 characters.');
      return;
    }
    if (calories == null || calories < 0 || calories > 20000) {
      setState(() => _error = 'Enter calories between 0 and 20000.');
      return;
    }
    if (protein == null ||
        carbs == null ||
        fats == null ||
        protein < 0 ||
        carbs < 0 ||
        fats < 0 ||
        protein > 2000 ||
        carbs > 2000 ||
        fats > 2000) {
      setState(
        () => _error =
            'Enter protein, carbohydrate and fat too. The app does not assume '
            'missing values are zero.',
      );
      return;
    }

    Navigator.of(context).pop(
      FoodEntry(
        id: '',
        mealType: _meal,
        itemName: name,
        calories: calories,
        proteinGrams: protein,
        carbsGrams: carbs,
        fatsGrams: fats,
        fiberGrams: _snapshot?.fiberGrams,
        source: _manualSource ?? 'USER_ENTERED',
        servingLabel: _servingDescription.text.trim().isEmpty
            ? null
            : _servingDescription.text.trim(),
        notes: _snapshot?.notes,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final insets = MediaQuery.of(context).viewInsets.bottom;
    final source = _mode == 0
        ? _provenanceLabel(_selectedFood?['source'])
        : _provenanceLabel(_manualSource ?? 'USER_ENTERED');
    return Padding(
      padding: EdgeInsets.fromLTRB(
        20,
        20,
        20,
        20 + insets + MediaQuery.of(context).viewPadding.bottom,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    widget.initial != null ? 'Edit meal' : 'Log a meal',
                    style: ForgeVisual.headline,
                  ),
                ),
                IconButton(
                  tooltip: 'Close',
                  onPressed: () => Navigator.of(context).maybePop(),
                  icon: const ForgeIcon(
                    ForgeAssets.iClose,
                    size: 18,
                    color: ForgeVisual.textTertiary,
                  ),
                ),
              ],
            ),
            Text(
              'Source: $source',
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textTertiary,
                fontSize: 11,
              ),
            ),
            const SizedBox(height: 12),
            if (widget.initial == null) ...[
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  ForgeFilterChip(
                    'Catalogue',
                    selected: _mode == 0,
                    onTap: () {
                      if (!_captureBusy) setState(() => _mode = 0);
                    },
                  ),
                  ForgeFilterChip(
                    'Manual entry',
                    selected: _mode == 1,
                    onTap: () {
                      if (!_captureBusy) setState(() => _mode = 1);
                    },
                  ),
                ],
              ),
              const SizedBox(height: 12),
            ],
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final meal in _meals)
                  ForgeFilterChip(
                    meal,
                    selected: _meal == meal,
                    onTap: () => setState(() => _meal = meal),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            if (_mode == 0) ...[
              TextField(
                key: const Key('nutrition-search'),
                controller: _search,
                onChanged: _onSearchChanged,
                style: ForgeVisual.body,
                textInputAction: TextInputAction.search,
                decoration: InputDecoration(
                  hintText: 'Search foods, dishes and brands',
                  hintStyle: ForgeVisual.bodyMuted.copyWith(
                    color: ForgeVisual.textTertiary,
                  ),
                  prefixIcon: const Padding(
                    padding: EdgeInsets.all(13),
                    child: ForgeIcon(
                      ForgeAssets.iSearch,
                      size: 18,
                      color: ForgeVisual.textTertiary,
                    ),
                  ),
                  filled: true,
                  fillColor: ForgeVisual.surface,
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 14,
                  ),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(ForgeVisual.rMd),
                    borderSide: BorderSide.none,
                  ),
                ),
              ),
              const SizedBox(height: 10),
              if (_favoriteFoods.isNotEmpty) ...[
                SizedBox(
                  height: 34,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: _favoriteFoods.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 8),
                    itemBuilder: (_, index) {
                      final food = _favoriteFoods[index];
                      return ForgeFilterChip(
                        '${food['name'] ?? 'Saved food'}',
                        selected: _selectedFood?['id'] == food['id'],
                        onTap: () => _selectFood(food),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 8),
              ],
              if (_categories.isNotEmpty) ...[
                SizedBox(
                  height: 34,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: _categories.length + 1,
                    separatorBuilder: (_, _) => const SizedBox(width: 8),
                    itemBuilder: (_, index) {
                      if (index == 0) {
                        return ForgeFilterChip(
                          'All',
                          selected: _category == null,
                          onTap: () => _selectCategory(null),
                        );
                      }
                      final category =
                          '${_categories[index - 1]['category'] ?? 'Food'}';
                      return ForgeFilterChip(
                        category,
                        selected: _category == category,
                        onTap: () => _selectCategory(category),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 8),
              ],
              if (_recentFoods.isNotEmpty) ...[
                Text('Recent', style: ForgeVisual.label.copyWith(color: ForgeVisual.textSecondary, fontSize: 11)),
                const SizedBox(height: 6),
                SizedBox(
                  height: 34,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: _recentFoods.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 8),
                    itemBuilder: (_, index) {
                      final food = _recentFoods[index];
                      return ForgeFilterChip(
                        food.itemName,
                        selected: food.foodItemId != null &&
                            _selectedFood?['id'] == food.foodItemId,
                        onTap: () => _selectRecentFood(food),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 8),
              ],
              if (_frequentFoods.isNotEmpty) ...[
                Text('Frequent', style: ForgeVisual.label.copyWith(color: ForgeVisual.textSecondary, fontSize: 11)),
                const SizedBox(height: 6),
                SizedBox(
                  height: 34,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: _frequentFoods.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 8),
                    itemBuilder: (_, index) {
                      final food = _frequentFoods[index];
                      return ForgeFilterChip(
                        food.itemName,
                        selected: food.foodItemId != null &&
                            _selectedFood?['id'] == food.foodItemId,
                        onTap: () => _selectRecentFood(food),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 8),
              ],
              if (_selectedFood != null) ...[
                _selectedFoodCard(_selectedFood!),
                const SizedBox(height: 8),
              ] else if (_catalogBusy)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 18),
                  child: Center(
                    child: SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  ),
                )
              else if (_catalogError != null)
                Text(
                  _catalogError!,
                  style: ForgeVisual.label.copyWith(
                    color: ForgeVisual.rose,
                    fontSize: 12,
                  ),
                )
              else if (_results.isEmpty)
                Text(
                  'No catalogue matches. Try another word, or add a custom food '
                  'with its own label values.',
                  style: ForgeVisual.bodyMuted.copyWith(fontSize: 12.5),
                )
              else ...[
                for (final food in _results.take(8)) _catalogueRow(food),
                if (_results.length > 8)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      'Showing 8 of ${_results.length} matches. Refine the search.',
                      style: ForgeVisual.label.copyWith(
                        color: ForgeVisual.textTertiary,
                        fontSize: 11.5,
                      ),
                    ),
                  ),
              ],
              const SizedBox(height: 6),
              TextButton.icon(
                key: const Key('nutrition-custom-toggle'),
                onPressed: () => setState(() => _customOpen = !_customOpen),
                icon: Icon(
                  _customOpen ? Icons.expand_less : Icons.add,
                  size: 18,
                  color: ForgeVisual.lime,
                ),
                label: Text(
                  _customOpen ? 'Close custom food' : 'Add a custom food',
                  style: ForgeVisual.label.copyWith(color: ForgeVisual.lime),
                ),
              ),
              if (_customOpen) _customFoodForm(),
            ] else ...[
              if (widget.initial == null) ...[
                Wrap(
                  spacing: 8,
                  children: [
                    OutlinedButton(
                      onPressed: _captureBusy ? null : _scanBarcode,
                      child: const Text('Scan barcode'),
                    ),
                    OutlinedButton(
                      onPressed: _captureBusy
                          ? null
                          : () => _captureImage(isLabel: true),
                      child: const Text('Scan label'),
                    ),
                    OutlinedButton(
                      onPressed: _captureBusy
                          ? null
                          : () => _captureImage(isLabel: false),
                      child: const Text('Meal photo'),
                    ),
                    OutlinedButton(
                      onPressed: _captureBusy ? null : _describeMeal,
                      child: const Text('Describe meal'),
                    ),
                  ],
                ),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _barcode,
                        enabled: !_captureBusy,
                        keyboardType: TextInputType.number,
                        inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                        maxLength: 14,
                        decoration: const InputDecoration(
                          labelText: 'Barcode (optional)',
                          counterText: '',
                        ),
                        onSubmitted: (_) => _lookupBarcode(),
                      ),
                    ),
                    const SizedBox(width: 8),
                    FilledButton(
                      onPressed: _captureBusy ? null : _lookupBarcode,
                      child: const Text('Lookup'),
                    ),
                  ],
                ),
                if (_captureBusy)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 12),
                    child: LinearProgressIndicator(semanticsLabel: 'Reading food details'),
                  ),
                if (_captureError != null)
                  Text(
                    _captureError!,
                    style: ForgeVisual.label.copyWith(color: ForgeVisual.rose),
                  ),
                if (_reviewNote != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(_reviewNote!, style: ForgeVisual.bodyMuted),
                  ),
              ],
              const SizedBox(height: 12),
              _SheetField(
                controller: _name,
                label: 'What did you eat?',
                enabled: !_captureBusy,
              ),
              if (_manualSource != null && widget.initial == null) ...[
                const SizedBox(height: 12),
                TextField(
                  controller: _servingDescription,
                  enabled: !_captureBusy,
                  maxLength: 120,
                  decoration: const InputDecoration(
                    labelText: 'Portion these values cover',
                    counterText: '',
                  ),
                ),
              ],
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: _SheetField(
                      controller: _calories,
                      label: 'Calories',
                      numeric: true,
                      enabled: !_captureBusy,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _SheetField(
                      controller: _protein,
                      label: 'Protein g',
                      numeric: true,
                      enabled: !_captureBusy,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: _SheetField(
                      controller: _carbs,
                      label: 'Carbs g',
                      numeric: true,
                      enabled: !_captureBusy,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _SheetField(
                      controller: _fats,
                      label: 'Fat g',
                      numeric: true,
                      enabled: !_captureBusy,
                    ),
                  ),
                ],
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(
                _error!,
                style: ForgeVisual.label.copyWith(color: ForgeVisual.rose),
              ),
            ],
            const SizedBox(height: 20),
            ForgePrimaryButton(
              label: 'Save entry',
              onPressed: _captureBusy ? null : _submit,
            ),
          ],
        ),
      ),
    );
  }

  List<Map<String, dynamic>> get _favoriteFoods => _favorites
      .map((row) => row['food'] is Map
          ? Map<String, dynamic>.from(row['food'] as Map)
          : null)
      .whereType<Map<String, dynamic>>()
      .toList(growable: false);

  Widget _catalogueRow(Map<String, dynamic> food) {
    final id = '${food['id']}';
    final serving = food['defaultServing'] is Map
        ? Map<String, dynamic>.from(food['defaultServing'] as Map)
        : null;
    final perServing = food['perDefaultServing'] is Map
        ? Map<String, dynamic>.from(food['perDefaultServing'] as Map)
        : null;
    final kcal = (perServing?['calories'] as num?)?.round() ??
        (food['caloriesPer100'] as num?)?.round() ??
        0;
    final servingLabel = serving?['label']?.toString() ?? '100 g';
    final favorite = _favoriteIds.contains(id);
    return InkWell(
      key: Key('nutrition-food-$id'),
      onTap: () => _selectFood(food),
      borderRadius: BorderRadius.circular(ForgeVisual.rMd),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 9, horizontal: 4),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    '${food['name'] ?? 'Food'}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: ForgeVisual.body.copyWith(
                      fontWeight: FontWeight.w600,
                      fontSize: 14,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '${_provenanceLabel(food['source'])} · $servingLabel',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: ForgeVisual.label.copyWith(
                      color: ForgeVisual.textTertiary,
                      fontSize: 11,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Text(
              '$kcal kcal',
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textSecondary,
                fontWeight: FontWeight.w600,
              ),
            ),
            IconButton(
              key: Key('nutrition-favorite-$id'),
              tooltip: favorite ? 'Remove from favourites' : 'Save to favourites',
              onPressed: () => _toggleFavorite(food),
              visualDensity: VisualDensity.compact,
              icon: Icon(
                favorite ? Icons.star_rounded : Icons.star_border_rounded,
                size: 18,
                color: favorite
                    ? ForgeVisual.mossAccent
                    : ForgeVisual.textTertiary,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _selectedFoodCard(Map<String, dynamic> food) {
    final preview = _previewFor(food);
    final servings = (food['servings'] as List? ?? const [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: false);
    final quantityLabel = _quantity == _quantity.roundToDouble()
        ? _quantity.round().toString()
        : _quantity.toStringAsFixed(2);
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 10, 8, 14),
      decoration: BoxDecoration(
        color: ForgeVisual.surface,
        borderRadius: BorderRadius.circular(ForgeVisual.rLg),
        border: Border.all(color: ForgeVisual.mossAccent.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  '${food['name'] ?? 'Food'}',
                  style: ForgeVisual.headline.copyWith(fontSize: 16),
                ),
              ),
              IconButton(
                tooltip: 'Clear selection',
                onPressed: () => setState(() => _selectedFood = null),
                visualDensity: VisualDensity.compact,
                icon: const Icon(
                  Icons.close,
                  size: 18,
                  color: ForgeVisual.textTertiary,
                ),
              ),
            ],
          ),
          Text(
            '${_provenanceLabel(food['source'])} · '
            '${preview.grams.toStringAsFixed(0)} g total',
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textTertiary,
              fontSize: 11,
            ),
          ),
          if (servings.isNotEmpty) ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final serving in servings.take(6))
                  ForgeFilterChip(
                    '${serving['label'] ?? 'Serving'}',
                    selected:
                        serving['id']?.toString() == _servingFor(food)?['id']?.toString(),
                    onTap: () => setState(
                      () => _servingId = serving['id']?.toString(),
                    ),
                  ),
              ],
            ),
          ],
          const SizedBox(height: 10),
          Row(
            children: [
              IconButton(
                key: const Key('nutrition-qty-minus'),
                tooltip: 'Decrease quantity',
                onPressed: () => _changeQuantity(-0.25),
                visualDensity: VisualDensity.compact,
                icon: const Icon(
                  Icons.remove_circle_outline,
                  size: 22,
                  color: ForgeVisual.textSecondary,
                ),
              ),
              Expanded(
                child: Text(
                  '$quantityLabel × ${preview.label}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: ForgeVisual.label.copyWith(
                    color: ForgeVisual.textPrimary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              IconButton(
                key: const Key('nutrition-qty-plus'),
                tooltip: 'Increase quantity',
                onPressed: () => _changeQuantity(0.25),
                visualDensity: VisualDensity.compact,
                icon: const Icon(
                  Icons.add_circle_outline,
                  size: 22,
                  color: ForgeVisual.textSecondary,
                ),
              ),
              Text(
                '${preview.calories} kcal',
                style: ForgeVisual.headline.copyWith(
                  fontSize: 16,
                  color: ForgeVisual.lime,
                ),
              ),
              const SizedBox(width: 6),
            ],
          ),
          Text(
            'P${preview.proteinGrams} C${preview.carbsGrams} '
            'F${preview.fatsGrams}'
            '${preview.fiberGrams != null ? ' · Fiber ${preview.fiberGrams} g' : ' · Fiber not in source'}',
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textTertiary,
              fontSize: 11.5,
            ),
          ),
        ],
      ),
    );
  }

  Widget _customFoodForm() {
    return Container(
      margin: const EdgeInsets.only(top: 4),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: ForgeVisual.surface,
        borderRadius: BorderRadius.circular(ForgeVisual.rLg),
        border: Border.all(color: ForgeVisual.hairline),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Own food · enter the label values per 100 g',
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textSecondary,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 12),
          _SheetField(controller: _customName, label: 'Food name'),
          const SizedBox(height: 10),
          _SheetField(controller: _customCategory, label: 'Category'),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: _SheetField(
                  controller: _customKcal,
                  label: 'kcal / 100 g',
                  numeric: true,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _SheetField(
                  controller: _customProtein,
                  label: 'Protein g',
                  numeric: true,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: _SheetField(
                  controller: _customCarbs,
                  label: 'Carbs g',
                  numeric: true,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _SheetField(
                  controller: _customFats,
                  label: 'Fat g',
                  numeric: true,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: _SheetField(
                  controller: _customFiber,
                  label: 'Fiber g (optional)',
                  numeric: true,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _SheetField(
                  controller: _customServingGrams,
                  label: 'Serving g',
                  numeric: true,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          ForgePrimaryButton(
            label: 'Save custom food',
            height: 46,
            busy: _catalogBusy,
            onPressed: _catalogBusy ? null : _saveCustomFood,
          ),
        ],
      ),
    );
  }
}

class _SheetField extends StatelessWidget {
  const _SheetField({
    required this.controller,
    required this.label,
    this.numeric = false,
    this.enabled = true,
  });

  final TextEditingController controller;
  final String label;
  final bool numeric;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: controller,
      enabled: enabled,
      keyboardType: numeric ? TextInputType.number : TextInputType.text,
      style: ForgeVisual.body,
      decoration: InputDecoration(
        labelText: label,
        labelStyle: ForgeVisual.label.copyWith(
          color: ForgeVisual.textTertiary,
        ),
        filled: true,
        fillColor: ForgeVisual.surface,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 14,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(ForgeVisual.rMd),
          borderSide: BorderSide.none,
        ),
      ),
    );
  }
}

/// Hydration for the selected day. Every millilitre is a real water log;
/// "Undo" is only offered for server-known entries that have already synced.
class _HydrationCard extends StatelessWidget {
  const _HydrationCard({
    required this.totalMl,
    required this.targetMl,
    required this.busy,
    required this.onAdd,
    this.onUndo,
  });

  final int totalMl;
  final int targetMl;
  final bool busy;
  final Future<void> Function(int amountMl, {String? intakeType, String? bottlePreset}) onAdd;
  final VoidCallback? onUndo;

  @override
  Widget build(BuildContext context) {
    final progress = targetMl <= 0 ? 0.0 : totalMl / targetMl;
    const bottlePresets = [
      (label: 'Glass', amount: 250),
      (label: 'Bottle', amount: 500),
      (label: 'Large bottle', amount: 750),
      (label: 'Jug', amount: 1000),
    ];
    const intakeTypes = [
      (label: 'Water', value: 'water', icon: Icons.water_drop_outlined),
      (label: 'Electrolyte', value: 'electrolyte', icon: Icons.science_outlined),
      (label: 'Juice', value: 'juice', icon: Icons.liquor_outlined),
    ];

    return ForgeCard(
      border: ForgeVisual.hairline.withValues(alpha: 0.6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: ForgeVisual.blue.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(ForgeVisual.rSm),
                ),
                child: Center(
                  child: ForgeIcon(
                    ForgeAssets.iWater,
                    size: 20,
                    color: const Color(0xFF7FB7FF),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'Hydration',
                      style: ForgeVisual.body.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${_ml(totalMl)} of ${_ml(targetMl)}',
                      style: ForgeVisual.label.copyWith(
                        color: ForgeVisual.textTertiary,
                        fontSize: 11.5,
                      ),
                    ),
                  ],
                ),
              ),
              if (onUndo != null && !busy)
                TextButton(
                  onPressed: onUndo,
                  style: TextButton.styleFrom(
                    foregroundColor: ForgeVisual.textTertiary,
                    minimumSize: const Size(0, 32),
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                  ),
                  child: const Text('Undo'),
                ),
            ],
          ),
          const SizedBox(height: 12),
          ForgeMeter(
            value: progress.clamp(0, 1),
            color: const Color(0xFF4E9CFF),
            height: 7,
          ),
          const SizedBox(height: 16),
          // Bottle presets
          Text(
            'Quick add',
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textSecondary,
              fontSize: 11,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final preset in bottlePresets)
                OutlinedButton(
                  key: Key('nutrition-water-${preset.label}'),
                  onPressed: busy ? null : () => onAdd(preset.amount, bottlePreset: preset.label),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: ForgeVisual.textPrimary,
                    side: const BorderSide(color: ForgeVisual.hairline),
                    minimumSize: const Size(0, 36),
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(ForgeVisual.rPill),
                    ),
                  ),
                  child: Text(
                    '${preset.label} · ${preset.amount} ml',
                    style: ForgeVisual.label.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              OutlinedButton(
                key: const Key('nutrition-water-custom'),
                onPressed: busy ? null : () => _showCustomAmountDialog(context),
                style: OutlinedButton.styleFrom(
                  foregroundColor: ForgeVisual.textPrimary,
                  side: const BorderSide(color: ForgeVisual.hairline),
                  minimumSize: const Size(0, 36),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(ForgeVisual.rPill),
                  ),
                ),
                child: const Text(
                  'Custom amount',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          // Intake types
          Text(
            'Intake type',
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textSecondary,
              fontSize: 11,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              for (final (index, type) in intakeTypes.indexed) ...[
                Expanded(
                  child: OutlinedButton.icon(
                    key: Key('nutrition-intake-${type.value}'),
                    onPressed: busy ? null : () => _showIntakeTypeDialog(context, type),
                    icon: Icon(type.icon, size: 16),
                    label: Text(
                      type.label,
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: ForgeVisual.textPrimary,
                      side: const BorderSide(color: ForgeVisual.hairline),
                      minimumSize: const Size(0, 36),
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(ForgeVisual.rPill),
                      ),
                    ),
                  ),
                ),
                if (index < intakeTypes.length - 1) const SizedBox(width: 8),
              ],
            ],
          ),
        ],
      ),
    );
  }

  void _showCustomAmountDialog(BuildContext context) {
    showDialog<int>(
      context: context,
      builder: (ctx) => _CustomWaterDialog(onAdd: onAdd),
    );
  }

  void _showIntakeTypeDialog(
    BuildContext context,
    ({String label, String value, IconData icon}) type,
  ) {
    // Show amount selection for this intake type
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Row(
          children: [
            Icon(type.icon, color: const Color(0xFF4E9CFF)),
            const SizedBox(width: 8),
            Text('Add ${type.label}'),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final amount in const [250, 500, 750])
              ListTile(
                leading: const Icon(Icons.water_drop_outlined),
                title: Text('$amount ml'),
                trailing: const Icon(Icons.add),
                onTap: () {
                  Navigator.pop(ctx);
                  onAdd(amount, intakeType: type.value);
                },
              ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
        ],
      ),
    );
  }

  static String _ml(int value) {
    if (value >= 1000) {
      final litres = value / 1000;
      final text = litres == litres.roundToDouble()
          ? litres.round().toString()
          : litres.toStringAsFixed(1);
      return '$text L';
    }
    return '$value ml';
  }
}

class _DayBar extends StatelessWidget {
  const _DayBar({
    required this.day,
    required this.maxCalories,
    this.targetCalories,
  });

  final Map<String, dynamic> day;
  final int maxCalories;
  final int? targetCalories;

  @override
  Widget build(BuildContext context) {
    final logged = day['logged'] == true;
    final totals = day['totals'] is Map ? day['totals'] as Map : null;
    final calories = (totals?['calories'] as num?)?.toInt() ?? 0;
    final date = DateTime.tryParse('${day['date'] ?? ''}');
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    final label = date == null ? '·' : names[date.weekday - 1];
    final height = logged
        ? (calories / maxCalories * 46).clamp(4.0, 46.0)
        : 4.0;
    final overTarget = targetCalories != null &&
        targetCalories! > 0 &&
        calories > targetCalories! * 1.1;
    return Column(
      mainAxisAlignment: MainAxisAlignment.end,
      children: [
        Container(
          height: height,
          decoration: BoxDecoration(
            color: !logged
                ? ForgeVisual.hairline
                : overTarget
                    ? ForgeVisual.terracotta
                    : ForgeVisual.mossAccent,
            borderRadius: BorderRadius.circular(4),
          ),
        ),
        const SizedBox(height: 6),
        Text(
          label,
          style: ForgeVisual.overline.copyWith(
            color: logged
                ? ForgeVisual.textSecondary
                : ForgeVisual.textTertiary,
            fontSize: 9,
          ),
        ),
      ],
    );
  }
}

class _InsightStat extends StatelessWidget {
  const _InsightStat({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            style: ForgeVisual.overline.copyWith(
              color: ForgeVisual.textTertiary,
              fontSize: 9.5,
            ),
          ),
          const SizedBox(height: 3),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: ForgeVisual.body.copyWith(
              fontSize: 13,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

/// Enhanced nutrition analytics with multi-range trends, macro distribution,
/// and adherence tracking.
class _NutritionAnalytics extends StatefulWidget {
  const _NutritionAnalytics({
    required this.initialAnalytics,
    required this.targetCalories,
    required this.api,
    required this.session,
  });

  final Map<String, dynamic> initialAnalytics;
  final int? targetCalories;
  final ForgeApiClient api;
  final ForgeSession? session;

  @override
  State<_NutritionAnalytics> createState() => _NutritionAnalyticsState();
}

class _NutritionAnalyticsState extends State<_NutritionAnalytics> {
  late Map<String, dynamic> _analytics;
  int _selectedDays = 7;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _analytics = widget.initialAnalytics;
  }

  Future<void> _loadAnalytics(int days) async {
    if (_loading) return;
    setState(() {
      _loading = true;
      _error = null;
      _selectedDays = days;
    });
    try {
      final userId = widget.session?.userId;
      if (userId == null || userId.isEmpty) {
        throw StateError('No signed-in user.');
      }
      final data = await widget.api.fetchNutritionAnalytics(days: days);
      if (!mounted) return;
      setState(() {
        _analytics = data;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load analytics: $error';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final summary = _analytics['summary'] is Map
        ? Map<String, dynamic>.from(_analytics['summary'] as Map)
        : const <String, dynamic>{};
    final series = (_analytics['series'] as List? ?? const [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: false);
    final loggedDays = (summary['loggedDays'] as num?)?.toInt() ?? 0;
    final totalDays = (summary['totalDays'] as num?)?.toInt() ?? series.length;
    final avgCalories = (summary['avgCalories'] as num?)?.toInt();
    final avgProtein = (summary['avgProteinGrams'] as num?)?.toInt();
    final avgCarbs = (summary['avgCarbsGrams'] as num?)?.toInt();
    final avgFats = (summary['avgFatsGrams'] as num?)?.toInt();
    final avgWater = (summary['averageWaterMl'] as num?)?.toInt();
    final within = (summary['daysWithinTarget'] as num?)?.toInt() ?? 0;
    final streak = (summary['currentStreak'] as num?)?.toInt() ?? 0;
    final longestStreak = (summary['longestStreak'] as num?)?.toInt() ?? 0;

    // Calculate macro totals for distribution
    int totalProtein = 0, totalCarbs = 0, totalFats = 0;
    for (final day in series) {
      if (day['logged'] == true) {
        final totals = day['totals'] is Map ? day['totals'] as Map : null;
        totalProtein += (totals?['proteinGrams'] as num?)?.toInt() ?? 0;
        totalCarbs += (totals?['carbsGrams'] as num?)?.toInt() ?? 0;
        totalFats += (totals?['fatsGrams'] as num?)?.toInt() ?? 0;
      }
    }
    final totalMacros = totalProtein + totalCarbs + totalFats;
    final proteinPct = totalMacros > 0 ? (totalProtein * 4 / (totalProtein * 4 + totalCarbs * 4 + totalFats * 9) * 100).round() : 0;
    final carbsPct = totalMacros > 0 ? (totalCarbs * 4 / (totalProtein * 4 + totalCarbs * 4 + totalFats * 9) * 100).round() : 0;
    final fatsPct = totalMacros > 0 ? (totalFats * 9 / (totalProtein * 4 + totalCarbs * 4 + totalFats * 9) * 100).round() : 0;

    var maxBar = widget.targetCalories ?? 0;
    for (final day in series) {
      final totals = day['totals'] is Map ? day['totals'] as Map : null;
      final kcal = (totals?['calories'] as num?)?.toInt() ?? 0;
      if (kcal > maxBar) maxBar = kcal;
    }
    if (maxBar <= 0) maxBar = 1;

    return ForgeCard(
      border: ForgeVisual.hairline.withValues(alpha: 0.6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header with range selector
          Row(
            children: [
              Expanded(
                child: Text(
                  'Nutrition analytics',
                  style: ForgeVisual.headline.copyWith(fontSize: 16),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              const SizedBox(width: 8),
              _RangeSelector(
                selectedDays: _selectedDays,
                onChanged: (days) => _loadAnalytics(days),
                loading: _loading,
              ),
            ],
          ),
          const SizedBox(height: 16),

          // Calorie trend chart
          SizedBox(
            height: 80,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                for (final day in series)
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 3),
                      child: _DayBar(
                        day: day,
                        maxCalories: maxBar,
                        targetCalories: widget.targetCalories,
                      ),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 14),

          // Key stats row 1
          Row(
            children: [
              _InsightStat(
                label: 'Logged',
                value: '$loggedDays/$totalDays days',
              ),
              _InsightStat(
                label: 'Avg calories',
                value: avgCalories == null ? '—' : '$avgCalories kcal',
              ),
              _InsightStat(
                label: 'Within ±10%',
                value: '$within days',
              ),
            ],
          ),
          const SizedBox(height: 12),

          // Key stats row 2
          Row(
            children: [
              _InsightStat(
                label: 'Protein avg',
                value: avgProtein == null ? '—' : '$avgProtein g',
              ),
              _InsightStat(
                label: 'Carbs avg',
                value: avgCarbs == null ? '—' : '$avgCarbs g',
              ),
              _InsightStat(
                label: 'Fats avg',
                value: avgFats == null ? '—' : '$avgFats g',
              ),
            ],
          ),
          const SizedBox(height: 12),

          // Key stats row 3
          Row(
            children: [
              _InsightStat(
                label: 'Water avg',
                value: avgWater == null
                    ? '—'
                    : '${(avgWater / 1000).toStringAsFixed(1)} L',
              ),
              _InsightStat(label: 'Streak', value: '$streak days'),
              _InsightStat(label: 'Best streak', value: '$longestStreak days'),
            ],
          ),

          // Macro distribution
          if (totalMacros > 0) ...[
            const SizedBox(height: 16),
            const Divider(),
            const SizedBox(height: 12),
            Text(
              'Macro distribution',
              style: ForgeVisual.label.copyWith(
                fontWeight: FontWeight.w600,
                fontSize: 12,
              ),
            ),
            const SizedBox(height: 10),
            _MacroDistributionBar(
              proteinPct: proteinPct,
              carbsPct: carbsPct,
              fatsPct: fatsPct,
              proteinGrams: totalProtein,
              carbsGrams: totalCarbs,
              fatsGrams: totalFats,
            ),
          ],

          // Adherence breakdown
          if (widget.targetCalories != null && widget.targetCalories! > 0 && loggedDays > 0) ...[
            const SizedBox(height: 16),
            const Divider(),
            const SizedBox(height: 12),
            Text(
              'Adherence to ${widget.targetCalories} kcal target',
              style: ForgeVisual.label.copyWith(
                fontWeight: FontWeight.w600,
                fontSize: 12,
              ),
            ),
            const SizedBox(height: 10),
            _AdherenceBreakdown(
              series: series,
              targetCalories: widget.targetCalories!,
            ),
          ],

          const SizedBox(height: 12),
          Text(
            loggedDays == 0
                ? 'No days logged in this window, so nothing is estimated.'
                : 'Averages use only the $loggedDays logged '
                    '${loggedDays == 1 ? 'day' : 'days'}. '
                    'Unlogged days stay empty.',
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textTertiary,
              fontSize: 11,
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, style: ForgeVisual.overline.copyWith(color: ForgeVisual.terracotta)),
          ],
        ],
      ),
    );
  }
}

class _RangeSelector extends StatelessWidget {
  const _RangeSelector({
    required this.selectedDays,
    required this.onChanged,
    this.loading = false,
  });

  final int selectedDays;
  final ValueChanged<int> onChanged;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    return SegmentedButton<int>(
        segments: const [
          ButtonSegment(value: 7, label: Text('7', style: TextStyle(fontSize: 8.5))),
          ButtonSegment(value: 30, label: Text('30', style: TextStyle(fontSize: 8.5))),
          ButtonSegment(value: 90, label: Text('90', style: TextStyle(fontSize: 8.5))),
        ],
        selected: {selectedDays},
        onSelectionChanged: loading
            ? null
            : (selection) => onChanged(selection.first),
        style: ButtonStyle(
          visualDensity: VisualDensity.compact,
          padding: WidgetStateProperty.all(const EdgeInsets.symmetric(horizontal: 2, vertical: 1)),
          minimumSize: WidgetStateProperty.all(const Size(0, 20)),
          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        ),
    );
  }
}

class _MacroDistributionBar extends StatelessWidget {
  const _MacroDistributionBar({
    required this.proteinPct,
    required this.carbsPct,
    required this.fatsPct,
    required this.proteinGrams,
    required this.carbsGrams,
    required this.fatsGrams,
  });

  final int proteinPct;
  final int carbsPct;
  final int fatsPct;
  final int proteinGrams;
  final int carbsGrams;
  final int fatsGrams;

  @override
  Widget build(BuildContext context) {
    // Ensure percentages add up to 100 and handle edge cases
    int pPct = proteinPct;
    int cPct = carbsPct;
    int fPct = fatsPct;
    final sum = pPct + cPct + fPct;
    if (sum == 0) {
      // All zero, show equal split
      pPct = cPct = fPct = 1;
    } else if (sum != 100) {
      // Normalize to 100
      pPct = ((pPct / sum) * 100).round();
      cPct = ((cPct / sum) * 100).round();
      fPct = 100 - pPct - cPct;
    }
    // Ensure minimum 1 for non-zero values to render
    if (proteinPct > 0 && pPct == 0) pPct = 1;
    if (carbsPct > 0 && cPct == 0) cPct = 1;
    if (fatsPct > 0 && fPct == 0) fPct = 1;

    return Column(
      children: [
        // Stacked bar
        LayoutBuilder(
          builder: (context, constraints) {
            return ConstrainedBox(
              constraints: BoxConstraints(maxWidth: constraints.maxWidth),
              child: Container(
                height: 20,
                decoration: BoxDecoration(
                  color: ForgeVisual.surface,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Row(
                  children: [
                    Expanded(
                      flex: pPct,
                      child: Container(
                        decoration: BoxDecoration(
                          color: ForgeVisual.mossAccent,
                          borderRadius: BorderRadius.horizontal(
                            left: Radius.circular(pPct > 0 ? 10 : 0),
                          ),
                        ),
                      ),
                    ),
                    Expanded(
                      flex: cPct,
                      child: Container(
                        color: ForgeVisual.lime,
                      ),
                    ),
                    Expanded(
                      flex: fPct,
                      child: Container(
                        decoration: BoxDecoration(
                          color: ForgeVisual.terracotta,
                          borderRadius: BorderRadius.horizontal(
                            right: Radius.circular(fPct > 0 ? 10 : 0),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 8),
        // Legend
        Wrap(
          spacing: 12,
          runSpacing: 4,
          children: [
            _MacroLegendItem(
              color: ForgeVisual.mossAccent,
              label: 'Protein',
              value: '$proteinPct% · ${proteinGrams}g',
            ),
            _MacroLegendItem(
              color: ForgeVisual.lime,
              label: 'Carbs',
              value: '$carbsPct% · ${carbsGrams}g',
            ),
            _MacroLegendItem(
              color: ForgeVisual.terracotta,
              label: 'Fats',
              value: '$fatsPct% · ${fatsGrams}g',
            ),
          ],
        ),
      ],
    );
  }
}

class _MacroLegendItem extends StatelessWidget {
  const _MacroLegendItem({
    required this.color,
    required this.label,
    required this.value,
  });

  final Color color;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 130),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 10,
            height: 10,
            decoration: BoxDecoration(
              color: color,
              borderRadius: BorderRadius.circular(2),
            ),
          ),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              '$label: ',
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textSecondary,
                fontSize: 10.5,
              ),
              overflow: TextOverflow.ellipsis,
            ),
          ),
          Flexible(
            child: Text(
              value,
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textPrimary,
                fontSize: 10.5,
                fontWeight: FontWeight.w600,
              ),
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
    );
  }
}

class _AdherenceBreakdown extends StatelessWidget {
  const _AdherenceBreakdown({
    required this.series,
    required this.targetCalories,
  });

  final List<Map<String, dynamic>> series;
  final int targetCalories;

  @override
  Widget build(BuildContext context) {
    final loggedDays = series.where((d) => d['logged'] == true).toList();
    if (loggedDays.isEmpty) {
      return Text(
        'No logged days to analyze.',
        style: ForgeVisual.label.copyWith(color: ForgeVisual.textTertiary, fontSize: 11),
      );
    }

    int under = 0, within = 0, over = 0;
    for (final day in loggedDays) {
      final totals = day['totals'] is Map ? day['totals'] as Map : null;
      final kcal = (totals?['calories'] as num?)?.toInt() ?? 0;
      if (kcal < targetCalories * 0.9) {
        under++;
      } else if (kcal > targetCalories * 1.1) {
        over++;
      } else {
        within++;
      }
    }
    final total = loggedDays.length;

    return Column(
      children: [
        Row(
          children: [
            Expanded(
              child: _AdherenceBar(
                label: 'Under',
                count: under,
                total: total,
                color: ForgeVisual.blue,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _AdherenceBar(
                label: 'On target',
                count: within,
                total: total,
                color: ForgeVisual.mossAccent,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _AdherenceBar(
                label: 'Over',
                count: over,
                total: total,
                color: ForgeVisual.terracotta,
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 12,
          runSpacing: 4,
          children: [
            Text(
              'Under: $under day${under == 1 ? '' : 's'} (${((under / total) * 100).round()}%)',
              style: ForgeVisual.label.copyWith(color: ForgeVisual.blue, fontSize: 10.5),
            ),
            Text(
              'On target: $within day${within == 1 ? '' : 's'} (${((within / total) * 100).round()}%)',
              style: ForgeVisual.label.copyWith(color: ForgeVisual.mossAccent, fontSize: 10.5),
            ),
            Text(
              'Over: $over day${over == 1 ? '' : 's'} (${((over / total) * 100).round()}%)',
              style: ForgeVisual.label.copyWith(color: ForgeVisual.terracotta, fontSize: 10.5),
            ),
          ],
        ),
      ],
    );
  }
}

class _AdherenceBar extends StatelessWidget {
  const _AdherenceBar({
    required this.label,
    required this.count,
    required this.total,
    required this.color,
  });

  final String label;
  final int count;
  final int total;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final pct = total > 0 ? count / total : 0.0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          height: 14,
          decoration: BoxDecoration(
            color: ForgeVisual.surface,
            borderRadius: BorderRadius.circular(6),
          ),
          child: FractionallySizedBox(
            alignment: Alignment.centerLeft,
            widthFactor: pct.clamp(0.0, 1.0),
            child: Container(
              decoration: BoxDecoration(
                color: color,
                borderRadius: BorderRadius.circular(6),
              ),
            ),
          ),
        ),
        const SizedBox(height: 3),
        Text(
          '$label: $count',
          style: ForgeVisual.overline.copyWith(
            color: ForgeVisual.textSecondary,
            fontSize: 9.5,
          ),
          overflow: TextOverflow.ellipsis,
        ),
      ],
    );
  }
}

/// Horizontal strip of real diet plans. The active plan is marked from the
/// server assignment, not inferred from calorie equality.
class _PlanStrip extends StatelessWidget {
  const _PlanStrip({
    required this.plans,
    required this.onOpen,
    this.activePlan,
  });

  final List<Map<String, dynamic>> plans;
  final ValueChanged<Map<String, dynamic>> onOpen;
  final Map<String, dynamic>? activePlan;

  @override
  Widget build(BuildContext context) {
    final active = activePlan?['plan'] is Map
        ? Map<String, dynamic>.from(activePlan!['plan'] as Map)
        : activePlan;
    final activeId = active?['id']?.toString();
    return SizedBox(
      height: 140,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        physics: const BouncingScrollPhysics(),
        itemCount: plans.length,
        separatorBuilder: (_, _) => const SizedBox(width: 10),
        itemBuilder: (_, index) {
          final plan = plans[index];
          final isActive = plan['id']?.toString() == activeId;
          final calories = (plan['dailyCalories'] as num?)?.toInt();
          return SizedBox(
            width: 188,
            child: Material(
              color: Colors.transparent,
              child: InkWell(
                onTap: () => onOpen(plan),
                borderRadius: BorderRadius.circular(ForgeVisual.rLg),
                child: Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: ForgeVisual.surface,
                    borderRadius: BorderRadius.circular(ForgeVisual.rLg),
                    border: Border.all(
                      color: isActive
                          ? ForgeVisual.mossAccent.withValues(alpha: 0.5)
                          : ForgeVisual.hairline.withValues(alpha: 0.6),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${plan['goal'] ?? 'Plan'}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: ForgeVisual.overline.copyWith(
                                color: isActive
                                    ? ForgeVisual.mossAccent
                                    : ForgeVisual.textTertiary,
                              ),
                            ),
                          ),
                          if (isActive)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 7,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: ForgeVisual.mossAccent
                                    .withValues(alpha: 0.16),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                'Active',
                                style: ForgeVisual.overline.copyWith(
                                  color: ForgeVisual.mossAccent,
                                  fontSize: 9,
                                ),
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(
                        '${plan['title'] ?? 'Diet plan'}',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: ForgeVisual.body.copyWith(
                          fontWeight: FontWeight.w600,
                          fontSize: 14,
                        ),
                      ),
                      const Spacer(),
                      Text(
                        calories == null
                            ? '${plan['dietType'] ?? ''}'
                            : '$calories kcal · ${plan['dietType'] ?? ''}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: ForgeVisual.label.copyWith(
                          color: ForgeVisual.textTertiary,
                          fontSize: 11,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

/// Target editor with an explicit Mifflin-St Jeor estimate step. The estimate
/// only fills the fields; the user still chooses to save it.
/// Shows that the active macro targets came from an authorized coach, with the
/// coach's own note. Never implied when the source is manual or a diet plan.
class _CoachTargetNotice extends StatelessWidget {
  const _CoachTargetNotice({required this.target});

  final Map<String, dynamic> target;

  @override
  Widget build(BuildContext context) {
    final name = target['assignedByName']?.toString().trim() ?? '';
    final note = target['latestNote']?.toString().trim() ?? '';
    final effective = _shortDate(
      target['latestNoteAt'] ?? target['effectiveFrom'],
    );
    return Container(
      key: const Key('nutrition-coach-target'),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: ForgeVisual.surfaceHigh,
        borderRadius: BorderRadius.circular(ForgeVisual.rLg),
        border: Border.all(
          color: ForgeVisual.lime.withValues(alpha: 0.38),
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(
            Icons.assignment_ind_outlined,
            size: 18,
            color: ForgeVisual.lime,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  name.isEmpty ? 'Coach target' : 'Coach target · $name',
                  style: ForgeVisual.label.copyWith(
                    color: ForgeVisual.textPrimary,
                    fontWeight: FontWeight.w700,
                    fontSize: 12.5,
                  ),
                ),
                if (note.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    note,
                    key: const Key('nutrition-coach-note'),
                    style: ForgeVisual.label.copyWith(
                      color: ForgeVisual.textSecondary,
                      fontSize: 11.5,
                      height: 1.35,
                    ),
                  ),
                ],
                if (effective.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    'Set $effective · your diary is measured against these targets.',
                    style: ForgeVisual.label.copyWith(
                      color: ForgeVisual.textTertiary,
                      fontSize: 10.5,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _TargetsSheet extends StatefulWidget {
  const _TargetsSheet({required this.api, this.target});

  final ForgeApiClient api;
  final Map<String, dynamic>? target;

  @override
  State<_TargetsSheet> createState() => _TargetsSheetState();
}

class _TargetsSheetState extends State<_TargetsSheet> {
  late final TextEditingController _calories;
  late final TextEditingController _protein;
  late final TextEditingController _carbs;
  late final TextEditingController _fats;
  late final TextEditingController _fiber;
  late final TextEditingController _water;
  late final TextEditingController _note;
  final _age = TextEditingController(text: '30');
  final _height = TextEditingController();
  final _weight = TextEditingController();
  String _sex = 'MALE';
  String _activity = 'MODERATE';
  String _goal = 'MAINTAIN';
  bool _saving = false;
  bool _calcOpen = false;
  bool _calcBusy = false;
  String? _error;
  Map<String, dynamic>? _calcResult;

  @override
  void initState() {
    super.initState();
    final target = widget.target ?? const <String, dynamic>{};
    _calories = TextEditingController(
      text: target['dailyCalories'] == null ? '' : '${target['dailyCalories']}',
    );
    _protein = TextEditingController(
      text: target['proteinGrams'] == null ? '' : '${target['proteinGrams']}',
    );
    _carbs = TextEditingController(
      text: target['carbsGrams'] == null ? '' : '${target['carbsGrams']}',
    );
    _fats = TextEditingController(
      text: target['fatsGrams'] == null ? '' : '${target['fatsGrams']}',
    );
    _fiber = TextEditingController(
      text: target['fiberGrams'] == null ? '' : '${target['fiberGrams']}',
    );
    _water = TextEditingController(
      text: target['waterMl'] == null ? '2500' : '${target['waterMl']}',
    );
    _note = TextEditingController();
  }

  @override
  void dispose() {
    _calories.dispose();
    _protein.dispose();
    _carbs.dispose();
    _fats.dispose();
    _fiber.dispose();
    _water.dispose();
    _note.dispose();
    _age.dispose();
    _height.dispose();
    _weight.dispose();
    super.dispose();
  }

  int? _int(TextEditingController controller) =>
      int.tryParse(controller.text.trim());

  double? _double(TextEditingController controller) =>
      double.tryParse(controller.text.trim());

  Future<void> _save() async {
    final calories = _int(_calories);
    final protein = _int(_protein);
    final carbs = _int(_carbs);
    final fats = _int(_fats);
    final fiber = _int(_fiber);
    final water = _int(_water) ?? 2500;
    if (calories == null || calories < 800 || calories > 10000) {
      setState(() => _error = 'Enter daily calories between 800 and 10000.');
      return;
    }
    if (protein == null || protein < 20 || protein > 600) {
      setState(() => _error = 'Enter protein between 20 and 600 g.');
      return;
    }
    if (carbs == null || carbs < 0 || carbs > 1200) {
      setState(() => _error = 'Enter carbohydrate between 0 and 1200 g.');
      return;
    }
    if (fats == null || fats < 10 || fats > 400) {
      setState(() => _error = 'Enter fat between 10 and 400 g.');
      return;
    }
    if (fiber != null && (fiber < 0 || fiber > 200)) {
      setState(() => _error = 'Enter fiber between 0 and 200 g, or leave it blank.');
      return;
    }
    if (water < 500 || water > 10000) {
      setState(() => _error = 'Enter water between 500 and 10000 ml.');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.api.updateNutritionTarget(
        dailyCalories: calories,
        proteinGrams: protein,
        carbsGrams: carbs,
        fatsGrams: fats,
        fiberGrams: fiber,
        waterMl: water,
        note: _note.text.trim().isEmpty ? null : _note.text.trim(),
      );
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = error.message;
      });
    }
  }

  Future<void> _calculate() async {
    final age = _int(_age);
    if (age == null || age < 14 || age > 100) {
      setState(() => _error = 'Enter an age between 14 and 100.');
      return;
    }
    final height = _double(_height);
    final weight = _double(_weight);
    if (height != null && (height < 120 || height > 230)) {
      setState(() => _error = 'Enter height in cm between 120 and 230.');
      return;
    }
    if (weight != null && (weight < 30 || weight > 300)) {
      setState(() => _error = 'Enter weight in kg between 30 and 300.');
      return;
    }
    setState(() {
      _calcBusy = true;
      _error = null;
    });
    try {
      final res = await widget.api.calculateNutritionTarget(
        sex: _sex,
        age: age,
        activityLevel: _activity,
        goal: _goal,
        heightCm: height,
        weightKg: weight,
      );
      if (!mounted) return;
      final suggested = res['suggested'] is Map
          ? Map<String, dynamic>.from(res['suggested'] as Map)
          : const <String, dynamic>{};
      setState(() {
        _calcBusy = false;
        _calcResult = res;
        if (suggested['dailyCalories'] != null) {
          _calories.text = '${suggested['dailyCalories']}';
        }
        if (suggested['proteinGrams'] != null) {
          _protein.text = '${suggested['proteinGrams']}';
        }
        if (suggested['carbsGrams'] != null) {
          _carbs.text = '${suggested['carbsGrams']}';
        }
        if (suggested['fatsGrams'] != null) {
          _fats.text = '${suggested['fatsGrams']}';
        }
        if (suggested['fiberGrams'] != null) {
          _fiber.text = '${suggested['fiberGrams']}';
        }
        if (suggested['waterMl'] != null) {
          _water.text = '${suggested['waterMl']}';
        }
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _calcBusy = false;
        _error = error.message;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final insets = MediaQuery.of(context).viewInsets.bottom;
    final notes = (_calcResult?['notes'] as List? ?? const [])
        .map((note) => '$note')
        .toList(growable: false);
    final coachName = widget.target?['assignedByName']?.toString().trim() ?? '';
    final coachNote = widget.target?['latestNote']?.toString().trim() ?? '';
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + insets),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Nutrition targets', style: ForgeVisual.headline),
            const SizedBox(height: 4),
            Text(
              'Targets guide the diary. They are not a medical prescription.',
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textTertiary,
                fontSize: 11.5,
              ),
            ),
            if (widget.target?['source'] == 'TRAINER') ...[
              const SizedBox(height: 10),
              Container(
                key: const Key('nutrition-targets-coach-banner'),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: ForgeVisual.surfaceHigh,
                  borderRadius: BorderRadius.circular(ForgeVisual.rMd),
                  border: Border.all(
                    color: ForgeVisual.lime.withValues(alpha: 0.38),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'These targets came from '
                      '${coachName.isEmpty ? 'your coach' : coachName}.',
                      style: ForgeVisual.label.copyWith(
                        color: ForgeVisual.textPrimary,
                        fontWeight: FontWeight.w700,
                        fontSize: 12,
                      ),
                    ),
                    if (coachNote.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        coachNote,
                        style: ForgeVisual.label.copyWith(
                          color: ForgeVisual.textSecondary,
                          fontSize: 11.5,
                        ),
                      ),
                    ],
                    const SizedBox(height: 6),
                    Text(
                      'Saving replaces them with a manual target; the coach '
                      'version stays in your history.',
                      style: ForgeVisual.label.copyWith(
                        color: ForgeVisual.textTertiary,
                        fontSize: 10.5,
                      ),
                    ),
                  ],
                ),
              ),
            ],
            if (widget.target?['isDefaultFallback'] == true) ...[
              const SizedBox(height: 10),
              Text(
                'These are starter values, not a saved target. Saving stores '
                'them as yours.',
                style: ForgeVisual.label.copyWith(
                  color: ForgeVisual.mossAccent,
                  fontSize: 11.5,
                ),
              ),
            ],
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: _SheetField(
                    controller: _calories,
                    label: 'Daily kcal',
                    numeric: true,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _SheetField(
                    controller: _protein,
                    label: 'Protein g',
                    numeric: true,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: _SheetField(
                    controller: _carbs,
                    label: 'Carbs g',
                    numeric: true,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _SheetField(
                    controller: _fats,
                    label: 'Fat g',
                    numeric: true,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: _SheetField(
                    controller: _fiber,
                    label: 'Fiber g (optional)',
                    numeric: true,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _SheetField(
                    controller: _water,
                    label: 'Water ml',
                    numeric: true,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            _SheetField(controller: _note, label: 'Note (optional)'),
            const SizedBox(height: 14),
            TextButton.icon(
              key: const Key('nutrition-targets-calculator'),
              onPressed: () => setState(() => _calcOpen = !_calcOpen),
              icon: Icon(
                _calcOpen ? Icons.expand_less : Icons.calculate_outlined,
                size: 18,
                color: ForgeVisual.mossAccent,
              ),
              label: Text(
                _calcOpen ? 'Hide calculator' : 'Estimate with Mifflin-St Jeor',
                style: ForgeVisual.label.copyWith(
                  color: ForgeVisual.mossAccent,
                ),
              ),
            ),
            if (_calcOpen) ...[
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  ForgeFilterChip(
                    'Male',
                    selected: _sex == 'MALE',
                    onTap: () => setState(() => _sex = 'MALE'),
                  ),
                  ForgeFilterChip(
                    'Female',
                    selected: _sex == 'FEMALE',
                    onTap: () => setState(() => _sex = 'FEMALE'),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: _SheetField(
                      controller: _age,
                      label: 'Age',
                      numeric: true,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _SheetField(
                      controller: _height,
                      label: 'Height cm (profile)',
                      numeric: true,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _SheetField(
                      controller: _weight,
                      label: 'Weight kg (profile)',
                      numeric: true,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                'Activity',
                style: ForgeVisual.overline.copyWith(
                  color: ForgeVisual.textTertiary,
                ),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final entry in const {
                    'SEDENTARY': 'Sedentary',
                    'LIGHT': 'Light',
                    'MODERATE': 'Moderate',
                    'ACTIVE': 'Active',
                    'ATHLETE': 'Athlete',
                  }.entries)
                    ForgeFilterChip(
                      entry.value,
                      selected: _activity == entry.key,
                      onTap: () => setState(() => _activity = entry.key),
                    ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                'Goal',
                style: ForgeVisual.overline.copyWith(
                  color: ForgeVisual.textTertiary,
                ),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final entry in const {
                    'LOSE': 'Lose fat',
                    'MAINTAIN': 'Maintain',
                    'GAIN': 'Gain',
                  }.entries)
                    ForgeFilterChip(
                      entry.value,
                      selected: _goal == entry.key,
                      onTap: () => setState(() => _goal = entry.key),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              ForgePrimaryButton(
                label: 'Calculate estimate',
                height: 46,
                busy: _calcBusy,
                color: ForgeVisual.surfaceHigh,
                foreground: ForgeVisual.textPrimary,
                onPressed: _calcBusy ? null : _calculate,
              ),
              if (notes.isNotEmpty || _calcResult != null) ...[
                const SizedBox(height: 12),
                for (final note in notes)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Text(
                      '· $note',
                      style: ForgeVisual.label.copyWith(
                        color: ForgeVisual.textSecondary,
                        fontSize: 11.5,
                      ),
                    ),
                  ),
                if (_calcResult?['disclaimer'] != null)
                  Text(
                    '${_calcResult!['disclaimer']}',
                    style: ForgeVisual.label.copyWith(
                      color: ForgeVisual.textTertiary,
                      fontSize: 10.5,
                    ),
                  ),
                const SizedBox(height: 6),
                Text(
                  'The estimate filled the fields above. Review it and tap Save '
                  'targets — nothing is saved automatically.',
                  style: ForgeVisual.label.copyWith(
                    color: ForgeVisual.mossAccent,
                    fontSize: 11,
                  ),
                ),
              ],
            ],
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(
                _error!,
                style: ForgeVisual.label.copyWith(color: ForgeVisual.rose),
              ),
            ],
            const SizedBox(height: 18),
            ForgePrimaryButton(
              label: 'Save targets',
              busy: _saving,
              onPressed: _saving ? null : _save,
            ),
          ],
        ),
      ),
    );
  }
}

/// Diet-plan browser. Plans come from the server catalogue; assigning one
/// writes the plan's measured macros into the user's target version history.
class _PlansSheet extends StatefulWidget {
  const _PlansSheet({
    required this.api,
    required this.plans,
    this.activePlan,
    this.vault,
    this.sync,
    this.dateKey,
    this.session,
  });

  final ForgeApiClient api;
  final List<Map<String, dynamic>> plans;
  final Map<String, dynamic>? activePlan;
  final OfflineVault? vault;
  final SyncService? sync;
  final String? dateKey;
  final ForgeSession? session;

  @override
  State<_PlansSheet> createState() => _PlansSheetState();
}

class _PlansSheetState extends State<_PlansSheet> {
  String? _activeId;
  String? _goal;
  String? _preference;

  @override
  void initState() {
    super.initState();
    final active = widget.activePlan;
    final plan = active?['plan'] is Map
        ? Map<String, dynamic>.from(active!['plan'] as Map)
        : active;
    _activeId = plan?['id']?.toString();
  }

  Future<void> _open(Map<String, dynamic> plan) async {
    final assigned = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeVisual.canvasRaised,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => _PlanDetailSheet(
        api: widget.api,
        plan: plan,
        vault: widget.vault,
        sync: widget.sync,
        dateKey: widget.dateKey,
        session: widget.session,
      ),
    );
    if (assigned == true && mounted) {
      Navigator.of(context).pop(true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final filtered = widget.plans.where((plan) =>
      (_goal == null || plan['goal'] == _goal) &&
      (_preference == null || plan['dietType'] == _preference),
    ).toList();
    return ConstrainedBox(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.sizeOf(context).height * 0.85,
      ),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Nutrition plans', style: ForgeVisual.headline),
            const SizedBox(height: 4),
            Text(
              'Tap a plan to see its meals and use it. Assigning updates your '
              'daily targets.',
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textTertiary,
                fontSize: 11.5,
              ),
            ),
            const SizedBox(height: 14),
            if (widget.plans.isNotEmpty) ...[
              _filter('Goal', 'goal', _goal, (value) => _goal = value),
              const SizedBox(height: 8),
              _filter('Preference', 'dietType', _preference, (value) => _preference = value),
              const SizedBox(height: 14),
            ],
            if (filtered.isEmpty)
              const ForgeEmptyState(
                compact: true,
                title: 'No plans available',
                message: 'No diet plans match this selection.',
                icon: ForgeAssets.iRecipes,
              )
            else
              for (final plan in filtered)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: ForgeCard(
                    onTap: () => _open(plan),
                    border: plan['id']?.toString() == _activeId
                        ? ForgeVisual.mossAccent.withValues(alpha: 0.5)
                        : ForgeVisual.hairline.withValues(alpha: 0.6),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      '${plan['title'] ?? 'Plan'}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: ForgeVisual.body.copyWith(
                                        fontWeight: FontWeight.w600,
                                        fontSize: 14.5,
                                      ),
                                    ),
                                  ),
                                  if (plan['id']?.toString() == _activeId)
                                    Text(
                                      'Active',
                                      style: ForgeVisual.overline.copyWith(
                                        color: ForgeVisual.mossAccent,
                                        fontSize: 9,
                                      ),
                                    ),
                                ],
                              ),
                              const SizedBox(height: 3),
                              Text(
                                '${plan['dailyCalories'] ?? '—'} kcal · '
                                '${plan['goal'] ?? ''} · '
                                '${plan['dietType'] ?? ''}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: ForgeVisual.label.copyWith(
                                  color: ForgeVisual.textTertiary,
                                  fontSize: 11,
                                ),
                              ),
                              if (plan['summary'] != null) ...[
                                const SizedBox(height: 5),
                                Text(
                                  '${plan['summary']}',
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: ForgeVisual.bodyMuted.copyWith(
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        const ForgeIcon(
                          ForgeAssets.iChevronRight,
                          size: 16,
                          color: ForgeVisual.textTertiary,
                        ),
                      ],
                    ),
                  ),
                ),
          ],
        ),
      ),
    );
  }

  Widget _filter(String label, String field, String? value, ValueChanged<String?> update) {
    final choices = widget.plans.map((plan) => plan[field]).whereType<String>().toSet().toList()..sort();
    return DropdownButtonFormField<String>(
      initialValue: value ?? '',
      isExpanded: true,
      decoration: InputDecoration(labelText: label),
      items: [
        DropdownMenuItem(value: '', child: Text('Any ${label.toLowerCase()}')),
        for (final choice in choices) DropdownMenuItem(value: choice, child: Text(choice)),
      ],
      onChanged: (selected) => setState(() => update(selected == '' ? null : selected)),
    );
  }
}

class _PlanDetailSheet extends StatefulWidget {
  const _PlanDetailSheet({
    required this.api,
    required this.plan,
    this.vault,
    this.sync,
    this.dateKey,
    this.session,
  });

  final ForgeApiClient api;
  final Map<String, dynamic> plan;
  final OfflineVault? vault;
  final SyncService? sync;
  final String? dateKey;
  final ForgeSession? session;

  @override
  State<_PlanDetailSheet> createState() => _PlanDetailSheetState();
}

class _PlanDetailSheetState extends State<_PlanDetailSheet> {
  bool _assignBusy = false;
  String? _error;

  Future<void> _assign() async {
    final id = widget.plan['id']?.toString();
    if (id == null || id.isEmpty) {
      setState(() => _error = 'This plan has no server id.');
      return;
    }
    setState(() {
      _assignBusy = true;
      _error = null;
    });
    try {
      await widget.api.assignNutritionPlan(id);
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _assignBusy = false;
        _error = error.message;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final plan = widget.plan;
    final meals = (plan['meals'] as List? ?? const [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: false);
    final tags = (plan['tags'] as List? ?? const [])
        .map((tag) => '$tag')
        .toList(growable: false);
    return ConstrainedBox(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.sizeOf(context).height * 0.88,
      ),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${plan['title'] ?? 'Diet plan'}',
              style: ForgeVisual.headline,
            ),
            const SizedBox(height: 4),
            Text(
              '${plan['goal'] ?? ''} · ${plan['dietType'] ?? ''}',
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textTertiary,
                fontSize: 11.5,
              ),
            ),
            const SizedBox(height: 12),
            if (plan['summary'] != null)
              Text(
                '${plan['summary']}',
                style: ForgeVisual.bodyMuted.copyWith(fontSize: 13),
              ),
            const SizedBox(height: 14),
            Wrap(
              spacing: 18,
              runSpacing: 10,
              children: [
                _planMacro('Calories', '${plan['dailyCalories'] ?? '—'}'),
                _planMacro('Protein', '${plan['proteinGrams'] ?? '—'} g'),
                _planMacro('Carbs', '${plan['carbsGrams'] ?? '—'} g'),
                _planMacro('Fat', '${plan['fatsGrams'] ?? '—'} g'),
                _planMacro(
                  'Fiber',
                  plan['fiberGrams'] == null ? '—' : '${plan['fiberGrams']} g',
                ),
              ],
            ),
            if (meals.isNotEmpty) ...[
              const SizedBox(height: 18),
               const ForgeSectionHeader('Planned meals'),
              for (final meal in meals)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: ForgeVisual.surface,
                      borderRadius: BorderRadius.circular(ForgeVisual.rMd),
                      border: Border.all(color: ForgeVisual.hairline),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${meal['meal'] ?? 'Meal'}',
                                style: ForgeVisual.body.copyWith(
                                  fontWeight: FontWeight.w600,
                                  fontSize: 13.5,
                                ),
                              ),
                            ),
                            Text(
                              '${meal['calories'] ?? '—'} kcal · '
                              'P${meal['proteinGrams'] ?? '—'}',
                              style: ForgeVisual.label.copyWith(
                                color: ForgeVisual.textTertiary,
                                fontSize: 10.5,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 5),
                        for (final item in (meal['items'] as List? ?? const []))
                          Padding(
                            padding: const EdgeInsets.only(bottom: 2),
                            child: Text(
                              '· $item',
                              style: ForgeVisual.bodyMuted.copyWith(
                                fontSize: 12,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
            ],
            if (plan['guidance'] != null) ...[
              const SizedBox(height: 10),
              const ForgeSectionHeader('Guidance'),
              Text(
                '${plan['guidance']}',
                style: ForgeVisual.bodyMuted.copyWith(fontSize: 12.5),
              ),
            ],
            if (tags.isNotEmpty) ...[
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final tag in tags)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: ForgeVisual.surfaceHigh,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        tag,
                        style: ForgeVisual.label.copyWith(
                          color: ForgeVisual.textSecondary,
                          fontSize: 10.5,
                        ),
                      ),
                    ),
                ],
              ),
            ],
            const SizedBox(height: 12),
            Text(
              'Plan portions are a template. Adjust them with your own weight '
              'trend and how you feel; this is not medical advice.',
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textTertiary,
                fontSize: 10.5,
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(
                _error!,
                style: ForgeVisual.label.copyWith(color: ForgeVisual.rose),
              ),
            ],
            const SizedBox(height: 18),
            _PlanActions(
              api: widget.api,
              plan: widget.plan,
              onAssign: _assign,
              assignBusy: _assignBusy,
              vault: widget.vault,
              sync: widget.sync,
              dateKey: widget.dateKey,
              session: widget.session,
            ),
          ],
        ),
      ),
    );
  }

  Widget _planMacro(String label, String value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          label,
          style: ForgeVisual.overline.copyWith(
            color: ForgeVisual.textTertiary,
            fontSize: 9.5,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          value,
          style: ForgeVisual.body.copyWith(
            fontWeight: FontWeight.w600,
            fontSize: 13.5,
          ),
        ),
      ],
    );
  }
}

class _PlanActions extends StatefulWidget {
  const _PlanActions({
    required this.api,
    required this.plan,
    required this.onAssign,
    required this.assignBusy,
    this.vault,
    this.sync,
    this.dateKey,
    this.session,
  });
  final ForgeApiClient api;
  final Map<String, dynamic> plan;
  final Future<void> Function() onAssign;
  final bool assignBusy;
  final OfflineVault? vault;
  final SyncService? sync;
  final String? dateKey;
  final ForgeSession? session;

  @override
  State<_PlanActions> createState() => _PlanActionsState();
}

class _PlanActionsState extends State<_PlanActions> {
  bool _busy = false;

  Future<void> _reviewMeal(Map meal, int index) async {
    if (_busy || widget.assignBusy) return;
    final userId = widget.session?.userId ?? '';
    final vault = widget.vault;
    final planId = widget.plan['id']?.toString() ?? '';
    final title = '${widget.plan['title'] ?? 'Diet plan'}';
    final name = _clip('${meal['meal'] ?? 'Meal'}', 32);
    final today = _isoDate(DateTime.now());
    final date = widget.dateKey ?? today;
    final mealKey = const Uuid().v5(Namespace.url.value, jsonEncode([
      'youcan-diet-plan-meal', userId, planId, date, index,
    ]));
    final mutationId = 'plan-meal-$mealKey';
    final oldMarkers = vault?.loadJsonMap('diet_plan_meal_log_v1_$userId');
    final oldMark = oldMarkers?['$planId|$date'];
    final existing = vault?.loadFoodLogs(userId, date) ?? const [];
    final alreadyLogged = existing.any((row) =>
      row['clientId'] == mutationId ||
      (oldMark is List && oldMark.contains(name) &&
        row['source'] == 'DIET_PLAN' &&
        row['itemName'] == _clip('$title · $name', 160)),
    );
    final store = GroceryListStore(vault, userId);
    setState(() => _busy = true);
    try {
      final logged = await Navigator.of(context).push<bool>(
        MaterialPageRoute(
          builder: (_) => IngredientReviewScreen.plan(
            api: widget.api,
            planMeal: name,
            plannedItems: (meal['items'] as List? ?? const []).whereType<String>().toList(),
            diaryDate: date,
            logUnavailableReason: alreadyLogged
                ? 'This planned meal is already in your diary for $date.'
                : date.compareTo(today) > 0
                ? 'Choose today or a past diary date to record a meal.'
                : 'Sign in with an available diary to log this meal.',
            onLogMeal: alreadyLogged || date.compareTo(today) > 0 ||
                planId.isEmpty || userId.isEmpty
                ? null
                : (foods) => _logMeal(foods, userId, date, title, name, mutationId),
            onShopMeal: vault == null || userId.isEmpty ? null : (foods) async {
              await store.addItems([
                for (final food in foods)
                  GroceryItem(
                    id: '',
                    name: food.name,
                    quantity: food.grams,
                    unit: 'g',
                    category: GroceryCategory.fromName(food.name),
                    planSourceId: planId,
                    planSourceTitle: title,
                  ),
              ]);
              if (!mounted) return;
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Added selected foods to your grocery list.')),
              );
              await Navigator.of(context).push<void>(MaterialPageRoute(
                builder: (_) => GroceryListScreen(vault: vault, userId: userId),
              ));
            },
          ),
        ),
      );
      if (logged == true && mounted) Navigator.of(context).pop(true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _logMeal(
    List<WeighedFood> foods, String userId, String date, String title,
    String mealType, String mutationId,
  ) async {
    int? total(String field) {
      final amounts = foods.map((food) => food.amount(field)).toList();
      if (amounts.any((amount) => amount == null)) return null;
      return amounts.fold<double>(0, (sum, amount) => sum + amount!).round();
    }

    final calories = total('caloriesPer100');
    final protein = total('proteinPer100');
    final carbs = total('carbsPer100');
    final fats = total('fatsPer100');
    if (calories == null || protein == null || carbs == null || fats == null) {
      throw StateError('One of the selected foods is missing nutrition values.');
    }
    final fiber = total('fiberPer100');
    final itemName = _clip('$title · $mealType', 160);
    final notes = _clip(foods.map((food) => '${food.grams} g ${food.name}').join(', '), 500);
    final sync = widget.sync;
    if (sync != null && widget.vault?.isOpen == true) {
      await sync.logFoodOfflineFirst(
        userId: userId, loggedDate: date, mealType: mealType, itemName: itemName,
        calories: calories, proteinGrams: protein, carbsGrams: carbs,
        fatsGrams: fats, fiberGrams: fiber, source: 'DIET_PLAN', notes: notes,
        mutationId: mutationId,
      );
    } else {
      await widget.api.logFood(
        clientId: mutationId, loggedDate: date, mealType: mealType, itemName: itemName,
        calories: calories, proteinGrams: protein, carbsGrams: carbs,
        fatsGrams: fats, fiberGrams: fiber, source: 'DIET_PLAN', notes: notes,
      );
    }
  }

  Future<void> _addAllMealsToDiary() async {
    if (_busy || widget.assignBusy) return;
    final userId = widget.session?.userId ?? '';
    final planId = widget.plan['id']?.toString() ?? '';
    final planTitle = widget.plan['title']?.toString() ?? 'Diet plan';
    final vault = widget.vault;
    final sync = widget.sync;

    if (userId.isEmpty || planId.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to add meals to your diary.')),
      );
      return;
    }

    final meals = (widget.plan['meals'] as List? ?? const [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: false);

    if (meals.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This plan has no meals to add.')),
      );
      return;
    }

    final today = _isoDate(DateTime.now());
    final startDate = widget.dateKey ?? today;

    // Check for already logged meals in the date range
    final daysToLog = 7; // Log for a week
    bool hasAnyLogged = false;
    for (int dayOffset = 0; dayOffset < daysToLog; dayOffset++) {
      final date = addDays(startDate, dayOffset);
      final existing = vault?.loadFoodLogs(userId, date) ?? const [];
      for (final meal in meals) {
        final mutationId = 'plan-meal-${const Uuid().v5(Namespace.url.value, jsonEncode([
          'youcan-diet-plan-meal', userId, planId, date, meals.indexOf(meal),
        ]))}';
        final alreadyLogged = existing.any((row) => row['clientId'] == mutationId);
        if (alreadyLogged) {
          hasAnyLogged = true;
          break;
        }
      }
      if (hasAnyLogged) break;
    }

    if (hasAnyLogged && mounted) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Some meals already logged'),
          content: const Text(
            'One or more meals from this plan are already in your diary for the '
            'selected week. Do you want to continue and add the remaining meals?',
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Continue')),
          ],
        ),
      );
      if (confirmed != true) return;
    }

    setState(() => _busy = true);
    int loggedCount = 0;
    try {
      for (int dayOffset = 0; dayOffset < daysToLog; dayOffset++) {
        final date = addDays(startDate, dayOffset);
        for (final (mealIndex, meal) in meals.indexed) {
          final mealName = meal['meal']?.toString() ?? 'Meal';
          final items = (meal['items'] as List? ?? const []).whereType<String>().toList();
          if (items.isEmpty) continue;

          // Search for each food item in the catalogue
          final weighedFoods = <WeighedFood>[];
          for (final itemName in items) {
            final searchResult = await widget.api.searchNutritionFoods(query: itemName, limit: 1);
            final results = (searchResult['items'] as List? ?? const [])
                .whereType<Map<String, dynamic>>()
                .toList();
            if (results.isNotEmpty) {
              final food = results.first;
              final defaultServing = (food['servings'] as List? ?? const [])
                  .whereType<Map<String, dynamic>>()
                  .firstWhere((s) => s['isDefault'] == true, orElse: () => (food['servings'] as List).first);
              final grams = (defaultServing['gramsEquivalent'] as num?)?.toDouble() ?? 100;
              weighedFoods.add(WeighedFood(food, grams));
            }
          }

          if (weighedFoods.isEmpty) continue;

          final mealKey = const Uuid().v5(Namespace.url.value, jsonEncode([
            'youcan-diet-plan-meal', userId, planId, date, mealIndex,
          ]));
          final mutationId = 'plan-meal-$mealKey';

          int? total(String field) {
            final amounts = weighedFoods.map((food) => food.amount(field)).toList();
            if (amounts.any((amount) => amount == null)) return null;
            return amounts.fold<double>(0, (sum, amount) => sum + amount!).round();
          }

          final calories = total('caloriesPer100');
          final protein = total('proteinPer100');
          final carbs = total('carbsPer100');
          final fats = total('fatsPer100');
          if (calories == null || protein == null || carbs == null || fats == null) continue;

          final fiber = total('fiberPer100');
          final itemName = _clip('$planTitle · $mealName', 160);
          final notes = _clip(weighedFoods.map((food) => '${food.grams} g ${food.name}').join(', '), 500);

          if (sync != null && vault?.isOpen == true) {
            await sync.logFoodOfflineFirst(
              userId: userId, loggedDate: date, mealType: mealName, itemName: itemName,
              calories: calories, proteinGrams: protein, carbsGrams: carbs,
              fatsGrams: fats, fiberGrams: fiber, source: 'DIET_PLAN', notes: notes,
              mutationId: mutationId,
            );
          } else {
            await widget.api.logFood(
              clientId: mutationId, loggedDate: date, mealType: mealName, itemName: itemName,
              calories: calories, proteinGrams: protein, carbsGrams: carbs,
              fatsGrams: fats, fiberGrams: fiber, source: 'DIET_PLAN', notes: notes,
            );
          }
          loggedCount++;
        }
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Added $loggedCount meals to your diary for the next 7 days.')),
      );
      Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not add all meals: $error')),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _addPlanToGroceryList() async {
    if (_busy || widget.assignBusy) return;
    final userId = widget.session?.userId ?? '';
    final planId = widget.plan['id']?.toString() ?? '';
    final planTitle = widget.plan['title']?.toString() ?? 'Diet plan';
    final vault = widget.vault;

    if (vault == null || !vault.isOpen || userId.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Sign in with local storage available to build the grocery list.',
          ),
        ),
      );
      return;
    }

    final meals = (widget.plan['meals'] as List? ?? const [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: false);
    if (meals.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This plan has no meals to shop for.')),
      );
      return;
    }

    setState(() => _busy = true);
    try {
      final items = <GroceryItem>[];
      var unmatched = 0;
      for (final meal in meals) {
        final names = (meal['items'] as List? ?? const [])
            .whereType<String>()
            .toList();
        for (final itemName in names) {
          final searchResult = await widget.api.searchNutritionFoods(
            query: itemName,
            limit: 1,
          );
          final results = (searchResult['items'] as List? ?? const [])
              .whereType<Map<String, dynamic>>()
              .toList();
          if (results.isEmpty) {
            unmatched++;
            continue;
          }
          final food = results.first;
          final servings = (food['servings'] as List? ?? const [])
              .whereType<Map<String, dynamic>>()
              .toList();
          final defaultServing = servings.isEmpty
              ? null
              : servings.firstWhere(
                  (row) => row['isDefault'] == true,
                  orElse: () => servings.first,
                );
          final grams =
              (defaultServing?['gramsEquivalent'] as num?)?.toDouble() ?? 100;
          if (grams <= 0) continue;
          final name = (food['name'] ?? itemName).toString().trim();
          if (name.isEmpty) continue;
          items.add(
            GroceryItem(
              id: const Uuid().v4(),
              name: name,
              quantity: grams >= 1000 ? grams / 1000 : grams,
              unit: grams >= 1000 ? 'kg' : 'g',
              category: GroceryCategory.fromName(name),
              planSourceId: planId.isEmpty ? null : planId,
              planSourceTitle: planTitle,
              createdAt: DateTime.now(),
              updatedAt: DateTime.now(),
            ),
          );
        }
      }
      if (items.isEmpty) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              unmatched > 0
                  ? 'None of the planned foods could be matched in the '
                        'catalogue, so nothing was added.'
                  : 'No ingredient quantities are available for this plan.',
            ),
          ),
        );
        return;
      }

      await GroceryListStore(vault, userId).addItems(items);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Added ${items.length} ingredient${items.length == 1 ? '' : 's'} '
            'from $planTitle to your grocery list'
            '${unmatched == 0 ? '.' : ' ($unmatched could not be matched and were skipped).'}',
          ),
        ),
      );
      await Navigator.of(context).push<void>(
        MaterialPageRoute(
          builder: (_) => GroceryListScreen(vault: vault, userId: userId),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not build the grocery list: $error')),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final plan = widget.plan;
    final meals = (plan['meals'] as List? ?? const [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: false);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 10,
          runSpacing: 10,
          children: [
            FilledButton(
              onPressed: (widget.assignBusy || _busy)
                  ? null
                  : widget.onAssign,
              child: widget.assignBusy
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Text('Use this plan'),
            ),
            if (meals.isNotEmpty)
              OutlinedButton.icon(
                onPressed: _busy || widget.assignBusy
                    ? null
                    : _addPlanToGroceryList,
                icon: const Icon(Icons.shopping_cart_outlined, size: 18),
                label: const Text('Add plan to grocery list'),
              ),
            if (meals.isNotEmpty)
              FilledButton.icon(
                onPressed: _busy || widget.assignBusy ? null : _addAllMealsToDiary,
                icon: const Icon(Icons.content_copy, size: 18),
                label: const Text('Add all meals to diary'),
                style: FilledButton.styleFrom(
                  backgroundColor: ForgeVisual.lime,
                  foregroundColor: ForgeVisual.canvas,
                ),
              ),
            for (final (index, meal) in meals.indexed)
              OutlinedButton.icon(
                onPressed: _busy || widget.assignBusy ? null : () => _reviewMeal(meal, index),
                icon: const Icon(Icons.restaurant_menu, size: 18),
                label: Text('Review ${meal['meal'] ?? 'meal'}'),
              ),
          ],
        ),
        if (meals.isEmpty) ...[
          const SizedBox(height: 8),
          Text(
            'This plan lists no individual meals, so they cannot be copied '
            'into the diary. Use the targets instead.',
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textTertiary,
              fontSize: 10.5,
            ),
          ),
        ],
      ],
    );
  }
}

/// Recipe detail loaded from `GET /nutrition/recipes/:id`. Ingredient macros
/// are recomputed by the server from catalogue values, so the sheet labels
/// them as calculated rather than measured.
class _RecipeDetailSheet extends StatefulWidget {
  const _RecipeDetailSheet({
    required this.api,
    required this.recipe,
    this.vault,
    this.sync,
    this.dateKey,
    this.session,
  });

  final ForgeApiClient api;
  final RecipeEntry recipe;
  final OfflineVault? vault;
  final SyncService? sync;
  final String? dateKey;
  final ForgeSession? session;

  @override
  State<_RecipeDetailSheet> createState() => _RecipeDetailSheetState();
}

class _RecipeDetailSheetState extends State<_RecipeDetailSheet> {
  Map<String, dynamic>? _detail;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (widget.recipe.id.isEmpty) {
      setState(() {
        _loading = false;
        _error = 'This recipe has no server id.';
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final detail = await widget.api.fetchNutritionRecipe(widget.recipe.id);
      if (!mounted) return;
      setState(() {
        _detail = detail;
        _loading = false;
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error.message;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final recipe = _detail ?? const <String, dynamic>{};
    final title = '${recipe['title'] ?? widget.recipe.title}';
    final ingredients = (recipe['ingredients'] as List? ?? const [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: false);
    final perServing = recipe['perServing'] is Map
        ? Map<String, dynamic>.from(recipe['perServing'] as Map)
        : const <String, dynamic>{};
    final instructions = '${recipe['instructions'] ?? ''}';
    final allergens = (recipe['allergens'] as List? ?? const [])
        .map((tag) => '$tag')
        .toList(growable: false);
    return ConstrainedBox(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.sizeOf(context).height * 0.88,
      ),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: ForgeVisual.headline),
            const SizedBox(height: 4),
            Text(
              '${widget.recipe.mealType} · ${widget.recipe.prepMinutes} min prep'
              '${recipe['cookMinutes'] == null ? '' : ' · ${recipe['cookMinutes']} min cook'}'
              ' · ${recipe['servings'] ?? widget.recipe.servings} servings',
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textTertiary,
                fontSize: 11.5,
              ),
            ),
            const SizedBox(height: 12),
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 26),
                child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
              )
            else if (_error != null)
              ForgeErrorNotice(message: _error!, onRetry: _load)
            else ...[
              if (recipe['description'] != null)
                Text(
                  '${recipe['description']}',
                  style: ForgeVisual.bodyMuted.copyWith(fontSize: 13),
                ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Text(
                    '${perServing['calories'] ?? widget.recipe.perServingCalories ?? widget.recipe.calories}',
                    style: ForgeVisual.headline.copyWith(
                      fontSize: 24,
                      color: ForgeVisual.lime,
                    ),
                  ),
                  const SizedBox(width: 4),
                  Text(
                    'kcal per serving',
                    style: ForgeVisual.label.copyWith(
                      color: ForgeVisual.textTertiary,
                      fontSize: 11.5,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                'P${_fmt(perServing['proteinGrams'])} '
                'C${_fmt(perServing['carbsGrams'])} '
                'F${_fmt(perServing['fatsGrams'])}'
                '${perServing['fiberGrams'] == null ? ' · Fiber not in source' : ' · Fiber ${_fmt(perServing['fiberGrams'])} g'}',
                style: ForgeVisual.label.copyWith(
                  color: ForgeVisual.textSecondary,
                  fontSize: 12,
                ),
              ),
              if (ingredients.isNotEmpty) ...[
                const SizedBox(height: 18),
                const ForgeSectionHeader('Ingredients'),
                for (final item in ingredients)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 7),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${item['label'] ?? item['foodName'] ?? 'Ingredient'} · '
                            '${_fmt(item['quantityGrams'])} g',
                            style: ForgeVisual.body.copyWith(fontSize: 12.5),
                          ),
                        ),
                        Text(
                          '${item['calories'] ?? '—'} kcal · '
                          'P${_fmt(item['proteinGrams'])}',
                          style: ForgeVisual.label.copyWith(
                            color: ForgeVisual.textTertiary,
                            fontSize: 10.5,
                          ),
                        ),
                      ],
                    ),
                  ),
                const SizedBox(height: 4),
                Text(
                  'Calculated from catalogue ingredient values, not a '
                  'laboratory measurement.',
                  style: ForgeVisual.label.copyWith(
                    color: ForgeVisual.textTertiary,
                    fontSize: 10.5,
                  ),
                ),
              ],
              if (instructions.trim().isNotEmpty) ...[
                const SizedBox(height: 18),
                const ForgeSectionHeader('Method'),
                Text(
                  instructions,
                  style: ForgeVisual.bodyMuted.copyWith(
                    fontSize: 12.5,
                    height: 1.45,
                  ),
                ),
                const SizedBox(height: 10),
                OutlinedButton.icon(
                  key: const Key('recipe-start-cook-mode'),
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => CookModeScreen(
                        recipeId: widget.recipe.id,
                        recipeTitle: title,
                        instructions: instructions,
                        vault: widget.vault,
                        userId: widget.session?.userId,
                      ),
                    ),
                  ),
                  icon: const Icon(Icons.soup_kitchen_outlined, size: 18),
                  label: Text(
                    parseCookSteps(instructions).length > 1
                        ? 'Start cook mode · ${parseCookSteps(instructions).length} steps'
                        : 'Open cook mode',
                  ),
                ),
              ] else ...[
                const SizedBox(height: 18),
                const ForgeSectionHeader('Method'),
                Text(
                  'The catalogue has no written method or video for this '
                  'recipe yet, so cooking steps are unavailable.',
                  style: ForgeVisual.bodyMuted.copyWith(fontSize: 12.5),
                ),
              ],
              if (allergens.isNotEmpty) ...[
                const SizedBox(height: 12),
                Text(
                  'Allergens: ${allergens.join(', ')}',
                  style: ForgeVisual.label.copyWith(
                    color: ForgeVisual.terracotta,
                    fontSize: 11,
                  ),
                ),
              ],
              const SizedBox(height: 18),
              _RecipeActions(
                api: widget.api,
                recipe: widget.recipe,
                detail: recipe,
                vault: widget.vault,
                sync: widget.sync,
                dateKey: widget.dateKey,
                session: widget.session,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _RecipeActions extends StatefulWidget {
  const _RecipeActions({
    required this.api,
    required this.recipe,
    required this.detail,
    this.vault,
    this.sync,
    this.dateKey,
    this.session,
  });
  final ForgeApiClient api;
  final RecipeEntry recipe;
  final Map<String, dynamic> detail;
  final OfflineVault? vault;
  final SyncService? sync;
  final String? dateKey;
  final ForgeSession? session;

  @override
  State<_RecipeActions> createState() => _RecipeActionsState();
}

class _RecipeActionsState extends State<_RecipeActions> {
  double _servings = 1;
  bool _busy = false;
  bool _logged = false;
  String? _error;

  int get _recipeServings {
    final raw = (widget.detail['servings'] as num?)?.round();
    if (raw != null && raw > 0) return raw;
    return widget.recipe.servings > 0 ? widget.recipe.servings : 1;
  }

  double get _factor => _servings / _recipeServings;

  /// Whole-recipe totals. The server recomputes from catalogue ingredients,
  /// so use its `computedTotals` first and fall back to stored recipe values.
  Map<String, dynamic> get _wholeTotals {
    final computed = widget.detail['computedTotals'];
    if (computed is Map) {
      return Map<String, dynamic>.from(computed);
    }
    final ingredients = (widget.detail['ingredients'] as List? ?? const [])
        .whereType<Map>();
    if (ingredients.isNotEmpty) {
      double sum(String key) => ingredients.fold<double>(
        0,
        (acc, row) => acc + ((row[key] as num?)?.toDouble() ?? 0),
      );
      final fiber = ingredients.every((row) => row['fiberGrams'] == null)
          ? null
          : sum('fiberGrams');
      return {
        'calories': sum('calories'),
        'proteinGrams': sum('proteinGrams'),
        'carbsGrams': sum('carbsGrams'),
        'fatsGrams': sum('fatsGrams'),
        'fiberGrams': fiber,
      };
    }
    return {
      'calories': widget.recipe.calories,
      'proteinGrams': widget.recipe.proteinGrams,
      'carbsGrams': widget.recipe.carbsGrams,
      'fatsGrams': widget.recipe.fatsGrams,
      'fiberGrams': widget.recipe.fiberGrams,
    };
  }

  int _scaledInt(String key) {
    final raw = (_wholeTotals[key] as num?)?.toDouble() ?? 0;
    return (raw * _factor).round();
  }

  int? _scaledFiber() {
    final raw = (_wholeTotals['fiberGrams'] as num?)?.toDouble();
    if (raw == null) return null;
    return (raw * _factor).round();
  }

  Future<void> _addToDiary() async {
    if (_logged) return;
    final userId = widget.session?.userId;
    final recipeId = widget.recipe.id;
    if (recipeId.isEmpty) {
      setState(() => _error = 'This recipe has no server id.');
      return;
    }
    final loggedDate = widget.dateKey ?? _isoDate(DateTime.now());
    final mealType = widget.recipe.mealType.trim().isEmpty
        ? 'Meal'
        : widget.recipe.mealType.trim();
    final calories = _scaledInt('calories');
    if (calories <= 0) {
      setState(
        () => _error =
            'The catalogue has no usable calorie data for this recipe, so it '
            'cannot be logged honestly.',
      );
      return;
    }
    if (userId == null || userId.isEmpty) {
      setState(
        () => _error =
            'No signed-in account is attached to this session, so the recipe '
            'cannot be logged. Sign in again and retry.',
      );
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
    });

    final notes = _clip(
      'Recipe: ${widget.recipe.title} — $_servings of $_recipeServings servings',
      500,
    );

    try {
      final sync = widget.sync;
      if (sync != null) {
        await sync.logRecipeOfflineFirst(
          userId: userId,
          loggedDate: loggedDate,
          recipeId: recipeId,
          recipeTitle: widget.recipe.title,
          servings: _servings,
          recipeServings: _recipeServings,
          mealType: mealType,
          calories: calories,
          proteinGrams: _scaledInt('proteinGrams'),
          carbsGrams: _scaledInt('carbsGrams'),
          fatsGrams: _scaledInt('fatsGrams'),
          fiberGrams: _scaledFiber(),
          notes: notes,
        );
      } else {
        await widget.api.logNutritionRecipe(
          clientId: const Uuid().v4(),
          recipeId: recipeId,
          servings: _servings,
          mealType: mealType,
          loggedDate: loggedDate,
          notes: notes,
        );
      }
      if (!mounted) return;
      setState(() {
        _busy = false;
        _logged = true;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Logged ${_formatServings(_servings)} of '
            '${widget.recipe.title} ($calories kcal) to $loggedDate.',
          ),
        ),
      );
      Navigator.of(context).pop(true);
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = 'Could not log this recipe: ${error.message}';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = 'Could not log this recipe: $error';
      });
    }
  }

  Future<void> _addToGroceryList() async {
    if (_busy) return;
    final vault = widget.vault;
    final userId = widget.session?.userId ?? '';
    if (vault == null || userId.isEmpty) {
      setState(
        () => _error =
            'Local storage is unavailable, so the grocery list cannot be saved.',
      );
      return;
    }
    final ingredients = (widget.detail['ingredients'] as List? ?? const [])
        .whereType<Map>()
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: false);
    if (ingredients.isEmpty) {
      setState(
        () => _error =
            'The catalogue lists no ingredients for this recipe, so there is '
            'nothing to buy.',
      );
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final items = <GroceryItem>[];
      for (final ing in ingredients) {
        final name =
            (ing['foodName'] ?? ing['label'] ?? 'Ingredient').toString().trim();
        final grams = ((ing['quantityGrams'] as num?)?.toDouble() ?? 0) * _factor;
        if (name.isEmpty || grams <= 0) continue;
        final asKilograms = grams >= 1000;
        items.add(
          GroceryItem(
            id: const Uuid().v4(),
            name: name,
            quantity: asKilograms ? grams / 1000 : grams,
            unit: asKilograms ? 'kg' : 'g',
            category: GroceryCategory.fromName(name),
            recipeSourceId: widget.recipe.id,
            recipeSourceTitle: widget.recipe.title,
            createdAt: DateTime.now(),
            updatedAt: DateTime.now(),
          ),
        );
      }
      if (items.isEmpty) {
        setState(() {
          _busy = false;
          _error = 'No ingredient quantities are available for this recipe.';
        });
        return;
      }

      await GroceryListStore(vault, userId).addItems(items);
      if (!mounted) return;
      setState(() => _busy = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Added ${items.length} ingredient'
            '${items.length == 1 ? '' : 's'} to your grocery list.',
          ),
        ),
      );
      await Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => GroceryListScreen(vault: vault, userId: userId),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = 'Could not update the grocery list: $error';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final totals = _wholeTotals;
    final perServingCalories =
        (((totals['calories'] as num?)?.toDouble() ?? 0) / _recipeServings)
            .round();
    final selectedCalories = _scaledInt('calories');
    final videoUri = Uri.tryParse('${widget.detail['videoUrl'] ?? ''}'.trim());
    final hasVideo = videoUri != null && videoUri.isScheme('https') && videoUri.host.isNotEmpty;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: ForgeVisual.surface,
            borderRadius: BorderRadius.circular(ForgeVisual.rMd),
            border: Border.all(color: ForgeVisual.hairline),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Log servings',
                      style: ForgeVisual.body.copyWith(
                        fontWeight: FontWeight.w600,
                        fontSize: 13,
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: _busy
                        ? null
                        : () => setState(
                            () => _servings = (_servings - 0.5).clamp(0.5, 20),
                          ),
                    visualDensity: VisualDensity.compact,
                    icon: const Icon(Icons.remove_circle_outline, size: 20),
                    tooltip: 'Remove half a serving',
                  ),
                  SizedBox(
                    width: 56,
                    child: Text(
                      _formatServings(_servings),
                      textAlign: TextAlign.center,
                      style: ForgeVisual.body.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: _busy
                        ? null
                        : () => setState(
                            () => _servings = (_servings + 0.5).clamp(0.5, 20),
                          ),
                    visualDensity: VisualDensity.compact,
                    icon: const Icon(Icons.add_circle_outline, size: 20),
                    tooltip: 'Add half a serving',
                  ),
                ],
              ),
              const SizedBox(height: 2),
              Text(
                '$selectedCalories kcal · P${_scaledInt('proteinGrams')} '
                'C${_scaledInt('carbsGrams')} F${_scaledInt('fatsGrams')}'
                '${_scaledFiber() == null ? '' : ' · Fiber ${_scaledFiber()} g'}',
                style: ForgeVisual.label.copyWith(
                  color: ForgeVisual.textSecondary,
                  fontSize: 12,
                ),
              ),
              const SizedBox(height: 3),
              Text(
                '${_formatServings(_servings)} of $_recipeServings servings '
                '· $perServingCalories kcal per serving · '
                'calculated from catalogue ingredients',
                style: ForgeVisual.label.copyWith(
                  color: ForgeVisual.textTertiary,
                  fontSize: 10.5,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 10,
          runSpacing: 10,
          children: [
            FilledButton.icon(
              onPressed: (_busy || _logged) ? null : _addToDiary,
              icon: _busy
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.add_circle_outline, size: 18),
              label: Text(_logged ? 'Added to diary' : 'Add to food diary'),
            ),
            OutlinedButton.icon(
              onPressed: _busy ? null : _addToGroceryList,
              icon: const Icon(Icons.shopping_cart_outlined, size: 18),
              label: const Text('Add to grocery list'),
            ),
            if (hasVideo)
              OutlinedButton.icon(
                onPressed: _busy
                    ? null
                     : () => Navigator.of(context).push(
                           MaterialPageRoute<void>(
                             builder: (_) => RecipeVideoPlayerScreen(
                               videoUrl: videoUri.toString(),
                               recipeTitle: widget.recipe.title,
                             ),
                           ),
                         ),
                icon: const Icon(Icons.play_circle_outline, size: 18),
                label: const Text('Watch demo'),
              ),
          ],
        ),
        if (_error != null) ...[
          const SizedBox(height: 10),
          Text(
            _error!,
            style: ForgeVisual.label.copyWith(color: ForgeVisual.rose),
          ),
        ],
      ],
    );
  }
}

String _formatServings(double value) {
  if (value == value.roundToDouble()) return '${value.round()}';
  return value.toStringAsFixed(1);
}

String _isoDate(DateTime date) =>
    '${date.year.toString().padLeft(4, '0')}-'
    '${date.month.toString().padLeft(2, '0')}-'
    '${date.day.toString().padLeft(2, '0')}';

String addDays(String dateKey, int days) {
  final parsed = DateTime.tryParse(dateKey);
  if (parsed == null) return dateKey;
  final result = parsed.add(Duration(days: days));
  return _isoDate(result);
}

String _previousDateKey(String dateKey) {
  final parsed = DateTime.tryParse(dateKey);
  if (parsed == null) return dateKey;
  return _isoDate(parsed.subtract(const Duration(days: 1)));
}

String _clip(String value, int maxLength) =>
    value.length <= maxLength ? value : value.substring(0, maxLength);

String _fmt(Object? value) {
  if (value == null) return '—';
  if (value is num) {
    final rounded = value.roundToDouble();
    return value == rounded ? '${value.toInt()}' : value.toStringAsFixed(1);
  }
  return '$value';
}

String _shortDate(Object? value) {
  final raw = value?.toString().trim() ?? '';
  if (raw.isEmpty) return '';
  final parsed = DateTime.tryParse(raw)?.toLocal();
  if (parsed == null) return raw;
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return '${parsed.day} ${months[parsed.month - 1]} ${parsed.year}';
}

/// Dialog for entering a custom water amount.
class _CustomWaterDialog extends StatefulWidget {
  const _CustomWaterDialog({required this.onAdd});

  final Future<void> Function(int amountMl, {String? intakeType, String? bottlePreset}) onAdd;

  @override
  State<_CustomWaterDialog> createState() => _CustomWaterDialogState();
}

class _CustomWaterDialogState extends State<_CustomWaterDialog> {
  final _controller = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    final value = int.tryParse(_controller.text.trim());
    if (value == null || value < 25 || value > 5000) {
      setState(() => _error = 'Enter 25–5000 ml');
      return;
    }
    Navigator.pop(context);
    widget.onAdd(value, bottlePreset: 'Custom');
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Custom amount'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          TextField(
            controller: _controller,
            autofocus: true,
            keyboardType: TextInputType.number,
            decoration: InputDecoration(
              labelText: 'Amount (ml)',
              errorText: _error,
              hintText: 'e.g., 350',
            ),
            onSubmitted: (_) => _submit(),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: _submit,
          child: const Text('Add'),
        ),
      ],
    );
  }
}
