import 'package:flutter/material.dart';

class ForgeColors {
  static const Color background = Color(0xFFF6F5F4);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color surfaceMuted = Color(0xFFEEECEA);
  static const Color crimson = Color(0xFFE53945);
  static const Color crimsonBright = Color(0xFFFF525E);
  static const Color crimsonDeep = Color(0xFF9C2019);
  static const Color crimsonGlow = Color(0xFFFF6D64);
  static const Color onAccent = Color(0xFFFFFFFF);
  // Signature Crimson accent mapped cleanly across existing callers.
  static const Color lime = crimsonDeep;
  static const Color limeSoft = Color(0x22E53945);
  static const Color charcoal = Color(0xFF161618);
  static const Color textSecondary = Color(0xFF66666D);
  static const Color border = Color(0xFFE3E1DE);
  static const Color success = Color(0xFF078348);
  static const Color warning = Color(0xFFC99B43);
  static const Color danger = Color(0xFFE53945);

  // V4 Primary Dark Obsidian Design Tokens (#0B0B0D / #141416 / #1C1C20 / #E53945)
  static const Color darkBackground = Color(0xFF0B0B0D);
  static const Color darkSurface = Color(0xFF141416);
  static const Color darkSurfaceMuted = Color(0xFF1C1C20);
  static const Color darkLimeSoft = Color(0x33E53945);
  static const Color darkTextPrimary = Color(0xFFF5F5F7);
  static const Color darkTextSecondary = Color(0xFFA4A4AE);
  static const Color darkBorder = Color(0xFF2A2A30);
}

ThemeData buildForgeTheme() {
  return ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    scaffoldBackgroundColor: ForgeColors.background,
    colorScheme: ColorScheme.fromSeed(
      seedColor: ForgeColors.crimsonDeep,
      primary: ForgeColors.crimsonDeep,
      onPrimary: ForgeColors.onAccent,
      brightness: Brightness.light,
      surface: ForgeColors.surface,
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: ForgeColors.surface,
      indicatorColor: ForgeColors.crimsonDeep,
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => TextStyle(
          fontSize: 12,
          fontWeight: states.contains(WidgetState.selected)
              ? FontWeight.w700
              : FontWeight.w500,
          color: states.contains(WidgetState.selected)
              ? ForgeColors.crimsonDeep
              : ForgeColors.textSecondary,
        ),
      ),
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
    colorScheme: const ColorScheme.dark(
      primary: ForgeColors.crimson,
      onPrimary: ForgeColors.onAccent,
      secondary: ForgeColors.crimsonBright,
      onSecondary: ForgeColors.onAccent,
      surface: ForgeColors.darkSurface,
      onSurface: ForgeColors.darkTextPrimary,
      onSurfaceVariant: ForgeColors.darkTextSecondary,
      outline: ForgeColors.darkBorder,
      error: ForgeColors.crimsonBright,
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: ForgeColors.darkSurface,
      indicatorColor: ForgeColors.crimsonDeep,
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => TextStyle(
          fontSize: 12,
          fontWeight: states.contains(WidgetState.selected)
              ? FontWeight.w700
              : FontWeight.w500,
          color: states.contains(WidgetState.selected)
              ? ForgeColors.darkTextPrimary
              : ForgeColors.darkTextSecondary,
        ),
      ),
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
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: ForgeColors.crimsonDeep,
        foregroundColor: ForgeColors.onAccent,
        minimumSize: const Size(44, 48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: ForgeColors.darkSurfaceMuted,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: ForgeColors.darkBorder),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: ForgeColors.darkBorder),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: ForgeColors.crimson, width: 1.5),
      ),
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
