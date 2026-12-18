import 'dart:io';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:just_audio/just_audio.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:video_player/video_player.dart';

import '../../core/state/app_providers.dart';
import '../../core/utils/app_error.dart';
import '../../core/utils/time_parser.dart';
import '../../shared/models/chat_info.dart';
import '../../shared/models/command_result.dart';
import '../../shared/widgets/state_views.dart';

class ResultsScreen extends ConsumerStatefulWidget {
  const ResultsScreen({super.key});

  @override
  ConsumerState<ResultsScreen> createState() => _ResultsScreenState();
}

class _ResultsScreenState extends ConsumerState<ResultsScreen> {
  final Set<String> _downloadingKeys = {};

  Future<String> _downloadToAppDir(ResultMedia media) async {
    final repo = ref.read(botRepositoryProvider);
    final dir = await getApplicationDocumentsDirectory();
    final safeName = (media.filename != null && media.filename!.isNotEmpty)
        ? media.filename!
        : 'citeva_${DateTime.now().millisecondsSinceEpoch}';
    final savePath = '${dir.path}/$safeName';

    await repo.downloadMedia(urlOrPath: media.url, savePath: savePath);
    return savePath;
  }

  Future<void> _handleDownload(ResultMedia media) async {
    setState(() => _downloadingKeys.add(media.url));
    try {
      final path = await _downloadToAppDir(media);
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('Guardado en: $path')));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _downloadingKeys.remove(media.url));
    }
  }

  Future<void> _handleShare(ResultMedia media) async {
    setState(() => _downloadingKeys.add(media.url));
    try {
      final path = await _downloadToAppDir(media);
      await SharePlus.instance.share(
        ShareParams(
          files: [XFile(path)],
          text: 'Resultado generado por Citeva',
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    } finally {
      if (mounted) setState(() => _downloadingKeys.remove(media.url));
    }
  }

  void _openMediaPreview(ResultMedia media) {
    final resolvedUrl = ref
        .read(botRepositoryProvider)
        .resolveMediaUrl(media.url);
    showDialog<void>(
      context: context,
      builder: (_) =>
          _MediaPreviewDialog(media: media, resolvedUrl: resolvedUrl),
    );
  }

  Future<void> _cancelQueued(CommandResult item) async {
    try {
      await ref.read(botRepositoryProvider).cancelCommand(item.id);
      await ref.read(resultsProvider.notifier).refresh();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(AppErrorMapper.map(e).message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final resultsAsync = ref.watch(resultsProvider);
    final chats = ref.watch(chatsProvider).asData?.value ?? const <ChatInfo>[];
    final prefix =
        ref.watch(dashboardStatusProvider).asData?.value.prefix ?? '.';
    final theme = Theme.of(context);
    String chatLabel(String jid) {
      final match = chats.where((c) => c.jid == jid);
      if (match.isNotEmpty) return match.first.displayName;
      return ChatInfo(
        jid: jid,
        name: '',
        isGroup: jid.endsWith('@g.us'),
      ).displayName;
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Bandeja de resultados'),
        actions: [
          IconButton(
            tooltip: 'Actualizar',
            onPressed: () => ref.read(resultsProvider.notifier).refresh(),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: resultsAsync.when(
        loading: () =>
            const StateLoadingView(message: 'Cargando resultados...'),
        error: (err, _) => StateErrorView(
          message: AppErrorMapper.map(err).message,
          onRetry: () => ref.read(resultsProvider.notifier).refresh(),
        ),
        data: (results) {
          if (results.isEmpty) {
            return const StateEmptyView(
              icon: Icons.inbox_outlined,
              title: 'Sin resultados aún',
              subtitle: 'Ejecuta un comando desde la consola para ver sus respuestas y archivos.',
            );
          }

          return RefreshIndicator(
            onRefresh: () => ref.read(resultsProvider.notifier).refresh(),
            child: ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: results.length,
              itemBuilder: (context, index) {
                final item = results[index];
                return Card(
                  margin: const EdgeInsets.only(bottom: 12),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                '$prefix${item.command} ${item.args.join(' ')}'
                                    .trim(),
                                style: theme.textTheme.titleMedium?.copyWith(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            if (item.status == CommandRunStatus.queued)
                              IconButton(
                                tooltip: 'Cancelar comando en espera',
                                visualDensity: VisualDensity.compact,
                                onPressed: () => _cancelQueued(item),
                                icon: Icon(
                                  Icons.cancel_schedule_send_rounded,
                                  color: theme.colorScheme.error,
                                ),
                              ),
                            CommandStatusBadge(status: item.status),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${chatLabel(item.chat)} • ${_formatTime(item.createdAt)}',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                        if (item.message != null &&
                            item.message!.trim().isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Text(item.message!),
                        ],
                        if (item.media.isNotEmpty) ...[
                          const SizedBox(height: 12),
                          ...item.media.map(
                            (m) => _MediaAttachmentTile(
                              media: m,
                              resolvedUrl: ref
                                  .read(botRepositoryProvider)
                                  .resolveMediaUrl(m.url),
                              busy: _downloadingKeys.contains(m.url),
                              onPreview: () => _openMediaPreview(m),
                              onDownload: () => _handleDownload(m),
                              onShare: () => _handleShare(m),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }

  String _formatTime(DateTime dt) {
    final hh = dt.hour.toString().padLeft(2, '0');
    final mm = dt.minute.toString().padLeft(2, '0');
    return '$hh:$mm';
  }
}

class _MediaAttachmentTile extends StatelessWidget {
  const _MediaAttachmentTile({
    required this.media,
    required this.resolvedUrl,
    required this.busy,
    required this.onPreview,
    required this.onDownload,
    required this.onShare,
  });

  final ResultMedia media;
  final String resolvedUrl;
  final bool busy;
  final VoidCallback onPreview;
  final VoidCallback onDownload;
  final VoidCallback onShare;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isVisual =
        media.type == ResultMediaType.sticker ||
        media.type == ResultMediaType.image;
    final isMock = resolvedUrl.startsWith('mock://');

    return Container(
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerHighest.withValues(alpha: 0.6),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          InkWell(
            onTap: onPreview,
            borderRadius: BorderRadius.circular(10),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: Container(
                width: 56,
                height: 56,
                color: theme.colorScheme.surface,
                child: isVisual && !isMock
                    ? CachedNetworkImage(
                        imageUrl: resolvedUrl,
                        fit: BoxFit.cover,
                        errorWidget: (_, _, _) =>
                            Icon(_iconForType(media.type)),
                      )
                    : Icon(_iconForType(media.type), size: 28),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  media.filename ?? media.type.name.toUpperCase(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
                Text(
                  media.type.name,
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: 'Previsualizar',
            onPressed: onPreview,
            icon: const Icon(Icons.play_circle_outline_rounded),
          ),
          IconButton(
            tooltip: 'Descargar',
            onPressed: busy ? null : onDownload,
            icon: busy
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.download_rounded),
          ),
          IconButton(
            tooltip: 'Compartir',
            onPressed: busy ? null : onShare,
            icon: const Icon(Icons.share_rounded),
          ),
        ],
      ),
    );
  }

  IconData _iconForType(ResultMediaType type) {
    switch (type) {
      case ResultMediaType.sticker:
        return Icons.sticky_note_2_rounded;
      case ResultMediaType.image:
        return Icons.image_rounded;
      case ResultMediaType.video:
        return Icons.videocam_rounded;
      case ResultMediaType.audio:
        return Icons.audiotrack_rounded;
      case ResultMediaType.file:
        return Icons.insert_drive_file_rounded;
    }
  }
}

class _MediaPreviewDialog extends StatefulWidget {
  const _MediaPreviewDialog({required this.media, required this.resolvedUrl});

  final ResultMedia media;
  final String resolvedUrl;

  @override
  State<_MediaPreviewDialog> createState() => _MediaPreviewDialogState();
}

class _MediaPreviewDialogState extends State<_MediaPreviewDialog> {
  VideoPlayerController? _videoController;
  AudioPlayer? _audioPlayer;
  String? _mediaError;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    _initPlayerIfNeeded();
  }

  Future<void> _initPlayerIfNeeded() async {
    if (widget.resolvedUrl.startsWith('mock://')) return;

    if (widget.media.type == ResultMediaType.video) {
      setState(() => _loading = true);
      try {
        final ctrl = VideoPlayerController.networkUrl(
          Uri.parse(widget.resolvedUrl),
        );
        await ctrl.initialize();
        if (!mounted) {
          await ctrl.dispose();
          return;
        }
        setState(() {
          _videoController = ctrl;
          _loading = false;
        });
      } catch (e) {
        if (!mounted) return;
        setState(() {
          _mediaError =
              'No se pudo reproducir el video en esta plataforma ($e).';
          _loading = false;
        });
      }
    } else if (widget.media.type == ResultMediaType.audio) {
      setState(() => _loading = true);
      try {
        final player = AudioPlayer();
        await player.setUrl(widget.resolvedUrl);
        if (!mounted) {
          await player.dispose();
          return;
        }
        setState(() {
          _audioPlayer = player;
          _loading = false;
        });
      } catch (e) {
        if (!mounted) return;
        setState(() {
          _mediaError = 'No se pudo cargar el audio ($e).';
          _loading = false;
        });
      }
    }
  }

  @override
  void dispose() {
    _videoController?.dispose();
    _audioPlayer?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isMock = widget.resolvedUrl.startsWith('mock://');
    final isImage =
        widget.media.type == ResultMediaType.sticker ||
        widget.media.type == ResultMediaType.image;

    return AlertDialog(
      title: Text(widget.media.filename ?? 'Vista previa'),
      content: SizedBox(
        width: 340,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (isMock)
              Column(
                children: [
                  Container(
                    width: 180,
                    height: 180,
                    decoration: BoxDecoration(
                      color: const Color(0xFF10B981).withValues(alpha: 0.2),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(
                        color: const Color(0xFF10B981),
                        width: 2,
                      ),
                    ),
                    child: const Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(
                          Icons.sticky_note_2_rounded,
                          size: 64,
                          color: Color(0xFF10B981),
                        ),
                        SizedBox(height: 8),
                        Text(
                          'Sticker Citeva (Demo)',
                          style: TextStyle(fontWeight: FontWeight.w700),
                        ),
                      ],
                    ),
                  ),
                ],
              )
            else if (isImage)
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: widget.resolvedUrl.startsWith('http')
                    ? CachedNetworkImage(
                        imageUrl: widget.resolvedUrl,
                        height: 240,
                        fit: BoxFit.contain,
                      )
                    : Image.file(
                        File(widget.resolvedUrl),
                        height: 240,
                        fit: BoxFit.contain,
                      ),
              )
            else if (_loading)
              const Padding(
                padding: EdgeInsets.all(24),
                child: CircularProgressIndicator(),
              )
            else if (_mediaError != null)
              Text(_mediaError!)
            else if (_videoController != null &&
                _videoController!.value.isInitialized)
              Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  AspectRatio(
                    aspectRatio: _videoController!.value.aspectRatio,
                    child: VideoPlayer(_videoController!),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      IconButton(
                        icon: Icon(
                          _videoController!.value.isPlaying
                              ? Icons.pause_rounded
                              : Icons.play_arrow_rounded,
                        ),
                        onPressed: () {
                          setState(() {
                            if (_videoController!.value.isPlaying) {
                              _videoController!.pause();
                            } else {
                              _videoController!.play();
                            }
                          });
                        },
                      ),
                    ],
                  ),
                ],
              )
            else if (_audioPlayer != null)
              StreamBuilder<PlayerState>(
                stream: _audioPlayer!.playerStateStream,
                builder: (context, snapshot) {
                  final playing = snapshot.data?.playing ?? false;
                  return Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.graphic_eq_rounded, size: 52),
                      const SizedBox(height: 12),
                      StreamBuilder<Duration>(
                        stream: _audioPlayer!.positionStream,
                        builder: (context, posSnap) {
                          final pos = posSnap.data ?? Duration.zero;
                          final dur = _audioPlayer!.duration ?? Duration.zero;
                          return Text(
                            '${TimeParser.formatSeconds(pos.inSeconds)} / ${TimeParser.formatSeconds(dur.inSeconds)}',
                          );
                        },
                      ),
                      const SizedBox(height: 8),
                      FilledButton.icon(
                        onPressed: () => playing
                            ? _audioPlayer!.pause()
                            : _audioPlayer!.play(),
                        icon: Icon(
                          playing
                              ? Icons.pause_rounded
                              : Icons.play_arrow_rounded,
                        ),
                        label: Text(playing ? 'Pausar' : 'Reproducir'),
                      ),
                    ],
                  );
                },
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cerrar'),
        ),
      ],
    );
  }
}
