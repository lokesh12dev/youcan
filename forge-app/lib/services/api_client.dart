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
  UnauthorizedException([
    String message = 'Session expired. Please sign in again.',
  ]) : super(401, message);
}

class ForgeApiClient {
  ForgeApiClient({
    String? baseUrl,
    http.Client? httpClient,
    this.tokenProvider,
    this.onUnauthorized,
  }) : baseUrl = baseUrl ?? AppConfig.apiBaseUrl,
       _http = httpClient ?? http.Client();

  final String baseUrl;
  final http.Client _http;
  final Future<String?> Function()? tokenProvider;
  final Future<void> Function()? onUnauthorized;

  Future<Map<String, dynamic>> _sendCredentials(
    String path,
    Map<String, dynamic> body,
  ) async {
    final uri = Uri.parse('$baseUrl/auth/$path');
    const localHosts = {'localhost', '127.0.0.1', '::1', '10.0.2.2'};
    final isLocalDebug =
        kDebugMode && uri.scheme == 'http' && localHosts.contains(uri.host);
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
    Duration timeout = const Duration(seconds: 6),
  }) async {
    http.Response res;
    try {
      res = await requestFn().timeout(timeout);
    } on TimeoutException {
      throw ApiException(
        0,
        'Connection timed out. Server may be offline.',
        isNetworkError: true,
      );
    } on SocketException {
      throw ApiException(
        0,
        'Cannot reach server. Working offline.',
        isNetworkError: true,
      );
    } on http.ClientException catch (e) {
      throw ApiException(
        0,
        'Network error: ${e.message}',
        isNetworkError: true,
      );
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

  Future<Map<String, dynamic>> googleLogin({required String idToken}) =>
      _sendCredentials('google', {'idToken': idToken});

  Future<String?> requestOtp({
    required String target,
    String channel = 'EMAIL',
    String purpose = 'SIGNIN',
  }) async {
    final data = await _sendCredentials('otp/request', {
      'target': target,
      'channel': channel,
      'purpose': purpose,
    });
    return data['devOtpPreview']?.toString();
  }

  Future<Map<String, dynamic>> verifyOtp({
    required String target,
    required String code,
    String? name,
    String channel = 'EMAIL',
  }) => _sendCredentials('otp/verify', {
    'target': target,
    'channel': channel,
    'code': code,
    if (name != null && name.isNotEmpty) 'name': name,
  });

  Future<Map<String, dynamic>> resetPasswordWithOtp({
    required String target,
    required String code,
    required String newPassword,
    String channel = 'EMAIL',
  }) => _sendCredentials('otp/reset-password', {
    'target': target,
    'channel': channel,
    'code': code,
    'newPassword': newPassword,
  });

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
    Map<String, dynamic>? extra,
  }) async {
    final headers = await _headers(authenticated: true);
    final payload = <String, dynamic>{
      ...?extra,
      'name': ?name,
      'hidePhoneNumber': ?hidePhoneNumber,
      'preferredUnits': ?preferredUnits,
      'preferredTheme': ?preferredTheme,
    };
    final data = await _send(
      () => _http.patch(
        Uri.parse('$baseUrl/auth/me'),
        headers: headers,
        body: jsonEncode(payload),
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
    bool warmup = false,
    bool cooldown = false,
  }) async {
    final uri = Uri.parse('$baseUrl/exercises').replace(
      queryParameters: {
        if (section != null && section != 'All') 'section': section,
        if (query != null && query.isNotEmpty) 'q': query,
        if (warmup) 'isWarmup': 'true',
        if (cooldown) 'isCooldown': 'true',
        'limit': '500',
      },
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return List<Map<String, dynamic>>.from(data as List);
  }

  Uri exerciseMediaUri(String mediaId, {bool thumbnail = false}) =>
      Uri.parse('$baseUrl/exercises/media/${Uri.encodeComponent(mediaId)}/${thumbnail ? 'thumbnail' : 'stream'}');

  Future<Map<String, String>> exerciseMediaHeaders() =>
      _headers(authenticated: true);

  Future<List<Map<String, dynamic>>> fetchExerciseSections() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () =>
          _http.get(Uri.parse('$baseUrl/exercises/sections'), headers: headers),
    );
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<List<Map<String, dynamic>>> fetchExerciseFavorites() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/exercises/favorites/mine'),
        headers: headers,
      ),
    );
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<void> setExerciseFavorite(String exerciseId, bool favorite) async {
    final headers = await _headers(authenticated: true);
    final uri = Uri.parse('$baseUrl/exercises/$exerciseId/favorite');
    await _send(
      () => favorite
          ? _http.put(uri, headers: headers)
          : _http.delete(uri, headers: headers),
    );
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

  Future<Map<String, dynamic>> fetchFormSession(String sessionId) async {
    final headers = await _headers(authenticated: true);
    final uri = Uri.parse('$baseUrl/form/sessions/$sessionId');
    final data = await _send(() => _http.get(uri, headers: headers));
    return Map<String, dynamic>.from(data as Map);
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
    int? fiberGrams,
    double? quantity,
    String? servingLabel,
    String? source,
    String? notes,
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
          'fiberGrams': ?fiberGrams,
          'quantity': ?quantity,
          'servingLabel': ?servingLabel,
          'source': ?source,
          'notes': ?notes,
          'loggedDate': ?loggedDate,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> updateFoodLog(
    String id, {
    String? mealType,
    String? itemName,
    int? calories,
    int? proteinGrams,
    int? carbsGrams,
    int? fatsGrams,
    String? loggedDate,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.patch(
        Uri.parse('$baseUrl/learn/food-logs/$id'),
        headers: headers,
        body: jsonEncode({
          'mealType': ?mealType,
          'itemName': ?itemName,
          'calories': ?calories,
          'proteinGrams': ?proteinGrams,
          'carbsGrams': ?carbsGrams,
          'fatsGrams': ?fatsGrams,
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

  Future<Map<String, dynamic>?> fetchNutritionTargets() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/learn/nutrition-targets'),
        headers: headers,
      ),
    );
    return data is Map ? Map<String, dynamic>.from(data) : null;
  }

  Future<Map<String, dynamic>> saveNutritionTargets({
    required int dailyCalories,
    required int proteinGrams,
    required int carbsGrams,
    required int fatsGrams,
    int waterMl = 2500,
    String source = 'MANUAL',
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.put(
        Uri.parse('$baseUrl/learn/nutrition-targets'),
        headers: headers,
        body: jsonEncode({
          'dailyCalories': dailyCalories,
          'proteinGrams': proteinGrams,
          'carbsGrams': carbsGrams,
          'fatsGrams': fatsGrams,
          'waterMl': waterMl,
          'source': source,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> assignDietPlan(String planId) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/learn/diet-plans/$planId/assign'),
        headers: headers,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  // -------------------- Nutrition workspace --------------------

  Future<Map<String, dynamic>> fetchNutritionDay({String? date}) async {
    final uri = Uri.parse('$baseUrl/nutrition/day').replace(
      queryParameters: {'date': ?date},
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> searchNutritionFoods({
    String? query,
    String? category,
    String? tag,
    bool mine = false,
    int limit = 30,
    int offset = 0,
  }) async {
    final uri = Uri.parse('$baseUrl/nutrition/foods').replace(
      queryParameters: {
        if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
        'category': ?category,
        'tag': ?tag,
        if (mine) 'mine': 'true',
        'limit': '$limit',
        'offset': '$offset',
      },
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return Map<String, dynamic>.from(data as Map);
  }

  Future<List<Map<String, dynamic>>> fetchNutritionCategories() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/nutrition/categories'),
        headers: headers,
      ),
    );
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<List<Map<String, dynamic>>> fetchNutritionFavorites() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/nutrition/favorites'),
        headers: headers,
      ),
    );
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<void> setNutritionFavorite(String foodId, bool favorite) async {
    final headers = await _headers(authenticated: true);
    final uri = Uri.parse('$baseUrl/nutrition/favorites/$foodId');
    await _send(
      () => favorite
          ? _http.post(uri, headers: headers)
          : _http.delete(uri, headers: headers),
    );
  }

  Future<List<Map<String, dynamic>>> fetchNutritionMealPresets() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/nutrition/meal-presets'),
        headers: headers,
      ),
    );
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<Map<String, dynamic>> createNutritionMealPreset({
    required String name,
    required String mealType,
    required List<Map<String, dynamic>> items,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/nutrition/meal-presets'),
        headers: headers,
        body: jsonEncode({
          'name': name,
          'mealType': mealType,
          'items': items,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<void> deleteNutritionMealPreset(String id) async {
    final headers = await _headers(authenticated: true);
    await _send(
      () => _http.delete(
        Uri.parse('$baseUrl/nutrition/meal-presets/$id'),
        headers: headers,
      ),
    );
  }

  Future<Map<String, dynamic>> fetchNutritionFood(String id) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/nutrition/foods/$id'),
        headers: headers,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> createNutritionFood({
    required String name,
    required String category,
    required double caloriesPer100,
    required double proteinPer100,
    required double carbsPer100,
    required double fatsPer100,
    double? fiberPer100,
    String? tamilName,
    String? brand,
    String? barcode,
    List<Map<String, dynamic>>? servings,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/nutrition/foods'),
        headers: headers,
        body: jsonEncode({
          'name': name,
          'category': category,
          'caloriesPer100': caloriesPer100,
          'proteinPer100': proteinPer100,
          'carbsPer100': carbsPer100,
          'fatsPer100': fatsPer100,
          'fiberPer100': ?fiberPer100,
          if (tamilName != null && tamilName.isNotEmpty) 'tamilName': tamilName,
          if (brand != null && brand.isNotEmpty) 'brand': brand,
          if (barcode != null && barcode.isNotEmpty) 'barcode': barcode,
          'servings': ?servings,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> logNutritionRecipe({
    String? clientId,
    required String recipeId,
    required double servings,
    required String mealType,
    String? loggedDate,
    String? notes,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/nutrition/recipes/$recipeId/log'),
        headers: headers,
        body: jsonEncode({
          'clientId': ?clientId,
          'servings': servings,
          'mealType': mealType,
          'loggedDate': ?loggedDate,
          if (notes != null && notes.isNotEmpty) 'notes': notes,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> logNutritionFood({
    String? clientId,
    required String foodId,
    String? servingId,
    double quantity = 1,
    required String mealType,
    String? itemName,
    String? notes,
    String? loggedDate,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/nutrition/logs'),
        headers: headers,
        body: jsonEncode({
          'clientId': ?clientId,
          'foodId': foodId,
          'servingId': ?servingId,
          'quantity': quantity,
          'mealType': mealType,
          if (itemName != null && itemName.isNotEmpty) 'itemName': itemName,
          if (notes != null && notes.isNotEmpty) 'notes': notes,
          'loggedDate': ?loggedDate,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> fetchNutritionWater({String? date}) async {
    final uri = Uri.parse('$baseUrl/nutrition/water').replace(
      queryParameters: {'date': ?date},
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> logNutritionWater({
    String? clientId,
    required int amountMl,
    String? loggedDate,
    String? intakeType,
    String? bottlePreset,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/nutrition/water'),
        headers: headers,
        body: jsonEncode({
          'clientId': ?clientId,
          'amountMl': amountMl,
          'loggedDate': ?loggedDate,
          'intakeType': ?intakeType,
          'bottlePreset': ?bottlePreset,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<void> deleteNutritionWater(String id) async {
    final headers = await _headers(authenticated: true);
    await _send(
      () => _http.delete(
        Uri.parse('$baseUrl/nutrition/water/$id'),
        headers: headers,
      ),
    );
  }

  Future<Map<String, dynamic>> fetchNutritionTargetState() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/nutrition/targets'),
        headers: headers,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> updateNutritionTarget({
    required int dailyCalories,
    required int proteinGrams,
    required int carbsGrams,
    required int fatsGrams,
    int? fiberGrams,
    int waterMl = 2500,
    String? note,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.put(
        Uri.parse('$baseUrl/nutrition/targets'),
        headers: headers,
        body: jsonEncode({
          'dailyCalories': dailyCalories,
          'proteinGrams': proteinGrams,
          'carbsGrams': carbsGrams,
          'fatsGrams': fatsGrams,
          'fiberGrams': ?fiberGrams,
          'waterMl': waterMl,
          'note': ?note,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> calculateNutritionTarget({
    required String sex,
    required int age,
    required String activityLevel,
    required String goal,
    double? heightCm,
    double? weightKg,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/nutrition/targets/calculate'),
        headers: headers,
        body: jsonEncode({
          'sex': sex,
          'age': age,
          'activityLevel': activityLevel,
          'goal': goal,
          'heightCm': ?heightCm,
          'weightKg': ?weightKg,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> fetchNutritionAnalytics({int days = 7}) async {
    final uri = Uri.parse('$baseUrl/nutrition/analytics')
        .replace(queryParameters: {'days': '$days'});
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return Map<String, dynamic>.from(data as Map);
  }

  Future<List<Map<String, dynamic>>> fetchNutritionRecipes({
    String? mealType,
  }) async {
    final uri = Uri.parse('$baseUrl/nutrition/recipes').replace(
      queryParameters: {'mealType': ?mealType},
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<Map<String, dynamic>> fetchNutritionRecipe(String id) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/nutrition/recipes/$id'),
        headers: headers,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> createNutritionRecipe({
    required String title,
    required String mealType,
    required int servings,
    required String instructions,
    required List<Map<String, dynamic>> ingredients,
    int prepMinutes = 0,
    int? cookMinutes,
    String? description,
    List<String>? tags,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/nutrition/recipes'),
        headers: headers,
        body: jsonEncode({
          'title': title,
          'mealType': mealType,
          'servings': servings,
          'instructions': instructions,
          'ingredients': ingredients,
          'prepMinutes': prepMinutes,
          'cookMinutes': ?cookMinutes,
          if (description != null && description.isNotEmpty)
            'description': description,
          'tags': ?tags,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> fetchNutritionDietPlans({
    String? goal,
    String? dietType,
  }) async {
    final uri = Uri.parse('$baseUrl/nutrition/diet-plans').replace(
      queryParameters: {
        if (goal != null && goal.isNotEmpty) 'goal': goal,
        if (dietType != null && dietType.isNotEmpty) 'dietType': dietType,
      },
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> assignNutritionPlan(String id) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/nutrition/diet-plans/$id/assign'),
        headers: headers,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> logDietPlanToDiary({
    required String planId,
    required String mealType,
    String? loggedDate,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/nutrition/diet-plans/$planId/log-to-diary'),
        headers: headers,
        body: jsonEncode({
          'mealType': mealType,
          if (loggedDate != null) 'loggedDate': loggedDate,
        }),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> lookupBarcode(String code) async {
    final headers = await _headers(authenticated: true);
    final encoded = Uri.encodeComponent(code.trim());
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/learn/scan/barcode/$encoded'),
        headers: headers,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> scanNutritionImage({
    required bool isLabel,
    required String mimeType,
    required String imageBase64,
    String? hint,
  }) async {
    final headers = await _headers(authenticated: true);
    final route = isLabel ? 'scan/label' : 'scan/photo';
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/learn/$route'),
        headers: headers,
        body: jsonEncode({
          'mimeType': mimeType,
          'imageBase64': imageBase64,
          'hint': ?hint,
        }),
      ),
      timeout: const Duration(seconds: 25),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> estimateTextMeal({
    required String description,
    String? hint,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/learn/scan/text'),
        headers: headers,
        body: jsonEncode({
          'description': description,
          'hint': ?hint,
        }),
      ),
      timeout: const Duration(seconds: 20),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> askNutritionAssistant(String question) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/learn/assistant/ask'),
        headers: headers,
        body: jsonEncode({'question': question}),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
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

  Future<Map<String, dynamic>> uploadFormVideo({
    required String exerciseName,
    required String videoPath,
    int? totalReps,
    int? avgFormScore,
    Map<String, int>? faults,
  }) async {
    final token = tokenProvider != null ? await tokenProvider!() : null;
    final headers = <String, String>{};
    if (token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }
    // Don't set Content-Type for multipart - it's set automatically with boundary
    final request = http.MultipartRequest(
      'POST',
      Uri.parse('$baseUrl/form/sessions/video'),
    );
    request.headers.addAll(headers);
    request.fields['exerciseName'] = exerciseName;
    if (totalReps != null) request.fields['totalReps'] = '$totalReps';
    if (avgFormScore != null) request.fields['avgFormScore'] = '$avgFormScore';
    if (faults != null) request.fields['faultsJson'] = jsonEncode(faults);
    request.files.add(await http.MultipartFile.fromPath('video', videoPath));
    final response = await request.send();
    final responseBody = await response.stream.bytesToString();
    if (response.statusCode >= 400) {
      throw ApiException(response.statusCode, 'Upload failed: $responseBody');
    }
    return jsonDecode(responseBody) as Map<String, dynamic>;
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
          ? {'from': ?from, 'to': ?to}
          : null,
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<List<Map<String, dynamic>>> fetchPersonalRecords({
    String? exercise,
  }) async {
    final uri = Uri.parse('$baseUrl/workouts/prs').replace(
      queryParameters: (exercise != null && exercise.isNotEmpty)
          ? {'exercise': exercise}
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

  Future<List<Map<String, dynamic>>> fetchBodyMeasurements({
    String? from,
    String? to,
    int? limit,
  }) async {
    final uri = Uri.parse('$baseUrl/progress/measurements').replace(
      queryParameters: (from != null || to != null || limit != null)
          ? {'from': ?from, 'to': ?to, 'limit': ?limit?.toString()}
          : null,
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return List<Map<String, dynamic>>.from(data as List);
  }

  Future<Map<String, dynamic>> upsertBodyMeasurement(
    Map<String, dynamic> payload,
  ) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/progress/measurements'),
        headers: headers,
        body: jsonEncode(payload),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<void> deleteBodyMeasurement(String id) async {
    final headers = await _headers(authenticated: true);
    await _send(
      () => _http.delete(
        Uri.parse('$baseUrl/progress/measurements/$id'),
        headers: headers,
      ),
    );
  }

  Future<Map<String, dynamic>> fetchNutritionProgress({int days = 30}) async {
    final uri = Uri.parse('$baseUrl/progress/nutrition')
        .replace(queryParameters: {'days': '$days'});
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return Map<String, dynamic>.from(data as Map);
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
          queryParameters: branchId != null && branchId.isNotEmpty
              ? {'branchId': branchId}
              : null,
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

  Future<List<Map<String, dynamic>>> fetchOwnerMemberships(String orgId) async {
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
        body: jsonEncode({'branchId': branchId, 'channelType': channelType}),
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
    final uri = Uri.parse(
      '$baseUrl/owner/organizations/$orgId/accounting/$subPath',
    ).replace(queryParameters: qp.isEmpty ? null : qp);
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
  }) => _ownerGet(orgId, 'overview', {
    'legalEntityId': legalEntityId,
    'branchId': branchId,
  });

  Future<Map<String, dynamic>> initializeAccounting(
    String orgId, {
    String? legalEntityId,
  }) => _ownerPost(orgId, 'initialize', {
    if (legalEntityId != null && legalEntityId.isNotEmpty)
      'legalEntityId': legalEntityId,
  });

  Future<Map<String, dynamic>> fetchAccountingAccounts(
    String orgId, {
    String? legalEntityId,
    String? type,
    String? search,
  }) => _ownerGet(orgId, 'accounts', {
    'legalEntityId': legalEntityId,
    'type': type,
    'search': search,
  });

  Future<Map<String, dynamic>> fetchAccountLedger(
    String orgId,
    String accountId, {
    String? legalEntityId,
    String? branchId,
  }) => _ownerGet(orgId, 'accounts/$accountId/ledger', {
    'legalEntityId': legalEntityId,
    'branchId': branchId,
  });

  Future<Map<String, dynamic>> fetchAccountingJournals(
    String orgId, {
    String? legalEntityId,
    String? branchId,
    String? status,
  }) => _ownerGet(orgId, 'journals', {
    'legalEntityId': legalEntityId,
    'branchId': branchId,
    'status': status,
  });

  Future<Map<String, dynamic>> createAccountingJournal(
    String orgId,
    Map<String, dynamic> payload,
  ) => _ownerPost(orgId, 'journals', payload);

  Future<Map<String, dynamic>> approveAccountingJournal(
    String orgId,
    String journalId,
  ) => _ownerPost(orgId, 'journals/$journalId/approve');

  Future<Map<String, dynamic>> postAccountingJournal(
    String orgId,
    String journalId,
  ) => _ownerPost(orgId, 'journals/$journalId/post');

  Future<Map<String, dynamic>> fetchProfitAndLossReport(
    String orgId, {
    String? legalEntityId,
    String? branchId,
    String? from,
    String? to,
  }) => _ownerGet(orgId, 'reports/profit-and-loss', {
    'legalEntityId': legalEntityId,
    'branchId': branchId,
    'from': from,
    'to': to,
  });

  Future<Map<String, dynamic>> fetchBalanceSheetReport(
    String orgId, {
    String? legalEntityId,
    String? asOf,
  }) => _ownerGet(orgId, 'reports/balance-sheet', {
    'legalEntityId': legalEntityId,
    'asOf': asOf,
  });

  Future<Map<String, dynamic>> fetchCashFlowReport(
    String orgId, {
    String? legalEntityId,
    String? from,
    String? to,
  }) => _ownerGet(orgId, 'reports/cash-flow', {
    'legalEntityId': legalEntityId,
    'from': from,
    'to': to,
  });

  Future<Map<String, dynamic>> fetchTrialBalanceReport(
    String orgId, {
    String? legalEntityId,
    String? to,
  }) => _ownerGet(orgId, 'reports/trial-balance', {
    'legalEntityId': legalEntityId,
    'to': to,
  });

  Future<Map<String, dynamic>> fetchOwnerEquityReport(
    String orgId, {
    String? legalEntityId,
    String? from,
    String? to,
  }) => _ownerGet(orgId, 'reports/owner-equity', {
    'legalEntityId': legalEntityId,
    'from': from,
    'to': to,
  });

  // ==================== OWNER PHASE 3 FINANCE OPS API ====================

  Future<dynamic> _financeGet(
    String orgId,
    String subPath, [
    Map<String, String?>? query,
  ]) async {
    final qp = <String, String>{};
    query?.forEach((k, v) {
      if (v != null && v.isNotEmpty) qp[k] = v;
    });
    final uri = Uri.parse(
      '$baseUrl/owner/organizations/$orgId/finance/$subPath',
    ).replace(queryParameters: qp.isEmpty ? null : qp);
    final headers = await _headers(authenticated: true);
    return _send(() => _http.get(uri, headers: headers));
  }

  Future<Map<String, dynamic>> _financePost(
    String orgId,
    String subPath, [
    Map<String, dynamic>? body,
  ]) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/owner/organizations/$orgId/finance/$subPath'),
        headers: headers,
        body: body != null ? jsonEncode(body) : null,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> fetchBankAccounts(
    String orgId, {
    String? legalEntityId,
    String? branchId,
  }) async {
    final data = await _financeGet(orgId, 'banking/accounts', {
      'legalEntityId': legalEntityId,
      'branchId': branchId,
    });
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> createCashTransfer(
    String orgId,
    Map<String, dynamic> payload,
  ) => _financePost(orgId, 'banking/transfers', payload);

  Future<Map<String, dynamic>> fetchDebtOverview(
    String orgId, {
    String? legalEntityId,
    String? branchId,
    String? asOf,
  }) async {
    final data = await _financeGet(orgId, 'debt/overview', {
      'legalEntityId': legalEntityId,
      'branchId': branchId,
      'asOf': asOf,
    });
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> fetchProfitTracker(
    String orgId, {
    String? legalEntityId,
    String? branchId,
  }) async {
    final data = await _financeGet(orgId, 'performance/profit-tracker', {
      'legalEntityId': legalEntityId,
      'branchId': branchId,
    });
    return Map<String, dynamic>.from(data as Map);
  }

  Future<List<Map<String, dynamic>>> fetchFinanceCustomers(
    String orgId, {
    String? branchId,
    String? query,
  }) async {
    final data = await _financeGet(orgId, 'customers', {
      'branchId': branchId,
      'q': query,
    });
    return List<Map<String, dynamic>>.from(data as List? ?? const []);
  }

  Future<Map<String, dynamic>> createFinanceCustomer(
    String orgId,
    Map<String, dynamic> payload,
  ) => _financePost(orgId, 'customers', payload);

  Future<List<Map<String, dynamic>>> fetchExpenseCategories(
    String orgId, {
    String? legalEntityId,
  }) async {
    final data = await _financeGet(orgId, 'expenses/categories', {
      'legalEntityId': legalEntityId,
    });
    return List<Map<String, dynamic>>.from(data as List? ?? const []);
  }

  Future<Map<String, dynamic>> fetchFinanceExpenses(
    String orgId, {
    String? legalEntityId,
    String? branchId,
  }) async {
    final data = await _financeGet(orgId, 'expenses', {
      'legalEntityId': legalEntityId,
      'branchId': branchId,
    });
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> createFinanceExpense(
    String orgId,
    Map<String, dynamic> payload,
  ) => _financePost(orgId, 'expenses', payload);

  Future<Map<String, dynamic>> fetchFinanceInvoices(
    String orgId, {
    String? legalEntityId,
    String? branchId,
  }) async {
    final data = await _financeGet(orgId, 'invoices', {
      'legalEntityId': legalEntityId,
      'branchId': branchId,
    });
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> createFinanceInvoice(
    String orgId,
    Map<String, dynamic> payload,
  ) => _financePost(orgId, 'invoices', payload);

  Future<Map<String, dynamic>> generateInvoiceUpiQr(
    String orgId,
    String invoiceId, {
    String? financialAccountId,
  }) => _financePost(orgId, 'invoices/$invoiceId/upi-qr', {
    'financialAccountId': ?financialAccountId,
  });

  Future<Uint8List> downloadInvoicePdfBytes(
    String orgId,
    String invoiceId,
  ) async {
    final headers = await _headers(authenticated: true);
    final res = await _http
        .get(
          Uri.parse(
            '$baseUrl/owner/organizations/$orgId/finance/invoices/$invoiceId/pdf',
          ),
          headers: headers,
        )
        .timeout(const Duration(seconds: 20));
    if (res.statusCode == 401) {
      await onUnauthorized?.call();
      throw UnauthorizedException();
    }
    if (res.statusCode >= 400) {
      throw ApiException(
        res.statusCode,
        _extractError(res, 'PDF download failed'),
      );
    }
    return res.bodyBytes;
  }

  Future<Map<String, dynamic>> recordFinancePayment(
    String orgId,
    Map<String, dynamic> payload,
  ) => _financePost(orgId, 'payments', payload);

  Future<Map<String, dynamic>> uploadFinanceAttachmentBytes(
    String orgId, {
    required Uint8List bytes,
    required String filename,
    String? legalEntityId,
  }) async {
    final uri =
        Uri.parse('$baseUrl/owner/organizations/$orgId/finance/attachments')
            .replace(
              queryParameters: legalEntityId != null && legalEntityId.isNotEmpty
                  ? {'legalEntityId': legalEntityId}
                  : null,
            );
    final req = http.MultipartRequest('POST', uri);
    final authHeaders = await _headers(authenticated: true);
    if (authHeaders['Authorization'] != null) {
      req.headers['Authorization'] = authHeaders['Authorization']!;
    }
    req.files.add(
      http.MultipartFile.fromBytes('file', bytes, filename: filename),
    );
    final streamed = await _http.send(req).timeout(const Duration(seconds: 25));
    final res = await http.Response.fromStream(streamed);
    if (res.statusCode == 401) {
      await onUnauthorized?.call();
      throw UnauthorizedException();
    }
    if (res.statusCode >= 400) {
      throw ApiException(
        res.statusCode,
        _extractError(res, 'Receipt upload failed'),
      );
    }
    return Map<String, dynamic>.from(jsonDecode(res.body) as Map);
  }

  // ==================== OWNER PHASE 4 OPERATIONS API ====================

  Future<dynamic> _orgGet(
    String orgId,
    String subPath, [
    Map<String, String?>? query,
  ]) async {
    final qp = <String, String>{};
    query?.forEach((k, v) {
      if (v != null && v.isNotEmpty) qp[k] = v;
    });
    final uri = Uri.parse('$baseUrl/owner/organizations/$orgId/$subPath')
        .replace(queryParameters: qp.isEmpty ? null : qp);
    final headers = await _headers(authenticated: true);
    return _send(() => _http.get(uri, headers: headers));
  }

  Future<Map<String, dynamic>> _orgPost(
    String orgId,
    String subPath, [
    Map<String, dynamic>? body,
  ]) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/owner/organizations/$orgId/$subPath'),
        headers: headers,
        body: body != null ? jsonEncode(body) : null,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> fetchAttendanceOverview(
    String orgId, {
    String? branchId,
  }) async {
    final data = await _orgGet(orgId, 'attendance', {'branchId': branchId});
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> checkInMemberByQr(
    String orgId, {
    required String branchId,
    required String qrPayload,
  }) => _orgPost(orgId, 'attendance/check-in/qr', {
    'branchId': branchId,
    'qrPayload': qrPayload,
  });

  Future<Map<String, dynamic>> checkInMemberManual(
    String orgId, {
    required String branchId,
    required String customerId,
    String? overrideReason,
  }) => _orgPost(orgId, 'attendance/check-in/manual', {
    'branchId': branchId,
    'customerId': customerId,
    if (overrideReason != null && overrideReason.isNotEmpty)
      'overrideReason': overrideReason,
  });

  Future<Map<String, dynamic>> checkOutMember(String orgId, String checkinId) =>
      _orgPost(orgId, 'attendance/$checkinId/checkout', {});

  Future<List<Map<String, dynamic>>> fetchMembershipContracts(
    String orgId, {
    String? legalEntityId,
    String? branchId,
  }) async {
    final data = await _financeGet(orgId, 'membership-contracts', {
      'legalEntityId': legalEntityId,
      'branchId': branchId,
    });
    if (data is List) return List<Map<String, dynamic>>.from(data);
    if (data is Map && data['contracts'] is List) {
      return List<Map<String, dynamic>>.from(data['contracts'] as List);
    }
    return const [];
  }

  Future<Map<String, dynamic>> fetchContractLifecycleDetail(
    String orgId,
    String contractId,
  ) async {
    final data = await _orgGet(orgId, 'membership-contracts/$contractId');
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> renewContract(
    String orgId,
    String contractId,
    Map<String, dynamic> payload,
  ) => _orgPost(orgId, 'membership-contracts/$contractId/renew', payload);

  Future<Map<String, dynamic>> freezeContract(
    String orgId,
    String contractId,
    Map<String, dynamic> payload,
  ) => _orgPost(orgId, 'membership-contracts/$contractId/freeze', payload);

  Future<Map<String, dynamic>> unfreezeContract(
    String orgId,
    String contractId,
    String actualEndDate,
  ) => _orgPost(orgId, 'membership-contracts/$contractId/unfreeze', {
    'actualEndDate': actualEndDate,
  });

  Future<Map<String, dynamic>> approveFreezeRequest(
    String orgId,
    String freezeId,
  ) => _orgPost(orgId, 'membership-freezes/$freezeId/approve', {});

  Future<Map<String, dynamic>> mintCustomerInvitation(
    String orgId,
    String customerId,
  ) => _orgPost(orgId, 'customers/$customerId/invitations', {
    'expiresInHours': 72,
  });

  Future<Map<String, dynamic>> fetchPtSchedule(
    String orgId, {
    String? branchId,
  }) async {
    final data = await _orgGet(orgId, 'pt/schedule', {'branchId': branchId});
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> fetchPtTrainers(
    String orgId, {
    String? branchId,
  }) async {
    final data = await _orgGet(orgId, 'pt/trainers', {'branchId': branchId});
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> bookPtAppointment(
    String orgId,
    Map<String, dynamic> payload,
  ) => _orgPost(orgId, 'pt/appointments', payload);

  Future<Map<String, dynamic>> completePtAppointment(
    String orgId,
    String appointmentId, {
    String outcome = 'COMPLETED',
    bool chargeNoShow = false,
  }) => _orgPost(orgId, 'pt/appointments/$appointmentId/complete', {
    'outcome': outcome,
    'chargeNoShow': chargeNoShow,
  });

  // ==================== MEMBER PORTAL API (SELF-SCOPED) ====================

  Future<Map<String, dynamic>> fetchNextMemberAppointment() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(
      Uri.parse('$baseUrl/member/subscriptions/appointments/next'),
      headers: headers,
    ));
    return _asMap(data);
  }

  /// Member-side response to a trainer-booked PT appointment.
  /// [action] is 'CONFIRM' or 'CANCEL'; [reason] is recorded on cancel.
  Future<Map<String, dynamic>> respondToMemberAppointment(
    String appointmentId,
    String action, {
    String? reason,
  }) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.patch(
        Uri.parse(
          '$baseUrl/member/subscriptions/appointments/$appointmentId/respond',
        ),
        headers: headers,
        body: jsonEncode({
          'action': action,
          if (reason != null && reason.trim().isNotEmpty)
            'reason': reason.trim(),
        }),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> fetchMemberPortalOverview() async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.get(
        Uri.parse('$baseUrl/member/subscriptions/overview'),
        headers: headers,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> fetchMemberDigitalCard({
    String? organizationId,
  }) async {
    final uri = Uri.parse('$baseUrl/member/subscriptions/card').replace(
      queryParameters: organizationId != null && organizationId.isNotEmpty
          ? {'organizationId': organizationId}
          : null,
    );
    final headers = await _headers(authenticated: true);
    final data = await _send(() => _http.get(uri, headers: headers));
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> acceptMemberPortalInvite(String token) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/member/subscriptions/accept-invite'),
        headers: headers,
        body: jsonEncode({'token': token}),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> requestMemberFreeze(
    String contractId,
    Map<String, dynamic> payload,
  ) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/member/subscriptions/$contractId/request-freeze'),
        headers: headers,
        body: jsonEncode(payload),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> requestMemberRenewal(String contractId) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.post(
        Uri.parse('$baseUrl/member/subscriptions/$contractId/request-renewal'),
        headers: headers,
        body: jsonEncode({}),
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Uint8List> downloadMemberInvoicePdfBytes(String invoiceId) async {
    final headers = await _headers(authenticated: true);
    final res = await _http
        .get(
          Uri.parse('$baseUrl/member/subscriptions/invoices/$invoiceId/pdf'),
          headers: headers,
        )
        .timeout(const Duration(seconds: 20));
    if (res.statusCode == 401) {
      await onUnauthorized?.call();
      throw UnauthorizedException();
    }
    if (res.statusCode >= 400) {
      throw ApiException(
        res.statusCode,
        _extractError(res, 'Invoice PDF failed'),
      );
    }
    return res.bodyBytes;
  }

  Future<Uint8List> downloadMemberReceiptPdfBytes(String paymentId) async {
    final headers = await _headers(authenticated: true);
    final res = await _http
        .get(
          Uri.parse(
            '$baseUrl/member/subscriptions/payments/$paymentId/receipt.pdf',
          ),
          headers: headers,
        )
        .timeout(const Duration(seconds: 20));
    if (res.statusCode == 401) {
      await onUnauthorized?.call();
      throw UnauthorizedException();
    }
    if (res.statusCode >= 400) {
      throw ApiException(
        res.statusCode,
        _extractError(res, 'Receipt PDF failed'),
      );
    }
    return res.bodyBytes;
  }

  // ==================== OWNER PHASE 5 CRM API ====================

  Future<Map<String, dynamic>> _orgPatch(
    String orgId,
    String subPath, [
    Map<String, dynamic>? body,
  ]) async {
    final headers = await _headers(authenticated: true);
    final data = await _send(
      () => _http.patch(
        Uri.parse('$baseUrl/owner/organizations/$orgId/$subPath'),
        headers: headers,
        body: body != null ? jsonEncode(body) : null,
      ),
    );
    return Map<String, dynamic>.from(data as Map);
  }

  Map<String, dynamic> _asMap(dynamic data) =>
      data is Map ? Map<String, dynamic>.from(data) : <String, dynamic>{};

  List<Map<String, dynamic>> _asList(dynamic data) => data is List
      ? data.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
      : <Map<String, dynamic>>[];

  Future<Map<String, dynamic>> fetchCrmBoard(
    String orgId, {
    String? branchId,
    String? pipelineId,
    String? search,
  }) async {
    final data = await _orgGet(orgId, 'crm/board', {
      'branchId': branchId,
      'pipelineId': pipelineId,
      'search': search,
    });
    return _asMap(data);
  }

  Future<Map<String, dynamic>> fetchCrmLeads(
    String orgId, {
    String? branchId,
    String? search,
  }) async {
    final data = await _orgGet(orgId, 'crm/leads', {
      'branchId': branchId,
      'search': search,
    });
    return _asMap(data);
  }

  Future<Map<String, dynamic>> createCrmLead(
    String orgId,
    Map<String, dynamic> payload,
  ) => _orgPost(orgId, 'crm/leads', payload);

  Future<Map<String, dynamic>> fetchCrmLeadDetail(
    String orgId,
    String leadId,
  ) async {
    final data = await _orgGet(orgId, 'crm/leads/$leadId');
    return _asMap(data);
  }

  Future<Map<String, dynamic>> moveCrmLeadStage(
    String orgId,
    String leadId, {
    required String toStageId,
    int? expectedVersion,
    String? reason,
  }) => _orgPost(orgId, 'crm/leads/$leadId/move-stage', {
    'toStageId': toStageId,
    'expectedVersion': ?expectedVersion,
    if (reason != null && reason.isNotEmpty) 'reason': reason,
  });

  Future<List<Map<String, dynamic>>> fetchMembershipPlans(
    String orgId, {
    String? legalEntityId,
  }) async {
    final data = await _financeGet(orgId, 'membership-plans', {
      'legalEntityId': legalEntityId,
    });
    if (data is List) return List<Map<String, dynamic>>.from(data);
    return const [];
  }

  Future<Map<String, dynamic>> addCrmActivity(
    String orgId,
    Map<String, dynamic> payload,
  ) => _orgPost(orgId, 'crm/activities', payload);

  Future<Map<String, dynamic>> fetchCrmTasks(
    String orgId, {
    String? branchId,
    String? queue,
  }) async {
    final data = await _orgGet(orgId, 'crm/tasks', {
      'branchId': branchId,
      'queue': queue,
    });
    return _asMap(data);
  }

  Future<Map<String, dynamic>> createCrmTask(
    String orgId,
    Map<String, dynamic> payload,
  ) => _orgPost(orgId, 'crm/tasks', payload);

  Future<Map<String, dynamic>> completeCrmTask(
    String orgId,
    String taskId, {
    String? completionNotes,
  }) => _orgPatch(orgId, 'crm/tasks/$taskId', {
    'status': 'COMPLETED',
    'completionNotes': ?completionNotes,
  });

  Future<Map<String, dynamic>> fetchCrmTrials(
    String orgId, {
    String? branchId,
  }) async {
    final data = await _orgGet(orgId, 'crm/trials', {'branchId': branchId});
    return _asMap(data);
  }

  Future<Map<String, dynamic>> bookCrmTrial(
    String orgId,
    Map<String, dynamic> payload,
  ) => _orgPost(orgId, 'crm/trials', payload);

  Future<Map<String, dynamic>> updateCrmTrialStatus(
    String orgId,
    String trialId, {
    required String status,
    String? notes,
  }) => _orgPatch(orgId, 'crm/trials/$trialId/status', {
    'status': status,
    if (notes != null && notes.isNotEmpty) 'notes': notes,
  });

  Future<Map<String, dynamic>> fetchCrmQuotations(
    String orgId, {
    String? branchId,
  }) async {
    final data = await _orgGet(orgId, 'crm/quotations', {'branchId': branchId});
    return _asMap(data);
  }

  Future<Map<String, dynamic>> convertCrmLead(
    String orgId,
    String leadId,
    Map<String, dynamic> payload,
  ) => _orgPost(orgId, 'crm/leads/$leadId/convert', payload);

  Future<Map<String, dynamic>> simulateCrmInbound(
    String orgId,
    Map<String, dynamic> payload,
  ) => _orgPost(orgId, 'crm/comms/simulate-inbound', payload);

  Future<Map<String, dynamic>> fetchCrmReports(
    String orgId, {
    String? branchId,
  }) async {
    final data = await _orgGet(orgId, 'crm/reports/summary', {
      'branchId': branchId,
    });
    return _asMap(data);
  }

  // ==================== OWNER PHASE 6 COMMUNICATION & OPENWA API ====================

  Future<Map<String, dynamic>> fetchCommChannels(String orgId) async {
    final data = await _orgGet(orgId, 'communication/channels');
    return _asMap(data);
  }

  Future<Map<String, dynamic>> setCommEmergencyPause(
    String orgId, {
    required bool paused,
    String? reason,
  }) => _orgPost(orgId, 'communication/emergency-pause', {
    'paused': paused,
    if (reason != null && reason.isNotEmpty) 'reason': reason,
  });

  Future<Map<String, dynamic>> fetchCommConversations(
    String orgId, {
    String? view,
    String? status,
    String? branchId,
    String? search,
  }) async {
    final data = await _orgGet(orgId, 'communication/conversations', {
      'view': view,
      'status': status,
      'branchId': branchId,
      'search': search,
    });
    return _asMap(data);
  }

  Future<Map<String, dynamic>> fetchCommConversationDetail(
    String orgId,
    String conversationId,
  ) async {
    final data = await _orgGet(
      orgId,
      'communication/conversations/$conversationId',
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> simulateCommInbound(
    String orgId,
    Map<String, dynamic> payload,
  ) => _orgPost(orgId, 'communication/conversations/simulate-inbound', payload);

  Future<Map<String, dynamic>> sendCommMessage(
    String orgId,
    String conversationId,
    Map<String, dynamic> payload,
  ) => _orgPost(
    orgId,
    'communication/conversations/$conversationId/messages',
    payload,
  );

  Future<Map<String, dynamic>> updateCommConversation(
    String orgId,
    String conversationId,
    Map<String, dynamic> payload,
  ) => _orgPatch(orgId, 'communication/conversations/$conversationId', payload);

  Future<Map<String, dynamic>> processCommQueue(
    String orgId, {
    int limit = 20,
  }) => _orgPost(orgId, 'communication/queue/process', {'limit': limit});

  Future<Map<String, dynamic>> fetchCommTemplates(String orgId) async {
    final data = await _orgGet(orgId, 'communication/templates');
    return _asMap(data);
  }

  Future<Map<String, dynamic>> sendDocumentToWhatsapp(
    String orgId,
    Map<String, dynamic> payload,
  ) => _orgPost(orgId, 'communication/documents/send', payload);

  Future<Map<String, dynamic>> fetchCommQueue(
    String orgId, {
    String? branchId,
  }) async {
    final data = await _orgGet(orgId, 'communication/queue', {
      'branchId': branchId,
    });
    return _asMap(data);
  }

  // ── Trainer Command Center & Client Check-ins ───────────────────────────────

  Future<Map<String, dynamic>> fetchTrainerDashboard() async {
    final data = await _send(
      () async => _http.get(
        Uri.parse('$baseUrl/space/trainer/dashboard'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asMap(data);
  }

  Future<List<Map<String, dynamic>>> fetchTrainerRoster() async {
    final data = await _send(
      () async => _http.get(
        Uri.parse('$baseUrl/space/trainer/roster'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asList(data);
  }

  Future<Map<String, dynamic>> fetchTrainerClientOverview(
    String clientId,
  ) async {
    final data = await _send(
      () async => _http.get(
        Uri.parse('$baseUrl/space/trainer/clients/$clientId/overview'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> fetchTrainerClientInsights(
    String clientId,
  ) async {
    final data = await _send(
      () async => _http.get(
        Uri.parse('$baseUrl/intelligence/trainer/clients/$clientId/insights'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> createTrainerProgram({
    required String clientId,
    required String name,
    required String splitType,
    List<String>? scheduledWeekdays,
    String? notes,
    required List<Map<String, dynamic>> exercises,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/trainer/programs'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'clientId': clientId,
          'name': name,
          'splitType': splitType,
          'scheduledWeekdays': ?scheduledWeekdays,
          if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
          'exercises': exercises,
        }),
      ),
    );
    return _asMap(data);
  }

  Future<List<Map<String, dynamic>>> fetchTrainerProgramTemplates() async {
    final data = await _send(
      () async => _http.get(
        Uri.parse('$baseUrl/space/trainer/program-templates'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asList(data);
  }

  Future<Map<String, dynamic>> createTrainerProgramTemplate({
    required String name,
    required String splitType,
    List<String>? scheduledWeekdays,
    String? notes,
    required List<Map<String, dynamic>> exercises,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/trainer/program-templates'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'name': name,
          'splitType': splitType,
          'scheduledWeekdays': ?scheduledWeekdays,
          if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
          'exercises': exercises,
        }),
      ),
    );
    return _asMap(data);
  }

  Future<void> deleteTrainerProgramTemplate(String id) async {
    await _send(
      () async => _http.delete(
        Uri.parse('$baseUrl/space/trainer/program-templates/$id'),
        headers: await _headers(authenticated: true),
      ),
    );
  }

  Future<Map<String, dynamic>> draftTrainerProgramWithCopilot({
    required String clientId,
    required String goal,
    required int daysPerWeek,
    String? equipmentAvailable,
    String? injuryOrLimitationNotes,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/intelligence/trainer/program-draft'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'clientId': clientId,
          'goal': goal,
          'daysPerWeek': daysPerWeek,
          if (equipmentAvailable != null &&
              equipmentAvailable.trim().isNotEmpty)
            'equipmentAvailable': equipmentAvailable.trim(),
          if (injuryOrLimitationNotes != null &&
              injuryOrLimitationNotes.trim().isNotEmpty)
            'injuryOrLimitationNotes': injuryOrLimitationNotes.trim(),
        }),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> assignTrainerNutritionTargets({
    required String clientId,
    required int dailyCalories,
    required int proteinGrams,
    required int carbsGrams,
    required int fatsGrams,
    int? waterMl,
    String? coachingNote,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/trainer/nutrition-targets'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'clientId': clientId,
          'dailyCalories': dailyCalories,
          'proteinGrams': proteinGrams,
          'carbsGrams': carbsGrams,
          'fatsGrams': fatsGrams,
          'waterMl': ?waterMl,
          if (coachingNote != null && coachingNote.trim().isNotEmpty)
            'coachingNote': coachingNote.trim(),
        }),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> assignTrainerClientDietPlan({
    required String clientId,
    required String dietPlanId,
    String? coachingNote,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/trainer/diet-plans'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'clientId': clientId,
          'dietPlanId': dietPlanId,
          if (coachingNote != null && coachingNote.trim().isNotEmpty)
            'coachingNote': coachingNote.trim(),
        }),
      ),
    );
    return _asMap(data);
  }

  Future<List<Map<String, dynamic>>> fetchTrainerClientNotes(
    String clientId,
  ) async {
    final data = await _send(
      () async => _http.get(
        Uri.parse('$baseUrl/space/trainer/clients/$clientId/notes'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asList(data);
  }

  Future<Map<String, dynamic>> createTrainerClientNote(
    String clientId, {
    String? title,
    required String body,
    String category = 'COACHING',
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/trainer/clients/$clientId/notes'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          if (title != null && title.trim().isNotEmpty) 'title': title.trim(),
          'body': body.trim(),
          'category': category,
        }),
      ),
    );
    return _asMap(data);
  }

  Future<void> deleteTrainerClientNote(String clientId, String noteId) async {
    await _send(
      () async => _http.delete(
        Uri.parse('$baseUrl/space/trainer/clients/$clientId/notes/$noteId'),
        headers: await _headers(authenticated: true),
      ),
    );
  }

  Future<List<Map<String, dynamic>>> fetchTrainerCheckIns({
    String? clientId,
    String? status,
  }) async {
    final uri = Uri.parse('$baseUrl/space/trainer/check-ins').replace(
      queryParameters: {
        if (clientId != null && clientId.isNotEmpty) 'clientId': clientId,
        if (status != null && status.isNotEmpty) 'status': status,
      },
    );
    final data = await _send(
      () async => _http.get(uri, headers: await _headers(authenticated: true)),
    );
    return _asList(data);
  }

  Future<Map<String, dynamic>> reviewTrainerCheckIn(
    String checkInId, {
    required String feedback,
  }) async {
    final data = await _send(
      () async => _http.patch(
        Uri.parse('$baseUrl/space/trainer/check-ins/$checkInId/review'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({'feedback': feedback.trim()}),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> submitMemberCheckIn({
    String? trainerId,
    String? gymId,
    String? weekStartDate,
    double? weightKg,
    int? adherenceScore,
    int? energyScore,
    double? sleepHours,
    String? notes,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/member/check-ins'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'trainerId': ?trainerId,
          'gymId': ?gymId,
          'weekStartDate': ?weekStartDate,
          'weightKg': ?weightKg,
          'adherenceScore': ?adherenceScore,
          'energyScore': ?energyScore,
          'sleepHours': ?sleepHours,
          if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
        }),
      ),
    );
    return _asMap(data);
  }

  Future<List<Map<String, dynamic>>> fetchMemberCheckIns() async {
    final data = await _send(
      () async => _http.get(
        Uri.parse('$baseUrl/space/member/check-ins'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asList(data);
  }

  Future<List<Map<String, dynamic>>> fetchTrainerAppointments() async {
    final data = await _send(
      () async => _http.get(
        Uri.parse('$baseUrl/space/trainer/appointments'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asList(data);
  }

  Future<Map<String, dynamic>> bookTrainerAppointment({
    String? clientId,
    String? customerId,
    String? organizationId,
    String? branchId,
    String? packageContractId,
    required DateTime scheduledStartAt,
    required DateTime scheduledEndAt,
    String? notes,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/trainer/appointments'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'clientId': ?clientId,
          'customerId': ?customerId,
          'organizationId': ?organizationId,
          'branchId': ?branchId,
          'packageContractId': ?packageContractId,
          'scheduledStartAt': scheduledStartAt.toUtc().toIso8601String(),
          'scheduledEndAt': scheduledEndAt.toUtc().toIso8601String(),
          if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
        }),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> updateTrainerAppointmentStatus(
    String appointmentId, {
    required String status,
    String? reason,
  }) async {
    final data = await _send(
      () async => _http.patch(
        Uri.parse('$baseUrl/space/trainer/appointments/$appointmentId/status'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'status': status,
          if (reason != null && reason.trim().isNotEmpty)
            'reason': reason.trim(),
        }),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> fetchTrainerProfile() async {
    final data = await _send(
      () async => _http.get(
        Uri.parse('$baseUrl/space/trainer/profile'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> updateTrainerProfile({
    String? bio,
    int? experienceYears,
    List<String>? qualifications,
    List<String>? specializations,
    List<String>? languages,
    String? availabilityJson,
  }) async {
    final data = await _send(
      () async => _http.put(
        Uri.parse('$baseUrl/space/trainer/profile'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'bio': ?bio,
          'experienceYears': ?experienceYears,
          'qualifications': ?qualifications,
          'specializations': ?specializations,
          'languages': ?languages,
          'availabilityJson': ?availabilityJson,
        }),
      ),
    );
    return _asMap(data);
  }

  // ── FORGE Connect (/space Messaging & Attachments) ──────────────────────────

  Future<List<Map<String, dynamic>>> fetchMemberCoaches() async {
    final data = await _send(
      () async => _http.get(
        Uri.parse('$baseUrl/space/member/coaches'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asList(data);
  }

  Future<List<Map<String, dynamic>>> fetchSpaceMessages({
    required String peerId,
    String? gymId,
    String? before,
    String? since,
    String? search,
    int? limit,
  }) async {
    final uri = Uri.parse('$baseUrl/space/messages').replace(
      queryParameters: {
        'peerId': peerId,
        if (gymId != null && gymId.isNotEmpty) 'gymId': gymId,
        if (before != null && before.isNotEmpty) 'before': before,
        if (since != null && since.isNotEmpty) 'since': since,
        if (search != null && search.isNotEmpty) 'search': search,
        if (limit != null) 'limit': '$limit',
      },
    );
    final data = await _send(
      () async => _http.get(uri, headers: await _headers(authenticated: true)),
    );
    return _asList(data);
  }

  Future<Map<String, dynamic>> fetchSpaceUnreadCount() async {
    final data = await _send(
      () async => _http.get(
        Uri.parse('$baseUrl/space/unread-count'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> shareFoodSummary({
    required String receiverId,
    String? gymId,
    String? loggedDate,
    String? note,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/share-food-summary'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'receiverId': receiverId,
          'gymId': ?gymId,
          'loggedDate': ?loggedDate,
          if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
        }),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> sendSpaceMessage({
    required String receiverId,
    String? gymId,
    String type = 'TEXT',
    required String body,
    String? metadataJson,
    String? replyToMessageId,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/messages'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'receiverId': receiverId,
          if (gymId != null && gymId.isNotEmpty) 'gymId': gymId,
          'type': type,
          'body': body,
          'metadataJson': ?metadataJson,
          'replyToMessageId': ?replyToMessageId,
        }),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> markSpaceMessageRead(String messageId) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/messages/$messageId/read'),
        headers: await _headers(authenticated: true),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> reactSpaceMessage(
    String messageId,
    String emoji,
  ) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/messages/$messageId/react'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({'emoji': emoji}),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> uploadSpaceAttachment({
    required String receiverId,
    String? gymId,
    required String kind,
    required String filename,
    required String mimeType,
    required String contentBase64,
    String? caption,
    int? durationSec,
    String? replyToMessageId,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/attachments'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'receiverId': receiverId,
          if (gymId != null && gymId.isNotEmpty) 'gymId': gymId,
          'kind': kind,
          'filename': filename,
          'mimeType': mimeType,
          'contentBase64': contentBase64,
          if (caption != null && caption.trim().isNotEmpty)
            'caption': caption.trim(),
          'durationSec': ?durationSec,
          'replyToMessageId': ?replyToMessageId,
        }),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> shareMealWithClient({
    required String clientId,
    required String mealPresetId,
    String? gymId,
    String? coachingNote,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/trainer/share-meal'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'clientId': clientId,
          'mealPresetId': mealPresetId,
          if (gymId != null && gymId.isNotEmpty) 'gymId': gymId,
          if (coachingNote != null && coachingNote.trim().isNotEmpty)
            'coachingNote': coachingNote.trim(),
        }),
      ),
    );
    return _asMap(data);
  }

  Future<Map<String, dynamic>> shareRecipeWithClient({
    required String clientId,
    required String recipeId,
    String? gymId,
    String? coachingNote,
  }) async {
    final data = await _send(
      () async => _http.post(
        Uri.parse('$baseUrl/space/trainer/share-recipe'),
        headers: await _headers(authenticated: true),
        body: jsonEncode({
          'clientId': clientId,
          'recipeId': recipeId,
          if (gymId != null && gymId.isNotEmpty) 'gymId': gymId,
          if (coachingNote != null && coachingNote.trim().isNotEmpty)
            'coachingNote': coachingNote.trim(),
        }),
      ),
    );
    return _asMap(data);
  }

  Future<Uint8List> downloadSpaceAttachmentBytes(
    String downloadPathOrId,
  ) async {
    final headers = await _headers(authenticated: true);
    final raw = downloadPathOrId.trim();
    final apiOriginUri = Uri.parse(baseUrl);
    final Uri uri;
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      uri = Uri.parse(raw);
      final sameOrigin =
          uri.scheme == apiOriginUri.scheme &&
          uri.host == apiOriginUri.host &&
          uri.port == apiOriginUri.port;
      if (!sameOrigin) {
        throw ApiException(
          400,
          'Refused attachment download from external origin.',
        );
      }
    } else if (raw.startsWith('/')) {
      uri = apiOriginUri.resolve(raw);
    } else {
      uri = Uri.parse('$baseUrl/space/attachments/$raw');
    }
    const localHosts = {'localhost', '127.0.0.1', '::1', '10.0.2.2'};
    final isLocalDebug =
        kDebugMode && uri.scheme == 'http' && localHosts.contains(uri.host);
    if (uri.scheme != 'https' && !isLocalDebug) {
      throw ApiException(
        0,
        'A secure connection is required to download attachments.',
      );
    }
    final req = http.Request('GET', uri)
      ..headers.addAll(headers)
      ..followRedirects = false;
    final res = await http.Response.fromStream(
      await _http.send(req).timeout(const Duration(seconds: 20)),
    );
    if (res.statusCode >= 300 && res.statusCode < 400) {
      throw ApiException(
        0,
        'Unexpected redirect blocked for attachment safety.',
      );
    }
    if (res.statusCode == 401) {
      await onUnauthorized?.call();
      throw UnauthorizedException();
    }
    if (res.statusCode >= 400) {
      throw ApiException(
        res.statusCode,
        _extractError(res, 'Could not download attachment'),
      );
    }
    return res.bodyBytes;
  }
}
