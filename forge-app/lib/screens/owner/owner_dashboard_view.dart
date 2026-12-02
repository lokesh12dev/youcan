import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../core/config/app_config.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../gyms/find_gym_screen.dart';

class OwnerDashboardView extends StatefulWidget {
  const OwnerDashboardView({
    super.key,
    required this.gymName,
    required this.api,
  });

  final String gymName;
  final ForgeApiClient api;

  @override
  State<OwnerDashboardView> createState() => _OwnerDashboardViewState();
}

class _OwnerDashboardViewState extends State<OwnerDashboardView> {
  static String get _baseUrl => AppConfig.apiBaseUrl;

  int _segment = 0; // 0: Pulse & Pricing, 1: Mini CRM, 2: Mini ERP
  String _gymId = '';
  int _occupancy = 34;
  int _ownFeeInr = 1500;
  int _areaAvgFeeInr = 1850;

  List<Map<String, dynamic>> _nearbyGyms = [
    {'name': 'Asgard Fitness (Unisex)', 'locality': '10 Sannathi Street Market', 'monthlyFeeInr': 1800},
    {'name': 'B8 Fitness Studio', 'locality': 'Tiruvottiyur', 'monthlyFeeInr': 2000},
  ];

  List<Map<String, dynamic>> _leads = [
    {'id': 'l1', 'name': 'Sanjay K.', 'phone': '+919840011223', 'stage': 'TRIAL', 'notes': 'Interested in 3-month PT'},
    {'id': 'l2', 'name': 'Divya M.', 'phone': '+919840044556', 'stage': 'RENEWAL_DUE', 'notes': 'Annual plan expires in 3 days'},
    {'id': 'l3', 'name': 'Rahul V.', 'phone': '+919840077889', 'stage': 'INQUIRY', 'notes': 'Walk-in inquiry from Find Gym'},
  ];

  int _revenueInr = 245000;
  int _payoutInr = 58000;
  List<Map<String, dynamic>> _equipment = [
    {'id': 'eq1', 'name': 'Treadmill #3 (Commercial)', 'status': 'MAINTENANCE_DUE', 'lastServicedAt': '2026-09-12'},
    {'id': 'eq2', 'name': 'Olympic Squat Rack #1', 'status': 'OPERATIONAL', 'lastServicedAt': '2026-11-20'},
    {'id': 'eq3', 'name': 'Cable Crossover Tower', 'status': 'OPERATIONAL', 'lastServicedAt': '2026-11-28'},
  ];

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  Future<void> _loadAll() async {
    try {
      final ovRes = await http.get(Uri.parse('$_baseUrl/owner/overview')).timeout(const Duration(seconds: 3));
      if (ovRes.statusCode == 200) {
        final data = jsonDecode(ovRes.body) as Map<String, dynamic>;
        final gym = data['gym'] as Map<String, dynamic>?;
        if (gym != null && mounted) {
          setState(() {
            _gymId = gym['id'].toString();
            _occupancy = (gym['activeOccupancy'] as num?)?.toInt() ?? _occupancy;
            _ownFeeInr = (gym['monthlyFeeInr'] as num?)?.toInt() ?? _ownFeeInr;
            _areaAvgFeeInr = (data['areaAvgFeeInr'] as num?)?.toInt() ?? _areaAvgFeeInr;
            final nearby = data['nearby'] as List?;
            if (nearby != null && nearby.isNotEmpty) {
              _nearbyGyms = List<Map<String, dynamic>>.from(nearby);
            }
          });
        }
      }

      final crmRes = await http.get(Uri.parse('$_baseUrl/owner/crm/leads')).timeout(const Duration(seconds: 3));
      if (crmRes.statusCode == 200 && mounted) {
        final list = List<Map<String, dynamic>>.from(jsonDecode(crmRes.body) as List);
        if (list.isNotEmpty) setState(() => _leads = list);
      }

      final erpRes = await http.get(Uri.parse('$_baseUrl/owner/erp/summary')).timeout(const Duration(seconds: 3));
      if (erpRes.statusCode == 200 && mounted) {
        final erp = jsonDecode(erpRes.body) as Map<String, dynamic>;
        setState(() {
          _revenueInr = (erp['revenueInr'] as num?)?.toInt() ?? _revenueInr;
          _payoutInr = (erp['payoutInr'] as num?)?.toInt() ?? _payoutInr;
          final eq = erp['equipment'] as List?;
          if (eq != null && eq.isNotEmpty) {
            _equipment = List<Map<String, dynamic>>.from(eq);
          }
        });
      }
    } catch (_) {}
  }

