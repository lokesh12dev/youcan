import 'package:flutter/material.dart';
import '../../core/storage/offline_vault.dart';
import '../../features/owner/pocket_finance_ops.dart';
import '../../services/api_client.dart';
import '../../services/native_file_service.dart';
import '../../theme/forge_theme.dart';
import 'member_appointment_actions.dart';

class MemberPortalScreen extends StatefulWidget {
  const MemberPortalScreen({
    super.key,
    required this.api,
    this.vault,
    this.userId,
  });

  final ForgeApiClient api;
  final OfflineVault? vault;
  final String? userId;

  @override
  State<MemberPortalScreen> createState() => _MemberPortalScreenState();
}

class _MemberPortalScreenState extends State<MemberPortalScreen> {
  bool _loading = true;
  String? _error;
  String? _notice;
  Map<String, dynamic>? _overview;
  Map<String, dynamic>? _card;
  final _inviteCtrl = TextEditingController();
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _inviteCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
      _notice = null;
    });
    final vault = widget.vault;
    final userId = widget.userId;
    try {
      final ov = await widget.api.fetchMemberPortalOverview();
      if (vault != null && userId != null) {
        await vault.saveJsonMap('member_portal_$userId', ov);
      }
      Map<String, dynamic>? card;
      String? cardNotice;
      if (ov['linked'] == true) {
        try {
          card = await widget.api.fetchMemberDigitalCard();
          if (vault != null && userId != null) {
            await vault.saveJsonMap('member_card_$userId', card);
          }
        } on ApiException catch (e) {
          if (vault != null && userId != null) {
            card = vault.loadJsonMap('member_card_$userId');
          }
          cardNotice = card != null
              ? 'Showing cached digital entry card.'
              : 'Digital pass unavailable: ${e.message}';
        }
      }
      if (!mounted) return;
      setState(() {
        _overview = ov;
        _card = card;
        _notice = cardNotice;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      final cachedOv =
          (e.isNetworkError && vault != null && userId != null)
              ? vault.loadJsonMap('member_portal_$userId')
              : null;
      final cachedCard =
          (e.isNetworkError && vault != null && userId != null)
              ? vault.loadJsonMap('member_card_$userId')
              : null;
      if (cachedOv != null) {
        setState(() {
          _overview = cachedOv;
          _card = cachedCard;
          _notice = 'Offline mode — showing cached membership & entry card.';
          _loading = false;
        });
        return;
      }
      setState(() {
        _error = e.message;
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

  Future<void> _acceptInvite() async {
    final tok = _inviteCtrl.text.trim();
    if (tok.isEmpty) return;
    setState(() => _busy = true);
    try {
      final res = await widget.api.acceptMemberPortalInvite(tok);
      _inviteCtrl.clear();
      _snack('Linked cleanly to ${res['organizationName']} (${res['customerCode']}).');
      await _load();
    } on ApiException catch (e) {
      _snack(e.message, isError: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _requestFreeze(String contractId) async {
    final today = DateTime.now().toUtc();
    var startDate = DateTime.utc(today.year, today.month, today.day);
    var endDate = startDate.add(const Duration(days: 7));
    final reasonCtrl = TextEditingController(
      text: 'Requested via YOUCAN member app portal',
    );
    final payload = await showDialog<Map<String, String>>(
      context: context,
      builder: (dialogCtx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          String fmt(DateTime d) => d.toIso8601String().substring(0, 10);
          return AlertDialog(
            title: const Text('Request Membership Freeze'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Freeze Start Date'),
                    subtitle: Text(fmt(startDate)),
                    trailing: const Icon(Icons.calendar_today, size: 18),
                    onTap: () async {
                      final picked = await showDatePicker(
                        context: ctx,
                        initialDate: startDate,
                        firstDate: startDate,
                        lastDate: startDate.add(const Duration(days: 365)),
                      );
                      if (picked != null) {
                        setDialogState(() {
                          startDate = DateTime.utc(picked.year, picked.month, picked.day);
                          if (endDate.isBefore(startDate)) {
                            endDate = startDate.add(const Duration(days: 7));
                          }
                        });
                      }
                    },
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Planned End Date'),
                    subtitle: Text(fmt(endDate)),
                    trailing: const Icon(Icons.event, size: 18),
                    onTap: () async {
                      final picked = await showDatePicker(
                        context: ctx,
                        initialDate: endDate,
                        firstDate: startDate.add(const Duration(days: 1)),
                        lastDate: startDate.add(const Duration(days: 365)),
                      );
                      if (picked != null) {
                        setDialogState(() {
                          endDate = DateTime.utc(picked.year, picked.month, picked.day);
                        });
                      }
                    },
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    key: const Key('freeze-reason-field'),
                    controller: reasonCtrl,
                    maxLines: 2,
                    decoration: const InputDecoration(
                      labelText: 'Reason for freeze',
                      border: OutlineInputBorder(),
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(dialogCtx).pop(),
                child: const Text('Cancel'),
              ),
              FilledButton(
                key: const Key('freeze-submit-btn'),
                onPressed: () {
                  final reason = reasonCtrl.text.trim();
                  Navigator.of(dialogCtx).pop({
                    'startDate': fmt(startDate),
                    'plannedEndDate': fmt(endDate),
                    'reason': reason.isEmpty ? 'Member requested freeze' : reason,
                  });
                },
                child: const Text('Submit Request'),
              ),
            ],
          );
        },
      ),
    );
    reasonCtrl.dispose();
    if (payload == null) return;
    try {
      await widget.api.requestMemberFreeze(contractId, payload);
      _snack('Freeze request submitted for gym staff approval.');
      await _load();
    } on ApiException catch (e) {
      _snack(e.message, isError: true);
    }
  }

  Future<void> _requestRenewal(String contractId) async {
    try {
      final res = await widget.api.requestMemberRenewal(contractId);
      _snack('Renewal intent sent (${res['contractNumber']}).');
      await _load();
    } on ApiException catch (e) {
      _snack(e.message, isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final linked = _overview?['linked'] == true;
    final activeMems = List<Map<String, dynamic>>.from(
        _overview?['activeMemberships'] as List? ?? const []);
    final invoices = List<Map<String, dynamic>>.from(
        _overview?['invoices'] as List? ?? const []);
    final payments = List<Map<String, dynamic>>.from(
        _overview?['payments'] as List? ?? const []);
    final ptPkgs = List<Map<String, dynamic>>.from(
        _overview?['ptPackages'] as List? ?? const []);
    final appointments = List<Map<String, dynamic>>.from(
        _overview?['ptAppointments'] as List? ?? const []);
    final locale = MaterialLocalizations.of(context);
    final attendance = List<Map<String, dynamic>>.from(
        _overview?['attendanceHistory'] as List? ?? const []);

    return Scaffold(
      appBar: AppBar(title: const Text('Gym Membership Portal')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        FilledButton(onPressed: _load, child: const Text('Retry')),
                      ],
                    ),
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      if (_notice != null) ...[
                        Card(
                          color: Theme.of(context).colorScheme.surfaceContainerHighest,
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 12, vertical: 10),
                            child: Text(
                              _notice!,
                              style: const TextStyle(fontSize: 12),
                            ),
                          ),
                        ),
                        const SizedBox(height: 10),
                      ],
                      if (!linked) ...[
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: const [
                                Text(
                                  'No Gym Membership Linked Yet',
                                  style: TextStyle(
                                      fontSize: 16, fontWeight: FontWeight.w800),
                                ),
                                SizedBox(height: 6),
                                Text(
                                  'YOUCAN keeps your personal workouts and food logs private. Ask your gym reception for a single-use invite token to connect your membership, digital card & invoices.',
                                  style: TextStyle(fontSize: 12),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                      if (linked && _card != null) ...[
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            (_card!['organizationName'] ??
                                                    'YOUCAN PARTNER GYM')
                                                .toString(),
                                            style: const TextStyle(
                                                fontWeight: FontWeight.w900,
                                                fontSize: 15),
                                          ),
                                          Text(
                                            '${_card!['memberName']} • ${_card!['customerCode']}',
                                            style: const TextStyle(fontSize: 12),
                                          ),
                                        ],
                                      ),
                                    ),
                                    IconButton(
                                      onPressed: _load,
                                      icon: const Icon(Icons.refresh),
                                      tooltip: 'Refresh Digital Card QR',
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 10),
                                if (_card!['qrModules'] is List)
                                  Container(
                                    padding: const EdgeInsets.all(8),
                                    decoration: BoxDecoration(
                                      color: Colors.white,
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: CustomPaint(
                                      size: const Size(168, 168),
                                      painter: QrMatrixPainter(
                                        (_card!['qrModules'] as List)
                                            .map((r) => List<int>.from(r as List))
                                            .toList(),
                                      ),
                                    ),
                                  ),
                                const SizedBox(height: 8),
                                Text(
                                  'Entry Code: ${_card!['shortCode']} • Plan ${_card!['contractNumber']}',
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w800, fontSize: 12),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                      ],

                      if (activeMems.isNotEmpty) ...[
                        const Text('My Memberships',
                            style: TextStyle(
                                fontWeight: FontWeight.w800, fontSize: 15)),
                        const SizedBox(height: 6),
                        ...activeMems.map((m) => Card(
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${m['planName']} (${m['status']})',
                                      style: const TextStyle(
                                          fontWeight: FontWeight.w800),
                                    ),
                                    Text(
                                      '${m['contractNumber']} • ${m['startDate']} → ${m['endDate']}',
                                      style: const TextStyle(fontSize: 12),
                                    ),
                                    const SizedBox(height: 8),
                                    Wrap(
                                      spacing: 8,
                                      children: [
                                        if (m['status'] == 'ACTIVE' &&
                                            m['freezeAllowed'] == true)
                                          OutlinedButton(
                                            onPressed: () =>
                                                _requestFreeze(m['id'].toString()),
                                            child: const Text('Request Freeze'),
                                          ),
                                        OutlinedButton(
                                          onPressed: () =>
                                              _requestRenewal(m['id'].toString()),
                                          child: const Text('Request Renewal'),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            )),
                        const SizedBox(height: 12),
                      ],

                       if (appointments.isNotEmpty) ...[
                         const Text(
                           'Personal training appointments',
                           style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                         ),
                         const SizedBox(height: 6),
                         for (final appointment in appointments)
                           Card(
                             child: Column(
                               crossAxisAlignment: CrossAxisAlignment.stretch,
                               children: [
                                 ListTile(
                               title: Text(
                                 '${appointment['trainerName']} · ${appointment['branchName']}',
                               ),
                               subtitle: Text([
                                 if (DateTime.tryParse('${appointment['scheduledStartAt']}')
                                     ?.toLocal() case final DateTime start)
                                   '${locale.formatMediumDate(start)} · '
                                       '${locale.formatTimeOfDay(TimeOfDay.fromDateTime(start))}',
                                 switch (appointment['status']) {
                                   'SCHEDULED' => 'Scheduled',
                                   'CONFIRMED' => 'Confirmed',
                                   'CHECKED_IN' => 'Checked in',
                                   'COMPLETED' => 'Completed',
                                   'CANCELLED_BY_MEMBER' => 'Cancelled by member',
                                   'CANCELLED_BY_TRAINER' => 'Cancelled by trainer',
                                   'NO_SHOW' => 'Missed',
                                   'RESCHEDULED' => 'Rescheduled',
                                   _ => 'Status unavailable',
                                 },
                               ].join('\n')),
                                 ),
                                 if (memberAppointmentActionable(
                                   Map<String, dynamic>.from(appointment as Map),
                                 ))
                                   Padding(
                                     padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
                                     child: Row(
                                       children: [
                                         if (appointment['status'] == 'SCHEDULED')
                                           Expanded(
                                             child: OutlinedButton(
                                               key: Key(
                                                 'portal-appointment-confirm-${appointment['id']}',
                                               ),
                                               onPressed: _busy
                                                   ? null
                                                   : () async {
                                                       setState(() => _busy = true);
                                                       final changed =
                                                           await respondToMemberAppointmentWithFeedback(
                                                         context: context,
                                                         api: widget.api,
                                                         appointment: Map<String, dynamic>.from(
                                                           appointment as Map,
                                                         ),
                                                         confirm: true,
                                                       );
                                                       if (!mounted) return;
                                                       setState(() => _busy = false);
                                                       if (changed) await _load();
                                                     },
                                               child: const Text('Confirm'),
                                             ),
                                           ),
                                         if (appointment['status'] == 'SCHEDULED')
                                           const SizedBox(width: 8),
                                         Expanded(
                                           child: OutlinedButton(
                                             key: Key(
                                               'portal-appointment-cancel-${appointment['id']}',
                                             ),
                                             onPressed: _busy
                                                 ? null
                                                 : () async {
                                                     setState(() => _busy = true);
                                                     final changed =
                                                         await respondToMemberAppointmentWithFeedback(
                                                       context: context,
                                                       api: widget.api,
                                                       appointment: Map<String, dynamic>.from(
                                                         appointment as Map,
                                                       ),
                                                       confirm: false,
                                                     );
                                                     if (!mounted) return;
                                                     setState(() => _busy = false);
                                                     if (changed) await _load();
                                                   },
                                             child: const Text('Cancel'),
                                           ),
                                         ),
                                       ],
                                     ),
                                   ),
                               ],
                             ),
                           ),
                         const SizedBox(height: 12),
                       ],
                       if (ptPkgs.isNotEmpty) ...[
                        const Text('Personal Training Packages',
                            style: TextStyle(
                                fontWeight: FontWeight.w800, fontSize: 15)),
                        const SizedBox(height: 6),
                        ...ptPkgs.map((pt) => Card(
                              child: ListTile(
                                title: Text(
                                  '${pt['packageName']} (${pt['contractNumber']})',
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w700, fontSize: 13),
                                ),
                                subtitle: Text(
                                  'Remaining: ${pt['remainingSessions']} / ${pt['totalSessions']} • Exp ${pt['expiryDate']}',
                                  style: const TextStyle(fontSize: 12),
                                ),
                              ),
                            )),
                        const SizedBox(height: 12),
                      ],

                      if (invoices.isNotEmpty) ...[
                        const Text('My Invoices & Receipts',
                            style: TextStyle(
                                fontWeight: FontWeight.w800, fontSize: 15)),
                        const SizedBox(height: 6),
                        ...invoices.map((inv) {
                          final tot = Map<String, dynamic>.from(
                              inv['grandTotal'] as Map? ?? const {});
                          return Card(
                            child: ListTile(
                              title: Text(
                                '${inv['number']} (${inv['paymentStatus']})',
                                style: const TextStyle(
                                    fontWeight: FontWeight.w700, fontSize: 13),
                              ),
                              subtitle: Text(
                                'Total ₹${tot['amountDecimal']} • Due ${inv['dueDate']}',
                                style: const TextStyle(fontSize: 12),
                              ),
                              trailing: TextButton(
                                onPressed: () async {
                                  try {
                                    final bytes = await widget.api
                                        .downloadMemberInvoicePdfBytes(
                                            inv['id'].toString());
                                    final saved = await NativeFileService
                                        .saveAndShareBytes(
                                      bytes: bytes,
                                      filename:
                                          'youcan_invoice_${inv['number'] ?? inv['id']}.pdf',
                                    );
                                    _snack(saved.shared
                                        ? 'Invoice PDF opened in share sheet.'
                                        : 'Invoice PDF saved to ${saved.path}');
                                  } on ApiException catch (e) {
                                    _snack(e.message, isError: true);
                                  } catch (_) {
                                    _snack('Could not save invoice PDF.',
                                        isError: true);
                                  }
                                },
                                child: const Text('PDF'),
                              ),
                            ),
                          );
                        }),
                        ...payments.map((p) {
                          final amt = Map<String, dynamic>.from(
                              p['amount'] as Map? ?? const {});
                          return Card(
                            child: ListTile(
                              title: Text(
                                'Receipt ${p['receiptNumber'] ?? p['paymentNumber']}',
                                style: const TextStyle(
                                    fontWeight: FontWeight.w700, fontSize: 13),
                              ),
                              subtitle: Text(
                                'Paid ₹${amt['amountDecimal']} (${p['method']}) • ${p['paymentDate']}',
                                style: const TextStyle(fontSize: 12),
                              ),
                              trailing: TextButton(
                                onPressed: () async {
                                  try {
                                    final bytes = await widget.api
                                        .downloadMemberReceiptPdfBytes(
                                            p['id'].toString());
                                    final saved = await NativeFileService
                                        .saveAndShareBytes(
                                      bytes: bytes,
                                      filename:
                                          'youcan_receipt_${p['receiptNumber'] ?? p['id']}.pdf',
                                    );
                                    _snack(saved.shared
                                        ? 'Receipt PDF opened in share sheet.'
                                        : 'Receipt PDF saved to ${saved.path}');
                                  } on ApiException catch (e) {
                                    _snack(e.message, isError: true);
                                  } catch (_) {
                                    _snack('Could not save receipt PDF.',
                                        isError: true);
                                  }
                                },
                                child: const Text('Receipt PDF'),
                              ),
                            ),
                          );
                        }),
                        const SizedBox(height: 12),
                      ],

                      if (attendance.isNotEmpty) ...[
                        const Text('Recent Gym Check-Ins',
                            style: TextStyle(
                                fontWeight: FontWeight.w800, fontSize: 15)),
                        const SizedBox(height: 6),
                        ...attendance.take(6).map((a) => Card(
                              child: ListTile(
                                dense: true,
                                title: Text(
                                  '${a['branchName']} (${a['accessDecision']})',
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w700, fontSize: 12),
                                ),
                                subtitle: Text(
                                  '${a['checkinAt'].toString().replaceFirst('T', ' ').substring(0, 16)} • ${a['status']}',
                                  style: const TextStyle(fontSize: 11),
                                ),
                              ),
                            )),
                        const SizedBox(height: 12),
                      ],

                      // Link via Explicit Invite Token
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Link Gym Account via Invite Token',
                                style: TextStyle(
                                    fontWeight: FontWeight.w800, fontSize: 13),
                              ),
                              const SizedBox(height: 8),
                              TextField(
                                key: const Key('member-invite-token-input'),
                                controller: _inviteCtrl,
                                decoration: const InputDecoration(
                                  hintText: 'Paste fgm_... token from reception',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                              ),
                              const SizedBox(height: 8),
                              SizedBox(
                                width: double.infinity,
                                child: FilledButton(
                                  style: FilledButton.styleFrom(
                                    backgroundColor: ForgeColors.lime,
                                    foregroundColor: ForgeColors.onAccent,
                                  ),
                                  onPressed: _busy ? null : _acceptInvite,
                                  child: Text(
                                      _busy ? 'Linking...' : 'Accept Gym Invite'),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
    );
  }
}
