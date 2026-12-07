import 'package:flutter/material.dart';

import '../../services/api_client.dart';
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
    );
  }

  final String id;
  final String mealType;
  final String itemName;
  final int calories;
  final int proteinGrams;
  final int carbsGrams;
  final int fatsGrams;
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
}

/// Today's totals, derived only from logged entries.
@immutable
class NutritionTotals {
  const NutritionTotals({
    required this.calories,
    required this.proteinGrams,
    required this.carbsGrams,
    required this.fatsGrams,
  });

  factory NutritionTotals.from(Iterable<FoodEntry> entries) {
    var kcal = 0;
    var protein = 0;
    var carbs = 0;
    var fat = 0;
    for (final entry in entries) {
      kcal += entry.calories;
      protein += entry.proteinGrams;
      carbs += entry.carbsGrams;
      fat += entry.fatsGrams;
    }
    return NutritionTotals(
      calories: kcal,
      proteinGrams: protein,
      carbsGrams: carbs,
      fatsGrams: fat,
    );
  }

  final int calories;
  final int proteinGrams;
  final int carbsGrams;
  final int fatsGrams;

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
  });

  final NutritionTotals totals;

  /// Only supplied when the user actually has a calorie goal. Never defaulted.
  final int? calorieGoal;
  final int targetProtein;
  final int targetCarbs;
  final int targetFats;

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
    this.onDelete,
  });

  final FoodEntry entry;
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
                  '${entry.mealType} · P${entry.proteinGrams} C${entry.carbsGrams} F${entry.fatsGrams}',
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
          if (onDelete != null) ...[
            const SizedBox(width: 4),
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
  const RecipeTile({super.key, required this.recipe});

  final RecipeEntry recipe;

  @override
  Widget build(BuildContext context) {
    return Container(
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
  });

  final ForgeApiClient api;
  final int? calorieGoal;
  final DateTime? initialDate;

  @override
  State<NutritionScreen> createState() => _NutritionScreenState();
}

class _NutritionScreenState extends State<NutritionScreen> {
  late DateTime _date;
  bool _loading = true;
  String? _error;
  int? _serverCalorieGoal;
  List<FoodEntry> _entries = const [];
  List<RecipeEntry> _recipes = const [];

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

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final logs = await widget.api.fetchLearnList(
        'food-logs',
        queryParameters: {'date': _dateKey},
      );
      final recipes = await widget.api.fetchLearnList('recipes');
      int? targetCalories;
      if (widget.calorieGoal == null) {
        try {
          final target = await widget.api.fetchNutritionTargets();
          final raw = (target?['dailyCalories'] as num?)?.toInt();
          if (raw != null && raw > 0) targetCalories = raw;
        } on ApiException {
          // Keep null goal cleanly offline
        }
      }
      if (!mounted) return;
      setState(() {
        _entries = logs.map(FoodEntry.fromJson).toList(growable: false);
        _recipes = recipes.map(RecipeEntry.fromJson).toList(growable: false);
        _serverCalorieGoal = targetCalories;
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
    try {
      await widget.api.deleteFoodLog(entry.id);
      await _load();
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
      builder: (context) => _AddFoodSheet(api: widget.api),
    );
    if (draft == null) return;
    try {
      await widget.api.logFood(
        mealType: draft.mealType,
        itemName: draft.itemName,
        calories: draft.calories,
        proteinGrams: draft.proteinGrams,
        carbsGrams: draft.carbsGrams,
        fatsGrams: draft.fatsGrams,
        loggedDate: _dateKey,
      );
      await _load();
    } on ApiException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final totals = NutritionTotals.from(_entries);
    return ForgeScaffold(
      title: 'Nutrition',
      subtitle: _dateKey,
      showBack: true,
      glow: ForgeVisual.moss,
      actions: [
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
              ),
            const SizedBox(height: 24),
            ForgeSectionHeader(
              'Journal',
              actionLabel: _entries.isEmpty ? null : '${_entries.length} entries',
            ),
            if (!_loading && _entries.isEmpty)
              const ForgeEmptyState(
                title: 'Nothing logged yet',
                message:
                    'Meals you add appear here with their measured macros. '
                    'Nothing is filled in for you.',
                icon: ForgeAssets.iCalories,
              )
            else
              for (final entry in _entries)
                FoodLogTile(entry: entry, onDelete: () => _delete(entry)),
            const SizedBox(height: 20),
            const ForgeSectionHeader('Recipes'),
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
                  itemBuilder: (context, index) =>
                      RecipeTile(recipe: _recipes[index]),
                ),
              ),
          ],
        ),
      ),
    );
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
  const _AddFoodSheet({required this.api});

  final ForgeApiClient api;

  @override
  State<_AddFoodSheet> createState() => _AddFoodSheetState();
}

class _IndianQuickFood {
  const _IndianQuickFood(
    this.name,
    this.source,
    this.kcal,
    this.protein,
    this.carbs,
    this.fats,
  );
  final String name;
  final String source;
  final int kcal;
  final int protein;
  final int carbs;
  final int fats;
}

