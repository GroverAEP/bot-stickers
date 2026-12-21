import 'dart:convert';

import 'package:crypto/crypto.dart';

/// Valida claves de acceso emitidas para Citeva.
///
/// En el código solo se guardan los hashes SHA-256 de las claves válidas, de
/// modo que el repositorio público no expone las claves reales. Cada clave se
/// entrega a una sola persona y puede revocarse eliminando su hash en una
/// nueva compilación.
class LicenseService {
  LicenseService._();

  static const String _salt = 'citeva:v1:';
  static const int _keyLength = 25;

  // Claves emitidas para la primera distribución (una por persona).
  static const List<String> _validHashes = [
    '0d7b8b2241b8002da6f5d6fac49a5afb153cc61c745a90ee8cdaf701970e63e2',
    '69963bf82270e5cb7739ff87a94018a7622776ae7574f9cc0e26f01cf1f2ccf4',
    '52bae0eca1f267f825c882a7b41a0cc6637c947c6aab593d4ee104affd7b5cd6',
  ];

  static final RegExp _nonAlnum = RegExp(r'[^A-Z0-9]');

  /// Quita prefijo, guiones y espacios; devuelve solo mayúsculas y números.
  static String normalize(String raw) {
    var value = raw.toUpperCase().replaceAll(_nonAlnum, '');
    if (value.startsWith('CITEVA')) {
      value = value.substring('CITEVA'.length);
    }
    return value;
  }

  /// Formato legible: CITEVA-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX.
  static String format(String raw) {
    final key = normalize(raw);
    if (key.isEmpty) return '';
    final groups = <String>[];
    for (var i = 0; i < key.length; i += 5) {
      groups.add(key.substring(i, i + 5 > key.length ? key.length : i + 5));
    }
    return 'CITEVA-${groups.join('-')}';
  }

  /// Solo para pruebas: permite usar hashes de prueba sin exponer claves.
  static List<String>? debugValidHashes;

  static bool isValid(String? raw) =>
      isValidAgainst(raw, debugValidHashes ?? _validHashes);

  /// Valida una clave contra una lista de hashes (útil para pruebas).
  static bool isValidAgainst(String? raw, List<String> validHashes) {
    if (raw == null) return false;
    final key = normalize(raw);
    if (key.length != _keyLength) return false;
    final hash = sha256.convert(utf8.encode('$_salt$key')).toString();
    return validHashes.contains(hash);
  }
}
