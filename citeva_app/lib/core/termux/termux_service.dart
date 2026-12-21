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
        message:
            'La automatización con Termux solo está disponible en Android.',
      );
    }
    await _channel.invokeMethod<bool>('runTermuxCommand', {
      'script': script,
      'workdir': workdir,
      'background': background,
      'sessionAction': sessionAction,
    });
  }

  String _gitAuthSnippet(String repoUrl, String? githubToken) {
    final token = githubToken?.trim() ?? '';
    // El repositorio público no necesita credenciales: así no se envía ni se
    // gasta el token de GitHub en clones/actualizaciones innecesarias.
    if (token.isEmpty || isPublicDefaultRepo(repoUrl)) return 'git';
    final b64 = base64Encode(utf8.encode('x-access-token:$token'));
    return 'git -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $b64"';
  }

  /// Indica si la URL corresponde al repositorio público por defecto.
  static bool isPublicDefaultRepo(String repoUrl) {
    String normalize(String value) {
      var clean = value.trim().toLowerCase();
      while (clean.endsWith('/')) {
        clean = clean.substring(0, clean.length - 1);
      }
      if (clean.endsWith('.git')) {
        clean = clean.substring(0, clean.length - 4);
      }
      return clean;
    }

    if (normalize(repoUrl) == normalize(defaultRepoUrl)) return true;
    // Acepta también la URL sin .git o con http/https.
    return normalize(repoUrl).replaceFirst(RegExp(r'^https?://'), '') ==
        normalize(defaultRepoUrl).replaceFirst(RegExp(r'^https?://'), '');
  }

  /// Genera una variable `TARGET` con la carpeta elegida. Acepta rutas
  /// absolutas o rutas relativas a `$HOME` (por ejemplo `storage/shared/bot`).
  static String targetSetup(String folderName) {
    final raw = folderName.trim().replaceAll('\\', '/');
    if (raw.startsWith('/')) {
      final escaped = raw.replaceAll("'", "'\\''");
      return "TARGET='$escaped'\n";
    }
    final parts = raw
        .split('/')
        .where((p) => p.isNotEmpty && p != '.' && p != '..');
    return 'TARGET="\$HOME/${parts.join('/')}"\n';
  }

  /// Envía al panel las líneas ejecutables de un script (sin vacías ni `set -e`).
  static void _reportScript(String script, void Function(String)? onCommand) {
    if (onCommand == null) return;
    for (final raw in script.split('\n')) {
      final line = raw.trim();
      if (line.isEmpty || line == 'set -e' || line.startsWith('#')) continue;
      onCommand(line);
    }
  }

  /// Instala la base completa para medios y stickers (Node.js, FFmpeg,
  /// poppler, yt-dlp y dependencias npm sin modelos pesados). Los componentes
  /// pesados (Ollama, Hugging Face ONNX, Playwright y cambiador de voz) solo se
  /// instalan si el usuario los confirma explícitamente.
  Future<void> installAndStartBot({
    String repoUrl = defaultRepoUrl,
    String folderName = defaultFolder,
    int port = 3000,
    String? githubToken,
    bool includeOllama = false,
    bool includeHuggingFace = false,
    bool includePlaywright = false,
    bool includeChangeVoice = false,
    void Function(String)? onCommand,
  }) async {
    final safeRepo = repoUrl.trim();
    final safePort = port.clamp(1024, 65535);
    final gitCmd = _gitAuthSnippet(safeRepo, githubToken);
    final target = targetSetup(folderName);

    final optionalInstall = StringBuffer();
    if (includeHuggingFace) {
      optionalInstall.writeln(
        'npm install @huggingface/transformers --ignore-scripts --omit=peer || true',
      );
    }
    if (includeOllama) {
      optionalInstall.writeln('''
if ! command -v ollama >/dev/null 2>&1; then
  pkg install -y ollama || true
fi
if command -v ollama >/dev/null 2>&1; then
  mkdir -p data
  if ! pgrep -f "ollama serve" >/dev/null 2>&1; then
    OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 nohup ollama serve > data/ollama.log 2>&1 &
    sleep 2
  fi
fi''');
    }
    if (includePlaywright) {
      optionalInstall.writeln(
        'pip install -r requirements-anime.txt || true\nplaywright install chromium || true',
      );
    }
    if (includeChangeVoice) {
      optionalInstall.writeln('''
if [ -f changevoice/setup.sh ] && [ ! -x changevoice/.venv/bin/python ]; then
  echo "=== Instalando cambiador de voz (RVC + Demucs) ==="
  TORCH_CPU=1 bash changevoice/setup.sh || echo "⚠️ No se pudo completar changevoice; revisa la terminal."
fi''');
    }

    final script =
        '''
$target
echo "=== Citeva: instalando base para medios y stickers ==="
if ! command -v node >/dev/null 2>&1 || ! command -v ffmpeg >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1 || ! command -v pdftoppm >/dev/null 2>&1; then
  pkg update -y || true
  pkg install -y git nodejs-lts ffmpeg python poppler || pkg install -y git nodejs ffmpeg python poppler || true
fi
if ! command -v git >/dev/null 2>&1; then
  echo "ERROR: git no está instalado. Ejecuta en Termux: pkg install git"
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js no está instalado. Ejecuta en Termux: pkg install nodejs-lts"
  exit 1
fi
if ! command -v yt-dlp >/dev/null 2>&1; then
  pip install -U yt-dlp || true
fi
if [ ! -e "\$HOME/storage/shared" ] && command -v termux-setup-storage >/dev/null 2>&1; then
  termux-setup-storage || true
  sleep 1
fi
if [ ! -d "\$TARGET/.git" ]; then
  if [ -d "\$TARGET" ] && [ -n "\$(ls -A "\$TARGET" 2>/dev/null)" ]; then
    echo "ERROR: la carpeta existe, no está vacía y no es un repositorio git."
    echo "Elige una carpeta vacía o borra su contenido e intenta de nuevo."
    exit 1
  fi
  mkdir -p "\$(dirname "\$TARGET")"
  if ! $gitCmd clone "$safeRepo" "\$TARGET"; then
    echo "ERROR: no se pudo clonar $safeRepo. Revisa la conexión e intenta de nuevo."
    exit 1
  fi
  cd "\$TARGET" || exit 1
else
  cd "\$TARGET" || exit 1
  $gitCmd pull --ff-only || true
fi
if [ ! -d "node_modules" ]; then
  npm ci --ignore-scripts --omit=peer --omit=optional
fi
$optionalInstall
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock || true
pkill -f "^node index\\.js" >/dev/null 2>&1 || true
if [ -f citeva.pid ]; then kill "\$(cat citeva.pid)" >/dev/null 2>&1 || true; rm -f citeva.pid; fi
echo "=== Iniciando Citeva Bot en 127.0.0.1:$safePort ==="
cd "\$TARGET" || exit 1
PORT=$safePort CITEVA_API_PORT=$safePort CITEVA_API_HEADLESS=1 npm run start
''';
    _reportScript(script, onCommand);
    await runScript(script: script, background: false, sessionAction: '0');
  }

  /// Ejecuta `git pull` en la carpeta del proyecto (repositorio público o con
  /// token opcional) y arranca Citeva en el puerto configurado. Ollama solo se
  /// inicia si está habilitado como componente opcional.
  Future<void> startBot({
    String folderName = defaultFolder,
    String repoUrl = defaultRepoUrl,
    int port = 3000,
    String? githubToken,
    bool autoGitPull = true,
    bool startOllama = false,
    bool background = true,
    void Function(String)? onCommand,
  }) async {
    final safeRepo = repoUrl.trim();
    final safePort = port.clamp(1024, 65535);
    final gitCmd = _gitAuthSnippet(safeRepo, githubToken);
    final target = targetSetup(folderName);

    final cloneBlock = '''
if [ ! -d "\$TARGET/.git" ]; then
  if [ -d "\$TARGET" ] && [ -n "\$(ls -A "\$TARGET" 2>/dev/null)" ]; then
    echo "ERROR: la carpeta existe, no está vacía y no es un repositorio git."
    echo "Elige una carpeta vacía o borra su contenido e intenta de nuevo."
    exit 1
  fi
  mkdir -p "\$(dirname "\$TARGET")"
  if ! $gitCmd clone "$safeRepo" "\$TARGET"; then
    echo "ERROR: no se pudo clonar $safeRepo. Revisa la conexión e intenta de nuevo."
    exit 1
  fi
fi
cd "\$TARGET" || exit 1
''';
    final pullBlock = autoGitPull
        ? '$cloneBlock\n$gitCmd pull --ff-only || true'
        : cloneBlock;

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

    final script =
        '''
$target
if ! command -v node >/dev/null 2>&1 || ! command -v ffmpeg >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1 || ! command -v pdftoppm >/dev/null 2>&1; then
  pkg update -y || true
  pkg install -y git nodejs-lts ffmpeg python poppler || pkg install -y git nodejs ffmpeg python poppler || true
fi
if ! command -v git >/dev/null 2>&1; then
  echo "ERROR: git no está instalado. Ejecuta en Termux: pkg install git"
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js no está instalado. Ejecuta en Termux: pkg install nodejs-lts"
  exit 1
fi
$pullBlock
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock || true
$ollamaBlock
pkill -f "^node index\\.js" >/dev/null 2>&1 || true
pkill -f "npm run start" >/dev/null 2>&1 || true
if [ -f citeva.pid ]; then kill "\$(cat citeva.pid)" >/dev/null 2>&1 || true; rm -f citeva.pid; fi
cd "\$TARGET" || exit 1
PORT=$safePort CITEVA_API_PORT=$safePort CITEVA_API_HEADLESS=1 nohup npm run start > citeva-termux.log 2>&1 &
echo \$! > citeva.pid
sleep 1
''';
    _reportScript(script, onCommand);
    await runScript(
      script: script,
      background: background,
      sessionAction: background ? '2' : '0',
    );
  }

  Future<void> startOllamaOnly({
    String folderName = defaultFolder,
    void Function(String)? onCommand,
  }) async {
    final target = targetSetup(folderName);
    final script =
        '''
$target
cd "\$TARGET" 2>/dev/null || cd "\$HOME"
mkdir -p data
if command -v ollama >/dev/null 2>&1; then
  if ! pgrep -f "ollama serve" >/dev/null 2>&1; then
    OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 nohup ollama serve > data/ollama.log 2>&1 &
    sleep 1
  fi
fi
''';
    _reportScript(script, onCommand);
    await runScript(script: script, background: true, sessionAction: '2');
  }

  Future<void> installOllama({
    String folderName = defaultFolder,
    String? model,
    void Function(String)? onCommand,
  }) async {
    final target = targetSetup(folderName);
    final pullModel = (model != null && model.trim().isNotEmpty)
        ? 'ollama pull "${model.trim()}"'
        : '';
    final script =
        '''
$target
echo "=== Instalando componente opcional: Ollama ==="
pkg install -y ollama
cd "\$TARGET" 2>/dev/null || cd "\$HOME"
mkdir -p data
if ! pgrep -f "ollama serve" >/dev/null 2>&1; then
  OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 nohup ollama serve > data/ollama.log 2>&1 &
  sleep 2
fi
$pullModel
echo "=== Ollama listo ==="
''';
    _reportScript(script, onCommand);
    await runScript(script: script, background: false, sessionAction: '0');
  }

  Future<void> installHuggingFace({
    String folderName = defaultFolder,
    void Function(String)? onCommand,
  }) async {
    final target = targetSetup(folderName);
    final script =
        '''
$target
echo "=== Instalando componente opcional: Hugging Face (.voz / .decir) ==="
cd "\$TARGET" || exit 1
npm install @huggingface/transformers --ignore-scripts --omit=peer
echo "=== @huggingface/transformers instalado ==="
''';
    _reportScript(script, onCommand);
    await runScript(script: script, background: false, sessionAction: '0');
  }

  Future<void> installPlaywright({
    String folderName = defaultFolder,
    void Function(String)? onCommand,
  }) async {
    final target = targetSetup(folderName);
    final script =
        '''
$target
echo "=== Instalando componente opcional: Playwright (.anime) ==="
cd "\$TARGET" || exit 1
pip install -r requirements-anime.txt
playwright install chromium
echo "=== Playwright listo ==="
''';
    _reportScript(script, onCommand);
    await runScript(script: script, background: false, sessionAction: '0');
  }

  Future<void> installChangeVoice({
    String folderName = defaultFolder,
    void Function(String)? onCommand,
  }) async {
    final target = targetSetup(folderName);
    final script =
        '''
$target
echo "=== Instalando componente opcional: cambiador de voz (RVC + Demucs) ==="
cd "\$TARGET" || exit 1
if [ ! -f changevoice/setup.sh ]; then
  echo "No se encontró changevoice/setup.sh en el repositorio."
  exit 1
fi
pkg install -y python python-pip ffmpeg || true
TORCH_CPU=1 bash changevoice/setup.sh
echo "=== Cambiador de voz listo. Coloca tus modelos .pth/.index en changevoice/modelos/<voz>/ ==="
''';
    _reportScript(script, onCommand);
    await runScript(script: script, background: false, sessionAction: '0');
  }

  /// Reinicia el bot borrando la sesión de WhatsApp y vuelve a arrancarlo.
  Future<void> restartWithReset({
    String folderName = defaultFolder,
    int port = 3000,
    void Function(String)? onCommand,
  }) async {
    final target = targetSetup(folderName);
    final safePort = port.clamp(1024, 65535);
    final script =
        '''
$target
cd "\$TARGET" || exit 1
pkill -f "^node index\\.js" >/dev/null 2>&1 || true
pkill -f "npm run start" >/dev/null 2>&1 || true
if [ -f .citeva.pid ]; then kill "\$(cat .citeva.pid)" >/dev/null 2>&1 || true; rm -f .citeva.pid; fi
npm run reset > citeva-reset.log 2>&1 || true
cd "\$TARGET" || exit 1
PORT=$safePort CITEVA_API_PORT=$safePort CITEVA_API_HEADLESS=1 nohup npm run start > citeva-termux.log 2>&1 &
echo \$! > .citeva.pid
sleep 1
''';
    _reportScript(script, onCommand);
    await runScript(script: script, background: true, sessionAction: '2');
  }

  Future<void> stopBot({void Function(String)? onCommand}) async {
    const script =
        'pkill -f "^node index\\.js" >/dev/null 2>&1 || true; pkill -f "npm run start" >/dev/null 2>&1 || true; pkill -f "^ollama serve" >/dev/null 2>&1 || true';
    _reportScript(script, onCommand);
    await runScript(script: script, background: true, sessionAction: '2');
  }

  /// Ejecuta un comando libre del usuario dentro de la carpeta elegida.
  Future<void> runInFolder(
    String command, {
    String folderName = defaultFolder,
    void Function(String)? onCommand,
  }) async {
    final limpio = command.trim();
    if (limpio.isEmpty) return;
    final target = targetSetup(folderName);
    final script =
        '''
$target
cd "\$TARGET" || exit 1
$limpio
''';
    onCommand?.call(limpio);
    await runScript(script: script, background: false, sessionAction: '0');
  }
}
