// Grocery list data models for the YOUCAN nutrition system.
import 'package:flutter/material.dart';

/// Represents a single item in the grocery list.
@immutable
class GroceryItem {
  const GroceryItem({
    required this.id,
    required this.name,
    required this.quantity,
    required this.unit,
    required this.category,
    this.recipeSourceId,
    this.recipeSourceTitle,
    this.planSourceId,
    this.planSourceTitle,
    this.checked = false,
    this.createdAt,
    this.updatedAt,
    this.notes,
  });

  final String id;
  final String name;
  final double quantity;
  final String unit;
  final GroceryCategory category;
  final String? recipeSourceId;
  final String? recipeSourceTitle;
  final String? planSourceId;
  final String? planSourceTitle;
  final bool checked;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final String? notes;

  GroceryItem copyWith({
    String? id,
    String? name,
    double? quantity,
    String? unit,
    GroceryCategory? category,
    String? recipeSourceId,
    String? recipeSourceTitle,
    String? planSourceId,
    String? planSourceTitle,
    bool? checked,
    DateTime? createdAt,
    DateTime? updatedAt,
    String? notes,
  }) {
    return GroceryItem(
      id: id ?? this.id,
      name: name ?? this.name,
      quantity: quantity ?? this.quantity,
      unit: unit ?? this.unit,
      category: category ?? this.category,
      recipeSourceId: recipeSourceId ?? this.recipeSourceId,
      recipeSourceTitle: recipeSourceTitle ?? this.recipeSourceTitle,
      planSourceId: planSourceId ?? this.planSourceId,
      planSourceTitle: planSourceTitle ?? this.planSourceTitle,
      checked: checked ?? this.checked,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      notes: notes ?? this.notes,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'quantity': quantity,
        'unit': unit,
        'category': category.index,
        'recipeSourceId': recipeSourceId,
        'recipeSourceTitle': recipeSourceTitle,
        'planSourceId': planSourceId,
        'planSourceTitle': planSourceTitle,
        'checked': checked,
        'createdAt': createdAt?.toIso8601String(),
        'updatedAt': updatedAt?.toIso8601String(),
        'notes': notes,
      };

  static GroceryItem fromJson(Map<String, dynamic> json) => GroceryItem(
        id: json['id'] as String,
        name: json['name'] as String,
        quantity: (json['quantity'] as num).toDouble(),
        unit: json['unit'] as String,
        category: GroceryCategory.values[json['category'] as int],
        recipeSourceId: json['recipeSourceId'] as String?,
        recipeSourceTitle: json['recipeSourceTitle'] as String?,
        planSourceId: json['planSourceId'] as String?,
        planSourceTitle: json['planSourceTitle'] as String?,
        checked: json['checked'] as bool? ?? false,
        createdAt: json['createdAt'] != null ? DateTime.parse(json['createdAt'] as String) : null,
        updatedAt: json['updatedAt'] != null ? DateTime.parse(json['updatedAt'] as String) : null,
        notes: json['notes'] as String?,
      );

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is GroceryItem &&
          runtimeType == other.runtimeType &&
          id == other.id;

  @override
  int get hashCode => id.hashCode;

  @override
  String toString() => 'GroceryItem(id: $id, name: $name, quantity: $quantity $unit, category: $category, checked: $checked)';
}

/// Grocery item categories for organization.
enum GroceryCategory {
  vegetables('Vegetables', Icons.eco_outlined),
  fruits('Fruits', Icons.apple_outlined),
  grains('Grains', Icons.grain_outlined),
  pulses('Pulses & Legumes', Icons.grass_outlined),
  dairy('Dairy', Icons.egg_outlined),
  eggs('Eggs', Icons.egg_alt_outlined),
  meatSeafood('Meat & Seafood', Icons.set_meal_outlined),
  nutsSeeds('Nuts & Seeds', Icons.nature_outlined),
  spices('Spices & Condiments', Icons.kitchen_outlined),
  other('Other', Icons.category_outlined);

  const GroceryCategory(this.label, this.icon);
  final String label;
  final IconData icon;

