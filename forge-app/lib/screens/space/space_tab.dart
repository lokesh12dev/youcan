import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import '../../services/native_file_service.dart';
import '../../theme/forge_theme.dart';
import '../../screens/workouts/workout_preview_sheet.dart';
import '../../screens/workouts/workout_session_screen.dart';
import '../gyms/find_gym_screen.dart';
import '../nutrition/share_food_summary_dialog.dart';

class _ConnectThread {
  const _ConnectThread({
    required this.peerId,
    required this.peerName,
    required this.gymId,
    required this.gymName,
    required this.roleLabel,
    this.unreadCount = 0,
  });

  final String peerId;
  final String peerName;
  final String gymId;
  final String gymName;
  final String roleLabel;
  final int unreadCount;
}

class SpaceTab extends StatefulWidget {
  const SpaceTab({
    super.key,
    required this.api,
    this.session,
    this.vault,
    this.sync,
    this.initialPeerId,
    this.initialGymId,
    this.enableSocket = true,
  });

  final ForgeApiClient api;
  final ForgeSession? session;
  final OfflineVault? vault;
  final SyncService? sync;
  final String? initialPeerId;
  final String? initialGymId;
  final bool enableSocket;

  @override
  State<SpaceTab> createState() => _SpaceTabState();
}

class _SpaceTabState extends State<SpaceTab> {
  final _composerCtrl = TextEditingController();
  final _threadScrollCtrl = ScrollController();

  bool _loadingThreads = true;
  bool _loadingMessages = false;
  bool _loadingEarlier = false;
  bool _hasMoreEarlier = false;
  bool _sending = false;
  bool _socketConnected = false;
  String? _error;
  String? _searchQuery;

  List<_ConnectThread> _threads = const [];
  _ConnectThread? _activeThread;
  List<Map<String, dynamic>> _messages = const [];
  List<Map<String, dynamic>> _pendingOutbox = [];
  Map<String, dynamic>? _replyTo;

  io.Socket? _socket;
  Timer? _typingTimer;

  bool get _isTrainer => widget.session?.role == UserRole.trainer;
  String get _selfId => widget.session?.userId ?? '';

  @override
  void initState() {
    super.initState();
    _loadOutbox();
    _loadThreads();
    _connectSocket();
  }

