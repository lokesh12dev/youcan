// Focused coverage for cook mode: method parsing, timer extraction and
// resuming persisted step progress.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/screens/nutrition/cook_mode_screen.dart';
import 'package:forge_app/theme/forge_theme.dart';

class _CookVault extends OfflineVault {
  _CookVault() : super(tokenStore: SecureTokenStore(InMemorySecretDriver()));

  final Map<String, Map<String, dynamic>> maps = {};

  @override
  Map<String, dynamic>? loadJsonMap(String key) {
    final value = maps[key];
    return value == null ? null : Map<String, dynamic>.from(value);
  }

  @override
  Future<void> saveJsonMap(String key, Map<String, dynamic> value) async {
    maps[key] = Map<String, dynamic>.from(value);
  }
}

void main() {
  test('splits numbered method lines into ordered steps', () {
    final steps = parseCookSteps(
      '1. Boil 1 litre water for 4 minutes.\n'
      '2) Add rice and simmer for 10-12 mins.\n'
      'Step 3: Rest for 2 minutes before serving.',
    );
    expect(steps, hasLength(3));
    expect(steps[0].body, 'Boil 1 litre water for 4 minutes.');
    expect(steps[0].duration, const Duration(minutes: 4));
    expect(steps[1].body, 'Add rice and simmer for 10-12 mins.');
    expect(steps[1].duration, const Duration(minutes: 12));
    expect(steps[2].body, 'Rest for 2 minutes before serving.');
    expect(steps[2].duration, const Duration(minutes: 2));
  });

  test('splits a prose method into sentences and ignores bad durations', () {
    final steps = parseCookSteps(
      'Cook the rice. Sear the paneer until golden. Combine and serve.',
    );
    expect(steps, hasLength(3));
    expect(steps[1].body, 'Sear the paneer until golden.');
    expect(parseStepDuration('no timing here'), isNull);
    expect(parseStepDuration('rest 0 minutes'), isNull);
    expect(parseStepDuration('marinate 1 hour'), const Duration(hours: 1));
    expect(parseStepDuration('stir 30 seconds'), const Duration(seconds: 30));
  });

  testWidgets('cook mode advances steps, runs the timer and resumes progress', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final vault = _CookVault();
    const instructions =
        '1. Boil water for 4 minutes.\n'
        '2. Add rice and simmer 10-12 mins.\n'
        '3. Rest for 2 minutes.';

    Widget build() => MaterialApp(
          theme: buildForgeDarkTheme(),
          home: CookModeScreen(
            recipeId: 'recipe-cook',
            recipeTitle: 'Test Pongal',
            instructions: instructions,
            vault: vault,
            userId: 'u-cook',
          ),
        );

    await tester.pumpWidget(build());
    expect(find.text('Step 1 of 3'), findsOneWidget);
    expect(find.text('Boil water for 4 minutes.'), findsOneWidget);
    expect(find.text('0 done'), findsOneWidget);

    await tester.tap(find.byKey(const Key('cook-timer-toggle')));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('3:59'), findsOneWidget);
    await tester.tap(find.byKey(const Key('cook-timer-reset')));
    await tester.pump();
    expect(find.text('4:00'), findsOneWidget);

    await tester.tap(find.byKey(const Key('cook-toggle-done')));
    await tester.pump();
    expect(find.text('Marked done — undo'), findsOneWidget);

    await tester.tap(find.byKey(const Key('cook-next')));
    await tester.pump();
    expect(find.text('Step 2 of 3'), findsOneWidget);
    expect(find.text('Add rice and simmer 10-12 mins.'), findsOneWidget);
    expect(find.text('12:00'), findsOneWidget);

    // Reopen the screen with the same vault: it resumes on the saved step.
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(build());
    await tester.pump();
    expect(find.text('Step 2 of 3'), findsOneWidget);
    expect(find.text('1 done'), findsOneWidget);
    expect(find.text('Add rice and simmer 10-12 mins.'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    expect(tester.takeException(), isNull);
  });
}
