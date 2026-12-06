import 'package:flutter/material.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../gyms/find_gym_screen.dart';

class SpaceTab extends StatelessWidget {
  const SpaceTab({super.key, required this.api});

  final ForgeApiClient api;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 560),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 24),
          children: [
            const Text(
              'Inbox',
              style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            const Text(
              'Individual-User Pilot Mode',
              style: TextStyle(
                fontSize: 13,
                color: ForgeColors.textSecondary,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: ForgeColors.limeSoft,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Icon(
                            Icons.lock_outline,
                            color: ForgeColors.charcoal,
                          ),
                        ),
                        const SizedBox(width: 12),
                        const Expanded(
                          child: Text(
                            'Coaching & Gym Workspaces Deferred',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'No messages yet. Personal trainer conversations, form-review sharing, and gym owner tools are intentionally disabled on client and server until Stage 9 (after the solo-user pilot completes verification).',
                      style: TextStyle(
                        fontSize: 13,
                        height: 1.45,
                        color: ForgeColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        style: FilledButton.styleFrom(
                          backgroundColor: ForgeColors.lime,
                          foregroundColor: ForgeColors.onAccent,
                        ),
                        onPressed: () {
                          Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => FindGymScreen(api: api),
                            ),
                          );
                        },
                        icon: const Icon(Icons.location_on_outlined),
                        label: const Text(
                          'Browse Chennai Gyms',
                          style: TextStyle(fontWeight: FontWeight.w700),
                        ),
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
