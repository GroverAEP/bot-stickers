import 'package:equatable/equatable.dart';
import 'json_parsers.dart';

enum WhatsAppConnectionState {
  connected,
  disconnected,
  awaitingQr,
  error;

  static WhatsAppConnectionState fromRaw(Object? raw, {bool? connectedFlag}) {
    final text = asString(raw).trim().toLowerCase();
    if (text == 'connected' || text == 'conectado' || text == 'open') {
      return WhatsAppConnectionState.connected;
    }
    if (text == 'qr' ||
        text == 'awaiting_qr' ||
        text == 'waiting_qr' ||
        text == 'esperando_qr') {
      return WhatsAppConnectionState.awaitingQr;
    }
    if (text == 'error' || text == 'failed') {
      return WhatsAppConnectionState.error;
    }
    if (text == 'disconnected' || text == 'desconectado' || text == 'closed') {
      return WhatsAppConnectionState.disconnected;
    }
    if (connectedFlag == true) return WhatsAppConnectionState.connected;
    if (connectedFlag == false) return WhatsAppConnectionState.disconnected;
    return WhatsAppConnectionState.disconnected;
  }

  String get labelEs {
    switch (this) {
      case WhatsAppConnectionState.connected:
        return 'Conectado';
      case WhatsAppConnectionState.disconnected:
        return 'Desconectado';
      case WhatsAppConnectionState.awaitingQr:
        return 'Esperando QR';
      case WhatsAppConnectionState.error:
        return 'Error';
    }
  }
}

class HourlyActivityPoint extends Equatable {
  const HourlyActivityPoint({
    required this.hourLabel,
    required this.messages,
    required this.commands,
  });

  final String hourLabel;
  final int messages;
  final int commands;

  factory HourlyActivityPoint.fromJson(Map<String, dynamic> json) {
    return HourlyActivityPoint(
      hourLabel: asString(json['hour'] ?? json['label'], '00:00'),
      messages: asInt(json['messages']),
      commands: asInt(json['commands']),
    );
  }

  @override
  List<Object?> get props => [hourLabel, messages, commands];
}

class ExternalServiceInfo extends Equatable {
  const ExternalServiceInfo({
    required this.name,
    required this.available,
    this.detail,
  });

  final String name;
  final bool available;
  final String? detail;

  factory ExternalServiceInfo.fromJson(Map<String, dynamic> json) {
    return ExternalServiceInfo(
      name: asString(json['name']),
      available: asBool(json['available'] ?? json['ok']),
      detail: json['detail']?.toString(),
    );
  }

  @override
  List<Object?> get props => [name, available, detail];
}

class BotStatus extends Equatable {
  const BotStatus({
    required this.connectionState,
    required this.number,
    required this.uptimeSeconds,
    required this.version,
    required this.prefix,
    required this.activeCommands,
    required this.messagesProcessed,
    required this.commandsExecuted,
    required this.stickersGenerated,
    required this.recentErrors,
    required this.cpuPercent,
    required this.ramMb,
    required this.diskUsedPercent,
    required this.diskFreeGb,
    required this.sessionActive,
    required this.hourlyActivity,
    required this.services,
    this.qrData,
    this.pairingCode,
    this.errorMessage,
  });

  final WhatsAppConnectionState connectionState;
  final String number;
  final int uptimeSeconds;
  final String version;
  final String prefix;
  final int activeCommands;
  final int messagesProcessed;
  final int commandsExecuted;
  final int stickersGenerated;
  final int recentErrors;
  final double cpuPercent;
  final double ramMb;
  final double diskUsedPercent;
  final double diskFreeGb;
  final bool sessionActive;
  final List<HourlyActivityPoint> hourlyActivity;
  final List<ExternalServiceInfo> services;
  final String? qrData;
  final String? pairingCode;
  final String? errorMessage;

  bool get isConnected => connectionState == WhatsAppConnectionState.connected;

