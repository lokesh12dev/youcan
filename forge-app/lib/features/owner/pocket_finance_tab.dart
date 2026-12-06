import 'package:flutter/material.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import 'pocket_finance_ops.dart';
import 'widgets/owner_components.dart';

/// Lossless BigInt minor-unit parser & formatter supporting values well above JS MAX_SAFE_INTEGER.
class ForgeBigIntMoney {
  static String formatDto(
    dynamic dto, {
    String fallback = 'Not configured',
    String defaultCurrency = 'INR',
  }) {
    if (dto is! Map) return fallback;
    final rawPaise = dto['amountPaiseStr']?.toString();
    final currency = dto['currency']?.toString() ?? defaultCurrency;
    final exp = (dto['currencyExponent'] as num?)?.toInt() ?? 2;
    final symbol = currency == 'USD' ? '\$' : currency == 'EUR' ? '€' : '₹';

    if (rawPaise != null && RegExp(r'^-?\d+$').hasMatch(rawPaise)) {
      return '$symbol${formatPaiseBigInt(BigInt.parse(rawPaise), exponent: exp)}';
    }
    final dec = dto['amountDecimal']?.toString();
    if (dec != null && dec.isNotEmpty) return '$symbol$dec';
    return fallback;
  }

  static String formatPaiseBigInt(BigInt paise, {int exponent = 2}) {
    final neg = paise.isNegative;
    final abs = neg ? -paise : paise;
    final factor = BigInt.from(10).pow(exponent);
    final whole = (abs ~/ factor).toString();
    final frac = (abs % factor).toString().padLeft(exponent, '0');
    final formattedWhole = _groupIndianCommas(whole);
    return '${neg ? '-' : ''}$formattedWhole.$frac';
  }

  static String _groupIndianCommas(String digits) {
    if (digits.length <= 3) return digits;
    final lastThree = digits.substring(digits.length - 3);
    var head = digits.substring(0, digits.length - 3);
    final parts = <String>[];
    while (head.length > 2) {
      parts.insert(0, head.substring(head.length - 2));
      head = head.substring(0, head.length - 2);
    }
    if (head.isNotEmpty) parts.insert(0, head);
    return '${parts.join(',')},$lastThree';
  }
}

class PocketFinanceTab extends StatefulWidget {
  const PocketFinanceTab({
    super.key,
    required this.api,
    required this.orgId,
    required this.orgMap,
    required this.workspace,
    required this.branchId,
    required this.hasPermission,
    this.refreshTick = 0,
  });

  final ForgeApiClient api;
  final String orgId;
  final Map<String, dynamic> orgMap;
  final Map<String, dynamic> workspace;
  final String branchId;
  final bool Function(String perm) hasPermission;
  final int refreshTick;

  @override
  State<PocketFinanceTab> createState() => _PocketFinanceTabState();
}

class _PocketFinanceTabState extends State<PocketFinanceTab> {
  int _subIndex = 0; // 0=Summary, 1=Balances, 2=Journals, 3=Statements
  int _stmtIndex = 0; // 0=P&L, 1=BS, 2=CF, 3=TB, 4=Equity

  bool _loading = true;
  bool _offline = false;
  String? _error;

  Map<String, dynamic>? _overview;
  List<Map<String, dynamic>> _accounts = [];
  List<Map<String, dynamic>> _journals = [];
  Map<String, dynamic>? _pnl;
  Map<String, dynamic>? _bs;
  Map<String, dynamic>? _cf;
  Map<String, dynamic>? _tb;
  Map<String, dynamic>? _eq;

  String _acctFilter = 'ALL';
  String get _defaultEntityId {
    final entities = List<Map<String, dynamic>>.from(
      widget.workspace['legalEntities'] as List? ?? const [],
    );
    return entities.isNotEmpty ? (entities.first['id']?.toString() ?? '') : '';
  }

  @override
  void initState() {
    super.initState();
    _loadAccounting();
  }

