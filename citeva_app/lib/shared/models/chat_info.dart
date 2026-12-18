import 'package:equatable/equatable.dart';

import 'json_parsers.dart';

class ChatInfo extends Equatable {
  const ChatInfo({
    required this.jid,
    required this.name,
    required this.isGroup,
    this.participantsCount,
    this.isSelf = false,
  });

  final String jid;
  final String name;
  final bool isGroup;
  final int? participantsCount;

  /// Chat privado de la propia cuenta que controla el bot.
  final bool isSelf;

  /// Nombre visible sin exponer JIDs internos (@lid, @g.us).
  String get displayName {
    final raw = name.trim();
    final lower = raw.toLowerCase();
    if (raw.isEmpty ||
        raw == jid ||
        lower.contains('@g.us') ||
        lower.contains('@lid') ||
        lower.endsWith('@s.whatsapp.net')) {
      return isGroup ? 'Grupo sin nombre' : 'Contacto sin nombre';
    }
    return raw;
  }

  factory ChatInfo.fromJson(Map<String, dynamic> json) {
    final jid = asString(json['jid'] ?? json['id']);
    return ChatInfo(
      jid: jid,
      name: asString(json['name'] ?? json['subject'], jid),
      isGroup: asBool(json['isGroup'], jid.endsWith('@g.us')),
      participantsCount: json['participantsCount'] != null
          ? asInt(json['participantsCount'])
          : null,
      isSelf: asBool(json['isSelf'] ?? json['self'], false),
    );
  }

  Map<String, dynamic> toJson() => {
    'jid': jid,
    'name': name,
    'isGroup': isGroup,
    if (participantsCount != null) 'participantsCount': participantsCount,
    if (isSelf) 'isSelf': true,
  };

  @override
  List<Object?> get props => [jid, name, isGroup, participantsCount, isSelf];
}