  @override
  void didUpdateWidget(covariant SpaceTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.session?.userId != oldWidget.session?.userId) {
      _socket?.dispose();
      _socket = null;
      _socketConnected = false;
      _activeThread = null;
      _messages = const [];
      _loadOutbox();
      _loadThreads();
      _connectSocket();
      return;
    }
    if (widget.initialPeerId != null &&
        widget.initialPeerId != oldWidget.initialPeerId) {
      _selectPeerIfPresent(widget.initialPeerId!, widget.initialGymId);
    }
  }

  @override
  void dispose() {
    _typingTimer?.cancel();
    _composerCtrl.dispose();
    _threadScrollCtrl.dispose();
    _socket?.dispose();
    super.dispose();
  }

  void _loadOutbox() {
    final uid = _selfId;
    if (uid.isEmpty || widget.vault == null || !widget.vault!.isOpen) return;
    _pendingOutbox = widget.vault!.loadSpaceOutbox(uid);
  }

  Future<void> _persistOutbox() async {
    final uid = _selfId;
    if (uid.isEmpty || widget.vault == null || !widget.vault!.isOpen) return;
    await widget.vault!.saveSpaceOutbox(uid, _pendingOutbox);
  }

  Future<void> _connectSocket() async {
    if (!widget.enableSocket ||
        widget.api.baseUrl.contains('forge.example') ||
        widget.api.tokenProvider == null) {
      return;
    }
    try {
      final token = await widget.api.tokenProvider!();
      if (!mounted || token == null || token.isEmpty) return;

      final uri = Uri.parse(widget.api.baseUrl);
      final origin = '${uri.scheme}://${uri.host}'
          '${uri.hasPort ? ':${uri.port}' : ''}';
      final socket = io.io(
        '$origin/space',
        io.OptionBuilder()
            .setTransports(['websocket'])
            .setAuth({'token': token})
            .enableReconnection()
            .setReconnectionDelay(1000)
            .setReconnectionDelayMax(10000)
            .build(),
      );

      socket.onConnect((_) {
        if (!mounted) return;
        setState(() => _socketConnected = true);
        _flushPendingOutbox();
        final active = _activeThread;
        if (active != null) {
          unawaited(_refreshMessagesOnReconnect(active));
        }
      });
      socket.onDisconnect((_) {
        if (mounted) setState(() => _socketConnected = false);
      });
      socket.on('message:new', (payload) => _onIncomingSocketMessage(payload));
      socket.on('message:ack', (payload) => _onIncomingSocketMessage(payload));
      socket.on('message:read', (payload) {
        if (!mounted || payload is! Map) return;
        final id = payload['id']?.toString();
        final readAt = payload['readAt']?.toString();
        if (id == null) return;
        setState(() {
          _messages = _messages
              .map((m) =>
                  m['id']?.toString() == id ? {...m, 'readAt': readAt} : m)
              .toList();
        });
      });
      socket.on('message:reaction', (payload) {
        if (!mounted || payload is! Map) return;
        final id = payload['id']?.toString();
        final reactionsJson = payload['reactionsJson']?.toString();
        if (id == null) return;
        setState(() {
          _messages = _messages
              .map((m) => m['id']?.toString() == id
                  ? {...m, 'reactionsJson': reactionsJson}
                  : m)
              .toList();
        });
      });

      _socket = socket;
    } catch (e) {
      debugPrint('Space socket connection deferred: $e');
    }
  }

  Future<void> _refreshMessagesOnReconnect(_ConnectThread thread) async {
    try {
      final list = await widget.api.fetchSpaceMessages(
        peerId: thread.peerId,
        gymId: thread.gymId.isEmpty ? null : thread.gymId,
        limit: 40,
        search: _searchQuery,
      );
      if (!mounted || _activeThread?.peerId != thread.peerId) return;
      setState(() {
        _messages = list;
        _hasMoreEarlier = list.length >= 40;
      });
      _markUnreadIncoming(list, thread.peerId);
    } on ApiException {
      // Keep current messages until next manual refresh or reconnect.
    }
  }

  void _onIncomingSocketMessage(dynamic payload) {
    if (!mounted || payload is! Map) return;
    final msg = Map<String, dynamic>.from(payload);
    final active = _activeThread;
    if (active == null) return;
    final sender = msg['senderId']?.toString();
    final receiver = msg['receiverId']?.toString();
    if (sender != active.peerId && receiver != active.peerId) return;
    final id = msg['id']?.toString();
    if (id != null && _messages.any((m) => m['id']?.toString() == id)) return;

    setState(() {
      _messages = [..._messages, msg];
    });
    if (sender == active.peerId && id != null && msg['readAt'] == null) {
      unawaited(widget.api.markSpaceMessageRead(id).catchError((_) => <String, dynamic>{}));
    }
  }

  Future<void> _loadThreads() async {
    setState(() {
      _loadingThreads = true;
      _error = null;
    });
    try {
      Map<String, dynamic> unreadMap = const {};
      try {
        final unreadRes = await widget.api.fetchSpaceUnreadCount();
        unreadMap =
            (unreadRes['bySender'] as Map?)?.cast<String, dynamic>() ?? const {};
      } catch (_) {}

      final threads = <_ConnectThread>[];
      if (_isTrainer) {
        final roster = await widget.api.fetchTrainerRoster();
        for (final row in roster) {
          final peerId = row['clientId']?.toString() ?? '';
          if (peerId.isEmpty) continue;
          threads.add(
            _ConnectThread(
              peerId: peerId,
              peerName: row['clientName']?.toString() ?? 'Client',
              gymId: row['gymId']?.toString() ?? '',
              gymName: row['gymName']?.toString() ?? 'Gym',
              roleLabel: row['planName']?.toString() ?? 'Client',
              unreadCount: (unreadMap[peerId] as num?)?.toInt() ?? 0,
            ),
          );
        }
      } else {
        final coaches = await widget.api.fetchMemberCoaches();
        for (final row in coaches) {
          final peerId = row['trainerId']?.toString() ?? '';
          if (peerId.isEmpty) continue;
          threads.add(
            _ConnectThread(
              peerId: peerId,
              peerName: row['trainerName']?.toString() ?? 'Personal Coach',
              gymId: row['gymId']?.toString() ?? '',
              gymName: row['gymName']?.toString() ?? 'Gym',
              roleLabel: 'Assigned Coach',
              unreadCount: (unreadMap[peerId] as num?)?.toInt() ?? 0,
            ),
          );
        }
      }

      if (!mounted) return;
      _ConnectThread? nextActive = _activeThread;
      if (widget.initialPeerId != null) {
        for (final t in threads) {
          if (t.peerId == widget.initialPeerId) {
            nextActive = t;
            break;
          }
        }
      }
      nextActive ??= threads.isNotEmpty ? threads.first : null;

      setState(() {
        _threads = threads;
        _activeThread = nextActive;
        _loadingThreads = false;
      });
      if (nextActive != null) {
        await _loadMessages(nextActive);
        await _flushPendingOutbox();
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loadingThreads = false;
      });
    }
  }

  void _selectPeerIfPresent(String peerId, String? gymId) {
    for (final t in _threads) {
      if (t.peerId == peerId && (gymId == null || t.gymId == gymId)) {
        setState(() {
          _activeThread = t;
          _searchQuery = null;
          _replyTo = null;
        });
        _loadMessages(t);
        return;
      }
    }
  }

  Future<void> _loadMessages(_ConnectThread thread) async {
    setState(() {
      _loadingMessages = true;
      _error = null;
    });
    try {
      final list = await widget.api.fetchSpaceMessages(
        peerId: thread.peerId,
        gymId: thread.gymId.isEmpty ? null : thread.gymId,
        limit: 40,
        search: _searchQuery,
      );
      if (!mounted) return;
      setState(() {
        _messages = list;
        _hasMoreEarlier = list.length >= 40;
        _loadingMessages = false;
      });
      _markUnreadIncoming(list, thread.peerId);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loadingMessages = false;
      });
    }
  }

  Future<void> _loadEarlierMessages() async {
    final active = _activeThread;
    if (active == null || _messages.isEmpty || _loadingEarlier) return;
    final oldestCreatedAt = _messages.first['createdAt']?.toString();
    if (oldestCreatedAt == null) return;
    setState(() => _loadingEarlier = true);
    try {
      final older = await widget.api.fetchSpaceMessages(
        peerId: active.peerId,
        gymId: active.gymId.isEmpty ? null : active.gymId,
        before: oldestCreatedAt,
        limit: 40,
        search: _searchQuery,
      );
      if (!mounted) return;
      final existingIds = _messages.map((m) => m['id']?.toString()).toSet();
      final merged = [
        ...older.where((m) => !existingIds.contains(m['id']?.toString())),
        ..._messages,
      ];
      setState(() {
        _messages = merged;
        _hasMoreEarlier = older.length >= 40;
        _loadingEarlier = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loadingEarlier = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to load earlier messages: $e')),
      );
    }
  }

  void _markUnreadIncoming(List<Map<String, dynamic>> msgs, String peerId) {
    for (final m in msgs) {
      final id = m['id']?.toString();
      if (id != null &&
          m['senderId']?.toString() == peerId &&
          m['readAt'] == null) {
        unawaited(
          widget.api
              .markSpaceMessageRead(id)
              .then((updated) {
                if (!mounted) return;
                setState(() {
                  _messages = _messages
                      .map((cur) => cur['id']?.toString() == id
                          ? {...cur, ...updated}
                          : cur)
                      .toList();
                });
              })
              .catchError((_) {}),
        );
      }
    }
  }

  Future<void> _sendMessage({
    String type = 'TEXT',
    String? customBody,
    String? metadataJson,
  }) async {
    final active = _activeThread;
    if (active == null) return;
    final body = (customBody ?? _composerCtrl.text).trim();
    if (body.isEmpty || _sending) return;

    final replyId = _replyTo?['id']?.toString();
    final replySnippet = _replyTo?['body']?.toString();
    if (customBody == null) _composerCtrl.clear();
    setState(() {
      _sending = true;
      _replyTo = null;
    });

    try {
      final saved = await widget.api.sendSpaceMessage(
        receiverId: active.peerId,
        gymId: active.gymId.isEmpty ? null : active.gymId,
        type: type,
        body: body,
        metadataJson: metadataJson,
        replyToMessageId: replyId,
      );
      if (!mounted) return;
      setState(() {
        _sending = false;
        if (!_messages.any((m) => m['id']?.toString() == saved['id']?.toString())) {
          _messages = [..._messages, saved];
        }
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _sending = false);
      final isOffline = e is ApiException && e.isNetworkError;
      if (isOffline) {
        final queued = <String, dynamic>{
          'localId': 'local-${DateTime.now().microsecondsSinceEpoch}',
          'peerId': active.peerId,
          'gymId': active.gymId,
          'type': type,
          'body': body,
          'metadataJson': ?metadataJson,
          'replyToMessageId': ?replyId,
          'replySnippet': ?replySnippet,
          'createdAt': DateTime.now().toUtc().toIso8601String(),
        };
        setState(() {
          _pendingOutbox = [..._pendingOutbox, queued];
        });
        await _persistOutbox();
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Send failed: $e')),
        );
      }
    }
  }

  Future<void> _flushPendingOutbox() async {
    if (_pendingOutbox.isEmpty) return;
    final remaining = <Map<String, dynamic>>[];
    for (final item in _pendingOutbox) {
      try {
        final saved = await widget.api.sendSpaceMessage(
          receiverId: item['peerId'].toString(),
          gymId: (item['gymId']?.toString().isNotEmpty ?? false)
              ? item['gymId'].toString()
              : null,
          type: item['type']?.toString() ?? 'TEXT',
          body: item['body'].toString(),
          metadataJson: item['metadataJson']?.toString(),
          replyToMessageId: item['replyToMessageId']?.toString(),
        );
        if (mounted &&
            _activeThread?.peerId == item['peerId']?.toString() &&
            !_messages.any((m) => m['id']?.toString() == saved['id']?.toString())) {
          setState(() {
            _messages = [..._messages, saved];
          });
        }
      } catch (_) {
        remaining.add(item);
      }
    }
    if (!mounted) return;
    setState(() => _pendingOutbox = remaining);
    await _persistOutbox();
  }

  Future<void> _react(String msgId, String emoji) async {
    try {
      final updated = await widget.api.reactSpaceMessage(msgId, emoji);
      if (!mounted) return;
      setState(() {
        _messages = _messages
            .map((m) => m['id']?.toString() == msgId ? updated : m)
            .toList();
      });
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Reaction failed: $e')),
      );
    }
  }

  void _openMessageActions(Map<String, dynamic> msg) {
    final id = msg['id']?.toString();
    if (id == null) return;
    showModalBottomSheet<void>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'React or Reply',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: ['🔥', '💪', '👏', '❤️'].map((emoji) {
                  return InkWell(
                    key: Key('space-react-$emoji-$id'),
                    borderRadius: BorderRadius.circular(14),
                    onTap: () {
                      Navigator.of(ctx).pop();
                      _react(id, emoji);
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 10),
                      decoration: BoxDecoration(
                        color: Theme.of(context)
                            .colorScheme
                            .surfaceContainerHighest,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Text(emoji, style: const TextStyle(fontSize: 22)),
                    ),
                  );
                }).toList(),
              ),
              const SizedBox(height: 12),
              ListTile(
                key: Key('space-reply-action-$id'),
                leading: const Icon(Icons.reply),
                title: const Text('Reply to Message',
                    style: TextStyle(fontWeight: FontWeight.w700)),
                onTap: () {
                  Navigator.of(ctx).pop();
                  setState(() => _replyTo = msg);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  bool _openingProgram = false;

  /// Opens a trainer-assigned program from its WORKOUT_CARD: refreshes the
  /// client's plans, shows the standard preview, and starts the workout on
  /// confirmation (mirrors TrainScreen, including draft resume).
  Future<void> _openAssignedProgram(String planId) async {
    if (_openingProgram) return;
    final sync = widget.sync;
    final session = widget.session;
    final vault = widget.vault;
    final messenger = ScaffoldMessenger.of(context);
    if (sync == null || session == null || vault == null) {
      messenger.showSnackBar(
        const SnackBar(
          content: Text(
            'Open this program from the Train tab in your workout plans.',
          ),
        ),
      );
      return;
    }
    setState(() => _openingProgram = true);
    try {
      final plansRes = await sync.refreshPlans(session.userId);
      WorkoutPlanRecord? plan;
      for (final candidate in plansRes.plans) {
        if (candidate.id == planId) {
          plan = candidate;
          break;
        }
      }
      if (!mounted) return;
      if (plan == null) {
        messenger.showSnackBar(
          const SnackBar(
            content: Text(
              'This program is no longer in your workout plans.',
            ),
          ),
        );
        return;
      }
      final action = await showWorkoutPreview(
        context: context,
        plan: plan,
        history: sync.loadCachedWorkouts(session.userId),
        preferredUnits: session.preferredUnits,
      );
      if (!mounted || action != WorkoutPreviewAction.start) return;
      final workouts = sync.loadCachedWorkouts(session.userId);
      final savedDraft = vault.loadWorkoutDraft(session.userId);
      final draft = savedDraft != null
          ? WorkoutSessionRecord.fromJson(savedDraft)
          : plan.startSession(
              clientId: sync.generateClientId('workout'),
              date: WorkoutAnalytics.formatDateKey(DateTime.now()),
              history: workouts,
            );
      await Navigator.of(context).push<void>(
        MaterialPageRoute(
          builder: (_) => WorkoutSessionScreen(
            session: session,
            api: widget.api,
            vault: vault,
            sync: sync,
            historicalSessions: workouts,
            initialWorkout: draft,
          ),
        ),
      );
    } catch (_) {
      if (mounted) {
        messenger.showSnackBar(
          const SnackBar(
            content: Text(
              'Could not open this program. Please try again.',
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _openingProgram = false);
    }
  }

  Future<void> _openCheckInModal() async {
    final active = _activeThread;
    if (active == null) return;
    final payload = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => const _ClientCheckInModal(),
    );
    if (payload == null) return;
    try {
      await widget.api.submitMemberCheckIn(
        trainerId: active.peerId,
        gymId: active.gymId.isEmpty ? null : active.gymId,
        weightKg: payload['weightKg'] as double?,
        adherenceScore: payload['adherence'] as int?,
        energyScore: payload['energy'] as int?,
        sleepHours: payload['sleep'] as double?,
        notes: payload['notes'] as String?,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Weekly check-in submitted to coach!')),
      );
      await _loadMessages(active);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Check-in submission failed: $e')),
      );
    }
  }

  Future<void> _openSearchDialog() async {
    final active = _activeThread;
    if (active == null) return;
    final q = await showDialog<String>(
      context: context,
      builder: (_) => _ThreadSearchDialog(initialQuery: _searchQuery ?? ''),
    );
    if (q == null) return;
    setState(() => _searchQuery = q.trim().isEmpty ? null : q.trim());
    await _loadMessages(active);
  }

  void _openAttachmentSheet() {
    final active = _activeThread;
    if (active == null) return;
    showModalBottomSheet<void>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Share Coaching Card or Attachment',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              ListTile(
                key: const Key('attach-exercise-card'),
                leading: const Icon(Icons.play_circle_outline,
                    color: ForgeColors.crimson),
                title: const Text('Exercise Demo Card'),
                subtitle: const Text('Pick from YOUCAN curated exercise library'),
                onTap: () {
                  Navigator.of(ctx).pop();
                  _pickAndSendExerciseCard();
                },
              ),
              if (!_isTrainer) ...[
                ListTile(
                  key: const Key('attach-food-summary'),
                  leading: const Icon(Icons.restaurant_menu,
                      color: ForgeColors.success),
                  title: const Text('Authorize Daily Nutrition Summary'),
                  subtitle: const Text(
                      'Share today\'s logged macros with your coach'),
                   onTap: () async {
                     Navigator.of(ctx).pop();
                     final date = DateTime.now().toIso8601String().substring(0, 10);
                     final confirmed = await confirmFoodSummaryShare(
                       context,
                       coachName: active.peerName,
                       date: date,
                     );
                     if (!mounted || !confirmed) return;
                     try {
                       await widget.api.shareFoodSummary(
                         receiverId: active.peerId,
                         gymId: active.gymId.isEmpty ? null : active.gymId,
                         loggedDate: date,
                       );
                       if (mounted && _activeThread == active) {
                         await _loadMessages(active);
                       }
                    } catch (e) {
                      if (!mounted) return;
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(content: Text('Share failed: $e')),
                      );
                    }
                  },
                ),
                ListTile(
                  key: const Key('attach-checkin'),
                  leading: const Icon(Icons.fact_check_outlined,
                      color: ForgeColors.warning),
                  title: const Text('Submit Weekly Check-In'),
                  subtitle:
                      const Text('Weight, adherence, energy & sleep report'),
                  onTap: () {
                    Navigator.of(ctx).pop();
                    _openCheckInModal();
                  },
                ),
              ],
              ListTile(
                key: const Key('attach-photo'),
                leading: const Icon(Icons.photo_library_outlined,
                    color: ForgeColors.crimson),
                title: const Text('Upload Photo (Meal / Form Check)'),
                subtitle: const Text('Pick an image from your library'),
                onTap: () {
                  Navigator.of(ctx).pop();
                  _pickAndUploadNativeAttachment('PHOTO');
                },
              ),
              ListTile(
                key: const Key('attach-pdf-file'),
                leading: const Icon(Icons.picture_as_pdf_outlined,
                    color: ForgeColors.crimson),
                title: const Text('Upload PDF or Text File'),
                subtitle: const Text('Pick a file from Files / Drive'),
                onTap: () {
                  Navigator.of(ctx).pop();
                  _pickAndUploadNativeAttachment('DOCUMENT');
                },
              ),
              ListTile(
                key: const Key('attach-doc-note'),
                leading: const Icon(Icons.description_outlined),
                title: const Text('Write Coaching Note Document (.txt)'),
                subtitle:
                    const Text('Stores encrypted coaching attachment via server'),
                onTap: () {
                  Navigator.of(ctx).pop();
                  _openTextDocAttachmentDialog();
                },
              ),
              ListTile(
                leading: const Icon(Icons.mic_none),
                title: const Text('Voice & Video Form Clips'),
                subtitle: const Text(
                  'Requires physical device microphone/camera capture.',
                  style: TextStyle(fontSize: 12),
                ),
                onTap: () {
                  Navigator.of(ctx).pop();
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text(
                        'Live mic & camera recording requires a physical iOS/Android device.',
                      ),
                    ),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _pickAndSendExerciseCard() async {
    List<Map<String, dynamic>> exercises = const [];
    try {
      exercises = await widget.api.fetchExercises();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not load exercises: $e')),
      );
      return;
    }
    if (!mounted) return;
    final picked = await showModalBottomSheet<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => ListView.builder(
        itemCount: exercises.length > 40 ? 40 : exercises.length,
        itemBuilder: (_, idx) {
          final ex = exercises[idx];
          return ListTile(
            title: Text(ex['name']?.toString() ?? 'Exercise'),
            subtitle: Text(
                '${ex['primaryMuscle'] ?? ''} · ${ex['equipment'] ?? ''}'),
            trailing: const Icon(Icons.send_outlined),
            onTap: () => Navigator.of(ctx).pop(ex),
          );
        },
      ),
    );
    if (picked == null) return;
    final name = picked['name']?.toString() ?? 'Exercise Demo';
    final muscle = picked['primaryMuscle']?.toString() ?? '';
    await _sendMessage(
      type: 'VIDEO_CARD',
      customBody: 'Exercise Form Reference: $name ($muscle)',
      metadataJson: jsonEncode({
        'exerciseId': picked['id'],
        'exerciseName': name,
        'primaryMuscle': muscle,
      }),
    );
  }

  Future<void> _pickAndUploadNativeAttachment(String kind) async {
    final active = _activeThread;
    if (active == null) return;
    final picked = await NativeFileService.pickAttachment(kind: kind);
    if (picked == null || !mounted) return;
    try {
      await widget.api.uploadSpaceAttachment(
        receiverId: active.peerId,
        gymId: active.gymId.isEmpty ? null : active.gymId,
        kind: kind,
        filename: picked.filename,
        mimeType: picked.mimeType,
        contentBase64: base64Encode(picked.bytes),
        caption: picked.filename,
        replyToMessageId: _replyTo?['id']?.toString(),
      );
      if (!mounted) return;
      setState(() => _replyTo = null);
      await _loadMessages(active);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Attachment upload failed: $e')),
      );
    }
  }

  Future<void> _openTextDocAttachmentDialog() async {
    final active = _activeThread;
    if (active == null) return;
    final doc = await showDialog<Map<String, String>>(
      context: context,
      builder: (_) => const _TextDocDialog(),
    );
    if (doc == null) return;
    try {
      await widget.api.uploadSpaceAttachment(
        receiverId: active.peerId,
        gymId: active.gymId.isEmpty ? null : active.gymId,
        kind: 'DOCUMENT',
        filename: doc['filename']!,
        mimeType: 'text/plain',
        contentBase64: base64Encode(utf8.encode(doc['content']!)),
        caption: doc['filename']!,
        replyToMessageId: _replyTo?['id']?.toString(),
      );
      if (!mounted) return;
      setState(() => _replyTo = null);
      await _loadMessages(active);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Attachment upload failed: $e')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final active = _activeThread;
    final threadOutbox = active == null
        ? const <Map<String, dynamic>>[]
        : _pendingOutbox
            .where((o) => o['peerId']?.toString() == active.peerId)
            .toList();

    return Column(
      children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 12, 14, 8),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'YOUCAN Connect',
                        style: TextStyle(
                            fontSize: 23, fontWeight: FontWeight.w800),
                      ),
                      Text(
                        active == null
                            ? 'Private Coaching Channel'
                            : '${active.peerName} · ${active.gymName}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                            fontSize: 12.5,
                            color: cs.onSurfaceVariant,
                            fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                ),
                if (active != null) ...[
                  if (_socketConnected)
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 7, vertical: 3),
                      decoration: BoxDecoration(
                        color: ForgeColors.success.withValues(alpha: 0.16),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: const Text(
                        'LIVE',
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          color: ForgeColors.success,
                        ),
                      ),
                    ),
                  if (!_isTrainer)
                    IconButton(
                      key: const Key('space-checkin-btn'),
                      tooltip: 'Weekly Check-In',
                      onPressed: _openCheckInModal,
                      icon: const Icon(Icons.fact_check_outlined),
                    ),
                  IconButton(
                    key: const Key('space-search-btn'),
                    tooltip: 'Search Thread',
                    onPressed: _openSearchDialog,
                    icon: Icon(
                      _searchQuery != null ? Icons.search_off : Icons.search,
                    ),
                  ),
                ],
                IconButton(
                  tooltip: 'Refresh Threads',
                  onPressed: _loadThreads,
                  icon: const Icon(Icons.refresh),
                ),
              ],
            ),
          ),

          if (_threads.length > 1)
            SizedBox(
              height: 44,
              child: ListView.separated(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                scrollDirection: Axis.horizontal,
                itemCount: _threads.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (_, idx) {
                  final t = _threads[idx];
                  final selected = active?.peerId == t.peerId;
                  return ChoiceChip(
                    selected: selected,
                    label: Text(
                      t.unreadCount > 0
                          ? '${t.peerName} (${t.unreadCount})'
                          : t.peerName,
                    ),
                    onSelected: (_) {
                      setState(() {
                        _activeThread = t;
                        _searchQuery = null;
                        _replyTo = null;
                      });
                      _loadMessages(t);
                    },
                  );
                },
              ),
            ),

          if (_searchQuery != null)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.fromLTRB(16, 4, 16, 4),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: cs.surfaceContainerHighest,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'Filter: "$_searchQuery" (${_messages.length} results)',
                      style: const TextStyle(fontSize: 12.5),
                    ),
                  ),
                  TextButton(
                    onPressed: () {
                      setState(() => _searchQuery = null);
                      if (active != null) _loadMessages(active);
                    },
                    child: const Text('Clear'),
                  ),
                ],
              ),
            ),

          const Divider(height: 1),

          Expanded(
            child: _loadingThreads
                ? const Center(child: CircularProgressIndicator())
                : active == null
                    ? ListView(
                        padding: const EdgeInsets.all(18),
                        children: [
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(18),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Row(
                                    children: [
                                      Icon(Icons.forum_outlined,
                                          color: ForgeColors.crimson),
                                      SizedBox(width: 10),
                                      Expanded(
                                        child: Text(
                                          'No Active Coaching Thread Yet',
                                          style: TextStyle(
                                              fontSize: 16,
                                              fontWeight: FontWeight.w800),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 10),
                                  Text(
                                    _error != null
                                        ? 'Coaching workspace status: $_error'
                                        : _isTrainer
                                            ? 'Once clients are assigned to you at a YOUCAN partner gym, private coaching threads appear here automatically.'
                                            : 'Join a YOUCAN partner gym and pair with a personal trainer to unlock 1-on-1 workout cards, nutrition sharing, and check-ins.',
                                    style: TextStyle(
                                      fontSize: 13.5,
                                      height: 1.45,
                                      color: cs.onSurfaceVariant,
                                    ),
                                  ),
                                  const SizedBox(height: 14),
                                  SizedBox(
                                    width: double.infinity,
                                    child: FilledButton.icon(
                                      onPressed: () {
                                        Navigator.of(context).push(
                                          MaterialPageRoute(
                                            builder: (_) =>
                                                FindGymScreen(api: widget.api),
                                          ),
                                        );
                                      },
                                      icon: const Icon(
                                          Icons.location_on_outlined),
                                      label: const Text('Browse Gym Directory'),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      )
                    : _loadingMessages && _messages.isEmpty
                        ? const Center(child: CircularProgressIndicator())
                        : RefreshIndicator(
                            onRefresh: () async {
                              await _flushPendingOutbox();
                              await _loadMessages(active);
                            },
                            child: ListView(
                              controller: _threadScrollCtrl,
                              padding: const EdgeInsets.fromLTRB(
                                  14, 12, 14, 16),
                              children: [
                                if (_hasMoreEarlier)
                                  Center(
                                    child: TextButton(
                                      key: const Key('space-load-earlier-btn'),
                                      onPressed: _loadingEarlier
                                          ? null
                                          : _loadEarlierMessages,
                                      child: Text(_loadingEarlier
                                          ? 'Loading...'
                                          : 'Load earlier messages'),
                                    ),
                                  ),
                                if (_messages.isEmpty && threadOutbox.isEmpty)
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 32),
                                    child: Center(
                                      child: Text(
                                        'Start your private coaching conversation with ${active.peerName}.',
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                            color: cs.onSurfaceVariant,
                                            fontSize: 13.5),
                                      ),
                                    ),
                                  )
                                else ...[
                                  ..._messages.map((msg) {
                                    final isMine =
                                        msg['senderId']?.toString() == _selfId ||
                                            (_selfId.isEmpty &&
                                                msg['senderId']?.toString() !=
                                                    active.peerId);
                                    final replyId =
                                        msg['replyToMessageId']?.toString();
                                    String? replyPreview;
                                    if (replyId != null) {
                                      for (final m in _messages) {
                                        if (m['id']?.toString() == replyId) {
                                          replyPreview = m['body']?.toString();
                                          break;
                                        }
                                      }
                                    }
                                    return _MessageBubble(
                                      api: widget.api,
                                      msg: msg,
                                      isMine: isMine,
                                      replyPreview: replyPreview,
                                      onOpenAssignedProgram:
                                          _openAssignedProgram,
                                      onLongPress: () =>
                                          _openMessageActions(msg),
                                    );
                                  }),
                                  ...threadOutbox.map((queued) {
                                    return Align(
                                      alignment: Alignment.centerRight,
                                      child: Container(
                                        constraints: const BoxConstraints(
                                            maxWidth: 300),
                                        margin:
                                            const EdgeInsets.only(bottom: 8),
                                        padding: const EdgeInsets.all(12),
                                        decoration: BoxDecoration(
                                          color: ForgeColors.crimson
                                              .withValues(alpha: 0.22),
                                          borderRadius:
                                              BorderRadius.circular(14),
                                          border: Border.all(
                                            color: ForgeColors.warning
                                                .withValues(alpha: 0.6),
                                          ),
                                        ),
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            if (queued['replySnippet'] !=
                                                null) ...[
                                              Text(
                                                'Replying to: ${queued['replySnippet']}',
                                                maxLines: 1,
                                                overflow:
                                                    TextOverflow.ellipsis,
                                                style: TextStyle(
                                                    fontSize: 11,
                                                    color: cs.onSurfaceVariant),
                                              ),
                                              const SizedBox(height: 4),
                                            ],
                                            Text(
                                              queued['body']?.toString() ?? '',
                                              style:
                                                  const TextStyle(fontSize: 14),
                                            ),
                                            const SizedBox(height: 6),
                                            Row(
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                const Icon(Icons.schedule,
                                                    size: 13,
                                                    color: ForgeColors.warning),
                                                const SizedBox(width: 4),
                                                const Text(
                                                  'Queued offline',
                                                  style: TextStyle(
                                                      fontSize: 11,
                                                      color:
                                                          ForgeColors.warning),
                                                ),
                                                const SizedBox(width: 8),
                                                TextButton(
                                                  key: Key(
                                                      'retry-${queued['localId']}'),
                                                  onPressed:
                                                      _flushPendingOutbox,
                                                  style: TextButton.styleFrom(
                                                    padding:
                                                        const EdgeInsets.symmetric(
                                                            horizontal: 8),
                                                    minimumSize:
                                                        const Size(0, 26),
                                                  ),
                                                  child: const Text('Retry'),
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
                          ),
          ),

          if (active != null) ...[
            if (_replyTo != null)
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                color: cs.surfaceContainerHighest,
                child: Row(
                  children: [
                    const Icon(Icons.reply,
                        size: 16, color: ForgeColors.crimson),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _replyTo!['body']?.toString() ?? '',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 12.5),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close, size: 16),
                      onPressed: () => setState(() => _replyTo = null),
                    ),
                  ],
                ),
              ),
            Container(
              padding: const EdgeInsets.fromLTRB(8, 8, 10, 10),
              decoration: BoxDecoration(
                color: cs.surface,
                border: Border(top: BorderSide(color: cs.outlineVariant)),
              ),
              child: Row(
                children: [
                  IconButton(
                    key: const Key('space-attach-btn'),
                    tooltip: 'Share card or attachment',
                    onPressed: _openAttachmentSheet,
                    icon: const Icon(Icons.add_circle_outline,
                        color: ForgeColors.crimson),
                  ),
                  Expanded(
                    child: TextField(
                      key: const Key('space-composer-input'),
                      controller: _composerCtrl,
                      minLines: 1,
                      maxLines: 4,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _sendMessage(),
                      decoration: const InputDecoration(
                        hintText: 'Message your coach...',
                        isDense: true,
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  FilledButton(
                    key: const Key('space-send-btn'),
                    onPressed: _sending ? null : () => _sendMessage(),
                    style: FilledButton.styleFrom(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 12),
                      minimumSize: const Size(44, 44),
                    ),
                    child: const Icon(Icons.send, size: 18),
                  ),
                ],
              ),
            ),
          ],
        ],
      );
  }
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({
    required this.api,
    required this.msg,
    required this.isMine,
    required this.onLongPress,
    this.replyPreview,
    this.onOpenAssignedProgram,
  });

  final ForgeApiClient api;
  final Map<String, dynamic> msg;
  final bool isMine;
  final String? replyPreview;
  final VoidCallback onLongPress;
  final void Function(String planId)? onOpenAssignedProgram;

  Map<String, dynamic>? _parseMetadata() {
    final raw = msg['metadataJson']?.toString();
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map) return Map<String, dynamic>.from(decoded);
    } catch (_) {}
    return null;
  }

  List<String> _parseReactions() {
    final raw = msg['reactionsJson']?.toString();
    if (raw == null || raw.isEmpty) return const [];
    try {
      final list = jsonDecode(raw) as List;
      return list
          .whereType<Map>()
          .map((e) => e['emoji']?.toString() ?? '')
          .where((e) => e.isNotEmpty)
          .toList();
    } catch (_) {
      return const [];
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final type = msg['type']?.toString() ?? 'TEXT';
    final isCard = type != 'TEXT';
    final reactions = _parseReactions();
    final metadata = _parseMetadata();
    final imageUrl = metadata?['imageUrl']?.toString();
    final downloadPath = metadata?['downloadPath']?.toString();
    final attachmentName = metadata?['filename']?.toString();
    final attachmentBytes = (metadata?['bytes'] as num?)?.toInt();
    final durationSec = (metadata?['durationSec'] as num?)?.toInt();
    final readAt = msg['readAt'];
    final created = msg['createdAt']?.toString() ?? '';
    final timeDisplay = created.length >= 16 ? created.substring(11, 16) : '';

    // Handle MEAL_CARD and RECIPE_CARD with action buttons
    final isMealCard = type == 'MEAL_CARD';
    final isRecipeCard = type == 'RECIPE_CARD';

    return Align(
      alignment: isMine ? Alignment.centerRight : Alignment.centerLeft,
      child: GestureDetector(
        onLongPress: onLongPress,
        child: Container(
          constraints: const BoxConstraints(maxWidth: 300),
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: isMine
                ? ForgeColors.crimsonDeep.withValues(alpha: 0.92)
                : cs.surfaceContainerHighest,
            borderRadius: BorderRadius.circular(14),
            border: isCard
                ? Border.all(
                    color: ForgeColors.crimson.withValues(alpha: 0.65),
                    width: 1.2,
                  )
                : null,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (isCard) ...[
                Container(
                  margin: const EdgeInsets.only(bottom: 6),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: ForgeColors.crimson.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    type.replaceAll('_', ' '),
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      color: isMine ? Colors.white : ForgeColors.crimson,
                    ),
                  ),
                ),
              ],
              if (replyPreview != null) ...[
                Container(
                  margin: const EdgeInsets.only(bottom: 6),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.18),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    replyPreview!,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11.5,
                      color: isMine ? Colors.white70 : cs.onSurfaceVariant,
                    ),
                  ),
                ),
              ],
              Text(
                msg['body']?.toString() ?? '',
                style: TextStyle(
                  fontSize: 14,
                  height: 1.35,
                  color: isMine ? Colors.white : cs.onSurface,
                ),
              ),
              // MEAL_CARD: show meal items with macros and "Add to Diary" / "Save as Meal Preset" actions
              if (isMealCard && metadata != null) ...[
                const SizedBox(height: 10),
                _MealCardContent(
                  api: api,
                  metadata: metadata,
                  isMine: isMine,
                ),
              ],
              // RECIPE_CARD: show recipe details with ingredients and "Add to Diary" / "Save as Recipe" actions
              if (isRecipeCard && metadata != null) ...[
                const SizedBox(height: 10),
                _RecipeCardContent(
                  api: api,
                  metadata: metadata,
                  isMine: isMine,
                ),
              ],
              // WORKOUT_CARD: completed-workout shares list their exercises;
              // trainer-assigned programs carry a planId the client can open.
              if (type == 'WORKOUT_CARD' && metadata != null) ...[
                const SizedBox(height: 10),
                _WorkoutCardContent(
                  metadata: metadata,
                  isMine: isMine,
                  messageId: msg['id']?.toString() ?? '',
                  onOpenAssignedProgram: onOpenAssignedProgram,
                ),
              ],
              if (imageUrl != null && imageUrl.isNotEmpty) ...[
                const SizedBox(height: 8),
                _SpaceAttachmentPhoto(
                  api: api,
                  path: imageUrl,
                  filename: attachmentName ?? 'photo.jpg',
                ),
              ] else if (downloadPath != null && downloadPath.isNotEmpty) ...[
                const SizedBox(height: 8),
                _SpaceAttachmentFileChip(
                  api: api,
                  path: downloadPath,
                  filename: attachmentName ?? 'attachment',
                  bytes: attachmentBytes,
                  durationSec: durationSec,
                  isMine: isMine,
                ),
              ],
              const SizedBox(height: 6),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (reactions.isNotEmpty) ...[
                    Text(reactions.join(' '), style: const TextStyle(fontSize: 13)),
                    const SizedBox(width: 8),
                  ],
                  Text(
                    timeDisplay,
                    style: TextStyle(
                      fontSize: 10.5,
                      color: isMine ? Colors.white70 : cs.onSurfaceVariant,
                    ),
                  ),
                  if (isMine) ...[
                    const SizedBox(width: 4),
                    Icon(
                      readAt != null ? Icons.done_all : Icons.done,
                      size: 14,
                      color: readAt != null
                          ? ForgeColors.crimsonGlow
                          : Colors.white70,
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// WORKOUT_CARD content widget - completed-workout shares list their
// exercises; trainer-assigned programs (planId, received) get a button
// that opens the real plan preview from the client's workout plans.
class _WorkoutCardContent extends StatelessWidget {
  const _WorkoutCardContent({
    required this.metadata,
    required this.isMine,
    required this.messageId,
    this.onOpenAssignedProgram,
  });

  final Map<String, dynamic> metadata;
  final bool isMine;
  final String messageId;
  final void Function(String planId)? onOpenAssignedProgram;

  @override
  Widget build(BuildContext context) {
    final exerciseNames = ((metadata['exercises'] as List?) ?? const [])
        .map((e) => e.toString())
        .where((name) => name.isNotEmpty)
        .toList();
    final planId = metadata['planId']?.toString();
    final exerciseCount = (metadata['exerciseCount'] as num?)?.toInt();
    final splitType = metadata['splitType']?.toString();
    final canOpen = !isMine &&
        planId != null &&
        planId.isNotEmpty &&
        onOpenAssignedProgram != null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (exerciseNames.isNotEmpty)
          Text(
            'Exercises: ${exerciseNames.join(', ')}',
            style: const TextStyle(fontSize: 12.5),
          ),
        if (!isMine && exerciseCount != null)
          Text(
            [
              if (splitType != null && splitType.isNotEmpty)
                splitType.replaceAll('_', ' '),
              '$exerciseCount exercises',
            ].join(' · '),
            style: const TextStyle(fontSize: 12.5),
          ),
        if (canOpen) ...[
          const SizedBox(height: 8),
          OutlinedButton.icon(
            key: Key('space-workout-card-view-$messageId'),
            onPressed: () => onOpenAssignedProgram!(planId),
            icon: const Icon(Icons.fitness_center, size: 16),
            label: const Text('View program'),
          ),
        ],
      ],
    );
  }
}

// MEAL_CARD content widget - shows meal items with macros and action buttons
class _MealCardContent extends StatelessWidget {
  const _MealCardContent({
    required this.api,
    required this.metadata,
    required this.isMine,
  });

  final ForgeApiClient api;
  final Map<String, dynamic> metadata;
  final bool isMine;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final items = (metadata['items'] as List?) ?? const [];
    final totalCalories = (metadata['totalCalories'] as num?)?.toInt() ?? 0;
    final totalProtein = (metadata['totalProtein'] as num?)?.toDouble() ?? 0.0;
    final totalCarbs = (metadata['totalCarbs'] as num?)?.toDouble() ?? 0.0;
    final totalFats = (metadata['totalFats'] as num?)?.toDouble() ?? 0.0;
    final mealPresetId = metadata['mealPresetId']?.toString();
    final mealType = metadata['mealType']?.toString() ?? '';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (mealType.isNotEmpty)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: ForgeColors.crimson.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              mealType.toUpperCase(),
              style: TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w700,
                color: ForgeColors.crimson,
              ),
            ),
          ),
        const SizedBox(height: 6),
        ...items.map((item) {
          final foodName = item['foodName']?.toString() ?? item['name']?.toString() ?? 'Food';
          final quantity = (item['quantity'] as num?)?.toDouble() ?? 0.0;
          final unit = item['unit']?.toString() ?? 'g';
          final calories = (item['calories'] as num?)?.toInt() ?? 0;
          final protein = (item['protein'] as num?)?.toDouble() ?? 0.0;
          final carbs = (item['carbs'] as num?)?.toDouble() ?? 0.0;
          final fats = (item['fats'] as num?)?.toDouble() ?? 0.0;
          return Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    '$foodName · ${quantity.toStringAsFixed(quantity.truncateToDouble() == quantity ? 0 : 1)} $unit',
                    style: TextStyle(
                      fontSize: 12.5,
                      color: isMine ? Colors.white70 : cs.onSurfaceVariant,
                    ),
                  ),
                ),
                Text(
                  '${calories} kcal · P${protein.toStringAsFixed(1)} C${carbs.toStringAsFixed(1)} F${fats.toStringAsFixed(1)}',
                  style: TextStyle(
                    fontSize: 11,
                    fontFamily: 'monospace',
                    color: isMine ? Colors.white54 : cs.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          );
        }),
        const SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: (isMine ? Colors.white : cs.primary).withValues(alpha: 0.1),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _MacroChip(label: '$totalCalories kcal', icon: Icons.local_fire_department_rounded),
              _MacroChip(label: 'P ${totalProtein.toStringAsFixed(1)}g', icon: Icons.fitness_center_rounded),
              _MacroChip(label: 'C ${totalCarbs.toStringAsFixed(1)}g', icon: Icons.grain_rounded),
              _MacroChip(label: 'F ${totalFats.toStringAsFixed(1)}g', icon: Icons.opacity_rounded),
            ],
          ),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                key: const Key('meal-card-add-to-diary'),
                onPressed: () => _addMealToDiary(context),
                icon: const Icon(Icons.add_circle_outline, size: 18),
                label: const Text('Add to Diary'),
                style: OutlinedButton.styleFrom(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: FilledButton.icon(
                key: const Key('meal-card-save-preset'),
                onPressed: mealPresetId != null ? () => _saveAsMealPreset(context) : null,
                icon: const Icon(Icons.bookmark_add_outlined, size: 18),
                label: const Text('Save as Preset'),
                style: FilledButton.styleFrom(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Future<void> _addMealToDiary(BuildContext context) async {
    try {
      final items = (metadata['items'] as List?) ?? const [];
      final mealType = metadata['mealType']?.toString() ?? 'SNACK';
      final loggedDate = DateTime.now().toIso8601String().split('T').first;

      // Show loading indicator
      if (!context.mounted) return;
      final messenger = ScaffoldMessenger.of(context);
      messenger.showSnackBar(
        const SnackBar(content: Text('Adding meal to diary...'), duration: Duration(seconds: 30)),
      );

      // Log each item in the meal to the nutrition diary
      for (final item in items) {
        final foodId = item['foodId']?.toString() ?? item['source']?.toString();
        final itemName = item['itemName']?.toString() ?? item['name']?.toString() ?? 'Food';
        final quantity = (item['quantity'] as num?)?.toDouble() ?? 1.0;

        await api.logNutritionFood(
          foodId: foodId ?? '',
          quantity: quantity,
          mealType: mealType,
          itemName: itemName,
          loggedDate: loggedDate,
          // Note: the API will look up food details by foodId
        );
      }

      if (!context.mounted) return;
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        const SnackBar(content: Text('Meal added to food diary')),
      );
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to add to diary: $e')),
      );
    }
  }

  Future<void> _saveAsMealPreset(BuildContext context) async {
    try {
      final items = (metadata['items'] as List?) ?? const [];
      final name = metadata['mealPresetName']?.toString() ?? 'Shared Meal';
      final mealType = metadata['mealType']?.toString() ?? 'SNACK';

      if (!context.mounted) return;
      final messenger = ScaffoldMessenger.of(context);
      messenger.showSnackBar(
        const SnackBar(content: Text('Saving meal preset...'), duration: Duration(seconds: 30)),
      );

      final presetItems = items.map((item) => {
        'itemName': item['itemName']?.toString() ?? item['name']?.toString() ?? 'Food',
        'calories': (item['calories'] as num?)?.toInt() ?? 0,
        'proteinGrams': (item['proteinGrams'] as num?)?.toDouble() ?? 0.0,
        'carbsGrams': (item['carbsGrams'] as num?)?.toDouble() ?? 0.0,
        'fatsGrams': (item['fatsGrams'] as num?)?.toDouble() ?? 0.0,
        'fiberGrams': (item['fiberGrams'] as num?)?.toDouble(),
        'quantity': (item['quantity'] as num?)?.toDouble() ?? 1.0,
        'servingLabel': item['servingLabel']?.toString(),
        'source': item['source']?.toString(),
        'notes': item['notes']?.toString(),
      }).toList();

      await api.createNutritionMealPreset(
        name: name,
        mealType: mealType,
        items: presetItems,
      );

      if (!context.mounted) return;
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        const SnackBar(content: Text('Saved as meal preset')),
      );
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to save: $e')),
      );
    }
  }
}