  @override
  void didUpdateWidget(covariant PocketFinanceTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.orgId != widget.orgId ||
        oldWidget.branchId != widget.branchId ||
        oldWidget.refreshTick != widget.refreshTick) {
      _loadAccounting();
    }
  }

  Future<void> _loadAccounting() async {
    if (!widget.hasPermission('ACCOUNTING_READ') &&
        !widget.hasPermission('REPORTS_READ')) {
      setState(() => _loading = false);
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
      _offline = false;
    });

    try {
      final entityId = _defaultEntityId;
      final branch = widget.branchId.isEmpty ? null : widget.branchId;

      if (widget.hasPermission('ACCOUNTING_READ')) {
        final results = await Future.wait([
          widget.api.fetchAccountingOverview(
            widget.orgId,
            legalEntityId: entityId,
            branchId: branch,
          ),
          widget.api.fetchAccountingAccounts(widget.orgId, legalEntityId: entityId),
          widget.api.fetchAccountingJournals(
            widget.orgId,
            legalEntityId: entityId,
            branchId: branch,
          ),
          widget.api.fetchProfitAndLossReport(
            widget.orgId,
            legalEntityId: entityId,
            branchId: branch,
          ),
          widget.api.fetchBalanceSheetReport(widget.orgId, legalEntityId: entityId),
          widget.api.fetchCashFlowReport(widget.orgId, legalEntityId: entityId),
          widget.api.fetchTrialBalanceReport(widget.orgId, legalEntityId: entityId),
          widget.api.fetchOwnerEquityReport(widget.orgId, legalEntityId: entityId),
        ]);
        if (!mounted) return;
        setState(() {
          _overview = results[0];
          _accounts = List<Map<String, dynamic>>.from(
            results[1]['accounts'] as List? ?? const [],
          );
          _journals = List<Map<String, dynamic>>.from(
            results[2]['journals'] as List? ?? const [],
          );
          _pnl = results[3];
          _bs = results[4];
          _cf = results[5];
          _tb = results[6];
          _eq = results[7];
          _loading = false;
        });
      } else if (branch != null) {
        final pnl = await widget.api.fetchProfitAndLossReport(
          widget.orgId,
          legalEntityId: entityId,
          branchId: branch,
        );
        if (!mounted) return;
        setState(() {
          _pnl = pnl;
          _subIndex = 3;
          _loading = false;
        });
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        _offline = e.statusCode == 0;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Offline Mode — Accounting statements require live server verification.';
        _offline = true;
        _loading = false;
      });
    }
  }

  Future<void> _initCoa() async {
    try {
      await widget.api.initializeAccounting(
        widget.orgId,
        legalEntityId: _defaultEntityId,
      );
      await _loadAccounting();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not initialize COA: $e')),
      );
    }
  }

  Future<void> _showQuickExpenseDialog() async {
    if (_offline) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Offline Mode — Accounting writes require live server connection.'),
        ),
      );
      return;
    }

    final expenseAccts = _accounts
        .where((a) => a['accountType'] == 'EXPENSE' || a['code'] == '3030')
        .toList();
    final payAccts = _accounts
        .where((a) => a['isCashAccount'] == true || a['isBankAccount'] == true)
        .toList();
    if (expenseAccts.isEmpty || payAccts.isEmpty) return;

    var selectedDebit = expenseAccts.first['id'].toString();
    var selectedCredit = payAccts.first['id'].toString();
    final amtCtrl = TextEditingController();
    final memoCtrl = TextEditingController();

    final posted = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Quick Journal Draft'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            DropdownButtonFormField<String>(
              initialValue: selectedDebit,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Expense / Draw Account'),
              items: expenseAccts
                  .map((a) => DropdownMenuItem(
                        value: a['id'].toString(),
                        child: Text('${a['code']} — ${a['name']}'),
                      ))
                  .toList(),
              onChanged: (v) {
                if (v != null) selectedDebit = v;
              },
            ),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              initialValue: selectedCredit,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Paid From (Cash / Bank)'),
              items: payAccts
                  .map((a) => DropdownMenuItem(
                        value: a['id'].toString(),
                        child: Text('${a['code']} — ${a['name']}'),
                      ))
                  .toList(),
              onChanged: (v) {
                if (v != null) selectedCredit = v;
              },
            ),
            const SizedBox(height: 8),
            TextField(
              controller: amtCtrl,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Amount (₹, e.g. 500.00)'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: memoCtrl,
              decoration: const InputDecoration(labelText: 'Description'),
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
              foregroundColor: ForgeColors.onAccent,
            ),
            onPressed: () async {
              final raw = amtCtrl.text.trim();
              final match = RegExp(r'^(\d+)(?:\.(\d{1,2}))?$').firstMatch(raw);
              if (match == null || memoCtrl.text.trim().isEmpty) return;
              final whole = match.group(1)!;
              final frac = (match.group(2) ?? '').padRight(2, '0');
              final paiseStr = BigInt.parse('$whole$frac').toString();
              if (paiseStr == '0') return;
              final today = DateTime.now().toUtc().toIso8601String().substring(0, 10);
              try {
                final draft = await widget.api.createAccountingJournal(widget.orgId, {
                  'legalEntityId': _defaultEntityId,
                  if (widget.branchId.isNotEmpty) 'branchId': widget.branchId,
                  'postingDate': today,
                  'description': memoCtrl.text.trim(),
                  'lines': [
                    {
                      'accountId': selectedDebit,
                      'debitPaiseStr': paiseStr,
                      'creditPaiseStr': '0',
                    },
                    {
                      'accountId': selectedCredit,
                      'debitPaiseStr': '0',
                      'creditPaiseStr': paiseStr,
                    },
                  ],
                });
                if (widget.hasPermission('JOURNAL_APPROVE')) {
                  await widget.api.approveAccountingJournal(
                    widget.orgId,
                    draft['id'].toString(),
                  );
                }
                if (widget.hasPermission('JOURNAL_POST')) {
                  await widget.api.postAccountingJournal(
                    widget.orgId,
                    draft['id'].toString(),
                  );
                }
                if (ctx.mounted) Navigator.pop(ctx, true);
              } catch (e) {
                if (ctx.mounted) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    SnackBar(content: Text('Saved draft / requires approval: $e')),
                  );
                  Navigator.pop(ctx, true);
                }
              }
            },
            child: const Text('Submit'),
          ),
        ],
      ),
    );

    if (posted == true) {
      await _loadAccounting();
    }
  }

  Future<void> _showAccountLedgerSheet(Map<String, dynamic> acct) async {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.72,
        builder: (_, ctrl) => FutureBuilder<Map<String, dynamic>>(
          future: widget.api.fetchAccountLedger(
            widget.orgId,
            acct['id'].toString(),
            legalEntityId: _defaultEntityId,
          ),
          builder: (ctx, snap) {
            if (snap.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError || !snap.hasData) {
              return Center(child: Text('Unable to load ledger: ${snap.error}'));
            }
            final gl = snap.data!;
            final rows = List<Map<String, dynamic>>.from(
              gl['entries'] as List? ?? const [],
            );
            return ListView(
              controller: ctrl,
              padding: const EdgeInsets.all(16),
              children: [
                Text(
                  '${acct['code']} — ${acct['name']}',
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 6),
                Text(
                  'Closing Balance: ${ForgeBigIntMoney.formatDto(gl['closingBalance'])}',
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                ),
                const Divider(height: 20),
                if (rows.isEmpty)
                  const Text('No posted entries on this account yet.')
                else
                  ...rows.map(
                    (r) => ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text('${r['voucherNumber']} • ${r['postingDate']}'),
                      subtitle: Text((r['description'] ?? '').toString()),
                      trailing: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            r['debit']?['amountPaiseStr'] != '0'
                                ? '+DR ${ForgeBigIntMoney.formatDto(r['debit'])}'
                                : '-CR ${ForgeBigIntMoney.formatDto(r['credit'])}',
                            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
                          ),
                          Text(
                            'Bal: ${ForgeBigIntMoney.formatDto(r['runningBalance'])}',
                            style: const TextStyle(fontSize: 11),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            );
          },
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final canFull = widget.hasPermission('ACCOUNTING_READ');
    final canPnl = widget.hasPermission('REPORTS_READ');
    final canOps = widget.hasPermission('TRANSACTIONS_READ') ||
        widget.hasPermission('DEBT_READ') ||
        widget.hasPermission('BILLING_READ') ||
        widget.hasPermission('CUSTOMER_READ') ||
        widget.hasPermission('EXPENSE_SUBMIT');
    final entities = List<Map<String, dynamic>>.from(
      widget.workspace['legalEntities'] as List? ?? const [],
    );

    if (!canFull && !canPnl && !canOps) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          _buildFiscalProfileCard(entities),
          const SizedBox(height: 10),
          const OwnerPlannedCard(
            title: 'Accounting Restricted',
            scheduledPhase: 2,
            description: 'Requires Owner, Accountant, Auditor, Sales/Reception, or Branch Manager scope.',
            contracts: [],
          ),
        ],
      );
    }

    final effectiveSubIndex = (!canFull && !canPnl && canOps) ? 4 : _subIndex;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                if (canFull) _subPill(0, 'Summary'),
                if (canOps) _subPill(4, 'Operations'),
                if (canFull) _subPill(1, 'Balances'),
                if (canFull) _subPill(2, 'Journals'),
                if (canFull || canPnl) _subPill(3, 'Statements'),
              ],
            ),
          ),
        ),
        if (_offline)
          Container(
            width: double.infinity,
            margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: Colors.amber.withValues(alpha: 0.16),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Text(
              'Offline Mode — Accounting statements & journal posting disabled without live server verification.',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
            ),
          ),
        Expanded(
          child: IndexedStack(
            index: effectiveSubIndex,
            children: [
              _buildSummary(entities),
              _buildBalances(),
              _buildJournals(),
              _buildStatements(canFull),
              PocketFinanceOpsView(
                api: widget.api,
                orgId: widget.orgId,
                workspace: widget.workspace,
                branchId: widget.branchId,
                hasPermission: widget.hasPermission,
                isOffline: _offline,
                onDataMutated: _loadAccounting,
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _subPill(int index, String label) {
    final active = _subIndex == index;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
        label: Text(label),
        selected: active,
        selectedColor: ForgeColors.lime,
        labelStyle: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w700,
          color: active ? ForgeColors.onAccent : null,
        ),
        onSelected: (_) => setState(() => _subIndex = index),
      ),
    );
  }

  Widget _buildFiscalProfileCard(List<Map<String, dynamic>> entities) {
    return Card(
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
                  label: (widget.orgMap['baseCurrency'] ?? 'INR').toString(),
                  tone: OwnerPillTone.live,
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              'Legal Entities Configured: ${entities.length} • FY Month: ${widget.orgMap['fiscalYearStartMonth'] ?? 4}',
              style: const TextStyle(fontSize: 13),
            ),
            ...entities.map(
              (e) => Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  '• ${e['legalName']} (Tax Mode: ${e['defaultTaxMode']}, Rate: ${((e['defaultTaxRateBps'] as num? ?? 0) / 100).toStringAsFixed(2)}%)',
                  style: const TextStyle(fontSize: 12),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSummary(List<Map<String, dynamic>> entities) {
    final initialized = _overview?['initialized'] == true;
    final simple = Map<String, dynamic>.from(
      _overview?['simpleCards'] as Map? ?? const {},
    );
    final demoPresent = _overview?['isDemoDatasetPresent'] == true;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        _buildFiscalProfileCard(entities),
        const SizedBox(height: 10),
        if (_loading)
          const Center(
            child: Padding(
              padding: EdgeInsets.all(20),
              child: CircularProgressIndicator(),
            ),
          )
        else if (_error != null)
          OwnerErrorCard(message: _error!, onRetry: _loadAccounting)
        else if (!initialized && widget.hasPermission('ACCOUNT_CREATE'))
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Chart of Accounts Not Initialized',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'Seed the 46 canonical Gym accounts, FY periods & GST rules.',
                    style: TextStyle(fontSize: 12),
                  ),
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed: _offline ? null : _initCoa,
                    child: const Text('Initialize Gym Accounting'),
                  ),
                ],
              ),
            ),
          )
        else ...[
          if (demoPresent)
            Card(
              color: Colors.amber.withValues(alpha: 0.14),
              child: const Padding(
                padding: EdgeInsets.all(12),
                child: Text(
                  'DEMO DATASET PRESENT — Entries labeled [DEMO] are sample fixtures only.',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                ),
              ),
            ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: OwnerKpiTile(
                  label: 'Cash & Bank',
                  valueText: ForgeBigIntMoney.formatDto(simple['cashAndBank'], fallback: '₹0.00'),
                  subtitle: 'Liquid funds',
                  badgeLabel: 'Live GL',
                  tone: OwnerPillTone.live,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OwnerKpiTile(
                  label: 'Net Profit',
                  valueText: ForgeBigIntMoney.formatDto(simple['netProfit'], fallback: '₹0.00'),
                  subtitle: 'Accrual period',
                  badgeLabel: 'Live P&L',
                  tone: OwnerPillTone.live,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: OwnerKpiTile(
                  label: 'Earned Revenue',
                  valueText: ForgeBigIntMoney.formatDto(simple['periodRevenue'], fallback: '₹0.00'),
                  subtitle: '4xxx Income',
                  badgeLabel: 'Posted',
                  tone: OwnerPillTone.neutral,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OwnerKpiTile(
                  label: 'Deferred (2110)',
                  valueText: ForgeBigIntMoney.formatDto(simple['unearnedRevenue'], fallback: '₹0.00'),
                  subtitle: 'Prepaid plans',
                  badgeLabel: 'Liability',
                  tone: OwnerPillTone.neutral,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (widget.hasPermission('JOURNAL_CREATE'))
            FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: ForgeColors.lime,
                foregroundColor: ForgeColors.onAccent,
              ),
              onPressed: _offline ? null : _showQuickExpenseDialog,
              icon: const Icon(Icons.add_circle_outline),
              label: const Text('Record Quick Expense / Draw Journal'),
            ),
        ],
      ],
    );
  }

  Widget _buildBalances() {
    final filtered = _acctFilter == 'ALL'
        ? _accounts
        : _accounts.where((a) => a['accountType'] == _acctFilter).toList();
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: ['ALL', 'ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE']
                .map(
                  (t) => Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: Text(t, style: const TextStyle(fontSize: 11)),
                      selected: _acctFilter == t,
                      onSelected: (_) => setState(() => _acctFilter = t),
                    ),
                  ),
                )
                .toList(),
          ),
        ),
        const SizedBox(height: 8),
        ...filtered.map(
          (a) => Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              onTap: () => _showAccountLedgerSheet(a),
              title: Text(
                '${a['code']} — ${a['name']}',
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
              ),
              subtitle: Text('${a['accountType']} • ${a['normalBalance']}', style: const TextStyle(fontSize: 11)),
              trailing: Text(
                ForgeBigIntMoney.formatDto(a['balance']),
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildJournals() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: _journals.isEmpty
          ? const [
              Card(
                child: Padding(
                  padding: EdgeInsets.all(16),
                  child: Text(
                    'No Journal Entries yet. Posted and draft double-entry journals will appear here.',
                    style: TextStyle(fontSize: 13),
                  ),
                ),
              ),
            ]
          : _journals
              .map(
                (j) => Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    title: Text(
                      '${j['voucherNumber'] ?? j['draftNumber']} • ${j['postingDate']}',
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                    ),
                    subtitle: Text(
                      '${j['description']} (${j['status']})',
                      style: const TextStyle(fontSize: 12),
                    ),
                    trailing: Text(
                      ForgeBigIntMoney.formatDto(j['totalDebit']),
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                    ),
                  ),
                ),
              )
              .toList(),
    );
  }

  Widget _buildStatements(bool canFull) {
    final labels = [
      'P&L',
      if (canFull) 'Balance Sheet',
      if (canFull) 'Cash Flow',
      if (canFull) 'Trial Balance',
      if (canFull) 'Equity',
    ];
    final safeStmtIdx = _stmtIndex >= labels.length ? 0 : _stmtIndex;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: List.generate(
              labels.length,
              (i) => Padding(
                padding: const EdgeInsets.only(right: 6),
                child: ChoiceChip(
                  label: Text(
                    labels[i],
                    style: TextStyle(
                      fontSize: 11,
                      color: safeStmtIdx == i ? ForgeColors.onAccent : null,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  selected: safeStmtIdx == i,
                  selectedColor: ForgeColors.lime,
                  onSelected: (_) => setState(() => _stmtIndex = i),
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 10),
        if (safeStmtIdx == 0 && _pnl != null) _renderPnlMobile(_pnl!),
        if (safeStmtIdx == 1 && _bs != null) _renderBsMobile(_bs!),
        if (safeStmtIdx == 2 && _cf != null) _renderCfMobile(_cf!),
        if (safeStmtIdx == 3 && _tb != null) _renderTbMobile(_tb!),
        if (safeStmtIdx == 4 && _eq != null) _renderEqMobile(_eq!),
      ],
    );
  }

  Widget _renderPnlMobile(Map<String, dynamic> pnl) {
    final totals = Map<String, dynamic>.from(pnl['totals'] as Map? ?? const {});
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Profit & Loss Summary', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
            const Divider(),
            _kv('Income (4xxx)', ForgeBigIntMoney.formatDto(totals['totalIncome'])),
            _kv('COGS (5xxx)', ForgeBigIntMoney.formatDto(totals['totalCogs'])),
            _kv('Gross Profit', ForgeBigIntMoney.formatDto(totals['grossProfit'])),
            _kv('Operating EBITDA', ForgeBigIntMoney.formatDto(totals['operatingEbitda'])),
            _kv('Interest & Depreciation', ForgeBigIntMoney.formatDto(totals['totalFinanceAndDepreciation'])),
            const Divider(),
            _kv('Net Profit / (Loss)', ForgeBigIntMoney.formatDto(totals['netProfit']), bold: true),
          ],
        ),
      ),
    );
  }

  Widget _renderBsMobile(Map<String, dynamic> bs) {
    final assets = Map<String, dynamic>.from(bs['assets'] as Map? ?? const {});
    final liab = Map<String, dynamic>.from(bs['liabilities'] as Map? ?? const {});
    final eq = Map<String, dynamic>.from(bs['equity'] as Map? ?? const {});
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text('Balance Sheet Summary', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                ),
                OwnerStatusPill(
                  label: bs['isBalanced'] == true ? 'Balanced ₹0' : 'Variance!',
                  tone: bs['isBalanced'] == true ? OwnerPillTone.live : OwnerPillTone.danger,
                ),
              ],
            ),
            const Divider(),
            _kv('Total Assets', ForgeBigIntMoney.formatDto(assets['total']), bold: true),
            _kv('Total Liabilities', ForgeBigIntMoney.formatDto(liab['total'])),
            _kv('Equity Accounts', ForgeBigIntMoney.formatDto(eq['totalAccountEquity'])),
            _kv('Unclosed Net Earnings', ForgeBigIntMoney.formatDto(eq['unclosedCurrentPeriodEarnings'])),
            const Divider(),
            _kv('Liabilities + Equity', ForgeBigIntMoney.formatDto(bs['totalLiabilitiesAndEquity']), bold: true),
          ],
        ),
      ),
    );
  }

  Widget _renderCfMobile(Map<String, dynamic> cf) {
    final op = Map<String, dynamic>.from(cf['operating'] as Map? ?? const {});
    final inv = Map<String, dynamic>.from(cf['investing'] as Map? ?? const {});
    final fin = Map<String, dynamic>.from(cf['financing'] as Map? ?? const {});
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Cash Flow Summary', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
            const Divider(),
            _kv('Opening Cash & Bank', ForgeBigIntMoney.formatDto(cf['openingCash'])),
            _kv('Operating Cash', ForgeBigIntMoney.formatDto(op['total'])),
            _kv('Investing Cash', ForgeBigIntMoney.formatDto(inv['total'])),
            _kv('Financing Cash', ForgeBigIntMoney.formatDto(fin['total'])),
            const Divider(),
            _kv('Closing Cash & Bank', ForgeBigIntMoney.formatDto(cf['closingCash']), bold: true),
          ],
        ),
      ),
    );
  }

  Widget _renderTbMobile(Map<String, dynamic> tb) {
    final totals = Map<String, dynamic>.from(tb['totals'] as Map? ?? const {});
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text('Trial Balance Verification', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                ),
                OwnerStatusPill(
                  label: tb['isBalanced'] == true ? 'DR === CR' : 'Unbalanced',
                  tone: tb['isBalanced'] == true ? OwnerPillTone.live : OwnerPillTone.danger,
                ),
              ],
            ),
            const Divider(),
            _kv('Period Debits', ForgeBigIntMoney.formatDto(totals['periodDebit'])),
            _kv('Period Credits', ForgeBigIntMoney.formatDto(totals['periodCredit'])),
            _kv('Closing Debits', ForgeBigIntMoney.formatDto(totals['closingDebit']), bold: true),
            _kv('Closing Credits', ForgeBigIntMoney.formatDto(totals['closingCredit']), bold: true),
          ],
        ),
      ),
    );
  }

  Widget _renderEqMobile(Map<String, dynamic> eq) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text("Statement of Owner's Equity", style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
            const Divider(),
            _kv('Opening Equity', ForgeBigIntMoney.formatDto(eq['openingEquity'])),
            _kv('+ Capital Contributions', ForgeBigIntMoney.formatDto(eq['capitalContributions'])),
            _kv('+ Period Net Profit', ForgeBigIntMoney.formatDto(eq['netProfitOrLoss'])),
            _kv('- Owner Drawings', ForgeBigIntMoney.formatDto(eq['ownerDrawings'])),
            const Divider(),
            _kv('Closing Equity', ForgeBigIntMoney.formatDto(eq['closingEquity']), bold: true),
          ],
        ),
      ),
    );
  }

  Widget _kv(String label, String val, {bool bold = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Flexible(
            child: Text(
              label,
              style: TextStyle(
                fontSize: 13,
                fontWeight: bold ? FontWeight.w800 : FontWeight.w500,
              ),
            ),
          ),
          Text(
            val,
            style: TextStyle(
              fontSize: 13,
              fontWeight: bold ? FontWeight.w900 : FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}
