import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/state/app_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/app_error.dart';
import '../../core/utils/time_parser.dart';
import '../../core/ws/ws_service.dart';
import '../../shared/models/bot_status.dart';
import '../../shared/models/health_info.dart';

class _DiagnosticsBundle {
  const _DiagnosticsBundle({
    required this.health,
    required this.status,
    required this.latencyMs,
  });

  final HealthInfo health;
  final BotStatus status;
  final int latencyMs;
}

class DiagnosticsScreen extends ConsumerStatefulWidget {
  const DiagnosticsScreen({super.key});

  @override
  ConsumerState<DiagnosticsScreen> createState() => _DiagnosticsScreenState();
}

class _DiagnosticsScreenState extends ConsumerState<DiagnosticsScreen> {
  Future<_DiagnosticsBundle>? _future;

  @override
  void initState() {
    super.initState();
    _runDiagnostics();
  }

  void _runDiagnostics() {
    setState(() {
      _future = _executeChecks();
    });
  }

  Future<_DiagnosticsBundle> _executeChecks() async {
    final repo = ref.read(botRepositoryProvider);
    final sw = Stopwatch()..start();
    final health = await repo.getHealth();
    final status = await repo.getStatus();
    sw.stop();
    return _DiagnosticsBundle(
      health: health,
      status: status,
      latencyMs: sw.elapsedMilliseconds,
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authConfigProvider);
    final wsState =
        ref.watch(wsConnectionStateProvider).asData?.value ??
        WsConnectionState.disconnected;
    final dioHistory = ref.watch(dioClientProvider).recentRequests;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Diagnóstico del sistema'),
        actions: [
          IconButton(
            tooltip: 'Re-ejecutar pruebas',
            onPressed: _runDiagnostics,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: FutureBuilder<_DiagnosticsBundle>(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  CircularProgressIndicator(),
                  SizedBox(height: 12),
                  Text('Probando backend, sesión y herramientas...'),
                ],
              ),
            );
          }

          if (snapshot.hasError) {
            return Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(
                    Icons.error_outline_rounded,
                    size: 52,
                    color: theme.colorScheme.error,
                  ),
                  const SizedBox(height: 12),
                  Text(
                    AppErrorMapper.map(snapshot.error!).message,
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    onPressed: _runDiagnostics,
                    icon: const Icon(Icons.refresh_rounded),
                    label: const Text('Reintentar diagnóstico'),
                  ),
                ],
              ),
            );
          }

          final data = snapshot.data!;
          final status = data.status;

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Conectividad y sesión',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 10),
                      _CheckRow(
                        title: 'Backend REST (/api/health)',
                        subtitle: auth.demoMode
                            ? 'Modo demo local'
                            : '${auth.baseUrl} (${data.latencyMs} ms)',
                        ok: data.health.ok,
                      ),
                      _CheckRow(
                        title: 'WebSocket (/ws)',
                        subtitle: wsState.name,
                        ok: wsState == WsConnectionState.connected,
                      ),
                      _CheckRow(
                        title: 'Sesión de WhatsApp (sesion/)',
                        subtitle: status.sessionActive
                            ? 'Activa (${status.number})'
                            : 'Requiere vinculación por QR',
                        ok: status.sessionActive,
                      ),
                      _CheckRow(
                        title: 'Espacio en disco',
                        subtitle:
                            '${status.diskFreeGb.toStringAsFixed(1)} GB libres (${status.diskUsedPercent.toStringAsFixed(1)}% usado)',
                        ok: status.diskUsedPercent < 90,
                      ),
                      _CheckRow(
                        title: 'Uptime del proceso',
                        subtitle: TimeParser.formatUptime(status.uptimeSeconds),
                        ok: true,
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Dependencias del servidor (FFmpeg, yt-dlp, IA)',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 10),
                      if (status.services.isEmpty)
                        const Text('El servidor no reportó servicios externos.')
                      else
                        ...status.services.map(
                          (svc) => _CheckRow(
                            title: svc.name,
                            subtitle: svc.detail ??
                                (svc.available ? 'Disponible' : 'No detectado'),
                            ok: svc.available,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              if (dioHistory.isNotEmpty) ...[
                const SizedBox(height: 16),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Últimas peticiones HTTP',
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 10),
                        ...dioHistory.reversed.take(10).map(
                              (req) => Padding(
                                padding: const EdgeInsets.symmetric(vertical: 4),
                                child: Row(
                                  children: [
                                    Text(
                                      req.method,
                                      style: const TextStyle(
                                        fontFamily: 'monospace',
                                        fontWeight: FontWeight.w700,
                                        fontSize: 12,
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        req.path,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontFamily: 'monospace',
                                          fontSize: 12,
                                        ),
                                      ),
                                    ),
                                    Text(
                                      '${req.statusCode ?? 'ERR'} • ${req.durationMs ?? 0}ms',
                                      style: theme.textTheme.labelSmall,
                                    ),
                                  ],
                                ),
                              ),
                            ),
                      ],
                    ),
                  ),
                ),
              ],
            ],
          );
        },
      ),
    );
  }
}

class _CheckRow extends StatelessWidget {
  const _CheckRow({
    required this.title,
    required this.subtitle,
    required this.ok,
  });

  final String title;
  final String subtitle;
  final bool ok;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Icon(
            ok ? Icons.check_circle_rounded : Icons.warning_amber_rounded,
            color: ok ? CitevaColors.success : CitevaColors.warning,
            size: 20,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
                Text(
                  subtitle,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
