import 'dart:convert';

import 'package:citeva_app/app.dart';
import 'package:citeva_app/core/license/license_service.dart';
import 'package:citeva_app/core/state/app_providers.dart';
import 'package:citeva_app/core/storage/app_storage.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _sampleKey = 'CITEVA-AAAAA-BBBBB-CCCCC-DDDDD-EEEEE';

class _TestAppStorage extends AppStorage {
  _TestAppStorage({required super.prefs});

  @override
  Future<String> getToken() async => 'test-token';

  @override
  Future<void> setToken(String token) async {}
}

Future<SharedPreferences> _pumpApp(WidgetTester tester) async {
  SharedPreferences.setMockInitialValues({
    'citeva_demo_mode': true,
    'citeva_configured': true,
    'citeva_onboarding_seen': true,
  });
  final prefs = await SharedPreferences.getInstance();
  final storage = _TestAppStorage(prefs: prefs);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [appStorageProvider.overrideWithValue(storage)],
      child: const CitevaApp(),
    ),
  );
  for (var i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 300));
  }
  return prefs;
}

void main() {
  final sampleHash = sha256
      .convert(utf8.encode('citeva:v1:AAAAABBBBBCCCCCDDDDDEEEEE'))
      .toString();

  setUp(() {
    LicenseService.debugValidHashes = [sampleHash];
  });

  tearDown(() {
    LicenseService.debugValidHashes = null;
  });

  testWidgets('Sin clave válida la app muestra la pantalla de activación', (
    tester,
  ) async {
    await _pumpApp(tester);

    expect(find.text('Acceso privado'), findsOneWidget);
    expect(find.text('Activa tu copia'), findsOneWidget);
    expect(find.text('Panel Citeva'), findsNothing);
  });

  testWidgets('Una clave válida activa la app y queda guardada', (
    tester,
  ) async {
    final prefs = await _pumpApp(tester);

    await tester.enterText(find.byType(TextField), _sampleKey);
    await tester.tap(find.text('Activar aplicación'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 300));
    }

    expect(prefs.getString('citeva_license_key'), _sampleKey);
    expect(find.text('Panel Citeva'), findsOneWidget);
  });

  testWidgets('Una clave inválida muestra error y no desbloquea la app', (
    tester,
  ) async {
    final prefs = await _pumpApp(tester);

    await tester.enterText(
      find.byType(TextField),
      'CITEVA-ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ',
    );
    await tester.tap(find.text('Activar aplicación'));
    for (var i = 0; i < 3; i++) {
      await tester.pump(const Duration(milliseconds: 300));
    }

    expect(find.textContaining('Clave inválida'), findsOneWidget);
    expect(find.text('Acceso privado'), findsOneWidget);
    expect(prefs.getString('citeva_license_key'), isNull);
  });
}
