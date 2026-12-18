import 'package:equatable/equatable.dart';
import 'json_parsers.dart';

enum LogLevel {
  info,
  warn,
  error,
  debug,
  wait,
  process;

  static LogLevel fromRaw(String raw) {
    switch (raw.trim().toLowerCase()) {
      case 'wait':
      case 'queued':
      case 'pending':
        return LogLevel.wait;
      case 'process':
      case 'processing':
      case 'running':
        return LogLevel.process;
      case 'warn':
      case 'warning':
        return LogLevel.warn;
      case 'error':
      case 'err':
        return LogLevel.error;
      case 'debug':
        return LogLevel.debug;
      default:
        return LogLevel.info;
    }
  }

  String get tag => name.toUpperCase();
}

class LogEntry extends Equatable {
  const LogEntry({
    required this.id,
    required this.level,
    required this.message,
    required this.timestamp,
    this.source,
  });

  final String id;
  final LogLevel level;
  final String message;
  final DateTime timestamp;
  final String? source;

  factory LogEntry.fromJson(Map<String, dynamic> json) {
    final ts = asDateTime(json['ts'] ?? json['timestamp']);
    return LogEntry(
      id: asString(
        json['id'],
        '${ts.millisecondsSinceEpoch}_${json['message'].hashCode}',
      ),
      level: LogLevel.fromRaw(asString(json['level'], 'info')),
      message: asString(json['message']),
      timestamp: ts,
      source: json['source']?.toString(),
    );
  }

  String toExportLine() {
    final src = source != null ? '[$source] ' : '';
    return '${timestamp.toIso8601String()} [${level.tag}] $src$message';
  }

  @override
  List<Object?> get props => [id, level, message, timestamp, source];
}
