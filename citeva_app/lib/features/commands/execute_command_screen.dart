import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/default_commands_catalog.dart';
import '../../core/state/app_providers.dart';
import '../../core/utils/app_error.dart';
import '../../core/utils/command_validators.dart';
import '../../shared/models/chat_info.dart';
import '../../shared/models/command_def.dart';
import '../../shared/models/command_result.dart';
import '../../shared/widgets/confirm_dialogs.dart';
import '../../shared/widgets/pagination_bar.dart';
import '../../shared/widgets/state_views.dart';
import 'command_result_dialog.dart';

class ExecuteCommandScreen extends ConsumerStatefulWidget {
  const ExecuteCommandScreen({
    super.key,
    this.initialCommand,
    this.initialRawInput,
  });

  final CommandDef? initialCommand;
  final String? initialRawInput;

  @override
  ConsumerState<ExecuteCommandScreen> createState() =>
      _ExecuteCommandScreenState();
}

class _ExecuteCommandScreenState extends ConsumerState<ExecuteCommandScreen> {
  late CommandDef _selectedCommand;
  String? _selectedChatJid;

  final TextEditingController _argsCtrl = TextEditingController();
  final TextEditingController _packLinkCtrl = TextEditingController();
  final TextEditingController _chatSearchCtrl = TextEditingController();
  int _chatPage = 0;
  final List<String> _packLinks = [];

  PlatformFile? _pickedFile;
  UploadedMedia? _uploadedMedia;
  double _uploadProgress = 0;
  bool _uploading = false;
  CancelToken? _uploadCancelToken;
  bool _submitting = false;

  ValidationResult? _validationError;

  @override
  void initState() {
    super.initState();
    _selectedCommand = widget.initialCommand ?? kDefaultCitevaCommands.first;
    final raw = widget.initialRawInput?.trim() ?? '';
    if (raw.isNotEmpty) {
      final parts = raw.split(RegExp(r'\s+'));
      if (parts.length > 1) {
        final rest = parts.sublist(1).join(' ');
        if (_selectedCommand.isPackBuilder) {
          _packLinks.addAll(CommandValidators.splitPackLinks(rest));
        } else {
          _argsCtrl.text = rest;
        }
      }
    }
  }

  @override
  void dispose() {
    _uploadCancelToken?.cancel('Pantalla cerrada');
    _argsCtrl.dispose();
    _packLinkCtrl.dispose();
    _chatSearchCtrl.dispose();
    super.dispose();
  }

  List<ChatInfo> _chatsDelTipo(List<ChatInfo> chats) {
    final query = _chatSearchCtrl.text.trim().toLowerCase();
    if (query.isEmpty) return const [];
    return chats.where((chat) {
      if (!chat.isGroup) return false;
      return chat.displayName.toLowerCase().contains(query);
    }).toList();
  }

  String? _chatActivo(List<ChatInfo> chats) {
    final seleccionado = _selectedChatJid;
    if (seleccionado == null) return null;
    final match = chats.where((c) => c.jid == seleccionado);
    return match.isEmpty ? null : seleccionado;
  }

  ChatInfo? _chatSeleccionado(List<ChatInfo> chats) {
    final id = _selectedChatJid;
    if (id == null) return null;
    for (final chat in chats) {
      if (chat.jid == id) return chat;
    }
    return null;
  }

  List<String> _buildArgsList() {
    if (_selectedCommand.isPackBuilder) {
      if (_packLinks.isEmpty) return const [];
      return [_packLinks.join('-')];
    }
    final raw = _argsCtrl.text.trim();
    if (raw.isEmpty) return const [];
    return raw.split(RegExp(r'\s+')).where((e) => e.isNotEmpty).toList();
  }

