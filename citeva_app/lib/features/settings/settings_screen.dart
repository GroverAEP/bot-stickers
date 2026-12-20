import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/platform/desktop_bot_service.dart';
import '../../core/platform/platform_info.dart';
import '../../core/state/app_providers.dart';
import '../../core/storage/app_storage.dart';
import '../../core/utils/app_error.dart';
import '../../shared/models/bot_settings.dart';
import '../../shared/models/bot_status.dart';
import '../../shared/models/chat_info.dart';
import '../../shared/models/fish_config.dart';
import '../../shared/models/rvc_model.dart';
import '../../shared/widgets/confirm_dialogs.dart';
import '../../shared/widgets/state_views.dart';
import '../onboarding/citeva_tutorial.dart';

class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  String? _selectedChatId;
  BotSettings? _draft;
  bool _saving = false;
  bool _actionBusy = false;
  bool _ollamaBusy = false;

  late final TextEditingController _prefixCtrl;
  late final TextEditingController _maxSecCtrl;
  late final TextEditingController _audioStickerSecCtrl;
  late final TextEditingController _packSecCtrl;
  late final TextEditingController _kickVotosCtrl;
  late final TextEditingController _kickMinCtrl;
  late final TextEditingController _accesoMinCtrl;
  late final TextEditingController _revisionMinCtrl;
  late final TextEditingController _ollamaUrlCtrl;
  late final TextEditingController _ollamaModeloCtrl;
  late final TextEditingController _iaPromptCtrl;
  late final TextEditingController _iaPalabrasCtrl;
  late final TextEditingController _iaCtxCtrl;
  late final TextEditingController _iaHilosCtrl;
  late final TextEditingController _iaKeepAliveCtrl;
  late final TextEditingController _portCtrl;
  final TextEditingController _fishKeyCtrl = TextEditingController();
  final TextEditingController _rvcNameCtrl = TextEditingController();
  bool _fishBusy = false;
  bool _rvcBusy = false;
  double? _rvcProgress;
  String? _rvcZipPath;
  String? _rvcZipName;

  @override
  void initState() {
    super.initState();
    _prefixCtrl = TextEditingController();
    _maxSecCtrl = TextEditingController();
    _audioStickerSecCtrl = TextEditingController();
    _packSecCtrl = TextEditingController();
    _kickVotosCtrl = TextEditingController();
    _kickMinCtrl = TextEditingController();
    _accesoMinCtrl = TextEditingController();
    _revisionMinCtrl = TextEditingController();
    _ollamaUrlCtrl = TextEditingController();
    _ollamaModeloCtrl = TextEditingController();
    _iaPromptCtrl = TextEditingController();
    _iaPalabrasCtrl = TextEditingController();
    _iaCtxCtrl = TextEditingController();
    _iaHilosCtrl = TextEditingController();
    _iaKeepAliveCtrl = TextEditingController();
    _portCtrl = TextEditingController(
      text: '${ref.read(appStorageProvider).getBotPort()}',
    );
  }

  @override
  void dispose() {
    _prefixCtrl.dispose();
    _maxSecCtrl.dispose();
    _audioStickerSecCtrl.dispose();
    _packSecCtrl.dispose();
    _kickVotosCtrl.dispose();
    _kickMinCtrl.dispose();
    _accesoMinCtrl.dispose();
    _revisionMinCtrl.dispose();
    _ollamaUrlCtrl.dispose();
    _ollamaModeloCtrl.dispose();
    _iaPromptCtrl.dispose();
    _iaPalabrasCtrl.dispose();
    _iaCtxCtrl.dispose();
    _iaHilosCtrl.dispose();
    _iaKeepAliveCtrl.dispose();
    _portCtrl.dispose();
    _fishKeyCtrl.dispose();
    _rvcNameCtrl.dispose();
    super.dispose();
  }

  void _syncControllers(BotSettings s) {
    _draft = s;
    _prefixCtrl.text = s.prefijo;
    _maxSecCtrl.text = '${s.maxSegundos}';
    _audioStickerSecCtrl.text = '${s.audioStickerSegundos}';
    _packSecCtrl.text = '${s.packSegundos}';
    _kickVotosCtrl.text = '${s.kickVotos}';
    _kickMinCtrl.text = '${s.kickMinutos}';
    _accesoMinCtrl.text = '${s.accesoMinutos}';
    _revisionMinCtrl.text = '${s.revisionMinutos}';
    _ollamaUrlCtrl.text = s.ollamaUrl;
    _ollamaModeloCtrl.text = s.ollamaModelo;
    _iaPromptCtrl.text = s.iaPrompt;
    _iaPalabrasCtrl.text = '${s.iaMaxPalabras}';
    _iaCtxCtrl.text = '${s.iaNumCtx}';
    _iaHilosCtrl.text = '${s.iaNumThread}';
    _iaKeepAliveCtrl.text = s.iaKeepAlive;
  }

  Future<void> _fishAction(
    Future<void> Function() action,
    String okMessage,
  ) async {
    setState(() => _fishBusy = true);
    try {
      await action();
      ref.invalidate(fishConfigProvider(_selectedChatId));
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(okMessage)));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _fishBusy = false);
    }
  }

  Widget _buildFishCard(ThemeData theme, FishConfig cfg) {
    final repo = ref.read(botRepositoryProvider);
    final chatId = _selectedChatId;
    final modelos = cfg.modelos.contains(cfg.modelo)
        ? cfg.modelos
        : [cfg.modelo, ...cfg.modelos];

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 34,
                  height: 34,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: theme.colorScheme.tertiary.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(
                    Icons.record_voice_over_rounded,
                    size: 19,
                    color: theme.colorScheme.tertiary,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Fish Audio (voz / TTS)',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'API keys activas: ${cfg.keysCount}/${cfg.maxKeys}',
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
              ],
            ),
            if (cfg.keys.isNotEmpty) ...[
              const SizedBox(height: 4),
              ...cfg.keys.map(
                (k) => Text('• $k', style: theme.textTheme.bodySmall),
              ),
            ],
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _fishKeyCtrl,
                    obscureText: true,
                    decoration: const InputDecoration(
                      labelText: 'Nueva API key de Fish',
                      hintText: 'sk-fish-...',
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton.tonal(
                  onPressed: _fishBusy
                      ? null
                      : () {
                          final key = _fishKeyCtrl.text.trim();
                          if (key.isEmpty) return;
                          _fishAction(() async {
                            await repo.addFishKey(key, chat: chatId);
                            _fishKeyCtrl.clear();
                          }, 'API key agregada a Fish Audio.');
                        },
                  child: const Text('Agregar'),
                ),
              ],
            ),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                onPressed: _fishBusy || cfg.keysCount == 0
                    ? null
                    : () => _fishAction(
                        () => repo.clearFishKeys(chat: chatId),
                        'API keys de Fish eliminadas.',
                      ),
                icon: const Icon(Icons.delete_sweep_outlined),
                label: const Text('Borrar todas las keys'),
              ),
            ),
            const SizedBox(height: 4),
            DropdownButtonFormField<String>(
              key: ValueKey('fish-modelo-${cfg.modelo}'),
              initialValue: cfg.modelo,
              isExpanded: true,
              decoration: const InputDecoration(
                labelText: 'Modelo de Fish Audio',
              ),
              items: modelos
                  .map(
                    (m) => DropdownMenuItem(
                      value: m,
                      child: Text(m, overflow: TextOverflow.ellipsis),
                    ),
                  )
                  .toList(),
              onChanged: _fishBusy
                  ? null
                  : (val) {
                      if (val == null) return;
                      _fishAction(
                        () => repo.setFishModel(val, chat: chatId),
                        'Modelo de Fish guardado ($val).',
                      );
                    },
            ),
            const Divider(height: 24),
            Text(
              'La voz de cada grupo se elige en la pantalla Accesos, dentro de cada grupo (Voz de Fish Audio), con búsqueda dinámica.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _pickRvcZip() async {
    try {
      final result = await FilePicker.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['zip'],
      );
      final file = result.isNotEmpty ? result.first : null;
      if (file == null) return;
      if (file.path == null || file.path!.isEmpty) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('No se pudo leer la ruta del ZIP seleccionado.'),
          ),
        );
        return;
      }
      setState(() {
        _rvcZipPath = file.path;
        _rvcZipName = file.name;
        final actual = _rvcNameCtrl.text.trim();
        if (actual.isEmpty) {
          _rvcNameCtrl.text = file.name
              .replaceAll(RegExp(r'\.zip$', caseSensitive: false), '')
              .replaceAll(RegExp(r'[^A-Za-z0-9_-]+'), '_');
        }
      });
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    }
  }

  Future<void> _installRvcModel(List<RvcModel> instalados) async {
    final nombre = _rvcNameCtrl.text.trim();
    final zipPath = _rvcZipPath;
    if (nombre.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Escribe un nombre para el modelo.')),
      );
      return;
    }
    if (zipPath == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Selecciona un archivo ZIP con el modelo.'),
        ),
      );
      return;
    }

    final normalizado = nombre
        .toLowerCase()
        .replaceAll(RegExp(r'[^a-z0-9_-]+'), '_')
        .replaceAll(RegExp(r'^_+|_+$'), '');
    if (normalizado == 'miku') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('El modelo "miku" está protegido.')),
      );
      return;
    }
    final existe = instalados.any((m) => m.nombre == normalizado);
    if (existe) {
      final ok = await showConfirmDialog(
        context,
        title: 'Reemplazar modelo',
        message:
            'Ya existe un modelo llamado "$normalizado". ¿Deseas reemplazarlo con este ZIP?',
        confirmLabel: 'Reemplazar',
        destructive: true,
      );
      if (!ok || !mounted) return;
    }

    setState(() {
      _rvcBusy = true;
      _rvcProgress = 0;
    });
    try {
      await ref
          .read(rvcModelsProvider.notifier)
          .upload(
            filePath: zipPath,
            filename: _rvcZipName ?? 'modelo.zip',
            nombre: normalizado,
            sobrescribir: existe,
            onProgress: (sent, total) {
              if (!mounted || total <= 0) return;
              setState(() => _rvcProgress = sent / total);
            },
          );
      if (!mounted) return;
      setState(() {
        _rvcNameCtrl.clear();
        _rvcZipPath = null;
        _rvcZipName = null;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Modelo "$normalizado" instalado. Úsalo con .voces $normalizado o .cambiarvoz $normalizado.',
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) {
        setState(() {
          _rvcBusy = false;
          _rvcProgress = null;
        });
      }
    }
  }

  Future<void> _deleteRvcModel(RvcModel model) async {
    final ok = await showConfirmDialog(
      context,
      title: 'Eliminar modelo RVC',
      message:
          'Se eliminará "${model.etiqueta}" de changevoice/modelos. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar',
      destructive: true,
    );
    if (!ok || !mounted) return;
    setState(() => _rvcBusy = true);
    try {
      await ref.read(rvcModelsProvider.notifier).delete(model.nombre);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Modelo "${model.etiqueta}" eliminado.')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _rvcBusy = false);
    }
  }

  Widget _buildRvcCard(ThemeData theme, List<RvcModel> models) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 34,
                  height: 34,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: theme.colorScheme.primary.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(
                    Icons.graphic_eq_rounded,
                    size: 19,
                    color: theme.colorScheme.primary,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'Modelos RVC para .cambiarvoz',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              'Agrega un modelo con nombre y un ZIP. El ZIP debe incluir un archivo .pth (obligatorio) y opcionalmente un .index. Puede estar dentro de una carpeta.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _rvcNameCtrl,
              enabled: !_rvcBusy,
              decoration: const InputDecoration(
                labelText: 'Nombre del modelo',
                hintText: 'Ej: miku_personalizada',
                helperText: 'Se usará como .voces <nombre>',
              ),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _rvcBusy ? null : _pickRvcZip,
                    icon: const Icon(Icons.folder_zip_outlined),
                    label: Text(
                      _rvcZipName ?? 'Seleccionar ZIP',
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton.icon(
                  onPressed: _rvcBusy ? null : () => _installRvcModel(models),
                  icon: _rvcBusy
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.install_desktop_rounded),
                  label: Text(_rvcBusy ? 'Instalando...' : 'Instalar'),
                ),
              ],
            ),
            if (_rvcBusy && _rvcProgress != null) ...[
              const SizedBox(height: 8),
              LinearProgressIndicator(value: _rvcProgress),
            ],
            const Divider(height: 24),
            Text(
              'Modelos instalados (${models.length})',
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 4),
            if (models.isEmpty)
              Text(
                'No hay modelos instalados en changevoice/modelos.',
                style: theme.textTheme.bodySmall,
              )
            else
              ...models.map(
                (m) => Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.surfaceContainerHigh.withValues(
                      alpha: theme.brightness == Brightness.dark ? 0.5 : 0.35,
                    ),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(
                      color: theme.colorScheme.outline.withValues(alpha: 0.4),
                    ),
                  ),
                  child: ListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 6),
                    leading: CircleAvatar(
                      backgroundColor: theme.colorScheme.primaryContainer
                          .withValues(alpha: 0.65),
                      child: Icon(
                        Icons.record_voice_over_rounded,
                        size: 20,
                        color: theme.colorScheme.primary,
                      ),
                    ),
                    title: Row(
                      children: [
                        Flexible(
                          child: Text(
                            m.etiqueta,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        if (m.predeterminado) ...[
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 7,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: theme.colorScheme.primaryContainer,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              'predeterminado',
                              style: theme.textTheme.labelSmall?.copyWith(
                                color: theme.colorScheme.onPrimaryContainer,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                    subtitle: Text(
                      [
                        'nombre: ${m.nombre}',
                        if (m.archivo.isNotEmpty) m.archivo,
                        if (m.tieneIndice) m.indice else 'sin .index',
                        if (m.tamanoLegible.isNotEmpty) m.tamanoLegible,
                      ].join(' · '),
                      style: theme.textTheme.bodySmall,
                    ),
                    trailing: m.predeterminado
                        ? null
                        : IconButton(
                            tooltip: 'Eliminar modelo',
                            style: IconButton.styleFrom(
                              backgroundColor: theme.colorScheme.error
                                  .withValues(alpha: 0.08),
                              foregroundColor: theme.colorScheme.error,
                            ),
                            onPressed: _rvcBusy
                                ? null
                                : () => _deleteRvcModel(m),
                            icon: const Icon(Icons.delete_outline_rounded),
                          ),
                  ),
                ),
              ),
            const SizedBox(height: 4),
            Text(
              'Úsalo en un chat con .voces <nombre> (por chat) o .cambiarvoz <nombre> (directo). Cambia la voz de este bot con Fish en Accesos.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              childrenPadding: EdgeInsets.zero,
              title: Text(
                'Ejemplo de estructura del ZIP',
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
              children: [
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.surfaceContainerHighest.withValues(
                      alpha: 0.5,
                    ),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const SelectableText(
                    'mi_voz.zip\n'
                    '└─ mi_voz/\n'
                    '   ├─ mi_voz.pth     (obligatorio)\n'
                    '   └─ mi_voz.index   (opcional)\n\n'
                    'También se acepta el .pth suelto en la raíz del ZIP.',
                    style: TextStyle(fontFamily: 'monospace', fontSize: 12),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _saveSettings() async {
    final current = _draft;
    if (current == null) return;

    final prefix = _prefixCtrl.text.trim();
    if (prefix.isEmpty || prefix.length > 3) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('El prefijo debe tener entre 1 y 3 caracteres.'),
        ),
      );
      return;
    }

    final updated = current.copyWith(
      chatId: _selectedChatId,
      clearChatId: _selectedChatId == null,
      prefijo: prefix,
      maxSegundos: (int.tryParse(_maxSecCtrl.text) ?? current.maxSegundos)
          .clamp(5, 3600),
      audioStickerSegundos:
          (int.tryParse(_audioStickerSecCtrl.text) ??
                  current.audioStickerSegundos)
              .clamp(5, 3600),
      packSegundos: (int.tryParse(_packSecCtrl.text) ?? current.packSegundos)
          .clamp(1, 30),
      kickVotos: (int.tryParse(_kickVotosCtrl.text) ?? current.kickVotos).clamp(
        1,
        100,
      ),
      kickMinutos: (int.tryParse(_kickMinCtrl.text) ?? current.kickMinutos)
          .clamp(0, 1440),
      accesoMinutos:
          (int.tryParse(_accesoMinCtrl.text) ?? current.accesoMinutos).clamp(
            0,
            1440,
          ),
      revisionMinutos:
          (int.tryParse(_revisionMinCtrl.text) ?? current.revisionMinutos)
              .clamp(1, 15),
      ollamaUrl: _ollamaUrlCtrl.text.trim().isEmpty
          ? current.ollamaUrl
          : _ollamaUrlCtrl.text.trim(),
      ollamaModelo: _ollamaModeloCtrl.text.trim().isEmpty
          ? current.ollamaModelo
          : _ollamaModeloCtrl.text.trim(),
      iaPrompt: _iaPromptCtrl.text.trim().isEmpty
          ? current.iaPrompt
          : _iaPromptCtrl.text.trim(),
      iaMaxPalabras:
          (int.tryParse(_iaPalabrasCtrl.text) ?? current.iaMaxPalabras).clamp(
            5,
            200,
          ),
      iaNumCtx: (int.tryParse(_iaCtxCtrl.text) ?? current.iaNumCtx).clamp(
        256,
        8192,
      ),
      iaNumThread: (int.tryParse(_iaHilosCtrl.text) ?? current.iaNumThread)
          .clamp(1, 16),
      iaKeepAlive: _iaKeepAliveCtrl.text.trim().isEmpty
          ? current.iaKeepAlive
          : _iaKeepAliveCtrl.text.trim(),
    );

    setState(() => _saving = true);
    try {
      final saved = await ref
          .read(botRepositoryProvider)
          .updateSettings(updated);
      ref.invalidate(settingsProvider(_selectedChatId));
      if (!mounted) return;
      setState(() => _syncControllers(saved));
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Ajustes guardados correctamente.')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _restartBot() async {
    final confirmed = await showDoubleConfirmDialog(
      context,
      title: 'Reiniciar proceso del bot',
      firstMessage: 'Esta acción reiniciará el proceso de Citeva en el servidor. Los comandos en curso pueden interrumpirse.',
      secondMessage: '¿Confirmas reiniciar el bot ahora?',
      confirmLabel: 'Reiniciar bot',
    );
    if (!confirmed || !mounted) return;

    setState(() => _actionBusy = true);
    try {
      await ref.read(botRepositoryProvider).restartBot();
      await ref.read(dashboardStatusProvider.notifier).refresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Solicitud de reinicio enviada.')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _actionBusy = false);
    }
  }

  Future<void> _logoutWhatsApp() async {
    final confirmed = await showDoubleConfirmDialog(
      context,
      title: 'Cerrar sesión de WhatsApp',
      firstMessage: 'Se eliminará la carpeta sesion/ en el servidor y deberás volver a escanear el código QR.',
      secondMessage:
          '¿Estás completamente seguro de cerrar la sesión de WhatsApp?',
      confirmLabel: 'Cerrar sesión',
    );
    if (!confirmed || !mounted) return;

    setState(() => _actionBusy = true);
    try {
      await ref.read(botRepositoryProvider).logoutSession();
      await ref.read(dashboardStatusProvider.notifier).refresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Sesión de WhatsApp cerrada. Escanea un nuevo QR.'),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _actionBusy = false);
    }
  }

  int _puertoBot() {
    final auth = ref.read(authConfigProvider);
    final portUrl = Uri.tryParse(auth.baseUrl)?.port ?? 0;
    if (portUrl > 0) return portUrl;
    final portCampo = int.tryParse(_portCtrl.text.trim()) ?? 0;
    if (portCampo > 0) return portCampo;
    return ref.read(appStorageProvider).getBotPort();
  }

  Future<void> _stopBot() async {
    final port = _puertoBot();
    final confirmed = await showDoubleConfirmDialog(
      context,
      title: 'Cerrar puerto $port y detener el bot',
      firstMessage:
          'Se detendrá el proceso del bot y se liberará el puerto $port. La conexión de WhatsApp y los comandos dejarán de funcionar hasta que lo vuelvas a iniciar en Termux.',
      secondMessage:
          '¿Confirmas detener el bot y cerrar el puerto $port ahora?',
      confirmLabel: 'Detener bot',
    );
    if (!confirmed || !mounted) return;

    setState(() => _actionBusy = true);
    try {
      await ref.read(botRepositoryProvider).stopBot();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Bot detenido. Puerto $port liberado.')),
      );
      // Al detenerse el servidor se vuelve al inicio, donde se puede
      // arrancar de nuevo el bot en el puerto configurado.
      context.go('/termux');
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _actionBusy = false);
    }
  }

  Future<void> _toggleOllamaFromSettings(bool currentlyRunning) async {
    if (_ollamaBusy) return;
    setState(() => _ollamaBusy = true);
    try {
      final repo = ref.read(botRepositoryProvider);
      if (currentlyRunning) {
        await repo.stopOllama();
      } else {
        await repo.startOllama();
      }
      await ref.read(dashboardStatusProvider.notifier).refresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            currentlyRunning
                ? 'Servidor Ollama detenido.'
                : 'Servidor Ollama iniciado.',
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _ollamaBusy = false);
    }
  }

  Future<void> _installOllamaComponent(String folderName, String model) async {
    if (PlatformInfo.isDesktop) {
      await DesktopBotService().installOllama(
        folderPath: folderName,
        model: model,
      );
    } else {
      await ref
          .read(termuxServiceProvider)
          .installOllama(folderName: folderName, model: model);
    }
  }

  Future<void> _installHuggingFaceComponent(String folderName) async {
    if (PlatformInfo.isDesktop) {
      await DesktopBotService().installHuggingFace(folderPath: folderName);
    } else {
      await ref
          .read(termuxServiceProvider)
          .installHuggingFace(folderName: folderName);
    }
  }

  Future<void> _installPlaywrightComponent(String folderName) async {
    if (PlatformInfo.isDesktop) {
      await DesktopBotService().installPlaywright(folderPath: folderName);
    } else {
      await ref
          .read(termuxServiceProvider)
          .installPlaywright(folderName: folderName);
    }
  }

  Future<void> _installChangeVoiceComponent(String folderName) async {
    if (PlatformInfo.isDesktop) {
      await DesktopBotService().installChangeVoice(folderPath: folderName);
    } else {
      await ref
          .read(termuxServiceProvider)
          .installChangeVoice(folderName: folderName);
    }
  }

  Future<void> _openTutorial() => showCitevaTutorial(context);

  Future<void> _savePort() async {
    final parsed = int.tryParse(_portCtrl.text.trim());
    if (parsed == null || parsed < 1024 || parsed > 65535) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Ingresa un puerto válido entre 1024 y 65535.'),
        ),
      );
      return;
    }

    final storage = ref.read(appStorageProvider);
    await storage.setBotPort(parsed);
    final auth = ref.read(authConfigProvider);
    if (!auth.demoMode) {
      await ref
          .read(authConfigProvider.notifier)
          .saveConnection(
            baseUrl: storage.getLocalBotUrl(),
            token: auth.token,
            demoMode: false,
          );
    }
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          'Puerto local guardado ($parsed). Reinicia el bot desde Termux para aplicarlo.',
        ),
      ),
    );
  }

  Future<void> _installOptionalComponent({
    required String title,
    required String message,
    required String confirmLabel,
    required Future<void> Function() action,
    required Future<void> Function() onSuccess,
  }) async {
    final confirmed = await showConfirmDialog(
      context,
      title: title,
      message: message,
      confirmLabel: confirmLabel,
    );
    if (!confirmed || !mounted) return;

    setState(() => _actionBusy = true);
    try {
      await action();
      await onSuccess();
      if (!mounted) return;
      setState(() {});
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            PlatformInfo.isDesktop
                ? 'Instalación completada ($title).'
                : 'Instalación enviada a Termux ($title). Revisa la terminal.',
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _actionBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(authConfigProvider);
    final settingsAsync = ref.watch(settingsProvider(_selectedChatId));
    final chatsAsync = ref.watch(chatsProvider);
    final fishAsync = ref.watch(fishConfigProvider(_selectedChatId));
    final rvcAsync = ref.watch(rvcModelsProvider);
    final statusAsync = ref.watch(dashboardStatusProvider);
    final themeMode = ref.watch(themeModeProvider);
    final locale = ref.watch(localeProvider);
    final pageSize = ref.watch(pageSizeProvider);
    final theme = Theme.of(context);

    final chats = chatsAsync.asData?.value ?? const <ChatInfo>[];
    final groups = chats.where((c) => c.isGroup).toList();

    return Scaffold(
      appBar: AppBar(title: const Text('Ajustes')),
      body: settingsAsync.when(
        loading: () => const StateLoadingView(message: 'Cargando ajustes...'),
        error: (err, _) => StateErrorView(
          message: AppErrorMapper.map(err).message,
          onRetry: () => ref.invalidate(settingsProvider(_selectedChatId)),
        ),
        data: (loaded) {
          if (_draft == null || _draft!.chatId != _selectedChatId) {
            _syncControllers(loaded);
          }
          final s = _draft!;
          ExternalServiceInfo? ollamaService;
          for (final svc
              in statusAsync.asData?.value.services ??
                  const <ExternalServiceInfo>[]) {
            if (svc.name.toLowerCase() == 'ollama') {
              ollamaService = svc;
              break;
            }
          }
          final ollamaRunning = ollamaService?.available ?? false;

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: LayoutBuilder(
                    builder: (context, constraints) {
                      final compact = constraints.maxWidth < 430;
                      final info = Row(
                        children: [
                          Container(
                            width: 40,
                            height: 40,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: theme.colorScheme.secondary.withValues(
                                alpha: 0.13,
                              ),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Icon(
                              Icons.explore_rounded,
                              size: 22,
                              color: theme.colorScheme.secondary,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Guía rápida del panel',
                                  style: theme.textTheme.titleSmall?.copyWith(
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  'Descubre en un minuto qué puedes hacer en cada sección.',
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: theme.colorScheme.onSurfaceVariant,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      );
                      final button = FilledButton.tonalIcon(
                        onPressed: _openTutorial,
                        icon: const Icon(
                          Icons.play_circle_outline_rounded,
                          size: 19,
                        ),
                        label: const Text('Ver tutorial'),
                      );
                      if (compact) {
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [info, const SizedBox(height: 12), button],
                        );
                      }
                      return Row(
                        children: [
                          Expanded(child: info),
                          const SizedBox(width: 12),
                          button,
                        ],
                      );
                    },
                  ),
                ),
              ),
              const SizedBox(height: 16),
              // Preferencias locales de la app
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Apariencia e idioma de la app',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 8),
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text('Tema oscuro'),
                        subtitle: const Text(
                          'Alterna entre tema oscuro (por defecto) y tema claro',
                        ),
                        value: themeMode == ThemeMode.dark,
                        onChanged: (dark) => ref
                            .read(themeModeProvider.notifier)
                            .setThemeMode(
                              dark ? ThemeMode.dark : ThemeMode.light,
                            ),
                      ),
                      Row(
                        children: [
                          const Expanded(child: Text('Idioma (i18n)')),
                          SegmentedButton<String>(
                            segments: const [
                              ButtonSegment(value: 'es', label: Text('ES')),
                              ButtonSegment(value: 'en', label: Text('EN')),
                            ],
                            selected: {locale.languageCode},
                            onSelectionChanged: (val) => ref
                                .read(localeProvider.notifier)
                                .setLocaleCode(val.first),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      DropdownButtonFormField<int>(
                        key: ValueKey('page-size-$pageSize'),
                        initialValue: pageSize,
                        isExpanded: true,
                        decoration: const InputDecoration(
                          labelText: 'Elementos por página (paginación)',
                          helperText: 'Se aplica en Accesos y en la búsqueda del chat destino.',
                          prefixIcon: Icon(Icons.view_agenda_outlined),
                        ),
                        items:
                            ({5, 10, 15, 20, 25, 50, 100, pageSize}.toList()
                                  ..sort())
                                .map(
                                  (v) => DropdownMenuItem(
                                    value: v,
                                    child: Text('$v por página'),
                                  ),
                                )
                                .toList(),
                        onChanged: (value) {
                          if (value == null) return;
                          ref
                              .read(pageSizeProvider.notifier)
                              .setPageSize(value);
                        },
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              // Selector Global vs Grupo
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Ámbito de configuración del bot',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 10),
                      DropdownButtonFormField<String?>(
                        initialValue: _selectedChatId,
                        isExpanded: true,
                        decoration: const InputDecoration(
                          labelText: 'Configurar para',
                          prefixIcon: Icon(Icons.public_rounded),
                        ),
                        items: [
                          const DropdownMenuItem<String?>(
                            value: null,
                            child: Text('Global (todos los chats)'),
                          ),
                          ...groups.map(
                            (g) => DropdownMenuItem<String?>(
                              value: g.jid,
                              child: Text(
                                'Grupo: ${g.displayName}',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ),
                        ],
                        onChanged: (val) {
                          setState(() {
                            _selectedChatId = val;
                            _draft = null;
                          });
                        },
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              if (_selectedChatId == null) ...[
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Comandos y acceso (Global)',
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _prefixCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Prefijo / atajo (.ajustes atajo)',
                            hintText: '.',
                          ),
                        ),
                        const SizedBox(height: 8),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('soloMiChat'),
                          subtitle: const Text(
                            'Solo responde en tu chat personal (los autorizados con .add_user siguen funcionando)',
                          ),
                          value: s.soloMiChat,
                          onChanged: (v) => setState(
                            () => _draft = s.copyWith(soloMiChat: v),
                          ),
                        ),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('permitirPropietarioEnOtrosChats'),
                          value: s.permitirPropietarioEnOtrosChats,
                          onChanged: (v) => setState(
                            () => _draft = s.copyWith(
                              permitirPropietarioEnOtrosChats: v,
                            ),
                          ),
                        ),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('permitirPropietarioEnGrupos'),
                          value: s.permitirPropietarioEnGrupos,
                          onChanged: (v) => setState(
                            () => _draft = s.copyWith(
                              permitirPropietarioEnGrupos: v,
                            ),
                          ),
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
                          'Stickers y Multimedia',
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 12),
                        DropdownButtonFormField<String>(
                          initialValue: s.modoAspecto,
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: 'modoAspecto',
                          ),
                          items: const [
                            DropdownMenuItem(
                              value: 'aspect',
                              child: Text('aspect (proporción natural)'),
                            ),
                            DropdownMenuItem(
                              value: 'crop',
                              child: Text('crop (recorte 1:1)'),
                            ),
                            DropdownMenuItem(
                              value: 'full',
                              child: Text('full (512x512 con márgenes)'),
                            ),
                          ],
                          onChanged: (val) {
                            if (val == null) return;
                            setState(
                              () => _draft = s.copyWith(modoAspecto: val),
                            );
                          },
                        ),
                        const SizedBox(height: 12),
                        Text('calidadSticker: ${s.calidadSticker}%'),
                        Slider(
                          value: s.calidadSticker.toDouble().clamp(10, 100),
                          min: 10,
                          max: 100,
                          divisions: 18,
                          label: '${s.calidadSticker}%',
                          onChanged: (v) => setState(
                            () =>
                                _draft = s.copyWith(calidadSticker: v.round()),
                          ),
                        ),
                        Text('fpsSticker: ${s.fpsSticker} FPS'),
                        Slider(
                          value: s.fpsSticker.toDouble().clamp(1, 30),
                          min: 1,
                          max: 30,
                          divisions: 29,
                          label: '${s.fpsSticker}',
                          onChanged: (v) => setState(
                            () => _draft = s.copyWith(fpsSticker: v.round()),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _maxSecCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                  labelText: 'maxSegundos',
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: TextField(
                                controller: _audioStickerSecCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                  labelText: 'audioStickerSegundos',
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _packSecCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(
                            labelText: 'packSegundos',
                          ),
                        ),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('enviarAudio tras .s'),
                          value: s.enviarAudio,
                          onChanged: (v) => setState(
                            () => _draft = s.copyWith(enviarAudio: v),
                          ),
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
                          'IA y Ollama (.ajustes ia)',
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 10),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: theme.colorScheme.surfaceContainerHighest
                                .withValues(alpha: 0.45),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Icon(
                                    ollamaRunning
                                        ? Icons.check_circle_rounded
                                        : Icons.memory_rounded,
                                    color: ollamaRunning
                                        ? theme.colorScheme.primary
                                        : theme.colorScheme.onSurfaceVariant,
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          ollamaRunning
                                              ? 'Servidor Ollama activo'
                                              : 'Servidor Ollama detenido',
                                          style: theme.textTheme.titleSmall
                                              ?.copyWith(
                                                fontWeight: FontWeight.w700,
                                              ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          ollamaService?.detail
                                                      ?.trim()
                                                      .isNotEmpty ==
                                                  true
                                              ? ollamaService!.detail!
                                              : 'Configura la URL y el modelo; luego inicia o detén el servidor.',
                                          style: theme.textTheme.bodySmall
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
                              const SizedBox(height: 10),
                              SizedBox(
                                width: double.infinity,
                                child: OutlinedButton.icon(
                                  onPressed: _ollamaBusy
                                      ? null
                                      : () => _toggleOllamaFromSettings(
                                          ollamaRunning,
                                        ),
                                  icon: _ollamaBusy
                                      ? const SizedBox(
                                          width: 16,
                                          height: 16,
                                          child: CircularProgressIndicator(
                                            strokeWidth: 2,
                                          ),
                                        )
                                      : Icon(
                                          ollamaRunning
                                              ? Icons.stop_circle_outlined
                                              : Icons.play_circle_outline,
                                        ),
                                  label: Text(
                                    _ollamaBusy
                                        ? 'Procesando...'
                                        : ollamaRunning
                                        ? 'Detener Ollama'
                                        : 'Iniciar Ollama',
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _ollamaUrlCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Servidor Ollama (URL)',
                            hintText: 'http://127.0.0.1:11434',
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _ollamaModeloCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Modelo activo (.ollama usar)',
                            hintText: 'gemma3:1b',
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _iaPromptCtrl,
                          maxLines: 3,
                          decoration: const InputDecoration(
                            labelText: 'ia_prompt (personalidad de Cite)',
                          ),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _iaPalabrasCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                  labelText: 'ia_palabras (5-200)',
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: TextField(
                                controller: _iaCtxCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                  labelText: 'ia_contexto',
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _iaHilosCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                  labelText: 'ia_hilos (1-16)',
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: TextField(
                                controller: _iaKeepAliveCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'ia_keep_alive',
                                  hintText: '2m o 0',
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),
              ],
              fishAsync.when(
                loading: () => const Card(
                  child: Padding(
                    padding: EdgeInsets.all(14),
                    child: Text('Cargando configuración de Fish...'),
                  ),
                ),
                error: (err, _) => Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Fish Audio (voz / TTS)'),
                        const SizedBox(height: 6),
                        Text(AppErrorMapper.map(err).message),
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton(
                            onPressed: () => ref.invalidate(
                              fishConfigProvider(_selectedChatId),
                            ),
                            child: const Text('Reintentar'),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                data: (cfg) => _buildFishCard(theme, cfg),
              ),
              const SizedBox(height: 16),
              rvcAsync.when(
                loading: () => const Card(
                  child: Padding(
                    padding: EdgeInsets.all(14),
                    child: Text('Cargando modelos RVC...'),
                  ),
                ),
                error: (err, _) => Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Modelos RVC para .cambiarvoz'),
                        const SizedBox(height: 6),
                        Text(AppErrorMapper.map(err).message),
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton(
                            onPressed: () => ref.invalidate(rvcModelsProvider),
                            child: const Text('Reintentar'),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                data: (models) => _buildRvcCard(theme, models),
              ),
              const SizedBox(height: 16),
              // Ajustes de .kick / encuestas (global o por grupo)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _selectedChatId == null
                            ? 'Encuestas (.kick, .autorizar, .revision)'
                            : 'Overrides de encuestas para este grupo',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _kickVotosCtrl,
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(
                                labelText: 'Umbral votos (.kick)',
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: TextField(
                              controller: _kickMinCtrl,
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(
                                labelText: 'Duración .kick (min)',
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _accesoMinCtrl,
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(
                                labelText: 'acceso_minutos',
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: TextField(
                              controller: _revisionMinCtrl,
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(
                                labelText: 'revision_minutos (1-15)',
                              ),
                            ),
                          ),
                        ],
                      ),
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text(
                          'Anunciar progreso de votación (avisos)',
                        ),
                        value: s.avisosEncuesta,
                        onChanged: (v) => setState(
                          () => _draft = s.copyWith(avisosEncuesta: v),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: _saving ? null : _saveSettings,
                  icon: _saving
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.save_rounded),
                  label: Text(_saving ? 'Guardando...' : 'Guardar ajustes'),
                ),
              ),
              const SizedBox(height: 24),
              // Motor local y componentes pesados opcionales
              Builder(
                builder: (context) {
                  final storage = ref.watch(appStorageProvider);
                  final folderName = storage.getTermuxFolder();
                  final ollamaEnabled = storage.getEnableOllama();
                  final hfEnabled = storage.getEnableHuggingFace();
                  final pwEnabled = storage.getEnablePlaywright();
                  final cvEnabled = storage.getEnableChangeVoice();

                  return Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Motor local y componentes pesados opcionales',
                            style: theme.textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Al inicio se instala la base para medios y stickers (incluye poppler, FFmpeg y yt-dlp). Aquí puedes cambiar el puerto local o instalar módulos pesados bajo demanda.',
                            style: theme.textTheme.bodySmall,
                          ),
                          const SizedBox(height: 12),
                          LayoutBuilder(
                            builder: (context, constraints) {
                              final compact = constraints.maxWidth < 430;
                              final field = TextField(
                                controller: _portCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                  labelText: 'Puerto del bot (1024-65535)',
                                  hintText: '3000',
                                ),
                              );
                              final saveButton = FilledButton.tonalIcon(
                                onPressed: _actionBusy ? null : _savePort,
                                icon: const Icon(Icons.save_rounded),
                                label: const Text('Guardar puerto'),
                              );
                              if (compact) {
                                return Column(
                                  crossAxisAlignment:
                                      CrossAxisAlignment.stretch,
                                  children: [
                                    field,
                                    const SizedBox(height: 8),
                                    saveButton,
                                  ],
                                );
                              }
                              return Row(
                                children: [
                                  Expanded(child: field),
                                  const SizedBox(width: 10),
                                  saveButton,
                                ],
                              );
                            },
                          ),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: const Icon(Icons.folder_rounded),
                            title: const Text('Carpeta del bot'),
                            subtitle: Text(
                              AppStorage.displayTermuxFolder(folderName),
                            ),
                            trailing: TextButton(
                              onPressed: () => context.go('/termux'),
                              child: const Text('Configurar'),
                            ),
                          ),
                          Text(
                            'Al iniciar desde Termux se ejecuta npm run start en esa carpeta y con el puerto configurado.',
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: theme.colorScheme.onSurfaceVariant,
                            ),
                          ),
                          const SizedBox(height: 8),
                          SwitchListTile(
                            contentPadding: EdgeInsets.zero,
                            title: const Text('Iniciar Ollama al arrancar'),
                            subtitle: const Text(
                              'Actívalo solo si ya instalaste Ollama para .ia local',
                            ),
                            value: ollamaEnabled,
                            onChanged: (v) async {
                              await storage.setEnableOllama(v);
                              if (mounted) setState(() {});
                            },
                          ),
                          const Divider(),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: Icon(
                              ollamaEnabled
                                  ? Icons.check_circle_rounded
                                  : Icons.memory_rounded,
                            ),
                            title: const Text('Ollama + modelo IA local'),
                            subtitle: const Text(
                              'Pesado (~1-4 GB). Necesario solo para .ia local.',
                            ),
                            trailing: OutlinedButton(
                              onPressed: _actionBusy
                                  ? null
                                  : () => _installOptionalComponent(
                                      title: 'Instalar Ollama',
                                      message: 'Descargará Ollama y el modelo configurado en Termux. Puede tardar varios minutos y consumir bastante almacenamiento.',
                                      confirmLabel: 'Instalar Ollama',
                                      action: () => _installOllamaComponent(
                                        folderName,
                                        _ollamaModeloCtrl.text.trim().isEmpty
                                            ? 'llama3.2:1b'
                                            : _ollamaModeloCtrl.text.trim(),
                                      ),
                                      onSuccess: () =>
                                          storage.setEnableOllama(true),
                                    ),
                              child: Text(
                                ollamaEnabled ? 'Reinstalar' : 'Instalar',
                              ),
                            ),
                          ),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: Icon(
                              hfEnabled
                                  ? Icons.check_circle_rounded
                                  : Icons.auto_fix_high_rounded,
                            ),
                            title: const Text(
                              'Hugging Face ONNX (.sclip / .sfondo)',
                            ),
                            subtitle: const Text(
                              'Pesado (~300+ MB). Quita fondos de stickers offline.',
                            ),
                            trailing: OutlinedButton(
                              onPressed: _actionBusy
                                  ? null
                                  : () => _installOptionalComponent(
                                      title: 'Instalar Hugging Face ONNX',
                                      message: 'Instalará @huggingface/transformers y sharp en la carpeta del bot dentro de Termux. Puede tardar varios minutos.',
                                      confirmLabel: 'Instalar',
                                      action: () =>
                                          _installHuggingFaceComponent(
                                            folderName,
                                          ),
                                      onSuccess: () =>
                                          storage.setEnableHuggingFace(true),
                                    ),
                              child: Text(
                                hfEnabled ? 'Reinstalar' : 'Instalar',
                              ),
                            ),
                          ),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: Icon(
                              pwEnabled
                                  ? Icons.check_circle_rounded
                                  : Icons.web_rounded,
                            ),
                            title: const Text('Playwright + Chromium (.anime)'),
                            subtitle: const Text(
                              'Muy pesado (~400+ MB). Solo si usas búsqueda .anime.',
                            ),
                            trailing: OutlinedButton(
                              onPressed: _actionBusy
                                  ? null
                                  : () => _installOptionalComponent(
                                      title: 'Instalar Playwright + Chromium',
                                      message: 'Instalará playwright y el navegador Chromium dentro de Termux. Puede tardar bastante en descargarse.',
                                      confirmLabel: 'Instalar',
                                      action: () => _installPlaywrightComponent(
                                        folderName,
                                      ),
                                      onSuccess: () =>
                                          storage.setEnablePlaywright(true),
                                    ),
                              child: Text(
                                pwEnabled ? 'Reinstalar' : 'Instalar',
                              ),
                            ),
                          ),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: Icon(
                              cvEnabled
                                  ? Icons.check_circle_rounded
                                  : Icons.record_voice_over_rounded,
                            ),
                            title: const Text(
                              'Cambiador de voz (RVC + Demucs)',
                            ),
                            subtitle: const Text(
                              'Muy pesado (~2-4 GB). Necesario para .cambiarvoz; requiere permiso.',
                            ),
                            trailing: OutlinedButton(
                              onPressed: _actionBusy
                                  ? null
                                  : () => _installOptionalComponent(
                                      title: 'Instalar cambiador de voz',
                                      message: 'Instalará PyTorch, Demucs y RVC en changevoice/.venv dentro de Termux. Puede consumir varios GB y tardar bastante. Después coloca tus modelos .pth/.index en changevoice/modelos/<voz>/.',
                                      confirmLabel: 'Instalar',
                                      action: () =>
                                          _installChangeVoiceComponent(
                                            folderName,
                                          ),
                                      onSuccess: () =>
                                          storage.setEnableChangeVoice(true),
                                    ),
                              child: Text(
                                cvEnabled ? 'Reinstalar' : 'Instalar',
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
              const SizedBox(height: 16),
              // Zona crítica
              Card(
                color: theme.colorScheme.errorContainer.withValues(alpha: 0.25),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Control del proceso y sesión',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: theme.colorScheme.error,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Requieren confirmación doble para evitar interrupciones accidentales.',
                        style: theme.textTheme.bodySmall,
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: _actionBusy ? null : _restartBot,
                              icon: const Icon(Icons.restart_alt_rounded),
                              label: const Text('Reiniciar bot'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: FilledButton.icon(
                              style: FilledButton.styleFrom(
                                backgroundColor: theme.colorScheme.error,
                                foregroundColor: theme.colorScheme.onError,
                              ),
                              onPressed: _actionBusy ? null : _logoutWhatsApp,
                              icon: const Icon(Icons.logout_rounded),
                              label: const Text('Cerrar WhatsApp'),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            foregroundColor: theme.colorScheme.error,
                            side: BorderSide(
                              color: theme.colorScheme.error.withValues(
                                alpha: 0.55,
                              ),
                            ),
                          ),
                          onPressed: _actionBusy ? null : _stopBot,
                          icon: const Icon(Icons.power_settings_new_rounded),
                          label: Text(
                            'Detener bot y cerrar puerto ${_puertoBot()}',
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
