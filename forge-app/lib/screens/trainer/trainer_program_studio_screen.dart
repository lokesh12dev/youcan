import 'dart:convert';
import 'package:flutter/material.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../exercises/exercises_tab.dart';

class TrainerProgramStudioScreen extends StatefulWidget {
  const TrainerProgramStudioScreen({
    super.key,
    required this.api,
    this.initialClientId,
    this.onProgramAssigned,
  });

  final ForgeApiClient api;
  final String? initialClientId;
  final VoidCallback? onProgramAssigned;

  @override
  State<TrainerProgramStudioScreen> createState() =>
      _TrainerProgramStudioScreenState();
}

class _DraftExercise {
  _DraftExercise({
    this.exerciseId,
    required this.exerciseName,
    this.targetSets = 3,
    this.targetReps = 10,
    this.restSeconds = 90,
    this.notes = '',
  });

  String? exerciseId;
  String exerciseName;
  int targetSets;
  int targetReps;
  int restSeconds;
  String notes;

  Map<String, dynamic> toPayload() => {
        if (exerciseId != null) 'exerciseId': exerciseId,
        'exerciseName': exerciseName,
        'targetSets': targetSets,
        'targetReps': targetReps,
        'restSeconds': restSeconds,
        if (notes.trim().isNotEmpty) 'notes': notes.trim(),
      };
}

