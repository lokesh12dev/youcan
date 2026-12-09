import 'package:flutter/material.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import 'trainer_program_studio_screen.dart';

class TrainerClientsScreen extends StatefulWidget {
  const TrainerClientsScreen({
    super.key,
    required this.api,
    this.onOpenInbox,
  });

  final ForgeApiClient api;
  final void Function({String? peerId, String? gymId})? onOpenInbox;

  @override
  State<TrainerClientsScreen> createState() => TrainerClientsScreenState();
}

class TrainerClientsScreenState extends State<TrainerClientsScreen> {
  final _searchCtrl = TextEditingController();
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _roster = const [];
  String _selectedGym = 'ALL';

  @override
  void initState() {
    super.initState();
    refresh();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> refresh() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await widget.api.fetchTrainerRoster();
      if (!mounted) return;
      setState(() {
        _roster = list;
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

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final gyms = <String>{'ALL'};
    for (final row in _roster) {
      final gym = row['gymName']?.toString().trim() ?? '';
      if (gym.isNotEmpty) gyms.add(gym);
    }

    final q = _searchCtrl.text.trim().toLowerCase();
    final filtered = _roster.where((row) {
      final gym = row['gymName']?.toString() ?? '';
      if (_selectedGym != 'ALL' && gym != _selectedGym) return false;
      if (q.isEmpty) return true;
      final name = (row['clientName'] ?? '').toString().toLowerCase();
      final plan = (row['planName'] ?? '').toString().toLowerCase();
      return name.contains(q) || gym.toLowerCase().contains(q) || plan.contains(q);
    }).toList();

    return RefreshIndicator(
      onRefresh: refresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(18, 14, 18, 28),
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Client Roster',
                      style: TextStyle(
                        fontSize: 26,
                        fontWeight: FontWeight.w800,
                        color: cs.onSurface,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${_roster.length} active coached athletes',
                      style: TextStyle(fontSize: 13, color: cs.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Refresh roster',
                onPressed: _loading ? null : refresh,
                icon: const Icon(Icons.refresh),
              ),
            ],
          ),
          const SizedBox(height: 12),
          TextField(
            key: const Key('trainer-roster-search'),
            controller: _searchCtrl,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              prefixIcon: const Icon(Icons.search),
              hintText: 'Search clients, plans, or gyms...',
              suffixIcon: _searchCtrl.text.isEmpty
                  ? null
                  : IconButton(
                      icon: const Icon(Icons.clear),
                      onPressed: () {
                        _searchCtrl.clear();
                        setState(() {});
                      },
                    ),
            ),
          ),
          if (gyms.length > 2) ...[
            const SizedBox(height: 10),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: gyms.map((gym) {
                  final selected = _selectedGym == gym;
                  return Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: Text(gym == 'ALL' ? 'All Gyms' : gym),
                      selected: selected,
                      onSelected: (_) => setState(() => _selectedGym = gym),
                    ),
                  );
                }).toList(),
              ),
            ),
          ],
          if (_error != null) ...[
            const SizedBox(height: 12),
            Card(
              color: cs.errorContainer.withValues(alpha: 0.35),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Text(
                  'Failed to load roster: $_error',
                  style: TextStyle(color: cs.onSurface, fontSize: 13),
                ),
              ),
            ),
          ],
          const SizedBox(height: 14),
          if (_loading && _roster.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 40),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (filtered.isEmpty)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Text(
                  _roster.isEmpty
                      ? 'No clients are currently assigned to you.'
                      : 'No assigned clients match "${_searchCtrl.text.trim()}".',
                  style: TextStyle(fontSize: 13.5, color: cs.onSurfaceVariant),
                ),
              ),
            )
          else
            ...filtered.map((row) {
              final clientId = row['clientId']?.toString() ?? '';
              final clientName = row['clientName']?.toString() ?? 'Client';
              final gymId = row['gymId']?.toString();
              final gymName = row['gymName']?.toString() ?? 'Gym';
              final planName = row['planName']?.toString() ?? 'Membership';
              final status = row['status']?.toString() ?? 'ACTIVE';
              return Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: InkWell(
                  key: Key('roster-client-$clientId'),
                  borderRadius: BorderRadius.circular(18),
                  onTap: clientId.isEmpty
                      ? null
                      : () {
                          Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => TrainerClient360Screen(
                                api: widget.api,
                                clientId: clientId,
                                clientName: clientName,
                                gymId: gymId,
                                gymName: gymName,
                                onOpenInbox: widget.onOpenInbox,
                              ),
                            ),
                          );
                        },
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Row(
                      children: [
                        CircleAvatar(
                          backgroundColor:
                              ForgeColors.crimson.withValues(alpha: 0.16),
                          child: Text(
                            clientName.isNotEmpty
                                ? clientName[0].toUpperCase()
                                : 'C',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              color: ForgeColors.crimson,
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                clientName,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 15,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '$gymName · $planName',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 12.5,
                                  color: cs.onSurfaceVariant,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: ForgeColors.success.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            status,
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: ForgeColors.success,
                            ),
                          ),
                        ),
                        const SizedBox(width: 4),
                        Icon(Icons.chevron_right, color: cs.onSurfaceVariant),
                      ],
                    ),
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }
}

class TrainerClient360Screen extends StatefulWidget {
  const TrainerClient360Screen({
    super.key,
    required this.api,
    required this.clientId,
    required this.clientName,
    this.gymId,
    this.gymName,
    this.onOpenInbox,
  });

  final ForgeApiClient api;
  final String clientId;
  final String clientName;
  final String? gymId;
  final String? gymName;
  final void Function({String? peerId, String? gymId})? onOpenInbox;

  @override
  State<TrainerClient360Screen> createState() => _TrainerClient360ScreenState();
}

