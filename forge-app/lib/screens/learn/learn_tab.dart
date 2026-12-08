import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../../visual/screens/nutrition_screen.dart';

class LearnTab extends StatefulWidget {
  const LearnTab({
    super.key,
    required this.api,
    required this.sync,
    required this.session,
  });

  final ForgeApiClient api;
  final SyncService sync;
  final ForgeSession session;

  @override
  State<LearnTab> createState() => _LearnTabState();
}

class _LearnTabState extends State<LearnTab> {
  int _segment = 0; // 0: Workouts, 1: Articles, 2: Diets, 3: Recipes, 4: Tools
  bool _homeOnly = false;

  // Tools state (seeded cleanly from session/onboarding profile)
  double _weightKg = 70;
  double _heightCm = 175;
  int _age = 26;
  bool _isFemale = false;
  double _activityFactor = 1.55;
  double _waistCm = 82;
  double _hipCm = 94;
  double _neckCm = 37;
  double _liftWeight = 60;
  int _liftReps = 8;
  double _plateTargetKg = 80;
  String _goal = 'Maintain';
  String? _syncNotice;

  String _articleSearch = '';
  String _articleCategory = 'All';
  Set<String> _bookmarkedSlugs = {};
  final _articleSearchCtrl = TextEditingController();

  List<Map<String, dynamic>> _workouts = [
    {
      'title': 'Beginner Full-Body Foundation',
      'goal': 'Muscle Building',
      'level': 'Beginner',
      'location': 'Gym',
      'daysPerWeek': 3,
      'summary': '3-day compound foundation with form cues and low joint stress.',
    },
    {
      'title': 'Home Bodyweight Fat Loss',
      'goal': 'Fat Loss',
      'level': 'Beginner',
      'location': 'Home',
      'daysPerWeek': 4,
      'summary': 'Zero-equipment circuit designed for small spaces and AI Form Cam.',
    },
    {
      'title': 'Push / Pull / Legs Hypertrophy',
      'goal': 'Strength',
      'level': 'Intermediate',
      'location': 'Both',
      'daysPerWeek': 6,
      'summary': 'High-volume split with Gym/Home dumbbell swap support.',
    },
  ];

  List<Map<String, dynamic>> _articles = [
    {
      'title': 'Good Soreness vs. Joint Pain: A Beginner Guide',
      'category': 'Common Mistakes',
      'readMinutes': 4,
      'summary': 'How to tell muscle fatigue (DOMS) apart from shoulder/lower-back impingement.',
    },
    {
      'title': 'Progressive Overload Without Ego Lifting',
      'category': 'Training Science',
      'readMinutes': 5,
      'summary': 'Why adding 1 rep or 2.5 kg with clean form beats heavy half-reps.',
    },
    {
      'title': 'Protein Timing & Creatine Myths Debunked',
      'category': 'Supplements',
      'readMinutes': 3,
      'summary': 'What actually matters: total daily protein (1.6–2.0 g/kg) and 5g creatine.',
    },
  ];

  List<Map<String, dynamic>> _diets = [
    {
      'title': 'Budget Indian High-Protein Cut',
      'goal': 'Cutting',
      'dietType': 'Budget',
      'dailyCalories': 1850,
      'proteinGrams': 135,
      'carbsGrams': 190,
      'fatsGrams': 55,
      'summary': 'Built on eggs, soya chunks, paneer, curd, dal, and oats under ₹180/day.',
    },
    {
      'title': 'Vegetarian Lean Bulk',
      'goal': 'Bulking',
      'dietType': 'Vegetarian',
      'dailyCalories': 2650,
      'proteinGrams': 150,
      'carbsGrams': 340,
      'fatsGrams': 75,
      'summary': 'Paneer, tofu, whey, peanut butter, rice, and whole-wheat rotis.',
    },
    {
      'title': 'Balanced Maintenance (Non-Veg)',
      'goal': 'Maintenance',
      'dietType': 'Non-Vegetarian',
      'dailyCalories': 2200,
      'proteinGrams': 155,
      'carbsGrams': 240,
      'fatsGrams': 65,
      'summary': 'Chicken breast, whole eggs, fish, rice, and seasonal sabzi.',
    },
  ];