class _TrainerProgramStudioScreenState extends State<TrainerProgramStudioScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;
  final _nameCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  String _splitType = 'Upper / Lower';
  final Set<String> _weekdays = {'MON', 'THU'};
  final List<_DraftExercise> _exercises = [];

  bool _loading = true;
  bool _submitting = false;
  bool _copilotBusy = false;
  String? _error;
  List<Map<String, dynamic>> _roster = const [];
  List<Map<String, dynamic>> _templates = const [];
  String? _selectedClientId;

  static const _splits = [
    'Push Day',
    'Pull Day',
    'Legs Day',
    'Upper / Lower',
    'Push / Pull / Legs',
    'Full Body',
    'Strength',
    'Hypertrophy',
    'Conditioning',
  ];
  static const _days = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  static const _dayToIso = <String, String>{
    'MON': '1',
    'TUE': '2',
    'WED': '3',
    'THU': '4',
    'FRI': '5',
    'SAT': '6',
    'SUN': '7',
  };
  static const _isoToDay = <String, String>{
    '1': 'MON',
    '2': 'TUE',
    '3': 'WED',
    '4': 'THU',
    '5': 'FRI',
    '6': 'SAT',
    '7': 'SUN',
  };

  String _toApiSplit(String label) {
    switch (label) {
      case 'Push Day':
        return 'PUSH';
      case 'Pull Day':
        return 'PULL';
      case 'Legs Day':
        return 'LEGS';
      case 'Conditioning':
        return 'CARDIO';
      default:
        return 'FULL_BODY';
    }
  }

  String _fromApiSplit(String raw) {
    final up = raw.trim().toUpperCase();
    if (_splits.contains(raw)) return raw;
    switch (up) {
      case 'PUSH':
        return 'Push Day';
      case 'PULL':
        return 'Pull Day';
      case 'LEGS':
        return 'Legs Day';
      case 'CARDIO':
        return 'Conditioning';
      case 'FULL_BODY':
        return 'Full Body';
      default:
        return _splitType;
    }
  }

  List<String> _toIsoWeekdays() {
    final mapped = _weekdays
        .map((d) => _dayToIso[d] ?? d)
        .toSet()
        .toList()
      ..sort();
    return mapped;
  }

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 3, vsync: this);
    _selectedClientId = widget.initialClientId;
    _loadData();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _nameCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait<dynamic>([
        widget.api.fetchTrainerRoster(),
        widget.api.fetchTrainerProgramTemplates(),
      ]);
      if (!mounted) return;
      final roster = results[0] as List<Map<String, dynamic>>;
      setState(() {
        _roster = roster;
        _templates = results[1] as List<Map<String, dynamic>>;
        if (_selectedClientId == null && roster.isNotEmpty) {
          _selectedClientId = roster.first['clientId']?.toString();
        }
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _pickExercisesFromCatalog() async {
    List<Map<String, dynamic>> catalog = const [];
    String? fetchErr;
    try {
      catalog = await widget.api.fetchExercises();
    } catch (e) {
      fetchErr = e.toString();
    }
    if (!mounted) return;

    final picked = await showModalBottomSheet<Map<String, dynamic>>(
      context: context,
      isScrollControlled: true,
      builder: (_) =>
          _ExerciseCatalogPickerSheet(catalog: catalog, fetchErr: fetchErr),
    );
    if (picked != null && mounted) {
      setState(() {
        _exercises.add(
          _DraftExercise(
            exerciseId: picked['id']?.toString(),
            exerciseName: picked['name']?.toString() ?? 'Exercise',
          ),
        );
      });
    }
  }

  Future<void> _openCopilotDraftDialog() async {
    if (_selectedClientId == null || _selectedClientId!.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text('Select an assigned client before using Co-Pilot.')),
      );
      return;
    }

    final config = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => const _CopilotConfigDialog(),
    );
    if (config == null) return;

    setState(() => _copilotBusy = true);
    try {
      final res = await widget.api.draftTrainerProgramWithCopilot(
        clientId: _selectedClientId!,
        goal: config['goal'] as String,
        daysPerWeek: config['days'] as int,
        equipmentAvailable: config['equipment'] as String,
        injuryOrLimitationNotes: config['limitations'] as String,
      );
      if (!mounted) return;
      setState(() => _copilotBusy = false);

      final data = res['data'] as Map<String, dynamic>? ?? const {};
      final structuredDays =
          (data['structuredDays'] as List?)?.whereType<Map>().toList() ??
              const [];
      await showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        builder: (ctx) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          data['suggestedTitle']?.toString() ??
                              'Co-Pilot Program Draft',
                          style: const TextStyle(
                              fontSize: 18, fontWeight: FontWeight.w800),
                        ),
                      ),
                      Chip(label: Text('${res['provider'] ?? 'CO-PILOT'}')),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    res['disclaimer']?.toString() ??
                        'Trainer review required before assigning.',
                    style: const TextStyle(fontSize: 12, color: ForgeColors.warning),
                  ),
                  const SizedBox(height: 10),
                  Text(data['narrativeDraft']?.toString() ?? ''),
                  const SizedBox(height: 14),
                  ...structuredDays.map((day) {
                    final dayExercises =
                        (day['exercises'] as List?)?.whereType<Map>().toList() ??
                            const [];
                    return Card(
                      margin: const EdgeInsets.only(bottom: 10),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    day['title']?.toString() ?? 'Training Day',
                                    style: const TextStyle(
                                        fontWeight: FontWeight.w700),
                                  ),
                                ),
                                FilledButton.tonal(
                                  onPressed: () {
                                    setState(() {
                                      _nameCtrl.text = day['title']?.toString() ??
                                          _nameCtrl.text;
                                      _exercises
                                        ..clear()
                                        ..addAll(dayExercises.map((e) {
                                          return _DraftExercise(
                                            exerciseName:
                                                e['exerciseName']?.toString() ??
                                                    'Exercise',
                                            targetSets:
                                                (e['targetSets'] as num?)
                                                        ?.toInt() ??
                                                    3,
                                            targetReps:
                                                (e['targetReps'] as num?)
                                                        ?.toInt() ??
                                                    10,
                                            restSeconds:
                                                (e['restSec'] as num?)
                                                        ?.toInt() ??
                                                    90,
                                          );
                                        }));
                                    });
                                    Navigator.of(ctx).pop();
                                  },
                                  child: const Text('Load Day'),
                                ),
                              ],
                            ),
                            ...dayExercises.map((e) => Text(
                                  '• ${e['exerciseName']} (${e['targetSets']}×${e['targetReps']})',
                                  style: const TextStyle(fontSize: 12.5),
                                )),
                          ],
                        ),
                      ),
                    );
                  }),
                ],
              ),
            ),
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _copilotBusy = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Co-Pilot error: $e')),
      );
    }
  }

  Future<void> _saveTemplate() async {
    final name = _nameCtrl.text.trim();
    if (name.length < 2 || _exercises.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content:
                Text('Enter a template name and at least 1 exercise first.')),
      );
      return;
    }
    setState(() => _submitting = true);
    try {
      await widget.api.createTrainerProgramTemplate(
        name: name,
        splitType: _toApiSplit(_splitType),
        scheduledWeekdays: _toIsoWeekdays(),
        notes: _notesCtrl.text.trim(),
        exercises: _exercises.map((e) => e.toPayload()).toList(),
      );
      if (!mounted) return;
      setState(() => _submitting = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Saved reusable trainer template.')),
      );
      await _loadData();
    } catch (e) {
      if (!mounted) return;
      setState(() => _submitting = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Save template failed: $e')),
      );
    }
  }

  Future<void> _assignProgram() async {
    final name = _nameCtrl.text.trim();
    if (_selectedClientId == null || _selectedClientId!.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please select an assigned client.')),
      );
      return;
    }
    if (name.length < 2 || _exercises.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content:
                Text('Enter a program title and add at least 1 exercise.')),
      );
      return;
    }

    setState(() => _submitting = true);
    try {
      await widget.api.createTrainerProgram(
        clientId: _selectedClientId!,
        name: name,
        splitType: _toApiSplit(_splitType),
        scheduledWeekdays: _toIsoWeekdays(),
        notes: _notesCtrl.text.trim(),
        exercises: _exercises.map((e) => e.toPayload()).toList(),
      );
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _exercises.clear();
        _nameCtrl.clear();
        _notesCtrl.clear();
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text('Program assigned & workout card sent to client inbox.')),
      );
      widget.onProgramAssigned?.call();
    } catch (e) {
      if (!mounted) return;
      setState(() => _submitting = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Assign program failed: $e')),
      );
    }
  }

  void _loadTemplateIntoStudio(Map<String, dynamic> tpl) {
    final rawExercises = tpl['exercisesJson']?.toString() ?? '[]';
    final rawWeekdays = tpl['scheduledWeekdays']?.toString() ?? '[]';
    List<dynamic> decodedEx = const [];
    List<dynamic> decodedDays = const [];
    try {
      decodedEx = jsonDecode(rawExercises) as List<dynamic>;
    } catch (_) {}
    try {
      decodedDays = jsonDecode(rawWeekdays) as List<dynamic>;
    } catch (_) {}

    setState(() {
      _nameCtrl.text = tpl['name']?.toString() ?? '';
      _notesCtrl.text = tpl['notes']?.toString() ?? '';
      final split = tpl['splitType']?.toString() ?? '';
      _splitType = _fromApiSplit(split);
      _weekdays
        ..clear()
        ..addAll(decodedDays.map((e) {
          final key = e.toString().trim().toUpperCase();
          return _isoToDay[key] ?? key;
        }).where((d) => _days.contains(d)));
      _exercises
        ..clear()
        ..addAll(decodedEx.whereType<Map>().map((e) => _DraftExercise(
              exerciseId: e['exerciseId']?.toString(),
              exerciseName: e['exerciseName']?.toString() ?? 'Exercise',
              targetSets: (e['targetSets'] as num?)?.toInt() ?? 3,
              targetReps: (e['targetReps'] as num?)?.toInt() ?? 10,
              restSeconds: (e['restSeconds'] as num?)?.toInt() ?? 90,
              notes: e['notes']?.toString() ?? '',
            )));
    });
    _tabCtrl.animateTo(0);
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Column(
      children: [
        TabBar(
          controller: _tabCtrl,
          tabs: const [
            Tab(text: 'Studio'),
            Tab(text: 'Templates'),
            Tab(text: 'Library'),
          ],
        ),
        Expanded(
          child: TabBarView(
            controller: _tabCtrl,
            children: [
              // 1. Studio
              ListView(
                padding: const EdgeInsets.fromLTRB(18, 14, 18, 28),
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Program Studio',
                          style: TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                            color: cs.onSurface,
                          ),
                        ),
                      ),
                      FilledButton.tonalIcon(
                        key: const Key('trainer-copilot-btn'),
                        onPressed:
                            _copilotBusy ? null : _openCopilotDraftDialog,
                        icon: _copilotBusy
                            ? const SizedBox(
                                width: 14,
                                height: 14,
                                child: CircularProgressIndicator(
                                    strokeWidth: 2),
                              )
                            : const Icon(Icons.auto_awesome, size: 17),
                        label: const Text('AI Draft'),
                      ),
                    ],
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 10),
                    Text('Error loading clients: $_error',
                        style: TextStyle(color: cs.error, fontSize: 12.5)),
                  ],
                  const SizedBox(height: 12),
                  if (_loading && _roster.isEmpty)
                    const LinearProgressIndicator()
                  else
                    DropdownButtonFormField<String>(
                      key: const Key('studio-client-select'),
                      isExpanded: true,
                      initialValue: _roster.any(
                              (c) => c['clientId']?.toString() == _selectedClientId)
                          ? _selectedClientId
                          : null,
                      decoration:
                          const InputDecoration(labelText: 'Assign to Client'),
                      items: _roster
                          .map((c) => DropdownMenuItem<String>(
                                value: c['clientId']?.toString(),
                                child: Text(
                                  '${c['clientName']} (${c['gymName']})',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ))
                          .toList(),
                      onChanged: (v) => setState(() => _selectedClientId = v),
                    ),
                  const SizedBox(height: 10),
                  TextField(
                    key: const Key('studio-program-name'),
                    controller: _nameCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Program Name',
                      hintText: 'e.g. Hypertrophy Block A — Upper Power',
                    ),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: _splitType,
                    decoration: const InputDecoration(labelText: 'Split Type'),
                    items: _splits
                        .map((s) => DropdownMenuItem(
                              value: s,
                              child: Text(
                                s,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setState(() => _splitType = v);
                    },
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Scheduled Days',
                    style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: cs.onSurface),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: _days.map((d) {
                      final active = _weekdays.contains(d);
                      return FilterChip(
                        label: Text(d),
                        selected: active,
                        onSelected: (sel) {
                          setState(() {
                            if (sel) {
                              _weekdays.add(d);
                            } else {
                              _weekdays.remove(d);
                            }
                          });
                        },
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _notesCtrl,
                    maxLines: 2,
                    decoration: const InputDecoration(
                      labelText: 'Progression / Coaching Notes',
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Exercises (${_exercises.length})',
                          style: const TextStyle(
                              fontSize: 16, fontWeight: FontWeight.w800),
                        ),
                      ),
                      FilledButton.tonalIcon(
                        key: const Key('studio-add-exercise-btn'),
                        onPressed: _pickExercisesFromCatalog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add Exercise'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  if (_exercises.isEmpty)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Text(
                          'No exercises added yet. Tap "Add Exercise" or generate with "AI Draft".',
                          style: TextStyle(color: cs.onSurfaceVariant),
                        ),
                      ),
                    )
                  else
                    ...List.generate(_exercises.length, (i) {
                      final ex = _exercises[i];
                      return Card(
                        margin: const EdgeInsets.only(bottom: 10),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      '${i + 1}. ${ex.exerciseName}',
                                      style: const TextStyle(
                                          fontWeight: FontWeight.w700),
                                    ),
                                  ),
                                  if (i > 0)
                                    IconButton(
                                      icon: const Icon(Icons.arrow_upward,
                                          size: 18),
                                      onPressed: () {
                                        setState(() {
                                          final tmp = _exercises.removeAt(i);
                                          _exercises.insert(i - 1, tmp);
                                        });
                                      },
                                    ),
                                  if (i < _exercises.length - 1)
                                    IconButton(
                                      icon: const Icon(Icons.arrow_downward,
                                          size: 18),
                                      onPressed: () {
                                        setState(() {
                                          final tmp = _exercises.removeAt(i);
                                          _exercises.insert(i + 1, tmp);
                                        });
                                      },
                                    ),
                                  IconButton(
                                    icon: const Icon(Icons.delete_outline,
                                        size: 18),
                                    onPressed: () =>
                                        setState(() => _exercises.removeAt(i)),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              Wrap(
                                spacing: 10,
                                runSpacing: 8,
                                children: [
                                  _NumStepper(
                                    label: 'Sets',
                                    value: ex.targetSets,
                                    onChanged: (v) => setState(
                                        () => ex.targetSets = v.clamp(1, 20)),
                                  ),
                                  _NumStepper(
                                    label: 'Reps',
                                    value: ex.targetReps,
                                    onChanged: (v) => setState(
                                        () => ex.targetReps = v.clamp(1, 100)),
                                  ),
                                  _NumStepper(
                                    label: 'Rest(s)',
                                    value: ex.restSeconds,
                                    step: 15,
                                    onChanged: (v) => setState(() =>
                                        ex.restSeconds = v.clamp(15, 300)),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              TextFormField(
                                key: ValueKey('studio-ex-note-$i-${ex.exerciseName}'),
                                initialValue: ex.notes,
                                onChanged: (v) => ex.notes = v,
                                decoration: const InputDecoration(
                                  isDense: true,
                                  labelText: 'Coaching cue / tempo note (optional)',
                                  hintText: 'e.g. 3-1-1 tempo, RPE 8',
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    }),
                  const SizedBox(height: 16),
                  Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    children: [
                      OutlinedButton.icon(
                        key: const Key('studio-save-template-btn'),
                        onPressed: _submitting ? null : _saveTemplate,
                        icon: const Icon(Icons.bookmark_add_outlined),
                        label: const Text('Save Template'),
                      ),
                      FilledButton.icon(
                        key: const Key('studio-assign-program-btn'),
                        onPressed: _submitting ? null : _assignProgram,
                        icon: const Icon(Icons.send_outlined),
                        label: Text(
                            _submitting ? 'Saving...' : 'Assign to Client'),
                      ),
                    ],
                  ),
                ],
              ),

              // 2. Saved Templates
              RefreshIndicator(
                onRefresh: _loadData,
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    if (_templates.isEmpty)
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Text(
                            'No saved program templates yet. Build a split in Studio and tap "Save Template".',
                            style: TextStyle(color: cs.onSurfaceVariant),
                          ),
                        ),
                      )
                    else
                      ..._templates.map((tpl) {
                        int count = 0;
                        try {
                          count = (jsonDecode(
                                      tpl['exercisesJson']?.toString() ?? '[]')
                                  as List)
                              .length;
                        } catch (_) {}
                        return Card(
                          margin: const EdgeInsets.only(bottom: 10),
                          child: ListTile(
                            title: Text(
                              tpl['name']?.toString() ?? 'Template',
                              style:
                                  const TextStyle(fontWeight: FontWeight.w700),
                            ),
                            subtitle: Text(
                              '${tpl['splitType'] ?? 'Split'} · $count exercises',
                            ),
                            trailing: Wrap(
                              spacing: 4,
                              children: [
                                FilledButton.tonal(
                                  onPressed: () =>
                                      _loadTemplateIntoStudio(tpl),
                                  child: const Text('Load'),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.delete_outline),
                                  onPressed: () async {
                                    await widget.api
                                        .deleteTrainerProgramTemplate(
                                            tpl['id'].toString());
                                    await _loadData();
                                  },
                                ),
                              ],
                            ),
                          ),
                        );
                      }),
                  ],
                ),
              ),

              // 3. Exercise Library
              ExercisesTab(api: widget.api),
            ],
          ),
        ),
      ],
    );
  }
}

