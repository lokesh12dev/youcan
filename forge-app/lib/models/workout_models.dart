import 'dart:math' as math;

enum WorkoutCategory {
  push('PUSH', 'Push Day'),
  pull('PULL', 'Pull Day'),
  legs('LEGS', 'Legs Day'),
  fullBody('FULL_BODY', 'Full Body'),
  cardio('CARDIO', 'Cardio'),
  rest('REST', 'Rest Day');

  const WorkoutCategory(this.apiValue, this.label);
  final String apiValue;
  final String label;

  static WorkoutCategory fromApi(String? value) {
    return WorkoutCategory.values.firstWhere(
      (c) => c.apiValue == value,
      orElse: () => WorkoutCategory.fullBody,
    );
  }
}

enum WorkoutStatus {
  planned('PLANNED', 'Planned'),
  inProgress('IN_PROGRESS', 'In progress'),
  completed('COMPLETED', 'Workout complete'),
  rest('REST', 'Rest day');

  const WorkoutStatus(this.apiValue, this.label);
  final String apiValue;
  final String label;

  static WorkoutStatus fromApi(String? value) {
    return WorkoutStatus.values.firstWhere(
      (s) => s.apiValue == value,
      orElse: () => WorkoutStatus.completed,
    );
  }
}

enum SetType {
  warmup('WARMUP', 'W'),
  working('WORKING', ''),
  drop('DROP', 'D'),
  failure('FAILURE', 'F');

  const SetType(this.apiValue, this.badge);
  final String apiValue;
  final String badge;

  static SetType fromApi(String? value) {
    return SetType.values.firstWhere(
      (t) => t.apiValue == value,
      orElse: () => SetType.working,
    );
  }
}

class WorkoutSetItem {
  WorkoutSetItem({
    required this.setNumber,
    this.setType = SetType.working,
    this.weightKg = 0,
    this.reps = 0,
    this.rpe,
    this.completed = false,
    this.completedAt,
  });

  int setNumber;
  SetType setType;
  double weightKg;
  int reps;
  double? rpe;
  bool completed;
  DateTime? completedAt;

  double get volumeKg =>
      completed && setType != SetType.warmup ? weightKg * reps : 0;

  double get estimated1RmKg => WorkoutAnalytics.estimate1Rm(weightKg, reps);

  WorkoutSetItem copy() => WorkoutSetItem(
        setNumber: setNumber,
        setType: setType,
        weightKg: weightKg,
        reps: reps,
        rpe: rpe,
        completed: completed,
        completedAt: completedAt,
      );

  Map<String, dynamic> toJson() => {
        'setNumber': setNumber,
        'setType': setType.apiValue,
        'weightKg': weightKg,
        'reps': reps,
        'rpe': ?rpe,
        'completed': completed,
        if (completedAt != null) 'completedAt': completedAt!.toIso8601String(),
      };

  Map<String, dynamic> toApiJson() => toJson();

  factory WorkoutSetItem.fromJson(Map<String, dynamic> json) {
    return WorkoutSetItem(
      setNumber: (json['setNumber'] as num?)?.toInt() ?? 1,
      setType: SetType.fromApi(json['setType']?.toString()),
      weightKg: (json['weightKg'] as num?)?.toDouble() ?? 0,
      reps: (json['reps'] as num?)?.toInt() ?? 0,
      rpe: (json['rpe'] as num?)?.toDouble(),
      completed: json['completed'] == true,
      completedAt: json['completedAt'] != null
          ? DateTime.tryParse(json['completedAt'].toString())
          : null,
    );
  }
}

class WorkoutExerciseItem {
  WorkoutExerciseItem({
    this.exerciseId,
    required this.exerciseName,
    this.restSeconds = 90,
    this.notes,
    this.supersetGroup,
    required this.sets,
  });

  String? exerciseId;
  String exerciseName;
  int restSeconds;
  String? notes;
  String? supersetGroup;
  List<WorkoutSetItem> sets;

  static final _ssReg = RegExp(r'^\[SS:([A-Z])\]\s*');

  String? get encodedApiNotes {
    final cleanNotes = notes?.trim() ?? '';
    if (supersetGroup != null && supersetGroup!.isNotEmpty) {
      return cleanNotes.isEmpty
          ? '[SS:${supersetGroup!}]'
          : '[SS:${supersetGroup!}] $cleanNotes';
    }
    return cleanNotes.isEmpty ? null : cleanNotes;
  }

  WorkoutExerciseItem copy() => WorkoutExerciseItem(
        exerciseId: exerciseId,
        exerciseName: exerciseName,
        restSeconds: restSeconds,
        notes: notes,
        supersetGroup: supersetGroup,
        sets: sets.map((s) => s.copy()).toList(),
      );

  Map<String, dynamic> toJson() {
    final finalNotes = encodedApiNotes;
    return {
      'exerciseId': ?exerciseId,
      'exerciseName': exerciseName,
      'restSeconds': restSeconds,
      if (finalNotes != null && finalNotes.isNotEmpty) 'notes': finalNotes,
      'sets': sets.map((s) => s.toJson()).toList(),
    };
  }

  factory WorkoutExerciseItem.fromJson(Map<String, dynamic> json) {
    final rawSets = json['sets'] as List<dynamic>? ?? [];
    var parsedNotes = json['notes']?.toString();
    var parsedSs = json['supersetGroup']?.toString();
    if (parsedNotes != null) {
      final m = _ssReg.firstMatch(parsedNotes);
      if (m != null) {
        parsedSs ??= m.group(1);
        final rest = parsedNotes.substring(m.end).trim();
        parsedNotes = rest.isEmpty ? null : rest;
      }
    }
    return WorkoutExerciseItem(
      exerciseId: json['exerciseId']?.toString(),
      exerciseName: (json['exerciseName'] ?? 'Exercise').toString(),
      restSeconds: (json['restSeconds'] as num?)?.toInt() ?? 90,
      notes: parsedNotes,
      supersetGroup: parsedSs,
      sets: rawSets
          .map((s) => WorkoutSetItem.fromJson(Map<String, dynamic>.from(s as Map)))
          .toList(),
    );
  }
}

