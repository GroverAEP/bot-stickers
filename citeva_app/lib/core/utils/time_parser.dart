/// Utilidades para parsear y formatear tiempos en segundos (`5`, `15`, `mm:ss`, `hh:mm:ss`).
class TimeParser {
  TimeParser._();

  static final RegExp _numericPattern = RegExp(r'^\d+(?:\.\d+)?$');

  /// Convierte un texto (`5`, `15`, `1:30`, `01:02:03`) en segundos (`double?`).
  /// Retorna `null` si el formato es inválido o los segmentos exceden 59.
  static double? parseToSeconds(String raw) {
    final value = raw.trim();
    if (value.isEmpty) return null;

    if (!value.contains(':')) {
      if (!_numericPattern.hasMatch(value)) return null;
      final parsed = double.tryParse(value);
      if (parsed == null || parsed.isNaN || parsed.isInfinite || parsed < 0) {
        return null;
      }
      return parsed;
    }

    final parts = value.split(':');
    if (parts.length != 2 && parts.length != 3) return null;

    if (parts.length == 2) {
      final minutes = int.tryParse(parts[0]);
      final seconds = _parseSecondsPart(parts[1]);
      if (minutes == null || minutes < 0 || seconds == null || seconds >= 60) {
        return null;
      }
      return minutes * 60 + seconds;
    }

    final hours = int.tryParse(parts[0]);
    final minutes = int.tryParse(parts[1]);
    final seconds = _parseSecondsPart(parts[2]);
    if (hours == null ||
        hours < 0 ||
        minutes == null ||
        minutes < 0 ||
        minutes >= 60 ||
        seconds == null ||
        seconds >= 60) {
      return null;
    }
    return hours * 3600 + minutes * 60 + seconds;
  }

  static double? _parseSecondsPart(String part) {
    if (!_numericPattern.hasMatch(part)) return null;
    final value = double.tryParse(part);
    if (value == null || value < 0) return null;
    return value;
  }

  /// Formatea segundos como `mm:ss` o `hh:mm:ss`.
  static String formatSeconds(num totalSeconds) {
    final clamped = totalSeconds < 0 ? 0 : totalSeconds.floor();
    final hours = clamped ~/ 3600;
    final minutes = (clamped % 3600) ~/ 60;
    final seconds = clamped % 60;

    final mm = minutes.toString().padLeft(2, '0');
    final ss = seconds.toString().padLeft(2, '0');
    if (hours > 0) {
      final hh = hours.toString().padLeft(2, '0');
      return '$hh:$mm:$ss';
    }
    return '$mm:$ss';
  }

  /// Formatea uptime en texto legible (`2d 4h 15m` o `15m 20s`).
  static String formatUptime(int totalSeconds) {
    if (totalSeconds <= 0) return '0s';
    final days = totalSeconds ~/ 86400;
    final hours = (totalSeconds % 86400) ~/ 3600;
    final minutes = (totalSeconds % 3600) ~/ 60;
    final seconds = totalSeconds % 60;

    final parts = <String>[];
    if (days > 0) parts.add('${days}d');
    if (hours > 0) parts.add('${hours}h');
    if (minutes > 0) parts.add('${minutes}m');
    if (parts.isEmpty || (days == 0 && hours == 0)) {
      parts.add('${seconds}s');
    }
    return parts.join(' ');
  }
}
