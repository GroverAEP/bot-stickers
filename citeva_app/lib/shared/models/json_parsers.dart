Map<String, dynamic> asJsonMap(Object? raw) {
  if (raw is Map<String, dynamic>) return raw;
  if (raw is Map) {
    return raw.map((key, value) => MapEntry(key.toString(), value));
  }
  return const <String, dynamic>{};
}

List<Map<String, dynamic>> asJsonMapList(Object? raw) {
  if (raw is! List) return const [];
  return raw.map(asJsonMap).toList();
}

List<String> asStringList(Object? raw) {
  if (raw is! List) return const [];
  return raw.map((e) => e.toString()).toList();
}

String asString(Object? raw, [String fallback = '']) {
  if (raw == null) return fallback;
  return raw.toString();
}

int asInt(Object? raw, [int fallback = 0]) {
  if (raw is int) return raw;
  if (raw is num) return raw.toInt();
  if (raw is String) return int.tryParse(raw) ?? fallback;
  return fallback;
}

double asDouble(Object? raw, [double fallback = 0.0]) {
  if (raw is double) return raw;
  if (raw is num) return raw.toDouble();
  if (raw is String) return double.tryParse(raw) ?? fallback;
  return fallback;
}

bool asBool(Object? raw, [bool fallback = false]) {
  if (raw is bool) return raw;
  if (raw is num) return raw != 0;
  if (raw is String) {
    final lower = raw.trim().toLowerCase();
    if (lower == 'true' || lower == '1' || lower == 'si') return true;
    if (lower == 'false' || lower == '0' || lower == 'no') return false;
  }
  return fallback;
}

DateTime asDateTime(Object? raw, [DateTime? fallback]) {
  if (raw is DateTime) return raw;
  if (raw is int) {
    final millis = raw < 100000000000 ? raw * 1000 : raw;
    return DateTime.fromMillisecondsSinceEpoch(millis, isUtc: true).toLocal();
  }
  if (raw is num) {
    final v = raw.toInt();
    final millis = v < 100000000000 ? v * 1000 : v;
    return DateTime.fromMillisecondsSinceEpoch(millis, isUtc: true).toLocal();
  }
  if (raw is String && raw.trim().isNotEmpty) {
    final asNum = int.tryParse(raw.trim());
    if (asNum != null) {
      final millis = asNum < 100000000000 ? asNum * 1000 : asNum;
      return DateTime.fromMillisecondsSinceEpoch(millis, isUtc: true).toLocal();
    }
    return DateTime.tryParse(raw)?.toLocal() ?? fallback ?? DateTime.now();
  }
  return fallback ?? DateTime.now();
}
