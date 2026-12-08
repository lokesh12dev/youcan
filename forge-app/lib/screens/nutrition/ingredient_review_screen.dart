import 'dart:async';

import 'package:flutter/material.dart';

import '../../services/api_client.dart';

class WeighedFood {
  const WeighedFood(this.food, this.grams);

  final Map<String, dynamic> food;
  final double grams;

  String get id => food['id'] as String;
  String get name => food['name'] as String;

  double? amount(String nutrient) {
    final per100 = food[nutrient];
    return per100 is num ? per100 * grams / 100 : null;
  }
}

/// Shared catalogue and portion editor for a private recipe or a planned meal.
class IngredientReviewScreen extends StatefulWidget {
  const IngredientReviewScreen.recipe({super.key, required this.api})
    : planMeal = null,
      plannedItems = const [],
      diaryDate = null,
      logUnavailableReason = null,
      onLogMeal = null,
      onShopMeal = null;

  const IngredientReviewScreen.plan({
    super.key,
    required this.api,
    required this.planMeal,
    required this.plannedItems,
    required this.diaryDate,
    required this.logUnavailableReason,
    required this.onLogMeal,
    required this.onShopMeal,
  });

  final ForgeApiClient api;
  final String? planMeal;
  final List<String> plannedItems;
  final String? diaryDate;
  final String? logUnavailableReason;
  final Future<void> Function(List<WeighedFood>)? onLogMeal;
  final Future<void> Function(List<WeighedFood>)? onShopMeal;

  @override
  State<IngredientReviewScreen> createState() => _IngredientReviewScreenState();
}

class _IngredientReviewScreenState extends State<IngredientReviewScreen> {
  final _form = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _method = TextEditingController();
  final _servings = TextEditingController(text: '1');
  final _weights = <String, TextEditingController>{};
  final _selected = <String, Map<String, dynamic>>{};
  final _search = TextEditingController();
  List<Map<String, dynamic>> _results = [];
  Timer? _debounce;
  int _generation = 0;
  bool _searching = false;
  bool _saving = false;
  String? _searchError;
  String? _error;
  String _mealType = 'Lunch';

  bool get _isRecipe => widget.planMeal == null;

  @override
  void dispose() {
    _debounce?.cancel();
    for (final controller in [_title, _method, _servings, _search, ..._weights.values]) {
      controller.dispose();
    }
    super.dispose();
  }

  void _onQueryChanged(String query) {
    _debounce?.cancel();
    final generation = ++_generation;
    final term = query.trim();
    setState(() {
      _results = [];
      _searchError = null;
      _searching = term.isNotEmpty;
    });
    if (term.isNotEmpty) {
      _debounce = Timer(const Duration(milliseconds: 300), () => _find(term, generation));
    }
  }

  Future<void> _find(String query, int generation) async {
    try {
      final page = await widget.api.searchNutritionFoods(query: query, limit: 12);
      if (!mounted || generation != _generation) return;
      setState(() {
        _results = (page['items'] as List? ?? const [])
            .whereType<Map<String, dynamic>>()
            .where((food) => food['id'] is String && food['name'] is String)
            .toList();
        _searching = false;
      });
    } on ApiException catch (error) {
      if (!mounted || generation != _generation) return;
      setState(() {
        _searchError = error.message;
        _searching = false;
      });
    }
  }

  double? _parseWeight(String? input) {
    final grams = double.tryParse(input?.trim() ?? '');
    if (grams == null || !grams.isFinite || grams < 1 || grams > 3000) return null;
    return double.parse(grams.toStringAsFixed(1));
  }

  List<WeighedFood> get _weighedFoods => [
    for (final entry in _selected.entries)
      if (_parseWeight(_weights[entry.key]!.text) case final grams?)
        WeighedFood(entry.value, grams),
  ];

  void _select(Map<String, dynamic> food) {
    final id = food['id'] as String;
    if (_selected.containsKey(id) || _selected.length >= 30) return;
    _search.clear();
    _onQueryChanged('');
    FocusScope.of(context).unfocus();
    setState(() {
      _selected[id] = food;
      _weights.putIfAbsent(id, TextEditingController.new);
      _error = null;
    });
  }

