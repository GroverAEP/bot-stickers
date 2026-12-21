import 'dart:convert';
import 'dart:io' show Platform;

import 'package:flutter/material.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../shared/models/chat_info.dart';
import '../../shared/models/github_user.dart';
import '../license/license_service.dart';

class AppStorage {
  AppStorage({required this._prefs, FlutterSecureStorage? secureStorage})
    : _secureStorage = secureStorage ?? const FlutterSecureStorage(),
      _usarSecureStorage = secureStorage != null || !Platform.isLinux;

  final SharedPreferences _prefs;
  final FlutterSecureStorage _secureStorage;

  // En Linux sin keyring (libsecret) FlutterSecureStorage imprime errores de
  // GLib en cada lectura. Usamos SharedPreferences como respaldo y cacheamos
  // el token para no consultar el almacenamiento en cada petición HTTP.
  final bool _usarSecureStorage;

  static const String _keyBaseUrl = 'citeva_base_url';
  static const String _keyToken = 'citeva_api_token';
  static const String _keyDemoMode = 'citeva_demo_mode';
  static const String _keyConfigured = 'citeva_configured';
  static const String _keyThemeMode = 'citeva_theme_mode';
  static const String _keyFavorites = 'citeva_favorite_commands';
  static const String _keyLocale = 'citeva_locale';
  static const String _keyTermuxFolder = 'citeva_termux_folder';
  static const String _keyTermuxRepo = 'citeva_termux_repo';
  static const String _keyPendingInitialInstall =
      'citeva_pending_initial_install';
  static const String _keyBotPort = 'citeva_bot_port';
  static const String _keyEnableOllama = 'citeva_enable_ollama';
  static const String _keyEnableHf = 'citeva_enable_hf';
  static const String _keyEnablePlaywright = 'citeva_enable_playwright';
  static const String _keyEnableChangeVoice = 'citeva_enable_changevoice';
  static const String _keyGithubToken = 'citeva_github_token';
  static const String _keyGithubUser = 'citeva_github_user';
  static const String _keyCachedChats = 'citeva_cached_chats_v2';
  static const String _keyPageSize = 'citeva_page_size';
  static const String _keyOnboardingSeen = 'citeva_onboarding_seen';
  static const String _keyLicenseKey = 'citeva_license_key';

  static const String _keyTokenPrefs = 'citeva_api_token_linux';
  static const String _keyGithubTokenPrefs = 'citeva_github_token_linux';

  String? _memoryTokenFallback;
  String? _memoryGithubTokenFallback;
  String? _cachedToken;
  String? _cachedGithubToken;
  bool _tokenLoaded = false;
  bool _githubTokenLoaded = false;
  Future<String>? _tokenLoadFuture;
  Future<String>? _githubTokenLoadFuture;

  static String get envGitHubClientId {
    const fromDefine = String.fromEnvironment('GITHUB_CLIENT_ID');
    if (fromDefine.isNotEmpty) return fromDefine;
    return _safeDotEnv('GITHUB_CLIENT_ID')?.trim() ?? '';
  }

  static List<String> get envGitHubAllowedUsers {
    const fromDefine = String.fromEnvironment('GITHUB_ALLOWED_USERS');
    final raw = fromDefine.isNotEmpty
        ? fromDefine
        : (_safeDotEnv('GITHUB_ALLOWED_USERS') ?? '');
    return raw
        .split(',')
        .map((e) => e.trim())
        .where((e) => e.isNotEmpty)
        .toList();
  }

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

  Future<String> getToken() {
    if (_tokenLoaded) {
      return Future.value(_cachedToken ?? envDefaultToken);
    }
    return _tokenLoadFuture ??= _loadToken();
  }

  Future<String> _loadToken() async {
    try {
      final token = _usarSecureStorage
          ? await _secureStorage.read(key: _keyToken)
          : _prefs.getString(_keyTokenPrefs);
      _cachedToken = token;
    } catch (_) {
      _cachedToken = _memoryTokenFallback;
    } finally {
      _tokenLoaded = true;
      _tokenLoadFuture = null;
    }
    if (_cachedToken != null) return _cachedToken!;
    return _memoryTokenFallback ?? envDefaultToken;
  }

