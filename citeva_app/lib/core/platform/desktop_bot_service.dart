import 'dart:io';

import 'package:flutter/services.dart';

import 'platform_info.dart';

/// Ejecuta la instalación y el arranque del bot directamente en Linux,
/// Windows o macOS, usando la carpeta elegida como directorio de trabajo.
class DesktopBotService {
  DesktopBotService({this.onCommand});

  /// Recibe cada comando que se ejecuta para mostrarlo en la consola de la app.
  final void Function(String)? onCommand;

  static const String defaultRepoUrl =
      'https://github.com/GroverAEP/bot-stickers.git';

  static String get _npm => Platform.isWindows ? 'npm.cmd' : 'npm';

  void _log(String line) => onCommand?.call(line);

  /// Convierte carpetas relativas o con `~` en una ruta usable por Process.
  static String resolveFolderPath(String folderPath) {
    var value = folderPath.trim().replaceAll('\\', '/');
    final home =
        Platform.environment['HOME'] ??
        Platform.environment['USERPROFILE'] ??
        '';
    if (value == '~') value = home;
    if (value.startsWith('~/')) value = '$home/${value.substring(2)}';
    if (value.isEmpty) value = home;
    if (Platform.isWindows) {
      if (!RegExp(r'^[A-Za-z]:[\\/]').hasMatch(value) &&
          !value.startsWith('/')) {
        value = '$home\\$value';
      }
      return value.replaceAll('/', '\\');
    }
    if (!value.startsWith('/')) value = '$home/$value';
    return value;
  }

  Future<bool> _hasCommand(String command) async {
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

    final target = resolveFolderPath(folderPath);
    final dir = Directory(target);
    await dir.create(recursive: true);

    final gitDir = Directory('$target${Platform.pathSeparator}.git');
    if (!await gitDir.exists()) {
      await _run('git', ['clone', repoUrl, target], target);
    } else {
      await _run('git', ['pull', '--ff-only'], target, allowFailure: true);
    }

    if (!await Directory('$target${Platform.pathSeparator}node_modules')
        .exists()) {
      await _run(_npm, [
        'ci',
        '--ignore-scripts',
        '--omit=peer',
        '--omit=optional',
      ], target);
    }

    if (includeHuggingFace) {
      try {
        await installHuggingFace(folderPath: target);
      } catch (_) {}
    }
    if (includeOllama) {
      try {
        await installOllama(folderPath: target);
      } catch (_) {}
    }
    if (includePlaywright) {
      try {
        await installPlaywright(folderPath: target);
      } catch (_) {}
    }
    if (includeChangeVoice) {
      try {
        await installChangeVoice(folderPath: target);
      } catch (_) {}
    }

    await startBot(folderPath: target, port: port);
  }

  Future<void> installHuggingFace({required String folderPath}) async {
    final target = resolveFolderPath(folderPath);
    if (!await Directory(target).exists()) {
      throw PlatformException(
        code: 'FOLDER_NOT_FOUND',
        message: 'La carpeta no existe: $target',
      );
    }
    await _run(_npm, [
      'install',
      '@huggingface/transformers',
      '--ignore-scripts',
      '--omit=peer',
    ], target);
  }

  Future<bool> _ollamaResponds({int timeoutMs = 900}) async {
    final client = HttpClient()
      ..connectionTimeout = Duration(milliseconds: timeoutMs);
    try {
      final request = await client
          .getUrl(Uri.parse('http://127.0.0.1:11434/api/tags'))
          .timeout(Duration(milliseconds: timeoutMs));
      final response = await request.close().timeout(
        Duration(milliseconds: timeoutMs),
      );
      await response.drain<void>();
      return response.statusCode == 200;
    } catch (_) {
      return false;
    } finally {
      client.close(force: true);
    }
  }

