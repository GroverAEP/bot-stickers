import 'dart:async';
import 'dart:convert';

import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../core/state/app_providers.dart';
import '../../core/ws/ws_service.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/app_error.dart';
import '../../core/utils/time_parser.dart';
import '../../shared/models/access_entry.dart';
import '../../shared/models/bot_status.dart';
import '../../shared/widgets/confirm_dialogs.dart';
import '../../shared/widgets/state_views.dart';

const _countries = <({String flag, String dial, String name})>[
  (flag: '🇵🇪', dial: '+51', name: 'Perú'),
  (flag: '🇲🇽', dial: '+52', name: 'México'),
  (flag: '🇦🇷', dial: '+54', name: 'Argentina'),
  (flag: '🇨🇴', dial: '+57', name: 'Colombia'),
  (flag: '🇨🇱', dial: '+56', name: 'Chile'),
  (flag: '🇪🇸', dial: '+34', name: 'España'),
  (flag: '🇧🇷', dial: '+55', name: 'Brasil'),
  (flag: '🇺🇸', dial: '+1', name: 'EE. UU.'),
  (flag: '🇪🇨', dial: '+593', name: 'Ecuador'),
  (flag: '🇧🇴', dial: '+591', name: 'Bolivia'),
  (flag: '🇻🇪', dial: '+58', name: 'Venezuela'),
  (flag: '🇵🇾', dial: '+595', name: 'Paraguay'),
  (flag: '🇺🇾', dial: '+598', name: 'Uruguay'),
  (flag: '🇬🇹', dial: '+502', name: 'Guatemala'),
  (flag: '🇨🇷', dial: '+506', name: 'Costa Rica'),
  (flag: '🇵🇦', dial: '+507', name: 'Panamá'),
  (flag: '🇩🇴', dial: '+1', name: 'Rep. Dominicana'),
];

