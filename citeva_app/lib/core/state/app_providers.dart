import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../shared/models/access_entry.dart';
import '../../shared/models/bot_settings.dart';
import '../../shared/models/bot_status.dart';
import '../../shared/models/chat_info.dart';
import '../../shared/models/command_def.dart';
import '../../shared/models/command_result.dart';
import '../../shared/models/fish_config.dart';
import '../../shared/models/github_user.dart';
import '../../shared/models/health_info.dart';
import '../../shared/models/json_parsers.dart';
import '../../shared/models/log_entry.dart';
import '../../shared/models/rvc_model.dart';
import '../api/bot_repository.dart';
import '../api/dio_client.dart';
import '../api/mock_bot_repository.dart';
import '../api/remote_bot_repository.dart';
import '../auth/github_auth_service.dart';
import '../l10n/app_strings.dart';
import '../storage/app_storage.dart';
import '../termux/termux_service.dart';
import '../ws/ws_service.dart';

final appStorageProvider = Provider<AppStorage>((ref) {
  throw UnimplementedError(
    'appStorageProvider debe inicializarse en main.dart',
  );
});

final termuxServiceProvider = Provider<TermuxService>((ref) {
  return TermuxService();
});

final githubAuthServiceProvider = Provider<GitHubAuthService>((ref) {
  return GitHubAuthService();
});

class GitHubSessionNotifier extends Notifier<GitHubUser?> {
  @override
  GitHubUser? build() => ref.watch(appStorageProvider).getGitHubUser();

  Future<GitHubUser> signInWithToken({
    required String token,
    required String repoUrl,
  }) async {
    final user = await ref
        .read(githubAuthServiceProvider)
        .authenticateWithToken(
          token: token,
          repoUrlOrSlug: repoUrl,
          allowedUsers: AppStorage.envGitHubAllowedUsers,
        );
    final storage = ref.read(appStorageProvider);
    await storage.setGitHubToken(token);
    await storage.setGitHubUser(user);
    await storage.setTermuxRepo(repoUrl);
    state = user;
    return user;
  }

  Future<void> signOut() async {
    await ref.read(appStorageProvider).clearGitHubSession();
    state = null;
  }
}

final githubSessionProvider =
    NotifierProvider<GitHubSessionNotifier, GitHubUser?>(
      GitHubSessionNotifier.new,
    );

class ThemeModeNotifier extends Notifier<ThemeMode> {
  @override
  ThemeMode build() => ref.watch(appStorageProvider).getThemeMode();

  Future<void> setThemeMode(ThemeMode mode) async {
    state = mode;
    await ref.read(appStorageProvider).setThemeMode(mode);
  }

  Future<void> toggle() async {
    await setThemeMode(
      state == ThemeMode.dark ? ThemeMode.light : ThemeMode.dark,
    );
  }
}

final themeModeProvider = NotifierProvider<ThemeModeNotifier, ThemeMode>(
  ThemeModeNotifier.new,
);

class LocaleNotifier extends Notifier<Locale> {
  @override
  Locale build() => Locale(ref.watch(appStorageProvider).getLocaleCode());

  Future<void> setLocaleCode(String code) async {
    state = Locale(code);
    await ref.read(appStorageProvider).setLocaleCode(code);
  }
}

final localeProvider = NotifierProvider<LocaleNotifier, Locale>(
  LocaleNotifier.new,
);

class PageSizeNotifier extends Notifier<int> {
  @override
  int build() => ref.watch(appStorageProvider).getPageSize();

  Future<void> setPageSize(int value) async {
    final safe = value.clamp(1, 100);
    state = safe;
    await ref.read(appStorageProvider).setPageSize(safe);
  }
}

final pageSizeProvider = NotifierProvider<PageSizeNotifier, int>(
  PageSizeNotifier.new,
);

final appStringsProvider = Provider<AppStrings>(
  (ref) => AppStrings(ref.watch(localeProvider)),
);

class AuthConfigState {
  const AuthConfigState({
    required this.baseUrl,
    required this.token,
    required this.demoMode,
    required this.isConfigured,
  });

  final String baseUrl;
  final String token;
  final bool demoMode;
  final bool isConfigured;

  AuthConfigState copyWith({
    String? baseUrl,
    String? token,
    bool? demoMode,
    bool? isConfigured,
  }) {
    return AuthConfigState(
      baseUrl: baseUrl ?? this.baseUrl,
      token: token ?? this.token,
      demoMode: demoMode ?? this.demoMode,
      isConfigured: isConfigured ?? this.isConfigured,
    );
  }
}

