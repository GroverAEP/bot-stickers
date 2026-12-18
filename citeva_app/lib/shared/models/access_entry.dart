import 'package:equatable/equatable.dart';

import 'json_parsers.dart';

class AccessUser extends Equatable {
  const AccessUser({required this.jid, this.name});

  final String jid;
  final String? name;

  String get displayName {
    final raw = (name ?? '').trim();
    final lower = raw.toLowerCase();
    if (raw.isEmpty ||
        raw == jid ||
        lower.contains('@g.us') ||
        lower.contains('@lid') ||
        lower.endsWith('@s.whatsapp.net')) {
      return 'Contacto sin nombre';
    }
    return raw;
  }

  factory AccessUser.fromJson(Map<String, dynamic> json) {
    return AccessUser(
      jid: asString(json['jid']),
      name: json['name']?.toString(),
    );
  }

  Map<String, dynamic> toJson() => {'jid': jid, if (name != null) 'name': name};

  @override
  List<Object?> get props => [jid, name];
}

class ChatAccess extends Equatable {
  const ChatAccess({
    required this.chatJid,
    required this.chatName,
    required this.isGroup,
    required this.users,
    this.fishVoice = '',
    this.fishVoiceTitle = '',
  });

  final String chatJid;
  final String chatName;
  final bool isGroup;
  final List<AccessUser> users;
  final String fishVoice;
  final String fishVoiceTitle;

  String get displayName {
    final raw = chatName.trim();
    final lower = raw.toLowerCase();
    if (raw.isEmpty ||
        raw == chatJid ||
        lower.contains('@g.us') ||
        lower.contains('@lid') ||
        lower.endsWith('@s.whatsapp.net')) {
      return isGroup ? 'Grupo sin nombre' : 'Contacto sin nombre';
    }
    return raw;
  }

  factory ChatAccess.fromJson(Map<String, dynamic> json) {
    final chatJid = asString(json['chat'] ?? json['chatJid']);
    return ChatAccess(
      chatJid: chatJid,
      chatName: asString(json['chatName'] ?? json['name'], chatJid),
      isGroup: asBool(json['isGroup'], chatJid.endsWith('@g.us')),
      users: asJsonMapList(json['users']).map(AccessUser.fromJson).toList(),
      fishVoice: asString(json['fishVoice'], ''),
      fishVoiceTitle: asString(json['fishVoiceTitle'], ''),
    );
  }

  @override
  List<Object?> get props => [
        chatJid,
        chatName,
        isGroup,
        users,
        fishVoice,
        fishVoiceTitle,
      ];
}
