import 'package:flutter/material.dart';

class ForgeColors {
  static const Color background = Color(0xFFF6F5F4);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color surfaceMuted = Color(0xFFEEECEA);
  static const Color crimson = Color(0xFF9C2019);
  static const Color crimsonBright = Color(0xFFAD2720);
  static const Color crimsonDeep = Color(0xFF45120F);
  static const Color crimsonGlow = Color(0xFFFF6D64);
  static const Color onAccent = Color(0xFFFFFFFF);
  // Signature Crimson accent mapped cleanly across existing callers.
  static const Color lime = crimson;
  static const Color limeSoft = Color(0x229C2019);
  static const Color charcoal = Color(0xFF161618);
  static const Color textSecondary = Color(0xFF66666D);
  static const Color border = Color(0xFFE3E1DE);
  static const Color success = Color(0xFF078348);
  static const Color warning = Color(0xFFC99B43);
  static const Color danger = Color(0xFFAD2720);

  // Dark Crimson Obsidian theme matching Owner Design System
  static const Color darkBackground = Color(0xFF141414);
  static const Color darkSurface = Color(0xFF1C1C1C);
  static const Color darkSurfaceMuted = Color(0xFF262626);
  static const Color darkLimeSoft = Color(0x339C2019);
  static const Color darkTextPrimary = Color(0xFFF5F5F7);
  static const Color darkTextSecondary = Color(0xFF9F9FA8);
  static const Color darkBorder = Color(0xFF2E2E32);
}

ThemeData buildForgeTheme() {
  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    scaffoldBackgroundColor: ForgeColors.background,
    colorScheme: ColorScheme.fromSeed(
      seedColor: ForgeColors.crimson,
      primary: ForgeColors.crimson,
      onPrimary: ForgeColors.onAccent,
      brightness: Brightness.light,
      surface: ForgeColors.surface,
    ),
    navigationBarTheme: NavigationBarThemeData(
      indicatorColor: ForgeColors.crimson,
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color: states.contains(WidgetState.selected)
              ? ForgeColors.onAccent
              : ForgeColors.textSecondary,
        ),
      ),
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
      seedColor: ForgeColors.crimson,
      primary: ForgeColors.crimson,
      onPrimary: ForgeColors.onAccent,
      brightness: Brightness.dark,
      surface: ForgeColors.darkSurface,
    ),
    navigationBarTheme: NavigationBarThemeData(
      indicatorColor: ForgeColors.crimson,
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color: states.contains(WidgetState.selected)
              ? ForgeColors.onAccent
              : ForgeColors.darkTextSecondary,
        ),
      ),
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