class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  bool _refreshingQr = false;
  bool _resettingSession = false;
  bool _redirectingHome = false;
  Timer? _healthTimer;

  @override
  void initState() {
    super.initState();
    _healthTimer = Timer.periodic(
      const Duration(seconds: 5),
      (_) => _checkBotAlive(),
    );
  }

  @override
  void dispose() {
    _healthTimer?.cancel();
    super.dispose();
  }

  Future<void> _checkBotAlive() async {
    if (!mounted || _redirectingHome) return;
    try {
      final health = await ref.read(botRepositoryProvider).getHealth();
      if (!health.ok) _goHome();
    } catch (_) {
      _goHome();
    }
  }

  void _goHome() {
    if (!mounted || _redirectingHome) return;
    _redirectingHome = true;
    context.go('/termux');
  }

  Future<void> _refreshAll() async {
    await Future.wait([
      ref.read(dashboardStatusProvider.notifier).refresh(),
      ref.read(accessProvider.notifier).refresh(),
    ]);
  }

  Future<void> _toggleOllama(
    BuildContext context,
    bool currentlyRunning,
  ) async {
    try {
      final repo = ref.read(botRepositoryProvider);
      if (currentlyRunning) {
        await repo.stopOllama();
      } else {
        await repo.startOllama();
      }
      await ref.read(dashboardStatusProvider.notifier).refresh();
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    }
  }

  Future<void> _resetSession() async {
    final confirmed = await showDoubleConfirmDialog(
      context,
      title: 'Resetear sesión de WhatsApp',
      firstMessage: 'Se eliminará la sesión guardada y deberás vincular WhatsApp de nuevo con un código QR.',
      secondMessage: '¿Deseas resetear la sesión ahora?',
      confirmLabel: 'Resetear sesión',
    );
    if (!confirmed || !mounted) return;
    setState(() => _resettingSession = true);
    try {
      await ref.read(botRepositoryProvider).logoutSession();
      await Future<void>.delayed(const Duration(milliseconds: 800));
      await ref.read(dashboardStatusProvider.notifier).refresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Sesión reseteada. Escanea un nuevo código QR.'),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _resettingSession = false);
    }
  }

  Future<void> _refreshQr() async {
    setState(() => _refreshingQr = true);
    try {
      await ref.read(dashboardStatusProvider.notifier).refreshQr();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _refreshingQr = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(wsConnectionStateProvider, (previous, next) {
      final prev = previous?.asData?.value;
      final current = next.asData?.value;
      if (prev == WsConnectionState.connected &&
          (current == WsConnectionState.disconnected ||
              current == WsConnectionState.reconnecting)) {
        Future<void>.delayed(const Duration(seconds: 2), _checkBotAlive);
      }
      if (prev != WsConnectionState.connected &&
          current == WsConnectionState.connected) {
        _refreshAll();
      }
    });
    final statusAsync = ref.watch(dashboardStatusProvider);
    final accessAsync = ref.watch(accessProvider);

    return Scaffold(
      appBar: AppBar(
        title: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.asset(
                'assets/Logo.png',
                width: 34,
                height: 34,
                fit: BoxFit.cover,
              ),
            ),
            const SizedBox(width: 10),
            const Flexible(
              child: Text(
                'Panel Citeva',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Diagnóstico',
            onPressed: () => context.push('/diagnostics'),
            icon: const Icon(Icons.health_and_safety_outlined),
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
        error: (err, _) {
          WidgetsBinding.instance.addPostFrameCallback((_) => _goHome());
          return StateLoadingView(
            message: 'Motor local detenido. Volviendo al inicio...',
          );
        },
        data: (status) => RefreshIndicator(
          onRefresh: _refreshAll,
          child: LayoutBuilder(
            builder: (context, constraints) {
              final isWide = constraints.maxWidth >= 760;
              return ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  _ConnectionHeaderCard(
                    status: status,
                    resettingSession: _resettingSession,
                    onResetSession: _resetSession,
                  ),
                  if (!status.isConnected) ...[
                    const SizedBox(height: 16),
                    _QrPairingCard(
                      qrData: status.qrData,
                      pairingCode: status.pairingCode,
                      loading: _refreshingQr,
                      onRefreshQr: _refreshQr,
                      onRequestPairCode: (phone) => ref
                          .read(dashboardStatusProvider.notifier)
                          .requestPairingCode(phone),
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
                          child: _ServicesCard(
                            services: status.services,
                            onToggleOllama: (running) =>
                                _toggleOllama(context, running),
                          ),
                        ),
                      ],
                    )
                  else ...[
                    _ActivityChartCard(points: status.hourlyActivity),
                    const SizedBox(height: 16),
                    _ServicesCard(
                      services: status.services,
                      onToggleOllama: (running) =>
                          _toggleOllama(context, running),
                    ),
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
  const _ConnectionHeaderCard({
    required this.status,
    required this.resettingSession,
    required this.onResetSession,
  });

  final BotStatus status;
  final bool resettingSession;
  final VoidCallback onResetSession;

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
                    ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: Image.asset(
                        'assets/Logo.png',
                        width: 44,
                        height: 44,
                        fit: BoxFit.cover,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Flexible(
                      child: Column(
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
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: resettingSession ? null : onResetSession,
              icon: const Icon(Icons.restart_alt_rounded),
              label: Text(
                resettingSession
                    ? 'Reseteando sesión...'
                    : 'Resetear sesión de WhatsApp',
              ),
            ),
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
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 16, color: theme.colorScheme.primary),
        const SizedBox(width: 6),
        Flexible(
          child: Text.rich(
            TextSpan(
              children: [
                TextSpan(
                  text: '$label: ',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
                TextSpan(
                  text: value,
                  style: theme.textTheme.bodySmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _QrPairingCard extends StatefulWidget {
  const _QrPairingCard({
    required this.qrData,
    required this.pairingCode,
    required this.loading,
    required this.onRefreshQr,
    required this.onRequestPairCode,
  });

  final String? qrData;
  final String? pairingCode;
  final bool loading;
  final VoidCallback onRefreshQr;
  final Future<String> Function(String phone) onRequestPairCode;

  @override
  State<_QrPairingCard> createState() => _QrPairingCardState();
}

class _QrPairingCardState extends State<_QrPairingCard> {
  int _mode = 0; // 0 = QR, 1 = Código 8 dígitos
  final TextEditingController _phoneCtrl = TextEditingController();
  bool _requestingCode = false;
  String? _codeError;
  String _dialCode = '';

  @override
  void dispose() {
    _phoneCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitPhone() async {
    var phone = _phoneCtrl.text.replaceAll(RegExp(r'[^0-9]'), '');
    if (_dialCode.isNotEmpty) {
      final prefix = _dialCode.replaceAll('+', '');
      if (!phone.startsWith(prefix)) phone = '$prefix$phone';
    }
    if (phone.length < 8 || phone.length > 15) {
      setState(
        () => _codeError = 'Ingresa entre 8 y 15 dígitos (código + número).',
      );
      return;
    }
    setState(() {
      _requestingCode = true;
      _codeError = null;
    });
    try {
      await widget.onRequestPairCode(phone);
    } catch (e) {
      if (!mounted) return;
      setState(() => _codeError = AppErrorMapper.map(e).message);
    } finally {
      if (mounted) setState(() => _requestingCode = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final raw = widget.qrData?.trim() ?? '';
    final decodedBytes = _tryDecodeDataUrl(raw);
    final code = widget.pairingCode;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          children: [
            Row(
              children: [
                const Icon(Icons.phonelink_lock_rounded),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Vincular sesión de WhatsApp',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            SegmentedButton<int>(
              segments: const [
                ButtonSegment(
                  value: 0,
                  icon: Icon(Icons.qr_code_2_rounded),
                  label: Text('Código QR'),
                ),
                ButtonSegment(
                  value: 1,
                  icon: Icon(Icons.pin_outlined),
                  label: Text('Código 8 dígitos'),
                ),
              ],
              selected: {_mode},
              onSelectionChanged: (s) => setState(() => _mode = s.first),
            ),
            const SizedBox(height: 16),
            if (_mode == 0) ...[
              if (raw.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(12),
                  child: Text('Esperando código QR del bot...'),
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
              const SizedBox(height: 12),
              FilledButton.tonalIcon(
                onPressed: widget.loading ? null : widget.onRefreshQr,
                icon: widget.loading
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.refresh_rounded, size: 18),
                label: const Text('Actualizar QR'),
              ),
              const SizedBox(height: 8),
              Text(
                'Abre WhatsApp → Dispositivos vinculados → Vincular un dispositivo.',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
                textAlign: TextAlign.center,
              ),
            ] else ...[
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    width: 118,
                    child: DropdownButtonFormField<String>(
                      initialValue: _dialCode,
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: 'País'),
                      items: [
                        const DropdownMenuItem(
                          value: '',
                          child: Text('🏳️  Otro'),
                        ),
                        ..._countries.map(
                          (c) => DropdownMenuItem(
                            value: c.dial,
                            child: Text('${c.flag}  ${c.dial}'),
                          ),
                        ),
                      ],
                      onChanged: (value) {
                        setState(() {
                          _dialCode = value ?? '';
                          _codeError = null;
                        });
                      },
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _phoneCtrl,
                      keyboardType: TextInputType.phone,
                      decoration: InputDecoration(
                        labelText: _dialCode.isEmpty
                            ? 'Número completo'
                            : 'Número',
                        hintText: _dialCode.isEmpty
                            ? '+[código][número]'
                            : '999999999',
                        prefixIcon: const Icon(Icons.phone_android_rounded),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton(
                    onPressed: _requestingCode ? null : _submitPhone,
                    child: _requestingCode
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Text('Generar'),
                  ),
                ],
              ),
              if (_codeError != null) ...[
                const SizedBox(height: 8),
                Text(
                  _codeError!,
                  style: TextStyle(color: theme.colorScheme.error),
                ),
              ],
              if (code != null && code.isNotEmpty) ...[
                const SizedBox(height: 16),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 18,
                    vertical: 12,
                  ),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.primaryContainer.withValues(
                      alpha: 0.4,
                    ),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      SelectableText(
                        code,
                        style: theme.textTheme.headlineSmall?.copyWith(
                          fontFamily: 'monospace',
                          fontWeight: FontWeight.w800,
                          letterSpacing: 3,
                        ),
                      ),
                      const SizedBox(width: 8),
                      IconButton(
                        tooltip: 'Copiar código',
                        onPressed: () {
                          Clipboard.setData(ClipboardData(text: code));
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Código copiado.')),
                          );
                        },
                        icon: const Icon(Icons.copy_rounded),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 8),
              Text(
                'WhatsApp → Dispositivos vinculados → Vincular con el número de teléfono.',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
                textAlign: TextAlign.center,
              ),
            ],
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
  const _ServicesCard({required this.services, this.onToggleOllama});

  final List<ExternalServiceInfo> services;
  final ValueChanged<bool>? onToggleOllama;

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
                      if (svc.name.toLowerCase() == 'ollama' &&
                          onToggleOllama != null)
                        TextButton(
                          onPressed: () => onToggleOllama!(svc.available),
                          child: Text(svc.available ? 'Detener' : 'Iniciar'),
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
                    'No hay usuarios autorizados en este momento.',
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
                                  chat.displayName,
                                  style: theme.textTheme.bodyMedium?.copyWith(
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                Text(
                                  chat.users
                                      .map((u) {
                                        return u.displayName;
                                      })
                                      .join(' • '),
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
