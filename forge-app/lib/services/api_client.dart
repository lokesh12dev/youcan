import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import '../core/config/app_config.dart';

class ApiException implements Exception {
  ApiException(this.statusCode, this.message, {this.isNetworkError = false});

  final int statusCode;
  final String message;
  final bool isNetworkError;

  @override
  String toString() => message;
}

class UnauthorizedException extends ApiException {
  UnauthorizedException([String message = 'Session expired. Please sign in again.'])
      : super(401, message);
}

class ForgeApiClient {
  ForgeApiClient({
    String? baseUrl,
    http.Client? httpClient,
    this.tokenProvider,
    this.onUnauthorized,
  })  : baseUrl = baseUrl ?? AppConfig.apiBaseUrl,
        _http = httpClient ?? http.Client();

  final String baseUrl;
  final http.Client _http;
  final Future<String?> Function()? tokenProvider;
  final Future<void> Function()? onUnauthorized;

  Future<Map<String, dynamic>> _sendCredentials(
    String path,
    Map<String, String> body,
  ) async {
    final uri = Uri.parse('$baseUrl/auth/$path');
    const localHosts = {'localhost', '127.0.0.1', '::1', '10.0.2.2'};
    final isLocalDebug = kDebugMode &&
        uri.scheme == 'http' &&
        localHosts.contains(uri.host);
    if (uri.scheme != 'https' && !isLocalDebug) {
      throw ApiException(0, 'A secure connection is required to sign in.');
    }
    final request = http.Request('POST', uri)
      ..headers.addAll(await _headers())
      ..body = jsonEncode(body)
      ..followRedirects = false;
    final data = await _send(
      () async => http.Response.fromStream(await _http.send(request)),
      notifyOn401: false,
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, String>> _headers({bool authenticated = false}) async {
    final headers = <String, String>{'Content-Type': 'application/json'};
    if (authenticated && tokenProvider != null) {
      final token = await tokenProvider!();
      if (token != null && token.isNotEmpty) {
        headers['Authorization'] = 'Bearer $token';
      }
    }
    return headers;
  }

  String _extractError(http.Response res, String fallback) {
    try {
      final decoded = jsonDecode(res.body);
      if (decoded is Map<String, dynamic> && decoded['message'] != null) {
        final msg = decoded['message'];
        if (msg is List && msg.isNotEmpty) return msg.first.toString();
        return msg.toString();
      }
    } catch (_) {}
    return fallback;
  }

  Future<dynamic> _send(
    Future<http.Response> Function() requestFn, {
    bool notifyOn401 = true,
  }) async {
    http.Response res;
    try {
      res = await requestFn().timeout(const Duration(seconds: 6));
    } on TimeoutException {
      throw ApiException(0, 'Connection timed out. Server may be offline.',
          isNetworkError: true);
    } on SocketException {
      throw ApiException(0, 'Cannot reach server. Working offline.',
          isNetworkError: true);
    } on http.ClientException catch (e) {
      throw ApiException(0, 'Network error: ${e.message}',
          isNetworkError: true);
    }

    if (res.statusCode == 401) {
      if (notifyOn401 && onUnauthorized != null) {
        await onUnauthorized!();
      }
      throw UnauthorizedException(
        _extractError(res, 'Invalid credentials or expired session.'),
      );
    }

    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiException(
        res.statusCode,
        _extractError(res, 'Request failed (${res.statusCode}).'),
      );
    }

    if (res.body.isEmpty) return null;
    return jsonDecode(res.body);
  }

  Future<Map<String, dynamic>> login({
    required String identifier,
    required String password,
  }) => _sendCredentials('login', {
    'identifier': identifier,
    'password': password,
  });

  Future<Map<String, dynamic>> register({
    required String name,
    String? email,
    String? phone,
    required String password,
    String? inviteCode,
  }) => _sendCredentials('register', {
    'name': name,
    if (email != null && email.isNotEmpty) 'email': email,
    if (phone != null && phone.isNotEmpty) 'phone': phone,
    'password': password,
    if (inviteCode != null && inviteCode.isNotEmpty) 'inviteCode': inviteCode,
  });

  Future<Map<String, dynamic>> googleLogin({required String idToken}) async {
    final headers = await _headers();
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/auth/google'),
        headers: headers,
        body: jsonEncode({'idToken': idToken}),
      ),
      notifyOn401: false,
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<String?> requestOtp({
    required String target,
    String channel = 'EMAIL',
  }) async {
    final headers = await _headers();
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/auth/otp/request'),
        headers: headers,
        body: jsonEncode({'target': target, 'channel': channel}),
      ),
      notifyOn401: false,
    );
    return (data as Map<String, dynamic>)['devOtpPreview']?.toString();
  }

  Future<Map<String, dynamic>> verifyOtp({
    required String target,
    required String code,
    String? name,
    String channel = 'EMAIL',
  }) async {
    final headers = await _headers();
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/auth/otp/verify'),
        headers: headers,
        body: jsonEncode({
          'target': target,
          'channel': channel,
          'code': code,
          if (name != null && name.isNotEmpty) 'name': name,
        }),
      ),
      notifyOn401: false,
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> getMe() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(Uri.parse('$baseUrl/auth/me'), headers: headers),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> updateMe({
    String? name,
    bool? hidePhoneNumber,
    String? preferredUnits,
    String? preferredTheme,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.patch(
        Uri.parse('$baseUrl/auth/me'),
        headers: headers,
        body: jsonEncode({
          'name': ?name,
          'hidePhoneNumber': ?hidePhoneNumber,
          'preferredUnits': ?preferredUnits,
          'preferredTheme': ?preferredTheme,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<void> logout() async {
    final headers = await _headers(authenticated: true);
    await _send(
      () => _http.post(Uri.parse('$baseUrl/auth/logout'), headers: headers),
      notifyOn401: false,
    );
  }

  Future<void> deleteAccount() async {
    final headers = await _headers(authenticated: true);
    await _send(
      () => _http.delete(Uri.parse('$baseUrl/auth/me'), headers: headers),
    );
  }

  Future<List<Map<String, dynamic>>> fetchExercises({
    String? section,
    String? query,
  }) async {
    final uri = Uri.parse('$baseUrl/exercises').replace(
      queryParameters: {
        if (section != null && section != 'All') 'section': section,
        if (query != null && query.isNotEmpty) 'q': query,
        'limit': '500',
      },
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<List<Map<String, dynamic>>> fetchExerciseSections() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(Uri.parse('$baseUrl/exercises/sections'), headers: headers),
    );
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<String> submitFeelFeedback({
    required String exerciseId,
    required String feltZone,
    required bool isWarningZone,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/exercises/$exerciseId/feedback'),
        headers: headers,
        body: jsonEncode({
          'feltZone': feltZone,
          'isWarningZone': isWarningZone,
        }),
      ),
    );
    return ((data as Map<String, dynamic>)['cueReturned'] as String?) ??
        'Feedback saved.';
  }

  Future<List<Map<String, dynamic>>> fetchGyms({String? query}) async {
    final uri = Uri.parse('$baseUrl/gyms').replace(
      queryParameters: {
        if (query != null && query.isNotEmpty) 'q': query,
        'limit': '60',
      },
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<List<Map<String, dynamic>>> fetchLearnList(
    String endpoint, {
    Map<String, String>? queryParameters,
  }) async {
    final uri = Uri.parse('$baseUrl/learn/$endpoint')
        .replace(queryParameters: queryParameters);
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<Map<String, dynamic>> logFood({
    String? clientId,
    required String mealType,
    required String itemName,
    required int calories,
    int proteinGrams = 0,
    int carbsGrams = 0,
    int fatsGrams = 0,
    String? loggedDate,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/learn/food-logs'),
        headers: headers,
        body: jsonEncode({
          'clientId': ?clientId,
          'mealType': mealType,
          'itemName': itemName,
          'calories': calories,
          'proteinGrams': proteinGrams,
          'carbsGrams': carbsGrams,
          'fatsGrams': fatsGrams,
          'loggedDate': ?loggedDate,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<void> deleteFoodLog(String id) async {
    final headers = await _headers(authenticated: true);
    await _send(
      () => _http.delete(
        Uri.parse('$baseUrl/learn/food-logs/$id'),
        headers: headers,
      ),
    );
  }

  Future<void> saveFormSession({
    required String exerciseName,
    required int totalReps,
    required int avgFormScore,
    required Map<String, int> faults,
  }) async {
    final headers = await _headers(authenticated: true);
    await _send(
      () => _http.post(
        Uri.parse('$baseUrl/form/sessions'),
        headers: headers,
        body: jsonEncode({
          'exerciseName': exerciseName,
          'totalReps': totalReps,
          'avgFormScore': avgFormScore,
          'faultsJson': jsonEncode(faults),
        }),
      ),
    );
  }

  Future<List<Map<String, dynamic>>> fetchWorkoutPlans() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(Uri.parse('$baseUrl/workouts/plans'), headers: headers),
    );
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<Map<String, dynamic>> upsertWorkoutPlan(
    Map<String, dynamic> payload,
  ) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/workouts/plans'),
        headers: headers,
        body: jsonEncode(payload),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<void> deleteWorkoutPlan(String id) async {
    final headers = await _headers(authenticated: true);
    await _send(
      () => _http.delete(
        Uri.parse('$baseUrl/workouts/plans/$id'),
        headers: headers,
      ),
    );
  }

  Future<List<Map<String, dynamic>>> fetchWorkoutSessions({
    String? from,
    String? to,
  }) async {
    final uri = Uri.parse('$baseUrl/workouts/sessions').replace(
      queryParameters: (from != null || to != null)
          ? {
              'from': ?from,
              'to': ?to,
            }
          : null,
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<Map<String, dynamic>> upsertWorkoutSession(
    Map<String, dynamic> payload,
  ) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/workouts/sessions'),
        headers: headers,
        body: jsonEncode(payload),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<void> deleteWorkoutSession(String id) async {
    final headers = await _headers(authenticated: true);
    await _send(
      () => _http.delete(
        Uri.parse('$baseUrl/workouts/sessions/$id'),
        headers: headers,
      ),
    );
  }

  // ---- Owner OS Phase 1 Endpoints ----

  Future<Map<String, dynamic>> fetchOwnerContext() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(Uri.parse('$baseUrl/owner/context'), headers: headers),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> fetchOwnerOverview(
    String orgId, {
    String? branchId,
  }) async {
    final uri = Uri.parse('$baseUrl/owner/organizations/$orgId/overview')
        .replace(
      queryParameters:
          branchId != null && branchId.isNotEmpty ? {'branchId': branchId} : null,
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    if (data is Map) return Map<String, dynamic>.from(data);
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> createOwnerBranch(
    String orgId,
    Map<String, dynamic> payload,
  ) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/owner/organizations/$orgId/branches'),
        headers: headers,
        body: jsonEncode(payload),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<List<Map<String, dynamic>>> fetchOwnerMemberships(
    String orgId,
  ) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/owner/organizations/$orgId/memberships'),
        headers: headers,
      ),
    );
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<Map<String, dynamic>> fetchOwnerChannels(String orgId) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/owner/organizations/$orgId/messaging/channels'),
        headers: headers,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> runOwnerMessagingMockProbe(
    String orgId, {
    required String branchId,
    required String channelType,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/owner/organizations/$orgId/messaging/mock-probe'),
        headers: headers,
        body: jsonEncode({
          'branchId': branchId,
          'channelType': channelType,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<List<Map<String, dynamic>>> fetchOwnerAuditLogs(
    String orgId, {
    String? branchId,
  }) async {
    final uri = Uri.parse('$baseUrl/owner/organizations/$orgId/audit-logs')
        .replace(
      queryParameters: {
        if (branchId != null && branchId.isNotEmpty) 'branchId': branchId,
        'limit': '30',
      },
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    final map = Map<String, dynamic>.from(data as Map);
    return List<Map<String, dynamic>>.from(map['items'] as List? ?? const []);
  }

  // ==================== OWNER PHASE 2 ACCOUNTING API ====================

  Future<Map<String, dynamic>> _ownerGet(
    String orgId,
    String subPath, [
    Map<String, String?>? query,
  ]) async {
    final qp = <String, String>{};
    query?.forEach((k, v) {
      if (v != null && v.isNotEmpty) qp[k] = v;
    });
    final uri = Uri.parse('$baseUrl/owner/organizations/$orgId/accounting/$subPath')
        .replace(queryParameters: qp.isEmpty ? null : qp);
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    if (data is Map) return Map<String, dynamic>.from(data);
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> _ownerPost(
    String orgId,
    String subPath, [
    Map<String, dynamic>? body,
  ]) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/owner/organizations/$orgId/accounting/$subPath'),
        headers: headers,
        body: body != null ? jsonEncode(body) : null,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> fetchAccountingOverview(
    String orgId, {
    String? legalEntityId,
    String? branchId,
  }) =>
      _ownerGet(orgId, 'overview', {
        'legalEntityId': legalEntityId,
        'branchId': branchId,
      });

  Future<Map<String, dynamic>> initializeAccounting(
    String orgId, {
    String? legalEntityId,
  }) =>
      _ownerPost(orgId, 'initialize', {
        if (legalEntityId != null && legalEntityId.isNotEmpty)
          'legalEntityId': legalEntityId,
      });

  Future<Map<String, dynamic>> fetchAccountingAccounts(
    String orgId, {
    String? legalEntityId,
    String? type,
    String? search,
  }) =>
      _ownerGet(orgId, 'accounts', {
        'legalEntityId': legalEntityId,
        'type': type,
        'search': search,
      });

  Future<Map<String, dynamic>> fetchAccountLedger(
    String orgId,
    String accountId, {
    String? legalEntityId,
    String? branchId,
  }) =>
      _ownerGet(orgId, 'accounts/$accountId/ledger', {
        'legalEntityId': legalEntityId,
        'branchId': branchId,
      });

  Future<Map<String, dynamic>> fetchAccountingJournals(
    String orgId, {
    String? legalEntityId,
    String? branchId,
    String? status,
  }) =>
      _ownerGet(orgId, 'journals', {
        'legalEntityId': legalEntityId,
        'branchId': branchId,
        'status': status,
      });

  Future<Map<String, dynamic>> createAccountingJournal(
    String orgId,
    Map<String, dynamic> payload,
  ) =>
      _ownerPost(orgId, 'journals', payload);

  Future<Map<String, dynamic>> approveAccountingJournal(
    String orgId,
    String journalId,
  ) =>
      _ownerPost(orgId, 'journals/$journalId/approve');

  Future<Map<String, dynamic>> postAccountingJournal(
    String orgId,
    String journalId,
  ) =>
      _ownerPost(orgId, 'journals/$journalId/post');

  Future<Map<String, dynamic>> fetchProfitAndLossReport(
    String orgId, {
    String? legalEntityId,
    String? branchId,
    String? from,
    String? to,
  }) =>
      _ownerGet(orgId, 'reports/profit-and-loss', {
        'legalEntityId': legalEntityId,
        'branchId': branchId,
        'from': from,
        'to': to,
      });

  Future<Map<String, dynamic>> fetchBalanceSheetReport(
    String orgId, {
    String? legalEntityId,
    String? asOf,
  }) =>
      _ownerGet(orgId, 'reports/balance-sheet', {
        'legalEntityId': legalEntityId,
        'asOf': asOf,
      });

  Future<Map<String, dynamic>> fetchCashFlowReport(
    String orgId, {
    String? legalEntityId,
    String? from,
    String? to,
  }) =>
      _ownerGet(orgId, 'reports/cash-flow', {
        'legalEntityId': legalEntityId,
        'from': from,
        'to': to,
      });

  Future<Map<String, dynamic>> fetchTrialBalanceReport(
    String orgId, {
    String? legalEntityId,
    String? to,
  }) =>
      _ownerGet(orgId, 'reports/trial-balance', {
        'legalEntityId': legalEntityId,
        'to': to,
      });

  Future<Map<String, dynamic>> fetchOwnerEquityReport(
    String orgId, {
    String? legalEntityId,
    String? from,
    String? to,
  }) =>
      _ownerGet(orgId, 'reports/owner-equity', {
        'legalEntityId': legalEntityId,
        'from': from,
        'to': to,
      });
}
