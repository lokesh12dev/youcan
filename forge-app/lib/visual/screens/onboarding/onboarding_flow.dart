import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/storage/offline_vault.dart';
import '../../../core/storage/sync_service.dart';
import '../../../models/onboarding_profile.dart';
import '../../../models/user_role.dart';
import '../../../services/api_client.dart';
import '../../tokens/forge_assets.dart';
import '../../tokens/forge_visual_tokens.dart';
import '../../widgets/forge_components.dart';
import '../../widgets/forge_icon.dart';

/// Six-step member setup derived from ref_08 ("Choose your avatar", step 1/6)
/// and the birthday step on the same sheet.
///
/// Persistence rules:
/// * `name` and `preferredUnits` are real `PATCH /auth/me` fields and are
///   synced through [SyncService.queuePreferenceUpdate] (queued offline).
/// * Everything else is stored in the encrypted [OfflineVault] only and is
///   labelled as device-only throughout the flow. No fake profile fields are
///   sent to the backend.
/// * The six bundled portraits are app artwork, never the member's account
///   photo. Photo upload stays unavailable until the backend contract ships
///   (see `docs/workstream-b/B2_BACKEND_DEPENDENCIES.md`, D2).
class OnboardingFlow extends StatefulWidget {
  const OnboardingFlow({
    super.key,
    required this.session,
    required this.vault,
    required this.sync,
    required this.onCompleted,
  });

  final ForgeSession session;
  final OfflineVault vault;
  final SyncService sync;
  final Future<void> Function(ForgeSession updated) onCompleted;

  @override
  State<OnboardingFlow> createState() => _OnboardingFlowState();
}

enum _Step { goal, experience, equipment, schedule, body, avatar, review }

class _GoalOption {
  const _GoalOption(this.value, this.label, this.description, this.icon);

  final String value;
  final String label;
  final String description;
  final String icon;
}

const _goalOptions = <_GoalOption>[
  _GoalOption(
    'FAT_LOSS',
    'Lose fat',
    'Higher-density sessions with steady cardio.',
    ForgeAssets.iTimer,
  ),
  _GoalOption(
    'MUSCLE_BUILDING',
    'Build muscle',
    'Structured hypertrophy with progressive overload.',
    ForgeAssets.iDumbbell,
  ),
  _GoalOption(
    'STRENGTH',
    'Get stronger',
    'Heavy compound lifts and lower rep ranges.',
    ForgeAssets.iBarbell,
  ),
  _GoalOption(
    'ENDURANCE',
    'Endurance',
    'Longer sessions that build work capacity.',
    ForgeAssets.iActivity,
  ),
];

class _ExperienceOption {
  const _ExperienceOption(this.value, this.label, this.description);

  final String value;
  final String label;
  final String description;
}

const _experienceOptions = <_ExperienceOption>[
  _ExperienceOption(
    'BEGINNER',
    'Beginner',
    'New to structured training, or returning after a long break.',
  ),
  _ExperienceOption(
    'INTERMEDIATE',
    'Intermediate',
    'Six months or more of consistent, structured lifting.',
  ),
  _ExperienceOption(
    'ADVANCED',
    'Advanced',
    'Years of progressive training with confident technique.',
  ),
];

class _EquipmentOption {
  const _EquipmentOption(this.value, this.label, this.description, this.icon);

  final String value;
  final String label;
  final String description;
  final String icon;
}

const _equipmentOptions = <_EquipmentOption>[
  _EquipmentOption(
    'GYM',
    'Full gym',
    'Barbells, racks, machines and cables.',
    ForgeAssets.iBarbell,
  ),
  _EquipmentOption(
    'HOME',
    'Home space',
    'A bench and enough room to move.',
    ForgeAssets.iHome,
  ),
  _EquipmentOption(
    'DUMBBELLS',
    'Dumbbells',
    'Fixed or adjustable dumbbells.',
    ForgeAssets.iDumbbell,
  ),
  _EquipmentOption(
    'BODYWEIGHT',
    'Bodyweight',
    'No equipment needed.',
    ForgeAssets.iWeight,
  ),
];

class _AvatarOption {
  const _AvatarOption(this.id, this.asset);

  final String id;
  final String asset;
}

const _avatarOptions = <_AvatarOption>[
  _AvatarOption('avt_08_01', ForgeAssets.avatarManGrey),
  _AvatarOption('avt_08_02', ForgeAssets.avatarWomanPink),
  _AvatarOption('avt_08_03', ForgeAssets.avatarManHat),
  _AvatarOption('avt_08_04', ForgeAssets.avatarWomanTeal),
  _AvatarOption('avt_08_05', ForgeAssets.avatarManBeanie),
  _AvatarOption('avt_08_06', ForgeAssets.avatarManRed),
];

const _weekdayLabels = <int, String>{
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
};

class _OnboardingFlowState extends State<OnboardingFlow> {
  static const _stepCount = 6;

  final _nameController = TextEditingController();
  final _heightCmController = TextEditingController();
  final _weightController = TextEditingController();
  final _feetController = TextEditingController();
  final _inchesController = TextEditingController();

  _Step _step = _Step.goal;
  String? _goal;
  String? _experience;
  final Set<String> _equipment = {};
  int? _daysPerWeek;
  final Set<int> _weekdays = {};
  DateTime? _birthday;
  double? _heightCm;
  double? _weightKg;
  String _units = 'METRIC';
  String? _artworkAvatarId;
  bool _busy = false;
  String? _error;
  String? _bodyError;
  String? _scheduleHint;

