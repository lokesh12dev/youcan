import 'package:flutter/material.dart';

import '../tokens/forge_assets.dart';
import '../tokens/forge_visual_tokens.dart';
import 'forge_icon.dart';

/// Page chrome shared by every reference-derived screen.
///
/// Mirrors the measured reference layout: 20 px page padding, a compact top
/// bar with an optional back affordance, a large display title, and a soft
/// radial glow behind the header.
class ForgeScaffold extends StatelessWidget {
  const ForgeScaffold({
    super.key,
    required this.title,
    this.subtitle,
    this.leading,
    this.actions = const [],
    this.glow,
    this.body,
    this.floatingActionButton,
    this.showBack = false,
    this.onBack,
  });

  final String title;
  final String? subtitle;
  final Widget? leading;
  final List<Widget> actions;
  final Color? glow;
  final Widget? body;
  final Widget? floatingActionButton;
  final bool showBack;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: ForgeVisual.canvas,
      floatingActionButton: floatingActionButton,
      body: SafeArea(
        bottom: false,
        child: Stack(
          children: [
            if (glow != null)
              Positioned(
                top: -180,
                left: -80,
                right: -80,
                child: IgnorePointer(
                  child: Container(
                    height: 380,
                    decoration: BoxDecoration(
                      gradient: RadialGradient(
                        colors: [
                          glow!.withValues(alpha: 0.30),
                          Colors.transparent,
                        ],
                        radius: 0.75,
                      ),
                    ),
                  ),
                ),
              ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _TopBar(
                  title: title,
                  subtitle: subtitle,
                  leading: leading,
                  actions: actions,
                  showBack: showBack,
                  onBack: onBack ?? () => Navigator.of(context).maybePop(),
                ),
                Expanded(
                  child: body ?? const SizedBox.shrink(),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _TopBar extends StatelessWidget {
  const _TopBar({
    required this.title,
    required this.subtitle,
    required this.leading,
    required this.actions,
    required this.showBack,
    required this.onBack,
  });

  final String title;
  final String? subtitle;
  final Widget? leading;
  final List<Widget> actions;
  final bool showBack;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        ForgeVisual.pagePadding,
        10,
        ForgeVisual.pagePadding,
        14,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          if (showBack) ...[
            _CircleIconButton(
              asset: ForgeAssets.iBack,
              onTap: onBack,
              tooltip: 'Back',
            ),
            const SizedBox(width: 12),
          ] else if (leading != null) ...[
            leading!,
            const SizedBox(width: 12),
          ],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: ForgeVisual.title.copyWith(fontSize: 22),
                ),
                if (subtitle != null) ...[
                  const SizedBox(height: 2),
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
          for (final action in actions) ...[
            const SizedBox(width: 8),
            action,
          ],
        ],
      ),
    );
  }
}

class _CircleIconButton extends StatelessWidget {
  const _CircleIconButton({
    required this.asset,
    required this.onTap,
    this.tooltip,
  });

  final String asset;
  final VoidCallback onTap;
  final String? tooltip;

  @override
  Widget build(BuildContext context) {
    final button = Material(
      color: ForgeVisual.surface,
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: SizedBox(
          width: 42,
          height: 42,
          child: Center(
            child: ForgeIcon(asset, size: 18, color: ForgeVisual.textPrimary),
          ),
        ),
      ),
    );
    if (tooltip == null) return button;
    return Tooltip(message: tooltip!, child: button);
  }
}

/// Round icon action for the top bar (bell, search, filter).
class ForgeIconButton extends StatelessWidget {
  const ForgeIconButton({
    super.key,
    required this.asset,
    required this.onTap,
    this.tooltip,
    this.size = 42,
    this.iconSize = 18,
    this.badge = false,
  });

  final String asset;
  final VoidCallback onTap;
  final String? tooltip;
  final double size;
  final double iconSize;
  final bool badge;

  @override
  Widget build(BuildContext context) {
    Widget button = Material(
      color: ForgeVisual.surface,
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: SizedBox(
          width: size,
          height: size,
          child: Stack(
            alignment: Alignment.center,
            children: [
              ForgeIcon(asset, size: iconSize, color: ForgeVisual.textPrimary),
              if (badge)
                Positioned(
                  top: size * 0.24,
                  right: size * 0.24,
                  child: Container(
                    width: 7,
                    height: 7,
                    decoration: const BoxDecoration(
                      color: ForgeVisual.rose,
                      shape: BoxShape.circle,
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
    if (tooltip != null) button = Tooltip(message: tooltip!, child: button);
    return button;
  }
}
