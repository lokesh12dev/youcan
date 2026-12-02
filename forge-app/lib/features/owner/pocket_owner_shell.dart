import 'package:flutter/material.dart';
import '../../models/user_role.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import 'widgets/owner_components.dart';

class PocketOwnerShell extends StatefulWidget {
  const PocketOwnerShell({
    super.key,
    required this.session,
    required this.api,
    required this.onLogout,
    this.onSwitchToMemberMode,
    this.onThemeChanged,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final Future<void> Function({bool deleteAccount}) onLogout;
  final VoidCallback? onSwitchToMemberMode;
  final Future<void> Function(String themePref)? onThemeChanged;

  @override
  State<PocketOwnerShell> createState() => _PocketOwnerShellState();
}

class _PocketOwnerShellState extends State<PocketOwnerShell> {
  int _tabIndex = 0;
  bool _loading = true;
  String? _errorText;
  String? _statusNotice;

  Map<String, dynamic>? _context;
  List<Map<String, dynamic>> _workspaces = [];
  String _selectedOrgId = '';
  String _selectedBranchId = ''; // '' => All Allowed

  Map<String, dynamic>? _overview;
  List<Map<String, dynamic>> _memberships = [];
  Map<String, dynamic>? _channelsData;
  List<Map<String, dynamic>> _auditLogs = [];

  @override
  void initState() {
    super.initState();
    _loadWorkspace();
  }

  Map<String, dynamic>? get _activeWorkspace {
    for (final w in _workspaces) {
      final org = Map<String, dynamic>.from(w['organization'] as Map);
      if (org['id']?.toString() == _selectedOrgId) {
        return w;
      }
    }
    return _workspaces.isNotEmpty ? _workspaces.first : null;
  }

  bool _hasPermission(String perm) {
    final ws = _activeWorkspace;
    if (ws == null) return false;
    final perms = List<String>.from(ws['permissions'] as List? ?? const []);
    return perms.contains(perm);
  }

  Future<void> _loadWorkspace() async {
    setState(() {
      _loading = true;
      _errorText = null;
    });
    try {
      final ctx = await widget.api.fetchOwnerContext();
      final rawWs = List<Map<String, dynamic>>.from(
        ctx['workspaces'] as List? ?? const [],
      );
      if (!mounted) return;
      if (rawWs.isEmpty) {
        setState(() {
          _context = ctx;
          _workspaces = [];
          _loading = false;
        });
        return;
      }

      final activeOrg = _selectedOrgId.isNotEmpty &&
              rawWs.any((w) => (w['organization'] as Map)['id'] == _selectedOrgId)
          ? _selectedOrgId
          : ((rawWs.first['organization'] as Map)['id'] ?? '').toString();

      setState(() {
        _context = ctx;
        _workspaces = rawWs;
        _selectedOrgId = activeOrg;
      });

      await _loadOrgScopedData();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _errorText = e.message;
        _loading = false;
      });
    }
  }

