import 'dart:convert';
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

  String _gitAuthSnippet(String? githubToken) {
    final token = githubToken?.trim() ?? '';
    if (token.isEmpty) return 'git';
    final b64 = base64Encode(utf8.encode('x-access-token:$token'));
    return 'git -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $b64"';
  }

  /// Instala dependencias (Node, FFmpeg, Git, yt-dlp, Ollama), realiza
  /// `git clone`/`git pull` en la carpeta del proyecto y levanta Ollama + Citeva.
  Future<void> installAndStartBot({
    String repoUrl = defaultRepoUrl,
    String folderName = defaultFolder,
    String? githubToken,
    bool startOllama = true,
  }) async {
    final safeFolder = folderName.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '');
    final safeRepo = repoUrl.trim();
    final gitCmd = _gitAuthSnippet(githubToken);

    final ollamaSnippet = startOllama
        ? '''
if ! command -v ollama >/dev/null 2>&1; then
  pkg install -y ollama || true
fi
if command -v ollama >/dev/null 2>&1; then
  mkdir -p data
  if ! pgrep -f "ollama serve" >/dev/null 2>&1; then
    OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 nohup ollama serve > data/ollama.log 2>&1 &
    sleep 2
  fi
fi
'''
        : '';

    final script = '''
set -e
echo "=== Citeva: preparando entorno en Termux ==="
if ! command -v node >/dev/null 2>&1 || ! command -v ffmpeg >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1; then
  pkg update -y && pkg upgrade -y
  pkg install -y git nodejs-lts ffmpeg python ollama || pkg install -y git nodejs-lts ffmpeg python
  pip install -U yt-dlp || true
fi
cd "\$HOME"
if [ ! -d "$safeFolder/.git" ]; then
  $gitCmd clone "$safeRepo" "$safeFolder"
  cd "\$HOME/$safeFolder"
else
  cd "\$HOME/$safeFolder"
  $gitCmd pull --ff-only || true
fi
if [ ! -d "node_modules" ]; then
  npm ci --ignore-scripts --omit=peer
fi
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock || true
$ollamaSnippet
pkill -f "index.js" >/dev/null 2>&1 || true
echo "=== Iniciando Citeva Bot + Ollama ==="
CITEVA_API_HEADLESS=1 node index.js
''';
    await runScript(
      script: script,
      background: false,
      sessionAction: '0',
    );
  }

  /// Ejecuta `git pull` en la carpeta del proyecto y levanta ambos servidores
  /// locales: Ollama (`127.0.0.1:11434`) y Citeva Bot (`127.0.0.1:3000`).
  Future<void> startBot({
    String folderName = defaultFolder,
    String repoUrl = defaultRepoUrl,
    String? githubToken,
    bool autoGitPull = true,
    bool startOllama = true,
    bool background = true,
  }) async {
    final safeFolder = folderName.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '');
    final safeRepo = repoUrl.trim();
    final gitCmd = _gitAuthSnippet(githubToken);

    final pullBlock = autoGitPull
        ? '''
if [ ! -d "\$HOME/$safeFolder/.git" ]; then
  cd "\$HOME"
  $gitCmd clone "$safeRepo" "$safeFolder"
fi
cd "\$HOME/$safeFolder" || exit 1
$gitCmd pull --ff-only || true
if [ ! -d "node_modules" ]; then
  npm ci --ignore-scripts --omit=peer
fi
'''
        : '''
cd "\$HOME/$safeFolder" || exit 1
''';

    final ollamaBlock = startOllama
        ? '''
if command -v ollama >/dev/null 2>&1; then
  mkdir -p data
  if ! pgrep -f "ollama serve" >/dev/null 2>&1; then
    OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 nohup ollama serve > data/ollama.log 2>&1 &
    sleep 1
  fi
fi
'''
        : '';

    final script = '''
$pullBlock
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock || true
$ollamaBlock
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

  Future<void> startOllamaOnly({String folderName = defaultFolder}) async {
    final safeFolder = folderName.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '');
    final script = '''
cd "\$HOME/$safeFolder" 2>/dev/null || cd "\$HOME"
mkdir -p data
if command -v ollama >/dev/null 2>&1; then
  if ! pgrep -f "ollama serve" >/dev/null 2>&1; then
    OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 nohup ollama serve > data/ollama.log 2>&1 &
    sleep 1
  fi
fi
''';
    await runScript(script: script, background: true, sessionAction: '2');
  }

  Future<void> stopBot() async {
    await runScript(
      script:
          'pkill -f "index.js" >/dev/null 2>&1 || true; pkill -f "ollama serve" >/dev/null 2>&1 || true',
      background: true,
      sessionAction: '2',
    );
  }
}
