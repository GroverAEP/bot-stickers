import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../core/state/app_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/app_error.dart';
import '../../shared/models/log_entry.dart';
import '../../shared/widgets/state_views.dart';

class LogsScreen extends ConsumerStatefulWidget {
  const LogsScreen({super.key});

  @override
  ConsumerState<LogsScreen> createState() => _LogsScreenState();
}

class _LogsScreenState extends ConsumerState<LogsScreen> {
  LogLevel? _levelFilter;
  String _searchQuery = '';

  List<LogEntry> _applyFilter(List<LogEntry> entries) {
    final q = _searchQuery.trim().toLowerCase();
    return entries.where((e) {
      if (_levelFilter != null && e.level != _levelFilter) return false;
      if (q.isNotEmpty) {
        final matchMsg = e.message.toLowerCase().contains(q);
        final matchSrc = (e.source ?? '').toLowerCase().contains(q);
        if (!matchMsg && !matchSrc) return false;
      }
      return true;
    }).toList();
  }

  Future<void> _copyLogs(List<LogEntry> entries) async {
    final text = entries.map((e) => e.toExportLine()).join('\n');
    await Clipboard.setData(ClipboardData(text: text));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('${entries.length} líneas copiadas al portapapeles.'),
      ),
    );
  }

  Future<void> _exportLogs(List<LogEntry> entries) async {
    final text = entries.map((e) => e.toExportLine()).join('\n');
    final dir = await getTemporaryDirectory();
    final file = File(
      '${dir.path}/citeva-logs-${DateTime.now().millisecondsSinceEpoch}.log',
    );
    await file.writeAsString(text);
    await SharePlus.instance.share(
      ShareParams(
        files: [XFile(file.path)],
        text: 'Logs de Citeva Bot',
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final logsAsync = ref.watch(logsProvider);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Logs en vivo'),
        actions: [
          IconButton(
            tooltip: 'Diagnóstico del sistema',
            onPressed: () => context.push('/diagnostics'),
            icon: const Icon(Icons.health_and_safety_outlined),
          ),
          IconButton(
            tooltip: 'Actualizar',
            onPressed: () => ref.read(logsProvider.notifier).refresh(),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: logsAsync.when(
        loading: () => const StateLoadingView(message: 'Cargando logs...'),
        error: (err, _) => StateErrorView(
          message: AppErrorMapper.map(err).message,
          onRetry: () => ref.read(logsProvider.notifier).refresh(),
        ),
        data: (entries) {
          final filtered = _applyFilter(entries);

          return Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                child: Column(
                  children: [
                    TextField(
                      onChanged: (v) => setState(() => _searchQuery = v),
                      decoration: const InputDecoration(
                        hintText: 'Buscar en logs (mensaje o módulo)...',
                        prefixIcon: Icon(Icons.search),
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(
                              children: [
                                Padding(
                                  padding: const EdgeInsets.only(right: 6),
                                  child: ChoiceChip(
                                    label: const Text('Todos'),
                                    selected: _levelFilter == null,
                                    onSelected: (_) =>
                                        setState(() => _levelFilter = null),
                                  ),
                                ),
                                ...LogLevel.values.map(
                                  (lvl) => Padding(
                                    padding: const EdgeInsets.only(right: 6),
                                    child: ChoiceChip(
                                      label: Text(lvl.tag),
                                      selected: _levelFilter == lvl,
                                      onSelected: (_) => setState(
                                        () => _levelFilter =
                                            _levelFilter == lvl ? null : lvl,
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: 'Copiar logs',
                          onPressed: filtered.isEmpty
                              ? null
                              : () => _copyLogs(filtered),
                          icon: const Icon(Icons.copy_all_rounded),
                        ),
                        IconButton(
                          tooltip: 'Exportar logs',
                          onPressed: filtered.isEmpty
                              ? null
                              : () => _exportLogs(filtered),
                          icon: const Icon(Icons.ios_share_rounded),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: filtered.isEmpty
                    ? const StateEmptyView(
                        icon: Icons.article_outlined,
                        title: 'Sin registros',
                        subtitle: 'No hay logs que coincidan con el filtro.',
                      )
                    : ListView.separated(
                        padding: const EdgeInsets.all(12),
                        itemCount: filtered.length,
                        separatorBuilder: (_, _) => const SizedBox(height: 6),
                        itemBuilder: (context, index) {
                          final log = filtered[index];
                          final color = switch (log.level) {
                            LogLevel.error => CitevaColors.error,
                            LogLevel.warn => CitevaColors.warning,
                            LogLevel.debug => CitevaColors.brandViolet,
                            LogLevel.wait => CitevaColors.warning,
                            LogLevel.process => CitevaColors.success,
                            LogLevel.info => CitevaColors.info,
                          };
                          final hh =
                              log.timestamp.hour.toString().padLeft(2, '0');
                          final mm =
                              log.timestamp.minute.toString().padLeft(2, '0');
                          final ss =
                              log.timestamp.second.toString().padLeft(2, '0');

                          return Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: theme.colorScheme.surface,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: theme.colorScheme.outline
                                    .withValues(alpha: 0.45),
                              ),
                            ),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 6,
                                    vertical: 2,
                                  ),
                                  decoration: BoxDecoration(
                                    color: color.withValues(alpha: 0.18),
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: Text(
                                    log.level.tag,
                                    style: TextStyle(
                                      color: color,
                                      fontSize: 10,
                                      fontWeight: FontWeight.w700,
                                      fontFamily: 'monospace',
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        log.message,
                                        style: const TextStyle(
                                          fontFamily: 'monospace',
                                          fontSize: 12.5,
                                        ),
                                      ),
                                      const SizedBox(height: 3),
                                      Text(
                                        '$hh:$mm:$ss${log.source != null ? ' • ${log.source}' : ''}',
                                        style:
                                            theme.textTheme.labelSmall?.copyWith(
                                          color: theme
                                              .colorScheme.onSurfaceVariant,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
              ),
            ],
          );
        },
      ),
    );
  }
}
