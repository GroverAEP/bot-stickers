import 'dart:async';

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/dio_client.dart';
import '../../core/api/remote_bot_repository.dart';
import '../../core/platform/desktop_bot_service.dart';
import '../../core/platform/platform_info.dart';
import '../../core/state/app_providers.dart';
import '../../core/termux/termux_service.dart';
import '../../core/storage/app_storage.dart';
import '../../core/theme/app_theme.dart';

class TermuxControlScreen extends ConsumerStatefulWidget {
  const TermuxControlScreen({super.key});

  @override
  ConsumerState<TermuxControlScreen> createState() =>
      _TermuxControlScreenState();
}

class _TermuxControlScreenState extends ConsumerState<TermuxControlScreen> {
  bool _termuxInstalled = false;
  bool _permissionGranted = false;
  bool _botRunning = false;
  bool _ollamaRunning = false;
  bool _autoPull = true;
  bool _checking = true;
  bool _busy = false;
  String? _statusMessage;
  String? _errorMessage;
  bool _showAllowExternalTip = false;
  bool _autoInstallPending = false;
  final bool _isDesktop = PlatformInfo.isDesktop;
  String _platformLabel = PlatformInfo.osName;

  late final TextEditingController _folderCtrl;
  late final TextEditingController _repoCtrl;
  late final TextEditingController _portCtrl;

  @override
  void initState() {
    super.initState();
    final storage = ref.read(appStorageProvider);
    _folderCtrl = TextEditingController(text: storage.getTermuxFolder());
    _repoCtrl = TextEditingController(text: storage.getTermuxRepo());
    _portCtrl = TextEditingController(text: '${storage.getBotPort()}');
    _autoInstallPending = storage.getPendingInitialInstall();
    PlatformInfo.label().then((label) {
      if (mounted) setState(() => _platformLabel = label);
    });
    _checkStatus();
  }

  @override
  void dispose() {
    _folderCtrl.dispose();
    _repoCtrl.dispose();
    _portCtrl.dispose();
    super.dispose();
  }

  int get _currentPort {
    final parsed = int.tryParse(_portCtrl.text.trim()) ?? 3000;
    return parsed.clamp(1024, 65535);
  }

  Future<bool> _pingLocalBot() async {
    try {
      final client = DioClient(
        baseUrl: 'http://127.0.0.1:$_currentPort',
        tokenProvider: () async => '',
      );
      final health = await RemoteBotRepository(client).getHealth();
      return health.ok;
    } catch (_) {
      return false;
    }
  }

