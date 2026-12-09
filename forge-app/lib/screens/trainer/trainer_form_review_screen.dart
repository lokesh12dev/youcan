import 'dart:convert';

import 'package:flutter/material.dart';
import '../../services/api_client.dart';

class _FormClipEntry {
  const _FormClipEntry({
    required this.clientId,
    required this.clientName,
    required this.gymId,
    required this.messageId,
    required this.sessionId,
    required this.exercise,
    required this.body,
    required this.createdAt,
  });

  final String clientId;
  final String clientName;
  final String? gymId;
  final String messageId;
  final String sessionId;
  final String exercise;
  final String body;
  final String createdAt;
}

/// Trainer inbox for client-shared AI Form Coach clips.
///
/// Reads each roster client's coaching thread, keeps the `FORM_CLIP`
/// messages the client sent, and opens the linked form session (the
/// backend allows an actively assigned coach to read it). Feedback is
/// sent back through the same coaching thread.
class TrainerFormReviewScreen extends StatefulWidget {
  const TrainerFormReviewScreen({
    super.key,
    required this.api,
    this.onOpenThread,
  });

  final ForgeApiClient api;
  final void Function({String? peerId, String? gymId})? onOpenThread;

  @override
  State<TrainerFormReviewScreen> createState() => _TrainerFormReviewScreenState();
}

class _TrainerFormReviewScreenState extends State<TrainerFormReviewScreen> {
  bool _loading = true;
  String? _error;
  int _failedThreads = 0;
  List<_FormClipEntry> _entries = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Map<String, dynamic> _parseMetadata(String? raw) {
    if (raw == null || raw.isEmpty) return const {};
    try {
      final decoded = jsonDecode(raw);
      return decoded is Map ? Map<String, dynamic>.from(decoded) : const {};
    } catch (_) {
      return const {};
    }
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final roster = await widget.api.fetchTrainerRoster();
      final entries = <_FormClipEntry>[];
      var failures = 0;
      for (final row in roster) {
        final clientId = (row['clientId'] ?? row['userId'] ?? '').toString();
        if (clientId.isEmpty) continue;
        final clientName = (row['clientName'] ?? 'Assigned client').toString();
        final gymId = row['gymId']?.toString();
        List<Map<String, dynamic>> messages;
        try {
          messages = await widget.api.fetchSpaceMessages(
            peerId: clientId,
            gymId: gymId,
            limit: 50,
          );
        } catch (_) {
          failures += 1;
          continue;
        }
        for (final message in messages) {
          if (message['type']?.toString() != 'FORM_CLIP') continue;
          if (message['senderId']?.toString() != clientId) continue;
          final metadata =
              _parseMetadata(message['metadataJson']?.toString());
          entries.add(_FormClipEntry(
            clientId: clientId,
            clientName: clientName,
            gymId: gymId,
            messageId: message['id']?.toString() ?? '',
            sessionId: metadata['sessionId']?.toString() ?? '',
            exercise: (metadata['exercise'] ?? '').toString(),
            body: message['body']?.toString() ?? '',
            createdAt: message['createdAt']?.toString() ?? '',
          ));
        }
      }
      entries.sort((a, b) => b.createdAt.compareTo(a.createdAt));
      if (!mounted) return;
      setState(() {
        _entries = entries;
        _failedThreads = failures;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load form review inbox.';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Form Review')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        FilledButton(onPressed: _load, child: const Text('Retry')),
                      ],
                    ),
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                    children: [
                      if (_failedThreads > 0)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: Text(
                            '$_failedThreads client thread(s) could not be loaded.',
                            style: TextStyle(color: cs.error),
                          ),
                        ),
                      if (_entries.isEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 48),
                          child: Column(
                            children: [
                              const Icon(Icons.videocam_off_outlined, size: 40),
                              const SizedBox(height: 12),
                              Text(
                                'No form clips shared yet',
                                style: TextStyle(color: cs.onSurfaceVariant),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                'When a client shares an AI Form Coach analysis, it appears here.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 13,
                                  color: cs.onSurfaceVariant,
                                ),
                              ),
                            ],
                          ),
                        )
                      else
                        ..._entries.map((entry) => Card(
                              margin: const EdgeInsets.only(bottom: 10),
                              child: ListTile(
                                key: Key(
                                  'form-review-tile-${entry.sessionId.isEmpty ? entry.messageId : entry.sessionId}',
                                ),
                                leading: const Icon(Icons.fitness_center),
                                title: Text(
                                  entry.clientName,
                                  style: const TextStyle(fontWeight: FontWeight.w700),
                                ),
                                subtitle: Text(
                                  [
                                    if (entry.exercise.isNotEmpty) entry.exercise,
                                    entry.createdAt.isNotEmpty
                                        ? entry.createdAt.split('T').first
                                        : '',
                                    if (entry.sessionId.isEmpty)
                                      'Shared clip (no linked session)',
                                  ].where((s) => s.isNotEmpty).join(' · '),
                                ),
                                trailing: const Icon(Icons.chevron_right),
                                onTap: () => Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => _TrainerFormReviewDetailScreen(
                                      api: widget.api,
                                      entry: entry,
                                      onOpenThread: widget.onOpenThread,
                                    ),
                                  ),
                                ),
                              ),
                            )),
                    ],
                  ),
                ),
    );
  }
}


