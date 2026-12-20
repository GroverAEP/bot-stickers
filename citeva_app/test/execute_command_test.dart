import 'package:citeva_app/core/api/bot_repository.dart';
import 'package:citeva_app/core/api/default_commands_catalog.dart';
import 'package:citeva_app/core/api/mock_bot_repository.dart';
import 'package:citeva_app/core/state/app_providers.dart';
import 'package:citeva_app/core/storage/app_storage.dart';
import 'package:citeva_app/features/commands/command_result_dialog.dart';
import 'package:citeva_app/features/commands/execute_command_screen.dart';
import 'package:citeva_app/features/logs/logs_screen.dart';
import 'package:citeva_app/shared/models/command_result.dart';
import 'package:citeva_app/shared/models/log_entry.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _CancelTestRepository extends MockBotRepository {
  _CancelTestRepository(this._active);

  final List<CommandResult> _active;
  String? cancelledId;

  @override
  Future<List<CommandResult>> getResults() async => List.of(_active);

  @override
  Future<List<LogEntry>> getLogs({LogLevel? level, int? since}) async =>
      const [];

  @override
  Future<void> cancelCommand(String id) async {
    cancelledId = id;
    final idx = _active.indexWhere((r) => r.id == id);
    if (idx >= 0) {
      _active[idx] = _active[idx].copyWith(
        status: CommandRunStatus.error,
        message: 'Comando cancelado por el usuario.',
      );
    }
  }
}

Future<ProviderContainer> _pumpWithRepo(
  WidgetTester tester, {
  required Widget home,
  BotRepository? repository,
}) async {
  SharedPreferences.setMockInitialValues({
    'citeva_demo_mode': true,
    'citeva_configured': true,
    'citeva_onboarding_seen': true,
  });
  final prefs = await SharedPreferences.getInstance();
  final storage = AppStorage(prefs: prefs);
  final repo = repository ?? MockBotRepository();

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        appStorageProvider.overrideWithValue(storage),
        botRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp(home: home),
    ),
  );
  for (var i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
  return ProviderScope.containerOf(tester.element(find.byType(MaterialApp)));
}

void main() {
  testWidgets(
    'Chat destino oculta los grupos hasta buscar y tras seleccionar',
    (tester) async {
      await _pumpWithRepo(
        tester,
        home: ExecuteCommandScreen(
          initialCommand: kDefaultCitevaCommands.first,
        ),
      );

      expect(find.text('Grupo Citeva Stickers'), findsNothing);
      expect(find.text('Edición y Clips'), findsNothing);
      expect(find.byType(ListTile), findsNothing);

      final search = find.byKey(const Key('execute_chat_search'));
      expect(search, findsOneWidget);

      await tester.enterText(search, 'citeva');
      await tester.pump(const Duration(milliseconds: 200));

      expect(find.text('Grupo Citeva Stickers'), findsOneWidget);
      expect(find.text('Edición y Clips'), findsNothing);

      await tester.tap(find.text('Grupo Citeva Stickers'));
      await tester.pump(const Duration(milliseconds: 200));

      expect(find.byType(ListTile), findsNothing);
      expect(find.text('Grupo seleccionado'), findsOneWidget);
      expect(find.text('Grupo Citeva Stickers'), findsOneWidget);
      final field = tester.widget<TextField>(search);
      expect(field.controller?.text, isEmpty);
    },
  );

  testWidgets('El diálogo de resultado muestra mensaje y archivos', (
    tester,
  ) async {
    final result = CommandResult(
      id: 'run_test',
      command: 'dado',
      chat: '123@g.us',
      status: CommandRunStatus.success,
      createdAt: DateTime(2026, 1, 1),
      message: '🎲 Tirada de dado: 6',
      media: [
        ResultMedia(
          type: ResultMediaType.sticker,
          url: 'mock://sticker_citeva.png',
          filename: 'dado.webp',
        ),
      ],
    );
    await _pumpWithRepo(
      tester,
      home: Scaffold(
        body: Builder(
          builder: (context) => TextButton(
            onPressed: () => showCommandResultDialog(
              context,
              result: result,
              chatName: 'Grupo Citeva Stickers',
              prefix: '.',
            ),
            child: const Text('Ver resultado'),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Ver resultado'));
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.text('Resultado del comando'), findsOneWidget);
    expect(find.text('🎲 Tirada de dado: 6'), findsOneWidget);
    expect(find.text('Archivos generados (1)'), findsOneWidget);
    expect(find.text('dado.webp'), findsOneWidget);
  });

  testWidgets('Logs permite cancelar una petición en curso', (tester) async {
    final repo = _CancelTestRepository([
      CommandResult(
        id: 'run_activo',
        command: 'fish',
        chat: '1234567890-123456@g.us',
        status: CommandRunStatus.running,
        createdAt: DateTime.now(),
        message: 'En proceso...',
      ),
    ]);
    await _pumpWithRepo(tester, home: const LogsScreen(), repository: repo);

    expect(find.text('Peticiones en curso (1)'), findsOneWidget);
    expect(find.text('.fish'), findsOneWidget);

    await tester.tap(find.byTooltip('Cancelar petición'));
    await tester.pump(const Duration(milliseconds: 250));
    expect(find.text('Cancelar ejecución'), findsOneWidget);

    await tester.tap(find.text('Cancelar petición'));
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }

    expect(repo.cancelledId, 'run_activo');
    expect(find.text('Peticiones en curso (1)'), findsNothing);
  });
}