class _TrainerClient360ScreenState extends State<TrainerClient360Screen> {
  bool _loading = true;
  String? _error;
  String? _insightsError;
  Map<String, dynamic> _overview = const {};
  Map<String, dynamic>? _insights;
  List<Map<String, dynamic>> _notes = const [];
  String _noteCategory = 'ALL';
  List<Map<String, dynamic>> _mealPresets = const [];
  List<Map<String, dynamic>> _recipes = const [];
  bool _loadingMealPresets = false;
  bool _loadingRecipes = false;

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  Future<void> _loadAll() async {
    setState(() {
      _loading = true;
      _error = null;
      _insightsError = null;
    });
    try {
      String? insightsErr;
      final results = await Future.wait<dynamic>([
        widget.api.fetchTrainerClientOverview(widget.clientId),
        widget.api.fetchTrainerClientNotes(widget.clientId),
        widget.api
            .fetchTrainerClientInsights(widget.clientId)
            .catchError((e) {
          insightsErr = e.toString();
          return <String, dynamic>{};
        }),
      ]);
      if (!mounted) return;
      setState(() {
        _overview = results[0] as Map<String, dynamic>;
        _notes = results[1] as List<Map<String, dynamic>>;
        final ins = results[2] as Map<String, dynamic>;
        _insights = ins.isEmpty ? null : ins;
        _insightsError = insightsErr;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
    // Load meal presets and recipes in background
    _loadMealPresetsAndRecipes();
  }

  Future<void> _loadMealPresetsAndRecipes() async {
    setState(() {
      _loadingMealPresets = true;
      _loadingRecipes = true;
    });
    try {
      final results = await Future.wait<dynamic>([
        widget.api.fetchNutritionMealPresets().catchError((e) {
          return <Map<String, dynamic>>[];
        }),
        widget.api.fetchNutritionRecipes().catchError((e) {
          return <Map<String, dynamic>>[];
        }),
      ]);
      if (!mounted) return;
      setState(() {
        _mealPresets = (results[0] as List).whereType<Map<String, dynamic>>().toList();
        _recipes = (results[1] as List).whereType<Map<String, dynamic>>().toList();
        _loadingMealPresets = false;
        _loadingRecipes = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loadingMealPresets = false;
        _loadingRecipes = false;
      });
    }
  }

  Future<void> _sendDiaryFeedback(Map<String, dynamic> log) async {
    final controller = TextEditingController();
    final messenger = ScaffoldMessenger.of(context);
    final text = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Feedback on this entry'),
        content: TextField(
          key: const Key('client360-diary-feedback-field'),
          controller: controller,
          decoration: InputDecoration(
            labelText:
                '${log['loggedDate']} · ${log['mealType']} · ${log['itemName']}',
          ),
          maxLines: 3,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('Cancel'),
          ),
          FilledButton(
            key: const Key('client360-diary-feedback-send-btn'),
            onPressed: () =>
                Navigator.pop(dialogContext, controller.text.trim()),
            child: const Text('Send to client'),
          ),
        ],
      ),
    );
    if (text == null || text.isEmpty || !mounted) return;
    try {
      await widget.api.sendSpaceMessage(
        receiverId: widget.clientId,
        gymId: widget.gymId ?? _overview['client']?['gymId']?.toString(),
        type: 'TEXT',
        body:
            'Nutrition feedback (${log['loggedDate']} ${log['mealType']}, ${log['itemName']}): $text',
      );
      if (!mounted) return;
      messenger.showSnackBar(
        SnackBar(content: Text('Feedback sent to ${widget.clientName}')),
      );
    } catch (_) {
      if (!mounted) return;
      messenger.showSnackBar(
        const SnackBar(
          content: Text('Could not send feedback. Please try again.'),
        ),
      );
    }
  }

