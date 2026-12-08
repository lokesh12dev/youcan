// Persistence and consolidation for the client grocery list.
//
// The list lives in the offline vault (client-owned data, not server
// authoritative), so adding the same ingredient from two recipes must merge
// into one line with a summed quantity instead of creating duplicates.
import 'package:uuid/uuid.dart';

import '../core/storage/offline_vault.dart';
import '../models/grocery_models.dart';

class GroceryListStore {
  const GroceryListStore(this.vault, this.userId);

  final OfflineVault? vault;
  final String userId;

  static const defaultListId = 'default_grocery_list';
  static const defaultListName = 'My Grocery List';

  GroceryList load() {
    final json = vault?.loadJsonMap('grocery_list_v2_$userId');
    if (json != null && json.isNotEmpty) {
      return GroceryList.fromJson(json);
    }
    return GroceryList(
      id: defaultListId,
      name: defaultListName,
      items: const [],
      createdAt: DateTime.now(),
      updatedAt: DateTime.now(),
    );
  }

  Future<void> save(GroceryList list) async {
    final vault = this.vault;
    if (vault == null || !vault.isOpen || userId.isEmpty) {
      throw StateError('Signed-in grocery storage is unavailable.');
    }
    await vault.saveJsonMap(
      'grocery_list_v2_$userId',
      list.copyWith(updatedAt: DateTime.now()).toJson(),
    );
  }

  /// Merges [incoming] into the stored list, consolidating compatible units.
  Future<GroceryList> addItems(Iterable<GroceryItem> incoming) async {
    final current = load();
    final merged = consolidate([...current.items, ...incoming]);
    final next = current.copyWith(items: merged, updatedAt: DateTime.now());
    await save(next);
    return next;
  }

  /// Combines lines that describe the same ingredient in compatible units.
  /// Mass (g/kg), volume (ml/l) and count (pcs/pack) are converted to a base
  /// unit before summing; incompatible dimensions are kept separate.
  static List<GroceryItem> consolidate(Iterable<GroceryItem> items) {
    final result = <GroceryItem>[];
    final indexByKey = <String, int>{};

    for (final item in items) {
      final key = _consolidationKey(item);
      final existingIndex = indexByKey[key];
      if (existingIndex == null) {
        indexByKey[key] = result.length;
        result.add(_normalized(item));
      } else {
        result[existingIndex] = _merge(result[existingIndex], item);
      }
    }
    return result;
  }

  static GroceryItem _merge(GroceryItem existing, GroceryItem incoming) {
    final dimension =
        _dimensionOf(existing.unit) ?? _dimensionOf(incoming.unit);
    double quantity;
    String unit;
    if (dimension == null) {
      quantity = existing.quantity + incoming.quantity;
      unit = _canonicalUnit(existing.unit);
    } else if (dimension == 'count') {
      quantity = existing.quantity + incoming.quantity;
      unit = _canonicalUnit(existing.unit);
    } else {
      final base = _toBase(existing.quantity, existing.unit) +
          _toBase(incoming.quantity, incoming.unit);
      if (dimension == 'mass') {
        quantity = base >= 1000 ? base / 1000 : base;
        unit = base >= 1000 ? 'kg' : 'g';
      } else {
        quantity = base >= 1000 ? base / 1000 : base;
        unit = base >= 1000 ? 'L' : 'ml';
      }
    }

    return GroceryItem(
      id: existing.id,
      name: existing.name,
      quantity: quantity,
      unit: unit,
      category: existing.category == GroceryCategory.other
          ? incoming.category
          : existing.category,
      recipeSourceId: existing.recipeSourceId ?? incoming.recipeSourceId,
      recipeSourceTitle: _joinSources(
        existing.recipeSourceTitle,
        incoming.recipeSourceTitle,
      ),
      planSourceId: existing.planSourceId ?? incoming.planSourceId,
      planSourceTitle: _joinSources(
        existing.planSourceTitle,
        incoming.planSourceTitle,
      ),
      checked: existing.checked && incoming.checked,
      createdAt: existing.createdAt,
      updatedAt: DateTime.now(),
      notes: existing.notes ?? incoming.notes,
    );
  }