class WorkoutSessionRecord {
  WorkoutSessionRecord({
    required this.id,
    this.clientId,
    this.planId,
    required this.title,
    required this.category,
    required this.status,
    required this.workoutDate,
    required this.startedAt,
    this.completedAt,
    required this.durationSeconds,
    required this.estimatedCaloriesBurned,
    required this.totalWorkingSets,
    required this.totalVolumeKg,
    this.notes,
    required this.exercises,
    this.syncStatus = 'synced',
    this.restTimerEndsAtMs,
    this.pausedAt,
    this.pausedDurationMs = 0,
  });

  String id;
  String? clientId;
  String? planId;
  String title;
  WorkoutCategory category;
  WorkoutStatus status;
  String workoutDate;
  DateTime startedAt;
  DateTime? completedAt;
  int durationSeconds;
  int estimatedCaloriesBurned;
  int totalWorkingSets;
  double totalVolumeKg;
  String? notes;
  List<WorkoutExerciseItem> exercises;
  String syncStatus;
  int? restTimerEndsAtMs;
  DateTime? pausedAt;
  int pausedDurationMs;

  int elapsedSecondsAt(DateTime now) => math.max(
    0,
    ((pausedAt ?? now).difference(startedAt).inMilliseconds - pausedDurationMs) ~/ 1000,
  );

  void recomputeMetrics({double bodyWeightKg = 70}) {
    var workingSets = 0;
    var volume = 0.0;
    for (final ex in exercises) {
      for (final s in ex.sets) {
        if (s.completed && s.setType != SetType.warmup) {
          workingSets += 1;
          volume += s.weightKg * s.reps;
        }
      }
    }
    totalWorkingSets = workingSets;
    totalVolumeKg = (volume * 10).round() / 10;
    estimatedCaloriesBurned = WorkoutAnalytics.estimateCaloriesBurned(
      category: category,
      status: status,
      durationSeconds: durationSeconds,
      totalWorkingSets: workingSets,
      bodyWeightKg: bodyWeightKg,
    );
  }

  WorkoutSessionRecord copy() => WorkoutSessionRecord(
        id: id,
        clientId: clientId,
        planId: planId,
        title: title,
        category: category,
        status: status,
        workoutDate: workoutDate,
        startedAt: startedAt,
        completedAt: completedAt,
        durationSeconds: durationSeconds,
        estimatedCaloriesBurned: estimatedCaloriesBurned,
        totalWorkingSets: totalWorkingSets,
        totalVolumeKg: totalVolumeKg,
        notes: notes,
        exercises: exercises.map((e) => e.copy()).toList(),
        syncStatus: syncStatus,
        restTimerEndsAtMs: restTimerEndsAtMs,
        pausedAt: pausedAt,
        pausedDurationMs: pausedDurationMs,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'clientId': ?clientId,
        'planId': ?planId,
        'title': title,
        'category': category.apiValue,
        'status': status.apiValue,
        'workoutDate': workoutDate,
        'startedAt': startedAt.toIso8601String(),
        if (completedAt != null) 'completedAt': completedAt!.toIso8601String(),
        'durationSeconds': durationSeconds,
        'estimatedCaloriesBurned': estimatedCaloriesBurned,
        'totalWorkingSets': totalWorkingSets,
        'totalVolumeKg': totalVolumeKg,
        if (notes != null && notes!.isNotEmpty) 'notes': notes,
        'exercises': exercises.map((e) => e.toJson()).toList(),
        'syncStatus': syncStatus,
        'restTimerEndsAtMs': ?restTimerEndsAtMs,
        if (pausedAt != null) 'pausedAt': pausedAt!.toIso8601String(),
        if (pausedDurationMs > 0) 'pausedDurationMs': pausedDurationMs,
      };

  Map<String, dynamic> toApiJson() => {
        if (clientId != null && clientId!.isNotEmpty) 'clientId': clientId,
        if (planId != null && !planId!.startsWith('local-')) 'planId': planId,
        'title': title,
        'category': category.apiValue,
        'status': status.apiValue,
        'workoutDate': workoutDate,
        'startedAt': startedAt.toIso8601String(),
        if (completedAt != null) 'completedAt': completedAt!.toIso8601String(),
        'durationSeconds': durationSeconds,
        'estimatedCaloriesBurned': estimatedCaloriesBurned,
        if (notes != null && notes!.isNotEmpty) 'notes': notes,
        'exercises': exercises.map((e) => e.toJson()).toList(),
      };

