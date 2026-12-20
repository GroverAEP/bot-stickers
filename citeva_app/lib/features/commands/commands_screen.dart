import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/state/app_providers.dart';
import '../../core/utils/app_error.dart';
import '../../shared/models/command_def.dart';
import '../../shared/widgets/state_views.dart';

class CommandsScreen extends ConsumerStatefulWidget {
  const CommandsScreen({super.key});

  @override
  ConsumerState<CommandsScreen> createState() => _CommandsScreenState();
}

class _CommandsScreenState extends ConsumerState<CommandsScreen> {
  final TextEditingController _consoleCtrl = TextEditingController();
  CommandArea? _selectedArea;
  bool _onlyFavorites = false;
  String _searchQuery = '';

  @override
  void dispose() {
    _consoleCtrl.dispose();
    super.dispose();
  }

  void _openExecute(CommandDef cmd, {String? rawInput}) {
    context.push(
      '/commands/run',
      extra: {'command': cmd, 'rawInput': rawInput},
    );
  }

  @override
  Widget build(BuildContext context) {
    final commandsAsync = ref.watch(commandsCatalogProvider);
    final favorites = ref.watch(favoriteCommandsProvider);
    final statusAsync = ref.watch(dashboardStatusProvider);
    final prefix = statusAsync.asData?.value.prefix ?? '.';
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Consola y Comandos')),
      body: commandsAsync.when(
        loading: () =>
            const StateLoadingView(message: 'Cargando catálogo de comandos...'),
        error: (err, _) => StateErrorView(
          message: AppErrorMapper.map(err).message,
          onRetry: () => ref.invalidate(commandsCatalogProvider),
        ),
        data: (commands) {
          final filtered = commands.where((cmd) {
            if (_onlyFavorites && !favorites.contains(cmd.name)) return false;
            if (_selectedArea != null && cmd.area != _selectedArea) {
              return false;
            }
            if (_searchQuery.trim().isNotEmpty) {
              final q = _searchQuery.trim().toLowerCase().replaceFirst('.', '');
              final matchesName = cmd.name.toLowerCase().contains(q);
              final matchesAlias = cmd.aliases.any(
                (a) => a.toLowerCase().contains(q),
              );
              final matchesDesc = cmd.description.toLowerCase().contains(q);
              if (!matchesName && !matchesAlias && !matchesDesc) return false;
            }
            return true;
          }).toList();

          final quickCommands = commands
              .where((c) => favorites.contains(c.name))
              .take(8)
              .toList();

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              // Consola rápida con autocompletado
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Consola rápida',
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 10),
                      Autocomplete<CommandDef>(
                        displayStringForOption: (c) => '$prefix${c.name}',
                        optionsBuilder: (value) {
                          final q = value.text
                              .trim()
                              .toLowerCase()
                              .replaceFirst(prefix, '')
                              .split(' ')
                              .first;
                          if (q.isEmpty) return commands.take(8);
                          return commands.where(
                            (c) =>
                                c.name.contains(q) ||
                                c.aliases.any((a) => a.contains(q)),
                          );
                        },
                        onSelected: (cmd) {
                          _consoleCtrl.text = '$prefix${cmd.name} ';
                          _openExecute(cmd, rawInput: _consoleCtrl.text);
                        },
                        fieldViewBuilder: (ctx, textCtrl, focusNode, onSubmitted) {
                          return Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: textCtrl,
                                  focusNode: focusNode,
                                  onChanged: (val) =>
                                      setState(() => _searchQuery = val),
                                  decoration: InputDecoration(
                                    hintText:
                                        'Buscar o escribir comando (ej. ${prefix}cortar 5 15)',
                                    prefixIcon: const Icon(Icons.search),
                                    suffixIcon: textCtrl.text.isNotEmpty
                                        ? IconButton(
                                            onPressed: () {
                                              textCtrl.clear();
                                              setState(() => _searchQuery = '');
                                            },
                                            icon: const Icon(Icons.clear),
                                          )
                                        : null,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              FilledButton(
                                onPressed: () {
                                  final raw = textCtrl.text.trim();
                                  final token = raw
                                      .replaceFirst(prefix, '')
                                      .split(RegExp(r'\s+'))
                                      .first
                                      .toLowerCase();
                                  final match = commands.firstWhere(
                                    (c) =>
                                        c.name == token ||
                                        c.aliases.contains(token),
                                    orElse: () => commands.first,
                                  );
                                  _openExecute(match, rawInput: raw);
                                },
                                child: const Text('Abrir'),
                              ),
                            ],
                          );
                        },
                      ),
                      if (quickCommands.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        Text(
                          'Accesos rápidos',
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: quickCommands
                              .map(
                                (cmd) => ActionChip(
                                  avatar: const Icon(
                                    Icons.flash_on_rounded,
                                    size: 16,
                                  ),
                                  label: Text('$prefix${cmd.name}'),
                                  onPressed: () => _openExecute(cmd),
                                ),
                              )
                              .toList(),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 14),
              // Filtro por área
              SizedBox(
                height: 42,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: FilterChip(
                        label: const Text('Favoritos'),
                        selected: _onlyFavorites,
                        onSelected: (val) =>
                            setState(() => _onlyFavorites = val),
                        avatar: Icon(
                          _onlyFavorites
                              ? Icons.star_rounded
                              : Icons.star_border_rounded,
                          size: 16,
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: const Text('Todas'),
                        selected: _selectedArea == null,
                        onSelected: (_) => setState(() => _selectedArea = null),
                      ),
                    ),
                    ...CommandArea.values.map(
                      (area) => Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          label: Text(area.label),
                          selected: _selectedArea == area,
                          onSelected: (_) => setState(
                            () => _selectedArea = _selectedArea == area
                                ? null
                                : area,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              Text(
                'Catálogo (${filtered.length})',
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 8),
              if (filtered.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 32),
                  child: StateEmptyView(
                    icon: Icons.search_off_rounded,
                    title: 'Sin coincidencias',
                    subtitle: 'Prueba con otro término o limpia el filtro.',
                  ),
                )
              else
                ...filtered.map((cmd) {
                  final isFav = favorites.contains(cmd.name);
                  return Card(
                    margin: const EdgeInsets.only(bottom: 10),
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: LayoutBuilder(
                        builder: (context, constraints) {
                          final compact = constraints.maxWidth < 430;
                          final ejecutar = FilledButton.tonalIcon(
                            onPressed: () => _openExecute(cmd),
                            icon: const Icon(
                              Icons.play_arrow_rounded,
                              size: 18,
                            ),
                            label: const Text('Ejecutar'),
                          );
                          return Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 10,
                                      vertical: 4,
                                    ),
                                    decoration: BoxDecoration(
                                      color: theme.colorScheme.primaryContainer,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      '$prefix${cmd.name}',
                                      style: TextStyle(
                                        color: theme.colorScheme.primary,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      cmd.area.label,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: theme.textTheme.labelMedium
                                          ?.copyWith(
                                            color: theme
                                                .colorScheme
                                                .onSurfaceVariant,
                                          ),
                                    ),
                                  ),
                                  IconButton(
                                    tooltip: isFav
                                        ? 'Quitar de favoritos'
                                        : 'Agregar a favoritos',
                                    onPressed: () => ref
                                        .read(favoriteCommandsProvider.notifier)
                                        .toggleFavorite(cmd.name),
                                    icon: Icon(
                                      isFav
                                          ? Icons.star_rounded
                                          : Icons.star_border_rounded,
                                      color: isFav
                                          ? const Color(0xFFF59E0B)
                                          : null,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              Text(cmd.description),
                              const SizedBox(height: 8),
                              Wrap(
                                spacing: 12,
                                runSpacing: 4,
                                children: [
                                  if (cmd.aliases.isNotEmpty)
                                    Text(
                                      'Alias: ${cmd.aliases.map((a) => '$prefix$a').join(', ')}',
                                      style: theme.textTheme.bodySmall
                                          ?.copyWith(
                                            color: theme
                                                .colorScheme
                                                .onSurfaceVariant,
                                          ),
                                    ),
                                  if (cmd.parameters.isNotEmpty)
                                    Text(
                                      'Parámetros: ${cmd.parameters}',
                                      style: theme.textTheme.bodySmall
                                          ?.copyWith(
                                            color: theme
                                                .colorScheme
                                                .onSurfaceVariant,
                                          ),
                                    ),
                                  Text(
                                    'Ej: ${cmd.example}',
                                    style: theme.textTheme.bodySmall?.copyWith(
                                      color: theme.colorScheme.tertiary,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              if (compact)
                                SizedBox(
                                  width: double.infinity,
                                  child: ejecutar,
                                )
                              else
                                Align(
                                  alignment: Alignment.centerRight,
                                  child: ejecutar,
                                ),
                            ],
                          );
                        },
                      ),
                    ),
                  );
                }),
            ],
          );
        },
      ),
    );
  }
}
