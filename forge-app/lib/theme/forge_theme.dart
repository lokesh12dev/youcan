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

  // Dark theme complement matching Owner Design System
  static const Color darkBackground = Color(0xFF111210);
  static const Color darkSurface = Color(0xFF1A1B18);
  static const Color darkSurfaceMuted = Color(0xFF262722);
  static const Color darkLimeSoft = Color(0xFF2B3516);
  static const Color darkTextPrimary = Color(0xFFF4F4F0);
  static const Color darkTextSecondary = Color(0xFFA1A19A);
  static const Color darkBorder = Color(0xFF2F302B);
}

ThemeData buildForgeTheme() {
  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    scaffoldBackgroundColor: ForgeColors.background,
    colorScheme: ColorScheme.fromSeed(
      seedColor: ForgeColors.lime,
      brightness: Brightness.light,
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

ThemeData buildForgeDarkTheme() {
  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    scaffoldBackgroundColor: ForgeColors.darkBackground,
    colorScheme: ColorScheme.fromSeed(
      seedColor: ForgeColors.lime,
      brightness: Brightness.dark,
      surface: ForgeColors.darkSurface,
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: ForgeColors.darkBackground,
      elevation: 0,
      scrolledUnderElevation: 0,
      foregroundColor: ForgeColors.darkTextPrimary,
    ),
    cardTheme: CardThemeData(
      color: ForgeColors.darkSurface,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: ForgeColors.darkBorder, width: 1),
      ),
    ),
  );
}