  static GroceryCategory fromName(String name) {
    final lower = name.toLowerCase();
    if (lower.contains('veg') || lower.contains('green') || lower.contains('leaf')) return vegetables;
    if (lower.contains('fruit') || lower.contains('apple') || lower.contains('banana') || lower.contains('mango') || lower.contains('berry')) return fruits;
    if (lower.contains('rice') || lower.contains('grain') || lower.contains('wheat') || lower.contains('millet') || lower.contains('bread') || lower.contains('chapati') || lower.contains('oats')) return grains;
    if (lower.contains('dal') || lower.contains('lentil') || lower.contains('bean') || lower.contains('chickpea') || lower.contains('pulse') || lower.contains('chana') || lower.contains('rajma') || lower.contains('moong') || lower.contains('toor')) return pulses;
    if (lower.contains('milk') || lower.contains('curd') || lower.contains('yogurt') || lower.contains('cheese') || lower.contains('paneer') || lower.contains('butter') || lower.contains('ghee')) return dairy;
    if (lower.contains('egg')) return eggs;
    if (lower.contains('chicken') || lower.contains('mutton') || lower.contains('fish') || lower.contains('meat') || lower.contains('seafood') || lower.contains('prawn') || lower.contains('shrimp')) return meatSeafood;
    if (lower.contains('nut') || lower.contains('almond') || lower.contains('peanut') || lower.contains('cashew') || lower.contains('seed') || lower.contains('flax') || lower.contains('chia') || lower.contains('walnut')) return nutsSeeds;
    if (lower.contains('spice') || lower.contains('masala') || lower.contains('turmeric') || lower.contains('cumin') || lower.contains('coriander') || lower.contains('chilli') || lower.contains('pepper') || lower.contains('salt') || lower.contains('garam')) return spices;
    return other;
  }
}

/// A complete grocery list.
@immutable
class GroceryList {
  const GroceryList({
    required this.id,
    required this.name,
    required this.items,
    this.createdAt,
    this.updatedAt,
  });

  final String id;
  final String name;
  final List<GroceryItem> items;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  int get totalItems => items.length;
  int get checkedItems => items.where((i) => i.checked).length;
  int get uncheckedItems => items.where((i) => !i.checked).length;
  bool get isComplete => items.isNotEmpty && items.every((i) => i.checked);

  GroceryList copyWith({
    String? id,
    String? name,
    List<GroceryItem>? items,
    DateTime? createdAt,
    DateTime? updatedAt,
  }) {
    return GroceryList(
      id: id ?? this.id,
      name: name ?? this.name,
      items: items ?? this.items,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'items': items.map((i) => i.toJson()).toList(),
        'createdAt': createdAt?.toIso8601String(),
        'updatedAt': updatedAt?.toIso8601String(),
      };

  static GroceryList fromJson(Map<String, dynamic> json) => GroceryList(
        id: json['id'] as String,
        name: json['name'] as String,
        items: (json['items'] as List? ?? const [])
            .whereType<Map>()
            .map((i) => GroceryItem.fromJson(Map<String, dynamic>.from(i)))
            .toList(growable: false),
        createdAt: json['createdAt'] != null ? DateTime.parse(json['createdAt'] as String) : null,
        updatedAt: json['updatedAt'] != null ? DateTime.parse(json['updatedAt'] as String) : null,
      );
}

/// Consolidated ingredient for grocery list (combines quantities from multiple recipes).
@immutable
class ConsolidatedIngredient {
  const ConsolidatedIngredient({
    required this.name,
    required this.totalQuantity,
    required this.unit,
    required this.category,
    this.recipeSources = const [],
    this.planSources = const [],
  });

  final String name;
  final double totalQuantity;
  final String unit;
  final GroceryCategory category;
  final List<String> recipeSources;
  final List<String> planSources;

  GroceryItem toGroceryItem({String? id}) => GroceryItem(
        id: id ?? 'grocery_${DateTime.now().millisecondsSinceEpoch}',
        name: name,
        quantity: totalQuantity,
        unit: unit,
        category: category,
        recipeSourceTitle: recipeSources.isNotEmpty ? recipeSources.join(', ') : null,
        planSourceTitle: planSources.isNotEmpty ? planSources.join(', ') : null,
      );
}