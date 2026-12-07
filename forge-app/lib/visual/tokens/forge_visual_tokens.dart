import 'package:flutter/material.dart';

/// FORGE VISUAL SYSTEM — measured tokens.
///
/// Every colour below was sampled from the 15 user-supplied reference images
/// (see `FORGE_VISUAL_WORKSPACE/reports/REFERENCE_01_TO_15_ANALYSIS.md`).
/// Values are the measured source colours; where a screen needs a legible
/// variant the derivation is noted. Nothing here is invented brand colour.
class ForgeVisual {
  ForgeVisual._();

  // ---------------------------------------------------------------- canvas
  /// V4 Obsidian canvas tokens (#0B0B0D -> #141416 -> #1C1C20 -> #2A2A30).
  static const Color canvas = Color(0xFF0B0B0D);
  static const Color canvasRaised = Color(0xFF101013);
  static const Color surface = Color(0xFF141416);
  static const Color surfaceHigh = Color(0xFF1C1C20);
  static const Color hairline = Color(0xFF2A2A30);

  // --------------------------------------------------------------- brand
  /// FORGE Signature Crimson Obsidian accents (#E53945 / #9C2019).
  static const Color lime = Color(0xFFE53945);
  static const Color limeDeep = Color(0xFF9C2019);
  static const Color limeMuted = Color(0xFF45120F);

  // ------------------------------------------------ reference palettes
  /// ref_09 olive canvas (#506040).
  static const Color olive = Color(0xFF506040);
  /// ref_10 nutrition canvas (#687048) + accent (#D0E090).
  static const Color moss = Color(0xFF687048);
  static const Color mossAccent = Color(0xFFD0E090);
  /// ref_11 leafy green (#486010).
  static const Color leaf = Color(0xFF486010);
  /// ref_13/14 warm terracotta (#702008 / #803010 / #C1502E).
  static const Color ember = Color(0xFF702008);
  static const Color terracotta = Color(0xFFC1502E);
  /// ref_04 / ref_05 progress blue (#2878F8).
  static const Color blue = Color(0xFF2878F8);
  static const Color blueDeep = Color(0xFF102050);
  /// ref_08 onboarding purple (#503080) and teal (#099F93).
  static const Color violet = Color(0xFF503080);
  static const Color teal = Color(0xFF099F93);
  static const Color rose = Color(0xFFF85870);

  // ------------------------------------------------------------- text
  static const Color textPrimary = Color(0xFFF5F5F7);
  static const Color textSecondary = Color(0xFFA1A1AA);
  static const Color textTertiary = Color(0xFF71717A);
  static const Color onLime = Color(0xFFFFFFFF);

  // ------------------------------------------------------------- radii
  static const double rXs = 8;
  static const double rSm = 12;
  static const double rMd = 16;
  static const double rLg = 22;
  static const double rXl = 28;
  static const double rPill = 999;

  // ------------------------------------------------------------ spacing
  static const double s2 = 2;
  static const double s4 = 4;
  static const double s6 = 6;
  static const double s8 = 8;
  static const double s10 = 10;
  static const double s12 = 12;
  static const double s14 = 14;
  static const double s16 = 16;
  static const double s20 = 20;
  static const double s24 = 24;
  static const double s28 = 28;
  static const double s32 = 32;
  static const double pagePadding = 20;

  // ---------------------------------------------------------- typography
  // The references use a tight geometric grotesque. No licensed font file is
  // bundled, so the platform grotesque is used with the reference tracking.
  static const TextStyle display = TextStyle(
    fontSize: 34,
    height: 1.06,
    fontWeight: FontWeight.w700,
    letterSpacing: -1.1,
    color: textPrimary,
  );
  static const TextStyle title = TextStyle(
    fontSize: 26,
    height: 1.12,
    fontWeight: FontWeight.w700,
    letterSpacing: -0.8,
    color: textPrimary,
  );
  static const TextStyle headline = TextStyle(
    fontSize: 20,
    height: 1.2,
    fontWeight: FontWeight.w600,
    letterSpacing: -0.4,
    color: textPrimary,
  );
  static const TextStyle body = TextStyle(
    fontSize: 15,
    height: 1.35,
    fontWeight: FontWeight.w400,
    letterSpacing: -0.1,
    color: textPrimary,
  );
  static const TextStyle bodyMuted = TextStyle(
    fontSize: 14,
    height: 1.35,
    fontWeight: FontWeight.w400,
    color: textSecondary,
  );
  static const TextStyle label = TextStyle(
    fontSize: 12,
    height: 1.2,
    fontWeight: FontWeight.w600,
    letterSpacing: 0.2,
    color: textSecondary,
  );
  static const TextStyle overline = TextStyle(
    fontSize: 11,
    height: 1.2,
    fontWeight: FontWeight.w600,
    letterSpacing: 1.4,
    color: textTertiary,
  );
  static const TextStyle metric = TextStyle(
    fontSize: 30,
    height: 1.0,
    fontWeight: FontWeight.w700,
    letterSpacing: -1.2,
    color: textPrimary,
    fontFeatures: [FontFeature.tabularFigures()],
  );

  // ------------------------------------------------------------ gradients
  /// Photo scrim used by the reference hero cards (bottom-heavy dark fade).
  static const LinearGradient photoScrim = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: [Color(0x00000000), Color(0x66000000), Color(0xE6000000)],
    stops: [0.35, 0.68, 1.0],
  );

  static const LinearGradient limeGlow = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFFAD2720), Color(0xFF9C2019), Color(0xFF45120F)],
  );

  static const LinearGradient emberGlow = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFF9C2019), Color(0xFF45120F)],
  );

  // ------------------------------------------------------------- shadows
  static List<BoxShadow> get softShadow => const [
        BoxShadow(
          color: Color(0x66000000),
          blurRadius: 24,
          offset: Offset(0, 10),
        ),
      ];

  static List<BoxShadow> get limeShadow => const [
        BoxShadow(
          color: Color(0x409C2019),
          blurRadius: 22,
          offset: Offset(0, 8),
        ),
      ];
}