  factory WorkoutSessionRecord.fromJson(Map<String, dynamic> json) {
    final rawExercises = json['exercises'] as List<dynamic>? ?? [];
    return WorkoutSessionRecord(
      id: (json['id'] ?? json['clientId'] ?? '').toString(),
      clientId: json['clientId']?.toString(),
      planId: json['planId']?.toString(),
      title: (json['title'] ?? 'Workout').toString(),
      category: WorkoutCategory.fromApi(json['category']?.toString()),
      status: WorkoutStatus.fromApi(json['status']?.toString()),
      workoutDate: (json['workoutDate'] ??
              WorkoutAnalytics.formatDateKey(DateTime.now()))
          .toString(),
      startedAt: json['startedAt'] != null
          ? (DateTime.tryParse(json['startedAt'].toString()) ?? DateTime.now())
          : DateTime.now(),
      completedAt: json['completedAt'] != null
          ? DateTime.tryParse(json['completedAt'].toString())
          : null,
      durationSeconds: (json['durationSeconds'] as num?)?.toInt() ?? 0,
      estimatedCaloriesBurned:
          (json['estimatedCaloriesBurned'] as num?)?.toInt() ?? 0,
      totalWorkingSets: (json['totalWorkingSets'] as num?)?.toInt() ?? 0,
      totalVolumeKg: (json['totalVolumeKg'] as num?)?.toDouble() ?? 0,
      notes: json['notes']?.toString(),
      exercises: rawExercises
          .map((e) =>
              WorkoutExerciseItem.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
      syncStatus: (json['syncStatus'] ?? 'synced').toString(),
      restTimerEndsAtMs: (json['restTimerEndsAtMs'] as num?)?.toInt(),
      pausedAt: DateTime.tryParse(json['pausedAt']?.toString() ?? ''),
      pausedDurationMs: (json['pausedDurationMs'] as num?)?.toInt() ?? 0,
    );
  }
}

class WorkoutPlanExerciseItem {
  WorkoutPlanExerciseItem({
    this.exerciseId,
    required this.exerciseName,
    this.targetSets = 3,
    this.targetReps = 10,
    this.targetRepsMax,
    this.tempo,
    this.targetRpe,
    this.targetRir,
    this.restSeconds = 90,
    this.notes,
    this.supersetGroup,
  });

  String? exerciseId;
  String exerciseName;
  int targetSets;
  int targetReps;
  int? targetRepsMax;
  String? tempo;
  double? targetRpe;
  int? targetRir;
  int restSeconds;
  String? notes;

  String get repRangeLabel {
    final max = targetRepsMax;
    return max != null && max > targetReps ? '$targetReps–$max' : '$targetReps';
  }

  /// Superset tag ('A', 'B', 'C', ...). Persisted inside [notes] with the
  /// `[SS:X]` prefix the backend already stores, so no schema change is
  /// needed; [WorkoutExerciseItem] uses the same encoding.
  String? supersetGroup;

  static final _ssReg = RegExp(r'^\[SS:([A-Z])\]\s*');

  String? get encodedNotes {
    final clean = notes?.trim() ?? '';
    if (supersetGroup != null && supersetGroup!.isNotEmpty) {
      return clean.isEmpty ? '[SS:$supersetGroup]' : '[SS:$supersetGroup] $clean';
    }
    return clean.isEmpty ? null : clean;
  }

  WorkoutPlanExerciseItem copy() => WorkoutPlanExerciseItem(
        exerciseId: exerciseId,
        exerciseName: exerciseName,
        targetSets: targetSets,
        targetReps: targetReps,
        targetRepsMax: targetRepsMax,
        tempo: tempo,
        targetRpe: targetRpe,
        targetRir: targetRir,
        restSeconds: restSeconds,
        notes: notes,
        supersetGroup: supersetGroup,
      );

  Map<String, dynamic> toJson() => {
        'exerciseId': ?exerciseId,
        'exerciseName': exerciseName,
        'targetSets': targetSets,
        'targetReps': targetReps,
        'targetRepsMax': ?targetRepsMax,
        if (tempo != null && tempo!.isNotEmpty) 'tempo': tempo,
        'targetRpe': ?targetRpe,
        'targetRir': ?targetRir,
        'restSeconds': restSeconds,
        if (encodedNotes != null) 'notes': encodedNotes,
      };

  factory WorkoutPlanExerciseItem.fromJson(Map<String, dynamic> json) {
    var parsedNotes = json['notes']?.toString();
    var parsedSs = json['supersetGroup']?.toString();
    if (parsedNotes != null) {
      final m = _ssReg.firstMatch(parsedNotes);
      if (m != null) {
        parsedSs ??= m.group(1);
        final rest = parsedNotes.substring(m.end).trim();
        parsedNotes = rest.isEmpty ? null : rest;
      }
    }
    return WorkoutPlanExerciseItem(
      exerciseId: json['exerciseId']?.toString(),
      exerciseName: (json['exerciseName'] ?? 'Exercise').toString(),
      targetSets: (json['targetSets'] as num?)?.toInt() ?? 3,
      targetReps: (json['targetReps'] as num?)?.toInt() ?? 10,
      targetRepsMax: (json['targetRepsMax'] as num?)?.toInt(),
      tempo: json['tempo']?.toString(),
      targetRpe: (json['targetRpe'] as num?)?.toDouble(),
      targetRir: (json['targetRir'] as num?)?.toInt(),
      restSeconds: (json['restSeconds'] as num?)?.toInt() ?? 90,
      notes: parsedNotes,
      supersetGroup: parsedSs,
    );
  }
}

class WorkoutPlanRecord {
  WorkoutPlanRecord({
    required this.id,
    this.clientId,
    required this.name,
    required this.splitType,
    required this.scheduledWeekdays,
    this.notes,
    required this.exercises,
    this.syncStatus = 'synced',
  });

  String id;
  String? clientId;
  String name;
  String splitType; // PUSH | PULL | LEGS | FULL_BODY | CARDIO | CUSTOM
  List<int> scheduledWeekdays; // ISO 1=Mon..7=Sun
  String? notes;
  List<WorkoutPlanExerciseItem> exercises;
  String syncStatus;

  WorkoutCategory get category {
    final norm = splitType.trim().toUpperCase();
    switch (norm) {
      case 'PUSH':
      case 'PUSH DAY':
        return WorkoutCategory.push;
      case 'PULL':
      case 'PULL DAY':
        return WorkoutCategory.pull;
      case 'LEGS':
      case 'LEGS DAY':
        return WorkoutCategory.legs;
      case 'CARDIO':
      case 'CONDITIONING':
        return WorkoutCategory.cardio;
      case 'CUSTOM':
      case 'UPPER / LOWER':
      case 'UPPER_LOWER':
      case 'PUSH / PULL / LEGS':
      case 'PPL':
      case 'STRENGTH':
      case 'HYPERTROPHY':
      case 'FULL BODY':
      case 'FULL_BODY':
        return WorkoutCategory.fullBody;
      default:
        return WorkoutCategory.fromApi(norm);
    }
  }

