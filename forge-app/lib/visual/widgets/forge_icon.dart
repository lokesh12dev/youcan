import 'package:flutter/material.dart';

/// Renders one of the reconstructed FORGE icon PNGs as a tinted glyph.
///
/// The source files are white-on-transparent 96 px renders of the vectors in
/// `FORGE_VISUAL_WORKSPACE/icons/`. Tinting is done with [BlendMode.srcIn] so a
/// single asset works on every surface.
class ForgeIcon extends StatelessWidget {
  const ForgeIcon(
    this.asset, {
    super.key,
    this.size = 22,
    this.color,
    this.opacity = 1,
  });

  final String asset;
  final double size;
  final Color? color;
  final double opacity;

  @override
  Widget build(BuildContext context) {
    final tint = (color ?? Theme.of(context).colorScheme.onSurface)
        .withValues(alpha: opacity);
    return Image.asset(
      asset,
      width: size,
      height: size,
      color: tint,
      colorBlendMode: BlendMode.srcIn,
      filterQuality: FilterQuality.medium,
      gaplessPlayback: true,
      excludeFromSemantics: true,
    );
  }
}

/// Circular photo/asset thumbnail with an optional ring.
class ForgeAvatar extends StatelessWidget {
  const ForgeAvatar(
    this.asset, {
    super.key,
    this.size = 44,
    this.ringColor,
    this.ringWidth = 2,
    this.background,
  });

  final String asset;
  final double size;
  final Color? ringColor;
  final double ringWidth;
  final Color? background;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: background,
        border: ringColor == null
            ? null
            : Border.all(color: ringColor!, width: ringWidth),
      ),
      clipBehavior: Clip.antiAlias,
      child: Image.asset(
        asset,
        fit: BoxFit.cover,
        filterQuality: FilterQuality.medium,
      ),
    );
  }
}

/// Square/rounded photo with a loading fade so image swaps never flash.
class ForgePhoto extends StatelessWidget {
  const ForgePhoto(
    this.asset, {
    super.key,
    this.fit = BoxFit.cover,
    this.radius = 0,
    this.alignment = Alignment.center,
  });

  final String asset;
  final BoxFit fit;
  final double radius;
  final Alignment alignment;

  @override
  Widget build(BuildContext context) {
    final image = Image.asset(
      asset,
      fit: fit,
      alignment: alignment,
      filterQuality: FilterQuality.medium,
      frameBuilder: (context, child, frame, wasSync) {
        if (wasSync || frame != null) {
          return AnimatedOpacity(
            opacity: 1,
            duration: const Duration(milliseconds: 180),
            child: child,
          );
        }
        return const ColoredBox(color: Color(0xFF1B1B1E));
      },
    );
    if (radius <= 0) return image;
    return ClipRRect(borderRadius: BorderRadius.circular(radius), child: image);
  }
}