  List<Map<String, dynamic>> _recipes = [
    {
      'title': 'Masala Oats & 3 Boiled Eggs',
      'mealType': 'Breakfast',
      'calories': 520,
      'proteinGrams': 28,
      'carbsGrams': 54,
      'fatsGrams': 18,
      'prepMinutes': 10,
      'ingredients': '60g rolled oats, 3 whole eggs, onion, tomato, spices',
    },
    {
      'title': 'Grilled Chicken & Jeera Rice Bowl',
      'mealType': 'Lunch',
      'calories': 760,
      'proteinGrams': 48,
      'carbsGrams': 82,
      'fatsGrams': 20,
      'prepMinutes': 20,
      'ingredients': '180g chicken breast, 200g rice, 1 tsp ghee, raita',
    },
    {
      'title': 'Paneer Bhurji Whole-Wheat Wrap',
      'mealType': 'Dinner',
      'calories': 660,
      'proteinGrams': 36,
      'carbsGrams': 64,
      'fatsGrams': 24,
      'prepMinutes': 15,
      'ingredients': '150g low-fat paneer, 2 whole-wheat rotis, capsicum',
    },
    {
      'title': 'Soya Chunks & Sprouts Post-Workout Salad',
      'mealType': 'Post-Workout',
      'calories': 410,
      'proteinGrams': 42,
      'carbsGrams': 44,
      'fatsGrams': 5,
      'prepMinutes': 12,
      'ingredients': '60g soya chunks, 100g moong sprouts, lemon, chaat masala',
    },
  ];

  @override
  void initState() {
    super.initState();
    _hydrateFromProfile();
    _syncFromBackend();
  }

  @override
  void dispose() {
    _articleSearchCtrl.dispose();
    super.dispose();
  }

  void _hydrateFromProfile() {
    final saved = widget.sync.vault.loadOnboarding(widget.session.userId);
    final w = widget.session.weightKg ?? (saved?['weightKg'] as num?)?.toDouble();
    final h = widget.session.heightCm ?? (saved?['heightCm'] as num?)?.toDouble();
    if (w != null && w >= 40 && w <= 180) _weightKg = w;
    if (h != null && h >= 130 && h <= 220) _heightCm = h;
    final bdayStr = widget.session.onboardingBirthday ?? saved?['birthday']?.toString();
    if (bdayStr != null && bdayStr.isNotEmpty) {
      final bday = DateTime.tryParse(bdayStr);
      if (bday != null) {
        final calcAge = ((DateTime.now().difference(bday).inDays) / 365.25).floor();
        if (calcAge >= 15 && calcAge <= 80) _age = calcAge;
      }
    }
    final goalRaw = (widget.session.onboardingGoal ?? saved?['goal']?.toString() ?? '').toUpperCase();
    if (goalRaw == 'FAT_LOSS') {
      _goal = 'Cut';
    } else if (goalRaw == 'MUSCLE_BUILDING' || goalRaw == 'STRENGTH') {
      _goal = 'Bulk';
    }
    _bookmarkedSlugs = widget.sync.vault.loadArticleBookmarks(widget.session.userId);
  }

  Future<void> _toggleBookmark(String slugOrTitle) async {
    final next = Set<String>.from(_bookmarkedSlugs);
    if (!next.remove(slugOrTitle)) {
      next.add(slugOrTitle);
    }
    setState(() => _bookmarkedSlugs = next);
    await widget.sync.vault.saveArticleBookmarks(widget.session.userId, next);
  }

