import 'dart:async';
import 'dart:io';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:image/image.dart' as img;
import '../../shared/models/access_entry.dart';
import '../../shared/models/bot_settings.dart';
import '../../shared/models/bot_status.dart';
import '../../shared/models/chat_info.dart';
import '../../shared/models/command_def.dart';
import '../../shared/models/command_result.dart';
import '../../shared/models/fish_config.dart';
import '../../shared/models/health_info.dart';
import '../../shared/models/log_entry.dart';
import '../../shared/models/rvc_model.dart';
import '../utils/app_error.dart';
import 'bot_repository.dart';
import 'default_commands_catalog.dart';

class MockBotRepository implements BotRepository {
  MockBotRepository() {
    _seedData();
  }

  BotSettings _globalSettings = const BotSettings();
  final Map<String, BotSettings> _chatOverrides = {};
  final List<CommandResult> _results = [];
  final List<LogEntry> _logs = [];
  final List<String> _fishKeys = [];
  String _fishModelo = 's2.1-pro';
  final Map<String, String> _fishVoices = {};
  final List<FishVoice> _fishFavorites = [];
  final List<RvcModel> _rvcModels = [
    const RvcModel(
      nombre: 'miku',
      etiqueta: 'miku',
      archivo: 'miku.pth',
      indice: 'miku.index',
      sizeBytes: 57587165,
      predeterminado: true,
    ),
    const RvcModel(
      nombre: 'kasane_teto',
      etiqueta: 'kasane_teto',
      archivo: 'Kasane Teto.pth',
      indice: 'kasane_teto.index',
      sizeBytes: 55225556,
    ),
  ];
  late List<ChatAccess> _accessList;
  WhatsAppConnectionState _connectionState = WhatsAppConnectionState.connected;
  int _runCounter = 100;
  int _commandsExecuted = 42;
  int _stickersGenerated = 18;
  bool _qrMode = false;

  final List<ChatInfo> _chats = const [
    ChatInfo(
      jid: '51928250746@s.whatsapp.net',
      name: 'Tú (Chat personal)',
      isGroup: false,
      isSelf: true,
    ),
    ChatInfo(
      jid: '1234567890-123456@g.us',
      name: 'Grupo Citeva Stickers',
      isGroup: true,
      participantsCount: 28,
    ),
    ChatInfo(
      jid: '9876543210-654321@g.us',
      name: 'Edición y Clips',
      isGroup: true,
      participantsCount: 14,
    ),
    ChatInfo(
      jid: '51987654321@s.whatsapp.net',
      name: 'Alex (Privado)',
      isGroup: false,
    ),
  ];

