import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:citeva_app/core/license/license_service.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const sampleKey = 'AAAAABBBBBCCCCCDDDDDEEEEE';
  final sampleKeyWithPrefix = 'CITEVA-AAAAA-BBBBB-CCCCC-DDDDD-EEEEE';
  final sampleHash = sha256
      .convert(utf8.encode('citeva:v1:$sampleKey'))
      .toString();

  group('LicenseService', () {
    test('normaliza prefijo, guiones y minúsculas', () {
      expect(
        LicenseService.normalize(' citeva-aaaaa-bbbbb-ccccc-ddddd-eeeee '),
        sampleKey,
      );
      expect(
        LicenseService.normalize('AAAAA BBBBB CCCCC DDDDD EEEEE'),
        sampleKey,
      );
    });

    test('formatea la clave en grupos de 5', () {
      expect(LicenseService.format(sampleKey), sampleKeyWithPrefix);
      expect(LicenseService.format(sampleKeyWithPrefix), sampleKeyWithPrefix);
    });

    test('acepta una clave cuyo hash coincide', () {
      expect(
        LicenseService.isValidAgainst(sampleKeyWithPrefix, [sampleHash]),
        isTrue,
      );
      expect(
        LicenseService.isValidAgainst('  $sampleKey  ', [sampleHash]),
        isTrue,
      );
    });

    test('rechaza claves inválidas o con formato incorrecto', () {
      expect(LicenseService.isValidAgainst('', [sampleHash]), isFalse);
      expect(LicenseService.isValidAgainst(null, [sampleHash]), isFalse);
      expect(
        LicenseService.isValidAgainst('AAAAABBBBBCCCCCDDDDDEEEEF', [
          sampleHash,
        ]),
        isFalse,
      );
      expect(
        LicenseService.isValidAgainst('AAAAABBBBBCCCCC', [sampleHash]),
        isFalse,
      );
    });

    test('rechaza una clave no emitida contra la lista real', () {
      expect(LicenseService.isValid(sampleKeyWithPrefix), isFalse);
      expect(LicenseService.isValid(''), isFalse);
      expect(LicenseService.isValid(null), isFalse);
    });
  });
}
