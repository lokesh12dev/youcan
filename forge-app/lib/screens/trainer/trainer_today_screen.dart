import 'package:flutter/material.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import 'trainer_clients_screen.dart';
import 'trainer_form_review_screen.dart';

class TrainerTodayScreen extends StatefulWidget {
  const TrainerTodayScreen({
    super.key,
    required this.coachName,
    required this.api,
    required this.onOpenClientsTab,
    required this.onOpenProgramsTab,
    required this.onOpenInbox,
  });

  final String coachName;
  final ForgeApiClient api;
  final VoidCallback onOpenClientsTab;
  final VoidCallback onOpenProgramsTab;
  final void Function({String? peerId, String? gymId}) onOpenInbox;

  @override
  State<TrainerTodayScreen> createState() => TrainerTodayScreenState();
}

class TrainerTodayScreenState extends State<TrainerTodayScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic> _dashboard = const {};
  List<Map<String, dynamic>> _appointments = const [];

  @override
  void initState() {
    super.initState();
    refresh();
  }

  Future<void> refresh() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait<dynamic>([
        widget.api.fetchTrainerDashboard(),
        widget.api.fetchTrainerAppointments(),
      ]);
      if (!mounted) return;
      setState(() {
        _dashboard = results[0] as Map<String, dynamic>;
        _appointments = results[1] as List<Map<String, dynamic>>;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _updateAppointmentStatus(String id, String status) async {
    try {
      await widget.api.updateTrainerAppointmentStatus(id, status: status);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('PT appointment marked $status.')),
      );
      await refresh();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Update failed: $e')),
      );
    }
  }

  Future<void> _openCheckInReviewDialog(Map<String, dynamic> checkIn) async {
    final submitted = await showDialog<String>(
      context: context,
      builder: (_) => _CheckInReviewDialog(checkIn: checkIn),
    );
    if (submitted == null || submitted.isEmpty) return;

    try {
      await widget.api.reviewTrainerCheckIn(
        checkIn['id'].toString(),
        feedback: submitted,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Check-in reviewed and sent to client inbox.')),
      );
      await refresh();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to review check-in: $e')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final assignedClients = (_dashboard['assignedClientsCount'] as num?)?.toInt() ?? 0;
    final activeWeek = (_dashboard['activeClientsThisWeek'] as num?)?.toInt() ?? 0;
    final unreadMsgs = (_dashboard['unreadCoachingMessages'] as num?)?.toInt() ?? 0;
    final todaysPt = (_dashboard['todaysAppointmentsCount'] as num?)?.toInt() ?? 0;
    final ptCredits = (_dashboard['totalActivePtCreditsRemaining'] as num?)?.toInt() ?? 0;
    final pendingCheckIns = (_dashboard['pendingCheckIns'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        const <Map<String, dynamic>>[];
    final attentionClients = (_dashboard['clientsNeedingAttention'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        const <Map<String, dynamic>>[];

    return RefreshIndicator(
      onRefresh: refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(18, 14, 18, 28),
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Coach Command',
                      style: TextStyle(
                        fontSize: 26,
                        fontWeight: FontWeight.w800,
                        color: cs.onSurface,
                        letterSpacing: -0.3,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      widget.coachName,
                      style: TextStyle(
                        fontSize: 13,
                        color: cs.onSurfaceVariant,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Refresh dashboard',
                onPressed: _loading ? null : refresh,
                icon: const Icon(Icons.refresh),
              ),
            ],
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: cs.errorContainer.withValues(alpha: 0.35),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: cs.error.withValues(alpha: 0.5)),
              ),
              child: Row(
                children: [
                  Icon(Icons.cloud_off, color: cs.error),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Unable to reach coaching workspace: $_error',
                      style: TextStyle(fontSize: 12.5, color: cs.onSurface),
                    ),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 14),
          if (_loading && _dashboard.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 40),
              child: Center(child: CircularProgressIndicator()),
            )
          else ...[
            LayoutBuilder(
              builder: (context, constraints) {
                final cardWidth = (constraints.maxWidth - 10) / 2;
                return Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: [
                    _KpiCard(
                      width: cardWidth,
                      label: 'Assigned Clients',
                      value: '$assignedClients',
                      subtitle: '$activeWeek active this week',
                      icon: Icons.groups_outlined,
                      accent: ForgeColors.crimson,
                      onTap: widget.onOpenClientsTab,
                    ),
                    _KpiCard(
                      width: cardWidth,
                      label: 'Unread Messages',
                      value: '$unreadMsgs',
                      subtitle: 'YOUCAN Connect threads',
                      icon: Icons.mark_chat_unread_outlined,
                      accent: ForgeColors.warning,
                      onTap: () => widget.onOpenInbox(),
                    ),
                    _KpiCard(
                      width: cardWidth,
                      label: 'Today PT Sessions',
                      value: '$todaysPt',
                      subtitle: '$ptCredits credits remaining',
                      icon: Icons.event_available_outlined,
                      accent: ForgeColors.crimsonGlow,
                    ),
                    _KpiCard(
                      width: cardWidth,
                      label: 'Pending Check-Ins',
                      value: '${pendingCheckIns.length}',
                      subtitle: 'Awaiting review',
                      icon: Icons.fact_check_outlined,
                      accent: pendingCheckIns.isEmpty
                          ? ForgeColors.success
                          : ForgeColors.crimson,
                    ),
                  ],
                );
              },
            ),
            const SizedBox(height: 16),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.icon(
                  onPressed: widget.onOpenClientsTab,
                  icon: const Icon(Icons.person_search),
                  label: const Text('Client 360'),
                ),
                OutlinedButton.icon(
                  onPressed: widget.onOpenProgramsTab,
                  icon: const Icon(Icons.design_services_outlined),
                  label: const Text('Program Studio'),
                ),
                OutlinedButton.icon(
                  onPressed: () => widget.onOpenInbox(),
                  icon: const Icon(Icons.forum_outlined),
                  label: const Text('Coaching Inbox'),
                ),
                OutlinedButton.icon(
                  key: const Key('trainer-form-review-btn'),
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => TrainerFormReviewScreen(
                        api: widget.api,
                        onOpenThread: widget.onOpenInbox,
                      ),
                    ),
                  ),
                  icon: const Icon(Icons.fitness_center),
                  label: const Text('Form Review'),
                ),
              ],
            ),
            const SizedBox(height: 20),
            Text(
              'Check-Ins Awaiting Review',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w800,
                color: cs.onSurface,
              ),
            ),
            const SizedBox(height: 8),
            if (pendingCheckIns.isEmpty)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Text(
                    'All client check-ins are up to date.',
                    style: TextStyle(fontSize: 13, color: cs.onSurfaceVariant),
                  ),
                ),
              )
            else
              ...pendingCheckIns.map((ci) {
                return Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: ListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                    leading: CircleAvatar(
                      backgroundColor: ForgeColors.crimson.withValues(alpha: 0.16),
                      child: const Icon(Icons.assignment_turned_in_outlined,
                          color: ForgeColors.crimson),
                    ),
                    title: Text(
                      ci['clientName']?.toString() ?? 'Assigned Client',
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    subtitle: Text(
                      'Week ${ci['weekStartDate'] ?? '-'}'
                      '${ci['adherenceScore'] != null ? ' · Adherence ${ci['adherenceScore']}/10' : ''}'
                      '${ci['notes'] != null ? '\n${ci['notes']}' : ''}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    trailing: FilledButton(
                      key: Key('review-checkin-${ci['id']}'),
                      onPressed: () => _openCheckInReviewDialog(ci),
                      child: const Text('Review'),
                    ),
                  ),
                );
              }),
            const SizedBox(height: 18),
            Text(
              'Upcoming PT Schedule',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w800,
                color: cs.onSurface,
              ),
            ),
            const SizedBox(height: 8),
            if (_appointments.isEmpty)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Text(
                    'No PT appointments scheduled yet. Open a client in Client 360 -> Appointments to book.',
                    style: TextStyle(fontSize: 13, color: cs.onSurfaceVariant),
                  ),
                ),
              )
            else
              ..._appointments.take(6).map((appt) {
                final customer = appt['customer'] as Map<String, dynamic>?;
                final customerName = customer?['fullName']?.toString() ??
                    appt['customerName']?.toString() ??
                    'PT Member';
                final status = appt['status']?.toString() ?? 'SCHEDULED';
                final startIso = appt['scheduledStartAt']?.toString() ?? '';
                final startDisplay = startIso.length >= 16
                    ? startIso.substring(0, 16).replaceFirst('T', ' ')
                    : startIso;
                return Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                customerName,
                                style: const TextStyle(
                                    fontWeight: FontWeight.w700, fontSize: 14.5),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 8, vertical: 4),
                              decoration: BoxDecoration(
                                color: ForgeColors.crimson.withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                status,
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                  color: ForgeColors.crimson,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          startDisplay,
                          style: TextStyle(fontSize: 12.5, color: cs.onSurfaceVariant),
                        ),
                        if (status == 'SCHEDULED' || status == 'CHECKED_IN') ...[
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              if (status == 'SCHEDULED')
                                OutlinedButton(
                                  onPressed: () => _updateAppointmentStatus(
                                      appt['id'].toString(), 'CHECKED_IN'),
                                  child: const Text('Check In'),
                                ),
                              FilledButton(
                                onPressed: () => _updateAppointmentStatus(
                                    appt['id'].toString(), 'COMPLETED'),
                                child: const Text('Complete Session'),
                              ),
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                );
              }),
            const SizedBox(height: 18),
            Text(
              'Clients Needing Attention',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w800,
                color: cs.onSurface,
              ),
            ),
            const SizedBox(height: 8),
            if (attentionClients.isEmpty)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Text(
                    'All assigned clients have logged sessions recently or none assigned yet.',
                    style: TextStyle(fontSize: 13, color: cs.onSurfaceVariant),
                  ),
                ),
              )
            else
              ...attentionClients.map((client) {
                final clientId = client['clientId']?.toString() ?? '';
                final clientName = client['clientName']?.toString() ?? 'Client';
                return Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                clientName,
                                style: const TextStyle(
                                    fontWeight: FontWeight.w700, fontSize: 15),
                              ),
                            ),
                            Text(
                              client['gymName']?.toString() ?? '',
                              style: TextStyle(
                                  fontSize: 12, color: cs.onSurfaceVariant),
                            ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          client['reason']?.toString() ?? 'Check-in recommended',
                          style: const TextStyle(
                            fontSize: 12.5,
                            color: ForgeColors.warning,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            FilledButton.tonal(
                              onPressed: clientId.isEmpty
                                  ? null
                                  : () {
                                      Navigator.of(context).push(
                                        MaterialPageRoute(
                                          builder: (_) => TrainerClient360Screen(
                                            api: widget.api,
                                            clientId: clientId,
                                            clientName: clientName,
                                          ),
                                        ),
                                      );
                                    },
                              child: const Text('Open Client 360'),
                            ),
                            OutlinedButton(
                              onPressed: clientId.isEmpty
                                  ? null
                                  : () => widget.onOpenInbox(peerId: clientId),
                              child: const Text('Message'),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }),
          ],
        ],
      ),
    );
  }
}