  Future<void> _submit({bool shopping = false}) async {
    if (_saving || !_form.currentState!.validate()) return;
    final foods = _weighedFoods;
    if (foods.isEmpty) {
      setState(() => _error = 'Add at least one food and enter its weight.');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    FocusScope.of(context).unfocus();
    try {
      if (_isRecipe) {
        final created = await widget.api.createNutritionRecipe(
          title: _title.text.trim(),
          mealType: _mealType,
          servings: int.parse(_servings.text.trim()),
          instructions: _method.text.trim(),
          ingredients: [
            for (final food in foods) {'foodId': food.id, 'grams': food.grams},
          ],
        );
        if (mounted) Navigator.pop(context, created);
      } else if (shopping) {
        await widget.onShopMeal!(foods);
      } else {
        await widget.onLogMeal!(foods);
        if (mounted) Navigator.pop(context, true);
      }
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } on StateError catch (error) {
      if (mounted) setState(() => _error = error.message.toString());
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not save. Try again.');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final foods = _weighedFoods;
    final kcal = foods.map((food) => food.amount('caloriesPer100')).toList();
    return Scaffold(
      appBar: AppBar(title: Text(_isRecipe ? 'New recipe' : 'Review ${widget.planMeal}')),
      body: SafeArea(
        child: Form(
          key: _form,
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              if (_isRecipe) ...[
                const Text('Your recipe is private. Enter ingredient weights for the whole recipe.'),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _title,
                  enabled: !_saving,
                  maxLength: 120,
                  decoration: const InputDecoration(labelText: 'Recipe name'),
                  validator: (value) => (value?.trim().length ?? 0) < 3 ? 'Enter at least 3 characters' : null,
                ),
                DropdownButtonFormField<String>(
                  initialValue: _mealType,
                  decoration: const InputDecoration(labelText: 'Meal type'),
                  items: [
                    for (final meal in ['Breakfast', 'Lunch', 'Dinner', 'Snack'])
                      DropdownMenuItem(value: meal, child: Text(meal)),
                  ],
                  onChanged: _saving ? null : (value) => setState(() => _mealType = value!),
                ),
                TextFormField(
                  controller: _servings,
                  enabled: !_saving,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Servings'),
                  validator: (value) {
                    final count = int.tryParse(value?.trim() ?? '');
                    return count == null || count < 1 || count > 20 ? 'Enter 1–20 servings' : null;
                  },
                ),
                TextFormField(
                  controller: _method,
                  enabled: !_saving,
                  maxLength: 4000,
                  minLines: 2,
                  maxLines: 5,
                  decoration: const InputDecoration(labelText: 'Method · one step per line'),
                  validator: (value) => (value ?? '').trim().isEmpty ? 'Add your preparation steps' : null,
                ),
              ] else ...[
                const Text('Planned foods', style: TextStyle(fontWeight: FontWeight.bold)),
                for (final item in widget.plannedItems) Text('• $item'),
                const SizedBox(height: 12),
                Text(
                  'Choose the foods and portions you actually ate for ${widget.diaryDate}. '
                  'Search for a different food if you made a substitution. '
                  'You can also add the selected foods to your grocery list without logging them.',
                ),
              ],
              const SizedBox(height: 16),
              TextField(
                controller: _search,
                enabled: !_saving && _selected.length < 30,
                onChanged: _onQueryChanged,
                decoration: const InputDecoration(
                  prefixIcon: Icon(Icons.search),
                  labelText: 'Find a food · Tamil or English',
                ),
              ),
              if (_searching) const LinearProgressIndicator(),
              if (_searchError != null)
                ListTile(title: Text(_searchError!), trailing: TextButton(
                  onPressed: () => _onQueryChanged(_search.text),
                  child: const Text('Retry'),
                ))
              else if (!_searching && _search.text.trim().isNotEmpty && _results.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Text('No matching foods. Try another name.'),
                ),
              for (final food in _results)
                ListTile(
                  title: Text(food['name'] as String),
                  subtitle: food['nameTa'] is String ? Text(food['nameTa'] as String) : null,
                  trailing: const Icon(Icons.add_circle_outline),
                  enabled: !_saving && !_selected.containsKey(food['id']),
                  onTap: () => _select(food),
                ),
              if (_selected.isNotEmpty) ...[
                const Divider(),
                for (final entry in _selected.entries)
                  Row(
                    key: ValueKey(entry.key),
                    children: [
                      Expanded(child: Text(entry.value['name'] as String)),
                      SizedBox(
                        width: 115,
                        child: TextFormField(
                          controller: _weights[entry.key],
                          enabled: !_saving,
                          decoration: const InputDecoration(labelText: 'Weight (g)'),
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          validator: (value) => _parseWeight(value) == null ? 'Enter 1–3000 g' : null,
                          onChanged: (_) => setState(() {}),
                        ),
                      ),
                      IconButton(
                        tooltip: 'Remove ${entry.value['name']}',
                        onPressed: _saving ? null : () => setState(() => _selected.remove(entry.key)),
                        icon: const Icon(Icons.remove_circle_outline),
                      ),
                    ],
                  ),
              ],
              if (foods.isNotEmpty && kcal.every((value) => value != null))
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Text('${kcal.fold<double>(0, (sum, value) => sum + value!).round()} kcal '
                    '· calculated from selected foods'),
                ),
              if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!)),
              const SizedBox(height: 16),
              if (_saving) const LinearProgressIndicator(),
              if (!_isRecipe && widget.onLogMeal == null)
                Text(widget.logUnavailableReason!),
              FilledButton(
                onPressed: _saving || (!_isRecipe && widget.onLogMeal == null) ? null : _submit,
                child: Text(_isRecipe ? 'Save private recipe' : 'Confirm and log as eaten'),
              ),
              if (widget.onShopMeal != null)
                OutlinedButton.icon(
                  onPressed: _saving ? null : () => _submit(shopping: true),
                  icon: const Icon(Icons.shopping_cart_outlined),
                  label: const Text('Add selected foods to grocery list'),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