  Future<void> _openEditNutritionDialog() async {
    final payload = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _EditNutritionDialog(
        existing: _overview['nutritionTarget'] as Map<String, dynamic>?,
      ),
    );
    if (payload == null) return;
    try {
      await widget.api.assignTrainerNutritionTargets(
        clientId: widget.clientId,
        dailyCalories: payload['kcal'] as int,
        proteinGrams: payload['p'] as int,
        carbsGrams: payload['c'] as int,
        fatsGrams: payload['f'] as int,
        waterMl: payload['water'] as int,
        coachingNote: payload['note'] as String?,
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
              content: Text('Nutrition targets assigned & shared in chat.')),
        );
        await _loadAll();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to assign nutrition targets: $e')),
        );
      }
    }
  }

  Future<void> _openAssignDietPlanDialog() async {
    Map<String, dynamic> data;
    try {
      data = await widget.api.fetchNutritionDietPlans();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not load diet plans: $e')),
      );
      return;
    }
    if (!mounted) return;
    final items = (data['items'] as List?)
            ?.whereType<Map>()
            .map((row) => Map<String, dynamic>.from(row))
            .toList() ??
        const <Map<String, dynamic>>[];
    if (items.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('No curated diet plans are available on this server yet.'),
        ),
      );
      return;
    }
    final payload = await showDialog<Map<String, String>>(
      context: context,
      builder: (_) => _AssignDietPlanDialog(plans: items),
    );
    if (payload == null) return;
    try {
      final result = await widget.api.assignTrainerClientDietPlan(
        clientId: widget.clientId,
        dietPlanId: payload['planId']!,
        coachingNote: payload['note'],
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            '${result['assignedPlanTitle'] ?? 'Diet plan'} assigned & shared in chat.',
          ),
        ),
      );
      await _loadAll();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to assign diet plan: $e')),
      );
    }
  }

  Future<void> _openShareMealPresetDialog() async {
    if (_mealPresets.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No meal presets available to share.')),
      );
      return;
    }
    final Map<String, dynamic>? selected = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _ShareMealPresetDialog(
        mealPresets: _mealPresets,
        clientName: widget.clientName,
        gymId: widget.gymId,
      ),
    );
    if (selected == null) return;
    final coachingNote = selected['coachingNote'] as String?;
    final mealPresetId = selected['mealPresetId'] as String;
    try {
      await widget.api.shareMealWithClient(
        clientId: widget.clientId,
        mealPresetId: mealPresetId,
        gymId: widget.gymId,
        coachingNote: coachingNote,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Meal preset shared with ${widget.clientName} in chat.'),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to share meal preset: $e')),
      );
    }
  }

  Future<void> _openShareRecipeDialog() async {
    if (_recipes.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No recipes available to share.')),
      );
      return;
    }
    final Map<String, dynamic>? selected = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _ShareRecipeDialog(
        recipes: _recipes,
        clientName: widget.clientName,
        gymId: widget.gymId,
      ),
    );
    if (selected == null) return;
    final coachingNote = selected['coachingNote'] as String?;
    final recipeId = selected['recipeId'] as String;
    try {
      await widget.api.shareRecipeWithClient(
        clientId: widget.clientId,
        recipeId: recipeId,
        gymId: widget.gymId,
        coachingNote: coachingNote,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Recipe shared with ${widget.clientName} in chat.'),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to share recipe: $e')),
      );
    }
  }

  Future<void> _openAddNoteDialog() async {
    final payload = await showDialog<Map<String, String>>(
      context: context,
      builder: (_) => _AddClientNoteDialog(
        initialCategory:
            _noteCategory == 'ALL' ? 'COACHING' : _noteCategory,
      ),
    );
    if (payload == null) return;
    try {
      await widget.api.createTrainerClientNote(
        widget.clientId,
        title: payload['title'],
        body: payload['body']!,
        category: payload['category']!,
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Private coaching note saved.')),
        );
        await _loadAll();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to save note: $e')),
        );
      }
    }
  }

  Future<void> _deleteNote(String noteId) async {
    try {
      await widget.api.deleteTrainerClientNote(widget.clientId, noteId);
      if (!mounted) return;
      await _loadAll();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Delete note failed: $e')),
      );
    }
  }

  Future<void> _reviewCheckIn(Map<String, dynamic> ci) async {
    final feedback = await showDialog<String>(
      context: context,
      builder: (_) =>
          _ClientCheckInPromptDialog(weekStart: '${ci['weekStartDate'] ?? ''}'),
    );
    if (feedback == null || feedback.isEmpty) return;
    try {
      await widget.api.reviewTrainerCheckIn(
        ci['id'].toString(),
        feedback: feedback,
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Check-in reviewed.')),
        );
        await _loadAll();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Review failed: $e')),
        );
      }
    }
  }

  Future<void> _bookPtSession() async {
    final ptSummary = _overview['ptSummary'] as Map<String, dynamic>?;
    final booking = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _BookPtDialog(hasCrmProfile: ptSummary != null),
    );
    if (booking == null) return;
    final start = booking['start'] as DateTime;
    final end = start.add(const Duration(hours: 1));
    try {
      await widget.api.bookTrainerAppointment(
        clientId: widget.clientId,
        customerId: ptSummary?['customerId']?.toString(),
        organizationId: ptSummary?['organizationId']?.toString(),
        branchId: ptSummary?['branchId']?.toString(),
        scheduledStartAt: start,
        scheduledEndAt: end,
        notes: booking['notes'] as String?,
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('PT session booked.')),
        );
        await _loadAll();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Unable to book PT session: $e')),
        );
      }
    }
  }

  Future<void> _updateApptStatus(String id, String status) async {
    try {
      await widget.api.updateTrainerAppointmentStatus(id, status: status);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Appointment marked $status.')),
        );
        await _loadAll();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Status update failed: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final client = _overview['client'] as Map<String, dynamic>?;
    final profileMetrics = _overview['profileMetrics'] as Map<String, dynamic>?;
    final nutritionTarget = _overview['nutritionTarget'] as Map<String, dynamic>?;
    final recentFoodLogs =
        (_overview['recentFoodLogs'] as List?)?.cast<Map<String, dynamic>>() ??
            const <Map<String, dynamic>>[];
    final activeDietPlan = _overview['activeDietPlan'] as Map<String, dynamic>?;
    final activePlan = activeDietPlan?['plan'] as Map<String, dynamic>?;
    final ptSummary = _overview['ptSummary'] as Map<String, dynamic>?;
    final workouts = (_overview['recentWorkouts'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        const <Map<String, dynamic>>[];
    final plans = (_overview['assignedPlans'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        const <Map<String, dynamic>>[];
    final sharedDietCards = (_overview['sharedDietCards'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        const <Map<String, dynamic>>[];
    final checkIns = (_overview['checkIns'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        const <Map<String, dynamic>>[];
    final appointments = (ptSummary?['appointments'] as List?)
            ?.whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList() ??
        const <Map<String, dynamic>>[];

    final filteredNotes = _noteCategory == 'ALL'
        ? _notes
        : _notes.where((n) => n['category'] == _noteCategory).toList();

    return DefaultTabController(
      length: 7,
      child: Scaffold(
        appBar: AppBar(
          title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                client?['name']?.toString() ?? widget.clientName,
                style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
              ),
              Text(
                client?['gymName']?.toString() ?? widget.gymName ?? 'Client 360',
                style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant),
              ),
            ],
          ),
          actions: [
            if (widget.onOpenInbox != null)
              IconButton(
                tooltip: 'Message Client',
                icon: const Icon(Icons.chat_bubble_outline),
                onPressed: () {
                  Navigator.of(context).pop();
                  widget.onOpenInbox!(
                    peerId: widget.clientId,
                    gymId: client?['gymId']?.toString() ?? widget.gymId,
                  );
                },
              ),
            IconButton(
              tooltip: 'Refresh Client 360',
              icon: const Icon(Icons.refresh),
              onPressed: _loading ? null : _loadAll,
            ),
          ],
          bottom: const TabBar(
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: [
              Tab(text: 'Overview'),
              Tab(text: 'Training'),
              Tab(text: 'Nutrition'),
              Tab(text: 'Progress'),
              Tab(text: 'Check-ins'),
              Tab(text: 'Appointments'),
              Tab(text: 'Private Notes'),
            ],
          ),
        ),
        body: _loading && _overview.isEmpty
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.error_outline, color: cs.error, size: 36),
                          const SizedBox(height: 10),
                          Text('Failed to load Client 360:\n$_error',
                              textAlign: TextAlign.center),
                          const SizedBox(height: 12),
                          FilledButton(
                              onPressed: _loadAll, child: const Text('Retry')),
                        ],
                      ),
                    ),
                  )
                : TabBarView(
                    children: [
                      // 1. Overview
                      ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Athlete Profile & Adherence',
                                    style: TextStyle(
                                      fontSize: 16,
                                      fontWeight: FontWeight.w800,
                                      color: cs.onSurface,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    children: [
                                      _StatChip(
                                        label:
                                            'Goal: ${profileMetrics?['onboardingGoal'] ?? 'Not set'}',
                                      ),
                                      _StatChip(
                                        label:
                                            'Level: ${profileMetrics?['onboardingExperience'] ?? 'Not set'}',
                                      ),
                                      if (profileMetrics?['weightKg'] != null)
                                        _StatChip(
                                          label:
                                              'Weight: ${profileMetrics!['weightKg']} kg',
                                        ),
                                      if (profileMetrics?['heightCm'] != null)
                                        _StatChip(
                                          label:
                                              'Height: ${profileMetrics!['heightCm']} cm',
                                        ),
                                      if (_insights != null)
                                        _StatChip(
                                          label:
                                              '30d: ${_insights!['workoutsLast30Days'] ?? 0} workouts (${_insights!['engagementFlag'] ?? 'ACTIVE'})',
                                        ),
                                    ],
                                  ),
                                  const SizedBox(height: 14),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    children: [
                                      FilledButton.icon(
                                        onPressed: () {
                                          Navigator.of(context).push(
                                            MaterialPageRoute(
                                              builder: (_) => Scaffold(
                                                appBar: AppBar(
                                                  title: Text(
                                                      'Program Studio · ${widget.clientName}'),
                                                ),
                                                body: TrainerProgramStudioScreen(
                                                  api: widget.api,
                                                  initialClientId: widget.clientId,
                                                  onProgramAssigned: _loadAll,
                                                ),
                                              ),
                                            ),
                                          );
                                        },
                                        icon: const Icon(Icons.fitness_center),
                                        label: const Text('Assign Program'),
                                      ),
                                      OutlinedButton.icon(
                                        onPressed: _openEditNutritionDialog,
                                        icon: const Icon(Icons.restaurant_menu),
                                        label: const Text('Set Nutrition'),
                                      ),
                                      OutlinedButton.icon(
                                        onPressed: _bookPtSession,
                                        icon: const Icon(Icons.event),
                                        label: const Text('Book PT'),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),

                      // 2. Training
                      ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          Row(
                            children: [
                              const Expanded(
                                child: Text(
                                  'Assigned Plans',
                                  style: TextStyle(
                                      fontSize: 16, fontWeight: FontWeight.w800),
                                ),
                              ),
                              FilledButton.tonalIcon(
                                onPressed: () {
                                  Navigator.of(context).push(
                                    MaterialPageRoute(
                                      builder: (_) => Scaffold(
                                        appBar: AppBar(
                                          title: Text(
                                              'Program Studio · ${widget.clientName}'),
                                        ),
                                        body: TrainerProgramStudioScreen(
                                          api: widget.api,
                                          initialClientId: widget.clientId,
                                          onProgramAssigned: _loadAll,
                                        ),
                                      ),
                                    ),
                                  );
                                },
                                icon: const Icon(Icons.add),
                                label: const Text('New Plan'),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          if (plans.isEmpty)
                            Card(
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Text(
                                  'No assigned plans yet.',
                                  style: TextStyle(color: cs.onSurfaceVariant),
                                ),
                              ),
                            )
                          else
                            ...plans.map((p) {
                              final exList = (p['exercises'] as List?) ?? const [];
                              return Card(
                                margin: const EdgeInsets.only(bottom: 10),
                                child: ExpansionTile(
                                  title: Text(
                                    p['name']?.toString() ?? 'Plan',
                                    style: const TextStyle(
                                        fontWeight: FontWeight.w700),
                                  ),
                                  subtitle: Text(
                                    '${p['splitType'] ?? 'Split'} · ${exList.length} exercises',
                                  ),
                                   children: exList.map((e) {
                                     final ex = e as Map;
                                     final note = (ex['notes'] ?? '').toString().trim();
                                     return ListTile(
                                       dense: true,
                                       title: Text(
                                           ex['exerciseName']?.toString() ?? ''),
                                       subtitle: Text(
                                         note.isNotEmpty
                                             ? '${ex['targetSets']}×${ex['targetReps']} · Rest ${ex['restSeconds'] ?? 90}s\nNote: $note'
                                             : '${ex['targetSets']}×${ex['targetReps']} · Rest ${ex['restSeconds'] ?? 90}s',
                                       ),
                                     );
                                   }).toList(),
                                ),
                              );
                            }),
                          const SizedBox(height: 16),
                          const Text(
                            'Recent Completed Workouts',
                            style: TextStyle(
                                fontSize: 16, fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 8),
                          if (workouts.isEmpty)
                            Card(
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Text(
                                  'No completed workouts logged yet.',
                                  style: TextStyle(color: cs.onSurfaceVariant),
                                ),
                              ),
                            )
                          else
                            ...workouts.map((w) => Card(
                                  margin: const EdgeInsets.only(bottom: 8),
                                  child: ListTile(
                                    title: Text(
                                      w['title']?.toString() ?? 'Workout',
                                      style: const TextStyle(
                                          fontWeight: FontWeight.w700),
                                    ),
                                    subtitle: Text(
                                      '${w['workoutDate'] ?? ''} · ${(w['durationSeconds'] ?? 0) ~/ 60}m · ${w['totalVolumeKg'] ?? 0} kg vol',
                                    ),
                                  ),
                                )),
                        ],
                      ),

                      // 3. Nutrition
                      ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      const Expanded(
                                        child: Text(
                                          'Current Nutrition Targets',
                                          style: TextStyle(
                                              fontSize: 16,
                                              fontWeight: FontWeight.w800),
                                        ),
                                      ),
                                      FilledButton.tonal(
                                        key: const Key('client360-edit-nutrition-btn'),
                                        onPressed: _openEditNutritionDialog,
                                        child: const Text('Edit Targets'),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 10),
                                  if (nutritionTarget == null)
                                    Text(
                                      'No nutrition targets set for this client yet.',
                                      style: TextStyle(color: cs.onSurfaceVariant),
                                    )
                                  else
                                    Wrap(
                                      spacing: 8,
                                      runSpacing: 8,
                                      children: [
                                        _StatChip(
                                            label:
                                                '${nutritionTarget['dailyCalories']} kcal/day'),
                                        _StatChip(
                                            label:
                                                'P ${nutritionTarget['proteinGrams']}g'),
                                        _StatChip(
                                            label:
                                                'C ${nutritionTarget['carbsGrams']}g'),
                                        _StatChip(
                                            label:
                                                'F ${nutritionTarget['fatsGrams']}g'),
                                        _StatChip(
                                            label:
                                                'Water ${nutritionTarget['waterMl']} ml'),
                                      ],
                                    ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                          Card(
                            key: const Key('client360-diary-card'),
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'Food diary — last 7 days',
                                    style: TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w800),
                                  ),
                                  const SizedBox(height: 10),
                                  if (recentFoodLogs.isEmpty)
                                    Text(
                                      'No food logs in the last 7 days.',
                                      style: TextStyle(
                                          color: cs.onSurfaceVariant),
                                    )
                                  else
                                    for (final log in recentFoodLogs)
                                      ListTile(
                                        contentPadding: EdgeInsets.zero,
                                        dense: true,
                                        title: Text(
                                            '${log['itemName'] ?? 'Food'}'),
                                        subtitle: Text([
                                          '${log['loggedDate'] ?? ''}',
                                          '${log['mealType'] ?? ''}',
                                          '${log['calories'] ?? 0} kcal',
                                          'P${log['proteinGrams'] ?? 0} C${log['carbsGrams'] ?? 0} F${log['fatsGrams'] ?? 0}',
                                        ].join(' · ')),
                                        trailing: IconButton(
                                          key: Key(
                                              'client360-diary-feedback-${log['id']}'),
                                          tooltip: 'Send feedback',
                                          icon: const Icon(
                                              Icons.rate_review_outlined),
                                          onPressed: () =>
                                              _sendDiaryFeedback(log),
                                        ),
                                      ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      const Expanded(
                                        child: Text(
                                          'Curated Diet Plan',
                                          style: TextStyle(
                                              fontSize: 16,
                                              fontWeight: FontWeight.w800),
                                        ),
                                      ),
                                      FilledButton.tonal(
                                        key: const Key(
                                            'client360-assign-diet-plan-btn'),
                                        onPressed: _openAssignDietPlanDialog,
                                        child: Text(activePlan == null
                                            ? 'Assign plan'
                                            : 'Change plan'),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 8),
                                  if (activePlan == null)
                                    Text(
                                      'No curated diet plan assigned yet. '
                                      'Targets above still apply until a plan is assigned.',
                                      style:
                                          TextStyle(color: cs.onSurfaceVariant),
                                    )
                                  else ...[
                                    Text(
                                      activePlan['title']?.toString() ??
                                          'Diet plan',
                                      style: const TextStyle(
                                          fontSize: 14.5,
                                          fontWeight: FontWeight.w700),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      '${activePlan['goal'] ?? ''} · '
                                      '${activePlan['dietType'] ?? ''} · '
                                      '${activePlan['dailyCalories'] ?? 0} kcal · '
                                      'P ${activePlan['proteinGrams'] ?? 0} g · '
                                      'C ${activePlan['carbsGrams'] ?? 0} g · '
                                      'F ${activePlan['fatsGrams'] ?? 0} g',
                                      style: TextStyle(
                                          fontSize: 12.5,
                                          color: cs.onSurfaceVariant),
                                    ),
                                    if (activeDietPlan?['assignedByCurrentTrainer'] == true)
                                      Padding(
                                        padding: const EdgeInsets.only(top: 6),
                                        child: Text(
                                          'Assigned by you. The client sees '
                                          'these targets with trainer provenance.',
                                          style: TextStyle(
                                              fontSize: 12,
                                              color: cs.onSurfaceVariant),
                                        ),
                                      ),
                                  ],
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      const Expanded(
                                        child: Text(
                                          'Your Meal Presets',
                                          style: TextStyle(
                                              fontSize: 16,
                                              fontWeight: FontWeight.w800),
                                        ),
                                      ),
                                      FilledButton.tonalIcon(
                                        onPressed: _loadingMealPresets
                                            ? null
                                            : _openShareMealPresetDialog,
                                        icon: _loadingMealPresets
                                            ? const SizedBox(
                                                width: 16,
                                                height: 16,
                                                child: CircularProgressIndicator(
                                                    strokeWidth: 2),
                                              )
                                            : const Icon(Icons.share_outlined),
                                        label: const Text('Share with client'),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 8),
                                  if (_loadingMealPresets)
                                    const Center(
                                      child: Padding(
                                        padding: EdgeInsets.all(16),
                                        child: CircularProgressIndicator(),
                                      ),
                                    )
                                  else if (_mealPresets.isEmpty)
                                    Text(
                                      'No meal presets created yet. Create them in Nutrition → Meal Presets.',
                                      style: TextStyle(color: cs.onSurfaceVariant),
                                    )
                                  else
                                    Wrap(
                                      spacing: 8,
                                      runSpacing: 8,
                                      children: _mealPresets.map((preset) {
                                        final id = preset['id']?.toString() ?? '';
                                        final itemCount = (preset['items'] as List?)?.length ?? 0;
                                        return ActionChip(
                                          key: Key('meal-preset-chip-$id'),
                                          label: Text(
                                            '${preset['name']?.toString() ?? 'Meal preset'} (${preset['mealType'] ?? ''}, $itemCount items)',
                                          ),
                                          onPressed: _openShareMealPresetDialog,
                                        );
                                      }).toList(),
                                    ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      const Expanded(
                                        child: Text(
                                          'Your Recipes',
                                          style: TextStyle(
                                              fontSize: 16,
                                              fontWeight: FontWeight.w800),
                                        ),
                                      ),
                                      FilledButton.tonalIcon(
                                        onPressed: _loadingRecipes
                                            ? null
                                            : _openShareRecipeDialog,
                                        icon: _loadingRecipes
                                            ? const SizedBox(
                                                width: 16,
                                                height: 16,
                                                child: CircularProgressIndicator(
                                                    strokeWidth: 2),
                                              )
                                            : const Icon(Icons.share_outlined),
                                        label: const Text('Share with client'),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 8),
                                  if (_loadingRecipes)
                                    const Center(
                                      child: Padding(
                                        padding: EdgeInsets.all(16),
                                        child: CircularProgressIndicator(),
                                      ),
                                    )
                                  else if (_recipes.isEmpty)
                                    Text(
                                      'No recipes created yet. Create them in Nutrition → Recipes.',
                                      style: TextStyle(color: cs.onSurfaceVariant),
                                    )
                                  else
                                    Wrap(
                                      spacing: 8,
                                      runSpacing: 8,
                                      children: _recipes.map((recipe) {
                                        final id = recipe['id']?.toString() ?? '';
                                        final ingredientCount = (recipe['ingredients'] as List?)?.length ?? 0;
                                        return ActionChip(
                                          key: Key('recipe-chip-$id'),
                                          label: Text(
                                            '${recipe['title']?.toString() ?? 'Recipe'} (${recipe['mealType'] ?? ''}, ${recipe['servings'] ?? 0} servings, $ingredientCount ingredients)',
                                          ),
                                          onPressed: _openShareRecipeDialog,
                                        );
                                      }).toList(),
                                    ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                          const Text(
                            'Shared food diary summaries',
                            style: TextStyle(
                                fontSize: 16, fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'Daily totals reflect only the entries the client chose to share. '
                            'A missing summary does not mean zero intake.',
                            style: TextStyle(color: cs.onSurfaceVariant),
                          ),
                          const SizedBox(height: 8),
                          if (sharedDietCards.isEmpty)
                            Card(
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Text(
                                  'Client has not shared daily food diary summaries yet.',
                                  style: TextStyle(color: cs.onSurfaceVariant),
                                ),
                              ),
                            )
                          else
                            ...sharedDietCards.map((c) => Card(
                                  margin: const EdgeInsets.only(bottom: 8),
                                  child: Padding(
                                    padding: const EdgeInsets.all(14),
                                    child: Text(c['body']?.toString() ?? ''),
                                  ),
                                )),
                        ],
                      ),

                      // 4. Progress
                      ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          if (_insightsError != null) ...[
                            Card(
                              child: ListTile(
                                leading: const Icon(Icons.warning_amber_rounded,
                                    color: ForgeColors.warning),
                                title: const Text('Insights partially unavailable'),
                                subtitle: Text(_insightsError!,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis),
                                trailing: TextButton(
                                  onPressed: _loadAll,
                                  child: const Text('Retry'),
                                ),
                              ),
                            ),
                            const SizedBox(height: 10),
                          ],
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    '30-Day Adherence & Output',
                                    style: TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w800),
                                  ),
                                  const SizedBox(height: 10),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    children: [
                                      _StatChip(
                                          label:
                                              '30d Sessions: ${_insights?['workoutsLast30Days'] ?? workouts.length}'),
                                      _StatChip(
                                          label:
                                              'Weekly Avg: ${_insights?['weeklyAverage'] ?? 0}'),
                                      _StatChip(
                                          label:
                                              'Total Completed Shown: ${workouts.length}'),
                                      _StatChip(
                                          label:
                                              'Check-Ins Logged: ${checkIns.length}'),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: 12),
                          const Text(
                            'Personal Records (Completed Sets)',
                            style: TextStyle(
                                fontSize: 15, fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 8),
                          ...(() {
                            final prs = (_overview['personalRecords']
                                        as List? ??
                                    const [])
                                .whereType<Map>()
                                .map((e) => Map<String, dynamic>.from(e))
                                .toList();
                            if (prs.isEmpty) {
                              return [
                                Card(
                                  child: Padding(
                                    padding: const EdgeInsets.all(14),
                                    child: Text(
                                      'No completed working sets recorded yet.',
                                      style: TextStyle(color: cs.onSurfaceVariant),
                                    ),
                                  ),
                                ),
                              ];
                            }
                            return prs
                                .map((pr) => Card(
                                      margin: const EdgeInsets.only(bottom: 8),
                                      child: ListTile(
                                        leading: const Icon(
                                          Icons.emoji_events_outlined,
                                          color: ForgeColors.crimson,
                                        ),
                                        title: Text(
                                          pr['exerciseName']?.toString() ?? '',
                                          style: const TextStyle(
                                              fontWeight: FontWeight.w700),
                                        ),
                                        subtitle: Text(
                                          'Max: ${pr['maxWeightKg']} kg · Est 1RM: ${pr['bestEstimated1RmKg']} kg · Best set vol: ${pr['bestSetVolumeKg']} kg',
                                        ),
                                        trailing: Text(
                                          pr['lastPerformedDate']?.toString() ??
                                              '',
                                          style: TextStyle(
                                              fontSize: 11,
                                              color: cs.onSurfaceVariant),
                                        ),
                                      ),
                                    ))
                                .toList();
                          })(),
                        ],
                      ),

                      // 5. Check-ins
                      ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          if (checkIns.isEmpty)
                            Card(
                              child: Padding(
                                padding: const EdgeInsets.all(16),
                                child: Text(
                                  'No weekly check-ins submitted yet by this client.',
                                  style: TextStyle(color: cs.onSurfaceVariant),
                                ),
                              ),
                            )
                          else
                            ...checkIns.map((ci) {
                              final status = ci['status']?.toString() ?? 'PENDING';
                              final isPending = status == 'PENDING';
                              return Card(
                                margin: const EdgeInsets.only(bottom: 10),
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Expanded(
                                            child: Text(
                                              'Week ${ci['weekStartDate'] ?? ''}',
                                              style: const TextStyle(
                                                  fontWeight: FontWeight.w700),
                                            ),
                                          ),
                                          _StatChip(label: status),
                                        ],
                                      ),
                                      const SizedBox(height: 6),
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 6,
                                        children: [
                                          if (ci['weightKg'] != null)
                                            _StatChip(
                                                label:
                                                    'Weight ${ci['weightKg']} kg'),
                                          if (ci['adherenceScore'] != null)
                                            _StatChip(
                                                label:
                                                    'Adherence ${ci['adherenceScore']}/10'),
                                          if (ci['energyScore'] != null)
                                            _StatChip(
                                                label:
                                                    'Energy ${ci['energyScore']}/10'),
                                          if (ci['sleepHours'] != null)
                                            _StatChip(
                                                label:
                                                    'Sleep ${ci['sleepHours']}h'),
                                        ],
                                      ),
                                      if (ci['notes'] != null) ...[
                                        const SizedBox(height: 8),
                                        Text(ci['notes'].toString()),
                                      ],
                                      if (ci['trainerFeedback'] != null) ...[
                                        const SizedBox(height: 8),
                                        Text(
                                          'Your review: ${ci['trainerFeedback']}',
                                          style: const TextStyle(
                                              color: ForgeColors.success,
                                              fontWeight: FontWeight.w600),
                                        ),
                                      ],
                                      if (isPending) ...[
                                        const SizedBox(height: 10),
                                        FilledButton(
                                          onPressed: () => _reviewCheckIn(ci),
                                          child: const Text('Review Check-In'),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              );
                            }),
                        ],
                      ),

                      // 6. Appointments
                      ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  ptSummary != null
                                      ? 'PT Credits: ${ptSummary['activePtCreditsRemaining'] ?? 0} remaining'
                                      : 'PT Package & Sessions',
                                  style: const TextStyle(
                                      fontSize: 15.5,
                                      fontWeight: FontWeight.w800),
                                ),
                              ),
                              FilledButton.icon(
                                onPressed: _bookPtSession,
                                icon: const Icon(Icons.add),
                                label: const Text('Book PT'),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          if (appointments.isEmpty)
                            Card(
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Text(
                                  'No PT sessions scheduled yet for this client.',
                                  style: TextStyle(color: cs.onSurfaceVariant),
                                ),
                              ),
                            )
                          else
                            ...appointments.map((a) {
                              final st = a['status']?.toString() ?? 'SCHEDULED';
                              final start = a['scheduledStartAt']?.toString() ?? '';
                              return Card(
                                margin: const EdgeInsets.only(bottom: 10),
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Expanded(
                                            child: Text(
                                              start.length >= 16
                                                  ? start
                                                      .substring(0, 16)
                                                      .replaceFirst('T', ' ')
                                                  : start,
                                              style: const TextStyle(
                                                  fontWeight: FontWeight.w700),
                                            ),
                                          ),
                                          _StatChip(label: st),
                                        ],
                                      ),
                                      if (a['notes'] != null) ...[
                                        const SizedBox(height: 4),
                                        Text(a['notes'].toString()),
                                      ],
                                      if (st == 'SCHEDULED' ||
                                          st == 'CHECKED_IN') ...[
                                        const SizedBox(height: 10),
                                        Wrap(
                                          spacing: 8,
                                          runSpacing: 8,
                                          children: [
                                            if (st == 'SCHEDULED')
                                              OutlinedButton(
                                                onPressed: () =>
                                                    _updateApptStatus(
                                                        a['id'].toString(),
                                                        'CHECKED_IN'),
                                                child: const Text('Check In'),
                                              ),
                                            FilledButton(
                                              onPressed: () => _updateApptStatus(
                                                  a['id'].toString(),
                                                  'COMPLETED'),
                                              child: const Text('Complete'),
                                            ),
                                          ],
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              );
                            }),
                        ],
                      ),

                      // 7. Private Notes (strictly trainer-only)
                      ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: ForgeColors.crimson.withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: ForgeColors.crimson.withValues(alpha: 0.35),
                              ),
                            ),
                            child: Row(
                              children: [
                                const Icon(Icons.lock_outline,
                                    color: ForgeColors.crimson, size: 18),
                                const SizedBox(width: 8),
                                const Expanded(
                                  child: Text(
                                    'Strictly Private — stored in PostgreSQL for your eyes only and never visible to the client.',
                                    style: TextStyle(fontSize: 12),
                                  ),
                                ),
                                FilledButton(
                                  key: const Key('trainer-add-note-btn'),
                                  onPressed: _openAddNoteDialog,
                                  child: const Text('Add Note'),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 10),
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(
                              children: [
                                'ALL',
                                'COACHING',
                                'INJURY',
                                'NUTRITION',
                                'ADHERENCE',
                                'MILESTONE',
                              ].map((cat) {
                                return Padding(
                                  padding: const EdgeInsets.only(right: 8),
                                  child: ChoiceChip(
                                    label: Text(cat),
                                    selected: _noteCategory == cat,
                                    onSelected: (_) =>
                                        setState(() => _noteCategory = cat),
                                  ),
                                );
                              }).toList(),
                            ),
                          ),
                          const SizedBox(height: 10),
                          if (filteredNotes.isEmpty)
                            Card(
                              child: Padding(
                                padding: const EdgeInsets.all(16),
                                child: Text(
                                  'No private coaching notes yet for this filter.',
                                  style: TextStyle(color: cs.onSurfaceVariant),
                                ),
                              ),
                            )
                          else
                            ...filteredNotes.map((n) => Card(
                                  margin: const EdgeInsets.only(bottom: 10),
                                  child: ListTile(
                                    title: Text(
                                      n['title']?.toString().isNotEmpty == true
                                          ? '${n['title']} (${n['category']})'
                                          : '${n['category']}',
                                      style: const TextStyle(
                                          fontWeight: FontWeight.w700),
                                    ),
                                    subtitle: Text(n['body']?.toString() ?? ''),
                                    trailing: IconButton(
                                      icon: const Icon(Icons.delete_outline),
                                      onPressed: () =>
                                          _deleteNote(n['id'].toString()),
                                    ),
                                  ),
                                )),
                        ],
                      ),
                    ],
                  ),
      ),
    );
  }
}