  WorkoutSessionRecord startSession({
    required String clientId,
    required String date,
    List<WorkoutSessionRecord> history = const [],
  }) {
    final previousWeights = {
      for (final record in WorkoutAnalytics.computePersonalRecords(history))
        if (record.lastSets.isNotEmpty)
          record.exerciseKey: record.lastSets.last.weightKg,
    };
    return WorkoutSessionRecord(
      id: clientId,
      clientId: clientId,
      planId: id,
      title: name,
      category: category,
      status: WorkoutStatus.inProgress,
      workoutDate: date,
      startedAt: DateTime.now(),
      durationSeconds: 0,
      estimatedCaloriesBurned: 0,
      totalWorkingSets: 0,
      totalVolumeKg: 0,
      exercises: [
        for (final exercise in exercises)
          WorkoutExerciseItem(
            exerciseId: exercise.exerciseId,
            exerciseName: exercise.exerciseName,
            restSeconds: exercise.restSeconds,
            notes: exercise.notes,
            supersetGroup: exercise.supersetGroup,
            sets: List.generate(math.max(1, exercise.targetSets), (index) => WorkoutSetItem(
              setNumber: index + 1,
              weightKg: previousWeights[exercise.exerciseName.trim().toLowerCase()] ?? 0,
              reps: exercise.targetReps,
            )),
          ),
      ],
      syncStatus: 'pending',
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'clientId': ?clientId,
        'name': name,
        'splitType': splitType,
        'scheduledWeekdays': scheduledWeekdays,
        if (notes != null && notes!.isNotEmpty) 'notes': notes,
        'exercises': exercises.map((e) => e.toJson()).toList(),
        'syncStatus': syncStatus,
      };

  Map<String, dynamic> toApiJson() => {
        if (clientId != null && clientId!.isNotEmpty) 'clientId': clientId,
        'name': name,
        'splitType': splitType,
        'scheduledWeekdays': scheduledWeekdays,
        if (notes != null && notes!.isNotEmpty) 'notes': notes,
        'exercises': exercises.map((e) => e.toJson()).toList(),
      };

  factory WorkoutPlanRecord.fromJson(Map<String, dynamic> json) {
    final rawDays = json['scheduledWeekdays'] as List<dynamic>? ?? [];
    final rawExercises = json['exercises'] as List<dynamic>? ?? [];
    const weekdayLabels = {
      'MON': 1,
      'MONDAY': 1,
      'TUE': 2,
      'TUESDAY': 2,
      'WED': 3,
      'WEDNESDAY': 3,
      'THU': 4,
      'THURSDAY': 4,
      'FRI': 5,
      'FRIDAY': 5,
      'SAT': 6,
      'SATURDAY': 6,
      'SUN': 7,
      'SUNDAY': 7,
    };
    final days = <int>{};
    for (final raw in rawDays) {
      if (raw is num) {
        final d = raw.toInt();
        if (d >= 1 && d <= 7) days.add(d);
      } else {
        final key = raw.toString().trim().toUpperCase();
        final parsed = int.tryParse(key) ?? weekdayLabels[key];
        if (parsed != null && parsed >= 1 && parsed <= 7) days.add(parsed);
      }
    }
    return WorkoutPlanRecord(
      id: (json['id'] ?? json['clientId'] ?? '').toString(),
      clientId: json['clientId']?.toString(),
      name: (json['name'] ?? 'Workout Plan').toString(),
      splitType: (json['splitType'] ?? 'FULL_BODY').toString(),
      scheduledWeekdays: days.toList()..sort(),
      notes: json['notes']?.toString(),
      exercises: rawExercises
          .map((e) => WorkoutPlanExerciseItem.fromJson(
              Map<String, dynamic>.from(e as Map)))
          .toList(),
      syncStatus: (json['syncStatus'] ?? 'synced').toString(),
    );
  }
}

class ExercisePersonalRecord {
  const ExercisePersonalRecord({
    required this.exerciseKey,
    required this.exerciseName,
    required this.maxWeightKg,
    required this.bestEstimated1RmKg,
    required this.bestSetVolumeKg,
    required this.lastPerformedDate,
    required this.sessionCount,
    required this.totalCompletedSets,
    required this.lastSets,
    required this.suggestedWeightKg,
    required this.suggestedReps,
    required this.progressionRationale,
  });

  final String exerciseKey;
  final String exerciseName;
  final double maxWeightKg;
  final double bestEstimated1RmKg;
  final double bestSetVolumeKg;
  final String lastPerformedDate;
  final int sessionCount;
  final int totalCompletedSets;
  final List<WorkoutSetItem> lastSets;
  final double suggestedWeightKg;
  final int suggestedReps;
  final String progressionRationale;
}

class SessionPrHit {
  const SessionPrHit({
    required this.exerciseName,
    required this.newMaxWeightKg,
    required this.newBest1RmKg,
    required this.isWeightPr,
    required this.is1RmPr,
  });

  final String exerciseName;
  final double newMaxWeightKg;
  final double newBest1RmKg;
  final bool isWeightPr;
  final bool is1RmPr;
}

enum DayVisualState {
  completed,
  inProgress,
  rest,
  planned,
  incomplete,
  future,
}

class DayCalendarSummary {
  const DayCalendarSummary({
    required this.dateKey,
    required this.visualState,
    required this.headerLabel,
    required this.statusLabel,
    required this.totalSets,
    required this.durationMinutes,
    required this.caloriesBurned,
    required this.caloriesEaten,
    required this.sessions,
    this.plannedPlan,
  });