  Future<void> _syncFromBackend() async {
    final vault = widget.sync.vault;
    try {
      final w = await widget.api.fetchLearnList('workouts');
      final a = await widget.api.fetchLearnList('articles');
      final d = await widget.api.fetchLearnList('diet-plans');
      final r = await widget.api.fetchLearnList('recipes');
      if (w.isNotEmpty) await vault.saveJsonList('learn_workouts_cache', w);
      if (a.isNotEmpty) await vault.saveJsonList('learn_articles_cache', a);
      if (d.isNotEmpty) await vault.saveJsonList('learn_diets_cache', d);
      if (r.isNotEmpty) await vault.saveJsonList('recipes_cache', r);
      if (!mounted) return;
      setState(() {
        _syncNotice = null;
        if (w.isNotEmpty) _workouts = w;
        if (a.isNotEmpty) _articles = a;
        if (d.isNotEmpty) _diets = d;
        if (r.isNotEmpty) _recipes = r;
      });
    } on ApiException catch (e) {
      final cw = vault.loadJsonList('learn_workouts_cache');
      final ca = vault.loadJsonList('learn_articles_cache');
      final cd = vault.loadJsonList('learn_diets_cache');
      final cr = vault.loadJsonList('recipes_cache');
      if (!mounted) return;
      setState(() {
        if (cw.isNotEmpty) _workouts = cw;
        if (ca.isNotEmpty) _articles = ca;
        if (cd.isNotEmpty) _diets = cd;
        if (cr.isNotEmpty) _recipes = cr;
        _syncNotice = e.isNetworkError
            ? 'Offline mode — showing built-in & cached library.'
            : e.message;
      });
    }
  }

  double get _bmi => _weightKg / ((_heightCm / 100) * (_heightCm / 100));
  double get _bmr =>
      (10 * _weightKg) + (6.25 * _heightCm) - (5 * _age) + (_isFemale ? -161 : 5);
  double get _tdee => _bmr * _activityFactor;
  double get _targetCalories =>
      _goal == 'Cut' ? _tdee - 400 : _goal == 'Bulk' ? _tdee + 350 : _tdee;
  double get _estimated1Rm => _liftWeight * (1 + _liftReps / 30);
  double get _bodyFatPct {
    if (_isFemale) {
      final diff = math.max(10.0, _waistCm + _hipCm - _neckCm);
      final bf =
          495 /
              (1.29579 -
                  0.35004 * (math.log(diff) / math.ln10) +
                  0.22100 * (math.log(_heightCm) / math.ln10)) -
          450;
      return bf.clamp(8.0, 50.0);
    }
    final diff = math.max(10.0, _waistCm - _neckCm);
    final bf =
        495 /
            (1.0324 -
                0.19077 * (math.log(diff) / math.ln10) +
                0.15456 * (math.log(_heightCm) / math.ln10)) -
        450;
    return bf.clamp(5.0, 45.0);
  }

