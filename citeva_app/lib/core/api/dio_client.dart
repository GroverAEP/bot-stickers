import 'dart:async';
import 'dart:collection';
import 'package:dio/dio.dart';

class HttpLogRecord {
  const HttpLogRecord({
    required this.timestamp,
    required this.method,
    required this.path,
    this.statusCode,
    this.durationMs,
    this.error,
  });

  final DateTime timestamp;
  final String method;
  final String path;
  final int? statusCode;
  final int? durationMs;
  final String? error;
}

class DioClient {
  DioClient({
    required String baseUrl,
    required this._tokenProvider,
  }) : _dio = Dio(
          BaseOptions(
            baseUrl: baseUrl,
            connectTimeout: const Duration(seconds: 12),
            receiveTimeout: const Duration(seconds: 30),
            sendTimeout: const Duration(seconds: 60),
            headers: const {
              'Accept': 'application/json',
            },
          ),
        ) {
    _dio.interceptors.addAll([
      _AuthInterceptor(_tokenProvider),
      _RetryInterceptor(_dio),
      _HttpDiagnosticInterceptor(_history),
    ]);
  }

  final Dio _dio;
  final Future<String> Function() _tokenProvider;
  final ListQueue<HttpLogRecord> _history = ListQueue<HttpLogRecord>(50);

  Dio get dio => _dio;

  List<HttpLogRecord> get recentRequests => _history.toList(growable: false);

  void updateBaseUrl(String baseUrl) {
    _dio.options.baseUrl = baseUrl;
  }

  String resolveMediaUrl(String urlOrPath) {
    if (urlOrPath.startsWith('http://') || urlOrPath.startsWith('https://')) {
      return urlOrPath;
    }
    final base = _dio.options.baseUrl;
    if (urlOrPath.startsWith('/')) {
      return '$base$urlOrPath';
    }
    return '$base/$urlOrPath';
  }
}

class _AuthInterceptor extends Interceptor {
  _AuthInterceptor(this._tokenProvider);

  final Future<String> Function() _tokenProvider;

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final token = await _tokenProvider();
    if (token.isNotEmpty) {
      options.headers['Authorization'] = 'Bearer $token';
    }
    options.extra['__start_ms'] = DateTime.now().millisecondsSinceEpoch;
    handler.next(options);
  }
}

class _RetryInterceptor extends Interceptor {
  _RetryInterceptor(this._dio);

  final Dio _dio;
  static const int _maxRetries = 2;

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final options = err.requestOptions;
    final method = options.method.toUpperCase();
    final isIdempotent = method == 'GET' || method == 'HEAD';
    final retryCount = (options.extra['__retry_count'] as int?) ?? 0;

    final isTransient = err.type == DioExceptionType.connectionTimeout ||
        err.type == DioExceptionType.receiveTimeout ||
        err.type == DioExceptionType.connectionError ||
        (err.response?.statusCode != null && err.response!.statusCode! >= 500);

    if (isIdempotent && isTransient && retryCount < _maxRetries) {
      options.extra['__retry_count'] = retryCount + 1;
      await Future<void>.delayed(
        Duration(milliseconds: 400 * (retryCount + 1)),
      );
      try {
        final response = await _dio.fetch<dynamic>(options);
        handler.resolve(response);
        return;
      } on DioException catch (nextErr) {
        handler.next(nextErr);
        return;
      }
    }

    handler.next(err);
  }
}

class _HttpDiagnosticInterceptor extends Interceptor {
  _HttpDiagnosticInterceptor(this._history);

  final ListQueue<HttpLogRecord> _history;

  void _push(HttpLogRecord record) {
    if (_history.length >= 50) {
      _history.removeFirst();
    }
    _history.addLast(record);
  }

  @override
  void onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) {
    final started =
        response.requestOptions.extra['__start_ms'] as int? ??
        DateTime.now().millisecondsSinceEpoch;
    final duration = DateTime.now().millisecondsSinceEpoch - started;
    _push(
      HttpLogRecord(
        timestamp: DateTime.now(),
        method: response.requestOptions.method,
        path: response.requestOptions.path,
        statusCode: response.statusCode,
        durationMs: duration,
      ),
    );
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    final started =
        err.requestOptions.extra['__start_ms'] as int? ??
        DateTime.now().millisecondsSinceEpoch;
    final duration = DateTime.now().millisecondsSinceEpoch - started;
    _push(
      HttpLogRecord(
        timestamp: DateTime.now(),
        method: err.requestOptions.method,
        path: err.requestOptions.path,
        statusCode: err.response?.statusCode,
        durationMs: duration,
        error: err.message,
      ),
    );
    handler.next(err);
  }
}
