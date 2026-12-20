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
import '../../shared/models/chat_info.dart';
import '../../shared/models/command_result.dart';
import '../../shared/models/log_entry.dart';
import '../../shared/widgets/confirm_dialogs.dart';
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

  String _chatLabel(String jid, List<ChatInfo> chats) {
    for (final chat in chats) {
      if (chat.jid == jid) return chat.displayName;
    }
    return ChatInfo(
      jid: jid,
      name: '',
      isGroup: jid.endsWith('@g.us'),
    ).displayName;
  }

  Future<void> _cancelExecution(CommandResult item) async {
    final etiqueta =
        '.${item.command}${item.args.isNotEmpty ? ' ${item.args.join(' ')}' : ''}';
    final confirmed = await showConfirmDialog(
      context,
      title: 'Cancelar ejecución',
      message:
          '¿Cancelar la petición de "$etiqueta"? Si está en proceso, se detendrá y se liberará la cola.',
      confirmLabel: 'Cancelar petición',
      destructive: true,
    );
    if (!confirmed || !mounted) return;
    try {
      await ref.read(botRepositoryProvider).cancelCommand(item.id);
      await ref.read(resultsProvider.notifier).refresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            item.status == CommandRunStatus.running
                ? 'Petición en ejecución cancelada.'
                : 'Petición en cola cancelada.',
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    }
  }

  Widget _buildActivePanel(
    BuildContext context,
    List<CommandResult> active,
    List<ChatInfo> chats,
    String prefix,
  ) {
    final theme = Theme.of(context);
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerHighest.withValues(
          alpha: 0.55,
        ),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: theme.colorScheme.primary.withValues(alpha: 0.28),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                Icons.pending_actions_rounded,
                size: 19,
                color: theme.colorScheme.primary,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Peticiones en curso (${active.length})',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              IconButton(
                tooltip: 'Actualizar peticiones',
                visualDensity: VisualDensity.compact,
                onPressed: () => ref.read(resultsProvider.notifier).refresh(),
                icon: const Icon(Icons.refresh_rounded, size: 19),
              ),
            ],
          ),
          const SizedBox(height: 4),
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 168),
            child: ListView.separated(
              shrinkWrap: true,
              padding: EdgeInsets.zero,
              itemCount: active.length,
              separatorBuilder: (_, _) => const SizedBox(height: 6),
              itemBuilder: (context, index) {
                final item = active[index];
                final line =
                    '$prefix${item.command}${item.args.isNotEmpty ? ' ${item.args.join(' ')}' : ''}';
                return Container(
                  padding: const EdgeInsets.fromLTRB(10, 7, 4, 7),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.surface,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(
                      color: theme.colorScheme.outline.withValues(alpha: 0.45),
                    ),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              line,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.bodyMedium?.copyWith(
                                fontFamily: 'monospace',
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              '${_chatLabel(item.chat, chats)} • ${item.status.labelEs}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.labelSmall?.copyWith(
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        tooltip: 'Cancelar petición',
                        visualDensity: VisualDensity.compact,
                        onPressed: () => _cancelExecution(item),
                        icon: Icon(
                          Icons.cancel_rounded,
                          color: theme.colorScheme.error,
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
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
      ShareParams(files: [XFile(file.path)], text: 'Logs de Citeva Bot'),
    );
  }

  @override
  Widget build(BuildContext context) {
    final logsAsync = ref.watch(logsProvider);
    final results =
        ref.watch(resultsProvider).asData?.value ?? const <CommandResult>[];
    final chats = ref.watch(chatsProvider).asData?.value ?? const <ChatInfo>[];
    final prefix =
        ref.watch(dashboardStatusProvider).asData?.value.prefix ?? '.';
    final active = results.where((r) => !r.status.isTerminal).toList();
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
                                        () => _levelFilter = _levelFilter == lvl
                                            ? null
                                            : lvl,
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
              if (active.isNotEmpty) ...[
                _buildActivePanel(context, active, chats, prefix),
                const Divider(height: 1),
              ] else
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
                          final hh = log.timestamp.hour.toString().padLeft(
                            2,
                            '0',
                          );
                          final mm = log.timestamp.minute.toString().padLeft(
                            2,
                            '0',
                          );
                          final ss = log.timestamp.second.toString().padLeft(
                            2,
                            '0',
                          );

                          return Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: theme.colorScheme.surface,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: theme.colorScheme.outline.withValues(
                                  alpha: 0.45,
                                ),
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
                                        style: theme.textTheme.labelSmall
                                            ?.copyWith(
                                              color: theme
                                                  .colorScheme
                                                  .onSurfaceVariant,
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