class AuthConfigNotifier extends Notifier<AuthConfigState> {
  @override
  AuthConfigState build() {
    final storage = ref.watch(appStorageProvider);
    final demo = storage.getDemoMode();
    return AuthConfigState(
      baseUrl: storage.getBaseUrl(),
      token: AppStorage.envDefaultToken,
      demoMode: demo,
      isConfigured: storage.isConfigured() || demo,
    );
  }

  Future<void> loadStoredToken() async {
    final token = await ref.read(appStorageProvider).getToken();
    state = state.copyWith(token: token);
  }

  Future<void> saveConnection({
    required String baseUrl,
    required String token,
    required bool demoMode,
  }) async {
    final storage = ref.read(appStorageProvider);
    final cleanUrl = AppStorage.normalizeBaseUrl(baseUrl);
    await storage.setBaseUrl(cleanUrl);
    await storage.setToken(token);
    await storage.setDemoMode(demoMode);
    await storage.setConfigured(true);
    state = AuthConfigState(
      baseUrl: cleanUrl,
      token: token.trim(),
      demoMode: demoMode,
      isConfigured: true,
    );
  }

  Future<void> enableDemoMode() async {
    final storage = ref.read(appStorageProvider);
    await storage.setDemoMode(true);
    await storage.setConfigured(true);
    state = state.copyWith(demoMode: true, isConfigured: true);
  }

  Future<void> resetConfiguration() async {
    final storage = ref.read(appStorageProvider);
    await storage.setConfigured(false);
    await storage.setDemoMode(false);
    state = state.copyWith(demoMode: false, isConfigured: false);
  }
}

final authConfigProvider =
    NotifierProvider<AuthConfigNotifier, AuthConfigState>(
      AuthConfigNotifier.new,
    );

final dioClientProvider = Provider<DioClient>((ref) {
  final auth = ref.watch(authConfigProvider);
  final storage = ref.watch(appStorageProvider);
  return DioClient(baseUrl: auth.baseUrl, tokenProvider: storage.getToken);
});

final _mockRepoSingletonProvider = Provider<MockBotRepository>(
  (ref) => MockBotRepository(),
);

final botRepositoryProvider = Provider<BotRepository>((ref) {
  final auth = ref.watch(authConfigProvider);
  if (auth.demoMode) {
    return ref.watch(_mockRepoSingletonProvider);
  }
  return RemoteBotRepository(ref.watch(dioClientProvider));
});

final wsServiceProvider = Provider<WebSocketService>((ref) {
  final service = WebSocketService();
  final auth = ref.watch(authConfigProvider);

  if (auth.isConfigured && !auth.demoMode && auth.baseUrl.isNotEmpty) {
    unawaited(service.connect(baseUrl: auth.baseUrl, token: auth.token));
  }

  ref.onDispose(() {
    unawaited(service.dispose());
  });
  return service;
});

final wsConnectionStateProvider = StreamProvider<WsConnectionState>((
  ref,
) async* {
  final auth = ref.watch(authConfigProvider);
  if (auth.demoMode) {
    yield WsConnectionState.connected;
    return;
  }
  final service = ref.watch(wsServiceProvider);
  yield service.currentState;
  yield* service.stateStream;
});

class DashboardStatusNotifier extends AsyncNotifier<BotStatus> {
  StreamSubscription<WsEvent>? _wsSub;

  @override
  Future<BotStatus> build() async {
    final repo = ref.watch(botRepositoryProvider);
    final auth = ref.watch(authConfigProvider);

    await _wsSub?.cancel();
    if (!auth.demoMode) {
      final ws = ref.watch(wsServiceProvider);
      _wsSub = ws.eventStream.listen(_onWsEvent);
      ref.onDispose(() {
        unawaited(_wsSub?.cancel());
      });
    }

    return repo.getStatus();
  }

