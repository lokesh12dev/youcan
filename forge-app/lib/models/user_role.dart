enum UserRole {
  client('CLIENT', 'Member / Client', 'Personal workouts, exercises, nutrition & progress'),
  trainer('TRAINER', 'Personal Trainer', 'Coaching workspace, programs & client accountability'),
  owner('OWNER', 'Gym Owner', 'Multi-branch CRM, memberships & finance operations');

  const UserRole(this.apiValue, this.label, this.subtitle);
  final String apiValue;
  final String label;
  final String subtitle;

  static UserRole fromApi(String? value) {
    return UserRole.values.firstWhere(
      (r) => r.apiValue == value,
      orElse: () => UserRole.client,
    );
  }
}

class ForgeSession {
  ForgeSession({
    required this.userId,
    required this.userName,
    required this.role,
    this.email,
    this.phone,
    this.activeGymId,
    this.hidePhoneNumber = true,
    this.preferredUnits = 'METRIC',
    this.preferredTheme = 'DARK',
    this.onboardingGoal,
    this.onboardingExperience,
    this.onboardingDaysPerWeek,
    this.onboardingBirthday,
    this.heightCm,
    this.weightKg,
    this.artworkAvatarId,
    this.onboardingCompleted = false,
  });

  final String userId;
  String userName;
  final String? email;
  final String? phone;
  final String? activeGymId;
  UserRole role;
  bool hidePhoneNumber;
  String preferredUnits;
  String preferredTheme;
  String? onboardingGoal;
  String? onboardingExperience;
  int? onboardingDaysPerWeek;
  String? onboardingBirthday;
  double? heightCm;
  double? weightKg;
  String? artworkAvatarId;
  bool onboardingCompleted;

  Map<String, dynamic> toJson() => {
        'id': userId,
        'name': userName,
        'email': email,
        'phone': phone,
        'activeGymId': activeGymId,
        'role': role.apiValue,
        'hidePhoneNumber': hidePhoneNumber,
        'preferredUnits': preferredUnits,
        'preferredTheme': preferredTheme,
        'onboardingGoal': onboardingGoal,
        'onboardingExperience': onboardingExperience,
        'onboardingDaysPerWeek': onboardingDaysPerWeek,
        'onboardingBirthday': onboardingBirthday,
        'heightCm': heightCm,
        'weightKg': weightKg,
        'artworkAvatarId': artworkAvatarId,
        'onboardingCompleted': onboardingCompleted,
      };

  factory ForgeSession.fromJson(Map<String, dynamic> json) {
    return ForgeSession(
      userId: (json['id'] ?? '').toString(),
      userName: (json['name'] ?? 'YOUCAN Member').toString(),
      email: json['email']?.toString(),
      phone: json['phone']?.toString(),
      activeGymId: json['activeGymId']?.toString(),
      role: UserRole.fromApi(json['role']?.toString()),
      hidePhoneNumber: json['hidePhoneNumber'] != false,
      preferredUnits: (json['preferredUnits'] ?? 'METRIC').toString(),
      preferredTheme: (json['preferredTheme'] ?? 'DARK').toString(),
      onboardingGoal: json['onboardingGoal']?.toString(),
      onboardingExperience: json['onboardingExperience']?.toString(),
      onboardingDaysPerWeek: (json['onboardingDaysPerWeek'] as num?)?.toInt(),
      onboardingBirthday: json['onboardingBirthday']?.toString(),
      heightCm: (json['heightCm'] as num?)?.toDouble(),
      weightKg: (json['weightKg'] as num?)?.toDouble(),
      artworkAvatarId: json['artworkAvatarId']?.toString(),
      onboardingCompleted: json['onboardingCompleted'] == true,
    );
  }
}