class _StatChip extends StatelessWidget {
  const _StatChip({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: cs.surfaceContainerHighest.withValues(alpha: 0.7),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: cs.onSurface,
        ),
      ),
    );
  }
}

extension on String {
  String slice(int start, int end) =>
      length >= end ? substring(start, end) : this;
}

class _EditNutritionDialog extends StatefulWidget {
  const _EditNutritionDialog({this.existing});

  final Map<String, dynamic>? existing;

  @override
  State<_EditNutritionDialog> createState() => _EditNutritionDialogState();
}

class _EditNutritionDialogState extends State<_EditNutritionDialog> {
  late final TextEditingController _kcalCtrl;
  late final TextEditingController _pCtrl;
  late final TextEditingController _cCtrl;
  late final TextEditingController _fCtrl;
  late final TextEditingController _waterCtrl;
  final _noteCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    final existing = widget.existing;
    _kcalCtrl =
        TextEditingController(text: '${existing?['dailyCalories'] ?? 2200}');
    _pCtrl = TextEditingController(text: '${existing?['proteinGrams'] ?? 150}');
    _cCtrl = TextEditingController(text: '${existing?['carbsGrams'] ?? 220}');
    _fCtrl = TextEditingController(text: '${existing?['fatsGrams'] ?? 70}');
    _waterCtrl =
        TextEditingController(text: '${existing?['waterMl'] ?? 3000}');
  }

  @override
  void dispose() {
    _kcalCtrl.dispose();
    _pCtrl.dispose();
    _cCtrl.dispose();
    _fCtrl.dispose();
    _waterCtrl.dispose();
    _noteCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Assign Nutrition Targets'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              key: const Key('trainer-nutrition-kcal'),
              controller: _kcalCtrl,
              keyboardType: TextInputType.number,
              decoration:
                  const InputDecoration(labelText: 'Daily Calories (kcal)'),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _pCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Protein (g)'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _cCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Carbs (g)'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _fCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Fats (g)'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _waterCtrl,
              keyboardType: TextInputType.number,
              decoration:
                  const InputDecoration(labelText: 'Water Target (ml)'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _noteCtrl,
              maxLines: 2,
              decoration:
                  const InputDecoration(labelText: 'Coaching note (optional)'),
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
          key: const Key('trainer-nutrition-save-btn'),
          onPressed: () {
            final note = _noteCtrl.text.trim();
            Navigator.of(context).pop({
              'kcal':
                  (int.tryParse(_kcalCtrl.text.trim()) ?? 2200).clamp(1000, 8000),
              'p': (int.tryParse(_pCtrl.text.trim()) ?? 150).clamp(30, 450),
              'c': (int.tryParse(_cCtrl.text.trim()) ?? 220).clamp(20, 900),
              'f': (int.tryParse(_fCtrl.text.trim()) ?? 70).clamp(15, 300),
              'water':
                  (int.tryParse(_waterCtrl.text.trim()) ?? 3000).clamp(1000, 8000),
              'note': note.isEmpty ? null : note,
            });
          },
          child: const Text('Save & Send'),
        ),
      ],
    );
  }
}

