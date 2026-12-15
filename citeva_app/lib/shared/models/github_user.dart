import 'package:equatable/equatable.dart';
import 'json_parsers.dart';

class GitHubUser extends Equatable {
  const GitHubUser({
    required this.login,
    required this.name,
    required this.avatarUrl,
    required this.repoFullName,
    required this.hasPullAccess,
    required this.isRepoAdmin,
    required this.verifiedAt,
  });

  final String login;
  final String name;
  final String avatarUrl;
  final String repoFullName;
  final bool hasPullAccess;
  final bool isRepoAdmin;
  final DateTime verifiedAt;

  factory GitHubUser.fromJson(Map<String, dynamic> json) {
    return GitHubUser(
      login: asString(json['login']),
      name: asString(json['name']),
      avatarUrl: asString(json['avatarUrl']),
      repoFullName: asString(json['repoFullName']),
      hasPullAccess: asBool(json['hasPullAccess'], true),
      isRepoAdmin: asBool(json['isRepoAdmin']),
      verifiedAt: asDateTime(json['verifiedAt']),
    );
  }

  Map<String, dynamic> toJson() => {
        'login': login,
        'name': name,
        'avatarUrl': avatarUrl,
        'repoFullName': repoFullName,
        'hasPullAccess': hasPullAccess,
        'isRepoAdmin': isRepoAdmin,
        'verifiedAt': verifiedAt.toUtc().toIso8601String(),
      };

  @override
  List<Object?> get props => [
        login,
        name,
        avatarUrl,
        repoFullName,
        hasPullAccess,
        isRepoAdmin,
        verifiedAt,
      ];
}
