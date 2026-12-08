// Grocery list screen with full CRUD operations and persistence.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:uuid/uuid.dart';
import '../../core/storage/offline_vault.dart';
import '../../models/grocery_models.dart';
import '../../services/grocery_list_store.dart';
import '../../visual/tokens/forge_visual_tokens.dart';
import '../../visual/widgets/forge_scaffold.dart';
import '../../visual/widgets/forge_components.dart';

class GroceryListScreen extends StatefulWidget {
  const GroceryListScreen({
    super.key,
    required this.vault,
    required this.userId,
  });

  final OfflineVault vault;
  final String userId;

  @override
  State<GroceryListScreen> createState() => _GroceryListScreenState();
}

class _GroceryListScreenState extends State<GroceryListScreen> {
  late final GroceryListStore _store = GroceryListStore(widget.vault, widget.userId);
  GroceryList? _loadedList;
  GroceryList get _list => _loadedList!;
  bool _loading = true;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadList();
  }

  Future<void> _loadList() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final loaded = _store.load();
      if (!mounted) return;
      setState(() {
        _loadedList = loaded;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Failed to load grocery list: $e';
        _loading = false;
      });
    }
  }

  Future<bool> _saveItems(Iterable<GroceryItem> items) async {
    if (_saving) return false;
    final next = _list.copyWith(items: items.toList());
    setState(() => _saving = true);
    try {
      await _store.save(next);
      if (mounted) setState(() => _loadedList = next);
      return true;
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not save the grocery list. Try again.')),
        );
      }
      return false;
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _toggleCheck(String id) {
    unawaited(_saveItems(_list.items.map(
      (item) => item.id == id ? item.copyWith(checked: !item.checked) : item,
    )));
  }

  void _updateQuantity(String id, double newQuantity) {
    if (!newQuantity.isFinite || newQuantity <= 0) return;
    unawaited(_saveItems(_list.items.map(
      (item) => item.id == id ? item.copyWith(quantity: newQuantity) : item,
    )));
  }

  Future<void> _clearChecked() async {
    final removed = _list.checkedItems;
    final saved = await _saveItems(_list.items.where((item) => !item.checked));
    if (!saved || !mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Cleared $removed purchased item${removed == 1 ? '' : 's'}')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final list = _loadedList;

    return ForgeScaffold(
      title: 'Grocery List',
      subtitle: list == null ? null : '${list.uncheckedItems} to buy · ${list.checkedItems} done',
      showBack: true,
      glow: ForgeVisual.moss,
      actions: [
        if (list != null && list.items.isNotEmpty)
          IconButton(
            tooltip: 'Clear purchased',
            onPressed: !_saving && list.checkedItems > 0 ? _clearChecked : null,
            icon: const Icon(Icons.delete_sweep_outlined),
            color: list.checkedItems > 0 ? ForgeVisual.rose : cs.onSurfaceVariant,
          ),
        IconButton(
          tooltip: 'Copy list',
          onPressed: list?.items.isNotEmpty == true ? _shareList : null,
          icon: const Icon(Icons.share_outlined),
          color: list?.items.isNotEmpty == true ? ForgeVisual.lime : cs.onSurfaceVariant,
        ),
      ],
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? _buildErrorState(cs)
              : _list.items.isEmpty
                  ? _buildEmptyState(cs)
                  : _buildList(cs),
    );
  }

  Widget _buildErrorState(ColorScheme cs) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.error_outline, size: 48, color: ForgeVisual.rose),
            const SizedBox(height: 16),
            Text('Could not load grocery list', style: ForgeVisual.headline.copyWith(fontSize: 18)),
            const SizedBox(height: 8),
            Text(_error!, style: ForgeVisual.bodyMuted, textAlign: TextAlign.center),
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: _loadList,
              icon: const Icon(Icons.refresh, size: 18),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildEmptyState(ColorScheme cs) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.shopping_cart_outlined, size: 64, color: cs.onSurfaceVariant.withValues(alpha: 0.5)),
            const SizedBox(height: 16),
            Text('Your grocery list is empty', style: ForgeVisual.headline.copyWith(fontSize: 20)),
            const SizedBox(height: 8),
            Text('Add items from recipes, diet plans, or manually', style: ForgeVisual.bodyMuted, textAlign: TextAlign.center),
            const SizedBox(height: 24),
            FilledButton.icon(
              onPressed: _showAddItemDialog,
              icon: const Icon(Icons.add, size: 18),
              label: const Text('Add first item'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildList(ColorScheme cs) {
    // Group items by category
    final grouped = <GroceryCategory, List<GroceryItem>>{};
    for (final item in _list.items) {
      (grouped[item.category] ??= []).add(item);
    }

    // Sort categories in enum order so the list is stable between visits.
    final sortedCategories = grouped.keys.toList()..sort((a, b) => a.index.compareTo(b.index));

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 100),
      children: [
        Align(
          alignment: Alignment.centerLeft,
          child: FilledButton.icon(
            onPressed: _saving ? null : _showAddItemDialog,
            icon: const Icon(Icons.add),
            label: const Text('Add item'),
          ),
        ),
        const SizedBox(height: 16),
        for (final category in sortedCategories) ...[
          _buildCategoryHeader(category, grouped[category]!),
          for (final item in [...grouped[category]!]
            ..sort((a, b) => a.checked == b.checked ? 0 : (a.checked ? 1 : -1)))
            _buildItemTile(item),
        ],
      ],
    );
  }

  Widget _buildCategoryHeader(GroceryCategory category, List<GroceryItem> items) {
    final unchecked = items.where((i) => !i.checked).length;
    return Padding(
      padding: const EdgeInsets.only(top: 20, bottom: 8),
      child: Row(
        children: [
          Icon(category.icon, size: 20, color: ForgeVisual.lime),
          const SizedBox(width: 8),
          Text(
            category.label,
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textSecondary,
              fontWeight: FontWeight.w700,
              fontSize: 13,
            ),
          ),
          const Spacer(),
          if (unchecked > 0)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(
                color: ForgeVisual.lime.withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text(
                '$unchecked to buy',
                style: ForgeVisual.overline.copyWith(color: ForgeVisual.lime, fontWeight: FontWeight.w700),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildItemTile(GroceryItem item) {
    final cs = Theme.of(context).colorScheme;
    return Dismissible(
      key: Key(item.id),
      direction: DismissDirection.endToStart,
      background: Container(
        alignment: Alignment.centerRight,
        padding: const EdgeInsets.only(right: 20),
        decoration: BoxDecoration(
          color: ForgeVisual.rose.withValues(alpha: 0.15),
          borderRadius: BorderRadius.circular(12),
        ),
        child: const Icon(Icons.delete_outline, color: ForgeVisual.rose),
      ),
      confirmDismiss: (_) => _saveItems(_list.items.where((row) => row.id != item.id)),
      child: ForgeCard(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        child: Row(
          children: [
            Checkbox(
              value: item.checked,
              onChanged: _saving ? null : (_) => _toggleCheck(item.id),
              fillColor: WidgetStateProperty.resolveWith((states) {
                if (states.contains(WidgetState.selected)) return ForgeVisual.lime;
                return null;
              }),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item.name,
                    style: ForgeVisual.body.copyWith(
                      fontWeight: FontWeight.w600,
                      decoration: item.checked ? TextDecoration.lineThrough : null,
                      color: item.checked ? cs.onSurfaceVariant : cs.onSurface,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Row(
                    children: [
                      Text(
                        '${_formatQuantity(item.quantity)} ${item.unit}',
                        style: ForgeVisual.label.copyWith(color: ForgeVisual.lime, fontWeight: FontWeight.w600),
                      ),
                      if (item.recipeSourceTitle != null || item.planSourceTitle != null) ...[
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'From: ${item.recipeSourceTitle ?? item.planSourceTitle}',
                            style: ForgeVisual.overline.copyWith(color: cs.onSurfaceVariant),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ],
                  ),
                ],
              ),
            ),
            // Quantity adjuster
            if (!item.checked) ...[
              const SizedBox(width: 8),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    icon: const Icon(Icons.remove_circle_outline, size: 20),
                    onPressed: _saving || item.quantity <= _quantityStep(item.unit)
                        ? null
                        : () => _updateQuantity(item.id, item.quantity - _quantityStep(item.unit)),
                    tooltip: 'Decrease quantity',
                    constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
                  ),
                  SizedBox(
                    width: 50,
                    child: InkWell(
                      onTap: _saving ? null : () => _editQuantity(item),
                      borderRadius: BorderRadius.circular(6),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Text(
                          _formatQuantity(item.quantity),
                          textAlign: TextAlign.center,
                          style: ForgeVisual.body.copyWith(fontWeight: FontWeight.w600),
                        ),
                      ),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.add_circle_outline, size: 20),
                    onPressed: _saving ? null : () => _updateQuantity(item.id, item.quantity + _quantityStep(item.unit)),
                    tooltip: 'Increase quantity',
                    constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  double _quantityStep(String unit) {
    switch (unit) {
      case 'g':
      case 'ml':
        return 10;
      case 'kg':
      case 'L':
        return 0.1;
      default:
        return 1;
    }
  }

  String _formatQuantity(double qty) {
    if (qty == qty.roundToDouble()) return qty.round().toString();
    return qty.toStringAsFixed(qty < 1 ? 2 : 1);
  }

  Future<void> _editQuantity(GroceryItem item) async {
    final controller = TextEditingController(
      text: _formatQuantity(item.quantity),
    );
    String? error;
    final value = await showDialog<double>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text('Quantity for ${item.name}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: controller,
                autofocus: true,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: InputDecoration(
                  labelText: 'Amount (${item.unit})',
                  errorText: error,
                ),
                onSubmitted: (_) {
                  final parsed = double.tryParse(controller.text.trim());
                   if (parsed == null || !parsed.isFinite || parsed <= 0) {
                    setDialogState(() => error = 'Enter a number above zero');
                    return;
                  }
                  Navigator.pop(ctx, parsed);
                },
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () {
                final parsed = double.tryParse(controller.text.trim());
                 if (parsed == null || !parsed.isFinite || parsed <= 0) {
                  setDialogState(() => error = 'Enter a number above zero');
                  return;
                }
                Navigator.pop(ctx, parsed);
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
    if (mounted && value != null) _updateQuantity(item.id, value);
  }

  void _showAddItemDialog() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeVisual.canvasRaised,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
       builder: (ctx) => SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + MediaQuery.of(ctx).viewInsets.bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                Text('Add item', style: ForgeVisual.headline),
                const Spacer(),
                IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close)),
              ],
            ),
            const SizedBox(height: 16),
            _AddItemDialogForm(
               onSave: (name, quantity, unit, category) async {
                final item = GroceryItem(
                  id: const Uuid().v4(),
                  name: name,
                  quantity: quantity,
                  unit: unit,
                  category: category,
                  createdAt: DateTime.now(),
                  updatedAt: DateTime.now(),
                );
                 final saved = await _saveItems(
                   GroceryListStore.consolidate([..._list.items, item]),
                 );
                 if (saved && ctx.mounted) Navigator.pop(ctx);
                 return saved;
              },
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _shareList() async {
    final text = StringBuffer('Grocery List\n\n');
    for (final item in _list.items) {
      text.writeln('${item.checked ? '[x]' : '[ ]'} ${item.name} - ${_formatQuantity(item.quantity)} ${item.unit}');
    }
    try {
      await Clipboard.setData(ClipboardData(text: text.toString()));
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('List copied to clipboard')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not copy the list: $e')),
      );
    }
  }
}

/// Internal form for adding items via dialog.
class _AddItemDialogForm extends StatefulWidget {
  const _AddItemDialogForm({required this.onSave});

  final Future<bool> Function(String name, double quantity, String unit, GroceryCategory category) onSave;

  @override
  State<_AddItemDialogForm> createState() => _AddItemDialogFormState();
}

class _AddItemDialogFormState extends State<_AddItemDialogForm> {
  final _nameController = TextEditingController();
  final _quantityController = TextEditingController(text: '1');
  String _unit = 'kg';
  GroceryCategory _category = GroceryCategory.vegetables;
  String? _error;
  bool _saving = false;

  @override
  void dispose() {
    _nameController.dispose();
    _quantityController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_saving) return;
    final name = _nameController.text.trim();
    if (name.isEmpty) {
      setState(() => _error = 'Enter an item name');
      return;
    }
    final quantity = double.tryParse(_quantityController.text.trim());
    if (quantity == null || !quantity.isFinite || quantity <= 0) {
      setState(() => _error = 'Quantity must be positive');
      return;
    }
    setState(() => _saving = true);
    final saved = await widget.onSave(name, quantity, _unit, _category);
    if (!mounted) return;
    setState(() {
      _saving = false;
      _error = saved ? null : 'Could not save this item. Try again.';
    });
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        TextField(
          controller: _nameController,
          autofocus: true,
          decoration: InputDecoration(labelText: 'Item name', hintText: 'e.g., Chicken breast'),
          style: ForgeVisual.body,
          textInputAction: TextInputAction.next,
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              flex: 2,
              child: TextField(
                controller: _quantityController,
                decoration: const InputDecoration(labelText: 'Quantity'),
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                style: ForgeVisual.body,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: DropdownButtonFormField<String>(
                initialValue: _unit,
                decoration: const InputDecoration(labelText: 'Unit'),
                items: const [
                  DropdownMenuItem(value: 'kg', child: Text('kg')),
                  DropdownMenuItem(value: 'g', child: Text('g')),
                  DropdownMenuItem(value: 'pcs', child: Text('pcs')),
                  DropdownMenuItem(value: 'L', child: Text('L')),
                  DropdownMenuItem(value: 'ml', child: Text('ml')),
                  DropdownMenuItem(value: 'pack', child: Text('pack')),
                ],
                onChanged: (v) => setState(() => _unit = v ?? 'kg'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<GroceryCategory>(
          initialValue: _category,
          decoration: const InputDecoration(labelText: 'Category'),
          isExpanded: true,
          items: GroceryCategory.values
              .map((c) => DropdownMenuItem(
                    value: c,
                    child: Row(
                      children: [
                        Icon(c.icon, size: 18, color: ForgeVisual.lime),
                        const SizedBox(width: 8),
                        Text(c.label),
                      ],
                    ),
                  ))
              .toList(),
          onChanged: (v) => setState(() => _category = v ?? GroceryCategory.vegetables),
        ),
        if (_error != null) ...[
          const SizedBox(height: 8),
          Text(_error!, style: ForgeVisual.label.copyWith(color: ForgeVisual.rose)),
        ],
        const SizedBox(height: 16),
        Row(
          children: [
            Expanded(child: OutlinedButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel'))),
            const SizedBox(width: 12),
            Expanded(child: FilledButton(onPressed: _saving ? null : _submit, child: const Text('Add'))),
          ],
        ),
      ],
    );
  }
}
