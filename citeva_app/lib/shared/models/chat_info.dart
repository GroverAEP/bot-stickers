import 'package:equatable/equatable.dart';
import 'json_parsers.dart';

class ChatInfo extends Equatable {
  const ChatInfo({
    required this.jid,
    required this.name,
    required this.isGroup,
    this.participantsCount,
  });

  final String jid;
  final String name;
  final bool isGroup;
  final int? participantsCount;

  factory ChatInfo.fromJson(Map<String, dynamic> json) {
    final jid = asString(json['jid'] ?? json['id']);
    return ChatInfo(
      jid: jid,
      name: asString(json['name'] ?? json['subject'], jid),
      isGroup: asBool(json['isGroup'], jid.endsWith('@g.us')),
      participantsCount: json['participantsCount'] != null
          ? asInt(json['participantsCount'])
          : null,
    );
  }

  Map<String, dynamic> toJson() => {
        'jid': jid,
        'name': name,
        'isGroup': isGroup,
        if (participantsCount != null) 'participantsCount': participantsCount,
      };

  @override
  List<Object?> get props => [jid, name, isGroup, participantsCount];
}