  Future<void> _adjustOccupancy(int delta) async {
    setState(() => _occupancy = (_occupancy + delta).clamp(0, 500));
    if (_gymId.isEmpty) return;
    try {
      await http.post(
        Uri.parse('$_baseUrl/owner/gyms/$_gymId/occupancy'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'delta': delta}),
      );
    } catch (_) {}
  }

  Future<void> _editFeeDialog() async {
    final controller = TextEditingController(text: _ownFeeInr.toString());
    final updated = await showDialog<int>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Update Monthly Fee (₹)'),
        content: TextField(
          controller: controller,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(border: OutlineInputBorder()),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, int.tryParse(controller.text.trim())),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (updated != null && updated > 0) {
      setState(() => _ownFeeInr = updated);
      if (_gymId.isNotEmpty) {
        try {
          await http.patch(
            Uri.parse('$_baseUrl/owner/gyms/$_gymId/pricing'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({'monthlyFeeInr': updated}),
          );
        } catch (_) {}
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 8),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Owner Command Center', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                    Text(widget.gymName, style: const TextStyle(color: ForgeColors.textSecondary, fontSize: 12)),
                  ],
                ),
              ),
              IconButton(
                icon: const Icon(Icons.map_outlined),
                tooltip: 'Browse all 1,713 Chennai Gyms',
                onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => FindGymScreen(api: widget.api))),
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: SegmentedButton<int>(
            segments: const [
              ButtonSegment(value: 0, label: Text('Pulse & Pricing')),
              ButtonSegment(value: 1, label: Text('Mini CRM')),
              ButtonSegment(value: 2, label: Text('Mini ERP')),
            ],
            selected: {_segment},
            onSelectionChanged: (s) => setState(() => _segment = s.first),
          ),
        ),
        const SizedBox(height: 10),
        Expanded(
          child: switch (_segment) {
            0 => _buildPulseAndPricing(),
            1 => _buildMiniCrm(),
            _ => _buildMiniErp(),
          },
        ),
      ],
    );
  }

  Widget _buildPulseAndPricing() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceAround,
                  children: [
                    _Kpi(value: '$_occupancy', label: 'In Gym Now'),
                    _Kpi(value: '₹$_ownFeeInr', label: 'Your Fee/mo'),
                    _Kpi(value: '₹$_areaAvgFeeInr', label: 'Area Avg'),
                  ],
                ),
                const Divider(height: 24),
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        style: FilledButton.styleFrom(backgroundColor: ForgeColors.lime, foregroundColor: ForgeColors.charcoal),
                        onPressed: () => _adjustOccupancy(1),
                        icon: const Icon(Icons.qr_code_scanner, size: 18),
                        label: const Text('+1 QR Check-In', style: TextStyle(fontWeight: FontWeight.w800)),
                      ),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton(
                      onPressed: () => _adjustOccupancy(-1),
                      child: const Text('-1 Out'),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton(
                      onPressed: _editFeeDialog,
                      child: const Text('Edit Fee'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        const Text('Nearby Competitor Gyms (allgymlocation)', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
        const SizedBox(height: 8),
        ..._nearbyGyms.take(6).map((g) => Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                leading: const CircleAvatar(backgroundColor: ForgeColors.limeSoft, child: Icon(Icons.fitness_center)),
                title: Text(g['name'].toString(), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                subtitle: Text((g['locality'] ?? g['zone'] ?? 'Nearby').toString(), style: const TextStyle(fontSize: 12)),
                trailing: Text('₹${g['monthlyFeeInr'] ?? 1800}/mo', style: const TextStyle(fontWeight: FontWeight.w800)),
              ),
            )),
      ],
    );
  }

  Widget _buildMiniCrm() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
      children: _leads.map((lead) {
        final stage = lead['stage'].toString();
        return Card(
          margin: const EdgeInsets.only(bottom: 10),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(lead['name'].toString(), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: stage == 'RENEWAL_DUE' ? const Color(0xFFFEE2E2) : ForgeColors.limeSoft,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(stage, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800)),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text('${lead['phone']} · ${lead['notes'] ?? ''}', style: const TextStyle(fontSize: 12, color: ForgeColors.textSecondary)),
                const SizedBox(height: 8),
                Row(
                  children: [
                    FilledButton.icon(
                      style: FilledButton.styleFrom(backgroundColor: ForgeColors.charcoal, foregroundColor: Colors.white),
                      onPressed: () async {
                        try {
                          await http.post(
                            Uri.parse('$_baseUrl/owner/crm/remind'),
                            headers: {'Content-Type': 'application/json'},
                            body: jsonEncode({
                              'name': lead['name'],
                              'phone': lead['phone'],
                              'message': 'Hi ${lead['name']}, your Forge Fitness gym pass reminder!',
                            }),
                          );
                        } catch (_) {}
                        if (!mounted) return;
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text('Sent OpenWA reminder to ${lead['name']}!')),
                        );
                      },
                      icon: const Icon(Icons.chat_bubble_outline, size: 15),
                      label: const Text('OpenWA Remind', style: TextStyle(fontSize: 12)),
                    ),
                    const SizedBox(width: 8),
                    if (stage != 'CONVERTED')
                      OutlinedButton(
                        onPressed: () => setState(() => lead['stage'] = 'CONVERTED'),
                        child: const Text('Mark Converted', style: TextStyle(fontSize: 12)),
                      ),
                  ],
                ),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildMiniErp() {
    final net = _revenueInr - _payoutInr;
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                _Kpi(value: '₹${(_revenueInr / 1000).round()}k', label: 'MRR'),
                _Kpi(value: '₹${(_payoutInr / 1000).round()}k', label: 'Payouts & Ops'),
                _Kpi(value: '₹${(net / 1000).round()}k', label: 'Net Profit'),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        const Text('Equipment & Maintenance Log', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
        const SizedBox(height: 8),
        ..._equipment.map((eq) {
          final isDue = eq['status'] == 'MAINTENANCE_DUE';
          return Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              leading: Icon(
                isDue ? Icons.build_circle : Icons.check_circle,
                color: isDue ? ForgeColors.warning : ForgeColors.success,
              ),
              title: Text(eq['name'].toString(), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
              subtitle: Text('Last serviced: ${eq['lastServicedAt'] ?? '-'}', style: const TextStyle(fontSize: 12)),
              trailing: TextButton(
                onPressed: () {
                  setState(() {
                    eq['status'] = isDue ? 'OPERATIONAL' : 'MAINTENANCE_DUE';
                  });
                },
                child: Text(isDue ? 'Mark Fixed' : 'Flag Service'),
              ),
            ),
          );
        }),
      ],
    );
  }
}

class _Kpi extends StatelessWidget {
  const _Kpi({required this.value, required this.label});
  final String value;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(value, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
        Text(label, style: const TextStyle(fontSize: 11, color: ForgeColors.textSecondary)),
      ],
    );
  }
}
