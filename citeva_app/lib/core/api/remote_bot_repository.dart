import 'package:dio/dio.dart';

import '../../shared/models/access_entry.dart';
import '../../shared/models/bot_settings.dart';
import '../../shared/models/bot_status.dart';
import '../../shared/models/chat_info.dart';
import '../../shared/models/command_def.dart';
import '../../shared/models/command_result.dart';
import '../../shared/models/fish_config.dart';
import '../../shared/models/health_info.dart';
import '../../shared/models/json_parsers.dart';
import '../../shared/models/log_entry.dart';
import '../../shared/models/rvc_model.dart';
import '../utils/app_error.dart';
import 'api_endpoints.dart';
import 'bot_repository.dart';
import 'default_commands_catalog.dart';
import 'dio_client.dart';

class RemoteBotRepository implements BotRepository {
  RemoteBotRepository(this._client);

  final DioClient _client;

  Dio get _dio => _client.dio;

  @override
  String resolveMediaUrl(String urlOrPath) =>
      _client.resolveMediaUrl(urlOrPath);

  @override
  Future<HealthInfo> getHealth() async {
    try {
      final res = await _dio.get<dynamic>(ApiEndpoints.health);
      return HealthInfo.fromJson(asJsonMap(res.data));
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<BotStatus> getStatus() async {
    try {
      final res = await _dio.get<dynamic>(ApiEndpoints.status);
      return BotStatus.fromJson(asJsonMap(res.data));
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<String?> getQr() async {
    try {
      final res = await _dio.get<dynamic>(
        ApiEndpoints.qr,
        queryParameters: {'refresh': '1'},
      );
      final map = asJsonMap(res.data);
      final qr = map['qr']?.toString();
      if (qr == null || qr.trim().isEmpty) return null;
      return qr.trim();
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<String> requestPairingCode(String phone) async {
    try {
      final res = await _dio.post<dynamic>(
        ApiEndpoints.pairCode,
        data: {'phone': phone.trim()},
      );
      final map = asJsonMap(res.data);
      return asString(map['code']);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> restartBot() async {
    try {
      await _dio.post<dynamic>(ApiEndpoints.restart);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> logoutSession() async {
    try {
      await _dio.post<dynamic>(ApiEndpoints.logout);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> stopBot() async {
    try {
      await _dio.post<dynamic>(ApiEndpoints.stop);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> startOllama() async {
    try {
      await _dio.post<dynamic>(ApiEndpoints.ollamaStart);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> stopOllama() async {
    try {
      await _dio.post<dynamic>(ApiEndpoints.ollamaStop);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<List<CommandDef>> getCommands() async {
    try {
      final res = await _dio.get<dynamic>(ApiEndpoints.commands);
      final data = res.data;
      final list = data is List
          ? data
          : asJsonMap(data)['commands'] ?? asJsonMap(data)['data'];
      final parsed = asJsonMapList(list).map(CommandDef.fromJson).toList();
      return parsed.isEmpty ? kDefaultCitevaCommands : parsed;
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<List<ChatInfo>> getChats() async {
    try {
      final res = await _dio.get<dynamic>(ApiEndpoints.chats);
      final data = res.data;
      final list = data is List
          ? data
          : asJsonMap(data)['chats'] ?? asJsonMap(data)['data'];
      return asJsonMapList(list).map(ChatInfo.fromJson).toList();
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<CommandResult> runCommand({
    required String chat,
    required String command,
    List<String> args = const [],
    List<String> mediaIds = const [],
    String? replyTo,
  }) async {
    try {
      final res = await _dio.post<dynamic>(
        ApiEndpoints.commandsRun,
        data: {
          'chat': chat,
          'command': command,
          'args': args,
          'mediaIds': mediaIds,
          'replyTo': replyTo,
        },
      );
      return CommandResult.fromJson(asJsonMap(res.data));
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> cancelCommand(String id) async {
    try {
      await _dio.post<dynamic>(
        ApiEndpoints.commandsCancel,
        data: {'id': id},
      );
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<List<CommandResult>> getResults() async {
    try {
      final res = await _dio.get<dynamic>(ApiEndpoints.results);
      final data = res.data;
      final list = data is List
          ? data
          : asJsonMap(data)['results'] ?? asJsonMap(data)['data'];
      return asJsonMapList(list).map(CommandResult.fromJson).toList();
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<List<ChatAccess>> getAccess() async {
    try {
      final res = await _dio.get<dynamic>(ApiEndpoints.access);
      final data = res.data;
      if (data is Map && data['accesos'] is Map) {
        final accesosMap = asJsonMap(data['accesos']);
        return accesosMap.entries.map((entry) {
          final chatJid = entry.key;
          final usersMap = asJsonMap(entry.value);
          final users = usersMap.entries
              .map((u) => AccessUser(jid: u.key))
              .toList();
          return ChatAccess(
            chatJid: chatJid,
            chatName: chatJid,
            isGroup: chatJid.endsWith('@g.us'),
            users: users,
          );
        }).toList();
      }
      final list = data is List
          ? data
          : asJsonMap(data)['chats'] ?? asJsonMap(data)['data'];
      return asJsonMapList(list).map(ChatAccess.fromJson).toList();
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> addAccess({required String chat, required String jid}) async {
    try {
      await _dio.post<dynamic>(
        ApiEndpoints.access,
        data: {'chat': chat, 'jid': jid},
      );
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> removeAccess({required String chat, required String jid}) async {
    try {
      await _dio.delete<dynamic>(ApiEndpoints.accessUser(chat, jid));
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> clearChatAccess(String chat) async {
    try {
      await _dio.delete<dynamic>(ApiEndpoints.accessChat(chat));
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<BotSettings> getSettings({String? chat}) async {
    try {
      final res = await _dio.get<dynamic>(
        ApiEndpoints.settings,
        queryParameters: chat != null && chat.isNotEmpty
            ? {'chat': chat}
            : null,
      );
      return BotSettings.fromJson(asJsonMap(res.data), chatId: chat);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<BotSettings> updateSettings(BotSettings settings) async {
    try {
      final res = await _dio.put<dynamic>(
        ApiEndpoints.settings,
        queryParameters: settings.chatId != null && settings.chatId!.isNotEmpty
            ? {'chat': settings.chatId}
            : null,
        data: settings.toJson(),
      );
      return BotSettings.fromJson(asJsonMap(res.data), chatId: settings.chatId);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  Map<String, dynamic> _fishQuery(String? chat, [Map<String, dynamic>? extra]) => {
        if (chat != null && chat.isNotEmpty) 'chat': chat,
        ...?extra,
      };

  @override
  Future<FishConfig> getFishConfig({String? chat}) async {
    try {
      final res = await _dio.get<dynamic>(
        ApiEndpoints.settings,
        queryParameters: _fishQuery(chat),
      );
      return FishConfig.fromJson(asJsonMap(res.data), chat: chat);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<FishConfig> addFishKey(String key, {String? chat}) async {
    try {
      final res = await _dio.put<dynamic>(
        ApiEndpoints.settings,
        queryParameters: _fishQuery(chat),
        data: {'fishAddKey': key},
      );
      return FishConfig.fromJson(asJsonMap(res.data), chat: chat);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<FishConfig> clearFishKeys({String? chat}) async {
    try {
      final res = await _dio.put<dynamic>(
        ApiEndpoints.settings,
        queryParameters: _fishQuery(chat),
        data: {'fishClearKeys': true},
      );
      return FishConfig.fromJson(asJsonMap(res.data), chat: chat);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<FishConfig> setFishModel(String? modelo, {String? chat}) async {
    try {
      final res = await _dio.put<dynamic>(
        ApiEndpoints.settings,
        queryParameters: _fishQuery(chat),
        data: {'fishModelo': modelo ?? ''},
      );
      return FishConfig.fromJson(asJsonMap(res.data), chat: chat);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> setFishVoice({required String chat, String? voz}) async {
    try {
      await _dio.put<dynamic>(
        ApiEndpoints.settings,
        queryParameters: {'chat': chat},
        data: {'chat': chat, 'fishVoz': voz ?? ''},
      );
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<FishConfig> saveFishFavorite(FishVoice voice, {String? chat}) async {
    try {
      final res = await _dio.put<dynamic>(
        ApiEndpoints.settings,
        queryParameters: _fishQuery(chat),
        data: {
          'fishFavoriteVoice': {
            'id': voice.id,
            'titulo': voice.titulo,
            'idiomas': voice.idiomas,
          },
        },
      );
      return FishConfig.fromJson(asJsonMap(res.data), chat: chat);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<FishConfig> removeFishFavorite(String voiceId, {String? chat}) async {
    try {
      final res = await _dio.put<dynamic>(
        ApiEndpoints.settings,
        queryParameters: _fishQuery(chat),
        data: {'fishRemoveVoice': voiceId},
      );
      return FishConfig.fromJson(asJsonMap(res.data), chat: chat);
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<List<FishVoice>> searchFishVoices(String query) async {
    try {
      final res = await _dio.get<dynamic>(
        ApiEndpoints.settings,
        queryParameters: {'fishVoices': query},
      );
      final data = asJsonMap(res.data);
      if (data.containsKey('fishVoices')) {
        return asJsonMapList(data['fishVoices'])
            .map(FishVoice.fromJson)
            .toList();
      }

      // Compatibilidad con versiones anteriores del bot que exponían la
      // búsqueda solo en /api/fish/voices.
      try {
        final legacy = await _dio.get<dynamic>(
          ApiEndpoints.fishVoices,
          queryParameters: {'q': query},
        );
        final legacyData = asJsonMap(legacy.data);
        if (legacyData.containsKey('voices')) {
          return asJsonMapList(legacyData['voices'])
              .map(FishVoice.fromJson)
              .toList();
        }
      } on DioException catch (e) {
        if (e.response?.statusCode != 404) rethrow;
      }

      throw const AppException(
        message:
            'El bot en ejecución no tiene la búsqueda de voces actualizada. Actualiza y reinicia el bot en Termux.',
      );
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<List<LogEntry>> getLogs({LogLevel? level, int? since}) async {
    try {
      final res = await _dio.get<dynamic>(
        ApiEndpoints.logs,
        queryParameters: {
          if (level != null) 'level': level.name,
          'since': ?since,
        },
      );
      final data = res.data;
      final list = data is List
          ? data
          : asJsonMap(data)['logs'] ?? asJsonMap(data)['data'];
      return asJsonMapList(list).map(LogEntry.fromJson).toList();
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<List<RvcModel>> getRvcModels() async {
    try {
      final res = await _dio.get<dynamic>(ApiEndpoints.rvc);
      return asJsonMapList(asJsonMap(res.data)['models'])
          .map(RvcModel.fromJson)
          .toList();
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<RvcModel?> uploadRvcModel({
    required String filePath,
    required String filename,
    required String nombre,
    bool sobrescribir = false,
    ProgressCallback? onSendProgress,
  }) async {
    try {
      final formData = FormData.fromMap({
        'file': await MultipartFile.fromFile(filePath, filename: filename),
      });
      final res = await _dio.post<dynamic>(
        ApiEndpoints.rvc,
        queryParameters: {
          'nombre': nombre,
          if (sobrescribir) 'sobrescribir': '1',
        },
        data: formData,
        onSendProgress: onSendProgress,
      );
      final data = asJsonMap(res.data);
      final model = data['model'];
      return model is Map ? RvcModel.fromJson(asJsonMap(model)) : null;
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> deleteRvcModel(String nombre) async {
    try {
      await _dio.delete<dynamic>(ApiEndpoints.rvcModel(nombre));
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<UploadedMedia> uploadMedia({
    required String filePath,
    required String filename,
    ProgressCallback? onSendProgress,
    CancelToken? cancelToken,
  }) async {
    try {
      final formData = FormData.fromMap({
        'file': await MultipartFile.fromFile(filePath, filename: filename),
      });
      final res = await _dio.post<dynamic>(
        ApiEndpoints.media,
        data: formData,
        onSendProgress: onSendProgress,
        cancelToken: cancelToken,
      );
      return UploadedMedia.fromJson(asJsonMap(res.data));
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  @override
  Future<void> downloadMedia({
    required String urlOrPath,
    required String savePath,
    ProgressCallback? onReceiveProgress,
    CancelToken? cancelToken,
  }) async {
    try {
      final resolved = resolveMediaUrl(urlOrPath);
      await _dio.download(
        resolved,
        savePath,
        onReceiveProgress: onReceiveProgress,
        cancelToken: cancelToken,
      );
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }
}
