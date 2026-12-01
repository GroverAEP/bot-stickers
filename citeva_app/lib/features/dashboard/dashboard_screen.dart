import 'dart:convert';
import 'dart:typed_data';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:qr_flutter/qr_flutter.dart';
import '../../core/state/app_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/app_error.dart';
import '../../core/utils/time_parser.dart';
import '../../shared/models/access_entry.dart';
import '../../shared/models/bot_status.dart';
import '../../shared/widgets/state_views.dart';

class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  bool _refreshingQr = false;

  Future<void> _refreshAll() async {
    await Future.wait([
      ref.read(dashboardStatusProvider.notifier).refresh(),
      ref.read(accessProvider.notifier).refresh(),
    ]);
  }

  Future<void> _refreshQr() async {
    setState(() => _refreshingQr = true);
    try {
      await ref.read(dashboardStatusProvider.notifier).refreshQr();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(AppErrorMapper.map(e).message)),
      );
    } finally {
      if (mounted) setState(() => _refreshingQr = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final statusAsync = ref.watch(dashboardStatusProvider);
    final accessAsync = ref.watch(accessProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Panel Citeva'),
        actions: [
          IconButton(
            tooltip: 'Diagnóstico',
            onPressed: () => context.push('/diagnostics'),
            icon: const Icon(Icons.health_and_safety_outlined),
          ),
          IconButton(
            tooltip: 'Configurar servidor',
            onPressed: () => context.push('/connect'),
            icon: const Icon(Icons.dns_outlined),
          ),
          IconButton(
            tooltip: 'Actualizar',
            onPressed: _refreshAll,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: statusAsync.when(
        loading: () =>
            const StateLoadingView(message: 'Cargando estado del bot...'),
        error: (err, _) => StateErrorView(
          message: AppErrorMapper.map(err).message,
          onRetry: _refreshAll,
        ),
        data: (status) => RefreshIndicator(
          onRefresh: _refreshAll,
          child: LayoutBuilder(
            builder: (context, constraints) {
              final isWide = constraints.maxWidth >= 760;
              return ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  _ConnectionHeaderCard(status: status),
                  if (status.connectionState ==
                          WhatsAppConnectionState.awaitingQr ||
                      status.qrData != null) ...[
                    const SizedBox(height: 16),
                    _QrPairingCard(
                      qrData: status.qrData,
                      loading: _refreshingQr,
                      onRefreshQr: _refreshQr,
                    ),
                  ],
                  const SizedBox(height: 16),
                  _MetricsGrid(status: status, columns: isWide ? 4 : 2),
                  const SizedBox(height: 16),
                  if (isWide)
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          flex: 3,
                          child: _ActivityChartCard(
                            points: status.hourlyActivity,
                          ),
                        ),
                        const SizedBox(width: 16),
                        Expanded(
                          flex: 2,
                          child: _ServicesCard(services: status.services),
                        ),
                      ],
                    )
                  else ...[
                    _ActivityChartCard(points: status.hourlyActivity),
                    const SizedBox(height: 16),
                    _ServicesCard(services: status.services),
                  ],
                  const SizedBox(height: 16),
                  _AccessSummaryCard(accessAsync: accessAsync),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class _ConnectionHeaderCard extends StatelessWidget {
  const _ConnectionHeaderCard({required this.status});

  final BotStatus status;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 12,
              runSpacing: 10,
              crossAxisAlignment: WrapCrossAlignment.center,
              alignment: WrapAlignment.spaceBetween,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircleAvatar(
                      radius: 22,
                      backgroundColor: theme.colorScheme.primaryContainer,
                      child: Icon(
                        Icons.smart_toy_rounded,
                        color: theme.colorScheme.primary,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          status.number.isEmpty
                              ? 'WhatsApp sin vincular'
                              : status.number,
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Text(
                          'Versión ${status.version} • Prefijo "${status.prefix}"',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
                ConnectionStatusChip(state: status.connectionState),
              ],
            ),
            if (status.errorMessage != null &&
                status.errorMessage!.trim().isNotEmpty) ...[
              const SizedBox(height: 12),
              Text(
                status.errorMessage!,
                style: TextStyle(color: theme.colorScheme.error),
              ),
            ],
            const SizedBox(height: 16),
            Wrap(
              spacing: 20,
              runSpacing: 10,
              children: [
                _StatMeta(
                  icon: Icons.schedule_rounded,
                  label: 'Uptime',
                  value: TimeParser.formatUptime(status.uptimeSeconds),
                ),
                _StatMeta(
                  icon: Icons.terminal_rounded,
                  label: 'Comandos activos',
                  value: '${status.activeCommands}',
                ),
                _StatMeta(
                  icon: Icons.memory_rounded,
                  label: 'CPU / RAM',
                  value:
                      '${status.cpuPercent.toStringAsFixed(1)}% • ${status.ramMb.toStringAsFixed(0)} MB',
                ),
                _StatMeta(
                  icon: Icons.storage_rounded,
                  label: 'Disco libre',
                  value:
                      '${status.diskFreeGb.toStringAsFixed(1)} GB (${(100 - status.diskUsedPercent).toStringAsFixed(0)}%)',
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _StatMeta extends StatelessWidget {
  const _StatMeta({
    required this.icon,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 16, color: theme.colorScheme.primary),
        const SizedBox(width: 6),
        Text(
          '$label: ',
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        Text(
          value,
          style: theme.textTheme.bodySmall?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
      ],
    );
  }
}

class _QrPairingCard extends StatelessWidget {
  const _QrPairingCard({
    required this.qrData,
    required this.loading,
    required this.onRefreshQr,
  });

  final String? qrData;
  final bool loading;
  final VoidCallback onRefreshQr;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final raw = qrData?.trim() ?? '';
    final decodedBytes = _tryDecodeDataUrl(raw);

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          children: [
            Row(
              children: [
                const Icon(Icons.qr_code_scanner_rounded),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Vinculación por código QR',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                FilledButton.tonalIcon(
                  onPressed: loading ? null : onRefreshQr,
                  icon: loading
                      ? const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.refresh_rounded, size: 18),
                  label: const Text('Actualizar QR'),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (raw.isEmpty)
              const Padding(
                padding: EdgeInsets.all(16),
                child: Text('Esperando código QR del servidor...'),
              )
            else
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: decodedBytes != null
                    ? Image.memory(
                        decodedBytes,
                        width: 210,
                        height: 210,
                        fit: BoxFit.contain,
                      )
                    : QrImageView(
                        data: raw,
                        version: QrVersions.auto,
                        size: 210,
                        backgroundColor: Colors.white,
                      ),
              ),
            const SizedBox(height: 10),
            Text(
              'Abre WhatsApp → Dispositivos vinculados → Vincular un dispositivo.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }

  Uint8List? _tryDecodeDataUrl(String data) {
    if (!data.startsWith('data:image')) return null;
    final comma = data.indexOf(',');
    if (comma == -1) return null;
    try {
      return base64Decode(data.substring(comma + 1));
    } catch (_) {
      return null;
    }
  }
}

class _MetricsGrid extends StatelessWidget {
  const _MetricsGrid({required this.status, required this.columns});

  final BotStatus status;
  final int columns;

  @override
  Widget build(BuildContext context) {
    final items = [
      (
        'Mensajes',
        '${status.messagesProcessed}',
        Icons.forum_outlined,
        CitevaColors.info,
      ),
      (
        'Comandos',
        '${status.commandsExecuted}',
        Icons.bolt_rounded,
        CitevaColors.brandEmerald,
      ),
      (
        'Stickers',
        '${status.stickersGenerated}',
        Icons.sticky_note_2_outlined,
        CitevaColors.brandViolet,
      ),
      (
        'Errores recientes',
        '${status.recentErrors}',
        Icons.warning_amber_rounded,
        status.recentErrors > 0 ? CitevaColors.warning : CitevaColors.success,
      ),
    ];

    return GridView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      itemCount: items.length,
      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: columns,
        crossAxisSpacing: 12,
        mainAxisSpacing: 12,
        childAspectRatio: columns == 4 ? 1.7 : 1.9,
      ),
      itemBuilder: (context, index) {
        final (label, value, icon, color) = items[index];
        final theme = Theme.of(context);
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Flexible(
                      child: Text(
                        label,
                        style: theme.textTheme.labelMedium?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    Icon(icon, size: 18, color: color),
                  ],
                ),
                Text(
                  value,
                  style: theme.textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _ActivityChartCard extends StatelessWidget {
  const _ActivityChartCard({required this.points});

  final List<HourlyActivityPoint> points;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.bar_chart_rounded, color: theme.colorScheme.primary),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Actividad por hora',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              'Mensajes recibidos (cian) vs comandos ejecutados (esmeralda)',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 16),
            if (points.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 28),
                child: Center(
                  child: Text('Sin métricas horarias disponibles aún.'),
                ),
              )
            else
              SizedBox(
                height: 190,
                child: BarChart(
                  BarChartData(
                    gridData: FlGridData(
                      show: true,
                      drawVerticalLine: false,
                      getDrawingHorizontalLine: (value) => FlLine(
                        color: theme.colorScheme.outline.withValues(alpha: 0.3),
                        strokeWidth: 1,
                      ),
                    ),
                    borderData: FlBorderData(show: false),
                    titlesData: FlTitlesData(
                      topTitles: const AxisTitles(
                        sideTitles: SideTitles(showTitles: false),
                      ),
                      rightTitles: const AxisTitles(
                        sideTitles: SideTitles(showTitles: false),
                      ),
                      leftTitles: AxisTitles(
                        sideTitles: SideTitles(
                          showTitles: true,
                          reservedSize: 32,
                          getTitlesWidget: (val, _) => Text(
                            val.toInt().toString(),
                            style: theme.textTheme.labelSmall,
                          ),
                        ),
                      ),
                      bottomTitles: AxisTitles(
                        sideTitles: SideTitles(
                          showTitles: true,
                          getTitlesWidget: (val, _) {
                            final idx = val.toInt();
                            if (idx < 0 || idx >= points.length) {
                              return const SizedBox.shrink();
                            }
                            return Padding(
                              padding: const EdgeInsets.only(top: 6),
                              child: Text(
                                points[idx].hourLabel,
                                style: theme.textTheme.labelSmall,
                              ),
                            );
                          },
                        ),
                      ),
                    ),
                    barGroups: List.generate(points.length, (i) {
                      final p = points[i];
                      return BarChartGroupData(
                        x: i,
                        barsSpace: 4,
                        barRods: [
                          BarChartRodData(
                            toY: p.messages.toDouble(),
                            color: CitevaColors.brandCyan,
                            width: 10,
                            borderRadius: BorderRadius.circular(4),
                          ),
                          BarChartRodData(
                            toY: p.commands.toDouble(),
                            color: CitevaColors.brandEmerald,
                            width: 10,
                            borderRadius: BorderRadius.circular(4),
                          ),
                        ],
                      );
                    }),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _ServicesCard extends StatelessWidget {
  const _ServicesCard({required this.services});

  final List<ExternalServiceInfo> services;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.extension_outlined,
                  color: theme.colorScheme.secondary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Servicios externos',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (services.isEmpty)
              const Text('No hay información de servicios expuesta.')
            else
              ...services.map(
                (svc) => Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(
                    children: [
                      Icon(
                        svc.available
                            ? Icons.check_circle_rounded
                            : Icons.cancel_rounded,
                        size: 18,
                        color: svc.available
                            ? CitevaColors.success
                            : CitevaColors.error,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              svc.name,
                              style: theme.textTheme.bodyMedium?.copyWith(
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            if (svc.detail != null && svc.detail!.isNotEmpty)
                              Text(
                                svc.detail!,
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: theme.colorScheme.onSurfaceVariant,
                                ),
                              ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _AccessSummaryCard extends StatelessWidget {
  const _AccessSummaryCard({required this.accessAsync});

  final AsyncValue<List<ChatAccess>> accessAsync;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final now = DateTime.now();

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.verified_user_outlined,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Accesos activos por chat',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                TextButton(
                  onPressed: () => context.go('/access'),
                  child: const Text('Administrar'),
                ),
              ],
            ),
            const SizedBox(height: 8),
            accessAsync.when(
              loading: () => const LinearProgressIndicator(),
              error: (err, _) => Text(
                AppErrorMapper.map(err).message,
                style: TextStyle(color: theme.colorScheme.error),
              ),
              data: (chats) {
                if (chats.isEmpty) {
                  return Text(
                    'No hay usuarios temporales autorizados en este momento.',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  );
                }
                return Column(
                  children: chats.map((chat) {
                    return Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Row(
                        children: [
                          Icon(
                            chat.isGroup
                                ? Icons.groups_rounded
                                : Icons.person_rounded,
                            size: 18,
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  chat.chatName,
                                  style: theme.textTheme.bodyMedium?.copyWith(
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                Text(
                                  chat.users.map((u) {
                                    final rem = u.remainingAt(now);
                                    final remLabel = rem == null
                                        ? 'sin primer uso'
                                        : '${rem.inMinutes}m rest.';
                                    return '${u.name ?? u.jid.split('@').first} ($remLabel)';
                                  }).join(' • '),
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: theme.colorScheme.onSurfaceVariant,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Chip(
                            label: Text('${chat.users.length}'),
                            visualDensity: VisualDensity.compact,
                          ),
                        ],
                      ),
                    );
                  }).toList(),
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
