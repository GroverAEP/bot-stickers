import 'package:equatable/equatable.dart';
import 'json_parsers.dart';

class HealthInfo extends Equatable {
  const HealthInfo({
    required this.ok,
    required this.version,
    required this.uptimeSeconds,
    required this.prefix,
    required this.number,
    required this.activeCommands,
  });

  final bool ok;
  final String version;
  final int uptimeSeconds;
  final String prefix;
  final String number;
  final int activeCommands;

  factory HealthInfo.fromJson(Map<String, dynamic> json) {
    return HealthInfo(
      ok: asBool(json['ok'], true),
      version: asString(json['version'], '1.0.0'),
      uptimeSeconds: asInt(json['uptime'] ?? json['uptimeSeconds']),
      prefix: asString(json['prefix'] ?? json['prefijo'], '.'),
      number: asString(json['number'] ?? json['numero']),
      activeCommands: asInt(json['activeCommands'] ?? json['commandsCount'], 37),
    );
  }

  Map<String, dynamic> toJson() => {
        'ok': ok,
        'version': version,
        'uptime': uptimeSeconds,
        'prefix': prefix,
        'number': number,
        'activeCommands': activeCommands,
      };

  @override
  List<Object?> get props => [
        ok,
        version,
        uptimeSeconds,
        prefix,
        number,
        activeCommands,
      ];
}