  void _onWsEvent(WsEvent event) {
    final current = state.asData?.value;
    if (current == null) return;

    switch (event.type) {
      case 'status':
        final connected = asBool(event.data['connected'], current.isConnected);
        state = AsyncData(
          current.copyWith(
            connectionState: WhatsAppConnectionState.fromRaw(
              event.data['state'] ?? event.data['status'],
              connectedFlag: connected,
            ),
            number: asString(event.data['number'], current.number),
            uptimeSeconds: asInt(event.data['uptime'], current.uptimeSeconds),
            clearQr: connected,
            clearError: connected,
          ),
        );
      case 'qr':
        final qr = event.data['qr']?.toString();
        state = AsyncData(
          current.copyWith(
            connectionState: WhatsAppConnectionState.awaitingQr,
            qrData: qr,
          ),
        );
      case 'metrics':
        state = AsyncData(
          current.copyWith(
            cpuPercent: asDouble(event.data['cpu'], current.cpuPercent),
            ramMb: asDouble(event.data['ram'], current.ramMb),
            commandsExecuted: asInt(
              event.data['commands'],
              current.commandsExecuted,
            ),
            stickersGenerated: asInt(
              event.data['stickers'],
              current.stickersGenerated,
            ),
            messagesProcessed: asInt(
              event.data['messages'],
              current.messagesProcessed,
            ),
          ),
        );
    }
  }

  Future<void> refresh() async {
    final previous = state.asData?.value;
    try {
      state = AsyncData(await ref.read(botRepositoryProvider).getStatus());
    } catch (error, stackTrace) {
      if (previous != null) {
        state = AsyncData(previous);
        rethrow;
      }
      state = AsyncError(error, stackTrace);
    }
  }

  Future<void> refreshQr() async {
    final current = state.asData?.value;
    final qr = await ref.read(botRepositoryProvider).getQr();
    if (current != null) {
      state = AsyncData(
        current.copyWith(
          connectionState: qr != null
              ? WhatsAppConnectionState.awaitingQr
              : current.connectionState,
          qrData: qr,
        ),
      );
    } else {
      await refresh();
    }
  }

  Future<String> requestPairingCode(String phone) async {
    final code = await ref
        .read(botRepositoryProvider)
        .requestPairingCode(phone);
    final current = state.asData?.value;
    if (current != null) {
      state = AsyncData(
        current.copyWith(
          connectionState: WhatsAppConnectionState.awaitingQr,
          pairingCode: code,
        ),
      );
    }
    return code;
  }
}

final dashboardStatusProvider =
    AsyncNotifierProvider<DashboardStatusNotifier, BotStatus>(
      DashboardStatusNotifier.new,
    );

final healthProvider = FutureProvider<HealthInfo>((ref) async {
  return ref.watch(botRepositoryProvider).getHealth();
});

class FavoriteCommandsNotifier extends Notifier<Set<String>> {
  @override
  Set<String> build() =>
      ref.watch(appStorageProvider).getFavoriteCommands().toSet();

  Future<void> toggleFavorite(String commandName) async {
    final next = {...state};
    if (next.contains(commandName)) {
      next.remove(commandName);
    } else {
      next.add(commandName);
    }
    state = next;
    await ref.read(appStorageProvider).setFavoriteCommands(next.toList());
  }
}

final favoriteCommandsProvider =
    NotifierProvider<FavoriteCommandsNotifier, Set<String>>(
      FavoriteCommandsNotifier.new,
    );

final commandsCatalogProvider = FutureProvider<List<CommandDef>>((ref) async {
  return ref.watch(botRepositoryProvider).getCommands();
});

bool _mismaLista<T>(List<T> a, List<T> b) {
  if (a.length != b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return false;
  }
  return true;
}

class ChatsNotifier extends AsyncNotifier<List<ChatInfo>> {
  bool _disposed = false;
  StreamSubscription<WsEvent>? _wsSub;

  bool _debeRefrescar(WsEvent event) {
    if (event.type == 'chats.updated') return true;
    return event.type == 'status' && asBool(event.data['connected'], false);
  }

  @override
  Future<List<ChatInfo>> build() async {
    final storage = ref.watch(appStorageProvider);
    final auth = ref.watch(authConfigProvider);
    await _wsSub?.cancel();
    if (!auth.demoMode) {
      final ws = ref.watch(wsServiceProvider);
      _wsSub = ws.eventStream.listen((event) {
        if (_debeRefrescar(event)) unawaited(refresh());
      });
    }
    ref.onDispose(() {
      _disposed = true;
      unawaited(_wsSub?.cancel());
    });
    final cached = storage.getCachedChats();
    // Refresca en segundo plano sin bloquear la UI con "cargando".
    unawaited(_refreshFromServer(storage, cached.isEmpty));
    return cached;
  }

  Future<void> _refreshFromServer(AppStorage storage, bool fromEmpty) async {
    try {
      final fresh = await ref.read(botRepositoryProvider).getChats();
      if (_disposed) return;
      await storage.setCachedChats(fresh);
      if (_disposed) return;
      final previous = state.asData?.value;
      if (previous != null && _mismaLista(previous, fresh)) return;
      state = AsyncData(fresh);
    } catch (e, st) {
      if (_disposed) return;
      if (fromEmpty) state = AsyncError(e, st);
    }
  }

