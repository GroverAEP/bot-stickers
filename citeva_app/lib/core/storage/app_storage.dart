import 'package:flutter/material.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

class AppStorage {
  AppStorage({
    required this._prefs,
    FlutterSecureStorage? secureStorage,
  }) : _secureStorage = secureStorage ?? const FlutterSecureStorage();

  final SharedPreferences _prefs;
  final FlutterSecureStorage _secureStorage;

  static const String _keyBaseUrl = 'citeva_base_url';
  static const String _keyToken = 'citeva_api_token';
  static const String _keyDemoMode = 'citeva_demo_mode';
  static const String _keyConfigured = 'citeva_configured';
  static const String _keyThemeMode = 'citeva_theme_mode';
  static const String _keyFavorites = 'citeva_favorite_commands';
  static const String _keyLocale = 'citeva_locale';
  static const String _keyTermuxFolder = 'citeva_termux_folder';
  static const String _keyTermuxRepo = 'citeva_termux_repo';

  String? _memoryTokenFallback;

  static String? _safeDotEnv(String key) {
    if (!dotenv.isInitialized) return null;
    return dotenv.maybeGet(key);
  }

  static String get envDefaultUrl {
    const fromDefine = String.fromEnvironment('CITEVA_API_URL');
    if (fromDefine.isNotEmpty) return fromDefine;
    final fromEnv = _safeDotEnv('CITEVA_API_URL');
    if (fromEnv != null && fromEnv.trim().isNotEmpty) return fromEnv.trim();
    return 'http://127.0.0.1:3000';
  }

  static String get envDefaultToken {
    const fromDefine = String.fromEnvironment('CITEVA_API_TOKEN');
    if (fromDefine.isNotEmpty) return fromDefine;
    return _safeDotEnv('CITEVA_API_TOKEN')?.trim() ?? '';
  }

  static bool get envDefaultDemoMode {
    const fromDefine = String.fromEnvironment('CITEVA_DEMO_MODE');
    if (fromDefine.isNotEmpty) return fromDefine.toLowerCase() == 'true';
    final fromEnv = _safeDotEnv('CITEVA_DEMO_MODE')?.trim().toLowerCase();
    return fromEnv == 'true';
  }

  String getBaseUrl() {
    final stored = _prefs.getString(_keyBaseUrl);
    if (stored != null && stored.trim().isNotEmpty) return stored.trim();
    return envDefaultUrl;
  }

  Future<void> setBaseUrl(String url) async {
    await _prefs.setString(_keyBaseUrl, normalizeBaseUrl(url));
  }

  static String normalizeBaseUrl(String url) {
    var clean = url.trim();
    while (clean.endsWith('/')) {
      clean = clean.substring(0, clean.length - 1);
    }
    return clean;
  }

  Future<String> getToken() async {
    try {
      final token = await _secureStorage.read(key: _keyToken);
      if (token != null) return token;
    } catch (_) {
      if (_memoryTokenFallback != null) return _memoryTokenFallback!;
    }
    return envDefaultToken;
  }

  Future<void> setToken(String token) async {
    final clean = token.trim();
    _memoryTokenFallback = clean;
    try {
      if (clean.isEmpty) {
        await _secureStorage.delete(key: _keyToken);
      } else {
        await _secureStorage.write(key: _keyToken, value: clean);
      }
    } catch (_) {
      // Fallback en memoria si el entorno no dispone de keyring (ej. tests/CI).
    }
  }

  bool getDemoMode() {
    return _prefs.getBool(_keyDemoMode) ?? envDefaultDemoMode;
  }

  Future<void> setDemoMode(bool value) async {
    await _prefs.setBool(_keyDemoMode, value);
  }

  bool isConfigured() {
    return _prefs.getBool(_keyConfigured) ?? false;
  }

  Future<void> setConfigured(bool value) async {
    await _prefs.setBool(_keyConfigured, value);
  }

  ThemeMode getThemeMode() {
    final value = _prefs.getString(_keyThemeMode);
    if (value == 'light') return ThemeMode.light;
    if (value == 'system') return ThemeMode.system;
    return ThemeMode.dark;
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    await _prefs.setString(_keyThemeMode, mode.name);
  }

  List<String> getFavoriteCommands() {
    return _prefs.getStringList(_keyFavorites) ??
        const ['s', 'mix', 'cortar', 'voz', 'video', 'audio', 'help'];
  }

  Future<void> setFavoriteCommands(List<String> commands) async {
    await _prefs.setStringList(_keyFavorites, commands);
  }

  String getLocaleCode() {
    return _prefs.getString(_keyLocale) ?? 'es';
  }

  Future<void> setLocaleCode(String code) async {
    await _prefs.setString(_keyLocale, code);
  }

  String getTermuxFolder() {
    return _prefs.getString(_keyTermuxFolder) ?? 'bot-stickers';
  }

  Future<void> setTermuxFolder(String folder) async {
    await _prefs.setString(_keyTermuxFolder, folder.trim());
  }

  String getTermuxRepo() {
    return _prefs.getString(_keyTermuxRepo) ??
        'https://github.com/GroverAEP/bot-stickers.git';
  }

  Future<void> setTermuxRepo(String repo) async {
    await _prefs.setString(_keyTermuxRepo, repo.trim());
  }
}
