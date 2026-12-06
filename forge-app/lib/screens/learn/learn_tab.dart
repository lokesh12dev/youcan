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

  // Tools state
  double _weightKg = 70;
  double _heightCm = 175;
  double _waistCm = 82;
  double _neckCm = 37;
  double _liftWeight = 60;
  int _liftReps = 8;
  String _goal = 'Maintain';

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
    _syncFromBackend();
  }

  Future<void> _syncFromBackend() async {
    try {
      final w = await widget.api.fetchLearnList('workouts');
      final a = await widget.api.fetchLearnList('articles');
      final d = await widget.api.fetchLearnList('diet-plans');
      final r = await widget.api.fetchLearnList('recipes');
      if (!mounted) return;
      setState(() {
        if (w.isNotEmpty) _workouts = w;
        if (a.isNotEmpty) _articles = a;
        if (d.isNotEmpty) _diets = d;
        if (r.isNotEmpty) _recipes = r;
      });
    } on ApiException {
      // Keep bundled curriculum offline.
    }
  }

  double get _bmi => _weightKg / ((_heightCm / 100) * (_heightCm / 100));
  double get _bmr => (10 * _weightKg) + (6.25 * _heightCm) - (5 * 25) + 5;
  double get _tdee => _bmr * 1.55;
  double get _targetCalories =>
      _goal == 'Cut' ? _tdee - 400 : _goal == 'Bulk' ? _tdee + 350 : _tdee;
  double get _estimated1Rm => _liftWeight * (1 + _liftReps / 30);
  double get _bodyFatPct {
    final diff = math.max(10.0, _waistCm - _neckCm);
    final bf = 495 / (1.0324 - 0.19077 * (math.log(diff) / math.ln10) + 0.15456 * (math.log(_heightCm) / math.ln10)) - 450;
    return bf.clamp(5.0, 45.0);
  }

  @override
  Widget build(BuildContext context) {
    final tabs = ['Workouts', 'Articles', 'Diets', 'Recipes', 'Tools'];

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 6),
          child: Row(
            children: [
              const Expanded(
                child: Text(
                  'Learn & Tools',
                  style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800),
                ),
              ),
              OutlinedButton.icon(
                key: const Key('learn-nutrition-btn'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: ForgeColors.charcoal,
                  visualDensity: VisualDensity.compact,
                ),
                onPressed: () {
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => NutritionScreen(api: widget.api),
                    ),
                  );
                },
                icon: const Icon(Icons.restaurant_menu, size: 16),
                label: const Text('Nutrition'),
              ),
            ],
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
                selectedColor: ForgeColors.lime,
                labelStyle: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: selected ? ForgeColors.onAccent : ForgeColors.charcoal,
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
                leading: const CircleAvatar(backgroundColor: ForgeColors.limeSoft, child: Icon(Icons.fitness_center)),
                title: Text(w['title'].toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
                subtitle: Text('${w['goal']} · ${w['level']} · ${w['daysPerWeek']} days/wk (${w['location']})\n${w['summary']}'),
                isThreeLine: true,
              ),
            )),
      ],
    );
  }

  Widget _buildArticles() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
      children: _articles
          .map((a) => Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  onTap: () {
                    showModalBottomSheet(
                      context: context,
                      isScrollControlled: true,
                      backgroundColor: ForgeColors.surface,
                      shape: const RoundedRectangleBorder(
                        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                      ),
                      builder: (ctx) => Padding(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(a['category'].toString(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: ForgeColors.textSecondary)),
                            const SizedBox(height: 4),
                            Text(a['title'].toString(), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
                            const SizedBox(height: 10),
                            Text(
                              (a['body'] ?? a['summary']).toString(),
                              style: const TextStyle(fontSize: 14, height: 1.45),
                            ),
                            const SizedBox(height: 16),
                            SizedBox(
                              width: double.infinity,
                              child: FilledButton(
                                style: FilledButton.styleFrom(backgroundColor: ForgeColors.charcoal, foregroundColor: Colors.white),
                                onPressed: () => Navigator.pop(ctx),
                                child: const Text('Done Reading'),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                  leading: const CircleAvatar(backgroundColor: ForgeColors.limeSoft, child: Icon(Icons.menu_book)),
                  title: Text(a['title'].toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
                  subtitle: Text('${a['category']} · ${a['readMinutes']} min read\n${a['summary']}'),
                  isThreeLine: true,
                  trailing: const Icon(Icons.chevron_right),
                ),
              ))
          .toList(),
    );
  }

  Widget _buildDiets() {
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
                          Expanded(child: Text(d['title'].toString(), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15))),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(color: ForgeColors.lime, borderRadius: BorderRadius.circular(8)),
                            child: Text('${d['dailyCalories']} kcal', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 11)),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text('${d['goal']} · ${d['dietType']} · P ${d['proteinGrams']}g / C ${d['carbsGrams']}g / F ${d['fatsGrams']}g',
                          style: const TextStyle(fontSize: 12, color: ForgeColors.textSecondary, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 6),
                      Text(d['summary'].toString(), style: const TextStyle(fontSize: 12)),
                    ],
                  ),
                ),
              ))
          .toList(),
    );
  }

  Widget _buildRecipes() {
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
                          Expanded(child: Text(r['title'].toString(), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15))),
                          Text('${r['calories']} kcal', style: const TextStyle(fontWeight: FontWeight.w800)),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text('${r['mealType']} · ${r['prepMinutes']} min · P ${r['proteinGrams']}g | C ${r['carbsGrams']}g | F ${r['fatsGrams']}g',
                          style: const TextStyle(fontSize: 12, color: ForgeColors.textSecondary)),
                      const SizedBox(height: 6),
                      Text('Ingredients: ${r['ingredients']}', style: const TextStyle(fontSize: 12)),
                      const SizedBox(height: 8),
                      Align(
                        alignment: Alignment.centerRight,
                        child: FilledButton.icon(
                          style: FilledButton.styleFrom(
                            backgroundColor: ForgeColors.charcoal,
                            foregroundColor: Colors.white,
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
                      ),
                    ],
                  ),
                ),
              ))
          .toList(),
    );
  }

  Widget _buildTools() {
    final proteinG = (_weightKg * 1.8).round();
    final fatsG = (_targetCalories * 0.25 / 9).round();
    final carbsG = ((_targetCalories - (proteinG * 4) - (fatsG * 9)) / 4).round();
    final platePerSide = math.max(0, (_estimated1Rm - 20) / 2);

    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Body & Calorie Calculators (BMI, BMR, TDEE, Macros, Body Fat)',
                    style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                const SizedBox(height: 10),
                Text('Weight: ${_weightKg.round()} kg · Height: ${_heightCm.round()} cm'),
                Slider(value: _weightKg, min: 40, max: 140, activeColor: ForgeColors.charcoal, onChanged: (v) => setState(() => _weightKg = v)),
                Slider(value: _heightCm, min: 140, max: 210, activeColor: ForgeColors.charcoal, onChanged: (v) => setState(() => _heightCm = v)),
                Text('Waist: ${_waistCm.round()} cm · Neck: ${_neckCm.round()} cm'),
                Slider(value: _waistCm, min: 60, max: 130, activeColor: ForgeColors.charcoal, onChanged: (v) => setState(() => _waistCm = v)),
                Slider(value: _neckCm, min: 28, max: 50, activeColor: ForgeColors.charcoal, onChanged: (v) => setState(() => _neckCm = v)),
                const SizedBox(height: 6),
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
                    _ToolPill(label: 'Est. Body Fat', value: '${_bodyFatPct.toStringAsFixed(1)}%'),
                  ],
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
                const Text('Strength Calculators (Est. 1RM & Barbell Plate Calculator)',
                    style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                const SizedBox(height: 8),
                Text('Lift: ${_liftWeight.round()} kg × $_liftReps reps'),
                Slider(value: _liftWeight, min: 20, max: 200, divisions: 36, activeColor: ForgeColors.charcoal, onChanged: (v) => setState(() => _liftWeight = v)),
                Slider(value: _liftReps.toDouble(), min: 1, max: 15, divisions: 14, activeColor: ForgeColors.charcoal, onChanged: (v) => setState(() => _liftReps = v.round())),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: ForgeColors.limeSoft, borderRadius: BorderRadius.circular(12)),
                  child: Text(
                    'Est. 1RM: ${_estimated1Rm.toStringAsFixed(1)} kg  |  Plate Calc (20kg bar): ${platePerSide.toStringAsFixed(1)} kg per side',
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12),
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
