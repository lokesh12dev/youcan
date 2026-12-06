import 'package:flutter/material.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import 'widgets/owner_components.dart';

class PocketPhase4OpsView extends StatefulWidget {
  const PocketPhase4OpsView({
    super.key,
    required this.api,
    required this.orgId,
    required this.workspace,
    required this.branchId,
    required this.hasPermission,
    required this.refreshTick,
    this.onDataMutated,
  });

  final ForgeApiClient api;
  final String orgId;
  final Map<String, dynamic> workspace;
  final String branchId;
  final bool Function(String perm) hasPermission;
  final int refreshTick;
  final VoidCallback? onDataMutated;

  @override
  State<PocketPhase4OpsView> createState() => _PocketPhase4OpsViewState();
}

class _PocketPhase4OpsViewState extends State<PocketPhase4OpsView> {
  bool _loading = true;
  bool _offline = false;
  String? _error;

  Map<String, dynamic>? _attendance;
  List<Map<String, dynamic>> _customers = [];
  List<Map<String, dynamic>> _contracts = [];
  Map<String, dynamic>? _ptSchedule;
  Map<String, dynamic>? _trainers;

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
    _loadAll();
  }

  @override
  void didUpdateWidget(covariant PocketPhase4OpsView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.orgId != widget.orgId ||
        oldWidget.branchId != widget.branchId ||
        oldWidget.refreshTick != widget.refreshTick) {
      _loadAll();
    }
  }

  Future<void> _loadAll() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final effBr = widget.branchId.isEmpty ? null : widget.branchId;
    try {
      Map<String, dynamic>? att;
      List<Map<String, dynamic>> custs = [];
      List<Map<String, dynamic>> ctrs = [];
      Map<String, dynamic>? ptSch;
      Map<String, dynamic>? trs;

      if (widget.hasPermission('ATTENDANCE_READ')) {
        att = await widget.api.fetchAttendanceOverview(widget.orgId, branchId: effBr);
      }
      if (widget.hasPermission('CUSTOMER_READ')) {
        custs = await widget.api.fetchFinanceCustomers(widget.orgId, branchId: effBr);
      }
      if (widget.hasPermission('BILLING_READ') ||
          widget.hasPermission('MEMBERSHIP_LIFECYCLE_READ')) {
        ctrs = await widget.api.fetchMembershipContracts(
          widget.orgId,
          legalEntityId: _entityId.isEmpty ? null : _entityId,
          branchId: effBr,
        );
      }
      if (widget.hasPermission('PT_SCHEDULE_READ')) {
        ptSch = await widget.api.fetchPtSchedule(widget.orgId, branchId: effBr);
      }
      if (widget.hasPermission('TRAINER_READ')) {
        trs = await widget.api.fetchPtTrainers(widget.orgId, branchId: effBr);
      }

      if (!mounted) return;
      setState(() {
        _attendance = att;
        _customers = custs;
        _contracts = ctrs;
        _ptSchedule = ptSch;
        _trainers = trs;
        _offline = false;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _offline = e.isNetworkError;
        _error = e.message;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _offline = false;
        _error = e.toString();
        _loading = false;
      });
    }
  }

  void _snack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? ForgeColors.danger : null,
      ),
    );
  }

  Future<void> _showQrCheckinSheet() async {
    final br = _defaultBranchId;
    if (br.isEmpty) return;
    final ctrl = TextEditingController();
    final submitted = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(
            18, 18, 18, MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('QR / Short Code Check-In',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            const SizedBox(height: 10),
            TextField(
              controller: ctrl,
              decoration: const InputDecoration(
                labelText: 'FORGE:CARD:V1:... or 8-char pass code',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                style: FilledButton.styleFrom(
                    backgroundColor: ForgeColors.lime,
                    foregroundColor: ForgeColors.onAccent),
                onPressed: () => Navigator.of(ctx).pop(ctrl.text.trim()),
                child: const Text('Validate & Check In'),
              ),
            ),
          ],
        ),
      ),
    );
    if (submitted == null || submitted.isEmpty) return;
    try {
      final res = await widget.api.checkInMemberByQr(
        widget.orgId,
        branchId: br,
        qrPayload: submitted,
      );
      final allowed = res['allowed'] == true;
      _snack(
        allowed
            ? 'Check-In ALLOWED: ${(res['customer'] as Map?)?['fullName']}'
            : 'DENIED (${res['reasonCode']}): ${res['reasonDetail']}',
        isError: !allowed,
      );
      await _loadAll();
      widget.onDataMutated?.call();
    } on ApiException catch (e) {
      _snack(e.message, isError: true);
    }
  }

  Future<void> _showManualCheckinSheet() async {
    final br = _defaultBranchId;
    if (br.isEmpty || _customers.isEmpty) return;
    var custId = _customers.first['id'].toString();
    final overrideCtrl = TextEditingController();

    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.fromLTRB(
              18, 18, 18, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Manual Member Check-In',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: custId,
                decoration: const InputDecoration(
                    labelText: 'Member', border: OutlineInputBorder()),
                items: _customers
                    .map((c) => DropdownMenuItem(
                          value: c['id'].toString(),
                          child: Text(
                              '${c['fullName']} (${c['customerCode']})'),
                        ))
                    .toList(),
                onChanged: (v) {
                  if (v != null) setS(() => custId = v);
                },
              ),
              if (widget.hasPermission('ACCESS_OVERRIDE')) ...[
                const SizedBox(height: 10),
                TextField(
                  controller: overrideCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Optional override reason (min 5 chars)',
                    border: OutlineInputBorder(),
                  ),
                ),
              ],
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  style: FilledButton.styleFrom(
                      backgroundColor: ForgeColors.lime,
                      foregroundColor: ForgeColors.onAccent),
                  onPressed: () => Navigator.of(ctx).pop(true),
                  child: const Text('Check In Now'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (confirmed != true) return;
    try {
      final res = await widget.api.checkInMemberManual(
        widget.orgId,
        branchId: br,
        customerId: custId,
        overrideReason: overrideCtrl.text.trim(),
      );
      final allowed = res['allowed'] == true;
      _snack(
        allowed
            ? '${res['accessDecision']}: ${(res['customer'] as Map?)?['fullName']}'
            : 'DENIED (${res['reasonCode']}): ${res['reasonDetail']}',
        isError: !allowed,
      );
      await _loadAll();
      widget.onDataMutated?.call();
    } on ApiException catch (e) {
      _snack(e.message, isError: true);
    }
  }

  Future<void> _showBookPtSheet() async {
    final br = _defaultBranchId;
    final trList = List<Map<String, dynamic>>.from(
        _trainers?['trainers'] as List? ?? const []);
    final pkgs = List<Map<String, dynamic>>.from(
        _ptSchedule?['packageContracts'] as List? ?? const []);
    if (br.isEmpty || _customers.isEmpty || trList.isEmpty) {
      _snack('Need branch, customer & trainer to book PT.', isError: true);
      return;
    }

    var custId = _customers.first['id'].toString();
    var trId = trList.first['userId'].toString();
    var pkgId = pkgs.isNotEmpty ? pkgs.first['id'].toString() : '';

    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.fromLTRB(
              18, 18, 18, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Book 60m PT Session (Tomorrow 09:00 UTC)',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: custId,
                decoration: const InputDecoration(
                    labelText: 'Member', border: OutlineInputBorder()),
                items: _customers
                    .map((c) => DropdownMenuItem(
                        value: c['id'].toString(),
                        child: Text(c['fullName'].toString())))
                    .toList(),
                onChanged: (v) {
                  if (v != null) setS(() => custId = v);
                },
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                initialValue: trId,
                decoration: const InputDecoration(
                    labelText: 'Trainer', border: OutlineInputBorder()),
                items: trList
                    .map((t) => DropdownMenuItem(
                        value: t['userId'].toString(),
                        child: Text(t['name'].toString())))
                    .toList(),
                onChanged: (v) {
                  if (v != null) setS(() => trId = v);
                },
              ),
              if (pkgs.isNotEmpty) ...[
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: pkgId,
                  decoration: const InputDecoration(
                      labelText: 'PT Package Credit',
                      border: OutlineInputBorder()),
                  items: pkgs
                      .map((p) => DropdownMenuItem(
                          value: p['id'].toString(),
                          child: Text(
                              '${p['contractNumber']} (${p['availableSessions']} avail)')))
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setS(() => pkgId = v);
                  },
                ),
              ],
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  style: FilledButton.styleFrom(
                      backgroundColor: ForgeColors.lime,
                      foregroundColor: ForgeColors.onAccent),
                  onPressed: () => Navigator.of(ctx).pop(true),
                  child: const Text('Reserve Slot'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (ok != true) return;
    try {
      final tmr = DateTime.now().toUtc().add(const Duration(days: 1));
      final start = DateTime.utc(tmr.year, tmr.month, tmr.day, 9, 0);
      final end = start.add(const Duration(hours: 1));
      await widget.api.bookPtAppointment(widget.orgId, {
        'branchId': br,
        'customerId': custId,
        'trainerUserId': trId,
        if (pkgId.isNotEmpty) 'packageContractId': pkgId,
        'scheduledStartIso': start.toIso8601String(),
        'scheduledEndIso': end.toIso8601String(),
      });
      _snack('PT session booked and reserved in ledger.');
      await _loadAll();
      widget.onDataMutated?.call();
    } on ApiException catch (e) {
      _snack(e.message, isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 16),
        child: Center(child: CircularProgressIndicator()),
      );
    }

    final summary = Map<String, dynamic>.from(
        _attendance?['summary'] as Map? ?? const {});
    final recentCheckins = List<Map<String, dynamic>>.from(
        _attendance?['recentCheckins'] as List? ?? const []);
    final appts = List<Map<String, dynamic>>.from(
        _ptSchedule?['appointments'] as List? ?? const []);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (_offline)
          Card(
            color: ForgeColors.danger.withValues(alpha: 0.12),
            child: const ListTile(
              leading: Icon(Icons.cloud_off, color: ForgeColors.danger),
              title: Text(
                'Offline Mode — Operational Writes Blocked',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
              ),
              subtitle: Text(
                'Check-ins, freeze/renewal updates, and PT completions require live server confirmation.',
                style: TextStyle(fontSize: 11),
              ),
            ),
          ),
        if (_error != null && !_offline)
          Card(
            child: ListTile(
              title: Text(_error!, style: const TextStyle(fontSize: 12)),
              trailing: TextButton(onPressed: _loadAll, child: const Text('Retry')),
            ),
          ),

        // Attendance & Occupancy Card
        if (widget.hasPermission('ATTENDANCE_READ')) ...[
          Row(
            children: [
              Expanded(
                child: OwnerKpiTile(
                  label: 'On Floor Now',
                  valueText: '${summary['estimatedCurrentOccupancy'] ?? 0}',
                  subtitle: 'Stale: ${summary['staleOpenSessions'] ?? 0}',
                  badgeLabel: 'Live',
                  tone: OwnerPillTone.live,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OwnerKpiTile(
                  label: 'Today Check-Ins',
                  valueText:
                      '${(summary['allowedToday'] ?? 0) + (summary['overridesToday'] ?? 0)}',
                  subtitle: 'Denied: ${summary['deniedToday'] ?? 0}',
                  badgeLabel: 'Access',
                  tone: OwnerPillTone.neutral,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          if (widget.hasPermission('ATTENDANCE_CHECKIN'))
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.icon(
                  style: FilledButton.styleFrom(
                      backgroundColor: ForgeColors.lime,
                      foregroundColor: ForgeColors.onAccent),
                  onPressed: _offline ? null : _showQrCheckinSheet,
                  icon: const Icon(Icons.qr_code_scanner, size: 16),
                  label: const Text('QR Check-In'),
                ),
                OutlinedButton.icon(
                  onPressed: _offline ? null : _showManualCheckinSheet,
                  icon: const Icon(Icons.person_search, size: 16),
                  label: const Text('Manual / Override Check-In'),
                ),
              ],
            ),
          const SizedBox(height: 10),
          ...recentCheckins.take(4).map((rc) {
            final cust = Map<String, dynamic>.from(rc['customer'] as Map);
            final isActive = rc['status'] == 'ACTIVE_SESSION';
            return Card(
              margin: const EdgeInsets.only(bottom: 6),
              child: ListTile(
                dense: true,
                title: Text(
                  '${cust['fullName']} (${rc['accessDecision']})',
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                ),
                subtitle: Text(
                  rc['denialReason']?.toString() ??
                      '${rc['checkinMethod']} • ${rc['status']}',
                  style: const TextStyle(fontSize: 11),
                ),
                trailing: isActive && widget.hasPermission('ATTENDANCE_CHECKIN')
                    ? TextButton(
                        onPressed: _offline
                            ? null
                            : () async {
                                await widget.api.checkOutMember(
                                    widget.orgId, rc['id'].toString());
                                _snack('Checked out.');
                                _loadAll();
                              },
                        child: const Text('Out'),
                      )
                    : null,
              ),
            );
          }),
          const SizedBox(height: 14),
        ],

        // Memberships Quick Actions
        if (_contracts.isNotEmpty) ...[
          const Text(
            'Memberships Lifecycle',
            style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 6),
          ..._contracts.take(5).map((c) {
            final cust = Map<String, dynamic>.from(c['customer'] as Map? ?? const {});
            final cid = c['id'].toString();
            final status = (c['status'] ?? '').toString();
            return Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${c['contractNumber']} • ${cust['fullName'] ?? ''}',
                            style: const TextStyle(
                                fontWeight: FontWeight.w800, fontSize: 13),
                          ),
                        ),
                        OwnerStatusPill(
                          label: status,
                          tone: status == 'ACTIVE'
                              ? OwnerPillTone.live
                              : OwnerPillTone.warning,
                        ),
                      ],
                    ),
                    Text(
                      '${c['planName']} • ${c['startDate']} → ${c['endDate']}',
                      style: const TextStyle(fontSize: 11),
                    ),
                    if (widget.hasPermission('MEMBERSHIP_LIFECYCLE_WRITE') && !_offline) ...[
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 6,
                        children: [
                          if (status == 'ACTIVE') ...[
                            OutlinedButton(
                              onPressed: () async {
                                final today = DateTime.now().toUtc();
                                final s = today.toIso8601String().slice(0, 10);
                                final e = today.add(const Duration(days: 7)).toIso8601String().slice(0, 10);
                                try {
                                  await widget.api.freezeContract(widget.orgId, cid, {
                                    'startDate': s,
                                    'plannedEndDate': e,
                                    'reason': 'Mobile quick freeze',
                                  });
                                  _snack('Membership frozen.');
                                  _loadAll();
                                } on ApiException catch (err) {
                                  _snack(err.message, isError: true);
                                }
                              },
                              child: const Text('Freeze 7d', style: TextStyle(fontSize: 11)),
                            ),
                            OutlinedButton(
                              onPressed: () async {
                                try {
                                  await widget.api.renewContract(widget.orgId, cid, {
                                    'renewalKind': 'EARLY',
                                  });
                                  _snack('Renewal contract created.');
                                  _loadAll();
                                } on ApiException catch (err) {
                                  _snack(err.message, isError: true);
                                }
                              },
                              child: const Text('Renew', style: TextStyle(fontSize: 11)),
                            ),
                          ],
                          if (status == 'FROZEN')
                            OutlinedButton(
                              onPressed: () async {
                                final s = DateTime.now().toUtc().toIso8601String().slice(0, 10);
                                try {
                                  await widget.api.unfreezeContract(widget.orgId, cid, s);
                                  _snack('Unfrozen & end date extended.');
                                  _loadAll();
                                } on ApiException catch (err) {
                                  _snack(err.message, isError: true);
                                }
                              },
                              child: const Text('Unfreeze', style: TextStyle(fontSize: 11)),
                            ),
                          if (cust['id'] != null)
                            TextButton(
                              onPressed: () async {
                                try {
                                  final inv = await widget.api.mintCustomerInvitation(
                                      widget.orgId, cust['id'].toString());
                                  _snack('Invite token: ${inv['inviteToken']}');
                                } on ApiException catch (err) {
                                  _snack(err.message, isError: true);
                                }
                              },
                              child: const Text('Portal Invite', style: TextStyle(fontSize: 11)),
                            ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            );
          }),
          const SizedBox(height: 12),
        ],

        // Personal Training Schedule
        if (widget.hasPermission('PT_SCHEDULE_READ')) ...[
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Personal Training Sessions',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                ),
              ),
              if (widget.hasPermission('PT_SCHEDULE_WRITE'))
                OutlinedButton.icon(
                  onPressed: _offline ? null : _showBookPtSheet,
                  icon: const Icon(Icons.calendar_today, size: 14),
                  label: const Text('Book PT'),
                ),
            ],
          ),
          const SizedBox(height: 6),
          ...appts.take(5).map((a) {
            final cust = Map<String, dynamic>.from(a['customer'] as Map);
            final tr = Map<String, dynamic>.from(a['trainer'] as Map);
            final status = a['status'].toString();
            return Card(
              margin: const EdgeInsets.only(bottom: 6),
              child: ListTile(
                dense: true,
                title: Text(
                  '${cust['fullName']} ↔ ${tr['name']}',
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                ),
                subtitle: Text(
                  '${a['scheduledStartAt'].toString().replaceFirst('T', ' ').substring(0, 16)} • $status',
                  style: const TextStyle(fontSize: 11),
                ),
                trailing: widget.hasPermission('PT_SESSION_COMPLETE') &&
                        (status == 'SCHEDULED' || status == 'CHECKED_IN')
                    ? FilledButton(
                        style: FilledButton.styleFrom(
                            backgroundColor: ForgeColors.lime,
                            foregroundColor: ForgeColors.onAccent),
                        onPressed: _offline
                            ? null
                            : () async {
                                try {
                                  await widget.api.completePtAppointment(
                                      widget.orgId, a['id'].toString());
                                  _snack('PT session completed & revenue recognized.');
                                  _loadAll();
                                } on ApiException catch (err) {
                                  _snack(err.message, isError: true);
                                }
                              },
                        child: const Text('Done', style: TextStyle(fontSize: 11)),
                      )
                    : null,
              ),
            );
          }),
        ],
      ],
    );
  }
}

extension on String {
  String slice(int start, int end) =>
      length >= end ? substring(start, end) : this;
}
