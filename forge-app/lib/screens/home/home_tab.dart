import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../../visual/screens/progress_screen.dart';
import '../workouts/workout_history_screen.dart';
import '../workouts/workout_plans_screen.dart';
import '../workouts/workout_session_screen.dart';

class HomeTab extends StatefulWidget {
  const HomeTab({
    super.key,
    required this.session,
    required this.api,
    required this.vault,
    required this.sync,
    required this.onOpenInbox,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final OfflineVault vault;
  final SyncService sync;
  final VoidCallback onOpenInbox;

  @override
  State<HomeTab> createState() => _HomeTabState();
}

class _HomeTabState extends State<HomeTab> {
  late DateTime _selectedDate;
  late DateTime _weekStart;
  DateTime _now = DateTime.now();
  Timer? _clockTimer;

  List<Map<String, dynamic>> _foodLogs = [];
  List<WorkoutSessionRecord> _workouts = [];
  List<WorkoutPlanRecord> _plans = [];
  WorkoutSessionRecord? _activeDraft;

  bool _loading = true;
  int _pendingSyncCount = 0;
  String? _syncNotice;

  String get _selectedDateKey => WorkoutAnalytics.formatDateKey(_selectedDate);

  @override
  void initState() {
    super.initState();
    final today = WorkoutAnalytics.dateOnly(DateTime.now());
    _selectedDate = today;
    _weekStart = WorkoutAnalytics.startOfWeekMonday(today);
    _clockTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() => _now = DateTime.now());
    });
    _loadDashboard();
  }

  @override
  void dispose() {
    _clockTimer?.cancel();
    super.dispose();
  }

  void _loadDraftOnly() {
    final rawDraft = widget.vault.loadWorkoutDraft(widget.session.userId);
    _activeDraft =
        rawDraft != null ? WorkoutSessionRecord.fromJson(rawDraft) : null;
  }

  Future<void> _loadDashboard() async {
    setState(() => _loading = true);
    _loadDraftOnly();

    // Paint cached encrypted data immediately before network sync completes.
    final cachedFood =
        widget.vault.loadFoodLogs(widget.session.userId, _selectedDateKey);
    final cachedWorkouts =
        widget.sync.loadCachedWorkouts(widget.session.userId);
    final cachedPlans = widget.sync.loadCachedPlans(widget.session.userId);

    if (mounted) {
      setState(() {
        _foodLogs = cachedFood;
        _workouts = cachedWorkouts;
        _plans = cachedPlans;
        _pendingSyncCount = widget.sync.pendingCount(widget.session.userId);
      });
    }

    try {
      final foodRes = await widget.sync.refreshFoodLogs(
        widget.session.userId,
        _selectedDateKey,
      );
      final workoutRes =
          await widget.sync.refreshWorkouts(widget.session.userId);
      final planRes = await widget.sync.refreshPlans(widget.session.userId);

      if (!mounted) return;
      _loadDraftOnly();
      setState(() {
        _foodLogs = foodRes.logs;
        _workouts = workoutRes.workouts;
        _plans = planRes.plans;
        _pendingSyncCount = widget.sync.pendingCount(widget.session.userId);
        _syncNotice = foodRes.error ?? workoutRes.error ?? planRes.error;
        _loading = false;
      });
    } on UnauthorizedException {
      // Handled globally by ForgeApiClient.onUnauthorized
    }
  }

  Future<void> _selectDay(DateTime day) async {
    final normalized = WorkoutAnalytics.dateOnly(day);
    setState(() {
      _selectedDate = normalized;
      _weekStart = WorkoutAnalytics.startOfWeekMonday(normalized);
      _foodLogs =
          widget.vault.loadFoodLogs(widget.session.userId, _selectedDateKey);
    });
    try {
      final res = await widget.sync.refreshFoodLogs(
        widget.session.userId,
        _selectedDateKey,
      );
      if (!mounted) return;
      setState(() {
        _foodLogs = res.logs;
        _pendingSyncCount = widget.sync.pendingCount(widget.session.userId);
        _syncNotice = res.error;
      });
    } on UnauthorizedException {
      // Handled globally
    }
  }

  Future<void> _shiftWeek(int deltaWeeks) async {
    final target = _weekStart.add(Duration(days: deltaWeeks * 7));
    await _selectDay(target);
  }

  Future<void> _jumpToCurrentWeek() async {
    await _selectDay(DateTime.now());
  }

  Future<void> _openStartWorkoutOptions() async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Log Workout · $_selectedDateKey',
                style:
                    const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              ListTile(
                key: const Key('home-start-freestyle-btn'),
                leading: const CircleAvatar(
                  backgroundColor: ForgeColors.lime,
                  child: Icon(Icons.play_arrow, color: ForgeColors.onAccent),
                ),
                title: const Text('Start Freestyle Workout',
                    style: TextStyle(fontWeight: FontWeight.w700)),
                subtitle: const Text('Track sets, reps, weight, rest timer & PRs'),
                onTap: () => Navigator.pop(ctx, 'freestyle'),
              ),
              ListTile(
                key: const Key('home-start-from-plan-btn'),
                leading: const CircleAvatar(
                  backgroundColor: ForgeColors.limeSoft,
                  child: Icon(Icons.view_agenda_outlined,
                      color: ForgeColors.charcoal),
                ),
                title: const Text('Workout Plans & Splits',
                    style: TextStyle(fontWeight: FontWeight.w700)),
                subtitle: const Text('Start a Push, Pull, Legs or custom plan'),
                onTap: () => Navigator.pop(ctx, 'plans'),
              ),
              ListTile(
                key: const Key('home-mark-rest-btn'),
                leading: const CircleAvatar(
                  backgroundColor: ForgeColors.surfaceMuted,
                  child: Icon(Icons.hotel_outlined, color: ForgeColors.charcoal),
                ),
                title: const Text('Mark Selected Day as Rest Day',
                    style: TextStyle(fontWeight: FontWeight.w700)),
                subtitle: const Text('Records 0 kcal / recovery status cleanly'),
                onTap: () => Navigator.pop(ctx, 'rest'),
              ),
              ListTile(
                leading: const CircleAvatar(
                  backgroundColor: ForgeColors.surfaceMuted,
                  child: Icon(Icons.emoji_events_outlined,
                      color: ForgeColors.charcoal),
                ),
                title: const Text('History & Personal Records',
                    style: TextStyle(fontWeight: FontWeight.w700)),
                subtitle: const Text('Edit past workouts and track 1RM PRs'),
                onTap: () => Navigator.pop(ctx, 'history'),
              ),
            ],
          ),
        ),
      ),
    );

    if (!mounted || choice == null) return;
    if (choice == 'freestyle') {
      await _launchWorkoutRunner(initialDate: _selectedDateKey);
    } else if (choice == 'plans') {
      await _openPlans();
    } else if (choice == 'rest') {
      await _markSelectedDayAsRest();
    } else if (choice == 'history') {
      await _openHistory();
    }
  }

  Future<void> _launchWorkoutRunner({
    String? initialDate,
    WorkoutSessionRecord? initialWorkout,
    bool isEditingPast = false,
  }) async {
    var seed = initialWorkout;
    if (seed == null && initialDate != null) {
      final cid = widget.sync.generateClientId('workout');
      seed = WorkoutSessionRecord(
        id: cid,
        clientId: cid,
        title: 'Push Day Workout',
        category: WorkoutCategory.push,
        status: WorkoutStatus.inProgress,
        workoutDate: initialDate,
        startedAt: DateTime.now(),
        durationSeconds: 0,
        estimatedCaloriesBurned: 0,
        totalWorkingSets: 0,
        totalVolumeKg: 0,
        exercises: [],
        syncStatus: 'pending',
      );
    }

    await Navigator.push<WorkoutSessionRecord?>(
      context,
      MaterialPageRoute(
        builder: (_) => WorkoutSessionScreen(
          session: widget.session,
          api: widget.api,
          vault: widget.vault,
          sync: widget.sync,
          historicalSessions: _workouts,
          initialWorkout: seed,
          isEditingPast: isEditingPast,
        ),
      ),
    );
    await _loadDashboard();
  }

  Future<void> _markSelectedDayAsRest() async {
    final cid = widget.sync.generateClientId('workout');
    final restSession = WorkoutSessionRecord(
      id: cid,
      clientId: cid,
      title: 'Scheduled Rest Day',
      category: WorkoutCategory.rest,
      status: WorkoutStatus.rest,
      workoutDate: _selectedDateKey,
      startedAt: DateTime.now(),
      completedAt: DateTime.now(),
      durationSeconds: 0,
      estimatedCaloriesBurned: 0,
      totalWorkingSets: 0,
      totalVolumeKg: 0,
      exercises: const [],
      syncStatus: 'pending',
    );
    await widget.sync.saveWorkoutOfflineFirst(
      widget.session.userId,
      restSession,
    );
    await _loadDashboard();
  }

  Future<void> _openPlans() async {
    await Navigator.push<WorkoutSessionRecord?>(
      context,
      MaterialPageRoute(
        builder: (_) => WorkoutPlansScreen(
          session: widget.session,
          api: widget.api,
          vault: widget.vault,
          sync: widget.sync,
          historicalSessions: _workouts,
        ),
      ),
    );
    await _loadDashboard();
  }

  Future<void> _openHistory() async {
    await Navigator.push<void>(
      context,
      MaterialPageRoute(
        builder: (_) => WorkoutHistoryScreen(
          session: widget.session,
          api: widget.api,
          vault: widget.vault,
          sync: widget.sync,
          initialSessions: _workouts,
        ),
      ),
    );
    await _loadDashboard();
  }

  Future<void> _openQuickAddFood() async {
    final itemCtrl = TextEditingController();
    final kcalCtrl = TextEditingController();
    String mealType = 'Breakfast';

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text('Log Food · $_selectedDateKey'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: mealType,
                decoration: const InputDecoration(labelText: 'Meal'),
                items: const [
                  DropdownMenuItem(value: 'Breakfast', child: Text('Breakfast')),
                  DropdownMenuItem(value: 'Lunch', child: Text('Lunch')),
                  DropdownMenuItem(value: 'Dinner', child: Text('Dinner')),
                  DropdownMenuItem(value: 'Snack', child: Text('Snack')),
                ],
                onChanged: (v) {
                  if (v != null) setDialogState(() => mealType = v);
                },
              ),
              const SizedBox(height: 10),
              TextField(
                key: const Key('home-food-name-field'),
                controller: itemCtrl,
                decoration: const InputDecoration(
                  labelText: 'Food item (e.g. Oats & eggs)',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                key: const Key('home-food-kcal-field'),
                controller: kcalCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Calories (kcal)'),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              key: const Key('home-food-save-btn'),
              onPressed: () {
                final kcal = int.tryParse(kcalCtrl.text.trim());
                if (itemCtrl.text.trim().isEmpty || kcal == null || kcal < 0) {
                  return;
                }
                Navigator.pop(ctx, true);
              },
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );

    if (saved == true) {
      final kcal = int.parse(kcalCtrl.text.trim());
      try {
        await widget.sync.logFoodOfflineFirst(
          userId: widget.session.userId,
          loggedDate: _selectedDateKey,
          mealType: mealType,
          itemName: itemCtrl.text.trim(),
          calories: kcal,
        );
        await _loadDashboard();
      } on ApiException catch (e) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.message)),
        );
      }
    }
  }

  Future<void> _deleteFood(Map<String, dynamic> row) async {
    try {
      await widget.sync.deleteFoodOfflineFirst(
        userId: widget.session.userId,
        loggedDate: _selectedDateKey,
        entry: row,
      );
      await _loadDashboard();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.message)),
      );
    }
  }

  String _formattedDateTimeLabel() {
    const weekdays = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ];
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];
    final hour12 = _now.hour % 12 == 0 ? 12 : _now.hour % 12;
    final minPad = _now.minute.toString().padLeft(2, '0');
    final amPm = _now.hour >= 12 ? 'PM' : 'AM';
    return '${weekdays[_now.weekday - 1]}, ${_now.day} ${months[_now.month - 1]} ${_now.year} · $hour12:$minPad $amPm';
  }

  @override
  Widget build(BuildContext context) {
    final firstName = widget.session.userName.trim().split(' ').first;
    final today = WorkoutAnalytics.dateOnly(_now);
    final daySummary = WorkoutAnalytics.computeDaySummary(
      day: _selectedDate,
      today: today,
      allSessions: _workouts,
      plans: _plans,
      dayFoodLogs: _foodLogs,
    );
    final weekly = WorkoutAnalytics.computeWeeklyInsight(
      weekStartMonday: _weekStart,
      today: today,
      allSessions: _workouts,
    );
    final maxBarMinutes = math.max(
      1,
      weekly.dailyMinutes.fold<int>(0, (m, v) => math.max(m, v)),
    );

    return RefreshIndicator(
      onRefresh: _loadDashboard,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(18, 12, 18, 28),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 680),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
              // 1. Header Greeting + Live Clock + Profile Avatar
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'FORGE  FITNESS',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 2.0,
                            color: ForgeColors.textSecondary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Hi, $firstName. 👋',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 28,
                            fontWeight: FontWeight.w800,
                            color: ForgeColors.charcoal,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          _formattedDateTimeLabel(),
                          style: const TextStyle(
                            color: ForgeColors.textSecondary,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    key: const Key('home-progress-btn'),
                    tooltip: 'Progress',
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => ProgressScreen(api: widget.api),
                        ),
                      );
                    },
                    icon: const Icon(Icons.insights_outlined),
                    color: ForgeColors.charcoal,
                  ),
                  const CircleAvatar(
                    radius: 22,
                    backgroundColor: ForgeColors.surfaceMuted,
                    child: Icon(Icons.person, color: ForgeColors.charcoal),
                  ),
                ],
              ),
              const SizedBox(height: 10),

              // 2. Motivational Subtitle + "+ Log workout" CTA
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Expanded(
                    child: Text(
                      weekly.motivationalQuote,
                      style: const TextStyle(
                        fontSize: 12,
                        fontStyle: FontStyle.italic,
                        color: ForgeColors.textSecondary,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                    key: const Key('home-log-workout-btn'),
                    style: FilledButton.styleFrom(
                      backgroundColor: ForgeColors.lime,
                      foregroundColor: ForgeColors.onAccent,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 10,
                      ),
                    ),
                    onPressed: _openStartWorkoutOptions,
                    icon: const Icon(Icons.add, size: 18),
                    label: const Text(
                      'Log workout',
                      style: TextStyle(fontWeight: FontWeight.w800),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),

              // 3. Active Session Draft Recovery Banner (Stage 2 crash/restart protection)
              if (_activeDraft != null)
                Container(
                  key: const Key('home-resume-draft-banner'),
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: ForgeColors.charcoal,
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'In-progress workout: ${_activeDraft!.title}',
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${_activeDraft!.exercises.length} exercise(s) · ${_activeDraft!.totalWorkingSets} working sets completed',
                        style: const TextStyle(
                          color: Colors.white70,
                          fontSize: 12,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        children: [
                          FilledButton(
                            key: const Key('home-resume-draft-btn'),
                            style: FilledButton.styleFrom(
                              backgroundColor: ForgeColors.lime,
                              foregroundColor: ForgeColors.onAccent,
                            ),
                            onPressed: () => _launchWorkoutRunner(
                              initialWorkout: _activeDraft,
                            ),
                            child: const Text(
                              'Resume Workout',
                              style: TextStyle(fontWeight: FontWeight.w800),
                            ),
                          ),
                          TextButton(
                            onPressed: () async {
                              await widget.vault
                                  .clearWorkoutDraft(widget.session.userId);
                              _loadDraftOnly();
                              if (mounted) setState(() {});
                            },
                            child: const Text(
                              'Discard',
                              style: TextStyle(color: Colors.white70),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),

              // 4. Offline Vault / Pending Sync Indicator
              if (_pendingSyncCount > 0 || _syncNotice != null) ...[
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: _pendingSyncCount > 0
                        ? ForgeColors.limeSoft
                        : ForgeColors.surfaceMuted,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        _pendingSyncCount > 0
                            ? Icons.cloud_upload_outlined
                            : Icons.cloud_off,
                        size: 16,
                        color: ForgeColors.charcoal,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _pendingSyncCount > 0
                              ? 'Offline vault active: $_pendingSyncCount change(s) queued for sync.'
                              : 'Offline mode: showing encrypted local data.',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: _loadDashboard,
                        child: const Text('Sync'),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
              ],

              // 5. "Your week" Header + Week Range + Historical Nav + Week XX badge
              SizedBox(
                width: double.infinity,
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Your week',
                          style: TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w800,
                            color: ForgeColors.charcoal,
                          ),
                        ),
                        Text(
                          weekly.rangeLabel,
                          style: const TextStyle(
                            fontSize: 12,
                            color: ForgeColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          key: const Key('home-prev-week-btn'),
                          tooltip: 'Previous week',
                          visualDensity: VisualDensity.compact,
                          onPressed: () => _shiftWeek(-1),
                          icon: const Icon(Icons.chevron_left),
                        ),
                        InkWell(
                          borderRadius: BorderRadius.circular(14),
                          onTap: _jumpToCurrentWeek,
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 5,
                            ),
                            decoration: BoxDecoration(
                              color: ForgeColors.surfaceMuted,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Text(
                              'Week ${weekly.weekNumber}',
                              key: const Key('home-week-badge'),
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ),
                        IconButton(
                          key: const Key('home-next-week-btn'),
                          tooltip: 'Next week',
                          visualDensity: VisualDensity.compact,
                          onPressed: () => _shiftWeek(1),
                          icon: const Icon(Icons.chevron_right),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),

              // 6. Approved Unified Calendar + Selected Day KPIs + Food Log Card
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // 7-day calendar strip (M..S)
                      Row(
                        children: List.generate(7, (idx) {
                          final day = _weekStart.add(Duration(days: idx));
                          final summary = WorkoutAnalytics.computeDaySummary(
                            day: day,
                            today: today,
                            allSessions: _workouts,
                            plans: _plans,
                            dayFoodLogs: const [],
                          );
                          final isSelected =
                              summary.dateKey == _selectedDateKey;
                          const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
                          final isCompleted =
                              summary.visualState == DayVisualState.completed;
                          final isRest =
                              summary.visualState == DayVisualState.rest;
                          final isFuture =
                              summary.visualState == DayVisualState.future;

                          final Color circleFill;
                          final Widget circleChild;
                          if (isCompleted) {
                            circleFill = ForgeColors.charcoal;
                            circleChild = const Icon(
                              Icons.check,
                              size: 16,
                              color: Colors.white,
                            );
                          } else if (isSelected) {
                            circleFill = ForgeColors.lime;
                            circleChild = Text(
                              letters[idx],
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                color: ForgeColors.onAccent,
                              ),
                            );
                          } else if (isRest) {
                            circleFill = ForgeColors.surfaceMuted;
                            circleChild = const Text(
                              'R',
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 12,
                                color: ForgeColors.textSecondary,
                              ),
                            );
                          } else {
                            circleFill = ForgeColors.surfaceMuted;
                            circleChild = Text(
                              letters[idx],
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: isFuture
                                    ? ForgeColors.textSecondary.withAlpha(150)
                                    : ForgeColors.charcoal,
                              ),
                            );
                          }

                          return Expanded(
                            child: InkWell(
                              key: Key('calendar-day-${summary.dateKey}'),
                              borderRadius: BorderRadius.circular(14),
                              onTap: () => _selectDay(day),
                              child: Padding(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 2),
                                child: Column(
                                  children: [
                                    Container(
                                      width: 34,
                                      height: 34,
                                      decoration: BoxDecoration(
                                        color: circleFill,
                                        shape: BoxShape.circle,
                                        border: isSelected
                                            ? Border.all(
                                                color: ForgeColors.lime,
                                                width: 2.5,
                                              )
                                            : null,
                                      ),
                                      alignment: Alignment.center,
                                      child: circleChild,
                                    ),
                                    const SizedBox(height: 5),
                                    Text(
                                      letters[idx],
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: isSelected
                                            ? FontWeight.w800
                                            : FontWeight.w500,
                                        color: isSelected
                                            ? ForgeColors.charcoal
                                            : ForgeColors.textSecondary,
                                      ),
                                    ),
                                    Text(
                                      '${day.day}',
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: isSelected
                                            ? FontWeight.w800
                                            : FontWeight.w500,
                                        color: isSelected
                                            ? ForgeColors.charcoal
                                            : ForgeColors.textSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        }),
                      ),
                      const Divider(height: 22),

                      // Selected day category + completion badge
                      SizedBox(
                        width: double.infinity,
                        child: Wrap(
                          alignment: WrapAlignment.spaceBetween,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: 8,
                          runSpacing: 6,
                          children: [
                            Text(
                              daySummary.headerLabel,
                              key: const Key('home-selected-day-header'),
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
                                letterSpacing: 0.4,
                              ),
                            ),
                            InkWell(
                              borderRadius: BorderRadius.circular(14),
                              onTap: () {
                                if (daySummary.sessions.isNotEmpty) {
                                  _launchWorkoutRunner(
                                    initialWorkout: daySummary.sessions.first,
                                    isEditingPast: true,
                                  );
                                } else {
                                  _openStartWorkoutOptions();
                                }
                              },
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 5,
                                ),
                                decoration: BoxDecoration(
                                  color: daySummary.visualState ==
                                          DayVisualState.completed
                                      ? ForgeColors.limeSoft
                                      : ForgeColors.surfaceMuted,
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    if (daySummary.visualState ==
                                        DayVisualState.completed) ...[
                                      const Icon(
                                        Icons.check_circle,
                                        size: 14,
                                        color: ForgeColors.success,
                                      ),
                                      const SizedBox(width: 4),
                                    ],
                                    Text(
                                      daySummary.statusLabel,
                                      key: const Key('home-selected-day-status'),
                                      style: const TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),

                      // 4 Real KPI Metrics Row
                      Row(
                        children: [
                          _KpiColumn(
                            icon: Icons.fitness_center,
                            value: '${daySummary.totalSets}',
                            label: 'Sets',
                            valueKey: const Key('home-kpi-sets'),
                          ),
                          _KpiColumn(
                            icon: Icons.local_fire_department_outlined,
                            value: '${daySummary.caloriesBurned}',
                            label: 'kcal Burned',
                            valueKey: const Key('home-kpi-burned'),
                          ),
                          _KpiColumn(
                            icon: Icons.restaurant,
                            value: '${daySummary.caloriesEaten}',
                            label: 'kcal Eaten',
                            valueKey: const Key('home-kpi-eaten'),
                          ),
                          _KpiColumn(
                            icon: Icons.timer_outlined,
                            value: '${daySummary.durationMinutes} min',
                            label: 'Duration',
                            valueKey: const Key('home-kpi-duration'),
                          ),
                        ],
                      ),
                      const Divider(height: 24),

                      // Food log section inside unified card
                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text(
                                  'Food log',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 16,
                                  ),
                                ),
                                Text(
                                  '${daySummary.caloriesEaten} kcal logged on $_selectedDateKey',
                                  key: const Key('home-total-kcal-label'),
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: ForgeColors.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          IconButton.filled(
                            key: const Key('home-add-food-btn'),
                            style: IconButton.styleFrom(
                              backgroundColor: ForgeColors.surfaceMuted,
                              foregroundColor: ForgeColors.charcoal,
                            ),
                            tooltip: 'Add food',
                            onPressed: _openQuickAddFood,
                            icon: const Icon(Icons.add),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      if (_loading)
                        const Center(
                          child: Padding(
                            padding: EdgeInsets.all(10),
                            child: CircularProgressIndicator(),
                          ),
                        )
                      else if (_foodLogs.isEmpty)
                        const Padding(
                          padding: EdgeInsets.symmetric(vertical: 6),
                          child: Text(
                            'No meals logged for this date. Tap + to add one offline or online.',
                            style: TextStyle(
                              fontSize: 12,
                              color: ForgeColors.textSecondary,
                            ),
                          ),
                        )
                      else
                        ..._foodLogs.map(
                          (f) => ListTile(
                            dense: true,
                            contentPadding: EdgeInsets.zero,
                            leading: CircleAvatar(
                              radius: 16,
                              backgroundColor: ForgeColors.surfaceMuted,
                              child: Text(
                                f['mealType'] == 'Breakfast'
                                    ? 'B'
                                    : f['mealType'] == 'Lunch'
                                        ? 'L'
                                        : f['mealType'] == 'Dinner'
                                            ? 'D'
                                            : 'S',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 12,
                                  color: ForgeColors.charcoal,
                                ),
                              ),
                            ),
                            title: Text(
                              '${f['mealType']} · ${f['itemName']}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            subtitle: Text(
                              '${f['calories']} kcal · ${f['syncStatus'] == 'pending' ? 'Pending sync' : 'Synced'}',
                              style: const TextStyle(fontSize: 11),
                            ),
                            trailing: IconButton(
                              icon: const Icon(Icons.delete_outline, size: 19),
                              tooltip: 'Delete food log',
                              onPressed: () => _deleteFood(f),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),

              // 7. Weekly Insight Card (real computed comparisons + 7 lime bars)
              Card(
                key: const Key('home-weekly-insight-card'),
                child: InkWell(
                  borderRadius: BorderRadius.circular(20),
                  onTap: _openHistory,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Row(
                              children: [
                                Icon(Icons.bar_chart,
                                    size: 16, color: ForgeColors.textSecondary),
                                SizedBox(width: 6),
                                Text(
                                  'Weekly insight',
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w700,
                                    color: ForgeColors.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                            const Icon(Icons.chevron_right,
                                color: ForgeColors.textSecondary),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          weekly.headline,
                          style: const TextStyle(
                            fontSize: 19,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          weekly.comparisonSummary,
                          style: const TextStyle(
                            fontSize: 12,
                            color: ForgeColors.textSecondary,
                            height: 1.35,
                          ),
                        ),
                        const SizedBox(height: 14),
                        SizedBox(
                          height: 82,
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: List.generate(7, (idx) {
                              const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
                              final mins = weekly.dailyMinutes[idx];
                              final barHeight = mins > 0
                                  ? math.max(12.0, (mins / maxBarMinutes) * 42.0)
                                  : 4.0;
                              return Expanded(
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.end,
                                  children: [
                                    Text(
                                      mins > 0 ? '${mins}m' : '—',
                                      style: const TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Container(
                                      width: 28,
                                      height: barHeight,
                                      decoration: BoxDecoration(
                                        borderRadius: BorderRadius.circular(8),
                                        gradient: mins > 0
                                            ? const LinearGradient(
                                                begin: Alignment.topCenter,
                                                end: Alignment.bottomCenter,
                                                colors: [
                                                  ForgeColors.lime,
                                                  ForgeColors.limeSoft,
                                                ],
                                              )
                                            : null,
                                        color: mins == 0
                                            ? ForgeColors.surfaceMuted
                                            : null,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      letters[idx],
                                      style: const TextStyle(
                                        fontSize: 11,
                                        color: ForgeColors.textSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                              );
                            }),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 10),

              // Quick access to Workout Plans and History & PRs
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      key: const Key('home-open-plans-btn'),
                      onPressed: _openPlans,
                      icon: const Icon(Icons.view_agenda_outlined, size: 18),
                      label: const Text('Workout Plans'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton.icon(
                      key: const Key('home-open-history-btn'),
                      onPressed: _openHistory,
                      icon: const Icon(Icons.emoji_events_outlined, size: 18),
                      label: const Text('History & PRs'),
                    ),
                  ),
                ],
              ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _KpiColumn extends StatelessWidget {
  const _KpiColumn({
    required this.icon,
    required this.value,
    required this.label,
    required this.valueKey,
  });

  final IconData icon;
  final String value;
  final String label;
  final Key valueKey;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: ForgeColors.charcoal),
          const SizedBox(height: 4),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              key: valueKey,
              style: const TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w800,
                color: ForgeColors.charcoal,
              ),
            ),
          ),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 11,
              color: ForgeColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}