  final String dateKey;
  final DayVisualState visualState;
  final String headerLabel;
  final String statusLabel;
  final int totalSets;
  final int durationMinutes;
  final int caloriesBurned;
  final int caloriesEaten;
  final List<WorkoutSessionRecord> sessions;
  final WorkoutPlanRecord? plannedPlan;
}

class WeeklyInsightSummary {
  const WeeklyInsightSummary({
    required this.weekNumber,
    required this.rangeLabel,
    required this.completedWorkouts,
    required this.totalDurationMinutes,
    required this.avgDurationMinutes,
    required this.totalVolumeKg,
    required this.previousWeekWorkouts,
    required this.previousWeekVolumeKg,
    required this.previousWeekDurationMinutes,
    required this.dailyMinutes,
    required this.headline,
    required this.comparisonSummary,
    required this.motivationalQuote,
  });

  final int weekNumber;
  final String rangeLabel;
  final int completedWorkouts;
  final int totalDurationMinutes;
  final int avgDurationMinutes;
  final double totalVolumeKg;
  final int previousWeekWorkouts;
  final double previousWeekVolumeKg;
  final int previousWeekDurationMinutes;
  final List<int> dailyMinutes; // 7 elements: Mon..Sun
  final String headline;
  final String comparisonSummary;
  final String motivationalQuote;
}

class WorkoutAnalytics {
  static String formatDateKey(DateTime dt) {
    final y = dt.year.toString().padLeft(4, '0');
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }

  static DateTime dateOnly(DateTime dt) => DateTime(dt.year, dt.month, dt.day);

  static DateTime startOfWeekMonday(DateTime date) {
    final normalized = dateOnly(date);
    return normalized.subtract(Duration(days: normalized.weekday - 1));
  }

  /// ISO-8601 week number (Monday-start weeks; Week 1 contains first Thursday).
  static int isoWeekNumber(DateTime date) {
    final d = DateTime.utc(date.year, date.month, date.day);
    final thursday = d.add(Duration(days: DateTime.thursday - d.weekday));
    final firstJan = DateTime.utc(thursday.year, 1, 1);
    return ((thursday.difference(firstJan).inDays) ~/ 7) + 1;
  }

  static String formatWeight(double kg, String preferredUnits) {
    if (preferredUnits == 'IMPERIAL') {
      final lbs = kg * 2.20462;
      return '${lbs.toStringAsFixed(lbs % 1 == 0 ? 0 : 1)} lb';
    }
    return '${kg.toStringAsFixed(kg % 1 == 0 ? 0 : 1)} kg';
  }

  static double displayWeightValue(double kg, String preferredUnits) {
    if (preferredUnits == 'IMPERIAL') {
      return ((kg * 2.20462) * 10).round() / 10;
    }
    return (kg * 10).round() / 10;
  }

  static double toCanonicalKg(double displayWeight, String preferredUnits) {
    if (preferredUnits == 'IMPERIAL') {
      return ((displayWeight / 2.20462) * 10).round() / 10;
    }
    return (displayWeight * 10).round() / 10;
  }

  static double estimate1Rm(double weightKg, int reps) {
    if (weightKg <= 0 || reps <= 0) return 0;
    if (reps == 1) return (weightKg * 10).round() / 10;
    return ((weightKg * (1 + reps / 30)) * 10).round() / 10;
  }

  static double estimateMet(WorkoutCategory category, int totalWorkingSets) {
    if (totalWorkingSets == 0 && category != WorkoutCategory.cardio) return 3.0;
    return switch (category) {
      WorkoutCategory.cardio => 7.0,
      WorkoutCategory.legs || WorkoutCategory.fullBody => 5.5,
      WorkoutCategory.push || WorkoutCategory.pull => 4.8,
      WorkoutCategory.rest => 1.5,
    };
  }

  static int estimateCaloriesBurned({
    required WorkoutCategory category,
    required WorkoutStatus status,
    required int durationSeconds,
    required int totalWorkingSets,
    double bodyWeightKg = 70,
  }) {
    if (status == WorkoutStatus.rest ||
        status == WorkoutStatus.planned ||
        durationSeconds <= 0) {
      return 0;
    }
    final met = estimateMet(category, totalWorkingSets);
    return math.max(0, (met * bodyWeightKg * (durationSeconds / 3600)).round());
  }

