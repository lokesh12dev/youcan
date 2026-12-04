import 'package:flutter/material.dart';

import '../tokens/forge_assets.dart';
import '../tokens/forge_visual_tokens.dart';
import 'forge_icon.dart';

/// Section label + trailing action, used above every list in the references.
class ForgeSectionHeader extends StatelessWidget {
  const ForgeSectionHeader(
    this.title, {
    super.key,
    this.actionLabel,
    this.onAction,
    this.padding = const EdgeInsets.only(bottom: 12),
  });

  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: padding,
      child: Row(
        children: [
          Expanded(
            child: Text(title, style: ForgeVisual.headline),
          ),
          if (actionLabel != null)
            GestureDetector(
              onTap: onAction,
              behavior: HitTestBehavior.opaque,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      actionLabel!,
                      style: ForgeVisual.label.copyWith(
                        color: ForgeVisual.textSecondary,
                      ),
                    ),
                    const SizedBox(width: 4),
                    const ForgeIcon(
                      ForgeAssets.iChevronRight,
                      size: 14,
                      color: ForgeVisual.textSecondary,
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Small uppercase status chip (ref_09 "IN 2 HOURS", ref_11 "45 Calories").
class ForgePill extends StatelessWidget {
  const ForgePill(
    this.label, {
    super.key,
    this.color = ForgeVisual.lime,
    this.textColor = ForgeVisual.onLime,
    this.icon,
    this.padding = const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
  });

  final String label;
  final Color color;
  final Color textColor;
  final String? icon;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(ForgeVisual.rPill),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            ForgeIcon(icon!, size: 12, color: textColor),
            const SizedBox(width: 5),
          ],
          Text(
            label,
            style: ForgeVisual.label.copyWith(
              color: textColor,
              fontSize: 11,
              letterSpacing: 0.4,
            ),
          ),
        ],
      ),
    );
  }
}

/// Outlined chip for filters (ref_07 "Strength / HIIT / Cardio").
class ForgeFilterChip extends StatelessWidget {
  const ForgeFilterChip(
    this.label, {
    super.key,
    this.selected = false,
    this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: selected ? ForgeVisual.lime : Colors.transparent,
          borderRadius: BorderRadius.circular(ForgeVisual.rPill),
          border: Border.all(
            color: selected ? ForgeVisual.lime : ForgeVisual.hairline,
          ),
        ),
        child: Text(
          label,
          style: ForgeVisual.label.copyWith(
            color: selected ? ForgeVisual.onLime : ForgeVisual.textSecondary,
            fontSize: 12,
          ),
        ),
      ),
    );
  }
}

/// Filled primary action (ref_09 START, ref_11 Get Started).
class ForgePrimaryButton extends StatelessWidget {
  const ForgePrimaryButton({
    super.key,
    required this.label,
    this.onPressed,
    this.icon,
    this.expand = true,
    this.height = 54,
    this.color = ForgeVisual.lime,
    this.foreground = ForgeVisual.onLime,
    this.busy = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final String? icon;
  final bool expand;
  final double height;
  final Color color;
  final Color foreground;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null && !busy;
    final child = Row(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (busy)
          SizedBox(
            width: 18,
            height: 18,
            child: CircularProgressIndicator(
              strokeWidth: 2,
              valueColor: AlwaysStoppedAnimation(foreground),
            ),
          )
        else if (icon != null)
          ForgeIcon(icon!, size: 18, color: foreground),
        if (busy || icon != null) const SizedBox(width: 8),
        Text(
          label,
          style: ForgeVisual.body.copyWith(
            fontWeight: FontWeight.w700,
            color: foreground,
            fontSize: 15,
          ),
        ),
      ],
    );
    final button = Material(
      color: enabled ? color : color.withValues(alpha: 0.35),
      borderRadius: BorderRadius.circular(ForgeVisual.rPill),
      child: InkWell(
        onTap: enabled ? onPressed : null,
        borderRadius: BorderRadius.circular(ForgeVisual.rPill),
        child: SizedBox(
          height: height,
          child: Center(child: child),
        ),
      ),
    );
    if (!expand) {
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        child: button,
      );
    }
    return button;
  }
}

/// Ghost/outlined action (ref_02 "Create an Account").
class ForgeGhostButton extends StatelessWidget {
  const ForgeGhostButton({
    super.key,
    required this.label,
    this.onPressed,
    this.height = 52,
  });

