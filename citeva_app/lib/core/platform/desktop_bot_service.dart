import 'dart:io';

import 'package:flutter/services.dart';

import 'platform_info.dart';

/// Ejecuta la instalación y el arranque del bot directamente en Linux,
/// Windows o macOS, usando la carpeta elegida como directorio de trabajo.
class DesktopBotService {
  static const String defaultRepoUrl =
      'https://github.com/GroverAEP/bot-stickers.git';

  static String get _npm => Platform.isWindows ? 'npm.cmd' : 'npm';

  static Future<bool> _hasCommand(String command) async {
    try {
      final result = await Process.run(Platform.isWindows ? 'where' : 'which', [
        command,
      ]);
      return result.exitCode == 0;
    } catch (_) {
      return false;
    }
  }

  Future<String> missingToolsHint() async {
    final missing = <String>[];
    for (final tool in ['git', 'node', 'npm']) {
      if (!await _hasCommand(tool)) missing.add(tool);
    }
    if (missing.isEmpty) return '';
    final install = switch (PlatformInfo.osName) {
      'Windows' => 'winget install Git.Git OpenJS.NodeJS.LTS Gyan.FFmpeg',
      'macOS' => 'brew install git node ffmpeg',
      _ => 'sudo pacman -S --needed git nodejs npm ffmpeg python poppler',
    };
    return 'Faltan: ${missing.join(', ')}. Instala con:\n$install';
  }

  Future<void> installAndStartBot({
    required String folderPath,
    String repoUrl = defaultRepoUrl,
    int port = 3000,
    String? githubToken,
    bool includeHuggingFace = false,
    bool includeOllama = false,
    bool includePlaywright = false,
    bool includeChangeVoice = false,
  }) async {
    final hint = await missingToolsHint();
    if (hint.isNotEmpty) {
      throw PlatformException(code: 'MISSING_TOOLS', message: hint);
    }

    final dir = Directory(folderPath);
    await dir.create(recursive: true);

    final gitDir = Directory('$folderPath${Platform.pathSeparator}.git');
    if (!await gitDir.exists()) {
      await _run('git', ['clone', repoUrl, folderPath], folderPath);
    } else {
      await _run('git', ['pull', '--ff-only'], folderPath, allowFailure: true);
    }

    if (!await Directory('$folderPath${Platform.pathSeparator}node_modules')
        .exists()) {
      await _run(_npm, [
        'ci',
        '--ignore-scripts',
        '--omit=peer',
        '--omit=optional',
      ], folderPath);
    }

    if (includeHuggingFace) {
      await _run(
        _npm,
        [
          'install',
          '@huggingface/transformers',
          '--ignore-scripts',
          '--omit=peer',
        ],
        folderPath,
        allowFailure: true,
      );
    }

    await startBot(folderPath: folderPath, port: port);
  }

  Future<void> startBot({
    required String folderPath,
    int port = 3000,
    bool autoGitPull = true,
  }) async {
    final dir = Directory(folderPath);
    if (!await dir.exists()) {
      throw PlatformException(
        code: 'FOLDER_NOT_FOUND',
        message: 'La carpeta no existe: $folderPath',
      );
    }
    final gitDir = Directory('$folderPath${Platform.pathSeparator}.git');
    if (autoGitPull && await gitDir.exists()) {
      await _run('git', ['pull', '--ff-only'], folderPath, allowFailure: true);
    }

    await stopBot(folderPath);

    final env = Map<String, String>.from(Platform.environment);
    env['PORT'] = '$port';
    env['CITEVA_API_PORT'] = '$port';
    env['CITEVA_API_HEADLESS'] = '1';

    final process = await Process.start(
      _npm,
      ['run', 'start'],
      workingDirectory: folderPath,
      environment: env,
      mode: ProcessStartMode.detached,
    );
    await File('$folderPath${Platform.pathSeparator}.citeva.pid')
        .writeAsString('${process.pid}');
  }

  /// Borra la sesión de WhatsApp y vuelve a arrancar el bot en la carpeta.
  Future<void> restartWithReset({
    required String folderPath,
    int port = 3000,
  }) async {
    await stopBot(folderPath);
    await _run(_npm, ['run', 'reset'], folderPath, allowFailure: true);
    await startBot(folderPath: folderPath, port: port, autoGitPull: false);
  }

  Future<void> stopBot(String folderPath) async {
    final pidFile = File('$folderPath${Platform.pathSeparator}.citeva.pid');
    if (!await pidFile.exists()) return;
    final pid = int.tryParse((await pidFile.readAsString()).trim());
    if (pid != null) {
      try {
        if (Platform.isWindows) {
          await Process.run('taskkill', ['/PID', '$pid', '/T', '/F']);
        } else {
          await Process.run('pkill', ['-TERM', '-P', '$pid']);
          Process.killPid(pid, ProcessSignal.sigterm);
        }
      } catch (_) {}
    }
    try {
      await pidFile.delete();
    } catch (_) {}
  }

  Future<void> openFolder(String folderPath) async {
    if (Platform.isWindows) {
      await Process.start('explorer', [folderPath]);
    } else if (Platform.isMacOS) {
      await Process.start('open', [folderPath]);
    } else {
      await Process.start('xdg-open', [folderPath]);
    }
  }

  Future<ProcessResult> _run(
    String executable,
    List<String> args,
    String workingDirectory, {
    bool allowFailure = false,
  }) async {
    final result = await Process.run(
      executable,
      args,
      workingDirectory: workingDirectory,
      runInShell: Platform.isWindows,
    );
    if (result.exitCode != 0 && !allowFailure) {
      final error = '${result.stderr}'.trim();
      throw PlatformException(
        code: 'COMMAND_FAILED',
        message:
            '$executable ${args.join(' ')} falló.\n${error.isEmpty ? result.stdout : error}',
      );
    }
    return result;
  }
}