  @override
  void initState() {
    super.initState();
    _nameController.text = widget.session.userName;
    _units = widget.session.preferredUnits == 'IMPERIAL'
        ? 'IMPERIAL'
        : 'METRIC';
    final saved = widget.vault.loadOnboarding(widget.session.userId);
    if (saved != null) {
      _restore(OnboardingProfile.fromJson(saved));
    }
  }

  @override
  void dispose() {
    _nameController.dispose();
    _heightCmController.dispose();
    _weightController.dispose();
    _feetController.dispose();
    _inchesController.dispose();
    super.dispose();
  }

  void _restore(OnboardingProfile profile) {
    _goal = _knownGoal(profile.goal);
    _experience = _knownExperience(profile.experience);
    _equipment.addAll(
      profile.equipment.where((value) => _knownEquipment(value) != null),
    );
    if (profile.daysPerWeek != null &&
        profile.daysPerWeek! >= 1 &&
        profile.daysPerWeek! <= 7) {
      _daysPerWeek = profile.daysPerWeek;
    }
    _weekdays.addAll(profile.preferredWeekdays);
    _birthday = _parseDate(profile.birthday);
    _heightCm = profile.heightCm;
    _weightKg = profile.weightKg;
    _artworkAvatarId = _avatarOptions.any((a) => a.id == profile.artworkAvatarId)
        ? profile.artworkAvatarId
        : null;
    if (_heightCm != null && _heightCm! > 0) _writeHeight(_heightCm!);
    if (_weightKg != null && _weightKg! > 0) _writeWeight(_weightKg!);
  }

  // --------------------------------------------------------------- inputs
  String? _knownGoal(String? value) =>
      _goalOptions.any((o) => o.value == value) ? value : null;

  String? _knownExperience(String? value) =>
      _experienceOptions.any((o) => o.value == value) ? value : null;

  String? _knownEquipment(String? value) =>
      _equipmentOptions.any((o) => o.value == value) ? value : null;

  String _formatDecimal(double value) {
    if (value == value.roundToDouble()) return value.round().toString();
    return value.toStringAsFixed(1);
  }

  void _writeHeight(double cm) {
    if (_units == 'IMPERIAL') {
      final totalInches = cm / 2.54;
      var feet = totalInches ~/ 12;
      var inches = (totalInches - feet * 12).round();
      if (inches == 12) {
        feet += 1;
        inches = 0;
      }
      _feetController.text = '$feet';
      _inchesController.text = '$inches';
      _heightCmController.clear();
    } else {
      _heightCmController.text = _formatDecimal(cm);
      _feetController.clear();
      _inchesController.clear();
    }
  }

  void _writeWeight(double kg) {
    final value = _units == 'IMPERIAL' ? kg * 2.2046226218 : kg;
    _weightController.text = _formatDecimal(value);
  }

  double? _readCurrentHeightCm() {
    if (_units == 'IMPERIAL') {
      final feet = int.tryParse(_feetController.text.trim());
      final inches = double.tryParse(_inchesController.text.trim());
      if (feet == null && inches == null) return null;
      return ((feet ?? 0) * 12 + (inches ?? 0)) * 2.54;
    }
    return double.tryParse(_heightCmController.text.trim());
  }

  double? _readCurrentWeightKg() {
    final value = double.tryParse(_weightController.text.trim());
    if (value == null) return null;
    return _units == 'IMPERIAL' ? value * 0.45359237 : value;
  }

  void _changeUnits(String next) {
    if (next == _units) return;
    final cm = _readCurrentHeightCm();
    final kg = _readCurrentWeightKg();
    setState(() {
      _units = next;
      _heightCmController.clear();
      _feetController.clear();
      _inchesController.clear();
      _weightController.clear();
      _bodyError = null;
      if (cm != null && cm > 0) _writeHeight(cm);
      if (kg != null && kg > 0) _writeWeight(kg);
    });
  }

  bool _captureBody() {
    double? cm;
    double? kg;
    String? error;
    if (_units == 'IMPERIAL') {
      final feetText = _feetController.text.trim();
      final inchesText = _inchesController.text.trim();
      if (feetText.isNotEmpty || inchesText.isNotEmpty) {
        final feet = int.tryParse(feetText);
        final inches = double.tryParse(inchesText);
        if (feet == null ||
            inches == null ||
            feet < 3 ||
            feet > 8 ||
            inches < 0 ||
            inches >= 12) {
          error = 'Enter a height between 3 ft and 8 ft 2 in.';
        } else {
          cm = (feet * 12 + inches) * 2.54;
          if (cm < 80 || cm > 250) {
            error = 'Enter a height between 3 ft and 8 ft 2 in.';
          }
        }
      }
      final weightText = _weightController.text.trim();
      if (error == null && weightText.isNotEmpty) {
        final lb = double.tryParse(weightText);
        if (lb == null || lb < 55 || lb > 772) {
          error = 'Enter a weight between 55 and 772 lb.';
        } else {
          kg = lb * 0.45359237;
        }
      }
    } else {
      final heightText = _heightCmController.text.trim();
      if (heightText.isNotEmpty) {
        final value = double.tryParse(heightText);
        if (value == null || value < 80 || value > 250) {
          error = 'Enter a height between 80 and 250 cm.';
        } else {
          cm = value;
        }
      }
      final weightText = _weightController.text.trim();
      if (error == null && weightText.isNotEmpty) {
        final value = double.tryParse(weightText);
        if (value == null || value < 25 || value > 350) {
          error = 'Enter a weight between 25 and 350 kg.';
        } else {
          kg = value;
        }
      }
    }
    if (error != null) {
      setState(() => _bodyError = error);
      return false;
    }
    setState(() {
      _bodyError = null;
      _heightCm = cm;
      _weightKg = kg;
    });
    return true;
  }