  Future<void> _pickAndUploadMedia() async {
    final fileType = switch (_selectedCommand.mediaRequirement) {
      MediaRequirement.audio => FileType.audio,
      MediaRequirement.imageOrVideo => FileType.media,
      _ => FileType.any,
    };

    final files = await FilePicker.pickFiles(type: fileType);
    if (files.isEmpty) return;

    final file = files.first;
    if (file.path == null || file.path!.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('No se pudo obtener la ruta local del archivo.'),
        ),
      );
      return;
    }

    final cancelToken = CancelToken();
    setState(() {
      _pickedFile = file;
      _uploadedMedia = null;
      _uploading = true;
      _uploadProgress = 0;
      _uploadCancelToken = cancelToken;
      _validationError = null;
    });

    try {
      final uploaded = await ref
          .read(botRepositoryProvider)
          .uploadMedia(
            filePath: file.path!,
            filename: file.name,
            cancelToken: cancelToken,
            onSendProgress: (sent, total) {
              if (!mounted || total <= 0) return;
              setState(() => _uploadProgress = sent / total);
            },
          );
      if (!mounted) return;
      setState(() {
        _uploadedMedia = uploaded;
        _uploading = false;
      });
    } catch (e) {
      if (!mounted) return;
      final mapped = AppErrorMapper.map(e);
      setState(() {
        _uploading = false;
        _uploadProgress = 0;
        if (cancelToken.isCancelled) {
          _pickedFile = null;
        }
      });
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(mapped.message)));
    }
  }

  void _cancelUpload() {
    _uploadCancelToken?.cancel('Subida cancelada por el usuario');
  }

  void _addPackLink() {
    final raw = _packLinkCtrl.text.trim();
    if (raw.isEmpty) return;
    final candidates = CommandValidators.splitPackLinks(raw);
    for (final link in candidates) {
      if (!CommandValidators.isValidHttpUrl(link)) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('URL inválida: $link')));
        return;
      }
    }
    if (_packLinks.length + candidates.length > 15) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Máximo 15 enlaces por pack.')),
      );
      return;
    }
    setState(() {
      _packLinks.addAll(candidates);
      _packLinkCtrl.clear();
      _validationError = null;
    });
  }

  Future<void> _submit(
    List<ChatInfo> chats,
    String prefix,
    String? chatJid,
  ) async {
    if (chatJid == null || chatJid.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Selecciona un chat destino.')),
      );
      return;
    }

    if (_uploading) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Espera a que finalice la subida del archivo.'),
        ),
      );
      return;
    }

    final args = _buildArgsList();
    final hasMedia = _uploadedMedia != null;
    final validation = CommandValidators.validateCommand(
      _selectedCommand.name,
      args,
      hasMedia: hasMedia,
    );

    if (!validation.isValid) {
      setState(() => _validationError = validation);
      return;
    }
    setState(() => _validationError = null);

    final previewText = '$prefix${_selectedCommand.name} ${args.join(' ')}'
        .trim();
    final chatName = chats
        .firstWhere(
          (c) => c.jid == chatJid,
          orElse: () => ChatInfo(
            jid: chatJid,
            name: '',
            isGroup: chatJid.endsWith('@g.us'),
          ),
        )
        .displayName;

    final confirmed = await showConfirmDialog(
      context,
      title: 'Confirmar ejecución',
      message: 'Se ejecutará "$previewText" para el chat "$chatName".',
      confirmLabel: 'Ejecutar',
    );
    if (!confirmed || !mounted) return;

    final messenger = ScaffoldMessenger.of(context);
    final notifier = ref.read(resultsProvider.notifier);
    final colorScheme = Theme.of(context).colorScheme;
    final errorColor = colorScheme.error;
    final rootNavigator = Navigator.of(context, rootNavigator: true);

    setState(() => _submitting = true);
    try {
      final result = await ref
          .read(botRepositoryProvider)
          .runCommand(
            chat: chatJid,
            command: _selectedCommand.name,
            args: args,
            mediaIds: _uploadedMedia != null
                ? [_uploadedMedia!.mediaId]
                : const [],
          );
      notifier.prependLocal(result);
      if (!mounted) return;

      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        const SnackBar(
          duration: Duration(minutes: 15),
          content: Row(
            children: [
              SizedBox(
                width: 18,
                height: 18,
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
              SizedBox(width: 12),
              Expanded(child: Text('Ejecutando comando')),
            ],
          ),
        ),
      );

      setState(() => _submitting = false);
      context.pop();

      CommandResult completed;
      try {
        if (result.status.isTerminal) {
          await Future<void>.delayed(const Duration(milliseconds: 450));
          completed = result;
        } else {
          completed = await notifier.waitForResult(result.id);
        }
      } catch (_) {
        messenger.hideCurrentSnackBar();
        messenger.showSnackBar(
          const SnackBar(
            content: Text('No se pudo confirmar la ejecución del comando.'),
          ),
        );
        return;
      }

      messenger.hideCurrentSnackBar();
      if (rootNavigator.mounted) {
        await showCommandResultDialog(
          rootNavigator.context,
          result: completed,
          chatName: chatName,
          prefix: prefix,
        );
      } else if (completed.status == CommandRunStatus.error) {
        final detalle = completed.message?.trim() ?? '';
        messenger.showSnackBar(
          SnackBar(
            backgroundColor: errorColor,
            content: Row(
              children: [
                Icon(Icons.error_outline_rounded, color: colorScheme.onError),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    detalle.isNotEmpty
                        ? 'Error: $detalle'
                        : 'Error al ejecutar el comando',
                    style: TextStyle(color: colorScheme.onError),
                  ),
                ),
              ],
            ),
          ),
        );
      } else {
        messenger.showSnackBar(
          SnackBar(
            content: Row(
              children: [
                Icon(
                  Icons.check_circle_rounded,
                  color: colorScheme.onInverseSurface,
                ),
                const SizedBox(width: 10),
                const Expanded(child: Text('Comando ejecutado')),
              ],
            ),
          ),
        );
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final chatsAsync = ref.watch(chatsProvider);
    final chats = chatsAsync.asData?.value ?? const <ChatInfo>[];
    final commandsAsync = ref.watch(commandsCatalogProvider);
    final prefix =
        ref.watch(dashboardStatusProvider).asData?.value.prefix ?? '.';
    final theme = Theme.of(context);

    final allCommands = commandsAsync.asData?.value ?? kDefaultCitevaCommands;
    final argsPreview = _buildArgsList().join(' ');
    final commandPreview =
        '$prefix${_selectedCommand.name}${argsPreview.isNotEmpty ? ' $argsPreview' : ''}';

    return Scaffold(
      appBar: AppBar(title: Text('Ejecutar $prefix${_selectedCommand.name}')),
      body: chatsAsync.hasError && chats.isEmpty
          ? StateErrorView(
              message: AppErrorMapper.map(chatsAsync.error!).message,
              onRetry: () => ref.invalidate(chatsProvider),
            )
          : Builder(
              builder: (context) {
                final chatsFiltrados = _chatsDelTipo(chats);
                final pageSize = ref.watch(pageSizeProvider);
                final totalPages = chatsFiltrados.isEmpty
                    ? 1
                    : (chatsFiltrados.length + pageSize - 1) ~/ pageSize;
                final page = _chatPage.clamp(0, totalPages - 1);
                final chatsPagina = chatsFiltrados
                    .skip(page * pageSize)
                    .take(pageSize)
                    .toList();
                final activeChat = _chatActivo(chats);
                final selectedChat = _chatSeleccionado(chats);
                final searchQuery = _chatSearchCtrl.text.trim();

                return ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    // Selector de comando
                    DropdownButtonFormField<String>(
                      initialValue: _selectedCommand.name,
                      isExpanded: true,
                      decoration: const InputDecoration(
                        labelText: 'Comando',
                        prefixIcon: Icon(Icons.terminal_rounded),
                      ),
                      items: allCommands
                          .map(
                            (c) => DropdownMenuItem(
                              value: c.name,
                              child: Text(
                                '$prefix${c.name} — ${c.area.label}',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          )
                          .toList(),
                      onChanged: (val) {
                        if (val == null) return;
                        final found = allCommands.firstWhere(
                          (c) => c.name == val,
                        );
                        setState(() {
                          _selectedCommand = found;
                          _validationError = null;
                        });
                      },
                    ),
                    const SizedBox(height: 10),
                    // Ayuda contextual del comando
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              _selectedCommand.description,
                              style: theme.textTheme.bodyMedium,
                            ),
                            const SizedBox(height: 6),
                            if (_selectedCommand.parameters.isNotEmpty)
                              Text(
                                'Parámetros: ${_selectedCommand.parameters}',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: theme.colorScheme.onSurfaceVariant,
                                ),
                              ),
                            Text(
                              'Ejemplo: ${_selectedCommand.example}',
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: theme.colorScheme.tertiary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    // Chat destino
                    if (chats.isEmpty)
                      const Card(
                        child: Padding(
                          padding: EdgeInsets.all(14),
                          child: Text(
                            'No hay chats disponibles todavía. Vincula WhatsApp o espera a que el bot reciba mensajes.',
                          ),
                        ),
                      )
                    else
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Icon(
                                    Icons.chat_bubble_outline_rounded,
                                    color: theme.colorScheme.primary,
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    'Chat destino',
                                    style: theme.textTheme.titleSmall?.copyWith(
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              if (selectedChat != null) ...[
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 10,
                                  ),
                                  decoration: BoxDecoration(
                                    color: theme.colorScheme.primaryContainer
                                        .withValues(alpha: 0.45),
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(
                                      color: theme.colorScheme.primary
                                          .withValues(alpha: 0.35),
                                    ),
                                  ),
                                  child: Row(
                                    children: [
                                      Icon(
                                        Icons.groups_rounded,
                                        color: theme.colorScheme.primary,
                                        size: 22,
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              'Grupo seleccionado',
                                              style: theme.textTheme.labelSmall
                                                  ?.copyWith(
                                                    color: theme
                                                        .colorScheme
                                                        .primary,
                                                    fontWeight: FontWeight.w700,
                                                  ),
                                            ),
                                            Text(
                                              selectedChat.displayName,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: theme.textTheme.bodyMedium
                                                  ?.copyWith(
                                                    fontWeight: FontWeight.w700,
                                                  ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      Icon(
                                        Icons.check_circle_rounded,
                                        color: theme.colorScheme.primary,
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(height: 10),
                              ],
                              TextField(
                                key: const Key('execute_chat_search'),
                                controller: _chatSearchCtrl,
                                onChanged: (_) => setState(() => _chatPage = 0),
                                decoration: InputDecoration(
                                  labelText: 'Buscar grupo',
                                  hintText: 'Escribe el nombre...',
                                  prefixIcon: const Icon(Icons.search_rounded),
                                  suffixIcon: _chatSearchCtrl.text.isEmpty
                                      ? null
                                      : IconButton(
                                          tooltip: 'Limpiar búsqueda',
                                          onPressed: () {
                                            _chatSearchCtrl.clear();
                                            setState(() => _chatPage = 0);
                                          },
                                          icon: const Icon(Icons.clear_rounded),
                                        ),
                                ),
                              ),
                              if (searchQuery.isNotEmpty) ...[
                                const SizedBox(height: 10),
                                if (chatsFiltrados.isEmpty)
                                  Text(
                                    'No se encontraron grupos con ese nombre.',
                                    style: theme.textTheme.bodySmall?.copyWith(
                                      color: theme.colorScheme.onSurfaceVariant,
                                    ),
                                  )
                                else ...[
                                  ...chatsPagina.map((c) {
                                    final selected = c.jid == activeChat;
                                    return ListTile(
                                      dense: true,
                                      contentPadding: EdgeInsets.zero,
                                      leading: Icon(
                                        Icons.groups_rounded,
                                        color: selected
                                            ? theme.colorScheme.primary
                                            : theme
                                                  .colorScheme
                                                  .onSurfaceVariant,
                                      ),
                                      title: Text(
                                        c.displayName,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                      selected: selected,
                                      trailing: selected
                                          ? Icon(
                                              Icons.check_circle_rounded,
                                              color: theme.colorScheme.primary,
                                            )
                                          : null,
                                      onTap: () {
                                        _chatSearchCtrl.clear();
                                        setState(() {
                                          _selectedChatJid = c.jid;
                                          _chatPage = 0;
                                        });
                                      },
                                    );
                                  }),
                                  if (totalPages > 1)
                                    PaginationBar(
                                      page: page,
                                      totalPages: totalPages,
                                      totalItems: chatsFiltrados.length,
                                      pageSize: pageSize,
                                      onPageChanged: (value) =>
                                          setState(() => _chatPage = value),
                                    ),
                                ],
                              ] else if (selectedChat == null) ...[
                                const SizedBox(height: 8),
                                Text(
                                  'Escribe el nombre de un grupo para buscar y seleccionarlo.',
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: theme.colorScheme.onSurfaceVariant,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    const SizedBox(height: 16),
                    // Constructor de enlaces para .packn / .packa o campo de argumentos
                    if (_selectedCommand.isPackBuilder)
                      _buildPackLinksSection(theme)
                    else
                      _buildStandardArgsSection(theme),
                    const SizedBox(height: 16),
                    // Adjuntos multimedia
                    _buildMediaSection(theme),
                    if (_validationError != null &&
                        !_validationError!.isValid) ...[
                      const SizedBox(height: 14),
                      Card(
                        color: theme.colorScheme.errorContainer.withValues(
                          alpha: 0.4,
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Icon(
                                    Icons.error_outline_rounded,
                                    color: theme.colorScheme.error,
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      _validationError!.errorMessage ??
                                          'Argumentos inválidos',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              if (_validationError!.helpHint != null) ...[
                                const SizedBox(height: 6),
                                Text(
                                  _validationError!.helpHint!,
                                  style: theme.textTheme.bodySmall,
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 18),
                    // Vista previa del comando
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Vista previa',
                              style: theme.textTheme.labelSmall?.copyWith(
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                            ),
                            const SizedBox(height: 6),
                            SelectableText(
                              commandPreview,
                              style: theme.textTheme.titleMedium?.copyWith(
                                fontFamily: 'monospace',
                                color: theme.colorScheme.primary,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 20),
                    FilledButton.icon(
                      onPressed: _submitting
                          ? null
                          : () => _submit(chats, prefix, activeChat),
                      icon: _submitting
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.send_rounded),
                      label: Text(
                        _submitting ? 'Enviando...' : 'Ejecutar comando',
                      ),
                    ),
                  ],
                );
              },
            ),
    );
  }

  Widget _buildStandardArgsSection(ThemeData theme) {
    final quickOptions = _quickOptionsFor(_selectedCommand.name);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextField(
          controller: _argsCtrl,
          onChanged: (_) => setState(() => _validationError = null),
          decoration: InputDecoration(
            labelText: 'Argumentos',
            hintText: _selectedCommand.parameters.isEmpty
                ? 'Opcional para este comando'
                : _selectedCommand.parameters,
            prefixIcon: const Icon(Icons.tune_rounded),
          ),
        ),
        if (quickOptions.isNotEmpty) ...[
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: quickOptions
                .map(
                  (opt) => ActionChip(
                    label: Text(opt),
                    onPressed: () {
                      setState(() {
                        _argsCtrl.text = opt;
                        _validationError = null;
                      });
                    },
                  ),
                )
                .toList(),
          ),
        ],
      ],
    );
  }

  List<String> _quickOptionsFor(String name) {
    switch (name) {
      case 's':
      case 'mix':
      case 'mixsplit':
      case 'mixlr':
        return const ['aspect', 'crop', 'full'];
      case 'girar':
        return const ['90', '180', '270', 'espejo', 'vertical'];
      case 'dividir':
        return const ['2', '3', '4', '5'];
      case 'cortar':
        return const ['5 15', '0:10 0:30', '1:00 1:30'];
      case 'cv':
        return const ['1.25', '1.5', '2.0'];
      case 'voz':
        return const ['limpio', 'resumen', 'estado'];
      case 'moneda':
        return const ['cara', 'cruz'];
      case 'ppt':
        return const ['piedra', 'papel', 'tijera'];
      default:
        return const [];
    }
  }

  Widget _buildPackLinksSection(ThemeData theme) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Constructor de enlaces (${_packLinks.length}/15)',
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'Agrega enlaces de YouTube, TikTok, Instagram o imágenes; se unirán automáticamente con "-".',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _packLinkCtrl,
                    keyboardType: TextInputType.url,
                    onSubmitted: (_) => _addPackLink(),
                    decoration: const InputDecoration(
                      labelText: 'Nuevo enlace',
                      hintText: 'https://youtu.be/...',
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton.tonal(
                  onPressed: _addPackLink,
                  child: const Text('Añadir'),
                ),
              ],
            ),
            if (_packLinks.isNotEmpty) ...[
              const SizedBox(height: 10),
              ...List.generate(_packLinks.length, (i) {
                return ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: CircleAvatar(
                    radius: 12,
                    child: Text(
                      '${i + 1}',
                      style: const TextStyle(fontSize: 11),
                    ),
                  ),
                  title: Text(
                    _packLinks[i],
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  trailing: IconButton(
                    icon: const Icon(Icons.close, size: 18),
                    onPressed: () => setState(() => _packLinks.removeAt(i)),
                  ),
                );
              }),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildMediaSection(ThemeData theme) {
    final reqLabel = switch (_selectedCommand.mediaRequirement) {
      MediaRequirement.imageOrVideo => 'Video o imagen (requerido)',
      MediaRequirement.audio => 'Audio o video (requerido)',
      MediaRequirement.sticker => 'Sticker WebP (requerido)',
      MediaRequirement.links => 'No requiere archivo local (usa enlaces)',
      MediaRequirement.none => 'Adjunto multimedia (opcional)',
    };

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            LayoutBuilder(
              builder: (context, constraints) {
                final compact = constraints.maxWidth < 430;
                final info = Row(
                  children: [
                    const Icon(Icons.attach_file_rounded, size: 20),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        reqLabel,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                );
                final adjuntar = OutlinedButton.icon(
                  onPressed: _uploading ? null : _pickAndUploadMedia,
                  icon: const Icon(Icons.upload_file_rounded, size: 18),
                  label: Text(_pickedFile == null ? 'Adjuntar' : 'Cambiar'),
                );
                if (compact) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [info, const SizedBox(height: 8), adjuntar],
                  );
                }
                return Row(
                  children: [
                    Expanded(child: info),
                    const SizedBox(width: 8),
                    adjuntar,
                  ],
                );
              },
            ),
            if (_pickedFile != null) ...[
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      _pickedFile!.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall,
                    ),
                  ),
                  if (_uploadedMedia != null)
                    const Icon(
                      Icons.check_circle_rounded,
                      color: Color(0xFF22C55E),
                      size: 18,
                    ),
                ],
              ),
            ],
            if (_uploading) ...[
              const SizedBox(height: 8),
              LinearProgressIndicator(
                value: _uploadProgress > 0 ? _uploadProgress : null,
              ),
              const SizedBox(height: 6),
              Row(
                children: [
                  Expanded(
                    child: Wrap(
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      runSpacing: 4,
                      children: [
                        Text(
                          'Subiendo ${(_uploadProgress * 100).toStringAsFixed(0)}%',
                          style: theme.textTheme.labelSmall,
                        ),
                        TextButton.icon(
                          onPressed: _cancelUpload,
                          icon: const Icon(Icons.cancel_outlined, size: 16),
                          label: const Text('Cancelar subida'),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}