  String _plateBreakdown(double targetKg) {
    final perSide = math.max(0.0, (targetKg - 20.0) / 2.0);
    var rem = (perSide * 100).round() / 100.0;
    const plates = [20.0, 15.0, 10.0, 5.0, 2.5, 1.25];
    final picked = <String>[];
    for (final p in plates) {
      while (rem + 0.001 >= p) {
        picked.add(p == p.roundToDouble() ? '${p.round()}' : '$p');
        rem -= p;
      }
    }
    if (picked.isEmpty) return 'Empty 20kg bar';
    return '${perSide.toStringAsFixed(1)}kg/side (${picked.join('+')})';
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final tabs = ['Workouts', 'Articles', 'Diets', 'Recipes', 'Tools'];

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 6),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  'Learn & Tools',
                  style: TextStyle(
                    fontSize: 26,
                    fontWeight: FontWeight.w800,
                    color: cs.onSurface,
                  ),
                ),
              ),
              OutlinedButton.icon(
                key: const Key('learn-nutrition-btn'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: cs.onSurface,
                  visualDensity: VisualDensity.compact,
                ),
                onPressed: () {
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => NutritionScreen(
                        api: widget.api,
                        session: widget.session,
                        sync: widget.sync,
                        vault: widget.sync.vault,
                      ),
                    ),
                  );
                },
                icon: const Icon(Icons.restaurant_menu, size: 16),
                label: const Text('Nutrition'),
              ),
            ],
          ),
        ),
        if (_syncNotice != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 0, 18, 6),
            child: Text(
              _syncNotice!,
              style: TextStyle(fontSize: 11, color: cs.onSurfaceVariant),
            ),
          ),
        SizedBox(
          height: 44,
          child: ListView.separated(
            padding: const EdgeInsets.symmetric(horizontal: 18),
            scrollDirection: Axis.horizontal,
            itemCount: tabs.length,
            separatorBuilder: (_, _) => const SizedBox(width: 8),
            itemBuilder: (_, i) {
              final selected = _segment == i;
              return ChoiceChip(
                label: Text(tabs[i]),
                selected: selected,
                selectedColor: ForgeColors.crimsonDeep,
                labelStyle: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: selected ? ForgeColors.onAccent : cs.onSurface,
                ),
                onSelected: (_) => setState(() => _segment = i),
              );
            },
          ),
        ),
        const SizedBox(height: 8),
        Expanded(
          child: switch (_segment) {
            0 => _buildWorkouts(),
            1 => _buildArticles(),
            2 => _buildDiets(),
            3 => _buildRecipes(),
            _ => _buildTools(),
          },
        ),
      ],
    );
  }

  Widget _buildWorkouts() {
    final list = _homeOnly
        ? _workouts.where((w) => w['location'] == 'Home' || w['location'] == 'Both').toList()
        : _workouts;

    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
      children: [
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Home Workouts Toggle', style: TextStyle(fontWeight: FontWeight.w700)),
          subtitle: const Text('Show programs doable at home with minimal/no gear'),
          value: _homeOnly,
          onChanged: (v) => setState(() => _homeOnly = v),
        ),
        ...list.map((w) => Card(
              margin: const EdgeInsets.only(bottom: 10),
              child: ListTile(
                leading: CircleAvatar(
                  backgroundColor: ForgeColors.crimsonDeep.withValues(alpha: 0.18),
                  child: const Icon(Icons.fitness_center, color: ForgeColors.crimson),
                ),
                title: Text(w['title'].toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
                subtitle: Text('${w['goal']} · ${w['level']} · ${w['daysPerWeek']} days/wk (${w['location']})\n${w['summary']}'),
                isThreeLine: true,
              ),
            )),
      ],
    );
  }

  Widget _buildArticles() {
    final cs = Theme.of(context).colorScheme;
    final cats = <String>{
      'All',
      'Bookmarked',
      ..._articles.map((a) => (a['category'] ?? 'General').toString()),
    }.toList();
    final q = _articleSearch.trim().toLowerCase();
    final filtered = _articles.where((a) {
      final slug = (a['slug'] ?? a['id'] ?? a['title']).toString();
      final cat = (a['category'] ?? 'General').toString();
      if (_articleCategory == 'Bookmarked' && !_bookmarkedSlugs.contains(slug)) {
        return false;
      }
      if (_articleCategory != 'All' &&
          _articleCategory != 'Bookmarked' &&
          cat != _articleCategory) {
        return false;
      }
      if (q.isEmpty) return true;
      return a['title'].toString().toLowerCase().contains(q) ||
          (a['summary'] ?? '').toString().toLowerCase().contains(q) ||
          cat.toLowerCase().contains(q);
    }).toList();

    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
      children: [
        TextField(
          key: const Key('learn-article-search'),
          controller: _articleSearchCtrl,
          decoration: InputDecoration(
            hintText: 'Search ${_articles.length} training & nutrition articles...',
            prefixIcon: const Icon(Icons.search),
            isDense: true,
            border: const OutlineInputBorder(
              borderRadius: BorderRadius.all(Radius.circular(14)),
            ),
          ),
          onChanged: (v) => setState(() => _articleSearch = v),
        ),
        const SizedBox(height: 8),
        SizedBox(
          height: 36,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: cats.length,
            separatorBuilder: (_, _) => const SizedBox(width: 6),
            itemBuilder: (_, i) {
              final cat = cats[i];
              final sel = _articleCategory == cat;
              return FilterChip(
                label: Text(cat, style: const TextStyle(fontSize: 12)),
                selected: sel,
                selectedColor: ForgeColors.crimsonDeep.withValues(alpha: 0.24),
                onSelected: (_) => setState(() => _articleCategory = cat),
              );
            },
          ),
        ),
        const SizedBox(height: 10),
        if (filtered.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 28),
            child: Center(
              child: Text(
                _articleCategory == 'Bookmarked'
                    ? 'No bookmarked articles yet. Tap the bookmark icon on any article.'
                    : 'No articles matched your filter.',
                style: TextStyle(color: cs.onSurfaceVariant),
                textAlign: TextAlign.center,
              ),
            ),
          )
        else
          ...filtered.map((a) {
            final slug = (a['slug'] ?? a['id'] ?? a['title']).toString();
            final saved = _bookmarkedSlugs.contains(slug);
            return Card(
              margin: const EdgeInsets.only(bottom: 10),
              child: ListTile(
                onTap: () {
                  showModalBottomSheet(
                    context: context,
                    isScrollControlled: true,
                    backgroundColor: cs.surface,
                    shape: const RoundedRectangleBorder(
                      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                    ),
                    builder: (ctx) => SafeArea(
                      child: SingleChildScrollView(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              a['category'].toString(),
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: ForgeColors.crimson,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              a['title'].toString(),
                              style: TextStyle(
                                fontSize: 19,
                                fontWeight: FontWeight.w800,
                                color: cs.onSurface,
                              ),
                            ),
                            const SizedBox(height: 10),
                            Text(
                              (a['body'] ?? a['summary']).toString(),
                              style: TextStyle(fontSize: 14, height: 1.45, color: cs.onSurface),
                            ),
                            const SizedBox(height: 16),
                            Row(
                              children: [
                                OutlinedButton.icon(
                                  onPressed: () {
                                    _toggleBookmark(slug);
                                    Navigator.pop(ctx);
                                  },
                                  icon: Icon(saved ? Icons.bookmark : Icons.bookmark_border),
                                  label: Text(saved ? 'Saved' : 'Bookmark'),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: FilledButton(
                                    style: FilledButton.styleFrom(
                                      backgroundColor: ForgeColors.crimsonDeep,
                                      foregroundColor: ForgeColors.onAccent,
                                    ),
                                    onPressed: () => Navigator.pop(ctx),
                                    child: const Text('Done Reading'),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                },
                leading: CircleAvatar(
                  backgroundColor: ForgeColors.crimsonDeep.withValues(alpha: 0.16),
                  child: const Icon(Icons.menu_book, color: ForgeColors.crimson),
                ),
                title: Text(a['title'].toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
                subtitle: Text('${a['category']} · ${a['readMinutes']} min read\n${a['summary']}'),
                isThreeLine: true,
                trailing: IconButton(
                  key: Key('learn-bookmark-$slug'),
                  tooltip: saved ? 'Remove bookmark' : 'Bookmark article',
                  icon: Icon(
                    saved ? Icons.bookmark : Icons.bookmark_border,
                    color: saved ? ForgeColors.crimson : cs.onSurfaceVariant,
                  ),
                  onPressed: () => _toggleBookmark(slug),
                ),
              ),
            );
          }),
      ],
    );
  }

  Widget _buildDiets() {
    final cs = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
      children: _diets
          .map((d) => Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Text(
                              d['title'].toString(),
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: ForgeColors.crimsonDeep,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              '${d['dailyCalories']} kcal',
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 11,
                                color: ForgeColors.onAccent,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${d['goal']} · ${d['dietType']} · P ${d['proteinGrams']}g / C ${d['carbsGrams']}g / F ${d['fatsGrams']}g',
                        style: TextStyle(
                          fontSize: 12,
                          color: cs.onSurfaceVariant,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(d['summary'].toString(), style: const TextStyle(fontSize: 12)),
                      if (d['id'] != null) ...[
                        const SizedBox(height: 10),
                        Align(
                          alignment: Alignment.centerRight,
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final messenger = ScaffoldMessenger.of(context);
                              try {
                                await widget.api.assignDietPlan(d['id'].toString());
                                if (!mounted) return;
                                messenger.showSnackBar(
                                  SnackBar(content: Text('Applied ${d['title']} macro targets!')),
                                );
                              } on ApiException catch (e) {
                                if (!mounted) return;
                                messenger.showSnackBar(SnackBar(content: Text(e.message)));
                              }
                            },
                            icon: const Icon(Icons.check_circle_outline, size: 16),
                            label: const Text('Apply Targets'),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ))
          .toList(),
    );
  }

  Widget _buildRecipes() {
    final cs = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
      children: _recipes
          .map((r) => Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Text(
                              r['title'].toString(),
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                            ),
                          ),
                          Text('${r['calories']} kcal', style: const TextStyle(fontWeight: FontWeight.w800)),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${r['mealType']} · ${r['prepMinutes']} min · P ${r['proteinGrams']}g | C ${r['carbsGrams']}g | F ${r['fatsGrams']}g',
                        style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant),
                      ),
                      const SizedBox(height: 6),
                      Text('Ingredients: ${r['ingredients']}', style: const TextStyle(fontSize: 12)),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        alignment: WrapAlignment.end,
                        children: [
                          OutlinedButton.icon(
                            onPressed: () {
                              showModalBottomSheet<void>(
                                context: context,
                                isScrollControlled: true,
                                backgroundColor: cs.surface,
                                shape: const RoundedRectangleBorder(
                                  borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                                ),
                                builder: (ctx) => SafeArea(
                                  child: SingleChildScrollView(
                                    padding: const EdgeInsets.all(20),
                                    child: Column(
                                      mainAxisSize: MainAxisSize.min,
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          'Cook Mode · ${r['title']}',
                                          style: TextStyle(
                                            fontSize: 18,
                                            fontWeight: FontWeight.w800,
                                            color: cs.onSurface,
                                          ),
                                        ),
                                        const SizedBox(height: 6),
                                        Text(
                                          '${r['prepMinutes']} min · ${r['calories']} kcal · P ${r['proteinGrams']}g / C ${r['carbsGrams']}g / F ${r['fatsGrams']}g',
                                          style: const TextStyle(color: ForgeColors.crimson, fontWeight: FontWeight.w700, fontSize: 12),
                                        ),
                                        const SizedBox(height: 12),
                                        const Text('Ingredients', style: TextStyle(fontWeight: FontWeight.w800)),
                                        const SizedBox(height: 4),
                                        Text('${r['ingredients']}'),
                                        const SizedBox(height: 12),
                                        const Text('Steps', style: TextStyle(fontWeight: FontWeight.w800)),
                                        const SizedBox(height: 4),
                                        Text(
                                          (r['instructions'] ?? '1. Prep measured ingredients.\n2. Cook over medium heat until done.\n3. Portion and log macros after cooking.').toString(),
                                        ),
                                        const SizedBox(height: 16),
                                        SizedBox(
                                          width: double.infinity,
                                          child: FilledButton(
                                            onPressed: () => Navigator.pop(ctx),
                                            child: const Text('Done Cooking'),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              );
                            },
                            icon: const Icon(Icons.menu_book_outlined, size: 16),
                            label: const Text('Cook Mode'),
                          ),
                          FilledButton.icon(
                            style: FilledButton.styleFrom(
                              backgroundColor: ForgeColors.crimsonDeep,
                              foregroundColor: ForgeColors.onAccent,
                            ),
                            onPressed: () async {
                              final messenger = ScaffoldMessenger.of(context);
                              final today = DateTime.now()
                                  .toIso8601String()
                                  .split('T')
                                  .first;
                              try {
                                await widget.sync.logFoodOfflineFirst(
                                  userId: widget.session.userId,
                                  loggedDate: today,
                                  mealType: r['mealType'].toString(),
                                  itemName: r['title'].toString(),
                                  calories: (r['calories'] as num).toInt(),
                                  proteinGrams:
                                      (r['proteinGrams'] as num).toInt(),
                                  carbsGrams: (r['carbsGrams'] as num).toInt(),
                                  fatsGrams: (r['fatsGrams'] as num).toInt(),
                                );
                                if (!mounted) return;
                                messenger.showSnackBar(
                                  SnackBar(
                                      content: Text(
                                          'Logged "${r['title']}" to today\'s Food Log!')),
                                );
                              } on ApiException catch (e) {
                                if (!mounted) return;
                                messenger.showSnackBar(
                                  SnackBar(content: Text(e.message)),
                                );
                              }
                            },
                            icon: const Icon(Icons.add, size: 16),
                            label: const Text('Log to Food'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ))
          .toList(),
    );
  }

  Widget _buildTools() {
    final cs = Theme.of(context).colorScheme;
    final proteinG = (_weightKg * 1.8).round();
    final fatsG = (_targetCalories * 0.25 / 9).round();
    final carbsG = math.max(0, ((_targetCalories - (proteinG * 4) - (fatsG * 9)) / 4).round());

    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Body & Calorie Calculators (BMI, BMR, TDEE, Macros, Body Fat)',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                ),
                const SizedBox(height: 10),
                SegmentedButton<bool>(
                  segments: const [
                    ButtonSegment(value: false, label: Text('Male formula')),
                    ButtonSegment(value: true, label: Text('Female formula')),
                  ],
                  selected: {_isFemale},
                  onSelectionChanged: (s) => setState(() => _isFemale = s.first),
                ),
                const SizedBox(height: 10),
                Text('Age: $_age yrs · Weight: ${_weightKg.round()} kg · Height: ${_heightCm.round()} cm'),
                Slider(
                  value: _age.toDouble(),
                  min: 15,
                  max: 80,
                  divisions: 65,
                  activeColor: ForgeColors.crimson,
                  onChanged: (v) => setState(() => _age = v.round()),
                ),
                Slider(
                  value: _weightKg,
                  min: 40,
                  max: 140,
                  activeColor: ForgeColors.crimson,
                  onChanged: (v) => setState(() => _weightKg = v),
                ),
                Slider(
                  value: _heightCm,
                  min: 140,
                  max: 210,
                  activeColor: ForgeColors.crimson,
                  onChanged: (v) => setState(() => _heightCm = v),
                ),
                Text('Waist: ${_waistCm.round()} cm · Neck: ${_neckCm.round()} cm'),
                Slider(
                  value: _waistCm,
                  min: 60,
                  max: 130,
                  activeColor: ForgeColors.crimson,
                  onChanged: (v) => setState(() => _waistCm = v),
                ),
                Slider(
                  value: _neckCm,
                  min: 28,
                  max: 50,
                  activeColor: ForgeColors.crimson,
                  onChanged: (v) => setState(() => _neckCm = v),
                ),
                if (_isFemale) ...[
                  Text('Hip circumference: ${_hipCm.round()} cm'),
                  Slider(
                    key: const Key('learn-hip-slider'),
                    value: _hipCm,
                    min: 70,
                    max: 140,
                    activeColor: ForgeColors.crimson,
                    onChanged: (v) => setState(() => _hipCm = v),
                  ),
                ],
                const SizedBox(height: 6),
                SegmentedButton<double>(
                  segments: const [
                    ButtonSegment(value: 1.2, label: Text('Light')),
                    ButtonSegment(value: 1.55, label: Text('Moderate')),
                    ButtonSegment(value: 1.725, label: Text('High')),
                  ],
                  selected: {_activityFactor},
                  onSelectionChanged: (s) => setState(() => _activityFactor = s.first),
                ),
                const SizedBox(height: 8),
                SegmentedButton<String>(
                  segments: const [
                    ButtonSegment(value: 'Cut', label: Text('Cut')),
                    ButtonSegment(value: 'Maintain', label: Text('Maintain')),
                    ButtonSegment(value: 'Bulk', label: Text('Bulk')),
                  ],
                  selected: {_goal},
                  onSelectionChanged: (s) => setState(() => _goal = s.first),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    _ToolPill(label: 'BMI', value: _bmi.toStringAsFixed(1)),
                    _ToolPill(label: 'BMR', value: '${_bmr.round()} kcal'),
                    _ToolPill(label: 'TDEE', value: '${_tdee.round()} kcal'),
                    _ToolPill(label: 'Target', value: '${_targetCalories.round()} kcal'),
                    _ToolPill(label: 'Macros (P/C/F)', value: '$proteinG/$carbsG/${fatsG}g'),
                    _ToolPill(label: 'Est. Body Fat (US Navy)', value: '${_bodyFatPct.toStringAsFixed(1)}%'),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  'US Navy circumference formula is an educational estimate only, not a clinical or DEXA measurement.',
                  style: TextStyle(fontSize: 11.5, color: cs.onSurfaceVariant),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                    key: const Key('learn-apply-targets-btn'),
                    style: FilledButton.styleFrom(
                      backgroundColor: ForgeColors.crimsonDeep,
                      foregroundColor: ForgeColors.onAccent,
                    ),
                    onPressed: () async {
                      final messenger = ScaffoldMessenger.of(context);
                      try {
                        widget.session.weightKg = _weightKg;
                        widget.session.heightCm = _heightCm;
                        await widget.sync.vault.saveSession(widget.session);
                        final savedTargets = await widget.sync.saveNutritionTargetsOfflineFirst(
                          userId: widget.session.userId,
                          dailyCalories: _targetCalories.round(),
                          proteinGrams: proteinG,
                          carbsGrams: carbsG,
                          fatsGrams: fatsG,
                          source: 'CALCULATOR',
                        );
                        String? prefWarn;
                        try {
                          await widget.sync.queuePreferenceUpdate(
                            widget.session.userId,
                            {'weightKg': _weightKg, 'heightCm': _heightCm},
                          );
                        } on ApiException catch (e) {
                          prefWarn = e.message;
                        }
                        if (!mounted) return;
                        final offline = savedTargets['syncStatus'] == 'pending';
                        final msg = prefWarn != null
                            ? 'Targets saved, profile sync failed: $prefWarn'
                            : offline
                                ? 'Targets & measurements saved offline — will sync when online.'
                                : 'Updated profile measurements and daily calorie targets.';
                        messenger.showSnackBar(SnackBar(content: Text(msg)));
                      } on ApiException catch (e) {
                        if (!mounted) return;
                        messenger.showSnackBar(SnackBar(content: Text(e.message)));
                      } catch (e, st) {
                        debugPrint('LearnTab save targets unexpected error: $e\n$st');
                        if (!mounted) return;
                        messenger.showSnackBar(
                          const SnackBar(
                            content: Text('Could not save profile measurements and targets.'),
                          ),
                        );
                      }
                    },
                    icon: const Icon(Icons.check, size: 18),
                    label: const Text('Apply to Profile & Save Targets'),
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 10),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Strength Calculators (Est. 1RM & Barbell Plate Calculator)',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                ),
                const SizedBox(height: 8),
                Text('Lift: ${_liftWeight.round()} kg × $_liftReps reps'),
                Slider(
                  value: _liftWeight,
                  min: 20,
                  max: 200,
                  divisions: 36,
                  activeColor: ForgeColors.crimson,
                  onChanged: (v) => setState(() => _liftWeight = v),
                ),
                Slider(
                  value: _liftReps.toDouble(),
                  min: 1,
                  max: 15,
                  divisions: 14,
                  activeColor: ForgeColors.crimson,
                  onChanged: (v) => setState(() => _liftReps = v.round()),
                ),
                Text('Target Barbell Load: ${_plateTargetKg.toStringAsFixed(1)} kg'),
                Slider(
                  key: const Key('learn-plate-target-slider'),
                  value: _plateTargetKg,
                  min: 20,
                  max: 220,
                  divisions: 80,
                  activeColor: ForgeColors.crimson,
                  onChanged: (v) => setState(() => _plateTargetKg = v),
                ),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: ForgeColors.crimsonDeep.withValues(alpha: 0.16),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    'Est. 1RM: ${_estimated1Rm.toStringAsFixed(1)} kg  |  Plates: ${_plateBreakdown(_plateTargetKg)}',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12, color: cs.onSurface),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _ToolPill extends StatelessWidget {
  const _ToolPill({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: ForgeColors.surfaceMuted,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 10, color: ForgeColors.textSecondary)),
          Text(value, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800)),
        ],
      ),
    );
  }
}
