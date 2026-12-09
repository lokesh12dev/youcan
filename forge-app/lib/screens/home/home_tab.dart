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
import '../settings/member_appointment_actions.dart';
import '../settings/member_portal_screen.dart';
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
  int _waterMl = 0;
  List<Map<String, dynamic>> _waterItems = const [];
  bool _waterHasPending = false;
  bool _waterBusy = false;
  bool _appointmentLoading = true;
  bool _appointmentResponding = false;
  bool _appointmentUnavailable = false;
  bool _membershipLinked = false;
  Map<String, dynamic>? _nextAppointment;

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
    _clockTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      final now = DateTime.now();
      if (_activeDraft != null || now.minute != _now.minute) {
        setState(() => _now = now);
      }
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
    final appointment = _loadAppointment();
    setState(() => _loading = true);
    _loadDraftOnly();

    // Paint cached encrypted data immediately before network sync completes.
    final cachedFood =
        widget.vault.loadFoodLogs(widget.session.userId, _selectedDateKey);
    final cachedWorkouts =
        widget.sync.loadCachedWorkouts(widget.session.userId);
    final cachedPlans = widget.sync.loadCachedPlans(widget.session.userId);
    final cachedWater =
        widget.vault.loadHydrationMl(widget.session.userId, _selectedDateKey);
    final cachedWaterItems = widget.vault.loadJsonList(
      'water_${widget.session.userId}_$_selectedDateKey',
    );
    final pendingWater = widget.sync.pendingWaterMl(
      widget.session.userId,
      _selectedDateKey,
    );

    if (mounted) {
      setState(() {
        _foodLogs = cachedFood;
        _workouts = cachedWorkouts;
        _plans = cachedPlans;
        _waterMl = cachedWater;
        _waterItems = cachedWaterItems;
        _waterHasPending = pendingWater > 0;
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
      final waterRes = await widget.sync.refreshHydration(
        userId: widget.session.userId,
        loggedDate: _selectedDateKey,
      );

      if (!mounted) return;
      _loadDraftOnly();
      setState(() {
        _foodLogs = foodRes.logs;
        _workouts = workoutRes.workouts;
        _plans = planRes.plans;
        _waterMl = waterRes.totalMl;
        _waterItems = waterRes.items;
        _waterHasPending = waterRes.hasPending;
        _pendingSyncCount = widget.sync.pendingCount(widget.session.userId);
        _syncNotice =
            foodRes.error ?? workoutRes.error ?? planRes.error ?? waterRes.error;
        _loading = false;
      });
    } on UnauthorizedException {
      // Handled globally by ForgeApiClient.onUnauthorized
    } finally {
      await appointment;
    }
  }

  Future<void> _loadAppointment() async {
    setState(() => _appointmentLoading = true);
    try {
      final data = await widget.api.fetchNextMemberAppointment();
      if (!mounted) return;
      setState(() {
        _membershipLinked = data['linked'] == true;
        _nextAppointment = data['appointment'] as Map<String, dynamic>?;
        _appointmentUnavailable = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _nextAppointment = null;
        _appointmentUnavailable = true;
      });
    } finally {
      if (mounted) setState(() => _appointmentLoading = false);
    }
  }

  Future<void> _respondToNextAppointment({required bool confirm}) async {
    final appointment = _nextAppointment;
    if (appointment == null || _appointmentResponding) return;
    setState(() => _appointmentResponding = true);
    final changed = await respondToMemberAppointmentWithFeedback(
      context: context,
      api: widget.api,
      appointment: appointment,
      confirm: confirm,
    );
    if (!mounted) return;
    setState(() => _appointmentResponding = false);
    if (changed) await _loadAppointment();
  }

  Widget _appointmentCard(BuildContext context) {
    if (!_appointmentLoading && !_appointmentUnavailable && !_membershipLinked) {
      return const SizedBox.shrink();
    }
    final appointment = _nextAppointment;
    final start = DateTime.tryParse('${appointment?['scheduledStartAt']}')?.toLocal();
    final end = DateTime.tryParse('${appointment?['scheduledEndAt']}')?.toLocal();
    final locale = MaterialLocalizations.of(context);
    final time = start == null
        ? null
        : '${locale.formatMediumDate(start)} · '
            '${locale.formatTimeOfDay(TimeOfDay.fromDateTime(start))}';
    final details = switch ((_appointmentLoading, _appointmentUnavailable, time)) {
      (true, _, _) => 'Checking your appointments…',
      (_, true, _) => 'Appointments could not be loaded.',
      (_, _, String time) when end != null && end.isAfter(_now) =>
        '$time\n${appointment?['trainerName']} · ${appointment?['branchName']}',
      _ => 'No upcoming personal training appointments.',
    };

    return Card(
      key: const Key('home-next-appointment'),
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Next personal training appointment',
              style: TextStyle(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(details),
            if (_membershipLinked &&
                !_appointmentLoading &&
                appointment != null &&
                memberAppointmentActionable(appointment)) ...[
              const SizedBox(height: 8),
              Row(
                children: [
                  if (appointment['status'] == 'SCHEDULED')
                    Expanded(
                      child: OutlinedButton(
                        key: const Key('home-appointment-confirm-btn'),
                        onPressed: _appointmentResponding
                            ? null
                            : () => _respondToNextAppointment(
                                confirm: true,
                              ),
                        child: const Text('Confirm'),
                      ),
                    ),
                  if (appointment['status'] == 'SCHEDULED')
                    const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton(
                      key: const Key('home-appointment-cancel-btn'),
                      onPressed: _appointmentResponding
                          ? null
                          : () => _respondToNextAppointment(confirm: false),
                      child: const Text('Cancel'),
                    ),
                  ),
                ],
              ),
            ],
            if (_appointmentUnavailable && !_appointmentLoading)
              TextButton(onPressed: _loadAppointment, child: const Text('Retry appointments'))
            else if (_membershipLinked && !_appointmentLoading)
              TextButton(
                onPressed: () async {
                  await Navigator.of(context).push<void>(
                    MaterialPageRoute(
                      builder: (_) => MemberPortalScreen(
                        api: widget.api,
                        vault: widget.vault,
                        userId: widget.session.userId,
                      ),
                    ),
                  );
                  if (mounted) await _loadAppointment();
                },
                child: const Text('Open gym membership portal'),
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _selectDay(DateTime day) async {
    final normalized = WorkoutAnalytics.dateOnly(day);
    setState(() {
      _selectedDate = normalized;
      _weekStart = WorkoutAnalytics.startOfWeekMonday(normalized);
      _foodLogs =
          widget.vault.loadFoodLogs(widget.session.userId, _selectedDateKey);
      _waterMl =
          widget.vault.loadHydrationMl(widget.session.userId, _selectedDateKey);
      _waterItems = widget.vault.loadJsonList(
        'water_${widget.session.userId}_$_selectedDateKey',
      );
      _waterHasPending =
          widget.sync.pendingWaterMl(
            widget.session.userId,
            _selectedDateKey,
          ) >
          0;
    });
    try {
      final res = await widget.sync.refreshFoodLogs(
        widget.session.userId,
        _selectedDateKey,
      );
      final waterRes = await widget.sync.refreshHydration(
        userId: widget.session.userId,
        loggedDate: _selectedDateKey,
      );
      if (!mounted) return;
      setState(() {
        _foodLogs = res.logs;
        _waterMl = waterRes.totalMl;
        _waterItems = waterRes.items;
        _waterHasPending = waterRes.hasPending;
        _pendingSyncCount = widget.sync.pendingCount(widget.session.userId);
        _syncNotice = res.error ?? waterRes.error;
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

  Future<void> _logWater(int amountMl) async {
    if (_waterBusy) return;
    setState(() => _waterBusy = true);
    try {
      final total = await widget.sync.addWaterOfflineFirst(
        userId: widget.session.userId,
        loggedDate: _selectedDateKey,
        amountMl: amountMl,
      );
      if (!mounted) return;
      setState(() {
        _waterMl = total;
        _waterItems = widget.vault.loadJsonList(
          'water_${widget.session.userId}_$_selectedDateKey',
        );
        _waterHasPending =
            widget.sync.pendingWaterMl(
              widget.session.userId,
              _selectedDateKey,
            ) >
            0;
        _pendingSyncCount = widget.sync.pendingCount(widget.session.userId);
        _waterBusy = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _waterBusy = false);
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  Future<void> _undoWater() async {
    if (_waterBusy || _waterHasPending || _waterItems.isEmpty) return;
    final last = _waterItems.last;
    final id = last['id']?.toString();
    final amount = (last['amountMl'] as num?)?.toInt() ?? 0;
    if (id == null || id.isEmpty || amount <= 0) return;
    setState(() => _waterBusy = true);
    try {
      await widget.api.deleteNutritionWater(id);
    } on ApiException catch (e) {
      // A 404 means the authorized entry is already gone; settle it locally.
      if (e.statusCode != 404) {
        if (!mounted) return;
        setState(() => _waterBusy = false);
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(e.message)));
        return;
      }
    }
    if (!mounted) return;
    final nextItems = _waterItems
        .where((row) => row['id']?.toString() != id)
        .toList(growable: false);
    final nextTotal = math.max(0, _waterMl - amount);
    setState(() {
      _waterItems = nextItems;
      _waterMl = nextTotal;
      _waterBusy = false;
    });
    await widget.vault.saveJsonList(
      'water_${widget.session.userId}_$_selectedDateKey',
      nextItems,
    );
    await widget.vault.saveHydrationMl(
      widget.session.userId,
      _selectedDateKey,
      nextTotal,
    );
  }

  String _formatElapsedClock(DateTime startedAt) {
    final secs = math.max(0, _now.difference(startedAt).inSeconds);
    final h = secs ~/ 3600;
    final m = (secs % 3600) ~/ 60;
    final s = secs % 60;
    if (h > 0) {
      return '${h.toString().padLeft(2, '0')}:${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
    }
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  }

  WorkoutPlanRecord? _scheduledPlanForSelectedDay() {
    final weekday = _selectedDate.weekday;
    for (final p in _plans) {
      if (p.scheduledWeekdays.contains(weekday)) return p;
    }
    return _plans.isNotEmpty ? _plans.first : null;
  }

  Future<void> _startScheduledPlan(WorkoutPlanRecord plan) async {
    await _launchWorkoutRunner(initialWorkout: plan.startSession(
      clientId: widget.sync.generateClientId('workout'),
      date: _selectedDateKey,
      history: _workouts,
    ));
  }

  Future<void> _openStartWorkoutOptions() async {
    final cs = Theme.of(context).colorScheme;
    final choice = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: cs.surface,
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
                  backgroundColor: ForgeColors.crimsonDeep,
                  child: Icon(Icons.play_arrow, color: ForgeColors.onAccent),
                ),
                title: const Text('Start Freestyle Workout',
                    style: TextStyle(fontWeight: FontWeight.w700)),
                subtitle: const Text('Track sets, reps, weight, rest timer & PRs'),
                onTap: () => Navigator.pop(ctx, 'freestyle'),
              ),
              ListTile(
                key: const Key('home-start-from-plan-btn'),
                leading: CircleAvatar(
                  backgroundColor: ForgeColors.crimsonDeep.withValues(alpha: 0.16),
                  child: const Icon(Icons.view_agenda_outlined,
                      color: ForgeColors.crimson),
                ),
                title: const Text('Workout Plans & Splits',
                    style: TextStyle(fontWeight: FontWeight.w700)),
                subtitle: const Text('Start a Push, Pull, Legs or custom plan'),
                onTap: () => Navigator.pop(ctx, 'plans'),
              ),
              ListTile(
                key: const Key('home-mark-rest-btn'),
                leading: CircleAvatar(
                  backgroundColor: cs.surfaceContainerHighest,
                  child: Icon(Icons.hotel_outlined, color: cs.onSurface),
                ),
                title: const Text('Mark Selected Day as Rest Day',
                    style: TextStyle(fontWeight: FontWeight.w700)),
                subtitle: const Text('Records 0 kcal / recovery status cleanly'),
                onTap: () => Navigator.pop(ctx, 'rest'),
              ),
              ListTile(
                leading: CircleAvatar(
                  backgroundColor: cs.surfaceContainerHighest,
                  child: Icon(Icons.emoji_events_outlined,
                      color: cs.onSurface),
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
    final active = widget.vault.loadWorkoutDraft(widget.session.userId);
    if (!isEditingPast && active != null) {
      seed = WorkoutSessionRecord.fromJson(active);
    }
    if (seed == null && initialDate != null) {
      final cid = widget.sync.generateClientId('workout');
      seed = WorkoutSessionRecord(
        id: cid,
        clientId: cid,
        title: 'Freestyle workout',
        category: WorkoutCategory.fullBody,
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

  Future<void> _openQuickAddFood({Map<String, dynamic>? existing}) async {
    final isEdit = existing != null;
    final itemCtrl = TextEditingController(
      text: existing?['itemName']?.toString() ?? '',
    );
    final kcalCtrl = TextEditingController(
      text: existing != null ? '${existing['calories'] ?? 0}' : '',
    );
    const validMeals = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
    final existingMeal = existing?['mealType']?.toString() ?? 'Breakfast';
    var mealType = validMeals.contains(existingMeal) ? existingMeal : 'Breakfast';
    bool? saved;
    try {
      saved = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDialogState) => AlertDialog(
            title: Text(
              isEdit ? 'Edit Food · $_selectedDateKey' : 'Log Food · $_selectedDateKey',
            ),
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
          if (isEdit) {
            await widget.sync.updateFoodOfflineFirst(
              userId: widget.session.userId,
              loggedDate: _selectedDateKey,
              existingEntry: existing,
              mealType: mealType,
              itemName: itemCtrl.text.trim(),
              calories: kcal,
              proteinGrams: (existing['proteinGrams'] as num?)?.toInt() ?? 0,
              carbsGrams: (existing['carbsGrams'] as num?)?.toInt() ?? 0,
              fatsGrams: (existing['fatsGrams'] as num?)?.toInt() ?? 0,
            );
          } else {
            await widget.sync.logFoodOfflineFirst(
              userId: widget.session.userId,
              loggedDate: _selectedDateKey,
              mealType: mealType,
              itemName: itemCtrl.text.trim(),
              calories: kcal,
            );
          }
          await _loadDashboard();
        } on ApiException catch (e) {
          if (!mounted) return;
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(e.message)),
          );
        }
      }
    } finally {
      itemCtrl.dispose();
      kcalCtrl.dispose();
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
    final cs = Theme.of(context).colorScheme;
    final scheduledPlan = _scheduledPlanForSelectedDay();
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
                        Text(
                          'YOUCAN',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 2.0,
                            color: cs.onSurfaceVariant,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Hi, $firstName.',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 28,
                            fontWeight: FontWeight.w800,
                            color: cs.onSurface,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          _formattedDateTimeLabel(),
                          style: TextStyle(
                            color: cs.onSurfaceVariant,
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
                          builder: (_) => ProgressScreen(
                            api: widget.api,
                            session: widget.session,
                            vault: widget.vault,
                            sync: widget.sync,
                          ),
                        ),
                      );
                    },
                    icon: const Icon(Icons.insights_outlined),
                    color: cs.onSurface,
                  ),
                  CircleAvatar(
                    radius: 22,
                    backgroundColor: cs.surfaceContainerHighest,
                    child: Icon(Icons.person, color: cs.onSurface),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                weekly.motivationalQuote,
                style: TextStyle(
                  fontSize: 12,
                  fontStyle: FontStyle.italic,
                  color: cs.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 12),

              // 2. Unified Single Dynamic Hero Workout Card
              if (_activeDraft != null)
                Container(
                  key: const Key('home-resume-draft-banner'),
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [
                        ForgeColors.crimsonDeep.withValues(alpha: 0.42),
                        cs.surface,
                      ],
                    ),
                    border: Border.all(
                      color: ForgeColors.crimson.withValues(alpha: 0.55),
                    ),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Flexible(
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: ForgeColors.crimsonDeep,
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                'ACTIVE SESSION · ${_formatElapsedClock(_activeDraft!.startedAt)}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: ForgeColors.onAccent,
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: 0.6,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          TextButton(
                            onPressed: () async {
                              await widget.vault
                                  .clearWorkoutDraft(widget.session.userId);
                              _loadDraftOnly();
                              if (mounted) setState(() {});
                            },
                            child: Text(
                              'Discard',
                              style: TextStyle(color: cs.onSurfaceVariant),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'In-progress workout: ${_activeDraft!.title}',
                        style: TextStyle(
                          color: cs.onSurface,
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${_activeDraft!.exercises.length} exercise(s) · ${_activeDraft!.totalWorkingSets} working sets completed',
                        style: TextStyle(
                          color: cs.onSurfaceVariant,
                          fontSize: 12,
                        ),
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          FilledButton.icon(
                            key: const Key('home-resume-draft-btn'),
                            style: FilledButton.styleFrom(
                              backgroundColor: ForgeColors.crimsonDeep,
                              foregroundColor: ForgeColors.onAccent,
                            ),
                            onPressed: () => _launchWorkoutRunner(
                              initialWorkout: _activeDraft,
                            ),
                            icon: const Icon(Icons.play_arrow, size: 18),
                            label: const Text(
                              'Resume Workout',
                              style: TextStyle(fontWeight: FontWeight.w800),
                            ),
                          ),
                          OutlinedButton(
                            key: const Key('home-log-workout-btn'),
                            onPressed: _openStartWorkoutOptions,
                            child: const Text('Log workout'),
                          ),
                        ],
                      ),
                    ],
                  ),
                )
              else
                Container(
                  key: const Key('home-hero-workout-card'),
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [
                        ForgeColors.crimsonDeep.withValues(alpha: 0.25),
                        cs.surface,
                      ],
                    ),
                    border: Border.all(
                      color: cs.outline.withValues(alpha: 0.4),
                    ),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Text(
                            scheduledPlan != null
                                ? 'TODAY\'S SCHEDULED SESSION'
                                : 'READY TO TRAIN',
                            style: const TextStyle(
                              color: ForgeColors.crimson,
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 1.0,
                            ),
                          ),
                          const Spacer(),
                          IconButton(
                            tooltip: 'More workout options',
                            visualDensity: VisualDensity.compact,
                            onPressed: _openStartWorkoutOptions,
                            icon: Icon(Icons.more_horiz, color: cs.onSurfaceVariant),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        scheduledPlan != null
                            ? scheduledPlan.name
                            : 'Start your session on $_selectedDateKey',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: cs.onSurface,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        scheduledPlan != null
                            ? '${scheduledPlan.exercises.length} exercise(s) · ${WorkoutCategory.fromApi(scheduledPlan.splitType).label}'
                            : 'Choose freestyle logging, a saved split, or mark rest day.',
                        style: TextStyle(
                          fontSize: 12,
                          color: cs.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          if (scheduledPlan != null)
                            FilledButton.icon(
                              key: const Key('home-start-scheduled-btn'),
                              style: FilledButton.styleFrom(
                                backgroundColor: ForgeColors.crimsonDeep,
                                foregroundColor: ForgeColors.onAccent,
                              ),
                              onPressed: () =>
                                  _startScheduledPlan(scheduledPlan),
                              icon: const Icon(Icons.play_arrow, size: 18),
                              label: const Text(
                                'Start Plan',
                                style: TextStyle(fontWeight: FontWeight.w800),
                              ),
                            ),
                          FilledButton.icon(
                            key: const Key('home-log-workout-btn'),
                            style: FilledButton.styleFrom(
                              backgroundColor: scheduledPlan == null
                                  ? ForgeColors.crimsonDeep
                                  : cs.surfaceContainerHighest,
                              foregroundColor: scheduledPlan == null
                                  ? ForgeColors.onAccent
                                  : cs.onSurface,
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
                    ],
                  ),
                ),

              // 3. Offline Vault / Pending Sync Indicator
              if (_pendingSyncCount > 0 || _syncNotice != null) ...[
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: _pendingSyncCount > 0
                        ? ForgeColors.crimsonDeep.withValues(alpha: 0.16)
                        : cs.surfaceContainerHighest,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        _pendingSyncCount > 0
                            ? Icons.cloud_upload_outlined
                            : Icons.cloud_off,
                        size: 16,
                        color: cs.onSurface,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _pendingSyncCount > 0
                              ? 'Offline vault active: $_pendingSyncCount change(s) queued for sync.'
                              : 'Offline mode: showing encrypted local data.',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: cs.onSurface,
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
                        Text(
                          'Your week',
                          style: TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w800,
                            color: cs.onSurface,
                          ),
                        ),
                        Text(
                          weekly.rangeLabel,
                          style: TextStyle(
                            fontSize: 12,
                            color: cs.onSurfaceVariant,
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
                              color: cs.surfaceContainerHighest,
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
                            circleFill = ForgeColors.crimsonDeep;
                            circleChild = const Icon(
                              Icons.check,
                              size: 16,
                              color: Colors.white,
                            );
                          } else if (isSelected) {
                            circleFill = ForgeColors.crimson;
                            circleChild = Text(
                              letters[idx],
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                color: ForgeColors.onAccent,
                              ),
                            );
                          } else if (isRest) {
                            circleFill = cs.surfaceContainerHighest;
                            circleChild = Text(
                              'R',
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 12,
                                color: cs.onSurfaceVariant,
                              ),
                            );
                          } else {
                            circleFill = cs.surfaceContainerHighest;
                            circleChild = Text(
                              letters[idx],
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: isFuture
                                    ? cs.onSurfaceVariant.withValues(alpha: 0.55)
                                    : cs.onSurface,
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
                                                color: ForgeColors.crimson,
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
                                            ? cs.onSurface
                                            : cs.onSurfaceVariant,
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
                                            ? cs.onSurface
                                            : cs.onSurfaceVariant,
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
                                      ? ForgeColors.crimsonDeep.withValues(alpha: 0.16)
                                      : cs.surfaceContainerHighest,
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
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: cs.onSurfaceVariant,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          IconButton.filled(
                            key: const Key('home-add-food-btn'),
                            style: IconButton.styleFrom(
                              backgroundColor: cs.surfaceContainerHighest,
                              foregroundColor: cs.onSurface,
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
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 6),
                          child: Text(
                            'No meals logged for this date. Tap + to add one offline or online.',
                            style: TextStyle(
                              fontSize: 12,
                              color: cs.onSurfaceVariant,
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
                              backgroundColor: cs.surfaceContainerHighest,
                              child: Text(
                                f['mealType'] == 'Breakfast'
                                    ? 'B'
                                    : f['mealType'] == 'Lunch'
                                        ? 'L'
                                        : f['mealType'] == 'Dinner'
                                            ? 'D'
                                            : 'S',
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 12,
                                  color: cs.onSurface,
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
                            onTap: () => _openQuickAddFood(existing: f),
                            trailing: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                IconButton(
                                  icon: const Icon(Icons.edit_outlined, size: 18),
                                  tooltip: 'Edit food log',
                                  onPressed: () => _openQuickAddFood(existing: f),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.delete_outline, size: 19),
                                  tooltip: 'Delete food log',
                                  onPressed: () => _deleteFood(f),
                                ),
                              ],
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),

               _appointmentCard(context),
               // 7. Hydration Tracker Card (server-synced per date & user)
              Card(
                key: const Key('home-hydration-card'),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(
                            Icons.water_drop_outlined,
                            size: 18,
                            color: ForgeColors.crimson,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Hydration · $_selectedDateKey',
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 15,
                              ),
                            ),
                          ),
                          Text(
                            '$_waterMl / 2500 ml',
                            key: const Key('home-water-value'),
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 13,
                              color: ForgeColors.crimson,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(999),
                        child: LinearProgressIndicator(
                          value: (_waterMl / 2500).clamp(0.0, 1.0),
                          minHeight: 7,
                          backgroundColor: cs.surfaceContainerHighest,
                          valueColor: const AlwaysStoppedAnimation<Color>(
                            ForgeColors.crimson,
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          OutlinedButton.icon(
                            key: const Key('home-water-add-250'),
                            onPressed: _waterBusy ? null : () => _logWater(250),
                            icon: const Icon(Icons.add, size: 16),
                            label: const Text('+250 ml'),
                          ),
                          OutlinedButton.icon(
                            key: const Key('home-water-add-500'),
                            onPressed: _waterBusy ? null : () => _logWater(500),
                            icon: const Icon(Icons.local_drink_outlined, size: 16),
                            label: const Text('+500 ml'),
                          ),
                          if (_waterItems.isNotEmpty || _waterHasPending)
                            TextButton(
                              key: const Key('home-water-undo'),
                              onPressed:
                                  (_waterBusy ||
                                      _waterHasPending ||
                                      _waterItems.isEmpty)
                                  ? null
                                  : _undoWater,
                              child: const Text('Undo last'),
                            ),
                        ],
                      ),
                      if (_waterHasPending) ...[
                        const SizedBox(height: 6),
                        Text(
                          'Waiting to sync · ${widget.sync.pendingWaterMl(widget.session.userId, _selectedDateKey)} ml pending',
                          key: const Key('home-water-pending'),
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: cs.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),

              // 8. Weekly Insight Card (real computed comparisons + crimson bars)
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
                                                  ForgeColors.crimson,
                                                  ForgeColors.crimsonDeep,
                                                ],
                                              )
                                            : null,
                                        color: mins == 0
                                            ? cs.surfaceContainerHighest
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
    final cs = Theme.of(context).colorScheme;
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: cs.onSurface),
          const SizedBox(height: 4),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              key: valueKey,
              style: TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w800,
                color: cs.onSurface,
              ),
            ),
          ),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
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
