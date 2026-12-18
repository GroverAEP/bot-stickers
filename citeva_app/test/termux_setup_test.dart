import 'package:citeva_app/core/storage/app_storage.dart';
import 'package:citeva_app/core/termux/termux_service.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('validateTermuxFolder acepta nombres seguros y rechaza rutas', () {
    expect(AppStorage.validateTermuxFolder('bot-stickers'), isNull);
    expect(AppStorage.validateTermuxFolder('mi_bot.v2'), isNull);
    expect(AppStorage.validateTermuxFolder(''), isNotNull);
    expect(AppStorage.validateTermuxFolder('../otro'), isNotNull);
    expect(AppStorage.validateTermuxFolder('carpeta con espacios'), isNotNull);
  });

  test('isPublicDefaultRepo reconoce el repo público por defecto', () {
    expect(
      TermuxService.isPublicDefaultRepo(
        'https://github.com/GroverAEP/bot-stickers.git',
      ),
      isTrue,
    );
    expect(
      TermuxService.isPublicDefaultRepo(
        'https://github.com/GroverAEP/bot-stickers',
      ),
      isTrue,
    );
    expect(
      TermuxService.isPublicDefaultRepo(
        'https://github.com/usuario/repo-privado.git',
      ),
      isFalse,
    );
  });
}