  void _seedData() {
    final now = DateTime.now();
    _accessList = [
      ChatAccess(
        chatJid: '1234567890-123456@g.us',
        chatName: 'Grupo Citeva Stickers',
        isGroup: true,
        users: [
          AccessUser(
            jid: '51987654321@s.whatsapp.net',
            name: 'Carlos',
          ),
          const AccessUser(
            jid: '51911223344@s.whatsapp.net',
            name: 'Lucía',
          ),
        ],
      ),
      ChatAccess(
        chatJid: '51987654321@s.whatsapp.net',
        chatName: 'Alex (Privado)',
        isGroup: false,
        users: [
          AccessUser(
            jid: '51987654321@s.whatsapp.net',
            name: 'Alex',
          ),
        ],
      ),
    ];

    _results.addAll([
      CommandResult(
        id: 'run_99',
        command: 's',
        chat: '51928250746@s.whatsapp.net',
        args: const ['aspect'],
        status: CommandRunStatus.success,
        createdAt: now.subtract(const Duration(minutes: 4)),
        message: 'Sticker generado con atribución Citeva (512x512).',
        media: const [
          ResultMedia(
            type: ResultMediaType.sticker,
            url: 'mock://sticker_citeva.png',
            filename: 'citeva_sticker.png',
            mimeType: 'image/png',
            sizeBytes: 48210,
          ),
        ],
      ),
      CommandResult(
        id: 'run_98',
        command: 'cortar',
        chat: '1234567890-123456@g.us',
        args: const ['5', '15'],
        status: CommandRunStatus.success,
        createdAt: now.subtract(const Duration(minutes: 12)),
        message: 'Video recortado de 00:05 a 00:15 correctamente.',
      ),
      CommandResult(
        id: 'run_97',
        command: 'voz',
        chat: '51928250746@s.whatsapp.net',
        args: const ['resumen'],
        status: CommandRunStatus.success,
        createdAt: now.subtract(const Duration(minutes: 25)),
        message:
            'Transcripción (Whisper q8) + Resumen (Ollama gemma3:1b): "Recordar actualizar los stickers del grupo hoy por la noche."',
      ),
    ]);

    _logs.addAll([
      LogEntry(
        id: 'log_1',
        level: LogLevel.info,
        message: 'Conexión establecida con WhatsApp (+51928250746)',
        timestamp: now.subtract(const Duration(minutes: 30)),
        source: 'baileys',
      ),
      LogEntry(
        id: 'log_2',
        level: LogLevel.info,
        message: 'FFmpeg detectado en PATH: v7.1',
        timestamp: now.subtract(const Duration(minutes: 29)),
        source: 'setup',
      ),
      LogEntry(
        id: 'log_3',
        level: LogLevel.warn,
        message: 'yt-dlp: usando cookies.txt local para descarga de TikTok',
        timestamp: now.subtract(const Duration(minutes: 14)),
        source: 'descargas',
      ),
      LogEntry(
        id: 'log_4',
        level: LogLevel.debug,
        message: 'Comando .s ejecutado en 420ms (modo aspect)',
        timestamp: now.subtract(const Duration(minutes: 4)),
        source: 'sticker-maker',
      ),
    ]);
  }

  @override
  String resolveMediaUrl(String urlOrPath) => urlOrPath;

  @override
  Future<HealthInfo> getHealth() async {
    await Future<void>.delayed(const Duration(milliseconds: 220));
    return HealthInfo(
      ok: true,
      version: '1.0.0-demo',
      uptimeSeconds: 14520,
      prefix: _globalSettings.prefijo,
      number: '+51928250746',
      activeCommands: kDefaultCitevaCommands.length,
    );
  }

  @override
  Future<BotStatus> getStatus() async {
    await Future<void>.delayed(const Duration(milliseconds: 200));
    return BotStatus(
      connectionState: _connectionState,
      number: _qrMode ? '' : '+51928250746',
      uptimeSeconds: 14520,
      version: '1.0.0-demo',
      prefix: _globalSettings.prefijo,
      activeCommands: kDefaultCitevaCommands.length,
      messagesProcessed: 318,
      commandsExecuted: _commandsExecuted,
      stickersGenerated: _stickersGenerated,
      recentErrors: 1,
      cpuPercent: 14.2,
      ramMb: 312,
      diskUsedPercent: 41.5,
      diskFreeGb: 24.8,
      sessionActive: !_qrMode,
      qrData: _qrMode ? 'CITEVA-DEMO-QR-PAIRING-2026-V2' : null,
      hourlyActivity: const [
        HourlyActivityPoint(hourLabel: '17h', messages: 24, commands: 6),
        HourlyActivityPoint(hourLabel: '18h', messages: 42, commands: 11),
        HourlyActivityPoint(hourLabel: '19h', messages: 68, commands: 19),
        HourlyActivityPoint(hourLabel: '20h', messages: 51, commands: 14),
        HourlyActivityPoint(hourLabel: '21h', messages: 79, commands: 24),
        HourlyActivityPoint(hourLabel: '22h', messages: 54, commands: 16),
      ],
      services: const [
        ExternalServiceInfo(
          name: 'FFmpeg',
          available: true,
          detail: 'v7.1 listo en PATH',
        ),
        ExternalServiceInfo(
          name: 'yt-dlp',
          available: true,
          detail: '2026.10.01 (cookies OK)',
        ),
        ExternalServiceInfo(
          name: 'Ollama',
          available: true,
          detail: 'gemma3:1b en 127.0.0.1:11434',
        ),
        ExternalServiceInfo(
          name: 'Hugging Face',
          available: true,
          detail: 'whisper-base q8 + mms-tts-spa',
        ),
      ],
    );
  }