class _AssignDietPlanDialog extends StatefulWidget {
  const _AssignDietPlanDialog({required this.plans});

  final List<Map<String, dynamic>> plans;

  @override
  State<_AssignDietPlanDialog> createState() => _AssignDietPlanDialogState();
}

class _AssignDietPlanDialogState extends State<_AssignDietPlanDialog> {
  String? _selectedId;
  String _note = '';

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return AlertDialog(
      title: const Text('Assign a curated diet plan'),
      content: SizedBox(
        width: double.maxFinite,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 300),
              child: ListView.builder(
                shrinkWrap: true,
                itemCount: widget.plans.length,
                itemBuilder: (context, index) {
                  final plan = widget.plans[index];
                  final id = plan['id']?.toString() ?? '';
                  final selected = _selectedId == id;
                  return ListTile(
                    key: Key('assign-diet-plan-$id'),
                    contentPadding: EdgeInsets.zero,
                    selected: selected,
                    leading: Icon(
                      selected
                          ? Icons.check_circle_rounded
                          : Icons.radio_button_unchecked,
                      color: selected ? cs.primary : cs.onSurfaceVariant,
                    ),
                    title: Text(plan['title']?.toString() ?? 'Diet plan'),
                    subtitle: Text(
                      '${plan['goal'] ?? ''} · ${plan['dietType'] ?? ''} · '
                      '${plan['dailyCalories'] ?? 0} kcal · '
                      'P ${plan['proteinGrams'] ?? 0} g',
                    ),
                    onTap: () => setState(() => _selectedId = id),
                  );
                },
              ),
            ),
            TextFormField(
              key: const Key('assign-diet-plan-note'),
              maxLength: 400,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Coaching note (optional)',
                hintText: 'Example: start this plan on Monday',
              ),
              onChanged: (value) => _note = value,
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
          key: const Key('assign-diet-plan-confirm'),
          onPressed: _selectedId == null
              ? null
              : () => Navigator.of(context).pop(
                    {'planId': _selectedId!, 'note': _note.trim()},
                  ),
          child: const Text('Assign plan'),
        ),
      ],
    );
  }
}

