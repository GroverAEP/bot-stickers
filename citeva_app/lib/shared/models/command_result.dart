import 'package:equatable/equatable.dart';
import 'json_parsers.dart';

enum CommandRunStatus {
  queued,
  running,
  success,
  error;

  static CommandRunStatus fromRaw(String raw) {
    switch (raw.trim().toLowerCase()) {
      case 'queued':
      case 'pending':
        return CommandRunStatus.queued;
      case 'running':
      case 'processing':
        return CommandRunStatus.running;
      case 'success':
      case 'completed':
      case 'ok':
        return CommandRunStatus.success;
      case 'error':
      case 'failed':
        return CommandRunStatus.error;
      default:
        return CommandRunStatus.queued;
    }
  }

  bool get isTerminal =>
      this == CommandRunStatus.success || this == CommandRunStatus.error;

  String get labelEs {
    switch (this) {
      case CommandRunStatus.queued:
        return 'En cola';
      case CommandRunStatus.running:
        return 'Procesando';
      case CommandRunStatus.success:
        return 'Éxito';
      case CommandRunStatus.error:
        return 'Error';
    }
  }
}

enum ResultMediaType {
  sticker,
  image,
  video,
  audio,
  file;

  static ResultMediaType fromRaw(String raw, [String url = '']) {
    final lower = raw.trim().toLowerCase();
    if (lower == 'sticker' || url.toLowerCase().endsWith('.webp')) {
      return ResultMediaType.sticker;
    }
    if (lower == 'image' ||
        url.toLowerCase().endsWith('.png') ||
        url.toLowerCase().endsWith('.jpg') ||
        url.toLowerCase().endsWith('.jpeg')) {
      return ResultMediaType.image;
    }
    if (lower == 'video' || url.toLowerCase().endsWith('.mp4')) {
      return ResultMediaType.video;
    }
    if (lower == 'audio' ||
        url.toLowerCase().endsWith('.mp3') ||
        url.toLowerCase().endsWith('.ogg') ||
        url.toLowerCase().endsWith('.opus')) {
      return ResultMediaType.audio;
    }
    return ResultMediaType.file;
  }
}

class ResultMedia extends Equatable {
  const ResultMedia({
    required this.type,
    required this.url,
    this.filename,
    this.mimeType,
    this.sizeBytes,
  });

  final ResultMediaType type;
  final String url;
  final String? filename;
  final String? mimeType;
  final int? sizeBytes;

  factory ResultMedia.fromJson(Map<String, dynamic> json) {
    final url = asString(json['url']);
    return ResultMedia(
      type: ResultMediaType.fromRaw(asString(json['type']), url),
      url: url,
      filename: json['filename']?.toString(),
      mimeType: json['mimeType']?.toString(),
      sizeBytes: json['sizeBytes'] != null ? asInt(json['sizeBytes']) : null,
    );
  }

  Map<String, dynamic> toJson() => {
        'type': type.name,
        'url': url,
        if (filename != null) 'filename': filename,
        if (mimeType != null) 'mimeType': mimeType,
        if (sizeBytes != null) 'sizeBytes': sizeBytes,
      };

  @override
  List<Object?> get props => [type, url, filename, mimeType, sizeBytes];
}

class CommandResult extends Equatable {
  const CommandResult({
    required this.id,
    required this.command,
    required this.chat,
    required this.status,
    required this.createdAt,
    this.args = const [],
    this.message,
    this.media = const [],
  });

  final String id;
  final String command;
  final String chat;
  final List<String> args;
  final CommandRunStatus status;
  final DateTime createdAt;
  final String? message;
  final List<ResultMedia> media;

  CommandResult copyWith({
    CommandRunStatus? status,
    String? message,
    List<ResultMedia>? media,
  }) {
    return CommandResult(
      id: id,
      command: command,
      chat: chat,
      args: args,
      status: status ?? this.status,
      createdAt: createdAt,
      message: message ?? this.message,
      media: media ?? this.media,
    );
  }

  factory CommandResult.fromJson(Map<String, dynamic> json) {
    return CommandResult(
      id: asString(json['id']),
      command: asString(json['command']),
      chat: asString(json['chat']),
      args: asStringList(json['args']),
      status: CommandRunStatus.fromRaw(asString(json['status'], 'queued')),
      createdAt: asDateTime(json['createdAt']),
      message: json['message']?.toString(),
      media: asJsonMapList(json['media']).map(ResultMedia.fromJson).toList(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'command': command,
        'chat': chat,
        'args': args,
        'status': status.name,
        'createdAt': createdAt.toUtc().toIso8601String(),
        if (message != null) 'message': message,
        'media': media.map((m) => m.toJson()).toList(),
      };

  @override
  List<Object?> get props => [
        id,
        command,
        chat,
        args,
        status,
        createdAt,
        message,
        media,
      ];
}

class UploadedMedia extends Equatable {
  const UploadedMedia({
    required this.mediaId,
    required this.filename,
    required this.mimeType,
    required this.sizeBytes,
  });

  final String mediaId;
  final String filename;
  final String mimeType;
  final int sizeBytes;

  factory UploadedMedia.fromJson(Map<String, dynamic> json) {
    return UploadedMedia(
      mediaId: asString(json['mediaId'] ?? json['id']),
      filename: asString(json['filename'], 'archivo'),
      mimeType: asString(json['mimeType'], 'application/octet-stream'),
      sizeBytes: asInt(json['sizeBytes']),
    );
  }

  @override
  List<Object?> get props => [mediaId, filename, mimeType, sizeBytes];
}
