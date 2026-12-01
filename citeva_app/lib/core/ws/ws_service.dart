import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'package:web_socket_channel/web_socket_channel.dart';
import '../api/api_endpoints.dart';

enum WsConnectionState {
  disconnected,
  connecting,
  connected,
  reconnecting,
}

class WsEvent {
  const WsEvent({
    required this.type,
    required this.data,
  });

  final String type;
  final Map<String, dynamic> data;

  factory WsEvent.fromJson(Map<String, dynamic> json) {
    final rawData = json['data'];
    return WsEvent(
      type: (json['type'] ?? '').toString(),
      data: rawData is Map<String, dynamic>
          ? rawData
          : rawData is Map
              ? Map<String, dynamic>.from(rawData)
              : const <String, dynamic>{},
    );
  }
}

class WebSocketService {
  WebSocketService();

  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _subscription;
  Timer? _reconnectTimer;

  final StreamController<WsConnectionState> _stateController =
      StreamController<WsConnectionState>.broadcast();
  final StreamController<WsEvent> _eventController =
      StreamController<WsEvent>.broadcast();

  WsConnectionState _currentState = WsConnectionState.disconnected;
  int _attempt = 0;
  bool _shouldStayConnected = false;
  String? _baseUrl;
  String? _token;

  WsConnectionState get currentState => _currentState;
  Stream<WsConnectionState> get stateStream => _stateController.stream;
  Stream<WsEvent> get eventStream => _eventController.stream;

  Future<void> connect({
    required String baseUrl,
    required String token,
  }) async {
    _baseUrl = baseUrl;
    _token = token;
    _shouldStayConnected = true;
    _attempt = 0;
    await _openConnection();
  }

  Future<void> disconnect() async {
    _shouldStayConnected = false;
    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    await _cleanupSocket();
    _emitState(WsConnectionState.disconnected);
  }

  Future<void> _openConnection() async {
    final baseUrl = _baseUrl;
    if (!_shouldStayConnected || baseUrl == null || baseUrl.isEmpty) return;

    await _cleanupSocket();
    _emitState(
      _attempt == 0
          ? WsConnectionState.connecting
          : WsConnectionState.reconnecting,
    );

    try {
      final uri = _buildWsUri(baseUrl, _token ?? '');
      final channel = WebSocketChannel.connect(uri);
      _channel = channel;

      await channel.ready;
      if (!_shouldStayConnected) {
        await channel.sink.close();
        return;
      }

      _attempt = 0;
      _emitState(WsConnectionState.connected);

      // Suscripción estándar definida en el contrato
      sendJson({
        'type': 'subscribe',
        'topics': ['status', 'qr', 'logs', 'metrics', 'command.result'],
      });

      _subscription = channel.stream.listen(
        _handleIncoming,
        onError: (_) => _scheduleReconnect(),
        onDone: _scheduleReconnect,
        cancelOnError: true,
      );
    } catch (_) {
      _scheduleReconnect();
    }
  }

  void _handleIncoming(dynamic raw) {
    if (raw is! String) return;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return;
      final map = Map<String, dynamic>.from(decoded);
      final type = (map['type'] ?? '').toString();

      if (type == 'ping') {
        sendJson({'type': 'pong'});
        return;
      }

      _eventController.add(WsEvent.fromJson(map));
    } catch (_) {
      // Ignora tramas JSON malformadas sin romper la sesión WS.
    }
  }

  void sendJson(Map<String, dynamic> payload) {
    try {
      _channel?.sink.add(jsonEncode(payload));
    } catch (_) {
      // Si el canal cayó, _scheduleReconnect se encargará de reconectar.
    }
  }

  void _scheduleReconnect() {
    if (!_shouldStayConnected) return;
    _cleanupSocket();
    _emitState(WsConnectionState.reconnecting);

    _reconnectTimer?.cancel();
    final backoffSeconds = min(30, pow(2, _attempt).toInt());
    _attempt = min(_attempt + 1, 5);
    _reconnectTimer = Timer(Duration(seconds: backoffSeconds), _openConnection);
  }

  Future<void> _cleanupSocket() async {
    await _subscription?.cancel();
    _subscription = null;
    try {
      await _channel?.sink.close();
    } catch (_) {}
    _channel = null;
  }

  Uri _buildWsUri(String httpBaseUrl, String token) {
    final parsed = Uri.parse(httpBaseUrl);
    final scheme = parsed.scheme == 'https' ? 'wss' : 'ws';
    final query = <String, String>{
      ...parsed.queryParameters,
      if (token.isNotEmpty) 'token': token,
    };
    final basePath = parsed.path.endsWith('/')
        ? parsed.path.substring(0, parsed.path.length - 1)
        : parsed.path;
    return parsed.replace(
      scheme: scheme,
      path: '$basePath${ApiEndpoints.ws}',
      queryParameters: query.isEmpty ? null : query,
    );
  }

  void _emitState(WsConnectionState state) {
    _currentState = state;
    if (!_stateController.isClosed) {
      _stateController.add(state);
    }
  }

  Future<void> dispose() async {
    await disconnect();
    await _stateController.close();
    await _eventController.close();
  }
}