class _ShareMealPresetDialog extends StatefulWidget {
  const _ShareMealPresetDialog({
    required this.mealPresets,
    required this.clientName,
    this.gymId,
  });

  final List<Map<String, dynamic>> mealPresets;
  final String clientName;
  final String? gymId;

  @override
  State<_ShareMealPresetDialog> createState() => _ShareMealPresetDialogState();
}

class _ShareMealPresetDialogState extends State<_ShareMealPresetDialog> {
  String? _selectedId;
  String _note = '';

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return AlertDialog(
      title: Text('Share meal preset with ${widget.clientName}'),
      content: SizedBox(
        width: double.maxFinite,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 300),
              child: ListView.builder(
                shrinkWrap: true,
                itemCount: widget.mealPresets.length,
                itemBuilder: (context, index) {
                  final preset = widget.mealPresets[index];
                  final id = preset['id']?.toString() ?? '';
                  final selected = _selectedId == id;
                  final itemCount = (preset['items'] as List?)?.length ?? 0;
                  return ListTile(
                    key: Key('share-meal-preset-$id'),
                    contentPadding: EdgeInsets.zero,
                    selected: selected,
                    leading: Icon(
                      selected
                          ? Icons.check_circle_rounded
                          : Icons.radio_button_unchecked,
                      color: selected ? cs.primary : cs.onSurfaceVariant,
                    ),
                    title: Text(preset['name']?.toString() ?? 'Meal preset'),
                    subtitle: Text(
                      '${preset['mealType'] ?? ''} · $itemCount items',
                    ),
                    onTap: () => setState(() => _selectedId = id),
                  );
                },
              ),
            ),
            TextFormField(
              key: const Key('share-meal-preset-note'),
              maxLength: 400,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Coaching note (optional)',
                hintText: 'Example: try this for post-workout',
              ),
              onChanged: (value) => _note = value,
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
          key: const Key('share-meal-preset-confirm'),
          onPressed: _selectedId == null
              ? null
              : () => Navigator.of(context).pop(
                    {'mealPresetId': _selectedId!, 'coachingNote': _note.trim()},
                  ),
          child: const Text('Share meal preset'),
        ),
      ],
    );
  }
}