  bool get _canContinue => switch (_step) {
        _Step.goal => _goal != null,
        _Step.experience => _experience != null,
        _Step.equipment => _equipment.isNotEmpty,
        _Step.schedule => _daysPerWeek != null,
        _Step.body => true,
        _Step.avatar => true,
        _Step.review => _nameController.text.trim().isNotEmpty,
      };

  void _next() {
    if (_step == _Step.body && !_captureBody()) return;
    if (_step == _Step.review) {
      _finish();
      return;
    }
    setState(() {
      _error = null;
      _step = _Step.values[_step.index + 1];
    });
  }

  void _back() {
    if (_step.index == 0 || _busy) return;
    setState(() {
      _error = null;
      _step = _Step.values[_step.index - 1];
    });
  }

  void _setDays(int value) {
    setState(() {
      _daysPerWeek = value;
      _scheduleHint = null;
      if (_weekdays.length > value) {
        final sorted = _weekdays.toList()..sort();
        _weekdays
          ..clear()
          ..addAll(sorted.take(value));
      }
    });
  }

  void _toggleWeekday(int day) {
    if (_weekdays.contains(day)) {
      setState(() {
        _weekdays.remove(day);
        _scheduleHint = null;
      });
      return;
    }
    final limit = _daysPerWeek ?? 7;
    if (_weekdays.length >= limit) {
      setState(() {
        _scheduleHint =
            'You chose $limit training ${limit == 1 ? 'day' : 'days'}. '
            'Deselect one before adding another.';
      });
      return;
    }
    setState(() {
      _weekdays.add(day);
      _scheduleHint = null;
    });
  }

  Future<void> _pickBirthday() async {
    FocusScope.of(context).unfocus();
    final now = DateTime.now();
    final last = DateTime(now.year - 13, now.month, now.day);
    final initial = _birthday ?? DateTime(now.year - 25, now.month, now.day);
    final picked = await showDatePicker(
      context: context,
      initialDate: initial.isAfter(last) ? last : initial,
      firstDate: DateTime(1920),
      lastDate: last,
      helpText: 'Select birthday',
      builder: (_, child) => Theme(
        data: ThemeData(
          useMaterial3: true,
          colorScheme: ColorScheme.fromSeed(
            seedColor: ForgeVisual.lime,
            brightness: Brightness.dark,
          ),
        ),
        child: child!,
      ),
    );
    if (picked != null && mounted) {
      setState(() => _birthday = picked);
    }
  }

  // ------------------------------------------------------------ completion
  OnboardingProfile _buildProfile({
    required bool skipped,
    required bool pending,
  }) {
    return OnboardingProfile(
      goal: _goal,
      experience: _experience,
      equipment: _equipment.toList(),
      daysPerWeek: _daysPerWeek,
      preferredWeekdays: _weekdays.toList()..sort(),
      birthday: _birthday == null ? null : _dateKey(_birthday!),
      heightCm: _heightCm,
      weightKg: _weightKg,
      artworkAvatarId: _artworkAvatarId,
      skipped: skipped,
      completed: !pending,
      completedAt: pending ? null : _nowIso(),
      pending: pending,
    );
  }

  Future<void> _finish() async {
    if (_busy) return;
    FocusScope.of(context).unfocus();
    if (!_captureBody()) {
      setState(() => _step = _Step.body);
      return;
    }
    final name = _nameController.text.trim();
    if (name.isEmpty || name.runes.length > 80) {
      setState(() => _error = 'Enter a display name of up to 80 characters.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final updated = widget.session;
    final nameChanged = name != updated.userName;
    final unitsChanged = _units != updated.preferredUnits;
    try {
      if (nameChanged || unitsChanged) {
        // Network failures are persisted to the encrypted outbox and replayed
        // by SyncService. Other API errors keep the member on this screen.
        await widget.sync.queuePreferenceUpdate(updated.userId, {
          'name': name,
          'preferredUnits': _units,
        });
        updated.userName = name;
        updated.preferredUnits = _units;
      }
      final profile = _buildProfile(skipped: false, pending: false);
      await widget.vault.saveOnboarding(updated.userId, profile.toJson());
      if (!mounted) return;
      await widget.onCompleted(updated);
      if (mounted) setState(() => _busy = false);
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = error.isNetworkError
            ? 'Couldn’t reach Forge. Check your connection and try again.'
            : error.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = 'Couldn’t save your setup. Please try again.';
      });
    }
  }