  Future<void> _loadOrgScopedData() async {
    if (_selectedOrgId.isEmpty) return;
    setState(() {
      _loading = true;
      _errorText = null;
    });
    try {
      final futures = <Future<void>>[];

      if (_hasPermission('DASHBOARD_READ')) {
        futures.add(
          widget.api
              .fetchOwnerOverview(
                _selectedOrgId,
                branchId: _selectedBranchId.isEmpty ? null : _selectedBranchId,
              )
              .then((v) => _overview = v),
        );
      } else {
        _overview = null;
      }

      if (_hasPermission('ORG_READ')) {
        futures.add(
          widget.api
              .fetchOwnerMemberships(_selectedOrgId)
              .then((v) => _memberships = v),
        );
      }

      if (_hasPermission('CHANNEL_CONFIG_READ')) {
        futures.add(
          widget.api
              .fetchOwnerChannels(_selectedOrgId)
              .then((v) => _channelsData = v),
        );
      }

      if (_hasPermission('AUDIT_READ')) {
        futures.add(
          widget.api
              .fetchOwnerAuditLogs(
                _selectedOrgId,
                branchId: _selectedBranchId.isEmpty ? null : _selectedBranchId,
              )
              .then((v) => _auditLogs = v),
        );
      }

      await Future.wait(futures);
      if (!mounted) return;
      setState(() => _loading = false);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _errorText = e.message;
        _loading = false;
      });
    }
  }

  Future<void> _showCreateBranchDialog() async {
    final codeCtrl = TextEditingController();
    final nameCtrl = TextEditingController();
    final cityCtrl = TextEditingController(text: 'Chennai');
    final capCtrl = TextEditingController(text: '100');

    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Branch'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: codeCtrl,
              decoration: const InputDecoration(labelText: 'Branch Code (e.g. VEL-03)'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: nameCtrl,
              decoration: const InputDecoration(labelText: 'Branch Name'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: cityCtrl,
              decoration: const InputDecoration(labelText: 'City'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: capCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Max Capacity'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: ForgeColors.lime,
              foregroundColor: ForgeColors.charcoal,
            ),
            onPressed: () async {
              if (codeCtrl.text.trim().isEmpty || nameCtrl.text.trim().isEmpty) {
                return;
              }
              try {
                await widget.api.createOwnerBranch(_selectedOrgId, {
                  'code': codeCtrl.text.trim(),
                  'name': nameCtrl.text.trim(),
                  'city': cityCtrl.text.trim(),
                  if (int.tryParse(capCtrl.text.trim()) != null)
                    'maxCapacity': int.parse(capCtrl.text.trim()),
                });
                if (ctx.mounted) Navigator.pop(ctx, true);
              } on ApiException catch (e) {
                if (mounted) {
                  setState(() => _statusNotice = e.message);
                }
                if (ctx.mounted) Navigator.pop(ctx, false);
              }
            },
            child: const Text('Create'),
          ),
        ],
      ),
    );

    if (created == true) {
      setState(() => _statusNotice = 'Branch created cleanly in PostgreSQL.');
      await _loadWorkspace();
    }
  }

  Future<void> _runMockProbe(String branchId, String channelType) async {
    try {
      final res = await widget.api.runOwnerMessagingMockProbe(
        _selectedOrgId,
        branchId: branchId,
        channelType: channelType,
      );
      final result = Map<String, dynamic>.from(res['result'] as Map? ?? const {});
      if (!mounted) return;
      setState(() {
        _statusNotice = 'Mock Probe ($channelType): ${result['deliveryState']}';
      });
      await _loadOrgScopedData();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _statusNotice = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ws = _activeWorkspace;
    final orgMap = ws != null
        ? Map<String, dynamic>.from(ws['organization'] as Map)
        : <String, dynamic>{};
    final branches = List<Map<String, dynamic>>.from(
      ws?['branches'] as List? ?? const [],
    );
    final hasAllBranches = ws?['hasAllBranchAccess'] == true;

    Widget body;
    if (_loading) {
      body = const Center(child: CircularProgressIndicator());
    } else if (_errorText != null) {
      body = Padding(
        padding: const EdgeInsets.all(16),
        child: OwnerErrorCard(message: _errorText!, onRetry: _loadWorkspace),
      );
    } else if (_workspaces.isEmpty) {
      body = Padding(
        padding: const EdgeInsets.all(16),
        child: OwnerEmptyCard(
          title: 'No Owner Workspace Assigned',
          description:
              'Account ${_context?['userName'] ?? widget.session.userName} does not belong to any organization role.',
          action: widget.onSwitchToMemberMode != null
              ? FilledButton(
                  onPressed: widget.onSwitchToMemberMode,
                  child: const Text('Return to Member Mode'),
                )
              : null,
        ),
      );
    } else {
      final pages = [
        _buildOverviewTab(orgMap),
        _buildFinanceTab(orgMap, ws!),
        _buildCrmTab(),
        _buildOperationsTab(branches),
        _buildMoreTab(orgMap),
      ];
      body = IndexedStack(index: _tabIndex, children: pages);
    }

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              (orgMap['name'] ?? 'FORGE Pocket Owner').toString(),
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
            ),
            Text(
              'Pocket Owner • Phase 1',
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w600,
                color: Theme.of(context).brightness == Brightness.dark
                    ? ForgeColors.darkTextSecondary
                    : ForgeColors.textSecondary,
              ),
            ),
          ],
        ),
        actions: [
          if (branches.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  value: _selectedBranchId,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: Theme.of(context).brightness == Brightness.dark
                        ? ForgeColors.darkTextPrimary
                        : ForgeColors.charcoal,
                  ),
                  items: [
                    if (hasAllBranches)
                      const DropdownMenuItem(value: '', child: Text('All Branches')),
                    ...branches.map(
                      (b) => DropdownMenuItem(
                        value: b['id'].toString(),
                        child: Text(b['code']?.toString() ?? b['name'].toString()),
                      ),
                    ),
                  ],
                  onChanged: (next) {
                    if (next == null) return;
                    setState(() => _selectedBranchId = next);
                    _loadOrgScopedData();
                  },
                ),
              ),
            ),
          IconButton(
            onPressed: _loadWorkspace,
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh',
          ),
        ],
      ),
      body: Column(
        children: [
          if (_statusNotice != null)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.fromLTRB(16, 4, 16, 4),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: ForgeColors.limeSoft,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      _statusNotice!,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: ForgeColors.charcoal,
                      ),
                    ),
                  ),
                  InkWell(
                    onTap: () => setState(() => _statusNotice = null),
                    child: const Icon(Icons.close, size: 16, color: ForgeColors.charcoal),
                  ),
                ],
              ),
            ),
          Expanded(child: body),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        backgroundColor: Theme.of(context).brightness == Brightness.dark
            ? ForgeColors.darkSurface
            : ForgeColors.surface,
        indicatorColor: ForgeColors.lime,
        onDestinationSelected: (idx) => setState(() => _tabIndex = idx),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.dashboard_outlined),
            selectedIcon: Icon(Icons.dashboard),
            label: 'Overview',
          ),
          NavigationDestination(
            icon: Icon(Icons.account_balance_wallet_outlined),
            selectedIcon: Icon(Icons.account_balance_wallet),
            label: 'Finance',
          ),
          NavigationDestination(
            icon: Icon(Icons.people_alt_outlined),
            selectedIcon: Icon(Icons.people_alt),
            label: 'CRM',
          ),
          NavigationDestination(
            icon: Icon(Icons.storefront_outlined),
            selectedIcon: Icon(Icons.storefront),
            label: 'Operations',
          ),
          NavigationDestination(
            icon: Icon(Icons.grid_view_outlined),
            selectedIcon: Icon(Icons.grid_view),
            label: 'More',
          ),
        ],
      ),
    );
  }

  Widget _buildOverviewTab(Map<String, dynamic> orgMap) {
    if (!_hasPermission('DASHBOARD_READ') || _overview == null) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: OwnerEmptyCard(
          title: 'Overview Restricted',
          description:
              'Your assigned role does not hold DASHBOARD_READ permission in this organization.',
        ),
      );
    }

    final metrics = Map<String, dynamic>.from(
      _overview!['liveFoundationMetrics'] as Map? ?? const {},
    );
    final slots = List<Map<String, dynamic>>.from(
      _overview!['kpiSlots'] as List? ?? const [],
    );
    final actions = List<Map<String, dynamic>>.from(
      _overview!['todaysActions'] as List? ?? const [],
    );

    return RefreshIndicator(
      onRefresh: _loadOrgScopedData,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
        children: [
          OwnerKpiTile(
            label: 'Active Branches',
            valueText: '${metrics['activeBranchesCount'] ?? 0}',
            subtitle:
                '${metrics['legalEntitiesCount'] ?? 1} legal entity • ${orgMap['baseCurrency'] ?? 'INR'}',
            badgeLabel: 'Live Postgres',
            tone: OwnerPillTone.live,
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: OwnerKpiTile(
                  label: 'Team Roles',
                  valueText: '${metrics['staffRolesAssignedCount'] ?? 0}',
                  subtitle: 'Active assignments',
                  badgeLabel: 'RBAC',
                  tone: OwnerPillTone.live,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OwnerKpiTile(
                  label: 'Audit Events',
                  valueText: '${metrics['auditEventsCount'] ?? 0}',
                  subtitle: 'Immutable trail',
                  badgeLabel: 'Verified',
                  tone: OwnerPillTone.live,
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          const Text(
            'Business Metrics (Phase 2–7 Readiness)',
            style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          ...slots.map(
            (slot) => Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: OwnerKpiTile(
                label: (slot['label'] ?? '').toString(),
                valueText: 'Not configured',
                subtitle: (slot['note'] ?? '').toString(),
                badgeLabel: 'Phase ${slot['scheduledPhase'] ?? 2}',
                tone: OwnerPillTone.neutral,
              ),
            ),
          ),
          if (actions.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Text(
              "Today's Actions",
              style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 8),
            ...actions.map(
              (a) => Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  leading: const Icon(Icons.task_alt_outlined),
                  title: Text(
                    (a['title'] ?? '').toString(),
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                  ),
                  subtitle: Text(
                    (a['detail'] ?? '').toString(),
                    style: const TextStyle(fontSize: 12),
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildFinanceTab(Map<String, dynamic> orgMap, Map<String, dynamic> ws) {
    final entities = List<Map<String, dynamic>>.from(
      ws['legalEntities'] as List? ?? const [],
    );
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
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
                        'Fiscal & Currency Profile',
                        style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                      ),
                    ),
                    OwnerStatusPill(
                      label: (orgMap['baseCurrency'] ?? 'INR').toString(),
                      tone: OwnerPillTone.live,
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  'Legal Entities Configured: ${entities.length} • FY Month: ${orgMap['fiscalYearStartMonth'] ?? 4}',
                  style: const TextStyle(fontSize: 13),
                ),
                ...entities.map(
                  (e) => Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      '• ${e['legalName']} (Tax Mode: ${e['defaultTaxMode']}, Rate: ${((e['defaultTaxRateBps'] as num? ?? 0) / 100).toStringAsFixed(2)}%)',
                      style: const TextStyle(fontSize: 12),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 10),
        const OwnerPlannedCard(
          title: 'Double-Entry Accounting & Cashbooks',
          scheduledPhase: 2,
          description:
              'Chart of Accounts, BIGINT paise journals, Trial Balance, P&L, Balance Sheet & Period Locks.',
          contracts: [
            'Zero fabricated balances shown until Phase 2 ledgers post',
            'Bank reconciliation & Debt Center scheduled Phases 2–3',
          ],
        ),
        const SizedBox(height: 10),
        const OwnerPlannedCard(
          title: 'POS, GST Billing & Payment Adapters',
          scheduledPhase: 3,
          description:
              'Invoices, UPI QR intent (verified before marking paid), Razorpay webhook & deferred accruals.',
          contracts: [
            'Configurable No-Tax / Exclusive / Inclusive GST rules',
          ],
        ),
      ],
    );
  }

  Widget _buildCrmTab() {
    final channels = List<Map<String, dynamic>>.from(
      _channelsData?['channels'] as List? ?? const [],
    );

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: const [
                    Expanded(
                      child: Text(
                        'Messaging Boundary (OpenWA & IG)',
                        style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                      ),
                    ),
                    OwnerStatusPill(
                      label: 'Mock Contract Only',
                      tone: OwnerPillTone.warning,
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                const Text(
                  'Live WhatsApp and Instagram campaigns remain safely disabled during Phase 1.',
                  style: TextStyle(fontSize: 12),
                ),
                const SizedBox(height: 10),
                if (!_hasPermission('CHANNEL_CONFIG_READ'))
                  const Text('Channel configuration restricted for your role.')
                else if (channels.isEmpty)
                  const Text('No branch channel configs loaded.')
                else
                  ...channels.map(
                    (c) => ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        '${c['channelType']} (${(c['branch'] as Map?)?['code'] ?? ''})',
                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                      ),
                      subtitle: Text(
                        'Engine: ${c['engine']} • Paused: ${c['messagingPaused']}',
                        style: const TextStyle(fontSize: 12),
                      ),
                      trailing: _hasPermission('CHANNEL_CONFIG_WRITE')
                          ? OutlinedButton(
                              onPressed: () => _runMockProbe(
                                c['branchId'].toString(),
                                c['channelType'].toString(),
                              ),
                              child: const Text('Probe'),
                            )
                          : null,
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 10),
        const OwnerPlannedCard(
          title: 'CRM Lead Pipeline & Unified Business Inbox',
          scheduledPhase: 5,
          description:
              'Kanban lead capture, household-safe non-unique phones, and OpenWA/Meta IG Inbox (Phase 6).',
          contracts: [
            'Strictly separated from Member↔Trainer /space fitness coaching',
          ],
        ),
      ],
    );
  }

  Widget _buildOperationsTab(List<Map<String, dynamic>> branches) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'Branches (${branches.length})',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
            ),
            if (_hasPermission('BRANCH_CREATE'))
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: ForgeColors.lime,
                  foregroundColor: ForgeColors.charcoal,
                ),
                onPressed: _showCreateBranchDialog,
                icon: const Icon(Icons.add, size: 16),
                label: const Text('Add Branch'),
              ),
          ],
        ),
        const SizedBox(height: 10),
        ...branches.map(
          (b) => Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: ListTile(
              title: Text(
                '${b['name']} (${b['code']})',
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
              ),
              subtitle: Text(
                '${b['city'] ?? 'Location unset'} • Cap: ${b['maxCapacity'] ?? 'Unset'}',
                style: const TextStyle(fontSize: 12),
              ),
              trailing: OwnerStatusPill(
                label: (b['status'] ?? 'ACTIVE').toString(),
                tone: b['status'] == 'ACTIVE'
                    ? OwnerPillTone.live
                    : OwnerPillTone.warning,
              ),
            ),
          ),
        ),
        const SizedBox(height: 8),
        const OwnerPlannedCard(
          title: 'Purchasing, Inventory & Equipment',
          scheduledPhase: 4,
          description:
              'Moving-average SKU stock ledger, vendor Purchase Bills, AMC tickets & equipment depreciation.',
          contracts: ['PostgreSQL row-locked stock balances (Phase 4)'],
        ),
      ],
    );
  }

  Widget _buildMoreTab(Map<String, dynamic> orgMap) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  widget.session.userName,
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 2),
                Text(
                  '${orgMap['name'] ?? ''} • Roles: ${(_activeWorkspace?['roles'] as List? ?? []).join(', ')}',
                  style: const TextStyle(fontSize: 12),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    if (widget.onThemeChanged != null)
                      OutlinedButton.icon(
                        onPressed: () => widget.onThemeChanged!(
                          isDark ? 'LIGHT' : 'DARK',
                        ),
                        icon: Icon(isDark ? Icons.light_mode : Icons.dark_mode, size: 16),
                        label: Text(isDark ? 'Light Theme' : 'Dark Theme'),
                      ),
                    if (widget.onSwitchToMemberMode != null)
                      OutlinedButton.icon(
                        onPressed: widget.onSwitchToMemberMode,
                        icon: const Icon(Icons.fitness_center, size: 16),
                        label: const Text('Member Mode'),
                      ),
                    FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: ForgeColors.danger,
                        foregroundColor: Colors.white,
                      ),
                      onPressed: () => widget.onLogout(deleteAccount: false),
                      icon: const Icon(Icons.logout, size: 16),
                      label: const Text('Sign Out'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        Text(
          'Team Assignments (${_memberships.length})',
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        ..._memberships.map(
          (m) => Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              title: Text(
                ((m['user'] as Map?)?['name'] ?? 'Staff').toString(),
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
              ),
              subtitle: Text(
                '${m['role']} • ${m['scopeMode']}',
                style: const TextStyle(fontSize: 12),
              ),
            ),
          ),
        ),
        const SizedBox(height: 14),
        Text(
          'Recent Audit Logs (${_auditLogs.length})',
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        if (!_hasPermission('AUDIT_READ'))
          const OwnerEmptyCard(
            title: 'Audit Trail Restricted',
            description: 'Requires AUDIT_READ permission.',
          )
        else
          ..._auditLogs.take(10).map(
                (log) => Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    title: Text(
                      (log['action'] ?? '').toString(),
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                    ),
                    subtitle: Text(
                      '${(log['actor'] as Map?)?['name'] ?? ''} • ${log['resourceType']}',
                      style: const TextStyle(fontSize: 11),
                    ),
                    trailing: OwnerStatusPill(
                      label: (log['outcome'] ?? 'ALLOWED').toString(),
                      tone: log['outcome'] == 'DENIED'
                          ? OwnerPillTone.danger
                          : OwnerPillTone.live,
                    ),
                  ),
                ),
              ),
      ],
    );
  }
}
