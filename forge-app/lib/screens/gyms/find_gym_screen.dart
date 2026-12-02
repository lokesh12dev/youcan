import 'package:flutter/material.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';

class FindGymScreen extends StatefulWidget {
  const FindGymScreen({super.key, required this.api});

  final ForgeApiClient api;

  @override
  State<FindGymScreen> createState() => _FindGymScreenState();
}

class _FindGymScreenState extends State<FindGymScreen> {
  final _searchController = TextEditingController();
  bool _loading = true;
  String? _errorText;
  List<Map<String, dynamic>> _gyms = [];

  @override
  void initState() {
    super.initState();
    _loadGyms();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadGyms([String? query]) async {
    setState(() {
      _loading = true;
      _errorText = null;
    });
    try {
      final rows = await widget.api.fetchGyms(query: query);
      if (!mounted) return;
      setState(() {
        _gyms = rows;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _errorText = e.message;
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Find Gym (Chennai Directory)')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: TextField(
              controller: _searchController,
              decoration: InputDecoration(
                hintText: 'Search by gym name, locality, or PIN (e.g. 600019)...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: IconButton(
                  icon: const Icon(Icons.arrow_forward),
                  onPressed: () => _loadGyms(_searchController.text.trim()),
                ),
                border: const OutlineInputBorder(
                  borderRadius: BorderRadius.all(Radius.circular(14)),
                ),
              ),
              onSubmitted: (v) => _loadGyms(v.trim()),
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _errorText != null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.cloud_off, size: 36, color: ForgeColors.textSecondary),
                              const SizedBox(height: 8),
                              Text(_errorText!, textAlign: TextAlign.center),
                              const SizedBox(height: 12),
                              OutlinedButton(
                                onPressed: () => _loadGyms(_searchController.text.trim()),
                                child: const Text('Retry'),
                              ),
                            ],
                          ),
                        ),
                      )
                    : _gyms.isEmpty
                        ? const Center(child: Text('No matching gyms found.'))
                        : ListView.builder(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            itemCount: _gyms.length,
                            itemBuilder: (_, i) {
                              final g = _gyms[i];
                              return Card(
                                margin: const EdgeInsets.only(bottom: 10),
                                child: ListTile(
                                  leading: const CircleAvatar(
                                    backgroundColor: ForgeColors.limeSoft,
                                    child: Icon(Icons.location_on, color: ForgeColors.charcoal),
                                  ),
                                  title: Text(
                                    (g['name'] ?? 'Gym').toString(),
                                    style: const TextStyle(fontWeight: FontWeight.w800),
                                  ),
                                  subtitle: Text(
                                    '${g['locality'] ?? g['zone'] ?? 'Chennai'} · PIN ${g['pinCode'] ?? 'Unavailable'}',
                                    style: const TextStyle(fontSize: 12),
                                  ),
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
