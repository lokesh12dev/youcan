import 'package:flutter/material.dart';

class ForgeColors {
  static const Color background = Color(0xFFF7F7F5);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color surfaceMuted = Color(0xFFEEEEEC);
  static const Color lime = Color(0xFFD4F95A);
  static const Color limeSoft = Color(0xFFECF9B8);
  static const Color charcoal = Color(0xFF161616);
  static const Color textSecondary = Color(0xFF6E6E6A);
  static const Color border = Color(0xFFE6E6E2);
  static const Color success = Color(0xFF2E8B57);
  static const Color warning = Color(0xFFD97706);
  static const Color danger = Color(0xFFDC2626);
}

ThemeData buildForgeTheme() {
  return ThemeData(
    useMaterial3: true,
    scaffoldBackgroundColor: ForgeColors.background,
    colorScheme: ColorScheme.fromSeed(
      seedColor: ForgeColors.lime,
      surface: ForgeColors.surface,
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: ForgeColors.background,
      elevation: 0,
      scrolledUnderElevation: 0,
      foregroundColor: ForgeColors.charcoal,
    ),
    cardTheme: CardThemeData(
      color: ForgeColors.surface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: ForgeColors.border, width: 1),
      ),
    ),
  );
}