// RECIPE_CARD content widget - shows recipe details with ingredients and action buttons
class _RecipeCardContent extends StatelessWidget {
  const _RecipeCardContent({
    required this.api,
    required this.metadata,
    required this.isMine,
  });

  final ForgeApiClient api;
  final Map<String, dynamic> metadata;
  final bool isMine;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final title = metadata['title']?.toString() ?? 'Recipe';
    final description = metadata['description']?.toString() ?? '';
    final servings = (metadata['servings'] as num?)?.toInt() ?? 1;
    final prepMinutes = (metadata['prepMinutes'] as num?)?.toInt() ?? 0;
    final cookMinutes = (metadata['cookMinutes'] as num?)?.toInt();
    final mealType = metadata['mealType']?.toString() ?? '';
    final ingredients = (metadata['ingredients'] as List?) ?? const [];
    final instructions = metadata['instructions']?.toString() ?? '';
    final perServing = metadata['perServing'] as Map<String, dynamic>?;
    final recipeId = metadata['recipeId']?.toString();

    final calories = (perServing?['calories'] as num?)?.toInt() ?? 0;
    final protein = (perServing?['protein'] as num?)?.toDouble() ?? 0.0;
    final carbs = (perServing?['carbs'] as num?)?.toDouble() ?? 0.0;
    final fats = (perServing?['fats'] as num?)?.toDouble() ?? 0.0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (mealType.isNotEmpty)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: ForgeColors.crimson.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              mealType.toUpperCase(),
              style: TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w700,
                color: ForgeColors.crimson,
              ),
            ),
          ),
        const SizedBox(height: 6),
        Text(
          title,
          style: TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.w700,
            color: isMine ? Colors.white : cs.onSurface,
          ),
        ),
        if (description.isNotEmpty) ...[
          const SizedBox(height: 4),
          Text(
            description,
            style: TextStyle(
              fontSize: 12.5,
              color: isMine ? Colors.white70 : cs.onSurfaceVariant,
            ),
          ),
        ],
        const SizedBox(height: 8),
        Wrap(
          spacing: 12,
          runSpacing: 4,
          children: [
            _InfoChip(icon: Icons.restaurant_rounded, label: '$servings servings'),
            if (prepMinutes > 0)
              _InfoChip(icon: Icons.timer_outlined, label: '${prepMinutes}min prep'),
            if (cookMinutes != null && cookMinutes > 0)
              _InfoChip(icon: Icons.local_fire_department_rounded, label: '${cookMinutes}min cook'),
          ],
        ),
        const SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: (isMine ? Colors.white : cs.primary).withValues(alpha: 0.1),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _MacroChip(label: '$calories kcal', icon: Icons.local_fire_department_rounded),
              _MacroChip(label: 'P ${protein.toStringAsFixed(1)}g', icon: Icons.fitness_center_rounded),
              _MacroChip(label: 'C ${carbs.toStringAsFixed(1)}g', icon: Icons.grain_rounded),
              _MacroChip(label: 'F ${fats.toStringAsFixed(1)}g', icon: Icons.opacity_rounded),
            ],
          ),
        ),
        const SizedBox(height: 10),
        if (ingredients.isNotEmpty) ...[
          Text(
            'Ingredients',
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w700,
              color: isMine ? Colors.white : cs.onSurface,
            ),
          ),
          const SizedBox(height: 4),
          ...ingredients.map((ing) {
            final name = ing['foodName']?.toString() ?? ing['name']?.toString() ?? 'Ingredient';
            final qty = (ing['quantity'] as num?)?.toDouble() ?? 0.0;
            final unit = ing['unit']?.toString() ?? 'g';
            return Padding(
              padding: const EdgeInsets.only(bottom: 2),
              child: Text(
                '• $name — ${qty.toStringAsFixed(qty.truncateToDouble() == qty ? 0 : 1)} $unit',
                style: TextStyle(
                  fontSize: 12,
                  color: isMine ? Colors.white70 : cs.onSurfaceVariant,
                ),
              ),
            );
          }),
          const SizedBox(height: 10),
        ],
        if (instructions.isNotEmpty) ...[
          Text(
            'Instructions',
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w700,
              color: isMine ? Colors.white : cs.onSurface,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            instructions,
            style: TextStyle(
              fontSize: 12,
              color: isMine ? Colors.white70 : cs.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 10),
        ],
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                key: const Key('recipe-card-add-to-diary'),
                onPressed: () => _addRecipeToDiary(context),
                icon: const Icon(Icons.add_circle_outline, size: 18),
                label: const Text('Add to Diary'),
                style: OutlinedButton.styleFrom(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: FilledButton.icon(
                key: const Key('recipe-card-save'),
                onPressed: recipeId != null ? () => _saveRecipe(context) : null,
                icon: const Icon(Icons.bookmark_add_outlined, size: 18),
                label: const Text('Save Recipe'),
                style: FilledButton.styleFrom(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Future<void> _addRecipeToDiary(BuildContext context) async {
    try {
      final recipeId = metadata['recipeId']?.toString();
      final servings = (metadata['servings'] as num?)?.toDouble() ?? 1.0;
      final mealType = metadata['mealType']?.toString() ?? 'SNACK';
      final loggedDate = DateTime.now().toIso8601String().split('T').first;

      if (recipeId == null || recipeId.isEmpty) {
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Recipe ID not available')),
        );
        return;
      }

      if (!context.mounted) return;
      final messenger = ScaffoldMessenger.of(context);
      messenger.showSnackBar(
        const SnackBar(content: Text('Adding recipe to diary...'), duration: Duration(seconds: 30)),
      );

      await api.logNutritionRecipe(
        recipeId: recipeId,
        servings: servings,
        mealType: mealType,
        loggedDate: loggedDate,
      );

      if (!context.mounted) return;
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        const SnackBar(content: Text('Recipe added to food diary')),
      );
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to add to diary: $e')),
      );
    }
  }

  Future<void> _saveRecipe(BuildContext context) async {
    try {
      final title = metadata['title']?.toString() ?? 'Saved Recipe';
      final description = metadata['description']?.toString() ?? '';
      final mealType = metadata['mealType']?.toString() ?? 'SNACK';
      final servings = (metadata['servings'] as num?)?.toInt() ?? 1;
      final prepMinutes = (metadata['prepMinutes'] as num?)?.toInt() ?? 0;
      final cookMinutes = (metadata['cookMinutes'] as num?)?.toInt();
      final ingredients = (metadata['ingredients'] as List?) ?? const [];
      final instructions = metadata['instructions']?.toString() ?? '';

      if (!context.mounted) return;
      final messenger = ScaffoldMessenger.of(context);
      messenger.showSnackBar(
        const SnackBar(content: Text('Saving recipe...'), duration: Duration(seconds: 30)),
      );

      // Convert ingredients to the expected format
      final recipeIngredients = ingredients.map((ing) => {
        'foodId': ing['foodId']?.toString() ?? '',
        'label': ing['label']?.toString() ?? ing['foodName']?.toString() ?? 'Ingredient',
        'quantityGrams': (ing['quantityGrams'] as num?)?.toDouble() ?? (ing['quantity'] as num?)?.toDouble() ?? 0.0,
      }).toList();

      await api.createNutritionRecipe(
        title: title,
        mealType: mealType,
        servings: servings,
        instructions: instructions,
        ingredients: recipeIngredients,
        prepMinutes: prepMinutes,
        cookMinutes: cookMinutes,
        description: description,
      );

      if (!context.mounted) return;
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        const SnackBar(content: Text('Recipe saved')),
      );
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to save: $e')),
      );
    }
  }
}