  @override
  Future<String?> getQr() async {
    await Future<void>.delayed(const Duration(milliseconds: 250));
    _qrMode = true;
    _connectionState = WhatsAppConnectionState.awaitingQr;
    return 'CITEVA-DEMO-QR-${DateTime.now().millisecondsSinceEpoch}';
  }

  @override
  Future<String> requestPairingCode(String phone) async {
    await Future<void>.delayed(const Duration(milliseconds: 250));
    _qrMode = true;
    _connectionState = WhatsAppConnectionState.awaitingQr;
    return 'DEMO-1234';
  }

  @override
  Future<void> restartBot() async {
    await Future<void>.delayed(const Duration(milliseconds: 450));
    _qrMode = false;
    _connectionState = WhatsAppConnectionState.connected;
    _logs.insert(
      0,
      LogEntry(
        id: 'log_${DateTime.now().millisecondsSinceEpoch}',
        level: LogLevel.warn,
        message: 'Proceso del bot reiniciado desde la app móvil (Modo Demo).',
        timestamp: DateTime.now(),
        source: 'system',
      ),
    );
  }

  @override
  Future<void> logoutSession() async {
    await Future<void>.delayed(const Duration(milliseconds: 450));
    _qrMode = true;
    _connectionState = WhatsAppConnectionState.awaitingQr;
    _logs.insert(
      0,
      LogEntry(
        id: 'log_${DateTime.now().millisecondsSinceEpoch}',
        level: LogLevel.warn,
        message: 'Sesión de WhatsApp cerrada (sesion/ eliminada en demo).',
        timestamp: DateTime.now(),
        source: 'baileys',
      ),
    );
  }

  @override
  Future<void> stopBot() async {
    await Future<void>.delayed(const Duration(milliseconds: 250));
    _qrMode = false;
    _connectionState = WhatsAppConnectionState.disconnected;
    _logs.insert(
      0,
      LogEntry(
        id: 'log_${DateTime.now().millisecondsSinceEpoch}',
        level: LogLevel.warn,
        message: 'Bot detenido desde la app móvil (puerto liberado en Modo Demo).',
        timestamp: DateTime.now(),
        source: 'system',
      ),
    );
  }

  @override
  Future<void> startOllama() async {
    await Future<void>.delayed(const Duration(milliseconds: 250));
  }

  @override
  Future<void> stopOllama() async {
    await Future<void>.delayed(const Duration(milliseconds: 250));
  }

  @override
  Future<List<CommandDef>> getCommands() async {
    await Future<void>.delayed(const Duration(milliseconds: 150));
    return kDefaultCitevaCommands;
  }

  @override
  Future<List<ChatInfo>> getChats() async {
    await Future<void>.delayed(const Duration(milliseconds: 120));
    return _chats;
  }

  @override
  Future<CommandResult> runCommand({
    required String chat,
    required String command,
    List<String> args = const [],
    List<String> mediaIds = const [],
    String? replyTo,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 350));
    _runCounter += 1;
    _commandsExecuted += 1;
    final cleanCmd = command.replaceFirst('.', '').toLowerCase();
    if (cleanCmd == 's' || cleanCmd.startsWith('mix') || cleanCmd == 'ssa') {
      _stickersGenerated += 1;
    }

