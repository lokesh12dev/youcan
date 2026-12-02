enum UserRole {
  client('CLIENT', 'Member / Client', 'Personal workouts, exercises, nutrition & progress'),
  trainer('TRAINER', 'Personal Trainer', 'Phase 2 Coaching Workspace (Deferred)'),
  owner('OWNER', 'Gym Owner', 'Phase 2 Gym Management (Deferred)');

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
    this.preferredTheme = 'SYSTEM',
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
      };

  factory ForgeSession.fromJson(Map<String, dynamic> json) {
    return ForgeSession(
      userId: (json['id'] ?? '').toString(),
      userName: (json['name'] ?? 'Forge Member').toString(),
      email: json['email']?.toString(),
      phone: json['phone']?.toString(),
      activeGymId: json['activeGymId']?.toString(),
      role: UserRole.fromApi(json['role']?.toString()),
      hidePhoneNumber: json['hidePhoneNumber'] != false,
      preferredUnits: (json['preferredUnits'] ?? 'METRIC').toString(),
      preferredTheme: (json['preferredTheme'] ?? 'SYSTEM').toString(),
    );
  }
}