// Helper widgets for meal/recipe cards
class _MacroChip extends StatelessWidget {
  const _MacroChip({required this.label, required this.icon});

  final String label;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14, color: cs.onSurfaceVariant),
        const SizedBox(width: 4),
        Text(
          label,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w600,
            fontFamily: 'monospace',
            color: cs.onSurface,
          ),
        ),
      ],
    );
  }
}

class _InfoChip extends StatelessWidget {
  const _InfoChip({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: cs.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: cs.onSurfaceVariant),
          const SizedBox(width: 4),
          Text(
            label,
            style: TextStyle(
              fontSize: 11,
              color: cs.onSurfaceVariant,
            ),
          ),
        ],
      ),
    );
  }
}

class _ClientCheckInModal extends StatefulWidget {
  const _ClientCheckInModal();

  @override
  State<_ClientCheckInModal> createState() => _ClientCheckInModalState();
}

class _ClientCheckInModalState extends State<_ClientCheckInModal> {
  final _weightCtrl = TextEditingController();
  final _sleepCtrl = TextEditingController(text: '7.5');
  final _notesCtrl = TextEditingController();
  int _adherence = 8;
  int _energy = 8;

  @override
  void dispose() {
    _weightCtrl.dispose();
    _sleepCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Submit Weekly Check-In'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              key: const Key('checkin-weight-input'),
              controller: _weightCtrl,
              keyboardType:
                  const TextInputType.numberWithOptions(decimal: true),
              decoration:
                  const InputDecoration(labelText: 'Body Weight (kg, optional)'),
            ),
            const SizedBox(height: 8),
            DropdownButtonFormField<int>(
              isExpanded: true,
              initialValue: _adherence,
              decoration:
                  const InputDecoration(labelText: 'Adherence Score (1–10)'),
              items: List.generate(10, (i) => i + 1)
                  .map((v) => DropdownMenuItem(value: v, child: Text('$v / 10')))
                  .toList(),
              onChanged: (v) {
                if (v != null) setState(() => _adherence = v);
              },
            ),
            const SizedBox(height: 8),
            DropdownButtonFormField<int>(
              isExpanded: true,
              initialValue: _energy,
              decoration:
                  const InputDecoration(labelText: 'Energy & Recovery (1–10)'),
              items: List.generate(10, (i) => i + 1)
                  .map((v) => DropdownMenuItem(value: v, child: Text('$v / 10')))
                  .toList(),
              onChanged: (v) {
                if (v != null) setState(() => _energy = v);
              },
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _sleepCtrl,
              keyboardType:
                  const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Avg Sleep (hours)'),
            ),
            const SizedBox(height: 8),
            TextField(
              key: const Key('checkin-notes-input'),
              controller: _notesCtrl,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Notes / Wins / Soreness',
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
          key: const Key('checkin-submit-btn'),
          onPressed: () {
            Navigator.of(context).pop({
              'weightKg': double.tryParse(_weightCtrl.text.trim()),
              'adherence': _adherence,
              'energy': _energy,
              'sleep': double.tryParse(_sleepCtrl.text.trim()),
              'notes': _notesCtrl.text.trim(),
            });
          },
          child: const Text('Submit'),
        ),
      ],
    );
  }
}

