import 'package:citeva_app/app.dart';
import 'package:citeva_app/core/state/app_providers.dart';
import 'package:citeva_app/core/storage/app_storage.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _TestAppStorage extends AppStorage {
  _TestAppStorage({required super.prefs});

  String _token = 'test-token';
  String _ghToken = '';

  @override
  Future<String> getToken() async => _token;

  @override
  Future<void> setToken(String token) async {
    _token = token;
  }

  @override
  bool hasValidLicense() => true;

  @override
  Future<String> getGitHubToken() async => _ghToken;

  @override
  Future<void> setGitHubToken(String token) async {
    _ghToken = token;
  }
}

void main() {
  testWidgets('App routes to Termux start screen when bot is not running', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({
      'citeva_demo_mode': false,
      'citeva_configured': false,
      'citeva_termux_folder': 'bot-stickers',
    });
    final prefs = await SharedPreferences.getInstance();
    final storage = _TestAppStorage(prefs: prefs);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [appStorageProvider.overrideWithValue(storage)],
        child: const CitevaApp(),
      ),
    );

    await tester.pump(const Duration(milliseconds: 500));
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.text('Inicio y Motor Termux'), findsOneWidget);
    expect(
      find.text('Primera vez: Instalar base para medios y arrancar'),
      findsOneWidget,
    );
  });

  testWidgets('App boots into Demo Dashboard when demo mode is enabled', (
    tester,
  ) async {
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

    // Espera el timer de Splash + carga mock de Dashboard
    await tester.pump(const Duration(milliseconds: 450));
    await tester.pump(const Duration(milliseconds: 450));
    await tester.pump(const Duration(milliseconds: 450));

    expect(find.text('Panel Citeva'), findsOneWidget);
    expect(find.text('+51928250746'), findsOneWidget);
    expect(find.byType(NavigationBar), findsOneWidget);

    // Navega a la pestaña de Comandos
    await tester.tap(
      find.descendant(
        of: find.byType(NavigationBar),
        matching: find.text('Comandos'),
      ),
    );
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Consola y Comandos'), findsOneWidget);
  });
}