  Future<void> _ensureOllamaRunning({String folderPath = ''}) async {
    if (await _ollamaResponds()) return;
    final env = Map<String, String>.from(Platform.environment);
    env['OLLAMA_NUM_PARALLEL'] ??= '1';
    env['OLLAMA_MAX_LOADED_MODELS'] ??= '1';
    env['OLLAMA_HOST'] ??= '127.0.0.1:11434';
    if (Platform.isWindows) {
      await Process.start('ollama', ['serve'], mode: ProcessStartMode.detached);
    } else {
      await Process.start(
        'ollama',
        ['serve'],
        workingDirectory: folderPath.isEmpty ? null : folderPath,
        environment: env,
        mode: ProcessStartMode.detached,
      );
    }
    for (var i = 0; i < 50; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 500));
      if (await _ollamaResponds()) return;
    }
    throw PlatformException(
      code: 'OLLAMA_START_FAILED',
      message: 'Ollama no respondió en http://127.0.0.1:11434. Revisa que "ollama serve" pueda ejecutarse.',
    );
  }

  Future<void> installOllama({
    required String folderPath,
    String? model,
  }) async {
    final target = resolveFolderPath(folderPath);
    if (!await Directory(target).exists()) {
      await Directory(target).create(recursive: true);
    }
    if (!await _hasCommand('ollama')) {
      if (Platform.isWindows) {
        throw PlatformException(
          code: 'OLLAMA_NOT_INSTALLED',
          message: 'Ollama no está instalado. Instálalo con: winget install Ollama.Ollama',
        );
      }
      await _run(
        'sh',
        ['-c', 'curl -fsSL https://ollama.com/install.sh | sh'],
        target,
        allowFailure: true,
      );
      if (!await _hasCommand('ollama')) {
        throw PlatformException(
          code: 'OLLAMA_NOT_INSTALLED',
          message: 'No se pudo instalar Ollama automáticamente. Instálalo desde https://ollama.com/download y vuelve a intentarlo.',
        );
      }
    }
    await _ensureOllamaRunning(folderPath: target);
    final limpio = model?.trim() ?? '';
    if (limpio.isNotEmpty) {
      await _run('ollama', ['pull', limpio], target);
    }
  }

  Future<void> installPlaywright({required String folderPath}) async {
    final target = resolveFolderPath(folderPath);
    if (!await Directory(target).exists()) {
      throw PlatformException(
        code: 'FOLDER_NOT_FOUND',
        message: 'La carpeta no existe: $target',
      );
    }
    final python = Platform.isWindows ? 'python' : 'python3';
    await _run(
      python,
      ['-m', 'pip', 'install', '-r', 'requirements-anime.txt'],
      target,
      allowFailure: true,
    );
    await _run(python, ['-m', 'playwright', 'install', 'chromium'], target);
  }

  Future<void> installChangeVoice({required String folderPath}) async {
    final target = resolveFolderPath(folderPath);
    final script = File(
      '$target${Platform.pathSeparator}changevoice${Platform.pathSeparator}setup.sh',
    );
    if (!await script.exists()) {
      throw PlatformException(
        code: 'SETUP_NOT_FOUND',
        message: 'No se encontró changevoice/setup.sh en $target',
      );
    }
    await _run(
      Platform.isWindows ? 'bash' : 'bash',
      ['changevoice/setup.sh'],
      target,
      environment: {'TORCH_CPU': '1'},
    );
  }

  Future<void> startBot({
    required String folderPath,
    int port = 3000,
    bool autoGitPull = true,
  }) async {
    final target = resolveFolderPath(folderPath);
    final dir = Directory(target);
    if (!await dir.exists()) {
      throw PlatformException(
        code: 'FOLDER_NOT_FOUND',
        message: 'La carpeta no existe: $target',
      );
    }
    final gitDir = Directory('$target${Platform.pathSeparator}.git');
    if (autoGitPull && await gitDir.exists()) {
      await _run('git', ['pull', '--ff-only'], target, allowFailure: true);
    }

    await stopBot(target);

    final env = Map<String, String>.from(Platform.environment);
    env['PORT'] = '$port';
    env['CITEVA_API_PORT'] = '$port';
    env['CITEVA_API_HEADLESS'] = '1';

    _log('cd "$target"');
    _log('PORT=$port $_npm run start');
    final process = await Process.start(
      _npm,
      ['run', 'start'],
      workingDirectory: target,
      environment: env,
      mode: ProcessStartMode.detached,
    );
    await File('$target${Platform.pathSeparator}.citeva.pid')
        .writeAsString('${process.pid}');
  }

  /// Borra la sesión de WhatsApp y vuelve a arrancar el bot en la carpeta.
  Future<void> restartWithReset({
    required String folderPath,
    int port = 3000,
  }) async {
    final target = resolveFolderPath(folderPath);
    await stopBot(target);
    await _run(_npm, ['run', 'reset'], target, allowFailure: true);
    await startBot(folderPath: target, port: port, autoGitPull: false);
  }

  Future<void> stopBot(String folderPath) async {
    final target = resolveFolderPath(folderPath);
    final pidFile = File('$target${Platform.pathSeparator}.citeva.pid');
    if (!await pidFile.exists()) return;
    final pid = int.tryParse((await pidFile.readAsString()).trim());
    if (pid != null) {
      _log('deteniendo proceso $pid');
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
    final target = resolveFolderPath(folderPath);
    if (Platform.isWindows) {
      await Process.start('explorer', [target]);
    } else if (Platform.isMacOS) {
      await Process.start('open', [target]);
    } else {
      await Process.start('xdg-open', [target]);
    }
  }

  /// Ejecuta un comando libre del usuario dentro de la carpeta elegida y
  /// devuelve la salida combinada de stdout y stderr.
  Future<String> runCommand(
    String command, {
    required String folderPath,
  }) async {
    final target = resolveFolderPath(folderPath);
    if (!await Directory(target).exists()) {
      throw PlatformException(
        code: 'FOLDER_NOT_FOUND',
        message: 'La carpeta no existe: $target',
      );
    }
    final limpio = command.trim();
    if (limpio.isEmpty) return '';
    _log('cd "$target"');
    _log(limpio);
    final result = Platform.isWindows
        ? await Process.run(
            'cmd',
            ['/c', limpio],
            workingDirectory: target,
            runInShell: true,
          )
        : await Process.run(
            'bash',
            ['-lc', limpio],
            workingDirectory: target,
          );
    final salida = '${result.stdout}${result.stderr}'.trim();
    if (result.exitCode != 0 && salida.isEmpty) {
      return 'El comando terminó con código ${result.exitCode}.';
    }
    return salida.isEmpty ? 'El comando terminó sin salida.' : salida;
  }

  Future<ProcessResult> _run(
    String executable,
    List<String> args,
    String workingDirectory, {
    bool allowFailure = false,
    Map<String, String>? environment,
  }) async {
    _log('cd "$workingDirectory" && $executable ${args.join(' ')}');
    final result = await Process.run(
      executable,
      args,
      workingDirectory: workingDirectory,
      environment: environment == null
          ? null
          : {...Platform.environment, ...environment},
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