  final String label;
  final VoidCallback? onPressed;
  final double height;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height,
      child: OutlinedButton(
        onPressed: onPressed,
        style: OutlinedButton.styleFrom(
          side: const BorderSide(color: ForgeVisual.hairline),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(ForgeVisual.rPill),
          ),
          foregroundColor: ForgeVisual.textPrimary,
        ),
        child: Text(
          label,
          style: ForgeVisual.body.copyWith(fontWeight: FontWeight.w600),
        ),
      ),
    );
  }
}

/// Rounded dark card with optional border — the base surface in refs 05/09/11.
class ForgeCard extends StatelessWidget {
  const ForgeCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.color = ForgeVisual.surface,
    this.radius = ForgeVisual.rLg,
    this.border,
    this.onTap,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color color;
  final double radius;
  final Color? border;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final content = Container(
      padding: padding,
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(radius),
        border: border == null ? null : Border.all(color: border!),
      ),
      child: child,
    );
    if (onTap == null) return content;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(radius),
        child: content,
      ),
    );
  }
}

/// Photo hero card with the reference's bottom scrim and overlaid content.
class ForgeHeroCard extends StatelessWidget {
  const ForgeHeroCard({
    super.key,
    required this.asset,
    this.height = 210,
    this.radius = ForgeVisual.rXl,
    this.child,
    this.alignment = Alignment.center,
    this.onTap,
  });

  final String asset;
  final double height;
  final double radius;
  final Widget? child;
  final Alignment alignment;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final content = ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: SizedBox(
        height: height,
        width: double.infinity,
        child: Stack(
          fit: StackFit.expand,
          children: [
            ForgePhoto(asset, alignment: alignment),
            const DecoratedBox(
              decoration: BoxDecoration(gradient: ForgeVisual.photoScrim),
            ),
            if (child != null)
              Padding(
                padding: const EdgeInsets.all(18),
                child: Align(
                  alignment: Alignment.bottomLeft,
                  child: child,
                ),
              ),
          ],
        ),
      ),
    );
    if (onTap == null) return content;
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: content,
    );
  }
}

/// Stat block used in ref_02 ("Total Time 47 min") and ref_05.
class ForgeStatTile extends StatelessWidget {
  const ForgeStatTile({
    super.key,
    required this.label,
    required this.value,
    this.unit,
    this.icon,
    this.accent = ForgeVisual.textPrimary,
    this.width,
  });

