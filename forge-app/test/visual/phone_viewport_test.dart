import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:forge_app/visual/screens/exercise_library_screen.dart';
import 'package:forge_app/visual/screens/nutrition_screen.dart';
import 'package:forge_app/visual/screens/profile_screen.dart';
import 'package:forge_app/visual/screens/progress_screen.dart';
import 'package:forge_app/visual/tokens/forge_visual_tokens.dart';
import 'package:forge_app/visual/widgets/forge_components.dart';
import 'package:forge_app/visual/widgets/forge_scaffold.dart';

/// Phone-viewport gate (AGENTS.md §3.7): every reference screen must lay out at
/// 390×844 without overflow, clipped buttons or unbounded-height errors.
void main() {
  const phone = Size(390, 844);

  Future<void> pumpPhone(WidgetTester tester, Widget child) async {
    tester.view.physicalSize = phone;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark(useMaterial3: true),
        home: child,
      ),
    );
    await tester.pump(const Duration(milliseconds: 50));
  }

  final summary = NutritionSummary(
    totals: const NutritionTotals(
      calories: 1840,
      proteinGrams: 132,
      carbsGrams: 190,
      fatsGrams: 54,
    ),
    calorieGoal: 2200,
    targetProtein: 160,
    targetCarbs: 240,
    targetFats: 70,
  );

  testWidgets('nutrition summary fits 390x844', (tester) async {
    await pumpPhone(
      tester,
      Scaffold(
        backgroundColor: ForgeVisual.canvas,
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(ForgeVisual.pagePadding),
          child: summary,
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(find.text('1840'), findsOneWidget);
  });

  testWidgets('nutrition summary without a goal is honest', (tester) async {
    await pumpPhone(
      tester,
      Scaffold(
        backgroundColor: ForgeVisual.canvas,
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(ForgeVisual.pagePadding),
          child: const NutritionSummary(
            totals: NutritionTotals(
              calories: 0,
              proteinGrams: 0,
              carbsGrams: 0,
              fatsGrams: 0,
            ),
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(find.text('0 kcal logged'), findsOneWidget);
  });

  testWidgets('food log tile fits 390x844', (tester) async {
    await pumpPhone(
      tester,
      Scaffold(
        backgroundColor: ForgeVisual.canvas,
        body: Padding(
          padding: const EdgeInsets.all(ForgeVisual.pagePadding),
          child: FoodLogTile(
            entry: const FoodEntry(
              id: 'x',
              mealType: 'Breakfast',
              itemName: 'Oats with blueberries and almonds',
              calories: 420,
              proteinGrams: 18,
              carbsGrams: 52,
              fatsGrams: 12,
            ),
            onDelete: () {},
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('recipe tile fits 390x844', (tester) async {
    await pumpPhone(
      tester,
      Scaffold(
        backgroundColor: ForgeVisual.canvas,
        body: Padding(
          padding: const EdgeInsets.all(ForgeVisual.pagePadding),
          child: const RecipeTile(
            recipe: RecipeEntry(
              id: 'r',
              title: 'Grilled salmon with herb and garlic pasta',
              mealType: 'Dinner',
              calories: 273,
              proteinGrams: 24,
              carbsGrams: 22,
              fatsGrams: 9,
              prepMinutes: 25,
            ),
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('exercise editorial card fits 390x844', (tester) async {
    await pumpPhone(
      tester,
      Scaffold(
        backgroundColor: ForgeVisual.canvas,
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(ForgeVisual.pagePadding),
          child: const ExerciseEditorialCard(
            overline: 'Legs & Power',
            title: 'Barbell Back Squat',
            subtitle: 'Quadriceps · Glutes',
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('exercise grid fits two columns at 390', (tester) async {
    await pumpPhone(
      tester,
      Scaffold(
        backgroundColor: ForgeVisual.canvas,
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(ForgeVisual.pagePadding),
          child: GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              mainAxisSpacing: 14,
              crossAxisSpacing: 14,
              childAspectRatio: 0.78,
            ),
            itemCount: 4,
            itemBuilder: (context, index) => ExerciseGridTile(
              exercise: ExerciseEntry(
                id: '$index',
                assetId: 'a$index',
                name: 'Bulgarian Split Squat variation $index',
                section: 'Legs',
                muscleSection: 'Lower body',
                primaryMuscles: 'Quadriceps',
                mediaType: 'Video',
              ),
            ),
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('profile view fits 390x844', (tester) async {
    await pumpPhone(
      tester,
      Scaffold(
        backgroundColor: ForgeVisual.canvas,
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(ForgeVisual.pagePadding),
          child: const ProfileView(
            name: 'Alexandria Montgomery',
            subtitle: 'alexandria.montgomery@example.com',
            stats: ProfileStats(
              workouts: 128,
              totalMinutes: 4210,
              streakDays: 12,
              volumeKg: 184000,
            ),
            roleLabel: 'MEMBER',
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('progress view fits 390x844 with and without goal',
      (tester) async {
    final week = [
      for (var i = 0; i < 7; i++)
        DayVolume(
          label: const ['M', 'T', 'W', 'T', 'F', 'S', 'S'][i],
          volumeKg: i.isEven ? 1200 : 0,
          sessions: i.isEven ? 1 : 0,
        ),
    ];
    await pumpPhone(
      tester,
      Scaffold(
        backgroundColor: ForgeVisual.canvas,
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(ForgeVisual.pagePadding),
          child: ProgressView(
            consumedCalories: 1840,
            calorieGoal: 2200,
            proteinGrams: 132,
            carbsGrams: 190,
            fatsGrams: 54,
            week: week,
            totalVolumeKg: 4200,
            totalSessions: 4,
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(find.text('84% of daily goal'), findsOneWidget);

    await pumpPhone(
      tester,
      Scaffold(
        backgroundColor: ForgeVisual.canvas,
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(ForgeVisual.pagePadding),
          child: ProgressView(
            consumedCalories: 0,
            calorieGoal: null,
            proteinGrams: 0,
            carbsGrams: 0,
            fatsGrams: 0,
            week: week,
            totalVolumeKg: 0,
            totalSessions: 0,
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(find.text('No calorie goal set'), findsOneWidget);
  });

  testWidgets('page chrome fits 390x844', (tester) async {
    await pumpPhone(
      tester,
      ForgeScaffold(
        title: 'Nutrition',
        subtitle: '2026-12-04',
        showBack: true,
        glow: ForgeVisual.moss,
        body: ListView(
          padding: const EdgeInsets.all(ForgeVisual.pagePadding),
          children: [
            summary,
            const SizedBox(height: 20),
            const ForgeEmptyState(
              title: 'Nothing logged yet',
              message:
                  'Meals you add appear here with their measured macros. '
                  'Nothing is filled in for you.',
            ),
          ],
        ),
      ),
    );
    expect(tester.takeException(), isNull);
  });
}