class _ThreadSearchDialog extends StatefulWidget {
  const _ThreadSearchDialog({required this.initialQuery});

  final String initialQuery;

  @override
  State<_ThreadSearchDialog> createState() => _ThreadSearchDialogState();
}

class _ThreadSearchDialogState extends State<_ThreadSearchDialog> {
  late final TextEditingController _ctrl =
      TextEditingController(text: widget.initialQuery);

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Search Messages'),
      content: TextField(
        controller: _ctrl,
        decoration: const InputDecoration(
          hintText: 'Keyword (e.g. Deload, squats, carbs)...',
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(_ctrl.text),
          child: const Text('Search'),
        ),
      ],
    );
  }
}

class _TextDocDialog extends StatefulWidget {
  const _TextDocDialog();

  @override
  State<_TextDocDialog> createState() => _TextDocDialogState();
}

class _TextDocDialogState extends State<_TextDocDialog> {
  final _nameCtrl = TextEditingController(text: 'coaching-note.txt');
  final _contentCtrl = TextEditingController();

  @override
  void dispose() {
    _nameCtrl.dispose();
    _contentCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Attach Coaching Note'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: _nameCtrl,
              decoration: const InputDecoration(labelText: 'Filename (.txt)'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _contentCtrl,
              maxLines: 4,
              decoration: const InputDecoration(labelText: 'Document content'),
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
          onPressed: () {
            final content = _contentCtrl.text.trim();
            if (content.isEmpty) return;
            Navigator.of(context).pop({
              'filename': _nameCtrl.text.trim().isEmpty
                  ? 'coaching-note.txt'
                  : _nameCtrl.text.trim(),
              'content': content,
            });
          },
          child: const Text('Upload'),
        ),
      ],
    );
  }
}