  final String label;
  final String value;
  final String? unit;
  final String? icon;
  final Color accent;
  final double? width;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: ForgeVisual.surface,
        borderRadius: BorderRadius.circular(ForgeVisual.rMd),
        border: Border.all(color: ForgeVisual.hairline.withValues(alpha: 0.6)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              if (icon != null) ...[
                ForgeIcon(icon!, size: 13, color: ForgeVisual.textTertiary),
                const SizedBox(width: 6),
              ],
              Expanded(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: ForgeVisual.label.copyWith(
                    color: ForgeVisual.textTertiary,
                    fontSize: 11,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          RichText(
            text: TextSpan(
              children: [
                TextSpan(
                  text: value,
                  style: ForgeVisual.headline.copyWith(
                    fontSize: 22,
                    color: accent,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                if (unit != null)
                  TextSpan(
                    text: ' $unit',
                    style: ForgeVisual.label.copyWith(
                      color: ForgeVisual.textTertiary,
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// List row with a square photo thumb (ref_09 Today list).
class ForgeListRow extends StatelessWidget {
  const ForgeListRow({
    super.key,
    required this.title,
    this.subtitle,
    this.asset,
    this.leadingIcon,
    this.trailing,
    this.onTap,
    this.thumbSize = 52,
    this.tint,
  });

  final String title;
  final String? subtitle;
  final String? asset;
  final String? leadingIcon;
  final Widget? trailing;
  final VoidCallback? onTap;
  final double thumbSize;
  final Color? tint;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(ForgeVisual.rMd),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
          child: Row(
            children: [
              if (asset != null)
                ClipRRect(
                  borderRadius: BorderRadius.circular(ForgeVisual.rSm),
                  child: SizedBox(
                    width: thumbSize,
                    height: thumbSize,
                    child: ForgePhoto(asset!),
                  ),
                )
              else if (leadingIcon != null)
                Container(
                  width: thumbSize,
                  height: thumbSize,
                  decoration: BoxDecoration(
                    color: (tint ?? ForgeVisual.lime).withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(ForgeVisual.rSm),
                  ),
                  child: Center(
                    child: ForgeIcon(
                      leadingIcon!,
                      size: 22,
                      color: tint ?? ForgeVisual.lime,
                    ),
                  ),
                ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: ForgeVisual.body.copyWith(
                        fontWeight: FontWeight.w600,
                        fontSize: 14.5,
                      ),
                    ),
                    if (subtitle != null) ...[
                      const SizedBox(height: 3),
                      Text(
                        subtitle!,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: ForgeVisual.label.copyWith(
                          color: ForgeVisual.textTertiary,
                          fontWeight: FontWeight.w400,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (trailing != null) ...[
                const SizedBox(width: 10),
                trailing!,
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Honest empty state — never a fake row.
class ForgeEmptyState extends StatelessWidget {
  const ForgeEmptyState({
    super.key,
    required this.title,
    required this.message,
    this.icon,
    this.action,
    this.compact = false,
  });

  final String title;
  final String message;
  final String? icon;
  final Widget? action;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.symmetric(
        horizontal: 18,
        vertical: compact ? 18 : 28,
      ),
      decoration: BoxDecoration(
        color: ForgeVisual.surface,
        borderRadius: BorderRadius.circular(ForgeVisual.rLg),
        border: Border.all(color: ForgeVisual.hairline.withValues(alpha: 0.5)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            ForgeIcon(icon!, size: 26, color: ForgeVisual.textTertiary),
            const SizedBox(height: 12),
          ],
          Text(
            title,
            textAlign: TextAlign.center,
            style: ForgeVisual.body.copyWith(fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 6),
          Text(
            message,
            textAlign: TextAlign.center,
            style: ForgeVisual.bodyMuted.copyWith(fontSize: 13),
          ),
          if (action != null) ...[
            const SizedBox(height: 14),
            action!,
          ],
        ],
      ),
    );
  }
}

/// Inline error with retry — used instead of silently showing stale data.
class ForgeErrorNotice extends StatelessWidget {
  const ForgeErrorNotice({
    super.key,
    required this.message,
    this.onRetry,
  });

  final String message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: ForgeVisual.ember.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(ForgeVisual.rMd),
        border: Border.all(color: ForgeVisual.terracotta.withValues(alpha: 0.4)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Text(
              message,
              style: ForgeVisual.bodyMuted.copyWith(
                fontSize: 12.5,
                color: const Color(0xFFFFC9B8),
              ),
            ),
          ),
          if (onRetry != null)
            TextButton(
              onPressed: onRetry,
              style: TextButton.styleFrom(
                foregroundColor: ForgeVisual.lime,
                padding: const EdgeInsets.symmetric(horizontal: 8),
                minimumSize: const Size(0, 32),
              ),
              child: const Text('Retry'),
            ),
        ],
      ),
    );
  }
}

/// Skeleton shimmer block for first load (no fake content).
class ForgeSkeleton extends StatefulWidget {
  const ForgeSkeleton({
    super.key,
    this.height = 120,
    this.radius = ForgeVisual.rLg,
  });

  final double height;
  final double radius;

  @override
  State<ForgeSkeleton> createState() => _ForgeSkeletonState();
}

class _ForgeSkeletonState extends State<ForgeSkeleton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _c,
      builder: (context, _) => Container(
        height: widget.height,
        decoration: BoxDecoration(
          color: Color.lerp(
            const Color(0xFF17171A),
            const Color(0xFF232327),
            _c.value,
          ),
          borderRadius: BorderRadius.circular(widget.radius),
        ),
      ),
    );
  }
}

/// Page shell with the reference's near-black canvas and soft top glow.
class ForgePage extends StatelessWidget {
  const ForgePage({
    super.key,
    required this.child,
    this.glow,
    this.padding = const EdgeInsets.fromLTRB(
      ForgeVisual.pagePadding,
      8,
      ForgeVisual.pagePadding,
      24,
    ),
    this.controller,
  });

  final Widget child;
  final Color? glow;
  final EdgeInsetsGeometry padding;
  final ScrollController? controller;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: ForgeVisual.canvas,
      child: Stack(
        children: [
          if (glow != null)
            Positioned(
              top: -160,
              left: -60,
              right: -60,
              child: IgnorePointer(
                child: Container(
                  height: 360,
                  decoration: BoxDecoration(
                    gradient: RadialGradient(
                      colors: [glow!.withValues(alpha: 0.28), Colors.transparent],
                      radius: 0.7,
                    ),
                  ),
                ),
              ),
            ),
          ListView(
            controller: controller,
            padding: padding,
            physics: const BouncingScrollPhysics(),
            children: [child],
          ),
        ],
      ),
    );
  }
}
