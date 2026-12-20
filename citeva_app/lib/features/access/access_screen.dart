import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/state/app_providers.dart';
import '../../core/utils/app_error.dart';
import '../../shared/models/access_entry.dart';
import '../../shared/models/chat_info.dart';
import '../../shared/models/fish_config.dart';
import '../../shared/widgets/confirm_dialogs.dart';
import '../../shared/widgets/pagination_bar.dart';
import '../../shared/widgets/state_views.dart';

enum _AccessFilter { todos, privados, grupos }

class AccessScreen extends ConsumerStatefulWidget {
  const AccessScreen({super.key});

  @override
  ConsumerState<AccessScreen> createState() => _AccessScreenState();
}

class _AccessScreenState extends ConsumerState<AccessScreen> {
  final TextEditingController _searchCtrl = TextEditingController();
  _AccessFilter _filter = _AccessFilter.todos;
  int _page = 0;

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  List<ChatAccess> _filtered(List<ChatAccess> chats) {
    final query = _searchCtrl.text.trim().toLowerCase();
    return chats.where((chat) {
      if (_filter == _AccessFilter.privados && chat.isGroup) return false;
      if (_filter == _AccessFilter.grupos && !chat.isGroup) return false;
      if (query.isEmpty) return true;
      return chat.displayName.toLowerCase().contains(query) ||
          chat.chatJid.toLowerCase().contains(query);
    }).toList();
  }