class _ShareRecipeDialog extends StatefulWidget {
  const _ShareRecipeDialog({
    required this.recipes,
    required this.clientName,
    this.gymId,
  });

  final List<Map<String, dynamic>> recipes;
  final String clientName;
  final String? gymId;

  @override
  State<_ShareRecipeDialog> createState() => _ShareRecipeDialogState();
}

class _ShareRecipeDialogState extends State<_ShareRecipeDialog> {
  String? _selectedId;
  String _note = '';

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return AlertDialog(
      title: Text('Share recipe with ${widget.clientName}'),
      content: SizedBox(
        width: double.maxFinite,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 300),
              child: ListView.builder(
                shrinkWrap: true,
                itemCount: widget.recipes.length,
                itemBuilder: (context, index) {
                  final recipe = widget.recipes[index];
                  final id = recipe['id']?.toString() ?? '';
                  final selected = _selectedId == id;
                  final ingredientCount = (recipe['ingredients'] as List?)?.length ?? 0;
                  return ListTile(
                    key: Key('share-recipe-$id'),
                    contentPadding: EdgeInsets.zero,
                    selected: selected,
                    leading: Icon(
                      selected
                          ? Icons.check_circle_rounded
                          : Icons.radio_button_unchecked,
                      color: selected ? cs.primary : cs.onSurfaceVariant,
                    ),
                    title: Text(recipe['title']?.toString() ?? 'Recipe'),
                    subtitle: Text(
                      '${recipe['mealType'] ?? ''} · ${recipe['servings'] ?? 0} servings · $ingredientCount ingredients',
                    ),
                    onTap: () => setState(() => _selectedId = id),
                  );
                },
              ),
            ),
            TextFormField(
              key: const Key('share-recipe-note'),
              maxLength: 400,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Coaching note (optional)',
                hintText: 'Example: great for meal prep on Sundays',
              ),
              onChanged: (value) => _note = value,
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
          key: const Key('share-recipe-confirm'),
          onPressed: _selectedId == null
              ? null
              : () => Navigator.of(context).pop(
                    {'recipeId': _selectedId!, 'coachingNote': _note.trim()},
                  ),
          child: const Text('Share recipe'),
        ),
      ],
    );
  }
}

