import 'dart:io';

/// Detecta el sistema donde corre la app y, en Linux, su distribución.
class PlatformInfo {
  static bool get isAndroid => Platform.isAndroid;
  static bool get isLinux => Platform.isLinux;
  static bool get isWindows => Platform.isWindows;
  static bool get isMacOS => Platform.isMacOS;

  /// Android usa Termux; Linux, Windows y macOS ejecutan el bot directamente.
  static bool get isDesktop => isLinux || isWindows || isMacOS;

  static String get osName {
    if (isAndroid) return 'Android';
    if (isLinux) return 'Linux';
    if (isWindows) return 'Windows';
    if (isMacOS) return 'macOS';
    return Platform.operatingSystem;
  }

  static Future<String> label() async {
    if (isLinux) {
      final distro = await _linuxDistro();
      return distro.isEmpty ? 'Linux' : 'Linux ($distro)';
    }
    return osName;
  }

  static Future<bool> isCachyOs() async {
    if (!isLinux) return false;
    return (await _linuxDistro()).toLowerCase().contains('cachy');
  }

  static Future<String> _linuxDistro() async {
    try {
      final file = File('/etc/os-release');
      if (!await file.exists()) return '';
      final lines = await file.readAsLines();
      String? pretty;
      String? name;
      for (final line in lines) {
        if (line.startsWith('PRETTY_NAME=')) {
          pretty = line.substring('PRETTY_NAME='.length);
        } else if (line.startsWith('NAME=')) {
          name = line.substring('NAME='.length);
        }
      }
      return (pretty ?? name ?? '')
          .replaceAll('"', '')
          .replaceAll("'", '')
          .trim();
    } catch (_) {
      return '';
    }
  }
}