  Future<void> setToken(String token) async {
    final clean = token.trim();
    _memoryTokenFallback = clean;
    _cachedToken = clean.isEmpty ? null : clean;
    _tokenLoaded = true;
    _tokenLoadFuture = null;
    try {
      if (!_usarSecureStorage) {
        if (clean.isEmpty) {
          await _prefs.remove(_keyTokenPrefs);
        } else {
          await _prefs.setString(_keyTokenPrefs, clean);
        }
        return;
      }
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

  int getPageSize() {
    return (_prefs.getInt(_keyPageSize) ?? 5).clamp(1, 100);
  }

  Future<void> setPageSize(int value) async {
    await _prefs.setInt(_keyPageSize, value.clamp(1, 100));
  }

  String getLicenseKey() {
    return _prefs.getString(_keyLicenseKey) ?? '';
  }

  Future<void> setLicenseKey(String key) async {
    await _prefs.setString(_keyLicenseKey, key.trim());
  }

  bool hasValidLicense() {
    return LicenseService.isValid(getLicenseKey());
  }

  Future<void> clearLicenseKey() async {
    await _prefs.remove(_keyLicenseKey);
  }

  bool hasSeenOnboarding() {
    return _prefs.getBool(_keyOnboardingSeen) ?? false;
  }

  Future<void> setOnboardingSeen(bool value) async {
    await _prefs.setBool(_keyOnboardingSeen, value);
  }

  String getTermuxFolder() {
    return _prefs.getString(_keyTermuxFolder) ?? 'bot-stickers';
  }

  bool hasTermuxFolder() {
    final folder = _prefs.getString(_keyTermuxFolder)?.trim() ?? '';
    return folder.isNotEmpty;
  }

  /// Convierte una ruta elegida con el selector Android a la ruta que Termux
  /// puede usar. `/storage/emulated/0/...` equivale a `storage/shared/...`.
  static String termuxPathFromPicker(String picked) {
    final path = picked.trim().replaceAll('\\', '/');
    for (final root in ['/storage/emulated/0', '/sdcard']) {
      if (path == root) return 'storage/shared';
      if (path.startsWith('$root/')) {
        return 'storage/shared/${path.substring(root.length + 1)}';
      }
    }
    return path;
  }

  static String displayTermuxFolder(String folder) {
    final value = folder.trim();
    if (value == 'storage/shared') return '~/storage/shared';
    if (value.startsWith('storage/shared/')) {
      return '~/storage/shared/${value.substring('storage/shared/'.length)}';
    }
    if (value.startsWith('/')) return value;
    return '\$HOME/$value';
  }

  /// Acepta un nombre de carpeta dentro de `$HOME` o una ruta de Termux.
  static String? validateTermuxFolder(String value) {
    final folder = value.trim().replaceAll('\\', '/');
    if (folder.isEmpty) return 'Selecciona una carpeta.';
    if (folder.length > 200) return 'La ruta es demasiado larga.';
    if (folder.split('/').contains('..')) {
      return 'La ruta no puede contener "..".';
    }
    if (folder.startsWith('/')) {
      return folder == '/' ? 'Elige una carpeta, no la raíz.' : null;
    }
    if (!RegExp(r'^[a-zA-Z0-9._/-]+$').hasMatch(folder)) {
      return 'Usa solo letras, números, punto, guion, guion bajo o /.';
    }
    return null;
  }

  Future<void> setTermuxFolder(String folder) async {
    await _prefs.setString(_keyTermuxFolder, folder.trim());
  }

  bool getPendingInitialInstall() {
    return _prefs.getBool(_keyPendingInitialInstall) ?? false;
  }

  Future<void> setPendingInitialInstall(bool value) async {
    await _prefs.setBool(_keyPendingInitialInstall, value);
  }

  String getTermuxRepo() {
    return _prefs.getString(_keyTermuxRepo) ??
        'https://github.com/GroverAEP/bot-stickers.git';
  }

  Future<void> setTermuxRepo(String repo) async {
    await _prefs.setString(_keyTermuxRepo, repo.trim());
  }

  int getBotPort() {
    return _prefs.getInt(_keyBotPort) ?? 3000;
  }

  Future<void> setBotPort(int port) async {
    final safe = port.clamp(1024, 65535);
    await _prefs.setInt(_keyBotPort, safe);
    await setBaseUrl('http://127.0.0.1:$safe');
  }

  String getLocalBotUrl() => 'http://127.0.0.1:${getBotPort()}';

  bool getEnableOllama() => _prefs.getBool(_keyEnableOllama) ?? false;

  Future<void> setEnableOllama(bool value) async {
    await _prefs.setBool(_keyEnableOllama, value);
  }

  bool getEnableHuggingFace() => _prefs.getBool(_keyEnableHf) ?? false;

  Future<void> setEnableHuggingFace(bool value) async {
    await _prefs.setBool(_keyEnableHf, value);
  }

  bool getEnablePlaywright() => _prefs.getBool(_keyEnablePlaywright) ?? false;

  Future<void> setEnablePlaywright(bool value) async {
    await _prefs.setBool(_keyEnablePlaywright, value);
  }

  bool getEnableChangeVoice() {
    return _prefs.getBool(_keyEnableChangeVoice) ?? false;
  }

  Future<void> setEnableChangeVoice(bool value) async {
    await _prefs.setBool(_keyEnableChangeVoice, value);
  }

  Future<String> getGitHubToken() {
    if (_githubTokenLoaded) {
      return Future.value(_cachedGithubToken ?? '');
    }
    return _githubTokenLoadFuture ??= _loadGitHubToken();
  }

  Future<String> _loadGitHubToken() async {
    try {
      final token = _usarSecureStorage
          ? await _secureStorage.read(key: _keyGithubToken)
          : _prefs.getString(_keyGithubTokenPrefs);
      _cachedGithubToken = token;
    } catch (_) {
      _cachedGithubToken = _memoryGithubTokenFallback;
    } finally {
      _githubTokenLoaded = true;
      _githubTokenLoadFuture = null;
    }
    if (_cachedGithubToken != null) return _cachedGithubToken!;
    return _memoryGithubTokenFallback ?? '';
  }

  Future<void> setGitHubToken(String token) async {
    final clean = token.trim();
    _memoryGithubTokenFallback = clean;
    _cachedGithubToken = clean.isEmpty ? null : clean;
    _githubTokenLoaded = true;
    _githubTokenLoadFuture = null;
    try {
      if (!_usarSecureStorage) {
        if (clean.isEmpty) {
          await _prefs.remove(_keyGithubTokenPrefs);
        } else {
          await _prefs.setString(_keyGithubTokenPrefs, clean);
        }
        return;
      }
      if (clean.isEmpty) {
        await _secureStorage.delete(key: _keyGithubToken);
      } else {
        await _secureStorage.write(key: _keyGithubToken, value: clean);
      }
    } catch (_) {}
  }

  GitHubUser? getGitHubUser() {
    final raw = _prefs.getString(_keyGithubUser);
    if (raw == null || raw.trim().isEmpty) return null;
    try {
      final map = jsonDecode(raw);
      if (map is Map<String, dynamic>) return GitHubUser.fromJson(map);
      if (map is Map) {
        return GitHubUser.fromJson(Map<String, dynamic>.from(map));
      }
    } catch (_) {}
    return null;
  }

  Future<void> setGitHubUser(GitHubUser? user) async {
    if (user == null) {
      await _prefs.remove(_keyGithubUser);
    } else {
      await _prefs.setString(_keyGithubUser, jsonEncode(user.toJson()));
    }
  }

  List<ChatInfo> getCachedChats() {
    final raw = _prefs.getString(_keyCachedChats);
    if (raw == null || raw.trim().isEmpty) return const [];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! List) return const [];
      return decoded
          .whereType<Map>()
          .map((e) => ChatInfo.fromJson(Map<String, dynamic>.from(e)))
          // Solo datos mínimos para enviar comandos: id, nombre y tipo.
          .map(
            (c) => ChatInfo(
              jid: c.jid,
              name: c.name,
              isGroup: c.isGroup,
              isSelf: c.isSelf,
            ),
          )
          .where((c) => c.jid.isNotEmpty)
          .toList();
    } catch (_) {
      return const [];
    }
  }

  Future<void> setCachedChats(List<ChatInfo> chats) async {
    final minimal = chats
        .map(
          (c) => {
            'jid': c.jid,
            'name': c.name,
            'isGroup': c.isGroup,
            if (c.isSelf) 'isSelf': true,
          },
        )
        .toList();
    await _prefs.setString(_keyCachedChats, jsonEncode(minimal));
  }

  Future<void> clearGitHubSession() async {
    await setGitHubToken('');
    await setGitHubUser(null);
  }
}