class _SpaceAttachmentPhoto extends StatefulWidget {
  const _SpaceAttachmentPhoto({
    required this.api,
    required this.path,
    required this.filename,
  });

  final ForgeApiClient api;
  final String path;
  final String filename;

  @override
  State<_SpaceAttachmentPhoto> createState() => _SpaceAttachmentPhotoState();
}

class _SpaceAttachmentPhotoState extends State<_SpaceAttachmentPhoto> {
  late Future<Uint8List> _bytesFuture;

  @override
  void initState() {
    super.initState();
    _bytesFuture = widget.api.downloadSpaceAttachmentBytes(widget.path);
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Uint8List>(
      future: _bytesFuture,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const SizedBox(
            height: 120,
            child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
          );
        }
        if (!snapshot.hasData || snapshot.hasError) {
          return _SpaceAttachmentFileChip(
            api: widget.api,
            path: widget.path,
            filename: widget.filename,
            isMine: true,
          );
        }
        final bytes = snapshot.data!;
        return GestureDetector(
          onTap: () => NativeFileService.saveAndShareBytes(
            bytes: bytes,
            filename: widget.filename,
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(10),
            child: Image.memory(
              bytes,
              height: 160,
              width: 240,
              fit: BoxFit.cover,
            ),
          ),
        );
      },
    );
  }
}