class _AddClientNoteDialog extends StatefulWidget {
  const _AddClientNoteDialog({required this.initialCategory});

  final String initialCategory;

  @override
  State<_AddClientNoteDialog> createState() => _AddClientNoteDialogState();
}

class _AddClientNoteDialogState extends State<_AddClientNoteDialog> {
  final _titleCtrl = TextEditingController();
  final _bodyCtrl = TextEditingController();
  late String _selectedCat = widget.initialCategory;

  @override
  void dispose() {
    _titleCtrl.dispose();
    _bodyCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('New Private Coaching Note'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            DropdownButtonFormField<String>(
              isExpanded: true,
              initialValue: _selectedCat,
              decoration: const InputDecoration(labelText: 'Category'),
              items: const [
                DropdownMenuItem(
                  value: 'COACHING',
                  child: Text('Coaching', maxLines: 1, overflow: TextOverflow.ellipsis),
                ),
                DropdownMenuItem(
                  value: 'INJURY',
                  child: Text('Injury / Limitation', maxLines: 1, overflow: TextOverflow.ellipsis),
                ),
                DropdownMenuItem(
                  value: 'NUTRITION',
                  child: Text('Nutrition', maxLines: 1, overflow: TextOverflow.ellipsis),
                ),
                DropdownMenuItem(
                  value: 'ADHERENCE',
                  child: Text('Adherence', maxLines: 1, overflow: TextOverflow.ellipsis),
                ),
                DropdownMenuItem(
                  value: 'MILESTONE',
                  child: Text('Milestone', maxLines: 1, overflow: TextOverflow.ellipsis),
                ),
              ],
              onChanged: (v) {
                if (v != null) setState(() => _selectedCat = v);
              },
            ),
            const SizedBox(height: 8),
            TextField(
              key: const Key('trainer-note-title-input'),
              controller: _titleCtrl,
              decoration: const InputDecoration(labelText: 'Title (optional)'),
            ),
            const SizedBox(height: 8),
            TextField(
              key: const Key('trainer-note-body-input'),
              controller: _bodyCtrl,
              maxLines: 4,
              decoration: const InputDecoration(
                labelText: 'Private Note',
                hintText: 'Only visible to you — never shared with client',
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
          key: const Key('trainer-note-save-btn'),
          onPressed: () {
            final body = _bodyCtrl.text.trim();
            if (body.isEmpty) return;
            Navigator.of(context).pop({
              'title': _titleCtrl.text.trim(),
              'body': body,
              'category': _selectedCat,
            });
          },
          child: const Text('Save Note'),
        ),
      ],
    );
  }
}

class _ClientCheckInPromptDialog extends StatefulWidget {
  const _ClientCheckInPromptDialog({required this.weekStart});

  final String weekStart;

  @override
  State<_ClientCheckInPromptDialog> createState() =>
      _ClientCheckInPromptDialogState();
}

class _ClientCheckInPromptDialogState extends State<_ClientCheckInPromptDialog> {
  final _ctrl = TextEditingController();

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('Review Check-In (${widget.weekStart})'),
      content: TextField(
        controller: _ctrl,
        maxLines: 3,
        decoration: const InputDecoration(
          labelText: 'Feedback for client',
          hintText: 'Notes on adherence, weight trend, or next week focus...',
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () {
            final t = _ctrl.text.trim();
            if (t.isNotEmpty) Navigator.of(context).pop(t);
          },
          child: const Text('Submit Review'),
        ),
      ],
    );
  }
}

class _BookPtDialog extends StatefulWidget {
  const _BookPtDialog({required this.hasCrmProfile});

  final bool hasCrmProfile;

  @override
  State<_BookPtDialog> createState() => _BookPtDialogState();
}

class _BookPtDialogState extends State<_BookPtDialog> {
  final _notesCtrl = TextEditingController();
  DateTime _selectedDate = DateTime.now().add(const Duration(days: 1));
  TimeOfDay _selectedTime = const TimeOfDay(hour: 10, minute: 0);

  @override
  void dispose() {
    _notesCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Schedule PT Session'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!widget.hasCrmProfile)
            const Padding(
              padding: EdgeInsets.only(bottom: 10),
              child: Text(
                'Note: Requires a linked gym CRM Customer profile for PT billing.',
                style: TextStyle(fontSize: 12, color: ForgeColors.warning),
              ),
            ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Date'),
            subtitle: Text(_selectedDate.toIso8601String().slice(0, 10)),
            trailing: const Icon(Icons.calendar_today, size: 18),
            onTap: () async {
              final picked = await showDatePicker(
                context: context,
                initialDate: _selectedDate,
                firstDate: DateTime.now(),
                lastDate: DateTime.now().add(const Duration(days: 90)),
              );
              if (picked != null) setState(() => _selectedDate = picked);
            },
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Start Time (60 min session)'),
            subtitle: Text(_selectedTime.format(context)),
            trailing: const Icon(Icons.schedule, size: 18),
            onTap: () async {
              final picked = await showTimePicker(
                context: context,
                initialTime: _selectedTime,
              );
              if (picked != null) setState(() => _selectedTime = picked);
            },
          ),
          TextField(
            controller: _notesCtrl,
            decoration: const InputDecoration(
              labelText: 'Session Focus / Notes (optional)',
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () {
            final start = DateTime(
              _selectedDate.year,
              _selectedDate.month,
              _selectedDate.day,
              _selectedTime.hour,
              _selectedTime.minute,
            );
            final notes = _notesCtrl.text.trim();
            Navigator.of(context).pop({
              'start': start,
              'notes': notes.isEmpty ? null : notes,
            });
          },
          child: const Text('Book Session'),
        ),
      ],
    );
  }
}
