import 'package:flutter/material.dart';
import '../../../theme/forge_theme.dart';

class OwnerStatusPill extends StatelessWidget {
  const OwnerStatusPill({
    super.key,
    required this.label,
    this.tone = OwnerPillTone.neutral,
  });

  final String label;
  final OwnerPillTone tone;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    Color bg;
    Color fg;
    switch (tone) {
      case OwnerPillTone.live:
        bg = isDark ? ForgeColors.darkLimeSoft : ForgeColors.limeSoft;
        fg = isDark ? ForgeColors.crimsonGlow : ForgeColors.crimson;
        break;
      case OwnerPillTone.warning:
        bg = ForgeColors.warning.withValues(alpha: 0.14);
        fg = ForgeColors.warning;
        break;
      case OwnerPillTone.danger:
        bg = ForgeColors.danger.withValues(alpha: 0.14);
        fg = ForgeColors.danger;
        break;
      case OwnerPillTone.neutral:
        bg = isDark ? ForgeColors.darkSurfaceMuted : ForgeColors.surfaceMuted;
        fg = isDark ? ForgeColors.darkTextSecondary : ForgeColors.textSecondary;
        break;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w700,
          color: fg,
        ),
      ),
    );
  }
}

enum OwnerPillTone { live, warning, danger, neutral }

class OwnerKpiTile extends StatelessWidget {
  const OwnerKpiTile({
    super.key,
    required this.label,
    required this.valueText,
    required this.subtitle,
    required this.badgeLabel,
    this.tone = OwnerPillTone.neutral,
  });

  final String label;
  final String valueText;
  final String subtitle;
  final String badgeLabel;
  final OwnerPillTone tone;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted =
        isDark ? ForgeColors.darkTextSecondary : ForgeColors.textSecondary;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: muted,
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                Flexible(
                  flex: 0,
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 92),
                    child: OwnerStatusPill(label: badgeLabel, tone: tone),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              valueText,
              style: const TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w800,
                fontFeatures: [FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(height: 4),
            Text(
              subtitle,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 11, color: muted, height: 1.35),
            ),
          ],
        ),
      ),
    );
  }
}

class OwnerErrorCard extends StatelessWidget {
  const OwnerErrorCard({
    super.key,
    required this.message,
    required this.onRetry,
  });

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.error_outline, color: ForgeColors.danger, size: 32),
            const SizedBox(height: 8),
            Text(
              message,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh, size: 16),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }
}

class OwnerEmptyCard extends StatelessWidget {
  const OwnerEmptyCard({
    super.key,
    required this.title,
    required this.description,
    this.action,
  });

  final String title;
  final String description;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted =
        isDark ? ForgeColors.darkTextSecondary : ForgeColors.textSecondary;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.inbox_outlined, size: 32, color: muted),
            const SizedBox(height: 8),
            Text(
              title,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 4),
            Text(
              description,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12, color: muted, height: 1.4),
            ),
            if (action != null) ...[
              const SizedBox(height: 12),
              action!,
            ],
          ],
        ),
      ),
    );
  }
}

class OwnerPlannedCard extends StatelessWidget {
  const OwnerPlannedCard({
    super.key,
    required this.title,
    required this.scheduledPhase,
    required this.description,
    required this.contracts,
  });

  final String title;
  final int scheduledPhase;
  final String description;
  final List<String> contracts;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted =
        isDark ? ForgeColors.darkTextSecondary : ForgeColors.textSecondary;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    title,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                OwnerStatusPill(
                  label: 'Planned • Phase $scheduledPhase',
                  tone: OwnerPillTone.neutral,
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              description,
              style: TextStyle(fontSize: 12, color: muted, height: 1.4),
            ),
            const SizedBox(height: 10),
            ...contracts.map(
              (c) => Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('• ', style: TextStyle(fontSize: 12, color: muted)),
                    Expanded(
                      child: Text(
                        c,
                        style: TextStyle(fontSize: 12, color: muted),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
