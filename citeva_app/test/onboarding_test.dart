import 'package:citeva_app/app.dart';
import 'package:citeva_app/core/state/app_providers.dart';
import 'package:citeva_app/core/storage/app_storage.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _TestAppStorage extends AppStorage {
  _TestAppStorage({required super.prefs});

  @override
  Future<String> getToken() async => 'test-token';

  @override
  Future<void> setToken(String token) async {}

  @override
  bool hasValidLicense() => true;
}

Future<SharedPreferences> _bootDemo(
  WidgetTester tester, {
  required bool onboardingSeen,
}) async {
  SharedPreferences.setMockInitialValues({
    'citeva_demo_mode': true,
    'citeva_configured': true,
    'citeva_onboarding_seen': onboardingSeen,
  });
  final prefs = await SharedPreferences.getInstance();
  final storage = _TestAppStorage(prefs: prefs);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [appStorageProvider.overrideWithValue(storage)],
      child: const CitevaApp(),
    ),
  );
  for (var i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 300));
  }
  return prefs;
}

Future<void> _pumpShort(WidgetTester tester) async {
  for (var i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 250));
  }
}

void main() {
  testWidgets('El tutorial aparece solo la primera vez y se puede omitir', (
    tester,
  ) async {
    final prefs = await _bootDemo(tester, onboardingSeen: false);

    expect(find.text('Guía rápida'), findsOneWidget);
    expect(find.text('Bienvenido a Citeva Control'), findsOneWidget);

    await tester.tap(find.text('Siguiente'));
    await _pumpShort(tester);
    expect(find.text('Tu bot de un vistazo, apenas entres.'), findsOneWidget);

    await tester.tap(find.text('Omitir'));
    await _pumpShort(tester);

    expect(find.text('Bienvenido a Citeva Control'), findsNothing);
    expect(prefs.getBool('citeva_onboarding_seen'), isTrue);
  });

  testWidgets('El tutorial se puede volver a abrir desde Ajustes', (
    tester,
  ) async {
    await _bootDemo(tester, onboardingSeen: true);

    expect(find.text('Bienvenido a Citeva Control'), findsNothing);

    await tester.tap(
      find.descendant(
        of: find.byType(NavigationBar),
        matching: find.text('Ajustes'),
      ),
    );
    await _pumpShort(tester);

    expect(find.text('Ver tutorial'), findsOneWidget);
    await tester.tap(find.text('Ver tutorial'));
    await _pumpShort(tester);

    expect(find.text('Bienvenido a Citeva Control'), findsOneWidget);

    await tester.tap(find.text('Omitir'));
    await _pumpShort(tester);
    expect(find.text('Bienvenido a Citeva Control'), findsNothing);

    // Deja completar el chequeo de salud periódico del panel.
    await tester.pump(const Duration(milliseconds: 400));
  });
}
