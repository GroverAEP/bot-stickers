import 'package:flutter/material.dart';

/// Estructura de localización preparada para i18n (español por defecto).
class AppStrings {
  const AppStrings(this.locale);

  final Locale locale;

  bool get isEnglish => locale.languageCode == 'en';

  String get appName => 'Citeva Control';
  String get subtitle => isEnglish
      ? 'WhatsApp Bot Remote Panel'
      : 'Panel de control remoto de WhatsApp';

  String get navDashboard => isEnglish ? 'Dashboard' : 'Panel';
  String get navCommands => isEnglish ? 'Commands' : 'Comandos';
  String get navResults => isEnglish ? 'Results' : 'Resultados';
  String get navAccess => isEnglish ? 'Access' : 'Accesos';
  String get navSettings => isEnglish ? 'Settings' : 'Ajustes';
  String get navLogs => 'Logs';

  String get reconnectingWs => isEnglish
      ? 'WebSocket disconnected. Reconnecting automatically...'
      : 'WebSocket desconectado. Reconectando automáticamente...';
  String get demoBanner => isEnglish
      ? 'Demo mode active (local mock data without backend)'
      : 'Modo demo activo (datos simulados sin backend)';

  String get retry => isEnglish ? 'Retry' : 'Reintentar';
  String get cancel => isEnglish ? 'Cancel' : 'Cancelar';
  String get confirm => isEnglish ? 'Confirm' : 'Confirmar';
  String get save => isEnglish ? 'Save' : 'Guardar';
  String get close => isEnglish ? 'Close' : 'Cerrar';
}