class _TrainerFormReviewDetailScreen extends StatefulWidget {
  const _TrainerFormReviewDetailScreen({
    required this.api,
    required this.entry,
    this.onOpenThread,
  });

  final ForgeApiClient api;
  final _FormClipEntry entry;
  final void Function({String? peerId, String? gymId})? onOpenThread;

  @override
  State<_TrainerFormReviewDetailScreen> createState() =>
      _TrainerFormReviewDetailScreenState();
}

class _TrainerFormReviewDetailScreenState
    extends State<_TrainerFormReviewDetailScreen> {
  final _feedbackCtrl = TextEditingController();
  Map<String, dynamic>? _session;
  bool _loadingSession = false;
  String? _sessionError;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    if (widget.entry.sessionId.isNotEmpty) _loadSession();
  }

  @override
  void dispose() {
    _feedbackCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadSession() async {
    setState(() {
      _loadingSession = true;
      _sessionError = null;
    });
    try {
      final session = await widget.api.fetchFormSession(widget.entry.sessionId);
      if (!mounted) return;
      setState(() {
        _session = session;
        _loadingSession = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _sessionError = 'Could not load the linked form session.';
        _loadingSession = false;
      });
    }
  }

  Map<String, int> _parseFaults(String? raw) {
    if (raw == null || raw.isEmpty) return const {};
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map) {
        return decoded.map(
          (key, value) => MapEntry(key.toString(), (value as num?)?.toInt() ?? 0),
        );
      }
    } catch (_) {
      // Ignore malformed payloads; the summary lines still render.
    }
    return const {};
  }

  Future<void> _sendFeedback() async {
    final text = _feedbackCtrl.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      final exercise = widget.entry.exercise.isNotEmpty
          ? widget.entry.exercise
          : (_session?['exerciseName']?.toString() ?? 'exercise');
      await widget.api.sendSpaceMessage(
        receiverId: widget.entry.clientId,
        gymId: widget.entry.gymId,
        type: 'TEXT',
        body: 'Form feedback ($exercise): $text',
      );
      if (!mounted) return;
      _feedbackCtrl.clear();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Feedback sent to ${widget.entry.clientName}')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not send feedback. Please retry.')),
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final entry = widget.entry;
    final session = _session;
    final faults = _parseFaults(session?['faultsJson']?.toString());
    return Scaffold(
      appBar: AppBar(title: Text(entry.clientName)),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        children: [
          Text(
            entry.exercise.isNotEmpty
                ? entry.exercise
                : (session?['exerciseName']?.toString() ?? 'Form clip'),
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 4),
          Text(entry.body),
          const SizedBox(height: 16),
          if (entry.sessionId.isEmpty)
            const Text(
              'This clip was shared before session linking was added, so the full analysis is not available. Ask the client to re-share from the Form Coach results.',
            )
          else if (_loadingSession)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 24),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_sessionError != null)
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(_sessionError!),
                const SizedBox(height: 8),
                OutlinedButton(
                  onPressed: _loadSession,
                  child: const Text('Retry'),
                ),
              ],
            )
          else if (session != null) ...[
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Reps: ${session['totalReps'] ?? 0}'),
                    const SizedBox(height: 4),
                    Text('Avg form score: ${session['avgFormScore'] ?? 0}/100'),
                    if (faults.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(
                        'Faults: ${faults.entries.map((e) => '${e.key} × ${e.value}').join(', ')}',
                      ),
                    ],
                    if (session['videoUrl'] != null) ...[
                      const SizedBox(height: 8),
                      const Text(
                        'A video clip was recorded with this analysis. Open the coaching thread to view the shared clip context.',
                        style: TextStyle(fontSize: 13),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ],
          if (widget.onOpenThread != null) ...[
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: () {
                Navigator.of(context).pop();
                widget.onOpenThread!(
                  peerId: entry.clientId,
                  gymId: entry.gymId,
                );
              },
              icon: const Icon(Icons.forum_outlined, size: 18),
              label: const Text('Open coaching thread'),
            ),
          ],
          const SizedBox(height: 20),
          const Text(
            'Coach feedback',
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          TextField(
            key: const Key('form-feedback-field'),
            controller: _feedbackCtrl,
            maxLength: 1000,
            minLines: 3,
            maxLines: 5,
            decoration: const InputDecoration(
              hintText: 'e.g. Keep knees tracking over toes on the descent…',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 10),
          FilledButton.icon(
            key: const Key('form-feedback-send-btn'),
            onPressed: _sending ? null : _sendFeedback,
            icon: _sending
                ? const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.send, size: 18),
            label: const Text('Send feedback'),
          ),
        ],
      ),
    );
  }
}