class _NumStepper extends StatelessWidget {
  const _NumStepper({
    required this.label,
    required this.value,
    required this.onChanged,
    this.step = 1,
  });

  final String label;
  final int value;
  final int step;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: cs.surfaceContainerHighest.withValues(alpha: 0.65),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            '$label: ',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: cs.onSurfaceVariant,
            ),
          ),
          InkWell(
            onTap: () => onChanged(value - step),
            child: const Padding(
              padding: EdgeInsets.all(4),
              child: Icon(Icons.remove, size: 15),
            ),
          ),
          Text(
            '$value',
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
          ),
          InkWell(
            onTap: () => onChanged(value + step),
            child: const Padding(
              padding: EdgeInsets.all(4),
              child: Icon(Icons.add, size: 15),
            ),
          ),
        ],
      ),
    );
  }
}

class _ExerciseCatalogPickerSheet extends StatefulWidget {
  const _ExerciseCatalogPickerSheet({required this.catalog, this.fetchErr});

  final List<Map<String, dynamic>> catalog;
  final String? fetchErr;

  @override
  State<_ExerciseCatalogPickerSheet> createState() =>
      _ExerciseCatalogPickerSheetState();
}

class _ExerciseCatalogPickerSheetState
    extends State<_ExerciseCatalogPickerSheet> {
  final _queryCtrl = TextEditingController();

  @override
  void dispose() {
    _queryCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final q = _queryCtrl.text.trim().toLowerCase();
    final items = q.isEmpty
        ? widget.catalog
        : widget.catalog.where((e) {
            final name = (e['name'] ?? '').toString().toLowerCase();
            final muscle = (e['primaryMuscle'] ?? '').toString().toLowerCase();
            return name.contains(q) || muscle.contains(q);
          }).toList();

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.78,
      minChildSize: 0.45,
      maxChildSize: 0.92,
      builder: (_, scrollCtrl) => Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
            child: Column(
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'Add Exercise to Program',
                        style: TextStyle(
                            fontSize: 17, fontWeight: FontWeight.w800),
                      ),
                    ),
                    IconButton(
                      onPressed: () => Navigator.of(context).pop(),
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _queryCtrl,
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(
                    prefixIcon: Icon(Icons.search),
                    hintText: 'Search 480+ exercises...',
                  ),
                ),
              ],
            ),
          ),
          if (widget.fetchErr != null)
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text('Could not load exercises: ${widget.fetchErr}'),
            )
          else
            Expanded(
              child: ListView.builder(
                controller: scrollCtrl,
                itemCount: items.length,
                itemBuilder: (_, idx) {
                  final ex = items[idx];
                  final name = ex['name']?.toString() ?? 'Exercise';
                  final muscle = ex['primaryMuscle']?.toString() ?? '';
                  final eq = ex['equipment']?.toString() ?? '';
                  return ListTile(
                    title: Text(name,
                        style: const TextStyle(fontWeight: FontWeight.w600)),
                    subtitle: Text(
                      [muscle, eq].where((s) => s.isNotEmpty).join(' · '),
                    ),
                    trailing: FilledButton.tonal(
                      onPressed: () => Navigator.of(context).pop(ex),
                      child: const Text('Add'),
                    ),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }
}

class _CopilotConfigDialog extends StatefulWidget {
  const _CopilotConfigDialog();

  @override
  State<_CopilotConfigDialog> createState() => _CopilotConfigDialogState();
}

class _CopilotConfigDialogState extends State<_CopilotConfigDialog> {
  final _goalCtrl = TextEditingController(text: 'Strength & Hypertrophy');
  final _equipCtrl =
      TextEditingController(text: 'Barbell, Dumbbell, Cables, Machines');
  final _limitCtrl = TextEditingController();
  int _days = 4;

  @override
  void dispose() {
    _goalCtrl.dispose();
    _equipCtrl.dispose();
    _limitCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('AI Trainer Co-Pilot Draft'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: _goalCtrl,
              decoration: const InputDecoration(labelText: 'Primary Goal'),
            ),
            const SizedBox(height: 8),
            DropdownButtonFormField<int>(
              isExpanded: true,
              initialValue: _days,
              decoration: const InputDecoration(labelText: 'Days per Week'),
              items: [1, 2, 3, 4, 5, 6]
                  .map((d) => DropdownMenuItem(
                        value: d,
                        child: Text(
                          '$d days/week',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ))
                  .toList(),
              onChanged: (v) {
                if (v != null) setState(() => _days = v);
              },
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _equipCtrl,
              decoration:
                  const InputDecoration(labelText: 'Equipment Available'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _limitCtrl,
              decoration: const InputDecoration(
                  labelText: 'Injuries or limitations (optional)'),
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
          onPressed: () => Navigator.of(context).pop({
            'goal': _goalCtrl.text.trim(),
            'days': _days,
            'equipment': _equipCtrl.text.trim(),
            'limitations': _limitCtrl.text.trim(),
          }),
          child: const Text('Generate Draft'),
        ),
      ],
    );
  }
}
