import 'package:dio/dio.dart';

class AppException implements Exception {
  const AppException({
    required this.message,
    this.statusCode,
    this.retryable = true,
    this.cause,
  });

  final String message;
  final int? statusCode;
  final bool retryable;
  final Object? cause;

  @override
  String toString() => message;
}

class AppErrorMapper {
  AppErrorMapper._();

  static AppException map(Object error) {
    if (error is AppException) return error;

    if (error is DioException) {
      final status = error.response?.statusCode;
      final serverMessage = _extractServerMessage(error.response?.data);

      switch (error.type) {
        case DioExceptionType.connectionTimeout:
        case DioExceptionType.sendTimeout:
        case DioExceptionType.receiveTimeout:
        case DioExceptionType.transformTimeout:
          return AppException(
            message:
                'Tiempo de espera agotado al conectar con el servidor de Citeva.',
            statusCode: status,
            cause: error,
          );
        case DioExceptionType.connectionError:
          return AppException(
            message:
                'No se pudo conectar al servidor. Verifica la URL, tu red o si el bot está en ejecución.',
            statusCode: status,
            cause: error,
          );
        case DioExceptionType.cancel:
          return const AppException(
            message: 'Operación cancelada por el usuario.',
            retryable: false,
          );
        case DioExceptionType.badResponse:
          if (status == 401 || status == 403) {
            return AppException(
              message:
                  serverMessage ??
                  'Token inválido o sin permisos. Revisa el Bearer token configurado.',
              statusCode: status,
              retryable: false,
              cause: error,
            );
          }
          if (status == 404) {
            return AppException(
              message: serverMessage ?? 'Recurso o endpoint no encontrado (404).',
              statusCode: status,
              retryable: false,
              cause: error,
            );
          }
          if (status == 422 || status == 400) {
            return AppException(
              message:
                  serverMessage ??
                  'Solicitud inválida ($status). Revisa los parámetros.',
              statusCode: status,
              retryable: false,
              cause: error,
            );
          }
          return AppException(
            message:
                serverMessage ??
                'Error del servidor (${status ?? 'desconocido'}). Intenta nuevamente.',
            statusCode: status,
            cause: error,
          );
        case DioExceptionType.badCertificate:
          return AppException(
            message: 'Certificado TLS/SSL inválido en el servidor.',
            retryable: false,
            cause: error,
          );
        case DioExceptionType.unknown:
          return AppException(
            message: serverMessage ?? 'Error de comunicación inesperado.',
            cause: error,
          );
      }
    }

    return AppException(message: error.toString(), cause: error);
  }

  static String? _extractServerMessage(Object? data) {
    if (data is Map) {
      final msg = data['message'] ?? data['error'] ?? data['detail'];
      if (msg is String && msg.trim().isNotEmpty) {
        return msg.trim();
      }
    }
    if (data is String && data.trim().isNotEmpty && data.length < 200) {
      return data.trim();
    }
    return null;
  }
}
