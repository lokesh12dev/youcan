import 'package:flutter/material.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import 'widgets/owner_components.dart';

/// Shared mobile bottom sheet to preview and dispatch official Invoice, Receipt, or Quotation PDFs to WhatsApp.
Future<void> openSendWhatsappDocSheet({
  required BuildContext context,
  required ForgeApiClient api,
  required String orgId,
  required String documentType,
  required String documentId,
  required String documentNumber,
  VoidCallback? onSent,
}) async {
  String language = 'EN';
  String? selectedChannelId;
  String? confirmedContactId;
  final noteCtrl = TextEditingController();

  List<Map<String, dynamic>> channels = [];
  Map<String, dynamic>? preview;
  String? errorMsg;
  var loadingPrev = true;
  var sending = false;

  Future<void> loadInitialAndPreview(StateSetter setSheetState) async {
    setSheetState(() {
      loadingPrev = true;
      errorMsg = null;
    });
    try {
      if (channels.isEmpty) {
        final chRes = await api.fetchCommChannels(orgId);
        channels = List<Map<String, dynamic>>.from(
          chRes['accounts'] as List? ?? const [],
        );
        if (channels.isNotEmpty) {
          final def = channels.firstWhere(
            (c) => c['isDefaultForOrg'] == true,
            orElse: () => channels.first,
          );
          selectedChannelId ??= def['id']?.toString();
        }
      }
      final prev = await api.sendDocumentToWhatsapp(orgId, {
        'documentType': documentType,
        'documentId': documentId,
        'channelAccountId': ?selectedChannelId,
        'language': language,
        if (noteCtrl.text.trim().isNotEmpty) 'customNote': noteCtrl.text.trim(),
        'confirmedContactId': ?confirmedContactId,
        'previewOnly': true,
      });
      setSheetState(() {
        preview = prev;
        loadingPrev = false;
      });
    } catch (e) {
      setSheetState(() {
        errorMsg = e.toString();
        loadingPrev = false;
      });
    }
  }

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    builder: (ctx) {
      var initialized = false;
      return StatefulBuilder(
        builder: (ctx, setSheetState) {
          if (!initialized) {
            initialized = true;
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (ctx.mounted) voidCall(() => loadInitialAndPreview(setSheetState));
            });
          }

          final elig = preview?['eligibility'] as Map<String, dynamic>?;
          final eligible = elig?['eligible'] == true;
          final conflict = preview?['householdConflict'] as Map<String, dynamic>?;
          final needsConfirm = conflict?['required'] == true;
          final candidates = List<Map<String, dynamic>>.from(
            conflict?['candidates'] as List? ?? const [],
          );

          return Padding(
            padding: EdgeInsets.fromLTRB(
              16,
              16,
              16,
              MediaQuery.of(ctx).viewInsets.bottom + 20,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    alignment: WrapAlignment.spaceBetween,
                    children: [
                      Text(
                        'Send $documentNumber to WhatsApp',
                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                      ),
                      const OwnerStatusPill(label: 'Zero GL Impact', tone: OwnerPillTone.live),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (channels.isNotEmpty)
                    DropdownButtonFormField<String>(
                      initialValue: selectedChannelId,
                      isExpanded: true,
                      decoration: const InputDecoration(
                        labelText: 'Channel Account',
                        border: OutlineInputBorder(),
                      ),
                      items: channels
                          .map(
                            (ch) => DropdownMenuItem(
                              value: ch['id']?.toString() ?? '',
                              child: Text(
                                '${ch['displayName']} (${ch['providerMode']})',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          )
                          .toList(),
                      onChanged: (v) {
                        selectedChannelId = v;
                        loadInitialAndPreview(setSheetState);
                      },
                    ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue: language,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Template Language',
                      border: OutlineInputBorder(),
                    ),
                    items: const [
                      DropdownMenuItem(value: 'EN', child: Text('English (EN)')),
                      DropdownMenuItem(value: 'TA', child: Text('Tamil (TA)')),
                    ],
                    onChanged: (v) {
                      language = v ?? 'EN';
                      loadInitialAndPreview(setSheetState);
                    },
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: noteCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Optional Staff Note',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 10),
                  if (loadingPrev)
                    const Center(
                      child: Padding(
                        padding: EdgeInsets.all(14),
                        child: CircularProgressIndicator(),
                      ),
                    ),
                  if (errorMsg != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Text(
                        errorMsg!,
                        style: const TextStyle(
                          color: ForgeColors.danger,
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  if (preview != null) ...[
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: Theme.of(ctx).dividerColor),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${preview!['pdfFileName']} • To ${preview!['recipientName']} (${preview!['recipientMasked']})',
                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            (preview!['renderedMessage'] ?? '').toString(),
                            style: const TextStyle(fontSize: 12),
                          ),
                          if (!eligible) ...[
                            const SizedBox(height: 6),
                            Text(
                              (elig?['reasonDetail'] ?? elig?['reasonCode'] ?? 'Blocked').toString(),
                              style: const TextStyle(
                                fontSize: 11,
                                color: ForgeColors.danger,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    if (needsConfirm) ...[
                      const SizedBox(height: 10),
                      DropdownButtonFormField<String>(
                        initialValue: confirmedContactId,
                        isExpanded: true,
                        decoration: const InputDecoration(
                          labelText: 'Shared Household Phone — Confirm Recipient',
                          border: OutlineInputBorder(),
                        ),
                        items: candidates
                            .map(
                              (c) => DropdownMenuItem(
                                value: c['id']?.toString() ?? '',
                                child: Text('${c['fullName']} (${c['contactCode']})'),
                              ),
                            )
                            .toList(),
                        onChanged: (v) => setSheetState(() => confirmedContactId = v),
                      ),
                    ],
                  ],
                  const SizedBox(height: 14),
                  ElevatedButton.icon(
                    icon: const Icon(Icons.send, size: 16),
                    label: Text(sending ? 'Sending...' : 'Queue & Send PDF to WhatsApp'),
                    onPressed: (loadingPrev || sending || !eligible || (needsConfirm && confirmedContactId == null))
                        ? null
                        : () async {
                            setSheetState(() => sending = true);
                            try {
                              await api.sendDocumentToWhatsapp(orgId, {
                                'documentType': documentType,
                                'documentId': documentId,
                                'channelAccountId': ?selectedChannelId,
                                'language': language,
                                if (noteCtrl.text.trim().isNotEmpty) 'customNote': noteCtrl.text.trim(),
                                'confirmedContactId': ?confirmedContactId,
                                'processImmediately': true,
                              });
                              if (ctx.mounted) Navigator.of(ctx).pop();
                              onSent?.call();
                            } catch (e) {
                              setSheetState(() {
                                errorMsg = e.toString();
                                sending = false;
                              });
                            }
                          },
                  ),
                ],
              ),
            ),
          );
        },
      );
    },
  );
}

void voidCall(Future<void> Function() fn) {
  fn();
}

class PocketInboxPanel extends StatefulWidget {
  const PocketInboxPanel({
    super.key,
    required this.api,
    required this.orgId,
    required this.branchId,
    required this.hasPermission,
  });

  final ForgeApiClient api;
  final String orgId;
  final String branchId;
  final bool Function(String perm) hasPermission;

  @override
  State<PocketInboxPanel> createState() => _PocketInboxPanelState();
}

class _PocketInboxPanelState extends State<PocketInboxPanel> {
  bool _loading = true;
  String? _error;
  String _viewFilter = 'ALL';
  String _search = '';
  bool _globalPaused = false;
  bool _openWaLive = false;
  List<Map<String, dynamic>> _channels = [];
  List<Map<String, dynamic>> _conversations = [];
  List<Map<String, dynamic>> _templates = [];
  final _searchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _loadInbox();
  }

  @override
  void didUpdateWidget(covariant PocketInboxPanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.orgId != widget.orgId || oldWidget.branchId != widget.branchId) {
      _loadInbox();
    }
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadInbox() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await Future.wait([
        widget.api.fetchCommChannels(widget.orgId),
        widget.api.fetchCommConversations(
          widget.orgId,
          view: _viewFilter,
          branchId: widget.branchId.isEmpty ? null : widget.branchId,
          search: _search.trim().isEmpty ? null : _search.trim(),
        ),
        widget.api.fetchCommTemplates(widget.orgId),
      ]);
      if (!mounted) return;
      final chMap = res[0];
      final policy = chMap['policy'] as Map<String, dynamic>?;
      final flags = chMap['runtimeFlags'] as Map<String, dynamic>?;
      setState(() {
        _globalPaused = policy?['globalPauseActive'] == true;
        _openWaLive = flags?['openWaLiveEnabled'] == true;
        _channels = List<Map<String, dynamic>>.from(chMap['accounts'] as List? ?? const []);
        _conversations = List<Map<String, dynamic>>.from(res[1]['conversations'] as List? ?? const []);
        _templates = List<Map<String, dynamic>>.from(res[2]['templates'] as List? ?? const []);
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

  void _snack(String msg, {bool error = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(msg), backgroundColor: error ? ForgeColors.danger : null),
    );
  }

  Future<void> _openThreadSheet(Map<String, dynamic> convSummary) async {
    final convId = convSummary['id']?.toString() ?? '';
    if (convId.isEmpty) return;
    final replyCtrl = TextEditingController();
    var internalNote = false;
    var sending = false;
    Map<String, dynamic>? detail;
    var loadingThread = true;

    Future<void> fetchDetail(StateSetter setSheetState) async {
      try {
        final d = await widget.api.fetchCommConversationDetail(widget.orgId, convId);
        setSheetState(() {
          detail = d;
          loadingThread = false;
        });
      } catch (_) {
        setSheetState(() => loadingThread = false);
      }
    }

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) {
        var booted = false;
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            if (!booted) {
              booted = true;
              WidgetsBinding.instance.addPostFrameCallback((_) {
                if (ctx.mounted) voidCall(() => fetchDetail(setSheetState));
              });
            }
            final conv = detail?['conversation'] as Map<String, dynamic>? ?? convSummary;
            final msgs = List<Map<String, dynamic>>.from(detail?['messages'] as List? ?? const []);
            final custCtx = detail?['customerContext'] as Map<String, dynamic>?;
            final openInvoices = List<Map<String, dynamic>>.from(
              custCtx?['invoices'] as List? ?? const [],
            );

            return SizedBox(
              height: MediaQuery.of(ctx).size.height * 0.84,
              child: Padding(
                padding: EdgeInsets.fromLTRB(
                  14,
                  14,
                  14,
                  MediaQuery.of(ctx).viewInsets.bottom + 14,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                (conv['title'] ?? 'Customer Thread').toString(),
                                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                              ),
                              Text(
                                '${conv['externalThreadId'] ?? ''} • ${conv['status']}',
                                style: const TextStyle(fontSize: 11),
                              ),
                            ],
                          ),
                        ),
                        if (widget.hasPermission('INBOX_RESOLVE'))
                          OutlinedButton(
                            onPressed: () async {
                              final next = conv['status'] == 'RESOLVED' ? 'OPEN' : 'RESOLVED';
                              await widget.api.updateCommConversation(
                                widget.orgId,
                                convId,
                                {'status': next},
                              );
                              await fetchDetail(setSheetState);
                              _loadInbox();
                            },
                            child: Text(conv['status'] == 'RESOLVED' ? 'Reopen' : 'Resolve'),
                          ),
                      ],
                    ),
                    if (openInvoices.isNotEmpty && widget.hasPermission('INVOICE_WHATSAPP_SEND')) ...[
                      const SizedBox(height: 6),
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: openInvoices.take(2).map((inv) {
                            return Padding(
                              padding: const EdgeInsets.only(right: 6),
                              child: OutlinedButton.icon(
                                icon: const Icon(Icons.picture_as_pdf, size: 14),
                                label: Text('Send ${inv['invoiceNumber']} PDF', style: const TextStyle(fontSize: 11)),
                                onPressed: () => openSendWhatsappDocSheet(
                                  context: ctx,
                                  api: widget.api,
                                  orgId: widget.orgId,
                                  documentType: 'INVOICE',
                                  documentId: inv['id'].toString(),
                                  documentNumber: inv['invoiceNumber'].toString(),
                                  onSent: () => fetchDetail(setSheetState),
                                ),
                              ),
                            );
                          }).toList(),
                        ),
                      ),
                    ],
                    const Divider(),
                    Expanded(
                      child: loadingThread
                          ? const Center(child: CircularProgressIndicator())
                          : ListView.builder(
                              itemCount: msgs.length,
                              itemBuilder: (_, i) {
                                final m = msgs[i];
                                final isOut = m['direction'] == 'OUTBOUND';
                                final isNote = m['isInternalNote'] == true;
                                return Card(
                                  margin: const EdgeInsets.only(bottom: 8),
                                  color: isNote
                                      ? ForgeColors.warning.withValues(alpha: 0.12)
                                      : isOut
                                          ? ForgeColors.limeSoft.withValues(alpha: 0.35)
                                          : null,
                                  child: Padding(
                                    padding: const EdgeInsets.all(10),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Expanded(
                                              child: Text(
                                                isNote
                                                    ? 'INTERNAL NOTE'
                                                    : isOut
                                                        ? 'Staff Reply'
                                                        : (m['senderDisplay'] ?? 'Customer').toString(),
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800),
                                              ),
                                            ),
                                            if (!isNote) ...[
                                              const SizedBox(width: 6),
                                              OwnerStatusPill(
                                                label: (m['state'] ?? '').toString(),
                                                tone: m['state'] == 'DELIVERED' || m['state'] == 'READ'
                                                    ? OwnerPillTone.live
                                                    : OwnerPillTone.neutral,
                                              ),
                                            ],
                                          ],
                                        ),
                                        const SizedBox(height: 4),
                                        Text((m['bodyText'] ?? '').toString(), style: const TextStyle(fontSize: 13)),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                    ),
                    if (widget.hasPermission('INBOX_WRITE')) ...[
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 6,
                        children: [
                          ChoiceChip(
                            label: const Text('Reply'),
                            selected: !internalNote,
                            onSelected: (_) => setSheetState(() => internalNote = false),
                          ),
                          ChoiceChip(
                            label: const Text('Internal Note'),
                            selected: internalNote,
                            onSelected: (_) => setSheetState(() => internalNote = true),
                          ),
                          if (!internalNote && _templates.isNotEmpty)
                            ActionChip(
                              label: const Text('Use Template'),
                              onPressed: () {
                                final firstTpl = _templates.firstWhere(
                                  (t) => t['status'] == 'APPROVED',
                                  orElse: () => _templates.first,
                                );
                                final vers = List<Map<String, dynamic>>.from(
                                  firstTpl['versions'] as List? ?? const [],
                                );
                                if (vers.isNotEmpty) {
                                  var txt = (vers.first['bodyText'] ?? '').toString();
                                  txt = txt
                                      .replaceAll('{{MemberName}}', (conv['title'] ?? 'Member').toString())
                                      .replaceAll('{{GymName}}', 'FORGE Fitness');
                                  replyCtrl.text = txt;
                                }
                              },
                            ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: replyCtrl,
                              decoration: InputDecoration(
                                hintText: internalNote ? 'Internal staff note...' : 'Reply via Business Inbox...',
                                border: const OutlineInputBorder(),
                                isDense: true,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          IconButton.filled(
                            tooltip: 'Send message',
                            onPressed: sending
                                ? null
                                : () async {
                                    final body = replyCtrl.text.trim();
                                    if (body.isEmpty) return;
                                    setSheetState(() => sending = true);
                                    try {
                                      await widget.api.sendCommMessage(widget.orgId, convId, {
                                        'bodyText': body,
                                        'isInternalNote': internalNote,
                                      });
                                      if (!internalNote) {
                                        await widget.api.processCommQueue(widget.orgId, limit: 10);
                                      }
                                      replyCtrl.clear();
                                      setSheetState(() => sending = false);
                                      await fetchDetail(setSheetState);
                                      _loadInbox();
                                    } catch (e) {
                                      setSheetState(() => sending = false);
                                      _snack(e.toString(), error: true);
                                    }
                                  },
                            icon: const Icon(Icons.send),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  Future<void> _openSimInboundDialog() async {
    if (_channels.isEmpty) {
      _snack('No channel account ready yet.', error: true);
      return;
    }
    final phoneCtrl = TextEditingController(text: '919840088123@c.us');
    final nameCtrl = TextEditingController(text: 'Pocket Inbox Prospect');
    final bodyCtrl = TextEditingController(text: 'Hi, what is the fee for three months?');

    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Simulate Inbound WA'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: phoneCtrl, decoration: const InputDecoration(labelText: 'Sender JID / @lid')),
            TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Sender Name')),
            TextField(controller: bodyCtrl, decoration: const InputDecoration(labelText: 'Message Text'), maxLines: 2),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () async {
              Navigator.of(ctx).pop();
              try {
                await widget.api.simulateCommInbound(widget.orgId, {
                  'channelAccountId': _channels.first['id'],
                  if (widget.branchId.isNotEmpty) 'branchId': widget.branchId,
                  'providerEventId': 'mob-sim-${DateTime.now().millisecondsSinceEpoch}',
                  'senderRawId': phoneCtrl.text.trim(),
                  'senderDisplayName': nameCtrl.text.trim(),
                  'bodyText': bodyCtrl.text.trim(),
                });
                _snack('Inbound conversation ingested & classified.');
                _loadInbox();
              } catch (e) {
                _snack(e.toString(), error: true);
              }
            },
            child: const Text('Ingest'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Padding(
        padding: EdgeInsets.all(24),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    if (_error != null) {
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Inbox load error', style: TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: 6),
              Text(_error!, style: const TextStyle(fontSize: 12)),
              const SizedBox(height: 8),
              OutlinedButton(onPressed: _loadInbox, child: const Text('Retry')),
            ],
          ),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          OwnerStatusPill(
                            label: _openWaLive ? 'OpenWA Live' : 'Sandbox Mock WA',
                            tone: _openWaLive ? OwnerPillTone.live : OwnerPillTone.warning,
                          ),
                          if (_globalPaused)
                            const OwnerStatusPill(label: 'GLOBAL PAUSE ACTIVE', tone: OwnerPillTone.danger),
                        ],
                      ),
                    ),
                    if (widget.hasPermission('EMERGENCY_PAUSE_MANAGE'))
                      TextButton(
                        onPressed: () async {
                          await widget.api.setCommEmergencyPause(
                            widget.orgId,
                            paused: !_globalPaused,
                            reason: !_globalPaused ? 'Paused from Pocket Owner' : null,
                          );
                          _loadInbox();
                        },
                        child: Text(_globalPaused ? 'Resume' : 'Pause All'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _searchCtrl,
                        decoration: const InputDecoration(
                          hintText: 'Search inbox...',
                          prefixIcon: Icon(Icons.search, size: 18),
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        onSubmitted: (v) {
                          _search = v;
                          _loadInbox();
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    if (widget.hasPermission('INBOX_WRITE'))
                      OutlinedButton.icon(
                        icon: const Icon(Icons.add_comment_outlined, size: 16),
                        label: const Text('Test In'),
                        onPressed: _openSimInboundDialog,
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  children: [
                    ChoiceChip(
                      label: const Text('All'),
                      selected: _viewFilter == 'ALL',
                      onSelected: (_) {
                        _viewFilter = 'ALL';
                        _loadInbox();
                      },
                    ),
                    ChoiceChip(
                      label: const Text('Unread'),
                      selected: _viewFilter == 'UNREAD',
                      onSelected: (_) {
                        _viewFilter = 'UNREAD';
                        _loadInbox();
                      },
                    ),
                    ChoiceChip(
                      label: const Text('Opt-Out'),
                      selected: _viewFilter == 'REVIEW',
                      onSelected: (_) {
                        _viewFilter = 'REVIEW';
                        _loadInbox();
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 8),
        if (_conversations.isEmpty)
          const OwnerEmptyCard(
            title: 'Business Inbox Clear',
            description: 'Tap Test In or send an invoice to WhatsApp to start a customer conversation.',
          )
        else
          ..._conversations.map((c) {
            final unread = (c['unreadCount'] as num?)?.toInt() ?? 0;
            final contact = c['contact'] as Map<String, dynamic>?;
            final lid = contact?['senderLid']?.toString();
            final identity = lid != null && lid.isNotEmpty
                ? 'LID: $lid'
                : (contact?['displayPhone'] ?? c['externalThreadId'] ?? '').toString();

            return Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: InkWell(
                borderRadius: BorderRadius.circular(20),
                onTap: () => _openThreadSheet(c),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              (contact?['fullName'] ?? c['title'] ?? 'Prospect').toString(),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                            ),
                          ),
                          const SizedBox(width: 6),
                          if (unread > 0) ...[
                            OwnerStatusPill(label: '$unread unread', tone: OwnerPillTone.live),
                            const SizedBox(width: 6),
                          ],
                          OwnerStatusPill(
                            label: c['isSimulated'] == true ? 'MOCK' : 'OPENWA',
                            tone: c['isSimulated'] == true ? OwnerPillTone.warning : OwnerPillTone.live,
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(identity, style: const TextStyle(fontSize: 11)),
                      if (c['lastMessagePreview'] != null) ...[
                        const SizedBox(height: 3),
                        Text(
                          c['lastMessagePreview'].toString(),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            );
          }),
      ],
    );
  }
}