  Future<void> refresh() async {
    final storage = ref.read(appStorageProvider);
    final cached = storage.getCachedChats();
    try {
      final fresh = await ref.read(botRepositoryProvider).getChats();
      if (_disposed) return;
      await storage.setCachedChats(fresh);
      if (_disposed) return;
      final previous = state.asData?.value;
      if (previous != null && _mismaLista(previous, fresh)) return;
      state = AsyncData(fresh);
    } catch (e, st) {
      if (_disposed) return;
      if (cached.isEmpty) state = AsyncError(e, st);
    }
  }
}

final chatsProvider = AsyncNotifierProvider<ChatsNotifier, List<ChatInfo>>(
  ChatsNotifier.new,
);

class ResultsNotifier extends AsyncNotifier<List<CommandResult>> {
  StreamSubscription<WsEvent>? _wsSub;
  final Map<String, Completer<CommandResult>> _waiters = {};

  @override
  Future<List<CommandResult>> build() async {
    final repo = ref.watch(botRepositoryProvider);
    final auth = ref.watch(authConfigProvider);

    await _wsSub?.cancel();
    if (!auth.demoMode) {
      final ws = ref.watch(wsServiceProvider);
      _wsSub = ws.eventStream.listen(_onWsEvent);
      ref.onDispose(() {
        unawaited(_wsSub?.cancel());
      });
    }

    return repo.getResults();
  }

  void _notifyWaiters(CommandResult result) {
    if (!result.status.isTerminal) return;
    final waiter = _waiters.remove(result.id);
    if (waiter != null && !waiter.isCompleted) {
      waiter.complete(result);
    }
  }

  void _onWsEvent(WsEvent event) {
    if (event.type != 'command.result') return;
    final incoming = CommandResult.fromJson(event.data);
    final current = state.asData?.value ?? const <CommandResult>[];
    final idx = current.indexWhere((r) => r.id == incoming.id);
    if (idx >= 0) {
      final updated = [...current];
      updated[idx] = incoming;
      state = AsyncData(updated);
    } else {
      state = AsyncData([incoming, ...current]);
    }
    _notifyWaiters(incoming);
  }

  void prependLocal(CommandResult result) {
    final current = state.asData?.value ?? const <CommandResult>[];
    if (!current.any((r) => r.id == result.id)) {
      state = AsyncData([result, ...current]);
    }
    _notifyWaiters(result);
  }

  Future<CommandResult> waitForResult(
    String id, {
    Duration timeout = const Duration(minutes: 15),
  }) async {
    final initial = state.asData?.value ?? const <CommandResult>[];
    for (final existing in initial) {
      if (existing.id == id && existing.status.isTerminal) return existing;
    }

    final completer = Completer<CommandResult>();
    _waiters[id] = completer;
    final repo = ref.read(botRepositoryProvider);
    var polling = false;
    final timer = Timer.periodic(const Duration(seconds: 1), (_) async {
      if (completer.isCompleted || polling) return;
      polling = true;
      try {
        final results = await repo.getResults();
        for (final item in results) {
          if (item.id == id && item.status.isTerminal) {
            if (!completer.isCompleted) completer.complete(item);
            break;
          }
        }
      } catch (_) {
        // El WebSocket o el siguiente sondeo resolverán el resultado.
      } finally {
        polling = false;
      }
    });

    try {
      return await completer.future.timeout(timeout);
    } on TimeoutException {
      final latest = state.asData?.value ?? const <CommandResult>[];
      for (final item in latest) {
        if (item.id == id) return item;
      }
      rethrow;
    } finally {
      timer.cancel();
      if (identical(_waiters[id], completer)) _waiters.remove(id);
    }
  }

  Future<void> refresh() async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(
      () => ref.read(botRepositoryProvider).getResults(),
    );
  }
}

final resultsProvider =
    AsyncNotifierProvider<ResultsNotifier, List<CommandResult>>(
      ResultsNotifier.new,
    );

class AccessNotifier extends AsyncNotifier<List<ChatAccess>> {
  StreamSubscription<WsEvent>? _wsSub;