  Future<void> _showAddUserDialog({ChatAccess? chat}) async {
    final chats = ref.read(chatsProvider).asData?.value ?? const <ChatInfo>[];
    final chatCtrl = TextEditingController(
      text: chat?.chatJid ?? (chats.isNotEmpty ? chats.first.jid : ''),
    );
    final userCtrl = TextEditingController();
    String? selectedChat =
        chat?.chatJid ?? (chats.isNotEmpty ? chats.first.jid : null);

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('Autorizar usuario (.add_user)'),
          content: SizedBox(
            width: 380,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (chat != null)
                  Align(
                    alignment: Alignment.centerLeft,
                    child: Text(
                      'Chat: ${chat.displayName}',
                      style: Theme.of(ctx).textTheme.bodyMedium
                          ?.copyWith(fontWeight: FontWeight.w600),
                    ),
                  )
                else ...[
                  if (chats.isNotEmpty)
                    DropdownButtonFormField<String>(
                      initialValue: selectedChat,
                      isExpanded: true,
                      decoration: const InputDecoration(
                        labelText: 'Chat destino',
                      ),
                      items: chats
                          .map(
                            (c) => DropdownMenuItem(
                              value: c.jid,
                              child: Text(
                                c.displayName,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          )
                          .toList(),
                      onChanged: (val) {
                        if (val == null) return;
                        setLocal(() {
                          selectedChat = val;
                          chatCtrl.text = val;
                        });
                      },
                    ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: chatCtrl,
                    decoration: const InputDecoration(
                      labelText: 'JID del chat',
                      hintText:
                          '1234567890-123456@g.us o 519...@s.whatsapp.net',
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                TextField(
                  controller: userCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Usuario (número o JID)',
                    hintText: '51987654321 o 51987654321@s.whatsapp.net',
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('Cancelar'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('Autorizar'),
            ),
          ],
        ),
      ),
    );

    if (confirmed != true || !mounted) return;
    final chatJid = _normalizeJid(chatCtrl.text, isChat: true);
    final userJid = _normalizeJid(userCtrl.text, isChat: false);
    if (chatJid.isEmpty || userJid.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Completa un JID de chat y usuario válidos.'),
        ),
      );
      return;
    }

    try {
      await ref
          .read(accessProvider.notifier)
          .addUser(chat: chatJid, jid: userJid);
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('Acceso otorgado a $userJid.')));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    }
  }

  String _normalizeJid(String raw, {required bool isChat}) {
    final clean = raw.trim();
    if (clean.isEmpty) return '';
    if (clean.contains('@')) return clean;
    final digits = clean.replaceAll(RegExp(r'[^0-9]'), '');
    if (digits.isEmpty) return '';
    return '$digits@s.whatsapp.net';
  }

  Future<void> _removeUser(String chat, AccessUser user) async {
    final ok = await showConfirmDialog(
      context,
      title: 'Retirar acceso',
      message: '¿Quitar el permiso de ${user.displayName} en este chat?',
      confirmLabel: 'Quitar',
      destructive: true,
    );
    if (!ok || !mounted) return;

    try {
      await ref
          .read(accessProvider.notifier)
          .removeUser(chat: chat, jid: user.jid);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    }
  }

  Future<void> _clearChat(ChatAccess chat) async {
    final ok = await showConfirmDialog(
      context,
      title: 'Limpiar accesos del chat',
      message:
          '¿Quitar todos los usuarios autorizados de "${chat.displayName}"?',
      confirmLabel: 'Quitar todos',
      destructive: true,
    );
    if (!ok || !mounted) return;

    try {
      await ref.read(accessProvider.notifier).clearChat(chat.chatJid);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    }
  }

  Future<void> _showManageUsers(ChatAccess chat) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => Consumer(
        builder: (ctx, ref, _) {
          final list =
              ref.watch(accessProvider).asData?.value ?? const <ChatAccess>[];
          var actual = chat;
          for (final item in list) {
            if (item.chatJid == chat.chatJid) {
              actual = item;
              break;
            }
          }
          final theme = Theme.of(ctx);
          return SizedBox(
            height: MediaQuery.of(ctx).size.height * 0.62,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        Icons.manage_accounts_rounded,
                        color: theme.colorScheme.primary,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Usuarios · ${actual.displayName}',
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      IconButton(
                        tooltip: 'Cerrar',
                        onPressed: () => Navigator.of(ctx).pop(),
                        icon: const Icon(Icons.close_rounded),
                      ),
                    ],
                  ),
                  Text(
                    '${actual.users.length} usuario(s) autorizado(s) en este grupo',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Expanded(
                    child: actual.users.isEmpty
                        ? const Center(
                            child: Text(
                              'Aún no hay usuarios autorizados en este grupo.',
                            ),
                          )
                        : ListView(
                            children: actual.users
                                .map(
                                  (u) => ListTile(
                                    contentPadding: EdgeInsets.zero,
                                    leading: const CircleAvatar(
                                      child: Icon(Icons.person_outline_rounded),
                                    ),
                                    title: Text(u.displayName),
                                    subtitle: const Text('Acceso permanente'),
                                    trailing: IconButton(
                                      tooltip: 'Eliminar acceso',
                                      onPressed: () =>
                                          _removeUser(actual.chatJid, u),
                                      icon: Icon(
                                        Icons.person_remove_outlined,
                                        color: theme.colorScheme.error,
                                      ),
                                    ),
                                  ),
                                )
                                .toList(),
                          ),
                  ),
                  const SizedBox(height: 6),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: () => _showAddUserDialog(chat: actual),
                      icon: const Icon(Icons.person_add_alt_1_rounded),
                      label: const Text('Autorizar usuario en este grupo'),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Future<void> _showFishVoicePicker(ChatAccess chat) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _FishVoicePickerSheet(chat: chat),
    );
  }

  Widget _buildChatCard(ThemeData theme, ChatAccess chat) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: theme.colorScheme.primary.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    chat.isGroup ? Icons.groups_rounded : Icons.person_rounded,
                    size: 21,
                    color: theme.colorScheme.primary,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        chat.displayName,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${chat.users.length} usuario(s) con acceso',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Quitar todos los accesos',
                  style: IconButton.styleFrom(
                    backgroundColor: theme.colorScheme.error.withValues(
                      alpha: 0.08,
                    ),
                    foregroundColor: theme.colorScheme.error,
                  ),
                  onPressed: () => _clearChat(chat),
                  icon: const Icon(Icons.delete_sweep_outlined),
                ),
              ],
            ),
            const Divider(height: 24),
            if (chat.isGroup)
              ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                leading: CircleAvatar(
                  backgroundColor: theme.colorScheme.primaryContainer
                      .withValues(alpha: 0.65),
                  child: Icon(
                    Icons.manage_accounts_rounded,
                    color: theme.colorScheme.primary,
                  ),
                ),
                title: const Text('Administrar usuarios del grupo'),
                subtitle: Text('${chat.users.length} usuario(s) autorizado(s)'),
                trailing: OutlinedButton(
                  onPressed: () => _showManageUsers(chat),
                  child: const Text('Administrar'),
                ),
              )
            else
              ...chat.users.map(
                (u) => ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                  leading: CircleAvatar(
                    backgroundColor: theme.colorScheme.primaryContainer
                        .withValues(alpha: 0.5),
                    child: Icon(
                      Icons.person_outline_rounded,
                      color: theme.colorScheme.primary,
                    ),
                  ),
                  title: Text(u.displayName),
                  subtitle: const Text('Acceso permanente'),
                  trailing: IconButton(
                    tooltip: 'Eliminar acceso',
                    style: IconButton.styleFrom(
                      backgroundColor: theme.colorScheme.error.withValues(
                        alpha: 0.08,
                      ),
                      foregroundColor: theme.colorScheme.error,
                    ),
                    onPressed: () => _removeUser(chat.chatJid, u),
                    icon: const Icon(Icons.person_remove_outlined),
                  ),
                ),
              ),
            const Divider(height: 24),
            LayoutBuilder(
              builder: (context, constraints) {
                final compact = constraints.maxWidth < 430;
                final info = Row(
                  children: [
                    Container(
                      width: 38,
                      height: 38,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: theme.colorScheme.tertiary.withValues(
                          alpha: 0.12,
                        ),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(
                        Icons.record_voice_over_rounded,
                        size: 20,
                        color: theme.colorScheme.tertiary,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Voz de Fish Audio',
                            style: theme.textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            chat.fishVoice.isEmpty
                                ? 'Voz por defecto'
                                : chat.fishVoiceTitle.isNotEmpty
                                ? '${chat.fishVoiceTitle} · ${chat.fishVoice}'
                                : chat.fishVoice,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: theme.colorScheme.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                );
                final cambiar = OutlinedButton.icon(
                  onPressed: () => _showFishVoicePicker(chat),
                  icon: const Icon(Icons.tune_rounded, size: 18),
                  label: const Text('Cambiar voz'),
                );
                if (compact) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [info, const SizedBox(height: 10), cambiar],
                  );
                }
                return Row(
                  children: [
                    Expanded(child: info),
                    const SizedBox(width: 8),
                    cambiar,
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final accessAsync = ref.watch(accessProvider);
    final pageSize = ref.watch(pageSizeProvider);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Administración de accesos'),
        actions: [
          IconButton(
            tooltip: 'Actualizar',
            onPressed: () => ref.read(accessProvider.notifier).refresh(),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _showAddUserDialog,
        icon: const Icon(Icons.person_add_alt_1_rounded),
        label: const Text('Autorizar'),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 88),
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: theme.colorScheme.primaryContainer.withValues(alpha: 0.35),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(
                color: theme.colorScheme.primary.withValues(alpha: 0.18),
              ),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 30,
                  height: 30,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: theme.colorScheme.primary.withValues(alpha: 0.14),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    Icons.info_outline_rounded,
                    size: 17,
                    color: theme.colorScheme.primary,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'El propietario siempre puede usar todos los comandos. Un usuario autorizado con .add_user puede usar el bot en su chat privado incluso cuando soloMiChat está en true. El acceso es permanente hasta que se retire con .delete_user.',
                    style: theme.textTheme.bodySmall?.copyWith(height: 1.5),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _searchCtrl,
            onChanged: (_) => setState(() => _page = 0),
            decoration: InputDecoration(
              labelText: 'Buscar chat',
              hintText: 'Nombre o ID del chat...',
              prefixIcon: const Icon(Icons.search_rounded),
              suffixIcon: _searchCtrl.text.isEmpty
                  ? null
                  : IconButton(
                      tooltip: 'Limpiar búsqueda',
                      onPressed: () {
                        _searchCtrl.clear();
                        setState(() => _page = 0);
                      },
                      icon: const Icon(Icons.clear_rounded),
                    ),
            ),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              ChoiceChip(
                avatar: const Icon(Icons.all_inbox_rounded, size: 18),
                label: const Text('Todos'),
                selected: _filter == _AccessFilter.todos,
                onSelected: (_) => setState(() {
                  _filter = _AccessFilter.todos;
                  _page = 0;
                }),
              ),
              ChoiceChip(
                avatar: const Icon(Icons.person_rounded, size: 18),
                label: const Text('Privados'),
                selected: _filter == _AccessFilter.privados,
                onSelected: (_) => setState(() {
                  _filter = _AccessFilter.privados;
                  _page = 0;
                }),
              ),
              ChoiceChip(
                avatar: const Icon(Icons.groups_rounded, size: 18),
                label: const Text('Grupos'),
                selected: _filter == _AccessFilter.grupos,
                onSelected: (_) => setState(() {
                  _filter = _AccessFilter.grupos;
                  _page = 0;
                }),
              ),
            ],
          ),
          const SizedBox(height: 16),
          accessAsync.when(
            loading: () =>
                const StateLoadingView(message: 'Cargando accesos...'),
            error: (err, _) => StateErrorView(
              message: AppErrorMapper.map(err).message,
              onRetry: () => ref.read(accessProvider.notifier).refresh(),
            ),
            data: (chats) {
              if (chats.isEmpty) {
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: 36),
                  child: StateEmptyView(
                    icon: Icons.lock_person_outlined,
                    title: 'Sin usuarios autorizados',
                    subtitle: 'Por defecto solo el propietario ejecuta comandos. Usa "Autorizar" para otorgar acceso permanente.',
                  ),
                );
              }

              final filtered = _filtered(chats);
              if (filtered.isEmpty) {
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: 36),
                  child: StateEmptyView(
                    icon: Icons.search_off_rounded,
                    title: 'Sin coincidencias',
                    subtitle: 'No se encontraron chats con el filtro o búsqueda actual.',
                  ),
                );
              }

              final totalPages = (filtered.length + pageSize - 1) ~/ pageSize;
              final page = _page.clamp(0, totalPages - 1);
              final visible = filtered
                  .skip(page * pageSize)
                  .take(pageSize)
                  .toList();
              final totalPrivados = filtered.where((c) => !c.isGroup).length;
              final totalGrupos = filtered.length - totalPrivados;
              final privados = visible.where((c) => !c.isGroup).toList();
              final grupos = visible.where((c) => c.isGroup).toList();
              final children = <Widget>[];
              if (privados.isNotEmpty) {
                children.add(
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(
                      'Chats privados ($totalPrivados)',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                );
                children.addAll(
                  privados.map((chat) => _buildChatCard(theme, chat)),
                );
              }
              if (grupos.isNotEmpty) {
                children.add(
                  Padding(
                    padding: const EdgeInsets.only(top: 8, bottom: 8),
                    child: Text(
                      'Chats grupales ($totalGrupos)',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                );
                children.addAll(
                  grupos.map((chat) => _buildChatCard(theme, chat)),
                );
              }
              final showPager = totalPages > 1;
              return Column(
                children: [
                  if (showPager)
                    PaginationBar(
                      page: page,
                      totalPages: totalPages,
                      totalItems: filtered.length,
                      pageSize: pageSize,
                      onPageChanged: (value) => setState(() => _page = value),
                    ),
                  ...children,
                  if (showPager)
                    PaginationBar(
                      page: page,
                      totalPages: totalPages,
                      totalItems: filtered.length,
                      pageSize: pageSize,
                      onPageChanged: (value) => setState(() => _page = value),
                    ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}

class _FishVoicePickerSheet extends ConsumerStatefulWidget {
  const _FishVoicePickerSheet({required this.chat});

  final ChatAccess chat;

  @override
  ConsumerState<_FishVoicePickerSheet> createState() =>
      _FishVoicePickerSheetState();
}

class _FishVoicePickerSheetState extends ConsumerState<_FishVoicePickerSheet> {
  final TextEditingController _searchCtrl = TextEditingController();
  List<FishVoice> _voices = const [];
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _buscar('');
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _buscar(String query) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await ref
          .read(botRepositoryProvider)
          .searchFishVoices(query);
      if (!mounted) return;
      setState(() => _voices = list);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = AppErrorMapper.map(e).message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _aplicar(FishVoice? voz) async {
    setState(() => _busy = true);
    try {
      final repo = ref.read(botRepositoryProvider);
      await repo.setFishVoice(chat: widget.chat.chatJid, voz: voz?.id);
      if (voz != null) {
        await repo.saveFishFavorite(voz, chat: widget.chat.chatJid);
      }
      ref.invalidate(fishConfigProvider(widget.chat.chatJid));
      await ref.read(accessProvider.notifier).refresh();
      if (!mounted) return;
      final messenger = ScaffoldMessenger.of(context);
      Navigator.of(context).pop();
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            voz == null
                ? 'Voz por defecto restablecida para este grupo.'
                : 'Voz "${voz.titulo}" guardada para este grupo.',
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _toggleFavorita(FishVoice voz, bool cargada) async {
    setState(() => _busy = true);
    try {
      final repo = ref.read(botRepositoryProvider);
      if (cargada) {
        await repo.removeFishFavorite(voz.id, chat: widget.chat.chatJid);
      } else {
        await repo.saveFishFavorite(voz, chat: widget.chat.chatJid);
      }
      ref.invalidate(fishConfigProvider(widget.chat.chatJid));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _vozTile(FishVoice v, {required bool cargada}) {
    final theme = Theme.of(context);
    return ListTile(
      dense: true,
      contentPadding: EdgeInsets.zero,
      title: Text(v.titulo),
      subtitle: Text(
        '${v.id}${v.idiomas.isNotEmpty ? ' · ${v.idiomas.join(', ')}' : ''}',
        style: theme.textTheme.bodySmall,
      ),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          IconButton(
            tooltip: cargada ? 'Quitar de cargadas' : 'Cargar voz',
            onPressed: _busy ? null : () => _toggleFavorita(v, cargada),
            icon: Icon(
              cargada ? Icons.star_rounded : Icons.star_border_rounded,
              color: cargada ? Colors.amber : null,
            ),
          ),
          TextButton(
            onPressed: _busy ? null : () => _aplicar(v),
            child: const Text('Usar'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final fishAsync = ref.watch(fishConfigProvider(widget.chat.chatJid));
    final cfg = fishAsync.asData?.value;
    final favoritas = cfg?.vocesFavoritas ?? const <FishVoice>[];
    final vozActual = cfg?.vozChat ?? widget.chat.fishVoice;
    final height = MediaQuery.of(context).size.height * 0.78;

    return SizedBox(
      height: height,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.record_voice_over_rounded,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Voz Fish Audio · ${widget.chat.displayName}',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Cerrar',
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                ),
              ],
            ),
            Text(
              'Voz actual: ${vozActual.isEmpty ? 'por defecto' : vozActual}',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _searchCtrl,
                    textInputAction: TextInputAction.search,
                    onSubmitted: (v) => _buscar(v.trim()),
                    decoration: const InputDecoration(
                      labelText: 'Buscar voz en Fish',
                      hintText: 'Ej: Miku, hombre, narrador...',
                      prefixIcon: Icon(Icons.search_rounded),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton.tonal(
                  onPressed: _loading
                      ? null
                      : () => _buscar(_searchCtrl.text.trim()),
                  child: Text(_loading ? 'Buscando...' : 'Buscar'),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Expanded(
              child: ListView(
                children: [
                  if (favoritas.isNotEmpty) ...[
                    Text(
                      'Voces cargadas',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 4),
                    ...favoritas.map((v) => _vozTile(v, cargada: true)),
                    const Divider(height: 22),
                  ],
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          _searchCtrl.text.trim().isEmpty
                              ? 'Voces populares de Fish'
                              : 'Resultados de la búsqueda',
                          style: theme.textTheme.titleSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      if (_busy)
                        const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  if (_loading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 24),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (_error != null)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 16),
                      child: Text(
                        _error!,
                        style: TextStyle(color: theme.colorScheme.error),
                      ),
                    )
                  else if (_voices.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 16),
                      child: Text('No se encontraron voces.'),
                    )
                  else
                    ..._voices.map(
                      (v) => _vozTile(
                        v,
                        cargada: favoritas.any((f) => f.id == v.id),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 6),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: _busy ? null : () => _aplicar(null),
                icon: const Icon(Icons.restart_alt_rounded),
                label: const Text('Usar voz por defecto en este grupo'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