    final result = CommandResult(
      id: 'run_$_runCounter',
      command: cleanCmd,
      chat: chat,
      args: args,
      status: CommandRunStatus.success,
      createdAt: DateTime.now(),
      message: _buildDemoMessage(cleanCmd, args, mediaIds),
      media: (cleanCmd == 's' || cleanCmd == 'toimg')
          ? const [
              ResultMedia(
                type: ResultMediaType.sticker,
                url: 'mock://sticker_citeva.png',
                filename: 'citeva_result.png',
                mimeType: 'image/png',
              ),
            ]
          : const [],
    );

    _results.insert(0, result);
    _logs.insert(
      0,
      LogEntry(
        id: 'log_${DateTime.now().millisecondsSinceEpoch}',
        level: LogLevel.info,
        message: 'Ejecutado ${_globalSettings.prefijo}$cleanCmd ${args.join(' ')} -> $chat',
        timestamp: DateTime.now(),
        source: 'commands',
      ),
    );
    return result;
  }

  String _buildDemoMessage(
    String cmd,
    List<String> args,
    List<String> mediaIds,
  ) {
    final mediaNote = mediaIds.isNotEmpty
        ? ' (${mediaIds.length} archivo(s) adjunto(s))'
        : '';
    switch (cmd) {
      case 'cortar':
        return 'Video recortado con rango ${args.join(' → ')}$mediaNote.';
      case 'dividir':
        return 'Video dividido en ${args.isNotEmpty ? args.first : 2} partes iguales$mediaNote.';
      case 'girar':
        return 'Video rotado/volteado (${args.isNotEmpty ? args.first : '90'})$mediaNote.';
      case 'dado':
        return '🎲 Resultado simulado: 4 + 6 = 10';
      case 'moneda':
        return '🪙 Cayó CARA';
      case 'ppt':
        return '✂️ Elegí Papel — ¡Ganaste!';
      default:
        return 'Comando .$cmd ejecutado correctamente en modo demo$mediaNote.';
    }
  }

  @override
  Future<void> cancelCommand(String id) async {
    final idx = _results.indexWhere((r) => r.id == id);
    if (idx < 0 || _results[idx].status != CommandRunStatus.queued) return;
    _results[idx] = _results[idx].copyWith(
      status: CommandRunStatus.error,
      message: 'Comando cancelado por el usuario.',
    );
  }

  @override
  Future<List<CommandResult>> getResults() async {
    await Future<void>.delayed(const Duration(milliseconds: 150));
    return List.unmodifiable(_results);
  }

  @override
  Future<List<ChatAccess>> getAccess() async {
    await Future<void>.delayed(const Duration(milliseconds: 150));
    return List.unmodifiable(_accessList);
  }

  @override
  Future<void> addAccess({required String chat, required String jid}) async {
    await Future<void>.delayed(const Duration(milliseconds: 180));
    final idx = _accessList.indexWhere((c) => c.chatJid == chat);
    final newUser = AccessUser(jid: jid);
    if (idx == -1) {
      _accessList = [
        ..._accessList,
        ChatAccess(
          chatJid: chat,
          chatName: chat,
          isGroup: chat.endsWith('@g.us'),
          users: [newUser],
        ),
      ];
    } else {
      final current = _accessList[idx];
      final filtered = current.users.where((u) => u.jid != jid).toList();
      filtered.add(newUser);
      _accessList[idx] = ChatAccess(
        chatJid: current.chatJid,
        chatName: current.chatName,
        isGroup: current.isGroup,
        users: filtered,
      );
    }
  }

  @override
  Future<void> removeAccess({required String chat, required String jid}) async {
    await Future<void>.delayed(const Duration(milliseconds: 150));
    _accessList = _accessList
        .map((c) {
          if (c.chatJid != chat) return c;
          return ChatAccess(
            chatJid: c.chatJid,
            chatName: c.chatName,
            isGroup: c.isGroup,
            users: c.users.where((u) => u.jid != jid).toList(),
          );
        })
        .where((c) => c.users.isNotEmpty)
        .toList();
  }

  @override
  Future<void> clearChatAccess(String chat) async {
    await Future<void>.delayed(const Duration(milliseconds: 150));
    _accessList = _accessList.where((c) => c.chatJid != chat).toList();
  }

  @override
  Future<BotSettings> getSettings({String? chat}) async {
    await Future<void>.delayed(const Duration(milliseconds: 140));
    if (chat == null || chat.isEmpty) return _globalSettings;
    return _chatOverrides[chat] ?? _globalSettings.copyWith(chatId: chat);
  }

  @override
  Future<BotSettings> updateSettings(BotSettings settings) async {
    await Future<void>.delayed(const Duration(milliseconds: 200));
    if (settings.chatId == null || settings.chatId!.isEmpty) {
      _globalSettings = settings.copyWith(clearChatId: true);
      return _globalSettings;
    }
    _chatOverrides[settings.chatId!] = settings;
    return settings;
  }

  FishConfig _fishConfig({String? chat}) {
    final keys = _fishKeys
        .map((k) => k.length <= 8
            ? '***'
            : '${k.substring(0, 4)}…${k.substring(k.length - 4)}')
        .toList();
    return FishConfig(
      chat: chat,
      keys: keys,
      keysCount: _fishKeys.length,
      modelo: _fishModelo,
      vozChat: chat != null && chat.isNotEmpty ? (_fishVoices[chat] ?? '') : '',
      vocesFavoritas: List<FishVoice>.unmodifiable(_fishFavorites),
      maxVocesFavoritas: 30,
    );
  }

  @override
  Future<FishConfig> getFishConfig({String? chat}) async {
    await Future<void>.delayed(const Duration(milliseconds: 100));
    return _fishConfig(chat: chat);
  }

  @override
  Future<FishConfig> addFishKey(String key, {String? chat}) async {
    final clean = key.trim();
    if (clean.isEmpty) throw Exception('La API key está vacía.');
    if (_fishKeys.length >= 4) {
      throw Exception('Ya hay 4 API keys guardadas.');
    }
    _fishKeys.add(clean);
    return _fishConfig(chat: chat);
  }

  @override
  Future<FishConfig> clearFishKeys({String? chat}) async {
    _fishKeys.clear();
    return _fishConfig(chat: chat);
  }

  @override
  Future<FishConfig> setFishModel(String? modelo, {String? chat}) async {
    _fishModelo = (modelo == null || modelo.isEmpty || modelo == 'reset')
        ? 's2.1-pro'
        : modelo;
    return _fishConfig(chat: chat);
  }

  @override
  Future<void> setFishVoice({required String chat, String? voz}) async {
    final clean = (voz ?? '').trim();
    if (clean.isEmpty) {
      _fishVoices.remove(chat);
    } else {
      _fishVoices[chat] = clean;
    }
    _accessList = _accessList.map((c) {
      if (c.chatJid != chat) return c;
      return ChatAccess(
        chatJid: c.chatJid,
        chatName: c.chatName,
        isGroup: c.isGroup,
        users: c.users,
        fishVoice: clean,
        fishVoiceTitle: '',
      );
    }).toList();
  }

  @override
  Future<FishConfig> saveFishFavorite(FishVoice voice, {String? chat}) async {
    if (!_fishFavorites.any((v) => v.id == voice.id)) {
      _fishFavorites.add(voice);
    }
    return _fishConfig(chat: chat);
  }

  @override
  Future<FishConfig> removeFishFavorite(String voiceId, {String? chat}) async {
    _fishFavorites.removeWhere((v) => v.id == voiceId);
    return _fishConfig(chat: chat);
  }

  @override
  Future<List<FishVoice>> searchFishVoices(String query) async {
    const voces = [
      FishVoice(id: 'voz-demo-1', titulo: 'Voz Demo Femenina', idiomas: ['es']),
      FishVoice(id: 'voz-demo-2', titulo: 'Voz Demo Masculina', idiomas: ['es']),
    ];
    final q = query.trim().toLowerCase();
    if (q.isEmpty) return voces;
    return voces
        .where((v) => v.titulo.toLowerCase().contains(q) || v.id.contains(q))
        .toList();
  }

  @override
  Future<List<LogEntry>> getLogs({LogLevel? level, int? since}) async {
    await Future<void>.delayed(const Duration(milliseconds: 140));
    return _logs.where((entry) {
      if (level != null && entry.level != level) return false;
      if (since != null &&
          entry.timestamp.millisecondsSinceEpoch ~/ 1000 < since) {
        return false;
      }
      return true;
    }).toList();
  }

  @override
  Future<List<RvcModel>> getRvcModels() async {
    await Future<void>.delayed(const Duration(milliseconds: 120));
    return List<RvcModel>.unmodifiable(_rvcModels);
  }

  @override
  Future<RvcModel?> uploadRvcModel({
    required String filePath,
    required String filename,
    required String nombre,
    bool sobrescribir = false,
    ProgressCallback? onSendProgress,
  }) async {
    final limpio = nombre
        .toLowerCase()
        .replaceAll(RegExp(r'[^a-z0-9_-]+'), '_')
        .replaceAll(RegExp(r'^_+|_+$'), '');
    if (limpio.isEmpty) {
      throw const AppException(message: 'Nombre de modelo inválido.');
    }
    if (limpio == 'miku') {
      throw const AppException(message: 'El modelo "miku" está protegido.');
    }
    final existe = _rvcModels.any((m) => m.nombre == limpio);
    if (existe && !sobrescribir) {
      throw AppException(
        message: 'El modelo "$limpio" ya existe.',
        statusCode: 409,
      );
    }
    for (var sent = 25; sent <= 100; sent += 25) {
      await Future<void>.delayed(const Duration(milliseconds: 70));
      onSendProgress?.call(sent, 100);
    }
    final model = RvcModel(
      nombre: limpio,
      etiqueta: limpio,
      archivo: '$limpio.pth',
      sizeBytes: 31457280,
    );
    _rvcModels.removeWhere((m) => m.nombre == limpio);
    _rvcModels.add(model);
    return model;
  }

  @override
  Future<void> deleteRvcModel(String nombre) async {
    final limpio = nombre.trim().toLowerCase();
    if (limpio == 'miku') {
      throw const AppException(
        message: 'El modelo "miku" es el predeterminado y está protegido.',
      );
    }
    final antes = _rvcModels.length;
    _rvcModels.removeWhere((m) => m.nombre == limpio);
    if (_rvcModels.length == antes) {
      throw AppException(
        message: 'El modelo "$limpio" no está instalado.',
        statusCode: 404,
      );
    }
  }

  @override
  Future<UploadedMedia> uploadMedia({
    required String filePath,
    required String filename,
    ProgressCallback? onSendProgress,
    CancelToken? cancelToken,
  }) async {
    const total = 100000;
    for (var sent = 20000; sent <= total; sent += 20000) {
      if (cancelToken?.isCancelled ?? false) {
        throw DioException.requestCancelled(
          requestOptions: RequestOptions(path: '/api/media'),
          reason: 'Cancelado por el usuario',
        );
      }
      onSendProgress?.call(sent, total);
      await Future<void>.delayed(const Duration(milliseconds: 80));
    }
    return UploadedMedia(
      mediaId: 'media_demo_${DateTime.now().millisecondsSinceEpoch}',
      filename: filename,
      mimeType: 'application/octet-stream',
      sizeBytes: total,
    );
  }

  @override
  Future<void> downloadMedia({
    required String urlOrPath,
    required String savePath,
    ProgressCallback? onReceiveProgress,
    CancelToken? cancelToken,
  }) async {
    // Genera una imagen PNG válida de muestra para probar descarga y compartir en modo demo.
    final canvas = img.Image(width: 256, height: 256);
    img.fill(canvas, color: img.ColorRgb8(16, 185, 129));
    final bytes = Uint8List.fromList(img.encodePng(canvas));
    onReceiveProgress?.call(bytes.length, bytes.length);
    await File(savePath).writeAsBytes(bytes);
  }
}