  static DayCalendarSummary computeDaySummary({
    required DateTime day,
    required DateTime today,
    required List<WorkoutSessionRecord> allSessions,
    required List<WorkoutPlanRecord> plans,
    required List<Map<String, dynamic>> dayFoodLogs,
  }) {
    final key = formatDateKey(day);
    final normDay = dateOnly(day);
    final normToday = dateOnly(today);
    final isFuture = normDay.isAfter(normToday);

    final daySessions = allSessions
        .where((s) => s.workoutDate == key)
        .toList()
      ..sort((a, b) => b.startedAt.compareTo(a.startedAt));

    final caloriesEaten = dayFoodLogs.fold<int>(
      0,
      (sum, row) => sum + ((row['calories'] as num?)?.toInt() ?? 0),
    );

    WorkoutPlanRecord? scheduledPlan;
    for (final p in plans) {
      if (p.scheduledWeekdays.contains(day.weekday)) {
        scheduledPlan = p;
        break;
      }
    }

    const weekdayNames = [
      'MONDAY',
      'TUESDAY',
      'WEDNESDAY',
      'THURSDAY',
      'FRIDAY',
      'SATURDAY',
      'SUNDAY',
    ];
    final weekdayUpper = weekdayNames[day.weekday - 1];

    if (daySessions.isEmpty) {
      if (isFuture && scheduledPlan != null) {
        return DayCalendarSummary(
          dateKey: key,
          visualState: DayVisualState.planned,
          headerLabel: '$weekdayUpper · ${scheduledPlan.category.label.toUpperCase()}',
          statusLabel: 'Planned',
          totalSets: 0,
          durationMinutes: 0,
          caloriesBurned: 0,
          caloriesEaten: caloriesEaten,
          sessions: const [],
          plannedPlan: scheduledPlan,
        );
      }
      return DayCalendarSummary(
        dateKey: key,
        visualState: isFuture ? DayVisualState.future : DayVisualState.incomplete,
        headerLabel: scheduledPlan != null
            ? '$weekdayUpper · ${scheduledPlan.category.label.toUpperCase()}'
            : '$weekdayUpper · NO WORKOUT',
        statusLabel: isFuture ? 'Upcoming' : 'No workout',
        totalSets: 0,
        durationMinutes: 0,
        caloriesBurned: 0,
        caloriesEaten: caloriesEaten,
        sessions: const [],
        plannedPlan: scheduledPlan,
      );
    }

    final completed =
        daySessions.where((s) => s.status == WorkoutStatus.completed).toList();
    final inProgress =
        daySessions.where((s) => s.status == WorkoutStatus.inProgress).toList();
    final rest = daySessions.where((s) => s.status == WorkoutStatus.rest).toList();

    final primary = completed.isNotEmpty
        ? completed.first
        : inProgress.isNotEmpty
            ? inProgress.first
            : daySessions.first;

    final totalSets =
        daySessions.fold<int>(0, (sum, s) => sum + s.totalWorkingSets);
    final totalSeconds =
        daySessions.fold<int>(0, (sum, s) => sum + s.durationSeconds);
    final burned = daySessions.fold<int>(
        0, (sum, s) => sum + s.estimatedCaloriesBurned);

    final DayVisualState visualState;
    final String statusLabel;
    if (completed.isNotEmpty) {
      visualState = DayVisualState.completed;
      statusLabel = 'Workout complete';
    } else if (inProgress.isNotEmpty) {
      visualState = DayVisualState.inProgress;
      statusLabel = 'In progress';
    } else if (rest.isNotEmpty || primary.category == WorkoutCategory.rest) {
      visualState = DayVisualState.rest;
      statusLabel = 'Rest day';
    } else {
      visualState =
          isFuture ? DayVisualState.future : DayVisualState.incomplete;
      statusLabel = primary.status.label;
    }

    final categoryTag = primary.category == WorkoutCategory.rest
        ? 'REST DAY'
        : primary.category.label.toUpperCase();

    return DayCalendarSummary(
      dateKey: key,
      visualState: visualState,
      headerLabel: '$weekdayUpper · $categoryTag',
      statusLabel: statusLabel,
      totalSets: totalSets,
      durationMinutes: totalSeconds > 0 ? math.max(1, (totalSeconds / 60).round()) : 0,
      caloriesBurned: burned,
      caloriesEaten: caloriesEaten,
      sessions: daySessions,
      plannedPlan: scheduledPlan,
    );
  }

  static WeeklyInsightSummary computeWeeklyInsight({
    required DateTime weekStartMonday,
    required DateTime today,
    required List<WorkoutSessionRecord> allSessions,
  }) {
    final start = dateOnly(weekStartMonday);
    final prevStart = start.subtract(const Duration(days: 7));
    final prevKeys = List.generate(
      7,
      (i) => formatDateKey(prevStart.add(Duration(days: i))),
    ).toSet();
    final currKeys = List.generate(
      7,
      (i) => formatDateKey(start.add(Duration(days: i))),
    );

    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];
    final end = start.add(const Duration(days: 6));
    final rangeLabel =
        '${months[start.month - 1]} ${start.day} – ${months[end.month - 1]} ${end.day}';

    final dailyMinutes = List<int>.filled(7, 0);
    var currCompletedCount = 0;
    var currVolumeKg = 0.0;
    var currSeconds = 0;

    for (var i = 0; i < 7; i++) {
      final k = currKeys[i];
      final matching = allSessions.where(
        (s) => s.workoutDate == k && s.status == WorkoutStatus.completed,
      );
      for (final s in matching) {
        currCompletedCount += 1;
        currVolumeKg += s.totalVolumeKg;
        currSeconds += s.durationSeconds;
        dailyMinutes[i] += s.durationSeconds > 0
            ? math.max(1, (s.durationSeconds / 60).round())
            : 0;
      }
    }

    var prevCompletedCount = 0;
    var prevVolumeKg = 0.0;
    var prevSeconds = 0;
    for (final s in allSessions) {
      if (s.status == WorkoutStatus.completed &&
          prevKeys.contains(s.workoutDate)) {
        prevCompletedCount += 1;
        prevVolumeKg += s.totalVolumeKg;
        prevSeconds += s.durationSeconds;
      }
    }

    final totalMinutes =
        currSeconds > 0 ? math.max(1, (currSeconds / 60).round()) : 0;
    final avgDuration =
        currCompletedCount > 0 ? (totalMinutes / currCompletedCount).round() : 0;
    final prevTotalMinutes =
        prevSeconds > 0 ? math.max(1, (prevSeconds / 60).round()) : 0;

    final String headline;
    final String comparison;
    final String quote;

