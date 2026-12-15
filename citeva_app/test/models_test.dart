import 'package:citeva_app/shared/models/access_entry.dart';
import 'package:citeva_app/shared/models/bot_settings.dart';
import 'package:citeva_app/shared/models/bot_status.dart';
import 'package:citeva_app/shared/models/command_result.dart';
import 'package:citeva_app/shared/models/health_info.dart';
import 'package:citeva_app/shared/models/log_entry.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('Typed models serialization', () {
    test('HealthInfo parses server payload', () {
      final info = HealthInfo.fromJson({
        'ok': true,
        'version': '2.4.0',
        'uptime': 3600,
        'prefix': '.',
        'number': '+51928250746',
        'activeCommands': 37,
      });
      expect(info.ok, isTrue);
      expect(info.version, '2.4.0');
      expect(info.uptimeSeconds, 3600);
      expect(info.prefix, '.');
      expect(info.number, '+51928250746');
      expect(info.activeCommands, 37);
    });

    test('BotStatus parses metrics, disk and services', () {
      final status = BotStatus.fromJson({
        'connected': true,
        'number': '+51928250746',
        'uptime': 7200,
        'metrics': {'cpu': 12.5, 'ram': 340, 'commands': 42, 'stickers': 15},
        'disk': {'usedPercent': 40.0, 'freeGb': 20.5},
        'services': {
          'ffmpeg': {'available': true, 'detail': 'v7.1'},
          'yt-dlp': false,
        },
      });

      expect(status.connectionState, WhatsAppConnectionState.connected);
      expect(status.cpuPercent, 12.5);
      expect(status.ramMb, 340);
      expect(status.commandsExecuted, 42);
      expect(status.services.length, 2);
      expect(status.services.first.available, isTrue);
    });

    test('CommandResult parses media list', () {
      final result = CommandResult.fromJson({
        'id': 'run_123',
        'status': 'success',
        'command': 'cortar',
        'chat': '123@g.us',
        'message': 'Video cortado',
        'createdAt': '2026-11-30T22:00:00Z',
        'media': [
          {'type': 'video', 'url': '/media/out.mp4'},
        ],
      });
      expect(result.status, CommandRunStatus.success);
      expect(result.media.single.type, ResultMediaType.video);
      expect(result.media.single.url, '/media/out.mp4');
    });

    test('AccessUser represents permanent access without expiry', () {
      const user = AccessUser(jid: '51999@s.whatsapp.net', name: 'Ana');
      expect(user.toJson(), {
        'jid': '51999@s.whatsapp.net',
        'name': 'Ana',
      });

      final parsed = AccessUser.fromJson({
        'jid': '51999@s.whatsapp.net',
        'name': 'Ana',
      });
      expect(parsed, user);
    });

    test('BotSettings round-trips toJson/fromJson', () {
      const original = BotSettings(
        chatId: '123@g.us',
        prefijo: '!',
        soloMiChat: false,
        calidadSticker: 60,
        kickVotos: 20,
        ollamaModelo: 'qwen2.5:0.5b',
        iaMaxPalabras: 40,
        iaNumCtx: 512,
        iaNumThread: 4,
        iaKeepAlive: '5m',
      );
      final parsed = BotSettings.fromJson(original.toJson(), chatId: '123@g.us');
      expect(parsed, original);
    });

    test('LogEntry parses unix seconds timestamp', () {
      final entry = LogEntry.fromJson({
        'level': 'warn',
        'message': 'Reconectando Baileys',
        'ts': 1733000000,
      });
      expect(entry.level, LogLevel.warn);
      expect(entry.message, 'Reconectando Baileys');
    });
  });
}