class _SpaceAttachmentFileChip extends StatefulWidget {
  const _SpaceAttachmentFileChip({
    required this.api,
    required this.path,
    required this.filename,
    required this.isMine,
    this.bytes,
    this.durationSec,
  });

  final ForgeApiClient api;
  final String path;
  final String filename;
  final bool isMine;
  final int? bytes;
  final int? durationSec;

  @override
  State<_SpaceAttachmentFileChip> createState() =>
      _SpaceAttachmentFileChipState();
}

class _SpaceAttachmentFileChipState extends State<_SpaceAttachmentFileChip> {
  bool _downloading = false;

  Future<void> _download() async {
    setState(() => _downloading = true);
    try {
      final bytes = await widget.api.downloadSpaceAttachmentBytes(widget.path);
      final saved = await NativeFileService.saveAndShareBytes(
        bytes: bytes,
        filename: widget.filename,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            saved.shared
                ? 'Opened ${widget.filename} in share sheet.'
                : 'Saved ${widget.filename} to ${saved.path}',
          ),
        ),
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _downloading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final sizeLabel = widget.bytes != null
        ? ' · ${(widget.bytes! / 1024).toStringAsFixed(1)} KB'
        : '';
    final durLabel =
        widget.durationSec != null ? ' · ${widget.durationSec}s' : '';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.22),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            widget.durationSec != null
                ? Icons.graphic_eq
                : Icons.attach_file,
            size: 16,
            color: widget.isMine ? Colors.white : ForgeColors.crimson,
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              '${widget.filename}$sizeLabel$durLabel',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12,
                color: widget.isMine ? Colors.white : cs.onSurface,
              ),
            ),
          ),
          const SizedBox(width: 6),
          InkWell(
            onTap: _downloading ? null : _download,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              child: Text(
                _downloading ? '...' : 'Open',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  color: widget.isMine ? Colors.white : ForgeColors.crimson,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
