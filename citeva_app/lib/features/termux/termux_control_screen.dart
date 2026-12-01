import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/api/dio_client.dart';
import '../../core/api/remote_bot_repository.dart';
import '../../core/state/app_providers.dart';
import '../../core/termux/termux_service.dart';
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
  bool _checking = true;
  bool _busy = false;
  String? _statusMessage;
  String? _errorMessage;
  bool _showAllowExternalTip = false;

  late final TextEditingController _folderCtrl;
  late final TextEditingController _repoCtrl;

  @override
  void initState() {
    super.initState();
    final storage = ref.read(appStorageProvider);
    _folderCtrl = TextEditingController(text: storage.getTermuxFolder());
    _repoCtrl = TextEditingController(text: storage.getTermuxRepo());
    _checkStatus();
  }

  @override
  void dispose() {
    _folderCtrl.dispose();
    _repoCtrl.dispose();
    super.dispose();
  }

  Future<bool> _pingLocalBot() async {
    try {
      final client = DioClient(
        baseUrl: 'http://127.0.0.1:3000',
        tokenProvider: () async => '',
      );
      final health = await RemoteBotRepository(client).getHealth();
      return health.ok;
    } catch (_) {
      return false;
    }
  }

  Future<void> _checkStatus() async {
    setState(() => _checking = true);
    final termux = ref.read(termuxServiceProvider);
    final installed = await termux.isTermuxInstalled();
    final perm = await termux.hasRunCommandPermission();
    final running = await _pingLocalBot();

    if (!mounted) return;
    setState(() {
      _termuxInstalled = installed;
      _permissionGranted = perm;
      _botRunning = running;
      _checking = false;
    });
  }

  Future<void> _requestPermission() async {
    final granted =
        await ref.read(termuxServiceProvider).requestRunCommandPermission();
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

  Future<void> _saveTermuxPaths() async {
    final storage = ref.read(appStorageProvider);
    await storage.setTermuxFolder(_folderCtrl.text);
    await storage.setTermuxRepo(_repoCtrl.text);
  }

  Future<void> _startInTermux({required bool installFirst}) async {
    await _saveTermuxPaths();
    final termux = ref.read(termuxServiceProvider);

    if (!_termuxInstalled) {
      setState(() {
        _errorMessage =
            'Termux no está instalado en este dispositivo. Instálalo desde F-Droid o GitHub.';
      });
      return;
    }

    if (!_permissionGranted) {
      final ok = await termux.requestRunCommandPermission();
      if (!mounted) return;
      setState(() => _permissionGranted = ok);
      if (!ok) {
        setState(() {
          _errorMessage =
              'Debes conceder el permiso de Termux (RUN_COMMAND) para iniciarlo automáticamente.';
        });
        return;
      }
    }

    setState(() {
      _busy = true;
      _errorMessage = null;
      _showAllowExternalTip = false;
      _statusMessage = installFirst
          ? 'Enviando instalación y arranque a Termux...'
          : 'Arrancando Citeva en Termux...';
    });

    try {
      if (installFirst) {
        await termux.installAndStartBot(
          repoUrl: _repoCtrl.text.trim(),
          folderName: _folderCtrl.text.trim(),
        );
      } else {
        await termux.startBot(
          folderName: _folderCtrl.text.trim(),
          background: true,
        );
      }

      if (!mounted) return;
      setState(() {
        _statusMessage =
            'Esperando a que Citeva responda en 127.0.0.1:3000...';
      });

      final maxWaitSeconds = installFirst ? 45 : 15;
      for (var i = 0; i < maxWaitSeconds; i++) {
        await Future<void>.delayed(const Duration(seconds: 1));
        if (!mounted) return;
        final up = await _pingLocalBot();
        if (up) {
          await ref.read(authConfigProvider.notifier).saveConnection(
                baseUrl: 'http://127.0.0.1:3000',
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
            : 'No respondió a tiempo. Si es la primera vez, usa "Instalar y arrancar" o habilita allow-external-apps en Termux.';
        _showAllowExternalTip = true;
      });
    } on PlatformException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _statusMessage = null;
        _errorMessage = e.message ?? e.code;
        _showAllowExternalTip = e.code == 'TERMUX_EXTERNAL_DISABLED' ||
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
    final up = await _pingLocalBot();
    if (!mounted) return;
    if (!up) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('El bot aún no responde en 127.0.0.1:3000.'),
        ),
      );
      return;
    }
    await ref.read(authConfigProvider.notifier).saveConnection(
          baseUrl: 'http://127.0.0.1:3000',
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
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Motor Termux Local'),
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
                                'Ejecución local sin servidor externo',
                                style: theme.textTheme.titleMedium?.copyWith(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              Text(
                                'La app controla Termux automáticamente en este mismo teléfono.',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: theme.colorScheme.onSurfaceVariant,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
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
                    _StatusRow(
                      label: 'Citeva activo en el dispositivo',
                      ok: _botRunning,
                      checking: _checking,
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
            if (_statusMessage != null) ...[
              Card(
                color: theme.colorScheme.primaryContainer.withValues(alpha: 0.35),
                child: Padding(
                  padding: const EdgeInsets.all(14),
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
                  padding: const EdgeInsets.all(14),
                  child: Text(_errorMessage!),
                ),
              ),
              const SizedBox(height: 12),
            ],
            if (_botRunning)
              FilledButton.icon(
                onPressed: _enterPanelIfReady,
                icon: const Icon(Icons.dashboard_rounded),
                label: const Text('Entrar al panel (ya está corriendo)'),
              )
            else ...[
              FilledButton.icon(
                onPressed:
                    _busy ? null : () => _startInTermux(installFirst: false),
                icon: const Icon(Icons.play_arrow_rounded),
                label: const Text('Iniciar Citeva en Termux'),
              ),
              const SizedBox(height: 10),
              FilledButton.tonalIcon(
                onPressed:
                    _busy ? null : () => _startInTermux(installFirst: true),
                icon: const Icon(Icons.download_for_offline_outlined),
                label: const Text('Primera vez: Instalar dependencias e iniciar'),
              ),
            ],
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _termuxInstalled
                        ? () => ref.read(termuxServiceProvider).openTermux()
                        : null,
                    icon: const Icon(Icons.open_in_new_rounded),
                    label: const Text('Abrir Termux'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _botRunning
                        ? () async {
                            await ref.read(termuxServiceProvider).stopBot();
                            await Future<void>.delayed(
                              const Duration(seconds: 1),
                            );
                            await _checkStatus();
                          }
                        : null,
                    icon: const Icon(Icons.stop_circle_outlined),
                    label: const Text('Detener bot'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            // Ayuda de activación única en Termux
            Card(
              color: _showAllowExternalTip
                  ? theme.colorScheme.secondaryContainer.withValues(alpha: 0.5)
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
                          'Por seguridad de Android/Termux, la primera vez debes permitir que otra app lance comandos en Termux ejecutando esto una sola vez:',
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
                                icon: const Icon(Icons.copy_rounded, size: 18),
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
            const SizedBox(height: 12),
            Card(
              child: ExpansionTile(
                leading: const Icon(Icons.folder_outlined),
                title: const Text('Ruta del bot en Termux'),
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                    child: Column(
                      children: [
                        TextField(
                          controller: _folderCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Carpeta dentro de \$HOME',
                            hintText: 'bot-stickers',
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _repoCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Repositorio Git',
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
