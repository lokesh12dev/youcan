import 'package:flutter/material.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import 'pocket_inbox_panel.dart';
import 'widgets/owner_components.dart';

class PocketCrmTab extends StatefulWidget {
  const PocketCrmTab({
    super.key,
    required this.api,
    required this.orgId,
    required this.workspace,
    required this.branchId,
    required this.hasPermission,
    required this.refreshTick,
    this.channelsData,
    this.onProbeChannel,
    this.onDataMutated,
  });

  final ForgeApiClient api;
  final String orgId;
  final Map<String, dynamic> workspace;
  final String branchId;
  final bool Function(String perm) hasPermission;
  final int refreshTick;
  final Map<String, dynamic>? channelsData;
  final void Function(String branchId, String channelType)? onProbeChannel;
  final VoidCallback? onDataMutated;

  @override
  State<PocketCrmTab> createState() => _PocketCrmTabState();
}

class _PocketCrmTabState extends State<PocketCrmTab> {
  bool _loading = true;
  String? _error;
  int _section = 0; // 0=Leads/Pipeline, 1=Tasks, 2=Trials, 3=Quotes

  List<Map<String, dynamic>> _stages = [];
  List<Map<String, dynamic>> _leads = [];
  List<Map<String, dynamic>> _tasks = [];
  List<Map<String, dynamic>> _trials = [];
  List<Map<String, dynamic>> _quotes = [];
  List<Map<String, dynamic>> _plans = [];
  Map<String, dynamic>? _report;

  String get _entityId {
    final entities = List<Map<String, dynamic>>.from(
      widget.workspace['legalEntities'] as List? ?? const [],
    );
    return entities.isNotEmpty ? (entities.first['id']?.toString() ?? '') : '';
  }