    if (currCompletedCount == 0) {
      headline = 'No workouts logged this week';
      comparison = prevCompletedCount > 0
          ? 'Last week: $prevCompletedCount workout(s), $prevTotalMinutes min total.'
          : 'Tap "+ Log workout" to record your first real session.';
      quote = 'Start with one honest set — consistency builds momentum.';
    } else {
      headline = currCompletedCount >= 3
          ? "You're building momentum"
          : '$currCompletedCount workout(s) completed';

      if (prevVolumeKg > 0 && currVolumeKg > 0) {
        final pct =
            (((currVolumeKg - prevVolumeKg) / prevVolumeKg) * 100).round();
        final dir = pct >= 0 ? '+$pct% volume' : '$pct% volume';
        comparison =
            '$currCompletedCount workout(s) · avg $avgDuration min · $dir vs last week.';
      } else if (prevTotalMinutes > 0 && totalMinutes > 0) {
        final pct =
            (((totalMinutes - prevTotalMinutes) / prevTotalMinutes) * 100)
                .round();
        final dir = pct >= 0 ? '+$pct% active time' : '$pct% active time';
        comparison =
            '$currCompletedCount workout(s) · avg $avgDuration min · $dir vs last week.';
      } else {
        comparison =
            '$currCompletedCount workout(s) · $totalMinutes total min · avg $avgDuration min (baseline week).';
      }

      quote = currCompletedCount >= 4
          ? 'Strong consistency this week — protect recovery too.'
          : 'Every completed rep moves your baseline forward.';
    }

    return WeeklyInsightSummary(
      weekNumber: isoWeekNumber(start),
      rangeLabel: rangeLabel,
      completedWorkouts: currCompletedCount,
      totalDurationMinutes: totalMinutes,
      avgDurationMinutes: avgDuration,
      totalVolumeKg: (currVolumeKg * 10).round() / 10,
      previousWeekWorkouts: prevCompletedCount,
      previousWeekVolumeKg: (prevVolumeKg * 10).round() / 10,
      previousWeekDurationMinutes: prevTotalMinutes,
      dailyMinutes: dailyMinutes,
      headline: headline,
      comparisonSummary: comparison,
      motivationalQuote: quote,
    );
  }

  static double _roundTo2_5(double kg) => (kg / 2.5).round() * 2.5;

  static List<ExercisePersonalRecord> computePersonalRecords(
    List<WorkoutSessionRecord> sessions,
  ) {
    final sorted = sessions
        .where((s) => s.status == WorkoutStatus.completed)
        .toList()
      ..sort((a, b) {
        final dateCmp = b.workoutDate.compareTo(a.workoutDate);
        return dateCmp != 0 ? dateCmp : b.startedAt.compareTo(a.startedAt);
      });

    final grouped = <String, _PrAccumulator>{};

    for (final session in sorted) {
      for (final ex in session.exercises) {
        final key = ex.exerciseName.trim().toLowerCase();
        if (key.isEmpty) continue;

        final working = ex.sets
            .where((s) =>
                s.completed && s.setType != SetType.warmup && s.reps > 0)
            .toList();
        if (working.isEmpty) continue;

        var acc = grouped[key];
        final isLatest = acc == null;
        acc ??= _PrAccumulator(
          exerciseKey: key,
          exerciseName: ex.exerciseName.trim(),
          lastPerformedDate: session.workoutDate,
          lastSets: working.map((s) => s.copy()).toList(),
        );
        grouped[key] = acc;

        acc.sessionCount += 1;
        acc.totalCompletedSets += working.length;

        for (final s in working) {
          if (s.weightKg > acc.maxWeightKg) acc.maxWeightKg = s.weightKg;
          final e1rm = estimate1Rm(s.weightKg, s.reps);
          if (e1rm > acc.bestEstimated1RmKg) acc.bestEstimated1RmKg = e1rm;
          final vol = ((s.weightKg * s.reps) * 10).round() / 10;
          if (vol > acc.bestSetVolumeKg) acc.bestSetVolumeKg = vol;
        }

        if (isLatest) {
          final maxW = working.fold<double>(
              0, (m, s) => s.weightKg > m ? s.weightKg : m);
          final minR = working.fold<int>(
              working.first.reps, (m, s) => s.reps < m ? s.reps : m);
          final maxR = working.fold<int>(
              working.first.reps, (m, s) => s.reps > m ? s.reps : m);
          final maxRpe = working.fold<double>(
              0, (m, s) => (s.rpe ?? 7.5) > m ? (s.rpe ?? 7.5) : m);

          if (maxW <= 0) {
            acc.suggestedWeightKg = 0;
            acc.suggestedReps = maxR + 1;
            acc.rationale =
                'Bodyweight progression: aim for ${maxR + 1} clean reps.';
          } else if (minR >= 8 && maxRpe <= 8.5) {
            acc.suggestedWeightKg = _roundTo2_5(maxW + 2.5);
            acc.suggestedReps = minR;
            acc.rationale =
                'Hit all sets >=8 reps at RPE <=8.5 — add 2.5 kg next.';
          } else {
            acc.suggestedWeightKg = maxW;
            acc.suggestedReps = maxR + 1;
            acc.rationale =
                'Hold ${maxW.toStringAsFixed(maxW % 1 == 0 ? 0 : 1)} kg and target ${maxR + 1} reps per set.';
          }
        }
      }
    }

    return grouped.values
        .map((a) => ExercisePersonalRecord(
              exerciseKey: a.exerciseKey,
              exerciseName: a.exerciseName,
              maxWeightKg: a.maxWeightKg,
              bestEstimated1RmKg: a.bestEstimated1RmKg,
              bestSetVolumeKg: a.bestSetVolumeKg,
              lastPerformedDate: a.lastPerformedDate,
              sessionCount: a.sessionCount,
              totalCompletedSets: a.totalCompletedSets,
              lastSets: a.lastSets,
              suggestedWeightKg: a.suggestedWeightKg,
              suggestedReps: a.suggestedReps,
              progressionRationale: a.rationale,
            ))
        .toList()
      ..sort((a, b) => b.lastPerformedDate.compareTo(a.lastPerformedDate));
  }

