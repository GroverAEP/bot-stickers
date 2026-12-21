import 'package:equatable/equatable.dart';
import 'json_parsers.dart';

enum CommandArea {
  stickers('Stickers'),
  editing('Edición'),
  downloads('Descargas'),
  aiVoice('IA / Voz'),
  utilidad('Utilidad'),
  games('Juegos'),
  access('Acceso'),
  info('Información');

  const CommandArea(this.label);
  final String label;

  static CommandArea fromRaw(String raw) {
    final lower = raw.trim().toLowerCase();
    if (lower.contains('sticker')) return CommandArea.stickers;
    if (lower.contains('edic') || lower.contains('edit')) {
      return CommandArea.editing;
    }
    if (lower.contains('descarg') || lower.contains('download')) {
      return CommandArea.downloads;
    }
    if (lower.contains('ia') ||
        lower.contains('voz') ||
        lower.contains('voice') ||
        lower.contains('traduc')) {
      return CommandArea.aiVoice;
    }
    if (lower.contains('juego') || lower.contains('game')) {
      return CommandArea.games;
    }
    if (lower.contains('acceso') ||
        lower.contains('grupo') ||
        lower.contains('access')) {
      return CommandArea.access;
    }
    if (lower.contains('utilidad')) {
      return CommandArea.utilidad;
    }
    return CommandArea.info;
  }
}

enum MediaRequirement {
  none,
  imageOrVideo,
  audio,
  sticker,
  links;

  static MediaRequirement fromRaw(String raw) {
    switch (raw.trim().toLowerCase()) {
      case 'image_or_video':
      case 'video':
      case 'image':
      case 'media':
        return MediaRequirement.imageOrVideo;
      case 'audio':
        return MediaRequirement.audio;
      case 'sticker':
        return MediaRequirement.sticker;
      case 'links':
        return MediaRequirement.links;
      default:
        return MediaRequirement.none;
    }
  }
}

class CommandDef extends Equatable {
  const CommandDef({
    required this.name,
    required this.aliases,
    required this.area,
    required this.description,
    required this.parameters,
    required this.example,
    this.mediaRequirement = MediaRequirement.none,
    this.requiresArgs = false,
    this.ownerOnly = false,
  });

  final String name;
  final List<String> aliases;
  final CommandArea area;
  final String description;
  final String parameters;
  final String example;
  final MediaRequirement mediaRequirement;
  final bool requiresArgs;
  final bool ownerOnly;

  bool get needsMediaAttachment =>
      mediaRequirement == MediaRequirement.imageOrVideo ||
      mediaRequirement == MediaRequirement.audio ||
      mediaRequirement == MediaRequirement.sticker;

  bool get isPackBuilder => mediaRequirement == MediaRequirement.links;

  factory CommandDef.fromJson(Map<String, dynamic> json) {
    return CommandDef(
      name: asString(json['name'] ?? json['command']).replaceFirst('.', ''),
      aliases: asStringList(json['aliases'])
          .map((e) => e.replaceFirst('.', ''))
          .toList(),
      area: CommandArea.fromRaw(asString(json['area'])),
      description: asString(json['description']),
      parameters: asString(json['parameters'] ?? json['params'], ''),
      example: asString(json['example']),
      mediaRequirement: MediaRequirement.fromRaw(
        asString(json['mediaType'] ?? json['mediaRequirement']),
      ),
      requiresArgs: asBool(json['requiresArgs']),
      ownerOnly: asBool(json['ownerOnly']),
    );
  }

  Map<String, dynamic> toJson() => {
        'name': name,
        'aliases': aliases,
        'area': area.label,
        'description': description,
        'parameters': parameters,
        'example': example,
        'mediaRequirement': mediaRequirement.name,
        'requiresArgs': requiresArgs,
        'ownerOnly': ownerOnly,
      };

  @override
  List<Object?> get props => [
        name,
        aliases,
        area,
        description,
        parameters,
        example,
        mediaRequirement,
        requiresArgs,
        ownerOnly,
      ];
}
