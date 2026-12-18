import 'package:equatable/equatable.dart';

import 'json_parsers.dart';

class FishConfig extends Equatable {
  const FishConfig({
    this.chat,
    this.keys = const [],
    this.keysCount = 0,
    this.maxKeys = 4,
    this.modelo = 's2.1-pro',
    this.modelos = const ['s2.1-pro', 's2.1-pro-free', 's2-pro', 'drama-3'],
    this.vozDefault = '',
    this.vozChat = '',
    this.vocesFavoritas = const [],
    this.maxVocesFavoritas = 30,
  });

  final String? chat;
  final List<String> keys;
  final int keysCount;
  final int maxKeys;
  final String modelo;
  final List<String> modelos;
  final String vozDefault;
  final String vozChat;
  final List<FishVoice> vocesFavoritas;
  final int maxVocesFavoritas;

  factory FishConfig.fromJson(Map<String, dynamic> json, {String? chat}) {
    final rawFish = json['fish'];
    final data = rawFish is Map ? asJsonMap(rawFish) : json;
    final modelosRaw = data['modelos'];
    final models = modelosRaw is List
        ? modelosRaw.map((e) => e.toString()).where((e) => e.isNotEmpty).toList()
        : const <String>[];
    final keysRaw = data['keys'];
    final favoritasRaw = data['vocesFavoritas'];
    return FishConfig(
      chat: chat ??
          data['chat']?.toString() ??
          json['chat']?.toString(),
      keys: keysRaw is List
          ? keysRaw.map((e) => e.toString()).toList()
          : const [],
      keysCount: asInt(data['keysCount'], keysRaw is List ? keysRaw.length : 0),
      maxKeys: asInt(data['maxKeys'], 4),
      modelo: asString(data['modelo'], 's2.1-pro'),
      modelos: models.isEmpty
          ? const ['s2.1-pro', 's2.1-pro-free', 's2-pro', 'drama-3']
          : models,
      vozDefault: asString(data['vozDefault'], ''),
      vozChat: asString(data['vozChat'], ''),
      vocesFavoritas: asJsonMapList(favoritasRaw)
          .map(FishVoice.fromJson)
          .where((v) => v.id.isNotEmpty)
          .toList(),
      maxVocesFavoritas: asInt(data['maxVocesFavoritas'], 30),
    );
  }

  @override
  List<Object?> get props => [
        chat,
        keys,
        keysCount,
        maxKeys,
        modelo,
        modelos,
        vozDefault,
        vozChat,
        vocesFavoritas,
        maxVocesFavoritas,
      ];
}

class FishVoice extends Equatable {
  const FishVoice({required this.id, required this.titulo, this.idiomas = const []});

  final String id;
  final String titulo;
  final List<String> idiomas;

  factory FishVoice.fromJson(Map<String, dynamic> json) => FishVoice(
        id: asString(json['id']),
        titulo: asString(json['titulo'] ?? json['title'], 'Voz sin nombre'),
        idiomas: asStringList(json['idiomas']),
      );

  @override
  List<Object?> get props => [id, titulo, idiomas];
}
