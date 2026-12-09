import 'package:flutter/material.dart';

import '../../services/api_client.dart';

/// True when [appointment] (a member-portal appointment map) can still be
/// acted on by the member: scheduled/confirmed and not yet ended.
bool memberAppointmentActionable(Map<String, dynamic> appointment) {
  final status = '${appointment['status']}';
  if (status != 'SCHEDULED' && status != 'CONFIRMED') return false;
  final end = DateTime.tryParse('${appointment['scheduledEndAt']}');
  return end != null && end.isAfter(DateTime.now());
}

Future<String?> _showCancelReasonDialog(BuildContext context) {
  final controller = TextEditingController();
  return showDialog<String>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      title: const Text('Cancel this appointment?'),
      content: TextField(
        key: const Key('member-appointment-cancel-reason'),
        controller: controller,
        decoration: const InputDecoration(
          labelText: 'Reason (optional)',
          hintText: 'Let your trainer know why',
        ),
        maxLength: 500,
        maxLines: 3,
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialogContext),
          child: const Text('Keep appointment'),
        ),
        FilledButton(
          key: const Key('member-appointment-cancel-confirm'),
          onPressed: () =>
              Navigator.pop(dialogContext, controller.text.trim()),
          child: const Text('Cancel appointment'),
        ),
      ],
    ),
  );
}

/// Confirms ([confirm] true) or cancels ([confirm] false) a trainer-booked
/// PT appointment. Returns true when the server accepted the change so the
/// caller can reload. Failures are surfaced honestly — never a fake success.
Future<bool> respondToMemberAppointmentWithFeedback({
  required BuildContext context,
  required ForgeApiClient api,
  required Map<String, dynamic> appointment,
  required bool confirm,
}) async {
  final messenger = ScaffoldMessenger.of(context);
  final appointmentId = '${appointment['id']}';
  String? reason;
  if (!confirm) {
    reason = await _showCancelReasonDialog(context);
    if (reason == null) return false; // member backed out of the dialog
  }
  try {
    final updated = await api.respondToMemberAppointment(
      appointmentId,
      confirm ? 'CONFIRM' : 'CANCEL',
      reason: reason,
    );
    if (!context.mounted) return true;
    final status = updated['status'] == 'CONFIRMED'
        ? 'Appointment confirmed.'
        : 'Appointment cancelled.';
    messenger.showSnackBar(SnackBar(content: Text(status)));
    return true;
  } catch (_) {
    if (!context.mounted) return false;
    messenger.showSnackBar(
      const SnackBar(
        content: Text(
          'Could not update this appointment. Please try again.',
        ),
      ),
    );
    return false;
  }
}