  Future<bool> _pingLocalOllama() async {
    try {
      final dio = Dio(
        BaseOptions(
          baseUrl: 'http://127.0.0.1:11434',
          connectTimeout: const Duration(milliseconds: 900),
          receiveTimeout: const Duration(milliseconds: 900),
        ),
      );
      final res = await dio.get<dynamic>('/api/tags');
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  Future<void> _checkStatus() async {
    setState(() => _checking = true);
    final termux = ref.read(termuxServiceProvider);
    final installed = _isDesktop ? true : await termux.isTermuxInstalled();
    final perm = _isDesktop ? true : await termux.hasRunCommandPermission();
    final results = await Future.wait([_pingLocalBot(), _pingLocalOllama()]);

    if (!mounted) return;
    setState(() {
      _termuxInstalled = installed;
      _permissionGranted = perm;
      _botRunning = results[0];
      _ollamaRunning = results[1];
      _checking = false;
    });
    await _maybeAutoInstall();
  }

  /// Tras elegir la carpeta en el primer inicio, descarga el repo y arranca la
  /// instalación base automáticamente si Termux ya está listo.
  Future<void> _maybeAutoInstall() async {
    if (!_autoInstallPending || _busy || _botRunning) return;
    if (!_termuxInstalled || !_permissionGranted) return;
    _autoInstallPending = false;
    await _startInTermux(installFirst: true);
  }

  Future<void> _requestPermission() async {
    final granted = await ref
        .read(termuxServiceProvider)
        .requestRunCommandPermission();
    if (!mounted) return;
    setState(() => _permissionGranted = granted);
    if (!granted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Permiso denegado. Concédelo en Ajustes > Aplicaciones > Citeva > Permisos.',
          ),
        ),
      );
    }
  }

  Future<void> _saveInitialConfig() async {
    await _saveTermuxPaths();
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(const SnackBar(content: Text('Configuración guardada.')));
  }

  Future<void> _pickFolder() async {
    // ignore: deprecated_member_use
    final picked = await FilePicker.getDirectoryPath(
      dialogTitle: 'Selecciona la carpeta del bot',
    );
    if (picked == null || !mounted) return;
    setState(() {
      _folderCtrl.text = AppStorage.termuxPathFromPicker(picked);
    });
  }

  Future<void> _saveTermuxPaths() async {
    final storage = ref.read(appStorageProvider);
    await storage.setTermuxFolder(_folderCtrl.text);
    await storage.setTermuxRepo(_repoCtrl.text);
    await storage.setBotPort(_currentPort);
  }

  /// Pregunta al usuario antes de instalar librerías pesadas opcionales.
  Future<({bool ollama, bool hf, bool playwright, bool changeVoice})?>
  _askOptionalHeavyDeps() {
    bool ollama = false;
    bool hf = false;
    bool playwright = false;
    bool changeVoice = false;

    return showDialog<
      ({bool ollama, bool hf, bool playwright, bool changeVoice})
    >(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('Instalación inicial'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Se instalará por defecto la base para medios y stickers: Node.js, FFmpeg, poppler, yt-dlp, Python y dependencias npm sin modelos pesados.',
                ),
                const SizedBox(height: 12),
                Text(
                  'Componentes pesados opcionales (demoran bastante y consumen almacenamiento; puedes instalarlos luego en Ajustes):',
                  style: Theme.of(ctx).textTheme.labelMedium
                      ?.copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  value: ollama,
                  onChanged: (v) => setLocal(() => ollama = v ?? false),
                  title: const Text('Ollama (IA local)'),
                  subtitle: const Text('~300 MB - 1.3 GB con modelo'),
                ),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  value: hf,
                  onChanged: (v) => setLocal(() => hf = v ?? false),
                  title: const Text('Hugging Face ONNX (.voz / .decir)'),
                  subtitle: const Text('Transcripción y TTS local pesado'),
                ),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  value: playwright,
                  onChanged: (v) => setLocal(() => playwright = v ?? false),
                  title: const Text('Playwright + Chromium (.anime)'),
                  subtitle: const Text('Navegador completo para scraping'),
                ),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  value: changeVoice,
                  onChanged: (v) => setLocal(() => changeVoice = v ?? false),
                  title: const Text('Cambiador de voz (RVC + Demucs)'),
                  subtitle: const Text(
                    'Muy pesado (~2-4 GB). Necesario para .cambiarvoz',
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Cancelar'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop((
                ollama: ollama,
                hf: hf,
                playwright: playwright,
                changeVoice: changeVoice,
              )),
              child: const Text('Instalar y arrancar'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _startInTermux({required bool installFirst}) async {
    final folderError = AppStorage.validateTermuxFolder(_folderCtrl.text);
    if (folderError != null) {
      setState(() {
        _errorMessage = 'Carpeta del bot inválida: $folderError';
      });
      return;
    }
    await _saveTermuxPaths();
    final termux = ref.read(termuxServiceProvider);
    final storage = ref.read(appStorageProvider);
    final repo = _repoCtrl.text.trim();
    final esRepoPublico = TermuxService.isPublicDefaultRepo(repo);
    // Solo se lee el token de GitHub si el repo no es el público por defecto.
    final ghToken = esRepoPublico ? null : await storage.getGitHubToken();

    if (!_termuxInstalled) {
      setState(() {
        _errorMessage = 'Termux no está instalado en este dispositivo. Instálalo desde F-Droid o GitHub.';
      });
      return;
    }

    if (!_permissionGranted) {
      final ok = await termux.requestRunCommandPermission();
      if (!mounted) return;
      setState(() => _permissionGranted = ok);
      if (!ok) {
        setState(() {
          _errorMessage = 'Debes conceder el permiso de Termux (RUN_COMMAND) para iniciarlo automáticamente.';
        });
        return;
      }
    }

    ({bool ollama, bool hf, bool playwright, bool changeVoice})? heavySelection;
    if (installFirst && !_isDesktop) {
      heavySelection = await _askOptionalHeavyDeps();
      if (heavySelection == null || !mounted) return;
      await storage.setEnableOllama(heavySelection.ollama);
      await storage.setEnableHuggingFace(heavySelection.hf);
      await storage.setEnablePlaywright(heavySelection.playwright);
      await storage.setEnableChangeVoice(heavySelection.changeVoice);
      await storage.setPendingInitialInstall(false);
    }

    final startOllama = installFirst
        ? (heavySelection?.ollama ?? false)
        : storage.getEnableOllama();
    final port = _currentPort;

    setState(() {
      _busy = true;
      _errorMessage = null;
      _showAllowExternalTip = false;
      _statusMessage = installFirst
          ? 'Instalando base para medios y stickers en Termux (puerto $port)...'
          : 'Actualizando repo público e iniciando Citeva en puerto $port...';
    });

    try {
      if (_isDesktop) {
        final desktop = DesktopBotService();
        if (installFirst) {
          await desktop.installAndStartBot(
            folderPath: _folderCtrl.text.trim(),
            repoUrl: repo,
            port: port,
            includeHuggingFace: heavySelection?.hf ?? false,
            includeOllama: heavySelection?.ollama ?? false,
            includePlaywright: heavySelection?.playwright ?? false,
            includeChangeVoice: heavySelection?.changeVoice ?? false,
          );
        } else {
          await desktop.startBot(
            folderPath: _folderCtrl.text.trim(),
            port: port,
            autoGitPull: _autoPull,
          );
        }
      } else if (installFirst) {
        await termux.installAndStartBot(
          repoUrl: repo,
          folderName: _folderCtrl.text.trim(),
          port: port,
          // En el repo público no se envía el token: no hace falta y así no
          // se expone ni se consume innecesariamente.
          githubToken: esRepoPublico ? null : ghToken,
          includeOllama: heavySelection?.ollama ?? false,
          includeHuggingFace: heavySelection?.hf ?? false,
          includePlaywright: heavySelection?.playwright ?? false,
          includeChangeVoice: heavySelection?.changeVoice ?? false,
        );
      } else {
        await termux.startBot(
          folderName: _folderCtrl.text.trim(),
          repoUrl: repo,
          port: port,
          githubToken: esRepoPublico ? null : ghToken,
          autoGitPull: _autoPull,
          startOllama: startOllama,
          background: true,
        );
      }

      if (!mounted) return;
      setState(() {
        _statusMessage = 'Esperando respuesta de Citeva en 127.0.0.1:$port...';
      });

      final maxWaitSeconds = installFirst ? 45 : 18;
      for (var i = 0; i < maxWaitSeconds; i++) {
        await Future<void>.delayed(const Duration(seconds: 1));
        if (!mounted) return;
        final botUp = await _pingLocalBot();
        if (botUp) {
          await ref
              .read(authConfigProvider.notifier)
              .saveConnection(
                baseUrl: 'http://127.0.0.1:$port',
                token: '',
                demoMode: false,
              );
          if (!mounted) return;
          context.go('/dashboard');
          return;
        }
      }

      if (!mounted) return;
      setState(() {
        _busy = false;
        _statusMessage = null;
        _errorMessage = installFirst
            ? 'Termux sigue instalando dependencias. Cuando termine, presiona "Entrar al panel".'
            : 'No respondió en el puerto $port. Si es la primera vez, usa "Instalar base para medios" o habilita allow-external-apps en Termux.';
        _showAllowExternalTip = true;
      });
    } on PlatformException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _statusMessage = null;
        _errorMessage = e.message ?? e.code;
        _showAllowExternalTip =
            e.code == 'TERMUX_EXTERNAL_DISABLED' ||
            (e.message?.contains('allow-external-apps') ?? false);
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _statusMessage = null;
        _errorMessage = e.toString();
      });
    }
  }

  Future<void> _enterPanelIfReady() async {
    await _saveTermuxPaths();
    final port = _currentPort;
    final up = await _pingLocalBot();
    if (!mounted) return;
    if (!up) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('El bot aún no responde en 127.0.0.1:$port.')),
      );
      return;
    }
    await ref
        .read(authConfigProvider.notifier)
        .saveConnection(
          baseUrl: 'http://127.0.0.1:$port',
          token: '',
          demoMode: false,
        );
    if (!mounted) return;
    context.go('/dashboard');
  }

  Future<void> _copyAllowExternalCmd() async {
    await Clipboard.setData(
      const ClipboardData(text: TermuxService.termuxAllowExternalCmd),
    );
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Comando copiado. Pégalo una sola vez en Termux.'),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final enableOllama = ref.watch(appStorageProvider).getEnableOllama();
    final storedFolder = ref.watch(appStorageProvider).getTermuxFolder();
    final folderName = _folderCtrl.text.trim().isEmpty
        ? storedFolder
        : _folderCtrl.text.trim();
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Inicio y Motor Termux'),
        actions: [
          IconButton(
            tooltip: 'Verificar estado',
            onPressed: _checking ? null : _checkStatus,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 48,
                          height: 48,
                          decoration: BoxDecoration(
                            color: theme.colorScheme.primaryContainer,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Icon(
                            Icons.terminal_rounded,
                            color: theme.colorScheme.primary,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Citeva Local (${_isDesktop ? _platformLabel : 'Termux'})',
                                style: theme.textTheme.titleMedium?.copyWith(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              Text(
                                'Sistema detectado: $_platformLabel. Base para medios y stickers: Node.js, FFmpeg, poppler, yt-dlp y dependencias npm.',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: theme.colorScheme.onSurfaceVariant,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                'Carpeta: ${AppStorage.displayTermuxFolder(folderName)} · Puerto: $_currentPort',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: theme.colorScheme.primary,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    if (_isDesktop)
                      _StatusRow(
                        label: 'Sistema: $_platformLabel',
                        ok: true,
                        checking: _checking,
                      )
                    else ...[
                      _StatusRow(
                        label: 'Termux instalado (F-Droid / GitHub)',
                        ok: _termuxInstalled,
                        checking: _checking,
                      ),
                      _StatusRow(
                        label: 'Permiso RUN_COMMAND',
                        ok: _permissionGranted,
                        checking: _checking,
                        trailing: !_permissionGranted && _termuxInstalled
                            ? TextButton(
                                onPressed: _requestPermission,
                                child: const Text('Conceder'),
                              )
                            : null,
                      ),
                    ],
                    _StatusRow(
                      label: 'Citeva Bot (127.0.0.1:$_currentPort)',
                      ok: _botRunning,
                      checking: _checking,
                    ),
                    if (enableOllama || _ollamaRunning)
                      _StatusRow(
                        label: 'Ollama opcional (127.0.0.1:11434)',
                        ok: _ollamaRunning,
                        checking: _checking,
                      ),
                    const Divider(height: 20),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      title: const Text(
                        'Actualizar repo (git pull) al iniciar',
                      ),
                      value: _autoPull,
                      onChanged: (v) => setState(() => _autoPull = v),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
            if (_statusMessage != null) ...[
              Card(
                color: theme.colorScheme.primaryContainer.withValues(
                  alpha: 0.35,
                ),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Row(
                    children: [
                      const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                      const SizedBox(width: 12),
                      Expanded(child: Text(_statusMessage!)),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
            ],
            if (_errorMessage != null) ...[
              Card(
                color: theme.colorScheme.errorContainer.withValues(alpha: 0.4),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Text(_errorMessage!),
                ),
              ),
              const SizedBox(height: 12),
            ],
            if (_botRunning)
              FilledButton.icon(
                onPressed: _enterPanelIfReady,
                icon: const Icon(Icons.dashboard_rounded),
                label: const Text('Entrar al panel (Citeva activo)'),
              )
            else ...[
              FilledButton.icon(
                onPressed: _busy
                    ? null
                    : () => _startInTermux(installFirst: false),
                icon: const Icon(Icons.play_arrow_rounded),
                label: Text('Iniciar Citeva (puerto $_currentPort)'),
              ),
              const SizedBox(height: 10),
              FilledButton.tonalIcon(
                onPressed: _busy
                    ? null
                    : () => _startInTermux(installFirst: true),
                icon: const Icon(Icons.download_for_offline_outlined),
                label: const Text(
                  'Primera vez: Instalar base para medios y arrancar',
                ),
              ),
            ],
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _termuxInstalled
                        ? () {
                            if (_isDesktop) {
                              DesktopBotService().openFolder(
                                _folderCtrl.text.trim(),
                              );
                            } else {
                              ref.read(termuxServiceProvider).openTermux();
                            }
                          }
                        : null,
                    icon: const Icon(Icons.open_in_new_rounded),
                    label: Text(_isDesktop ? 'Abrir carpeta' : 'Abrir Termux'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: (_botRunning || _ollamaRunning)
                        ? () async {
                            if (_isDesktop) {
                              await DesktopBotService().stopBot(
                                _folderCtrl.text.trim(),
                              );
                            } else {
                              await ref.read(termuxServiceProvider).stopBot();
                            }
                            await Future<void>.delayed(
                              const Duration(seconds: 1),
                            );
                            await _checkStatus();
                          }
                        : null,
                    icon: const Icon(Icons.stop_circle_outlined),
                    label: const Text('Detener todo'),
                  ),
                ),
              ],
            ),
            if (!_isDesktop) ...[
              const SizedBox(height: 16),
              Card(
                color: _showAllowExternalTip
                    ? theme.colorScheme.secondaryContainer.withValues(
                        alpha: 0.5,
                      )
                    : null,
                child: ExpansionTile(
                  initiallyExpanded: _showAllowExternalTip,
                  leading: const Icon(Icons.security_rounded),
                  title: const Text('Requisito único en Termux'),
                  subtitle: const Text(
                    'Habilitar allow-external-apps = true una sola vez',
                  ),
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            'Por seguridad de Android/Termux, la primera vez ejecuta esto en Termux:',
                            style: theme.textTheme.bodySmall,
                          ),
                          const SizedBox(height: 8),
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: theme.colorScheme.surfaceContainerHighest,
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: const SelectableText(
                              TermuxService.termuxAllowExternalCmd,
                              style: TextStyle(
                                fontFamily: 'monospace',
                                fontSize: 12,
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: OutlinedButton.icon(
                                  onPressed: _copyAllowExternalCmd,
                                  icon: const Icon(
                                    Icons.copy_rounded,
                                    size: 18,
                                  ),
                                  label: const Text('Copiar comando'),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: FilledButton.tonal(
                                  onPressed: () => ref
                                      .read(termuxServiceProvider)
                                      .openTermux(),
                                  child: const Text('Abrir Termux'),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 12),
            Card(
              child: ExpansionTile(
                leading: const Icon(Icons.tune_rounded),
                title: const Text('Configuración inicial'),
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                    child: Column(
                      children: [
                        TextField(
                          controller: _portCtrl,
                          keyboardType: TextInputType.number,
                          onChanged: (_) => setState(() {}),
                          decoration: const InputDecoration(
                            labelText: 'Puerto del bot (1024-65535)',
                            hintText: '3000',
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _folderCtrl,
                          readOnly: true,
                          onTap: _pickFolder,
                          decoration: const InputDecoration(
                            labelText: 'Carpeta del bot',
                            hintText: 'Toca para buscar una carpeta',
                            suffixIcon: Icon(Icons.folder_open_rounded),
                          ),
                        ),
                        const SizedBox(height: 10),
                        Text(
                          'npm run start se ejecutará dentro de esta carpeta y en el puerto indicado.',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                        const SizedBox(height: 10),
                        SizedBox(
                          width: double.infinity,
                          child: FilledButton.icon(
                            onPressed: _busy ? null : _saveInitialConfig,
                            icon: const Icon(Icons.save_rounded),
                            label: const Text('Guardar configuración'),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            TextButton.icon(
              onPressed: () async {
                await ref.read(authConfigProvider.notifier).enableDemoMode();
                if (!context.mounted) return;
                context.go('/dashboard');
              },
              icon: const Icon(Icons.science_outlined),
              label: const Text('Explorar interfaz en Modo Demo'),
            ),
          ],
        ),
      ),
    );
  }
}

class _StatusRow extends StatelessWidget {
  const _StatusRow({
    required this.label,
    required this.ok,
    required this.checking,
    this.trailing,
  });

  final String label;
  final bool ok;
  final bool checking;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          if (checking)
            const SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          else
            Icon(
              ok ? Icons.check_circle_rounded : Icons.cancel_rounded,
              size: 20,
              color: ok ? CitevaColors.success : CitevaColors.warning,
            ),
          const SizedBox(width: 10),
          Expanded(child: Text(label)),
          ?trailing,
        ],
      ),
    );
  }
}