  @override
  Future<List<ChatAccess>> build() async {
    final repo = ref.watch(botRepositoryProvider);
    final auth = ref.watch(authConfigProvider);

    await _wsSub?.cancel();
    if (!auth.demoMode) {
      final ws = ref.watch(wsServiceProvider);
      _wsSub = ws.eventStream.listen((event) {
        final conectado =
            event.type == 'status' && asBool(event.data['connected'], false);
        if (event.type == 'access.updated' ||
            event.type == 'chats.updated' ||
            conectado) {
          unawaited(refresh());
        }
      });
      ref.onDispose(() {
        unawaited(_wsSub?.cancel());
      });
    }

    return repo.getAccess();
  }

  Future<void> refresh() async {
    final previous = state.asData?.value;
    try {
      final next = await ref.read(botRepositoryProvider).getAccess();
      if (previous != null && _mismaLista(previous, next)) return;
      state = AsyncData(next);
    } catch (e, st) {
      if (previous == null) state = AsyncError(e, st);
    }
  }

  Future<void> addUser({required String chat, required String jid}) async {
    await ref.read(botRepositoryProvider).addAccess(chat: chat, jid: jid);
    await refresh();
  }

  Future<void> removeUser({required String chat, required String jid}) async {
    await ref.read(botRepositoryProvider).removeAccess(chat: chat, jid: jid);
    await refresh();
  }

  Future<void> clearChat(String chat) async {
    await ref.read(botRepositoryProvider).clearChatAccess(chat);
    await refresh();
  }
}

final accessProvider = AsyncNotifierProvider<AccessNotifier, List<ChatAccess>>(
  AccessNotifier.new,
);

class RvcModelsNotifier extends AsyncNotifier<List<RvcModel>> {
  StreamSubscription<WsEvent>? _wsSub;

  @override
  Future<List<RvcModel>> build() async {
    final repo = ref.watch(botRepositoryProvider);
    final auth = ref.watch(authConfigProvider);
    await _wsSub?.cancel();
    if (!auth.demoMode) {
      final ws = ref.watch(wsServiceProvider);
      _wsSub = ws.eventStream.listen((event) {
        if (event.type == 'rvc.updated') unawaited(refresh());
      });
      ref.onDispose(() => unawaited(_wsSub?.cancel()));
    }
    return repo.getRvcModels();
  }

  Future<void> refresh() async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(
      () => ref.read(botRepositoryProvider).getRvcModels(),
    );
  }

  Future<RvcModel?> upload({
    required String filePath,
    required String filename,
    required String nombre,
    bool sobrescribir = false,
    void Function(int, int)? onProgress,
  }) async {
    final model = await ref
        .read(botRepositoryProvider)
        .uploadRvcModel(
          filePath: filePath,
          filename: filename,
          nombre: nombre,
          sobrescribir: sobrescribir,
          onSendProgress: onProgress,
        );
    await refresh();
    return model;
  }

  Future<void> delete(String nombre) async {
    await ref.read(botRepositoryProvider).deleteRvcModel(nombre);
    await refresh();
  }
}

final rvcModelsProvider =
    AsyncNotifierProvider<RvcModelsNotifier, List<RvcModel>>(
      RvcModelsNotifier.new,
    );

class LogsNotifier extends AsyncNotifier<List<LogEntry>> {
  StreamSubscription<WsEvent>? _wsSub;

  @override
  Future<List<LogEntry>> build() async {
    final repo = ref.watch(botRepositoryProvider);
    final auth = ref.watch(authConfigProvider);

    await _wsSub?.cancel();
    if (!auth.demoMode) {
      final ws = ref.watch(wsServiceProvider);
      _wsSub = ws.eventStream.listen((event) {
        if (event.type == 'log') {
          final entry = LogEntry.fromJson(event.data);
          final current = state.asData?.value ?? const <LogEntry>[];
          final next = [entry, ...current];
          if (next.length > 500) {
            next.removeRange(500, next.length);
          }
          state = AsyncData(next);
        }
      });
      ref.onDispose(() {
        unawaited(_wsSub?.cancel());
      });
    }

    return repo.getLogs();
  }

  Future<void> refresh({LogLevel? level}) async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(
      () => ref.read(botRepositoryProvider).getLogs(level: level),
    );
  }
}

final logsProvider = AsyncNotifierProvider<LogsNotifier, List<LogEntry>>(
  LogsNotifier.new,
);

final settingsProvider = FutureProvider.family<BotSettings, String?>((
  ref,
  chatId,
) async {
  return ref.watch(botRepositoryProvider).getSettings(chat: chatId);
});

final fishConfigProvider = FutureProvider.family<FishConfig, String?>((
  ref,
  chatId,
) async {
  return ref.watch(botRepositoryProvider).getFishConfig(chat: chatId);
});
