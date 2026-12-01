import 'package:equatable/equatable.dart';
import 'json_parsers.dart';

class AccessUser extends Equatable {
  const AccessUser({
    required this.jid,
    this.name,
    this.expiresAt,
  });

  final String jid;
  final String? name;

  /// `null` indica que fue autorizado pero aún no realiza su primer uso (15 min empiezan al primer uso).
  final DateTime? expiresAt;

  Duration? remainingAt(DateTime now) {
    final exp = expiresAt;
    if (exp == null) return null;
    final diff = exp.difference(now);
    return diff.isNegative ? Duration.zero : diff;
  }

  factory AccessUser.fromJson(Map<String, dynamic> json) {
    final rawExpiry = json['expiresAt'] ?? json['expiry'];
    DateTime? parsedExpiry;
    if (rawExpiry != null) {
      parsedExpiry = asDateTime(rawExpiry);
    }
    return AccessUser(
      jid: asString(json['jid']),
      name: json['name']?.toString(),
      expiresAt: parsedExpiry,
    );
  }

  Map<String, dynamic> toJson() => {
        'jid': jid,
        if (name != null) 'name': name,
        if (expiresAt != null) 'expiresAt': expiresAt!.toUtc().toIso8601String(),
      };

  @override
  List<Object?> get props => [jid, name, expiresAt];
}

class ChatAccess extends Equatable {
  const ChatAccess({
    required this.chatJid,
    required this.chatName,
    required this.isGroup,
    required this.users,
  });

  final String chatJid;
  final String chatName;
  final bool isGroup;
  final List<AccessUser> users;

  factory ChatAccess.fromJson(Map<String, dynamic> json) {
    final chatJid = asString(json['chat'] ?? json['chatJid']);
    return ChatAccess(
      chatJid: chatJid,
      chatName: asString(json['chatName'] ?? json['name'], chatJid),
      isGroup: asBool(json['isGroup'], chatJid.endsWith('@g.us')),
      users: asJsonMapList(json['users']).map(AccessUser.fromJson).toList(),
    );
  }

  @override
  List<Object?> get props => [chatJid, chatName, isGroup, users];
}
