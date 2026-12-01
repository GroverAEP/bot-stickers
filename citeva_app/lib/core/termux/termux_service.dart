import 'dart:io';
import 'package:flutter/services.dart';

class TermuxService {
  static const MethodChannel _channel = MethodChannel('com.citeva.app/termux');

  static const String defaultRepoUrl =
      'https://github.com/GroverAEP/bot-stickers.git';
  static const String defaultFolder = 'bot-stickers';
  static const String termuxAllowExternalCmd =
      'mkdir -p ~/.termux && grep -q "allow-external-apps" ~/.termux/termux.properties 2>/dev/null || echo "allow-external-apps = true" >> ~/.termux/termux.properties && termux-reload-settings';

  Future<bool> isTermuxInstalled() async {
    if (!Platform.isAndroid) return false;
    try {
      return await _channel.invokeMethod<bool>('isTermuxInstalled') ?? false;
    } catch (_) {
      return false;
    }
  }

  Future<bool> hasRunCommandPermission() async {
    if (!Platform.isAndroid) return false;
    try {
      return await _channel.invokeMethod<bool>('hasRunCommandPermission') ??
          false;
    } catch (_) {
      return false;
    }
  }

  Future<bool> requestRunCommandPermission() async {
    if (!Platform.isAndroid) return false;
    try {
      return await _channel.invokeMethod<bool>('requestRunCommandPermission') ??
          false;
    } catch (_) {
      return false;
    }
  }

  Future<void> openTermux() async {
    if (!Platform.isAndroid) return;
    await _channel.invokeMethod<bool>('openTermux');
  }

  Future<void> runScript({
    required String script,
    String workdir = '/data/data/com.termux/files/home',
    bool background = false,
    String sessionAction = '0',
  }) async {
    if (!Platform.isAndroid) {
      throw PlatformException(
        code: 'UNSUPPORTED_PLATFORM',
        message: 'La automatización con Termux solo está disponible en Android.',
      );
    }
    await _channel.invokeMethod<bool>('runTermuxCommand', {
      'script': script,
      'workdir': workdir,
      'background': background,
      'sessionAction': sessionAction,
    });
  }

  /// Instala dependencias faltantes (Node, FFmpeg, Git, yt-dlp, Ollama),
  /// clona/prepara el repositorio y arranca el bot con el puente local en
  /// 127.0.0.1:3000.
  Future<void> installAndStartBot({
    String repoUrl = defaultRepoUrl,
    String folderName = defaultFolder,
  }) async {
    final safeFolder = folderName.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '');
    final safeRepo = repoUrl.trim();
    final script = '''
set -e
echo "=== Citeva: preparando entorno en Termux ==="
if ! command -v node >/dev/null 2>&1 || ! command -v ffmpeg >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1; then
  pkg update -y && pkg upgrade -y
  pkg install -y git nodejs-lts ffmpeg python
  pip install -U yt-dlp || true
fi
# Ollama es opcional: solo se instala si el paquete existe en el repositorio.
command -v ollama >/dev/null 2>&1 || pkg install -y ollama >/dev/null 2>&1 || true
cd "\$HOME"
if [ ! -d "$safeFolder/.git" ]; then
  git clone "$safeRepo" "$safeFolder"
fi
cd "\$HOME/$safeFolder"
if [ ! -d "node_modules" ]; then
  npm ci --ignore-scripts --omit=peer
fi
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock || true
pkill -f "index.js" >/dev/null 2>&1 || true
echo "=== Iniciando Citeva Bot en 127.0.0.1:3000 ==="
CITEVA_API_HEADLESS=1 node index.js
''';
    await runScript(
      script: script,
      background: false,
      sessionAction: '0',
    );
  }

  /// Inicia directamente el bot ya instalado en Termux en segundo plano o sesión.
  Future<void> startBot({
    String folderName = defaultFolder,
    bool background = true,
  }) async {
    final safeFolder = folderName.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '');
    final script = '''
cd "\$HOME/$safeFolder" || exit 1
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock || true
pkill -f "index.js" >/dev/null 2>&1 || true
CITEVA_API_HEADLESS=1 nohup node index.js > citeva-termux.log 2>&1 &
sleep 1
''';
    await runScript(
      script: script,
      background: background,
      sessionAction: background ? '2' : '0',
    );
  }

  Future<void> stopBot() async {
    await runScript(
      script: 'pkill -f "index.js" >/dev/null 2>&1 || true',
      background: true,
      sessionAction: '2',
    );
  }
}
