import 'dart:async';
import 'package:dio/dio.dart';
import '../../shared/models/github_user.dart';
import '../../shared/models/json_parsers.dart';
import '../utils/app_error.dart';

class GitHubDeviceCode {
  const GitHubDeviceCode({
    required this.deviceCode,
    required this.userCode,
    required this.verificationUri,
    required this.expiresIn,
    required this.interval,
  });

  final String deviceCode;
  final String userCode;
  final String verificationUri;
  final int expiresIn;
  final int interval;
}

class GitHubAuthService {
  GitHubAuthService({Dio? dio})
      : _dio = dio ??
            Dio(
              BaseOptions(
                connectTimeout: const Duration(seconds: 12),
                receiveTimeout: const Duration(seconds: 15),
                headers: const {
                  'Accept': 'application/vnd.github+json',
                  'X-GitHub-Api-Version': '2022-11-28',
                },
              ),
            );

  final Dio _dio;

  /// Extrae `(owner, repo)` de `https://github.com/owner/repo.git` o `owner/repo`.
  static (String owner, String repo)? parseOwnerRepo(String raw) {
    final trimmed = raw.trim().replaceAll(RegExp(r'\.git$'), '');
    if (trimmed.isEmpty) return null;

    if (!trimmed.contains('://') && !trimmed.contains('github.com')) {
      final parts = trimmed.split('/').where((e) => e.isNotEmpty).toList();
      if (parts.length == 2) return (parts[0], parts[1]);
      return null;
    }

    final uri = Uri.tryParse(trimmed);
    if (uri == null) return null;
    final segments = uri.pathSegments.where((e) => e.isNotEmpty).toList();
    if (segments.length >= 2) {
      return (segments[0], segments[1]);
    }
    return null;
  }

  /// Valida el token contra GitHub y comprueba acceso al repositorio configurado.
  Future<GitHubUser> authenticateWithToken({
    required String token,
    required String repoUrlOrSlug,
    List<String> allowedUsers = const [],
  }) async {
    final cleanToken = token.trim();
    if (cleanToken.isEmpty) {
      throw const AppException(
        message: 'Ingresa un token de acceso personal de GitHub.',
        retryable: false,
      );
    }

    final parsedRepo = parseOwnerRepo(repoUrlOrSlug);
    if (parsedRepo == null) {
      throw const AppException(
        message: 'URL o slug de repositorio GitHub inválido.',
        retryable: false,
      );
    }
    final (owner, repo) = parsedRepo;

    try {
      final userRes = await _dio.get<dynamic>(
        'https://api.github.com/user',
        options: Options(headers: {'Authorization': 'Bearer $cleanToken'}),
      );
      final userMap = asJsonMap(userRes.data);
      final login = asString(userMap['login']);
      if (login.isEmpty) {
        throw const AppException(
          message: 'No se pudo identificar la cuenta de GitHub.',
          retryable: false,
        );
      }

      if (allowedUsers.isNotEmpty &&
          !allowedUsers
              .map((u) => u.toLowerCase())
              .contains(login.toLowerCase())) {
        throw AppException(
          message:
              'La cuenta @$login no está autorizada en la lista de acceso de esta app.',
          retryable: false,
        );
      }

      final repoRes = await _dio.get<dynamic>(
        'https://api.github.com/repos/$owner/$repo',
        options: Options(headers: {'Authorization': 'Bearer $cleanToken'}),
      );
      final repoMap = asJsonMap(repoRes.data);
      final perms = asJsonMap(repoMap['permissions']);
      final isPrivate = asBool(repoMap['private']);
      final canPull = !isPrivate || asBool(perms['pull'], true);
      final isAdmin = asBool(perms['admin']) || asBool(perms['push']);

      if (!canPull) {
        throw AppException(
          message:
              'La cuenta @$login no tiene permisos de lectura/pull sobre $owner/$repo.',
          retryable: false,
        );
      }

      return GitHubUser(
        login: login,
        name: asString(userMap['name'], login),
        avatarUrl: asString(userMap['avatar_url']),
        repoFullName: asString(repoMap['full_name'], '$owner/$repo'),
        hasPullAccess: canPull,
        isRepoAdmin: isAdmin,
        verifiedAt: DateTime.now(),
      );
    } on DioException catch (e) {
      final code = e.response?.statusCode;
      if (code == 401) {
        throw const AppException(
          message: 'Token de GitHub inválido o expirado.',
          statusCode: 401,
          retryable: false,
        );
      }
      if (code == 403 || code == 404) {
        throw AppException(
          message:
              'Tu cuenta de GitHub no tiene acceso al repositorio $owner/$repo (o el repositorio no existe).',
          statusCode: code,
          retryable: false,
        );
      }
      throw AppErrorMapper.map(e);
    }
  }

  /// Inicia GitHub OAuth Device Flow cuando hay un Client ID configurado.
  Future<GitHubDeviceCode> startDeviceFlow({required String clientId}) async {
    try {
      final res = await _dio.post<dynamic>(
        'https://github.com/login/device/code',
        data: {'client_id': clientId.trim(), 'scope': 'repo read:user'},
        options: Options(headers: {'Accept': 'application/json'}),
      );
      final map = asJsonMap(res.data);
      final userCode = asString(map['user_code']);
      final deviceCode = asString(map['device_code']);
      if (userCode.isEmpty || deviceCode.isEmpty) {
        throw AppException(
          message: asString(
            map['error_description'],
            'No se pudo iniciar Device Flow en GitHub.',
          ),
        );
      }
      return GitHubDeviceCode(
        deviceCode: deviceCode,
        userCode: userCode,
        verificationUri: asString(
          map['verification_uri'],
          'https://github.com/login/device',
        ),
        expiresIn: asInt(map['expires_in'], 900),
        interval: asInt(map['interval'], 5),
      );
    } catch (e) {
      throw AppErrorMapper.map(e);
    }
  }

  /// Consulta el token del Device Flow hasta que el usuario autorice en GitHub.
  Future<String> pollDeviceFlowToken({
    required String clientId,
    required GitHubDeviceCode code,
    bool Function()? isCancelled,
  }) async {
    var delaySec = code.interval < 5 ? 5 : code.interval;
    final deadline = DateTime.now().add(Duration(seconds: code.expiresIn));

    while (DateTime.now().isBefore(deadline)) {
      if (isCancelled?.call() ?? false) {
        throw const AppException(
          message: 'Autorización cancelada.',
          retryable: false,
        );
      }
      await Future<void>.delayed(Duration(seconds: delaySec));
      if (isCancelled?.call() ?? false) {
        throw const AppException(
          message: 'Autorización cancelada.',
          retryable: false,
        );
      }

      final res = await _dio.post<dynamic>(
        'https://github.com/login/oauth/access_token',
        data: {
          'client_id': clientId.trim(),
          'device_code': code.deviceCode,
          'grant_type': 'urn:ietf:params:oauth:grant-type:device_code',
        },
        options: Options(headers: {'Accept': 'application/json'}),
      );
      final map = asJsonMap(res.data);
      final accessToken = asString(map['access_token']);
      if (accessToken.isNotEmpty) return accessToken;

      final error = asString(map['error']);
      if (error == 'authorization_pending') continue;
      if (error == 'slow_down') {
        delaySec += 5;
        continue;
      }
      if (error.isNotEmpty) {
        throw AppException(
          message: asString(map['error_description'], 'Error GitHub: $error'),
          retryable: false,
        );
      }
    }

    throw const AppException(
      message: 'El código de GitHub expiró. Intenta nuevamente.',
    );
  }
}
