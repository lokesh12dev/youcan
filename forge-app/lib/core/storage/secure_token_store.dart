import 'dart:convert';
import 'dart:math';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

abstract class KeyValueSecretDriver {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

class FlutterSecureStorageDriver implements KeyValueSecretDriver {
  FlutterSecureStorageDriver([FlutterSecureStorage? storage])
      : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: key, value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}

class InMemorySecretDriver implements KeyValueSecretDriver {
  final Map<String, String> _data = {};

  @override
  Future<String?> read(String key) async => _data[key];

  @override
  Future<void> write(String key, String value) async => _data[key] = value;

  @override
  Future<void> delete(String key) async => _data.remove(key);
}

class SecureTokenStore {
  SecureTokenStore([KeyValueSecretDriver? driver])
      : _driver = driver ?? FlutterSecureStorageDriver();

  static const _tokenKey = 'forge_jwt_access_token';
  static const _vaultAesKey = 'forge_vault_aes_key_v1';

  final KeyValueSecretDriver _driver;

  Future<void> saveAccessToken(String token) async {
    await _driver.write(_tokenKey, token);
  }

  Future<String?> readAccessToken() async {
    return _driver.read(_tokenKey);
  }

  Future<void> clearAccessToken() async {
    await _driver.delete(_tokenKey);
  }

  /// Returns a persisted 256-bit (32-byte) AES key for encrypting local Hive boxes.
  Future<List<int>> getOrCreateVaultKey() async {
    final encoded = await _driver.read(_vaultAesKey);
    if (encoded != null && encoded.isNotEmpty) {
      final bytes = base64Url.decode(encoded);
      if (bytes.length == 32) {
        return bytes;
      }
    }

    final rng = Random.secure();
    final key = List<int>.generate(32, (_) => rng.nextInt(256));
    await _driver.write(_vaultAesKey, base64UrlEncode(key));
    return key;
  }
}