  Future<void> _confirmSkip() async {
    if (_busy) return;
    final skip = await showDialog<bool>(
      context: context,
      builder: (context) => Theme(
        data: ThemeData(
          useMaterial3: true,
          colorScheme: ColorScheme.fromSeed(
            seedColor: ForgeVisual.lime,
            brightness: Brightness.dark,
          ),
        ),
        child: AlertDialog(
          backgroundColor: ForgeVisual.surfaceHigh,
          title: const Text('Skip setup for now?'),
          content: const Text(
            'Your plan won’t be personalized yet. You can finish setup later '
            'from Settings → Training Setup.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Keep setting up'),
            ),
            TextButton(
              key: const Key('onboarding-skip-confirm'),
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text('Skip for now'),
            ),
          ],
        ),
      ),
    );
    if (skip != true || !mounted) return;
    setState(() => _busy = true);
    try {
      final profile = _buildProfile(skipped: true, pending: false);
      await widget.vault.saveOnboarding(
        widget.session.userId,
        profile.toJson(),
      );
      if (!mounted) return;
      await widget.onCompleted(widget.session);
      if (mounted) setState(() => _busy = false);
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = 'Couldn’t save your progress on this device. Try again.';
      });
    }
  }

  // ------------------------------------------------------------------ UI
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: ForgeVisual.canvas,
      resizeToAvoidBottomInset: true,
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Column(
              children: [
                _buildTopBar(),
                _buildProgress(),
                Expanded(
                  child: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 220),
                    switchInCurve: Curves.easeOutCubic,
                    switchOutCurve: Curves.easeInCubic,
                    child: SingleChildScrollView(
                      key: ValueKey(_step),
                      padding: const EdgeInsets.fromLTRB(20, 10, 20, 24),
                      child: _buildStep(),
                    ),
                  ),
                ),
                _buildFooter(),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildTopBar() {
    final label = _step == _Step.review
        ? 'FINAL STEP'
        : 'STEP ${_step.index + 1} / $_stepCount';
    return Padding(
      padding: const EdgeInsets.fromLTRB(6, 6, 6, 0),
      child: Row(
        children: [
          IconButton(
            key: const Key('onboarding-back-btn'),
            onPressed: _step == _Step.goal || _busy ? null : _back,
            icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 18),
            color: ForgeVisual.textSecondary,
            disabledColor: Colors.transparent,
            tooltip: 'Back',
          ),
          Expanded(
            child: Center(
              child: Text(
                label,
                style: ForgeVisual.overline.copyWith(
                  color: ForgeVisual.lime,
                  letterSpacing: 1.6,
                ),
              ),
            ),
          ),
          SizedBox(
            width: 64,
            child: TextButton(
              key: const Key('onboarding-skip-btn'),
              onPressed: _busy ? null : _confirmSkip,
              style: TextButton.styleFrom(
                foregroundColor: ForgeVisual.textSecondary,
                padding: EdgeInsets.zero,
              ),
              child: Text(
                'Skip',
                style: ForgeVisual.label.copyWith(
                  color: ForgeVisual.textSecondary,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildProgress() {
    final active = _step == _Step.review ? _stepCount - 1 : _step.index;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 10, 20, 0),
      child: Row(
        children: List.generate(_stepCount, (index) {
          return Expanded(
            child: Container(
              height: 3,
              margin: EdgeInsets.only(right: index == _stepCount - 1 ? 0 : 5),
              decoration: BoxDecoration(
                color: index <= active
                    ? ForgeVisual.lime
                    : ForgeVisual.hairline,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          );
        }),
      ),
    );
  }

  Widget _buildStep() {
    return switch (_step) {
      _Step.goal => _buildGoalStep(),
      _Step.experience => _buildExperienceStep(),
      _Step.equipment => _buildEquipmentStep(),
      _Step.schedule => _buildScheduleStep(),
      _Step.body => _buildBodyStep(),
      _Step.avatar => _buildAvatarStep(),
      _Step.review => _buildReviewStep(),
    };
  }

  Widget _heading(String title, String subtitle) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: ForgeVisual.display.copyWith(fontSize: 30, height: 1.1),
        ),
        const SizedBox(height: 10),
        Text(
          subtitle,
          style: ForgeVisual.bodyMuted.copyWith(fontSize: 14, height: 1.45),
        ),
        const SizedBox(height: 22),
      ],
    );
  }

  Widget _buildGoalStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _heading(
          'What are you training for?',
          'Pick the outcome that should shape your weekly plan. '
              'You can change it later.',
        ),
        for (final option in _goalOptions) ...[
          _choiceCard(
            key: Key('onboarding-goal-${option.value}'),
            selected: _goal == option.value,
            onTap: () => setState(() => _goal = option.value),
            leading: _iconBox(option.icon, selected: _goal == option.value),
            title: option.label,
            description: option.description,
          ),
          const SizedBox(height: 10),
        ],
      ],
    );
  }

  Widget _buildExperienceStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _heading(
          'How much lifting experience do you have?',
          'This changes how much volume and technique guidance we show.',
        ),
        for (var index = 0; index < _experienceOptions.length; index++) ...[
          _choiceCard(
            key: Key(
              'onboarding-experience-${_experienceOptions[index].value}',
            ),
            selected:
                _experience == _experienceOptions[index].value,
            onTap: () => setState(
              () => _experience = _experienceOptions[index].value,
            ),
            leading: _numberBox(index + 1),
            title: _experienceOptions[index].label,
            description: _experienceOptions[index].description,
          ),
          const SizedBox(height: 10),
        ],
      ],
    );
  }

  Widget _buildEquipmentStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _heading(
          'What equipment can you train with?',
          'Select everything you can reasonably access. Choose at least one.',
        ),
        for (final option in _equipmentOptions) ...[
          _choiceCard(
            key: Key('onboarding-equipment-${option.value}'),
            selected: _equipment.contains(option.value),
            onTap: () {
              setState(() {
                if (!_equipment.remove(option.value)) {
                  _equipment.add(option.value);
                }
              });
            },
            leading: _iconBox(
              option.icon,
              selected: _equipment.contains(option.value),
            ),
            title: option.label,
            description: option.description,
            trailing: _checkbox(selected: _equipment.contains(option.value)),
          ),
          const SizedBox(height: 10),
        ],
      ],
    );
  }

  Widget _buildScheduleStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _heading(
          'How often can you train?',
          'Choose a weekly rhythm you can keep. Consistency matters more than '
              'the perfect split.',
        ),
        Text(
          'TRAINING DAYS PER WEEK',
          style: ForgeVisual.overline.copyWith(color: ForgeVisual.textTertiary),
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: List.generate(7, (index) {
            final day = index + 1;
            return ForgeFilterChip(
              day == 1 ? '1 day' : '$day days',
              key: Key('onboarding-days-$day'),
              selected: _daysPerWeek == day,
              onTap: () => _setDays(day),
            );
          }),
        ),
        const SizedBox(height: 26),
        Text(
          'PREFERRED DAYS (OPTIONAL)',
          style: ForgeVisual.overline.copyWith(color: ForgeVisual.textTertiary),
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: _weekdayLabels.entries.map((entry) {
            final selected = _weekdays.contains(entry.key);
            return ForgeFilterChip(
              entry.value,
              key: Key('onboarding-weekday-${entry.key}'),
              selected: selected,
              onTap: () => _toggleWeekday(entry.key),
            );
          }).toList(),
        ),
        if (_scheduleHint != null) ...[
          const SizedBox(height: 10),
          Text(
            _scheduleHint!,
            style: ForgeVisual.bodyMuted.copyWith(
              fontSize: 12.5,
              color: ForgeVisual.rose,
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildBodyStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _heading(
          'A few body details',
          'Optional. These stay in this device’s encrypted vault — they are '
              'not sent to the server.',
        ),
        Text(
          'UNITS',
          style: ForgeVisual.overline.copyWith(color: ForgeVisual.textTertiary),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: _unitButton(
                key: const Key('onboarding-units-METRIC'),
                label: 'Metric',
                detail: 'kg · cm',
                selected: _units == 'METRIC',
                onTap: () => _changeUnits('METRIC'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _unitButton(
                key: const Key('onboarding-units-IMPERIAL'),
                label: 'Imperial',
                detail: 'lb · ft',
                selected: _units == 'IMPERIAL',
                onTap: () => _changeUnits('IMPERIAL'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 24),
        _fieldLabel('Date of birth'),
        const SizedBox(height: 8),
        InkWell(
          key: const Key('onboarding-birthday-btn'),
          onTap: _pickBirthday,
          borderRadius: BorderRadius.circular(ForgeVisual.rMd),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
            decoration: _fieldBoxDecoration(),
            child: Row(
              children: [
                ForgeIcon(
                  ForgeAssets.iCalendar,
                  size: 18,
                  color: ForgeVisual.textSecondary,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    _birthday == null
                        ? 'Not set'
                        : _formatDate(_birthday!),
                    style: ForgeVisual.body.copyWith(
                      color: _birthday == null
                          ? ForgeVisual.textTertiary
                          : ForgeVisual.textPrimary,
                      fontSize: 15,
                    ),
                  ),
                ),
                const Icon(
                  Icons.chevron_right_rounded,
                  color: ForgeVisual.textTertiary,
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 20),
        _fieldLabel('Height'),
        const SizedBox(height: 8),
        if (_units == 'IMPERIAL')
          Row(
            children: [
              Expanded(
                child: _numberField(
                  key: const Key('onboarding-height-feet'),
                  controller: _feetController,
                  hint: '5',
                  suffix: 'ft',
                  integer: true,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _numberField(
                  key: const Key('onboarding-height-inches'),
                  controller: _inchesController,
                  hint: '10',
                  suffix: 'in',
                  integer: false,
                ),
              ),
            ],
          )
        else
          _numberField(
            key: const Key('onboarding-height-cm'),
            controller: _heightCmController,
            hint: '178',
            suffix: 'cm',
            integer: false,
          ),
        const SizedBox(height: 20),
        _fieldLabel('Weight'),
        const SizedBox(height: 8),
        _numberField(
          key: const Key('onboarding-weight'),
          controller: _weightController,
          hint: _units == 'IMPERIAL' ? '165' : '74',
          suffix: _units == 'IMPERIAL' ? 'lb' : 'kg',
          integer: false,
        ),
        if (_bodyError != null) ...[
          const SizedBox(height: 12),
          Text(
            _bodyError!,
            style: ForgeVisual.bodyMuted.copyWith(
              fontSize: 12.5,
              color: ForgeVisual.rose,
            ),
          ),
        ],
        const SizedBox(height: 14),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(
              Icons.lock_outline_rounded,
              size: 15,
              color: ForgeVisual.textTertiary,
            ),
            const SizedBox(width: 6),
            Expanded(
              child: Text(
                'Birthday, height and weight are saved on this device only.',
                style: ForgeVisual.bodyMuted.copyWith(
                  fontSize: 12,
                  color: ForgeVisual.textTertiary,
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildAvatarStep() {
    final initials = _initials;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _heading(
          'Choose your avatar',
          'Pick FORGE artwork for this device, or keep your initials.',
        ),
        Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 22),
          decoration: BoxDecoration(
            color: ForgeVisual.surface,
            borderRadius: BorderRadius.circular(ForgeVisual.rLg),
            border: Border.all(color: ForgeVisual.hairline),
          ),
          child: Wrap(
            spacing: 16,
            runSpacing: 16,
            alignment: WrapAlignment.center,
            children: [
              for (final avatar in _avatarOptions)
                _avatarChoice(
                  key: Key('onboarding-avatar-${avatar.id}'),
                  selected: _artworkAvatarId == avatar.id,
                  onTap: () =>
                      setState(() => _artworkAvatarId = avatar.id),
                  child: ForgePhoto(avatar.asset),
                ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        InkWell(
          key: const Key('onboarding-avatar-initials'),
          onTap: () => setState(() => _artworkAvatarId = null),
          borderRadius: BorderRadius.circular(ForgeVisual.rMd),
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: ForgeVisual.canvasRaised,
              borderRadius: BorderRadius.circular(ForgeVisual.rMd),
              border: Border.all(
                color: _artworkAvatarId == null
                    ? ForgeVisual.lime
                    : ForgeVisual.hairline,
                width: _artworkAvatarId == null ? 1.5 : 1,
              ),
            ),
            child: Row(
              children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: const BoxDecoration(
                    color: ForgeVisual.limeMuted,
                    shape: BoxShape.circle,
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    initials,
                    style: ForgeVisual.label.copyWith(
                      color: ForgeVisual.lime,
                      fontSize: 14,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'Use my initials',
                    style: ForgeVisual.body.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                if (_artworkAvatarId == null)
                  const Icon(
                    Icons.check_circle_rounded,
                    color: ForgeVisual.lime,
                    size: 20,
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 24),
        Center(
          child: Column(
            children: [
              GestureDetector(
                key: const Key('onboarding-photo-btn'),
                behavior: HitTestBehavior.opaque,
                onTap: _showPhotoUnavailable,
                child: CustomPaint(
                  painter: const _DashedCirclePainter(
                    color: ForgeVisual.textTertiary,
                  ),
                  child: const SizedBox(
                    width: 74,
                    height: 74,
                    child: Icon(
                      Icons.add_rounded,
                      color: ForgeVisual.textSecondary,
                      size: 24,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Text(
                'Add your own photo',
                style: ForgeVisual.body.copyWith(
                  fontWeight: FontWeight.w600,
                  fontSize: 13.5,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Text(
          'These six portraits are bundled FORGE artwork, not your account '
          'photo. They never leave this device.',
          textAlign: TextAlign.center,
          style: ForgeVisual.bodyMuted.copyWith(
            fontSize: 12,
            color: ForgeVisual.textTertiary,
            height: 1.4,
          ),
        ),
      ],
    );
  }

  Widget _buildReviewStep() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _heading(
          'Ready to build?',
          'Check your setup. Only your display name and units sync to your '
              'account today.',
        ),
        _fieldLabel('Display name'),
        const SizedBox(height: 8),
        TextField(
          key: const Key('onboarding-name-field'),
          controller: _nameController,
          enabled: !_busy,
          maxLength: 80,
          onChanged: (_) => setState(() => _error = null),
          style: ForgeVisual.body.copyWith(
            color: ForgeVisual.textPrimary,
            fontSize: 15,
          ),
          cursorColor: ForgeVisual.lime,
          decoration: _inputDecoration(
            hint: 'Your name',
            counterText: '',
          ),
        ),
        const SizedBox(height: 20),
        ForgeCard(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          child: Column(
            children: [
              _summaryRow('Goal', _goalLabel(_goal)),
              _summaryRow('Experience', _experienceLabel(_experience)),
              _summaryRow('Equipment', _equipmentSummary()),
              _summaryRow('Schedule', _scheduleSummary()),
              _summaryRow('Body details', _bodySummary()),
              _summaryRow(
                'Units',
                _units == 'METRIC' ? 'Metric (kg / cm)' : 'Imperial (lb / ft)',
              ),
              _summaryRow('Avatar', _avatarSummary()),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: ForgeVisual.surface,
            borderRadius: BorderRadius.circular(ForgeVisual.rMd),
            border: Border.all(color: ForgeVisual.hairline),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(
                Icons.lock_outline_rounded,
                size: 16,
                color: ForgeVisual.textTertiary,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Goal, experience, equipment, schedule and body details are '
                  'stored in this device’s encrypted vault. They are not sent '
                  'to the server until the profile sync endpoint ships.',
                  style: ForgeVisual.bodyMuted.copyWith(
                    fontSize: 12,
                    height: 1.45,
                    color: ForgeVisual.textTertiary,
                  ),
                ),
              ),
            ],
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 14),
          ForgeErrorNotice(message: _error!),
        ],
      ],
    );
  }

  Widget _buildFooter() {
    final note = switch (_step) {
      _Step.avatar =>
        'FORGE artwork only — not your account photo. Photo upload needs '
            'backend support.',
      _Step.review =>
        'Display name and units sync to your account. Other answers stay on '
            'this device.',
      _ => 'Setup answers stay in this device’s encrypted vault until profile '
          'sync ships.',
    };
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
      decoration: BoxDecoration(
        color: ForgeVisual.canvas,
        border: Border(
          top: BorderSide(color: ForgeVisual.hairline.withValues(alpha: 0.55)),
        ),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            note,
            textAlign: TextAlign.center,
            style: ForgeVisual.bodyMuted.copyWith(
              fontSize: 11.5,
              height: 1.35,
              color: ForgeVisual.textTertiary,
            ),
          ),
          const SizedBox(height: 10),
          ForgePrimaryButton(
            key: Key(
              _step == _Step.review
                  ? 'onboarding-finish-btn'
                  : 'onboarding-continue-btn',
            ),
            label: _step == _Step.review ? 'Start training' : 'Continue',
            busy: _busy,
            onPressed: _canContinue && !_busy ? _next : null,
          ),
        ],
      ),
    );
  }

  // ------------------------------------------------------------ components
  Widget _choiceCard({
    required Key key,
    required bool selected,
    required VoidCallback onTap,
    required Widget leading,
    required String title,
    required String description,
    Widget? trailing,
  }) {
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        key: key,
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(ForgeVisual.rMd),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: selected ? ForgeVisual.limeMuted : ForgeVisual.surface,
              borderRadius: BorderRadius.circular(ForgeVisual.rMd),
              border: Border.all(
                color: selected ? ForgeVisual.lime : ForgeVisual.hairline,
                width: selected ? 1.5 : 1,
              ),
            ),
            child: Row(
              children: [
                leading,
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: ForgeVisual.body.copyWith(
                          fontWeight: FontWeight.w700,
                          fontSize: 15,
                          color: ForgeVisual.textPrimary,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        description,
                        style: ForgeVisual.bodyMuted.copyWith(
                          fontSize: 12.5,
                          height: 1.35,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                trailing ??
                    Icon(
                      selected
                          ? Icons.check_circle_rounded
                          : Icons.circle_outlined,
                      size: 20,
                      color: selected
                          ? ForgeVisual.lime
                          : ForgeVisual.textTertiary,
                    ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _iconBox(String icon, {required bool selected}) {
    return Container(
      width: 44,
      height: 44,
      decoration: BoxDecoration(
        color: selected ? ForgeVisual.lime : ForgeVisual.surfaceHigh,
        borderRadius: BorderRadius.circular(ForgeVisual.rSm),
      ),
      child: Center(
        child: ForgeIcon(
          icon,
          size: 20,
          color: selected ? ForgeVisual.onLime : ForgeVisual.textSecondary,
        ),
      ),
    );
  }

  Widget _numberBox(int value) {
    return Container(
      width: 44,
      height: 44,
      decoration: BoxDecoration(
        color: ForgeVisual.surfaceHigh,
        borderRadius: BorderRadius.circular(ForgeVisual.rSm),
      ),
      alignment: Alignment.center,
      child: Text(
        value.toString().padLeft(2, '0'),
        style: ForgeVisual.metric.copyWith(
          fontSize: 16,
          color: ForgeVisual.textSecondary,
        ),
      ),
    );
  }

  Widget _checkbox({required bool selected}) {
    return Container(
      width: 22,
      height: 22,
      decoration: BoxDecoration(
        color: selected ? ForgeVisual.lime : Colors.transparent,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(
          color: selected ? ForgeVisual.lime : ForgeVisual.textTertiary,
          width: 1.5,
        ),
      ),
      child: selected
          ? const Icon(
              Icons.check_rounded,
              size: 15,
              color: ForgeVisual.onLime,
            )
          : null,
    );
  }

  Widget _unitButton({
    required Key key,
    required String label,
    required String detail,
    required bool selected,
    required VoidCallback onTap,
  }) {
    return Material(
      key: key,
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(ForgeVisual.rMd),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
          decoration: BoxDecoration(
            color: selected ? ForgeVisual.lime : ForgeVisual.surface,
            borderRadius: BorderRadius.circular(ForgeVisual.rMd),
            border: Border.all(
              color: selected ? ForgeVisual.lime : ForgeVisual.hairline,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: ForgeVisual.body.copyWith(
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                  color: selected
                      ? ForgeVisual.onLime
                      : ForgeVisual.textPrimary,
                ),
              ),
              const SizedBox(height: 1),
              Text(
                detail,
                style: ForgeVisual.label.copyWith(
                  fontSize: 11,
                  color: selected
                      ? ForgeVisual.onLime.withValues(alpha: 0.7)
                      : ForgeVisual.textTertiary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _fieldLabel(String label) {
    return Text(
      label.toUpperCase(),
      style: ForgeVisual.overline.copyWith(color: ForgeVisual.textTertiary),
    );
  }

  BoxDecoration _fieldBoxDecoration() {
    return BoxDecoration(
      color: ForgeVisual.surface,
      borderRadius: BorderRadius.circular(ForgeVisual.rMd),
      border: Border.all(color: ForgeVisual.hairline),
    );
  }

  InputDecoration _inputDecoration({
    String? hint,
    String? suffix,
    String? counterText,
  }) {
    return InputDecoration(
      hintText: hint,
      hintStyle: const TextStyle(color: ForgeVisual.textTertiary),
      suffixText: suffix,
      suffixStyle: const TextStyle(
        color: ForgeVisual.textTertiary,
        fontSize: 13,
      ),
      counterText: counterText,
      filled: true,
      fillColor: ForgeVisual.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(ForgeVisual.rMd),
        borderSide: const BorderSide(color: ForgeVisual.hairline),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(ForgeVisual.rMd),
        borderSide: const BorderSide(color: ForgeVisual.lime, width: 1.5),
      ),
      disabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(ForgeVisual.rMd),
        borderSide: const BorderSide(color: ForgeVisual.hairline),
      ),
    );
  }

  Widget _numberField({
    required Key key,
    required TextEditingController controller,
    required String hint,
    required String suffix,
    required bool integer,
  }) {
    return TextField(
      key: key,
      controller: controller,
      enabled: !_busy,
      keyboardType: TextInputType.numberWithOptions(decimal: !integer),
      inputFormatters: [
        FilteringTextInputFormatter.allow(
          integer ? RegExp(r'[0-9]') : RegExp(r'[0-9.]'),
        ),
      ],
      style: ForgeVisual.body.copyWith(
        color: ForgeVisual.textPrimary,
        fontSize: 15,
      ),
      cursorColor: ForgeVisual.lime,
      decoration: _inputDecoration(hint: hint, suffix: suffix),
    );
  }

  Widget _avatarChoice({
    required Key key,
    required bool selected,
    required VoidCallback onTap,
    required Widget child,
  }) {
    return Semantics(
      button: true,
      selected: selected,
      label: 'FORGE avatar artwork',
      child: GestureDetector(
        key: key,
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          padding: const EdgeInsets.all(3),
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(
              color: selected ? ForgeVisual.lime : Colors.transparent,
              width: 3,
            ),
          ),
          child: ClipOval(
            child: SizedBox(width: 80, height: 80, child: child),
          ),
        ),
      ),
    );
  }

  String get _initials {
    final parts = _nameController.text
        .trim()
        .split(RegExp(r'\s+'))
        .where((part) => part.isNotEmpty)
        .toList();
    if (parts.isEmpty) return 'F';
    if (parts.length == 1) {
      return parts.first.substring(0, 1).toUpperCase();
    }
    return '${parts.first.substring(0, 1)}${parts.last.substring(0, 1)}'
        .toUpperCase();
  }

  Future<void> _showPhotoUnavailable() async {
    FocusScope.of(context).unfocus();
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: ForgeVisual.surfaceHigh,
      showDragHandle: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(ForgeVisual.rXl),
        ),
      ),
      builder: (context) {
        return SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 4, 24, 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Photo upload not available yet',
                  style: ForgeVisual.title.copyWith(fontSize: 21),
                ),
                const SizedBox(height: 8),
                Text(
                  'The profile endpoint does not accept an avatar yet. To '
                  'avoid pretending a stock face is you, FORGE artwork stays '
                  'on this device and your initials are used everywhere else.',
                  style: ForgeVisual.bodyMuted.copyWith(
                    fontSize: 13.5,
                    height: 1.5,
                  ),
                ),
                const SizedBox(height: 18),
                ForgePrimaryButton(
                  label: 'Got it',
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _summaryRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 9),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 104,
            child: Text(
              label,
              style: ForgeVisual.bodyMuted.copyWith(
                fontSize: 12.5,
                color: ForgeVisual.textTertiary,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.right,
              style: ForgeVisual.body.copyWith(
                fontSize: 13.5,
                color: ForgeVisual.textPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }

  String _goalLabel(String? value) {
    for (final option in _goalOptions) {
      if (option.value == value) return option.label;
    }
    return 'Not set';
  }

  String _experienceLabel(String? value) {
    for (final option in _experienceOptions) {
      if (option.value == value) return option.label;
    }
    return 'Not set';
  }

  String _equipmentSummary() {
    if (_equipment.isEmpty) return 'Not set';
    return _equipmentOptions
        .where((option) => _equipment.contains(option.value))
        .map((option) => option.label)
        .join(', ');
  }

  String _scheduleSummary() {
    if (_daysPerWeek == null) return 'Not set';
    final days = _daysPerWeek == 1 ? '1 day / week' : '$_daysPerWeek days / week';
    if (_weekdays.isEmpty) return days;
    final names = (_weekdays.toList()..sort())
        .map((day) => _weekdayLabels[day])
        .whereType<String>()
        .join(', ');
    return '$days\n$names';
  }

  String _bodySummary() {
    final parts = <String>[];
    if (_heightCm != null) {
      if (_units == 'IMPERIAL') {
        final totalInches = _heightCm! / 2.54;
        final feet = totalInches ~/ 12;
        final inches = (totalInches - feet * 12).round();
        parts.add('$feet ft ${inches == 12 ? 0 : inches} in');
      } else {
        parts.add('${_formatDecimal(_heightCm!)} cm');
      }
    }
    if (_weightKg != null) {
      final value = _units == 'IMPERIAL'
          ? _weightKg! * 2.2046226218
          : _weightKg!;
      parts.add(
        '${_formatDecimal(value)} ${_units == 'IMPERIAL' ? 'lb' : 'kg'}',
      );
    }
    if (_birthday != null) parts.add(_formatDate(_birthday!));
    return parts.isEmpty ? 'Not set' : parts.join(' · ');
  }

  String _avatarSummary() {
    if (_artworkAvatarId == null) return 'Initials';
    return 'FORGE artwork';
  }

  String _dateKey(DateTime date) =>
      '${date.year.toString().padLeft(4, '0')}-'
      '${date.month.toString().padLeft(2, '0')}-'
      '${date.day.toString().padLeft(2, '0')}';

  DateTime? _parseDate(String? value) {
    if (value == null || value.isEmpty) return null;
    return DateTime.tryParse(value);
  }

  String _formatDate(DateTime date) {
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    return '${date.day} ${months[date.month - 1]} ${date.year}';
  }

  String _nowIso() => DateTime.now().toUtc().toIso8601String();
}

class _DashedCirclePainter extends CustomPainter {
  const _DashedCirclePainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2;
    final radius = (size.shortestSide - 2) / 2;
    final center = size.center(Offset.zero);
    final circumference = 2 * math.pi * radius;
    const dash = 5.0;
    const gap = 5.0;
    final count = math.max(1, (circumference / (dash + gap)).floor());
    final sweep = 2 * math.pi / count;
    for (var index = 0; index < count; index++) {
      canvas.drawArc(
        Rect.fromCircle(center: center, radius: radius),
        index * sweep,
        sweep * (dash / (dash + gap)),
        false,
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _DashedCirclePainter oldDelegate) =>
      oldDelegate.color != color;
}