  static GroceryItem _normalized(GroceryItem item) {
    return GroceryItem(
      id: item.id.isEmpty ? const Uuid().v4() : item.id,
      name: item.name.trim(),
      quantity: item.quantity,
      unit: _canonicalUnit(item.unit),
      category: item.category,
      recipeSourceId: item.recipeSourceId,
      recipeSourceTitle: item.recipeSourceTitle,
      planSourceId: item.planSourceId,
      planSourceTitle: item.planSourceTitle,
      checked: item.checked,
      createdAt: item.createdAt ?? DateTime.now(),
      updatedAt: item.updatedAt ?? DateTime.now(),
      notes: item.notes,
    );
  }

  static String _consolidationKey(GroceryItem item) {
    final dimension = _dimensionOf(item.unit);
    final unitKey = dimension == 'count'
        ? _canonicalUnit(item.unit).toLowerCase()
        : (dimension ?? _canonicalUnit(item.unit).toLowerCase());
    return '${_normalizedName(item.name)}|$unitKey|${item.checked}';
  }

  static String _normalizedName(String name) {
    final normalized = name.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');
    const aliases = {
      'eggs': 'egg',
      'tomatoes': 'tomato',
      'potatoes': 'potato',
      'onions': 'onion',
      'carrots': 'carrot',
      'chapatis': 'chapati',
      'idlis': 'idli',
      'dosas': 'dosa',
      'bananas': 'banana',
      'apples': 'apple',
      'mangoes': 'mango',
      'oranges': 'orange',
      'lemons': 'lemon',
      'cucumbers': 'cucumber',
      'peanuts': 'peanut',
      'almonds': 'almond',
      'cashews': 'cashew',
      'walnuts': 'walnut',
    };
    return aliases[normalized] ?? normalized;
  }

  static String? _dimensionOf(String unit) {
    switch (unit.trim().toLowerCase()) {
      case 'g':
      case 'gram':
      case 'grams':
      case 'kg':
      case 'kilogram':
      case 'kilograms':
        return 'mass';
      case 'ml':
      case 'millilitre':
      case 'milliliter':
      case 'l':
      case 'litre':
      case 'liter':
        return 'volume';
      case 'pcs':
      case 'pc':
      case 'piece':
      case 'pieces':
      case 'pack':
      case 'packs':
        return 'count';
      default:
        return null;
    }
  }

  static double _toBase(double quantity, String unit) {
    switch (unit.trim().toLowerCase()) {
      case 'kg':
      case 'kilogram':
      case 'kilograms':
      case 'l':
      case 'litre':
      case 'liter':
        return quantity * 1000;
      default:
        return quantity;
    }
  }

  static String _canonicalUnit(String unit) {
    final lower = unit.trim().toLowerCase();
    switch (lower) {
      case 'gram':
      case 'grams':
        return 'g';
      case 'kilogram':
      case 'kilograms':
        return 'kg';
      case 'millilitre':
      case 'milliliter':
        return 'ml';
      case 'litre':
      case 'liter':
        return 'L';
      case 'pc':
      case 'piece':
      case 'pieces':
        return 'pcs';
      case 'packs':
        return 'pack';
      default:
        return unit.trim().isEmpty ? 'pcs' : unit.trim();
    }
  }

  static String? _joinSources(String? existing, String? incoming) {
    final values = <String>{
      if (existing != null && existing.trim().isNotEmpty)
        ...existing.split(', ').where((value) => value.trim().isNotEmpty),
      if (incoming != null && incoming.trim().isNotEmpty)
        ...incoming.split(', ').where((value) => value.trim().isNotEmpty),
    };
    return values.isEmpty ? null : values.join(', ');
  }
}