const _indianQuickFoods = <_IndianQuickFood>[
  _IndianQuickFood('3 Idli + Sambar', 'IFCT India', 260, 9, 48, 3),
  _IndianQuickFood('2 Masala Dosa + Chutney', 'IFCT India', 420, 10, 62, 14),
  _IndianQuickFood('150g Paneer Tikka', 'Curated', 310, 22, 6, 22),
  _IndianQuickFood('1 Bowl Dal Tadka + Rice', 'IFCT India', 390, 14, 64, 8),
  _IndianQuickFood('200g Grilled Chicken + Rice', 'Curated', 430, 38, 46, 9),
  _IndianQuickFood('3 Whole Egg Bhurji + 2 Roti', 'IFCT India', 460, 24, 42, 21),
];

class _AddFoodSheetState extends State<_AddFoodSheet> {
  final _name = TextEditingController();
  final _calories = TextEditingController();
  final _protein = TextEditingController();
  final _carbs = TextEditingController();
  final _fats = TextEditingController();
  final _barcode = TextEditingController();
  String _meal = 'Breakfast';
  String _provenance = 'Manual';
  bool _lookupBusy = false;
  String? _error;

  static const _meals = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

  @override
  void dispose() {
    _name.dispose();
    _calories.dispose();
    _protein.dispose();
    _carbs.dispose();
    _fats.dispose();
    _barcode.dispose();
    super.dispose();
  }

  void _applyPreset(_IndianQuickFood item) {
    setState(() {
      _name.text = item.name;
      _calories.text = '${item.kcal}';
      _protein.text = '${item.protein}';
      _carbs.text = '${item.carbs}';
      _fats.text = '${item.fats}';
      _provenance = item.source;
      _error = null;
    });
  }

  Future<void> _lookupBarcode() async {
    final code = _barcode.text.trim();
    if (code.length < 4) {
      setState(() => _error = 'Enter a valid barcode number to look up.');
      return;
    }
    setState(() {
      _lookupBusy = true;
      _error = null;
    });
    try {
      final res = await widget.api.lookupBarcode(code);
      if (!mounted) return;
      final item = res['item'] is Map ? Map<String, dynamic>.from(res['item'] as Map) : res;
      setState(() {
        _lookupBusy = false;
        _name.text = (item['name'] ?? item['itemName'] ?? 'Scanned Product ($code)').toString();
        _calories.text = '${(item['calories'] as num?)?.round() ?? 0}';
        _protein.text = '${(item['proteinGrams'] as num?)?.round() ?? 0}';
        _carbs.text = '${(item['carbsGrams'] as num?)?.round() ?? 0}';
        _fats.text = '${(item['fatsGrams'] as num?)?.round() ?? 0}';
        _provenance = 'Barcode API';
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _lookupBusy = false;
        _error = e.message;
      });
    }
  }

  void _submit() {
    final name = _name.text.trim();
    final calories = int.tryParse(_calories.text.trim());
    if (name.isEmpty) {
      setState(() => _error = 'Enter what you ate.');
      return;
    }
    if (calories == null || calories < 0 || calories > 20000) {
      setState(() => _error = 'Enter calories between 0 and 20000.');
      return;
    }
    int macro(TextEditingController controller) {
      final value = int.tryParse(controller.text.trim()) ?? 0;
      if (value < 0 || value > 2000) return 0;
      return value;
    }

    Navigator.of(context).pop(
      FoodEntry(
        id: '',
        mealType: _meal,
        itemName: name,
        calories: calories,
        proteinGrams: macro(_protein),
        carbsGrams: macro(_carbs),
        fatsGrams: macro(_fats),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final insets = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + insets),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Log a meal', style: ForgeVisual.headline),
            const SizedBox(height: 4),
            Text(
              'Source: $_provenance · Editable macros · Camera scan requires physical camera device',
              style: ForgeVisual.label.copyWith(color: ForgeVisual.textTertiary, fontSize: 11),
            ),
            const SizedBox(height: 12),
            SizedBox(
              height: 36,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _indianQuickFoods.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (_, idx) {
                  final f = _indianQuickFoods[idx];
                  return ActionChip(
                    key: Key('nutrition-preset-$idx'),
                    label: Text('${f.name} (${f.kcal})', style: const TextStyle(fontSize: 11.5)),
                    onPressed: () => _applyPreset(f),
                  );
                },
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _SheetField(
                    controller: _barcode,
                    label: 'Barcode lookup (optional)',
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton(
                  onPressed: _lookupBusy ? null : _lookupBarcode,
                  child: _lookupBusy
                      ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Text('Lookup'),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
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
            _SheetField(controller: _name, label: 'What did you eat?'),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _SheetField(
                    controller: _calories,
                    label: 'Calories',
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
            const SizedBox(height: 12),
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
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(
                _error!,
                style: ForgeVisual.label.copyWith(color: ForgeVisual.rose),
              ),
            ],
            const SizedBox(height: 20),
            ForgePrimaryButton(label: 'Save entry', onPressed: _submit),
          ],
        ),
      ),
    );
  }
}

class _SheetField extends StatelessWidget {
  const _SheetField({
    required this.controller,
    required this.label,
    this.numeric = false,
  });

  final TextEditingController controller;
  final String label;
  final bool numeric;

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: controller,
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
