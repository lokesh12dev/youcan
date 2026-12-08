import 'package:flutter/material.dart';

Future<bool> confirmFoodSummaryShare(
  BuildContext context, {
  required String coachName,
  required String date,
}) async {
  return await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Share food diary summary?'),
          content: Text(
            'Send $coachName the totals and entry count for food synced on '
            '$date. Individual foods and future diary entries stay private.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Share summary'),
            ),
          ],
        ),
      ) ??
      false;
}