  static List<SessionPrHit> detectSessionPrs(
    WorkoutSessionRecord candidate,
    List<WorkoutSessionRecord> allSessions,
  ) {
    final priorSessions = allSessions.where((s) =>
        s.status == WorkoutStatus.completed &&
        s.id != candidate.id &&
        (candidate.clientId == null || s.clientId != candidate.clientId));
    final priorPrs = {
      for (final r in computePersonalRecords(priorSessions.toList()))
        r.exerciseKey: r,
    };

    final hits = <SessionPrHit>[];
    for (final ex in candidate.exercises) {
      final key = ex.exerciseName.trim().toLowerCase();
      final working = ex.sets.where(
          (s) => s.completed && s.setType != SetType.warmup && s.reps > 0);
      if (working.isEmpty) continue;

      final currMaxW =
          working.fold<double>(0, (m, s) => s.weightKg > m ? s.weightKg : m);
      final currMax1Rm = working.fold<double>(
          0, (m, s) => math.max(m, estimate1Rm(s.weightKg, s.reps)));
      final prev = priorPrs[key];

      final isWeightPr = currMaxW > 0 && (prev == null || currMaxW > prev.maxWeightKg);
      final is1RmPr =
          currMax1Rm > 0 && (prev == null || currMax1Rm > prev.bestEstimated1RmKg);

      if (isWeightPr || is1RmPr) {
        hits.add(SessionPrHit(
          exerciseName: ex.exerciseName.trim(),
          newMaxWeightKg: currMaxW,
          newBest1RmKg: currMax1Rm,
          isWeightPr: isWeightPr,
          is1RmPr: is1RmPr,
        ));
      }
    }
    return hits;
  }
}

class _PrAccumulator {
  _PrAccumulator({
    required this.exerciseKey,
    required this.exerciseName,
    required this.lastPerformedDate,
    required this.lastSets,
  });

  final String exerciseKey;
  final String exerciseName;
  final String lastPerformedDate;
  final List<WorkoutSetItem> lastSets;
  double maxWeightKg = 0;
  double bestEstimated1RmKg = 0;
  double bestSetVolumeKg = 0;
  int sessionCount = 0;
  int totalCompletedSets = 0;
  double suggestedWeightKg = 0;
  int suggestedReps = 8;
  String rationale = '';
}

class StarterWorkoutTemplates {
  static List<WorkoutPlanRecord> buildOptInTemplates() => [
        WorkoutPlanRecord(
          id: 'tpl-push',
          name: 'Push Day (Chest, Shoulders & Triceps)',
          splitType: 'PUSH',
          scheduledWeekdays: [1, 4],
          notes: 'Compound press first, controlled overhead & triceps finish.',
          exercises: [
            WorkoutPlanExerciseItem(
              exerciseName: 'Barbell Bench Press',
              targetSets: 3,
              targetReps: 8,
              restSeconds: 120,
            ),
            WorkoutPlanExerciseItem(
              exerciseName: 'Dumbbell Overhead Shoulder Press',
              targetSets: 3,
              targetReps: 10,
              restSeconds: 90,
            ),
            WorkoutPlanExerciseItem(
              exerciseName: 'Cable Triceps Pushdown',
              targetSets: 3,
              targetReps: 12,
              restSeconds: 60,
            ),
          ],
          syncStatus: 'template',
        ),
        WorkoutPlanRecord(
          id: 'tpl-pull',
          name: 'Pull Day (Back & Biceps)',
          splitType: 'PULL',
          scheduledWeekdays: [2, 5],
          notes: 'Lat vertical pull, horizontal row, rear delt & biceps.',
          exercises: [
            WorkoutPlanExerciseItem(
              exerciseName: 'Lat Pulldown',
              targetSets: 3,
              targetReps: 10,
              restSeconds: 90,
            ),
            WorkoutPlanExerciseItem(
              exerciseName: 'Seated Cable Row',
              targetSets: 3,
              targetReps: 10,
              restSeconds: 90,
            ),
            WorkoutPlanExerciseItem(
              exerciseName: 'Dumbbell Bicep Curl',
              targetSets: 3,
              targetReps: 12,
              restSeconds: 60,
            ),
          ],
          syncStatus: 'template',
        ),
        WorkoutPlanRecord(
          id: 'tpl-legs',
          name: 'Legs Day (Quads, Hamstrings & Glutes)',
          splitType: 'LEGS',
          scheduledWeekdays: [3, 6],
          notes: 'Squat pattern, hip hinge, and unilateral stability.',
          exercises: [
            WorkoutPlanExerciseItem(
              exerciseName: 'Barbell Back Squat',
              targetSets: 3,
              targetReps: 8,
              restSeconds: 150,
            ),
            WorkoutPlanExerciseItem(
              exerciseName: 'Romanian Deadlift',
              targetSets: 3,
              targetReps: 10,
              restSeconds: 120,
            ),
            WorkoutPlanExerciseItem(
              exerciseName: 'Walking Dumbbell Lunge',
              targetSets: 3,
              targetReps: 12,
              restSeconds: 90,
            ),
          ],
          syncStatus: 'template',
        ),
        WorkoutPlanRecord(
          id: 'tpl-fullbody',
          name: 'Full Body 3-Day Foundation',
          splitType: 'FULL_BODY',
          scheduledWeekdays: [1, 3, 5],
          notes: 'Balanced beginner split covering push, pull, squat & core.',
          exercises: [
            WorkoutPlanExerciseItem(
              exerciseName: 'Goblet Squat',
              targetSets: 3,
              targetReps: 10,
              restSeconds: 90,
            ),
            WorkoutPlanExerciseItem(
              exerciseName: 'Push-Up',
              targetSets: 3,
              targetReps: 12,
              restSeconds: 60,
            ),
            WorkoutPlanExerciseItem(
              exerciseName: 'One-Arm Dumbbell Row',
              targetSets: 3,
              targetReps: 10,
              restSeconds: 75,
            ),
          ],
          syncStatus: 'template',
        ),
      ];
}