  String get _defaultBranchId {
    if (widget.branchId.isNotEmpty) return widget.branchId;
    final branches = List<Map<String, dynamic>>.from(
      widget.workspace['branches'] as List? ?? const [],
    );
    return branches.isNotEmpty ? (branches.first['id']?.toString() ?? '') : '';
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant PocketCrmTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.orgId != widget.orgId ||
        oldWidget.branchId != widget.branchId ||
        oldWidget.refreshTick != widget.refreshTick) {
      _load();
    }
  }

  Future<void> _load() async {
    if (!widget.hasPermission('CRM_READ')) {
      setState(() => _loading = false);
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    final effBr = widget.branchId.isEmpty ? null : widget.branchId;
    try {
      final results = await Future.wait([
        widget.api.fetchCrmBoard(widget.orgId, branchId: effBr),
        widget.api.fetchCrmLeads(widget.orgId, branchId: effBr),
        widget.api.fetchCrmTasks(widget.orgId, branchId: effBr),
        widget.api.fetchCrmTrials(widget.orgId, branchId: effBr),
        widget.api.fetchCrmQuotations(widget.orgId, branchId: effBr),
        widget.hasPermission('CRM_REPORT_READ')
            ? widget.api.fetchCrmReports(widget.orgId, branchId: effBr)
            : Future.value(<String, dynamic>{}),
        widget.hasPermission('BILLING_READ') || widget.hasPermission('CUSTOMER_READ')
            ? widget.api.fetchMembershipPlans(widget.orgId, legalEntityId: _entityId)
            : Future.value(<Map<String, dynamic>>[]),
      ]);

      final board = results[0] as Map<String, dynamic>;
      final pipe = board['pipeline'] as Map<String, dynamic>?;
      final leadsMap = results[1] as Map<String, dynamic>;
      final tasksMap = results[2] as Map<String, dynamic>;
      final trialsMap = results[3] as Map<String, dynamic>;
      final quotesMap = results[4] as Map<String, dynamic>;
      final reportMap = results[5] as Map<String, dynamic>;
      final plansList = results[6] as List<Map<String, dynamic>>;

      if (!mounted) return;
      setState(() {
        _stages = List<Map<String, dynamic>>.from(pipe?['stages'] as List? ?? const []);
        _leads = List<Map<String, dynamic>>.from(leadsMap['leads'] as List? ?? const []);
        _tasks = List<Map<String, dynamic>>.from(tasksMap['tasks'] as List? ?? const []);
        _trials = List<Map<String, dynamic>>.from(trialsMap['trials'] as List? ?? const []);
        _quotes = List<Map<String, dynamic>>.from(quotesMap['quotations'] as List? ?? const []);
        _report = reportMap.isEmpty ? null : reportMap;
        _plans = plansList;
        _loading = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.toString();
        _loading = false;
      });
    }
  }

  void _snack(String msg, {bool error = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: error ? ForgeColors.danger : null,
      ),
    );
  }

  Future<void> _openAddLeadSheet() async {
    final nameCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final interestCtrl = TextEditingController(text: 'Membership Enquiry');
    String source = 'WALK_IN';
    var saving = false;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
          padding: EdgeInsets.fromLTRB(
            16,
            16,
            16,
            MediaQuery.of(ctx).viewInsets.bottom + 18,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Add Gym Lead',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: nameCtrl,
                decoration: const InputDecoration(
                  labelText: 'Prospect Name',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: phoneCtrl,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(
                  labelText: 'Phone / WhatsApp Number',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: source,
                decoration: const InputDecoration(
                  labelText: 'Enquiry Source',
                  border: OutlineInputBorder(),
                ),
                items: const [
                  DropdownMenuItem(value: 'WALK_IN', child: Text('Walk-In')),
                  DropdownMenuItem(value: 'WHATSAPP', child: Text('WhatsApp')),
                  DropdownMenuItem(value: 'INSTAGRAM', child: Text('Instagram')),
                  DropdownMenuItem(value: 'PHONE_ENQUIRY', child: Text('Phone')),
                  DropdownMenuItem(value: 'REFERRAL', child: Text('Referral')),
                ],
                onChanged: (v) => setSheetState(() => source = v ?? 'WALK_IN'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: interestCtrl,
                decoration: const InputDecoration(
                  labelText: 'Interest (Plan / PT)',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 14),
              ElevatedButton(
                onPressed: saving
                    ? null
                    : () async {
                        if (_defaultBranchId.isEmpty) return;
                        setSheetState(() => saving = true);
                        try {
                          final created = await widget.api.createCrmLead(
                            widget.orgId,
                            {
                              'branchId': _defaultBranchId,
                              if (nameCtrl.text.trim().isNotEmpty)
                                'fullName': nameCtrl.text.trim(),
                              if (phoneCtrl.text.trim().isNotEmpty)
                                'phone': phoneCtrl.text.trim(),
                              'source': source,
                              'membershipInterest': interestCtrl.text.trim(),
                              'autoClassify': true,
                            },
                          );
                          if (!ctx.mounted) return;
                          Navigator.pop(ctx);
                          final dup = created['duplicateScan'] as Map<String, dynamic>?;
                          final cands = dup?['candidates'] as List? ?? const [];
                          _snack(
                            cands.isNotEmpty
                                ? 'Lead created (${cands.length} potential phone/profile match flagged — not auto-merged)'
                                : 'Lead created in New Lead stage',
                          );
                          widget.onDataMutated?.call();
                          _load();
                        } catch (e) {
                          setSheetState(() => saving = false);
                          _snack(e.toString(), error: true);
                        }
                      },
                child: Text(saving ? 'Saving...' : 'Create Lead'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openSimulateWaSheet() async {
    final msgCtrl = TextEditingController(
      text: 'Hi, how much for a three-month membership?',
    );
    final senderCtrl = TextEditingController(text: '919840011122@c.us');
    var running = false;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
          padding: EdgeInsets.fromLTRB(
            16,
            16,
            16,
            MediaQuery.of(ctx).viewInsets.bottom + 18,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: const [
                  Expanded(
                    child: Text(
                      'Simulate WhatsApp Enquiry',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                    ),
                  ),
                  OwnerStatusPill(
                    label: 'Simulated Sandbox',
                    tone: OwnerPillTone.warning,
                  ),
                ],
              ),
              const SizedBox(height: 6),
              const Text(
                'Live OpenWA & Instagram sending remain disabled in Phase 5. Simulates inbound classification + draft reply safely.',
                style: TextStyle(fontSize: 12),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: senderCtrl,
                decoration: const InputDecoration(
                  labelText: 'Sender JID (@c.us or @lid)',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: msgCtrl,
                maxLines: 2,
                decoration: const InputDecoration(
                  labelText: 'Inbound Message Text',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 14),
              ElevatedButton(
                onPressed: running
                    ? null
                    : () async {
                        setSheetState(() => running = true);
                        try {
                          final res = await widget.api.simulateCrmInbound(
                            widget.orgId,
                            {
                              'channel': 'WHATSAPP_MOCK',
                              'branchId': _defaultBranchId,
                              'channelAccountId': 'mobile-wa-mock',
                              'providerEventId':
                                  'mob-sim-${DateTime.now().millisecondsSinceEpoch}',
                              'senderRawId': senderCtrl.text.trim(),
                              'bodyText': msgCtrl.text.trim(),
                            },
                          );
                          if (!ctx.mounted) return;
                          Navigator.pop(ctx);
                          final cls = res['classification'] as Map<String, dynamic>?;
                          _snack(
                            'Simulated lead ${res['leadNumber']} • Intent: ${cls?['detectedIntent'] ?? 'UNCLASSIFIED'}',
                          );
                          widget.onDataMutated?.call();
                          _load();
                        } catch (e) {
                          setSheetState(() => running = false);
                          _snack(e.toString(), error: true);
                        }
                      },
                child: Text(running ? 'Simulating...' : 'Run Inbound Simulator'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openLeadActions(Map<String, dynamic> lead) async {
    final leadId = lead['id'].toString();
    final curStage = lead['currentStage'] as Map<String, dynamic>?;
    final curStageOrder = (curStage?['displayOrder'] as num?)?.toInt() ?? 1;
    final openStages = _stages
        .where((s) => s['category'] == 'OPEN')
        .toList();
    final nextStage = openStages.firstWhere(
      (s) => ((s['displayOrder'] as num?)?.toInt() ?? 0) > curStageOrder,
      orElse: () => <String, dynamic>{},
    );

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              '${lead['leadNumber']} • ${lead['fullName'] ?? lead['displayPhone'] ?? 'Prospect'}',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 4),
            Text(
              'Stage: ${curStage?['name'] ?? ''} • Source: ${lead['originalSource'] ?? ''}',
              style: const TextStyle(fontSize: 12),
            ),
            const SizedBox(height: 12),
            if (widget.hasPermission('STAGE_TRANSITION') &&
                nextStage.isNotEmpty &&
                lead['status'] != 'CONVERTED')
              ElevatedButton.icon(
                icon: const Icon(Icons.arrow_forward),
                label: Text('Advance to ${nextStage['name']}'),
                onPressed: () async {
                  try {
                    await widget.api.moveCrmLeadStage(
                      widget.orgId,
                      leadId,
                      toStageId: nextStage['id'].toString(),
                      expectedVersion: (lead['version'] as num?)?.toInt(),
                    );
                    if (!ctx.mounted) return;
                    Navigator.pop(ctx);
                    _snack('Moved to ${nextStage['name']}');
                    widget.onDataMutated?.call();
                    _load();
                  } catch (e) {
                    _snack(e.toString(), error: true);
                  }
                },
              ),
            const SizedBox(height: 8),
            if (widget.hasPermission('TRIAL_MANAGE') && lead['status'] != 'CONVERTED')
              OutlinedButton.icon(
                icon: const Icon(Icons.event_available),
                label: const Text('Book Free Trial (+2h Slot)'),
                onPressed: () async {
                  try {
                    final slot = DateTime.now().add(const Duration(hours: 2)).toUtc().toIso8601String();
                    await widget.api.bookCrmTrial(widget.orgId, {
                      'legalEntityId': _entityId,
                      'branchId': lead['branchId'] ?? _defaultBranchId,
                      'leadId': leadId,
                      'trialType': 'FREE_TRIAL',
                      'scheduledStartIso': slot,
                      'durationMinutes': 60,
                      'issueTemporaryPass': true,
                    });
                    if (!ctx.mounted) return;
                    Navigator.pop(ctx);
                    _snack('Free trial booked with temporary visitor pass');
                    widget.onDataMutated?.call();
                    _load();
                  } catch (e) {
                    _snack(e.toString(), error: true);
                  }
                },
              ),
            const SizedBox(height: 8),
            if (widget.hasPermission('LEAD_CONVERT') &&
                lead['status'] != 'CONVERTED' &&
                _plans.isNotEmpty)
              OutlinedButton.icon(
                icon: const Icon(Icons.verified_user_outlined),
                label: Text('Convert -> ${_plans.first['name']}'),
                onPressed: () async {
                  try {
                    final planId = _plans.first['id'].toString();
                    final today = DateTime.now().toIso8601String().substring(0, 10);
                    await widget.api.convertCrmLead(widget.orgId, leadId, {
                      'idempotencyKey': 'mob-conv-$leadId-${DateTime.now().millisecondsSinceEpoch}',
                      'legalEntityId': _entityId,
                      'branchId': lead['branchId'] ?? _defaultBranchId,
                      'conversionKind': 'MEMBERSHIP',
                      'membershipPlanId': planId,
                      'startDate': today,
                      'postInvoice': true,
                    });
                    if (!ctx.mounted) return;
                    Navigator.pop(ctx);
                    _snack('Lead converted & invoice posted cleanly!');
                    widget.onDataMutated?.call();
                    _load();
                  } catch (e) {
                    _snack(e.toString(), error: true);
                  }
                },
              ),
          ],
        ),
      ),
    );
  }

  Widget? _buildMessagingBoundaryCard() {
    if (widget.channelsData == null) return null;
    final channels = List<Map<String, dynamic>>.from(
      widget.channelsData?['channels'] as List? ?? const [],
    );
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: const [
                Expanded(
                  child: Text(
                    'Messaging Boundary (OpenWA & IG)',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
                  ),
                ),
                OwnerStatusPill(
                  label: 'Mock Contract Only',
                  tone: OwnerPillTone.warning,
                ),
              ],
            ),
            const SizedBox(height: 4),
            const Text(
              'Live WhatsApp & Instagram outbound sending remains disabled (ENABLE_OPENWA_LIVE=false).',
              style: TextStyle(fontSize: 11),
            ),
            if (channels.isNotEmpty) ...[
              const SizedBox(height: 6),
              ...channels.map(
                (c) => ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    '${c['channelType']} (${(c['branch'] as Map?)?['code'] ?? ''})',
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12),
                  ),
                  subtitle: Text(
                    'Engine: ${c['engine']} • Paused: ${c['messagingPaused']}',
                    style: const TextStyle(fontSize: 11),
                  ),
                  trailing: widget.hasPermission('CHANNEL_CONFIG_WRITE') &&
                          widget.onProbeChannel != null
                      ? OutlinedButton(
                          onPressed: () => widget.onProbeChannel!(
                            c['branchId'].toString(),
                            c['channelType'].toString(),
                          ),
                          child: const Text('Probe'),
                        )
                      : null,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final boundaryCard = _buildMessagingBoundaryCard();

    if (!widget.hasPermission('CRM_READ')) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
        children: [
          ?boundaryCard,
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('CRM access is restricted for your assigned role.'),
            ),
          ),
        ],
      );
    }

    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_error != null) {
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ?boundaryCard,
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Unable to load CRM', style: TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text(_error!, style: const TextStyle(fontSize: 12)),
                  const SizedBox(height: 10),
                  ElevatedButton(onPressed: _load, child: const Text('Retry')),
                ],
              ),
            ),
          ),
        ],
      );
    }

    final openLeadsCount = _leads.where((l) => l['status'] == 'OPEN' || l['status'] == 'QUALIFIED').length;
    final openTasksCount = _tasks.where((t) => t['status'] != 'COMPLETED' && t['status'] != 'CANCELLED').length;
    final overdueTasksCount = _tasks.where((t) => t['isOverdue'] == true).length;
    final fva = _report?['forecastVsActual'] as Map<String, dynamic>?;
    final weighted = fva?['weightedForecast'] as Map<String, dynamic>?;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
        children: [
          ?boundaryCard,
          Row(
            children: [
              Expanded(
                child: OwnerKpiTile(
                  label: 'Open Leads',
                  valueText: '$openLeadsCount',
                  subtitle: '${_leads.length} total',
                  badgeLabel: 'CRM Live',
                  tone: OwnerPillTone.live,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OwnerKpiTile(
                  label: 'Follow-Ups',
                  valueText: '$openTasksCount',
                  subtitle: '$overdueTasksCount overdue',
                  badgeLabel: overdueTasksCount > 0 ? 'SLA Alert' : 'On Track',
                  tone: overdueTasksCount > 0 ? OwnerPillTone.danger : OwnerPillTone.live,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: OwnerKpiTile(
                  label: 'Trials',
                  valueText: '${_trials.length}',
                  subtitle: '${_quotes.length} quotes (0 GL)',
                  badgeLabel: 'Phase 5',
                  tone: OwnerPillTone.neutral,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OwnerKpiTile(
                  label: 'Est. Forecast',
                  valueText: weighted != null ? '₹${weighted['amountDecimal']}' : '₹0.00',
                  subtitle: 'Weighted (Not GL)',
                  badgeLabel: 'Estimate',
                  tone: OwnerPillTone.warning,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                if (widget.hasPermission('LEAD_CREATE'))
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ElevatedButton.icon(
                      icon: const Icon(Icons.person_add_alt_1, size: 16),
                      label: const Text('Add Lead'),
                      onPressed: _openAddLeadSheet,
                    ),
                  ),
                if (widget.hasPermission('CRM_WRITE'))
                  OutlinedButton.icon(
                    icon: const Icon(Icons.chat_bubble_outline, size: 16),
                    label: const Text('Simulate WA'),
                    onPressed: _openSimulateWaSheet,
                  ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 6,
            children: [
              ChoiceChip(
                label: Text('Leads (${_leads.length})'),
                selected: _section == 0,
                onSelected: (_) => setState(() => _section = 0),
              ),
              ChoiceChip(
                label: Text('Tasks ($openTasksCount)'),
                selected: _section == 1,
                onSelected: (_) => setState(() => _section = 1),
              ),
              ChoiceChip(
                label: Text('Trials (${_trials.length})'),
                selected: _section == 2,
                onSelected: (_) => setState(() => _section = 2),
              ),
              ChoiceChip(
                label: Text('Quotes (${_quotes.length})'),
                selected: _section == 3,
                onSelected: (_) => setState(() => _section = 3),
              ),
              if (widget.hasPermission('INBOX_READ'))
                ChoiceChip(
                  label: const Text('Inbox'),
                  selected: _section == 4,
                  onSelected: (_) => setState(() => _section = 4),
                ),
            ],
          ),
          const SizedBox(height: 10),
          if (_section == 0)
            ...(_leads.isEmpty
                ? [
                    const Card(
                      child: Padding(
                        padding: EdgeInsets.all(16),
                        child: Text('No leads in this branch yet. Tap Add Lead or Simulate WA.'),
                      ),
                    ),
                  ]
                : _leads.map((l) {
                    final st = l['currentStage'] as Map<String, dynamic>?;
                    final est = l['estimatedValue'] as Map<String, dynamic>?;
                    return Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        onTap: () => _openLeadActions(l),
                        title: Text(
                          '${l['fullName'] ?? l['displayPhone'] ?? l['leadNumber']}',
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                        ),
                        subtitle: Text(
                          '${l['leadNumber']} • ${st?['name'] ?? ''} • ${l['originalSource'] ?? ''}',
                          style: const TextStyle(fontSize: 12),
                        ),
                        trailing: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              '₹${est?['amountDecimal'] ?? '0.00'}',
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
                            ),
                            OwnerStatusPill(
                              label: (l['status'] ?? 'OPEN').toString(),
                              tone: l['status'] == 'CONVERTED'
                                  ? OwnerPillTone.live
                                  : OwnerPillTone.neutral,
                            ),
                          ],
                        ),
                      ),
                    );
                  })),
          if (_section == 1)
            ...(_tasks.isEmpty
                ? [const Card(child: Padding(padding: EdgeInsets.all(16), child: Text('No follow-up tasks pending.')))]
                : _tasks.map((t) {
                    final isDone = t['status'] == 'COMPLETED';
                    return Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        title: Text(
                          (t['title'] ?? '').toString(),
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                        ),
                        subtitle: Text(
                          'Due ${(t['dueAt'] ?? '').toString().substring(0, 10)} • ${t['status']}',
                          style: TextStyle(
                            fontSize: 12,
                            color: t['isOverdue'] == true ? ForgeColors.danger : null,
                          ),
                        ),
                        trailing: !isDone && widget.hasPermission('TASK_MANAGE')
                            ? OutlinedButton(
                                onPressed: () async {
                                  await widget.api.completeCrmTask(
                                    widget.orgId,
                                    t['id'].toString(),
                                  );
                                  _snack('Follow-up completed');
                                  _load();
                                },
                                child: const Text('Done'),
                              )
                            : OwnerStatusPill(
                                label: (t['status'] ?? '').toString(),
                                tone: isDone ? OwnerPillTone.live : OwnerPillTone.neutral,
                              ),
                      ),
                    );
                  })),
          if (_section == 2)
            ...(_trials.isEmpty
                ? [const Card(child: Padding(padding: EdgeInsets.all(16), child: Text('No trial bookings scheduled.')))]
                : _trials.map((tr) {
                    final ld = tr['lead'] as Map<String, dynamic>?;
                    final active = tr['status'] == 'CONFIRMED' || tr['status'] == 'REQUESTED';
                    return Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        title: Text(
                          '${ld?['fullName'] ?? ld?['leadNumber'] ?? 'Lead'} (${tr['trialType']})',
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                        ),
                        subtitle: Text(
                          '${(tr['scheduledStartAt'] ?? '').toString().substring(0, 16)} • ${tr['status']}${tr['temporaryPassCode'] != null ? ' • ${tr['temporaryPassCode']}' : ''}',
                          style: const TextStyle(fontSize: 12),
                        ),
                        trailing: active && widget.hasPermission('TRIAL_MANAGE')
                            ? OutlinedButton(
                                onPressed: () async {
                                  await widget.api.updateCrmTrialStatus(
                                    widget.orgId,
                                    tr['id'].toString(),
                                    status: 'COMPLETED',
                                  );
                                  _snack('Trial marked completed');
                                  _load();
                                },
                                child: const Text('Complete'),
                              )
                            : OwnerStatusPill(
                                label: (tr['status'] ?? '').toString(),
                                tone: tr['status'] == 'COMPLETED'
                                    ? OwnerPillTone.live
                                    : OwnerPillTone.neutral,
                              ),
                      ),
                    );
                  })),
          if (_section == 3)
            ...(_quotes.isEmpty
                ? [const Card(child: Padding(padding: EdgeInsets.all(16), child: Text('No quotations created yet.')))]
                : _quotes.map((q) {
                    final c = q['contact'] as Map<String, dynamic>?;
                    final tot = q['grandTotal'] as Map<String, dynamic>?;
                    return Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        title: Text(
                          '${q['quotationNumber']} • ${c?['fullName'] ?? ''}',
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                        ),
                        subtitle: Text(
                          'Status: ${q['status']} • Valid until ${q['expiryDate']} • Zero GL',
                          style: const TextStyle(fontSize: 12),
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              '₹${tot?['amountDecimal'] ?? '0.00'}',
                              style: const TextStyle(fontWeight: FontWeight.w800),
                            ),
                            if (widget.hasPermission('INVOICE_WHATSAPP_SEND'))
                              IconButton(
                                tooltip: 'Send Quotation PDF to WhatsApp',
                                icon: const Icon(Icons.send, size: 18),
                                onPressed: () => openSendWhatsappDocSheet(
                                  context: context,
                                  api: widget.api,
                                  orgId: widget.orgId,
                                  documentType: 'QUOTATION',
                                  documentId: q['id'].toString(),
                                  documentNumber: q['quotationNumber'].toString(),
                                  onSent: () => _snack('Quotation PDF queued to WhatsApp.'),
                                ),
                              ),
                          ],
                        ),
                      ),
                    );
                  })),
          if (_section == 4 && widget.hasPermission('INBOX_READ'))
            PocketInboxPanel(
              api: widget.api,
              orgId: widget.orgId,
              branchId: widget.branchId,
              hasPermission: widget.hasPermission,
            ),
        ],
      ),
    );
  }
}