class _CheckInReviewDialog extends StatefulWidget {
  const _CheckInReviewDialog({required this.checkIn});

  final Map<String, dynamic> checkIn;

  @override
  State<_CheckInReviewDialog> createState() => _CheckInReviewDialogState();
}

class _CheckInReviewDialogState extends State<_CheckInReviewDialog> {
  final _feedbackCtrl = TextEditingController();

  @override
  void dispose() {
    _feedbackCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final checkIn = widget.checkIn;
    return AlertDialog(
      title: Text('Review Check-In · ${checkIn['clientName'] ?? 'Client'}'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Week: ${checkIn['weekStartDate'] ?? '-'}'
              '${checkIn['weightKg'] != null ? ' · ${checkIn['weightKg']} kg' : ''}'
              '${checkIn['adherenceScore'] != null ? ' · Adherence ${checkIn['adherenceScore']}/10' : ''}',
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
            if (checkIn['notes'] != null &&
                checkIn['notes'].toString().trim().isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                checkIn['notes'].toString(),
                style: const TextStyle(fontSize: 13),
              ),
            ],
            const SizedBox(height: 12),
            TextField(
              key: const Key('checkin-review-feedback-input'),
              controller: _feedbackCtrl,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Coaching feedback',
                hintText: 'Share adjustments, cues, or encouragement...',
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          key: const Key('checkin-review-submit-btn'),
          onPressed: () {
            final text = _feedbackCtrl.text.trim();
            if (text.isEmpty) return;
            Navigator.of(context).pop(text);
          },
          child: const Text('Send Review'),
        ),
      ],
    );
  }
}

class _KpiCard extends StatelessWidget {
  const _KpiCard({
    required this.width,
    required this.label,
    required this.value,
    required this.subtitle,
    required this.icon,
    required this.accent,
    this.onTap,
  });

  final double width;
  final String label;
  final String value;
  final String subtitle;
  final IconData icon;
  final Color accent;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return SizedBox(
      width: width,
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(icon, size: 18, color: accent),
                    const Spacer(),
                    Text(
                      value,
                      style: TextStyle(
                        fontSize: 22,
                        fontWeight: FontWeight.w800,
                        color: cs.onSurface,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: cs.onSurface,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 11.5, color: cs.onSurfaceVariant),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
