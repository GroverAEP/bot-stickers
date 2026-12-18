import 'package:dio/dio.dart';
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

abstract class BotRepository {
  Future<HealthInfo> getHealth();
  Future<BotStatus> getStatus();
  Future<String?> getQr();
  Future<String> requestPairingCode(String phone);
  Future<void> restartBot();
  Future<void> logoutSession();
  Future<void> stopBot();
  Future<void> startOllama();
  Future<void> stopOllama();

  Future<List<CommandDef>> getCommands();
  Future<List<ChatInfo>> getChats();
  Future<CommandResult> runCommand({
    required String chat,
    required String command,
    List<String> args = const [],
    List<String> mediaIds = const [],
    String? replyTo,
  });
  Future<void> cancelCommand(String id);
  Future<List<CommandResult>> getResults();

  Future<List<ChatAccess>> getAccess();
  Future<void> addAccess({required String chat, required String jid});
  Future<void> removeAccess({required String chat, required String jid});
  Future<void> clearChatAccess(String chat);

  Future<BotSettings> getSettings({String? chat});
  Future<BotSettings> updateSettings(BotSettings settings);

  Future<FishConfig> getFishConfig({String? chat});
  Future<FishConfig> addFishKey(String key, {String? chat});
  Future<FishConfig> clearFishKeys({String? chat});
  Future<FishConfig> setFishModel(String? modelo, {String? chat});
  Future<void> setFishVoice({required String chat, String? voz});
  Future<FishConfig> saveFishFavorite(FishVoice voice, {String? chat});
  Future<FishConfig> removeFishFavorite(String voiceId, {String? chat});
  Future<List<FishVoice>> searchFishVoices(String query);

  Future<List<RvcModel>> getRvcModels();
  Future<RvcModel?> uploadRvcModel({
    required String filePath,
    required String filename,
    required String nombre,
    bool sobrescribir = false,
    ProgressCallback? onSendProgress,
  });
  Future<void> deleteRvcModel(String nombre);

  Future<List<LogEntry>> getLogs({LogLevel? level, int? since});

  Future<UploadedMedia> uploadMedia({
    required String filePath,
    required String filename,
    ProgressCallback? onSendProgress,
    CancelToken? cancelToken,
  });

  Future<void> downloadMedia({
    required String urlOrPath,
    required String savePath,
    ProgressCallback? onReceiveProgress,
    CancelToken? cancelToken,
  });

  String resolveMediaUrl(String urlOrPath);
}
