/// Device-local onboarding answers.
///
/// The backend currently exposes only `name`, `hidePhoneNumber`,
/// `preferredUnits` and `preferredTheme` through `PATCH /auth/me`. Everything
/// else collected during onboarding has no server field yet, so it is stored
/// in the encrypted [OfflineVault] under the user's id and clearly labelled as
/// device-only in the UI. It is never presented as synced profile data.
///
/// Canonical units: height is always centimetres, weight always kilograms.
/// The UI converts to imperial for display/input only.
class OnboardingProfile {
  OnboardingProfile({
    this.goal,
    this.experience,
    List<String>? equipment,
    this.daysPerWeek,
    List<int>? preferredWeekdays,
    this.birthday,
    this.heightCm,
    this.weightKg,
    this.artworkAvatarId,
    this.skipped = false,
    this.completed = false,
    this.completedAt,
    this.pending = false,
  })  : equipment = List<String>.unmodifiable(equipment ?? const []),
        preferredWeekdays =
            List<int>.unmodifiable(preferredWeekdays ?? const []);

  factory OnboardingProfile.fromJson(Map<String, dynamic> json) {
    final rawEquipment = json['equipment'];
    final rawWeekdays = json['preferredWeekdays'];
    return OnboardingProfile(
      goal: _stringOrNull(json['goal']),
      experience: _stringOrNull(json['experience']),
      equipment: rawEquipment is List
          ? rawEquipment.map((e) => e.toString()).toList()
          : const [],
      daysPerWeek: _intOrNull(json['daysPerWeek']),
      preferredWeekdays: rawWeekdays is List
          ? rawWeekdays
              .map(_intOrNull)
              .whereType<int>()
              .where((d) => d >= 1 && d <= 7)
              .toList()
          : const [],
      birthday: _stringOrNull(json['birthday']),
      heightCm: _doubleOrNull(json['heightCm']),
      weightKg: _doubleOrNull(json['weightKg']),
      artworkAvatarId: _stringOrNull(json['artworkAvatarId']),
      skipped: json['skipped'] == true,
      completed: json['completed'] == true,
      completedAt: _stringOrNull(json['completedAt']),
      pending: json['pending'] == true,
    );
  }

  /// FAT_LOSS | MUSCLE_BUILDING | STRENGTH | ENDURANCE
  String? goal;

  /// BEGINNER | INTERMEDIATE | ADVANCED
  String? experience;

  /// GYM | HOME | DUMBBELLS | BODYWEIGHT
  final List<String> equipment;

  /// 1–7 training days per week.
  int? daysPerWeek;

  /// ISO weekdays, 1 = Monday … 7 = Sunday.
  final List<int> preferredWeekdays;

  /// ISO date `YYYY-MM-DD`.
  String? birthday;

  double? heightCm;
  double? weightKg;

  /// One of the six bundled FORGE artwork avatars. This is **not** the
  /// member's profile photo and is never sent as `avatarUrl`.
  String? artworkAvatarId;

  bool skipped;
  bool completed;
  String? completedAt;

  /// Set immediately after sign-up so an interrupted onboarding resumes on
  /// the next sign-in, even though the server has no completion field.
  bool pending;

  bool get isFinished => completed && !pending;

  Map<String, dynamic> toJson() => {
        'goal': goal,
        'experience': experience,
        'equipment': equipment,
        'daysPerWeek': daysPerWeek,
        'preferredWeekdays': preferredWeekdays,
        'birthday': birthday,
        'heightCm': heightCm,
        'weightKg': weightKg,
        'artworkAvatarId': artworkAvatarId,
        'skipped': skipped,
        'completed': completed,
        'completedAt': completedAt,
        'pending': pending,
      };

  static String? _stringOrNull(Object? value) {
    final text = value?.toString().trim();
    return text == null || text.isEmpty ? null : text;
  }

  static int? _intOrNull(Object? value) {
    if (value is int) return value;
    if (value is num) return value.toInt();
    return int.tryParse(value?.toString() ?? '');
  }

  static double? _doubleOrNull(Object? value) {
    if (value is num) return value.toDouble();
    return double.tryParse(value?.toString() ?? '');
  }
}