  BotStatus copyWith({
    WhatsAppConnectionState? connectionState,
    String? number,
    int? uptimeSeconds,
    String? version,
    String? prefix,
    int? activeCommands,
    int? messagesProcessed,
    int? commandsExecuted,
    int? stickersGenerated,
    int? recentErrors,
    double? cpuPercent,
    double? ramMb,
    double? diskUsedPercent,
    double? diskFreeGb,
    bool? sessionActive,
    List<HourlyActivityPoint>? hourlyActivity,
    List<ExternalServiceInfo>? services,
    String? qrData,
    bool clearQr = false,
    String? pairingCode,
    bool clearPairingCode = false,
    String? errorMessage,
  }) {
    return BotStatus(
      connectionState: connectionState ?? this.connectionState,
      number: number ?? this.number,
      uptimeSeconds: uptimeSeconds ?? this.uptimeSeconds,
      version: version ?? this.version,
      prefix: prefix ?? this.prefix,
      activeCommands: activeCommands ?? this.activeCommands,
      messagesProcessed: messagesProcessed ?? this.messagesProcessed,
      commandsExecuted: commandsExecuted ?? this.commandsExecuted,
      stickersGenerated: stickersGenerated ?? this.stickersGenerated,
      recentErrors: recentErrors ?? this.recentErrors,
      cpuPercent: cpuPercent ?? this.cpuPercent,
      ramMb: ramMb ?? this.ramMb,
      diskUsedPercent: diskUsedPercent ?? this.diskUsedPercent,
      diskFreeGb: diskFreeGb ?? this.diskFreeGb,
      sessionActive: sessionActive ?? this.sessionActive,
      hourlyActivity: hourlyActivity ?? this.hourlyActivity,
      services: services ?? this.services,
      qrData: clearQr ? null : (qrData ?? this.qrData),
      pairingCode:
          clearPairingCode ? null : (pairingCode ?? this.pairingCode),
      errorMessage: errorMessage ?? this.errorMessage,
    );
  }

  factory BotStatus.fromJson(Map<String, dynamic> json) {
    final metrics = asJsonMap(json['metrics']);
    final disk = asJsonMap(json['disk']);
    final rawServices = json['services'];
    final services = <ExternalServiceInfo>[];

    if (rawServices is List) {
      for (final item in rawServices) {
        services.add(ExternalServiceInfo.fromJson(asJsonMap(item)));
      }
    } else if (rawServices is Map) {
      rawServices.forEach((key, value) {
        if (value is Map) {
          final map = asJsonMap(value);
          services.add(
            ExternalServiceInfo(
              name: key.toString(),
              available: asBool(map['available'] ?? map['ok']),
              detail: map['detail']?.toString(),
            ),
          );
        } else {
          services.add(
            ExternalServiceInfo(
              name: key.toString(),
              available: asBool(value),
            ),
          );
        }
      });
    }

    final connectedFlag = json.containsKey('connected')
        ? asBool(json['connected'])
        : null;

    return BotStatus(
      connectionState: WhatsAppConnectionState.fromRaw(
        json['state'] ?? json['status'],
        connectedFlag: connectedFlag,
      ),
      number: asString(json['number'] ?? json['numero']),
      uptimeSeconds: asInt(json['uptime'] ?? json['uptimeSeconds']),
      version: asString(json['version'], '1.0.0'),
      prefix: asString(json['prefix'] ?? json['prefijo'], '.'),
      activeCommands: asInt(json['activeCommands'], 37),
      messagesProcessed: asInt(
        metrics['messages'] ?? json['messagesProcessed'],
      ),
      commandsExecuted: asInt(
        metrics['commands'] ?? json['commandsExecuted'],
      ),
      stickersGenerated: asInt(
        metrics['stickers'] ?? json['stickersGenerated'],
      ),
      recentErrors: asInt(metrics['errors'] ?? json['recentErrors']),
      cpuPercent: asDouble(metrics['cpu'] ?? json['cpuPercent']),
      ramMb: asDouble(metrics['ram'] ?? json['ramMb']),
      diskUsedPercent: asDouble(
        disk['usedPercent'] ?? metrics['diskUsedPercent'],
      ),
      diskFreeGb: asDouble(disk['freeGb'] ?? metrics['diskFreeGb']),
      sessionActive: asBool(
        json['sessionActive'],
        connectedFlag ?? false,
      ),
      hourlyActivity: asJsonMapList(json['hourlyActivity'])
          .map(HourlyActivityPoint.fromJson)
          .toList(),
      services: services,
      qrData: json['qr']?.toString(),
      pairingCode: json['pairingCode']?.toString(),
      errorMessage: json['error']?.toString(),
    );
  }

  @override
  List<Object?> get props => [
        connectionState,
        number,
        uptimeSeconds,
        version,
        prefix,
        activeCommands,
        messagesProcessed,
        commandsExecuted,
        stickersGenerated,
        recentErrors,
        cpuPercent,
        ramMb,
        diskUsedPercent,
        diskFreeGb,
        sessionActive,
        hourlyActivity,
        services,
        qrData,
        pairingCode,
        errorMessage,
      ];
}
