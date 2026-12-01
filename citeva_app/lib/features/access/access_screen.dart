import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/state/app_providers.dart';
import '../../core/utils/app_error.dart';
import '../../shared/models/access_entry.dart';
import '../../shared/models/chat_info.dart';
import '../../shared/widgets/confirm_dialogs.dart';
import '../../shared/widgets/state_views.dart';

class AccessScreen extends ConsumerStatefulWidget {
  const AccessScreen({super.key});

  @override
  ConsumerState<AccessScreen> createState() => _AccessScreenState();
}

class _AccessScreenState extends ConsumerState<AccessScreen> {
  Timer? _ticker;
  DateTime _now = DateTime.now();

  @override
  void initState() {
    super.initState();
    _ticker = Timer.periodic(const Duration(seconds: 5), (_) {
      if (mounted) setState(() => _now = DateTime.now());
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  Future<void> _showAddUserDialog() async {
    final chats = ref.read(chatsProvider).asData?.value ?? const <ChatInfo>[];
    final chatCtrl = TextEditingController(
      text: chats.isNotEmpty ? chats.first.jid : '',
    );
    final userCtrl = TextEditingController();
    String? selectedChat = chats.isNotEmpty ? chats.first.jid : null;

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
                if (chats.isNotEmpty)
                  DropdownButtonFormField<String>(
                    initialValue: selectedChat,
                    decoration: const InputDecoration(
                      labelText: 'Chat destino',
                    ),
                    items: chats
                        .map(
                          (c) => DropdownMenuItem(
                            value: c.jid,
                            child: Text(
                              c.name,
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
                    hintText: '1234567890-123456@g.us o 519...@s.whatsapp.net',
                  ),
                ),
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
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Acceso otorgado a $userJid.')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(AppErrorMapper.map(e).message)),
      );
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
      message:
          '¿Quitar el permiso de ${user.name ?? user.jid} en este chat?',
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
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(AppErrorMapper.map(e).message)),
      );
    }
  }

  Future<void> _clearChat(ChatAccess chat) async {
    final ok = await showConfirmDialog(
      context,
      title: 'Limpiar accesos del chat',
      message:
          '¿Quitar todos los usuarios autorizados de "${chat.chatName}"?',
      confirmLabel: 'Quitar todos',
      destructive: true,
    );
    if (!ok || !mounted) return;

    try {
      await ref.read(accessProvider.notifier).clearChat(chat.chatJid);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(AppErrorMapper.map(e).message)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final accessAsync = ref.watch(accessProvider);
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
          Card(
            color: theme.colorScheme.primaryContainer.withValues(alpha: 0.35),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    Icons.info_outline_rounded,
                    color: theme.colorScheme.primary,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      'El propietario siempre puede usar todos los comandos. Un usuario autorizado con .add_user puede usar el bot en su chat privado incluso cuando soloMiChat está en true. El acceso temporal dura 15 minutos desde su primer uso.',
                      style: theme.textTheme.bodySmall,
                    ),
                  ),
                ],
              ),
            ),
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
                    subtitle:
                        'Por defecto solo el propietario ejecuta comandos. Usa "Autorizar" para otorgar acceso temporal.',
                  ),
                );
              }

              return Column(
                children: chats.map((chat) {
                  return Card(
                    margin: const EdgeInsets.only(bottom: 12),
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(
                                chat.isGroup
                                    ? Icons.groups_rounded
                                    : Icons.person_rounded,
                                color: theme.colorScheme.primary,
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      chat.chatName,
                                      style: theme.textTheme.titleMedium
                                          ?.copyWith(
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    Text(
                                      chat.chatJid,
                                      style: theme.textTheme.bodySmall
                                          ?.copyWith(
                                        color:
                                            theme.colorScheme.onSurfaceVariant,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              TextButton.icon(
                                onPressed: () => _clearChat(chat),
                                icon: Icon(
                                  Icons.delete_sweep_outlined,
                                  color: theme.colorScheme.error,
                                ),
                                label: Text(
                                  'Quitar todos',
                                  style: TextStyle(
                                    color: theme.colorScheme.error,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const Divider(height: 20),
                          ...chat.users.map((u) {
                            final remaining = u.remainingAt(_now);
                            final statusText = remaining == null
                                ? 'Pendiente de primer uso (15 min)'
                                : remaining == Duration.zero
                                    ? 'Expirado'
                                    : 'Restante: ${remaining.inMinutes}m ${(remaining.inSeconds % 60).toString().padLeft(2, '0')}s';

                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: const CircleAvatar(
                                child: Icon(Icons.person_outline_rounded),
                              ),
                              title: Text(u.name ?? u.jid),
                              subtitle: Text('${u.jid}\n$statusText'),
                              isThreeLine: true,
                              trailing: IconButton(
                                tooltip: 'Eliminar acceso',
                                onPressed: () => _removeUser(chat.chatJid, u),
                                icon: Icon(
                                  Icons.person_remove_outlined,
                                  color: theme.colorScheme.error,
                                ),
                              ),
                            );
                          }),
                        ],
                      ),
                    ),
                  );
                }).toList(),
              );
            },
          ),
        ],
      ),
    );
  }
}
