import 'package:citeva_app/core/utils/command_validators.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('CommandValidators.validateCortar', () {
    test('accepts valid start and end in seconds or mm:ss', () {
      expect(CommandValidators.validateCortar(['5']).isValid, isTrue);
      expect(CommandValidators.validateCortar(['5', '15']).isValid, isTrue);
      expect(CommandValidators.validateCortar(['1:30', '2:00']).isValid, isTrue);
      expect(
        CommandValidators.validateCortar(['00:00:10', '00:01:00']).isValid,
        isTrue,
      );
    });

    test('rejects missing args, invalid times or end <= start', () {
      expect(CommandValidators.validateCortar([]).isValid, isFalse);
      expect(CommandValidators.validateCortar(['abc']).isValid, isFalse);
      expect(CommandValidators.validateCortar(['15', '5']).isValid, isFalse);
      expect(CommandValidators.validateCortar(['10', '10']).isValid, isFalse);
      expect(
        CommandValidators.validateCortar(['1:70', '2:00']).isValid,
        isFalse,
      );
    });
  });

  group('CommandValidators.validateDividir', () {
    test('accepts integers between 2 and 10', () {
      expect(CommandValidators.validateDividir(['2']).isValid, isTrue);
      expect(CommandValidators.validateDividir(['10']).isValid, isTrue);
    });

    test('rejects outside range or non-integers', () {
      expect(CommandValidators.validateDividir([]).isValid, isFalse);
      expect(CommandValidators.validateDividir(['1']).isValid, isFalse);
      expect(CommandValidators.validateDividir(['11']).isValid, isFalse);
      expect(CommandValidators.validateDividir(['3.5']).isValid, isFalse);
    });
  });

  group('CommandValidators.validateGirar', () {
    test('accepts supported rotation/flip values', () {
      for (final opt in ['90', '180', '270', 'espejo', 'vertical', 'ESPEJO']) {
        expect(CommandValidators.validateGirar([opt]).isValid, isTrue);
      }
    });

    test('rejects unsupported values', () {
      expect(CommandValidators.validateGirar([]).isValid, isFalse);
      expect(CommandValidators.validateGirar(['45']).isValid, isFalse);
      expect(CommandValidators.validateGirar(['horizontal']).isValid, isFalse);
    });
  });

  group('CommandValidators.validateCv & validateAdub', () {
    test('cv validates 1.0 to 3.0', () {
      expect(CommandValidators.validateCv(['1.0']).isValid, isTrue);
      expect(CommandValidators.validateCv(['1.5']).isValid, isTrue);
      expect(CommandValidators.validateCv(['3']).isValid, isTrue);
      expect(CommandValidators.validateCv(['0.5']).isValid, isFalse);
      expect(CommandValidators.validateCv(['3.5']).isValid, isFalse);
    });

    test('adub validates single time or start-end range', () {
      expect(CommandValidators.validateAdub(['5']).isValid, isTrue);
      expect(CommandValidators.validateAdub(['5-15']).isValid, isTrue);
      expect(CommandValidators.validateAdub(['1:00-1:30']).isValid, isTrue);
      expect(CommandValidators.validateAdub(['15-5']).isValid, isFalse);
      expect(CommandValidators.validateAdub(['bad']).isValid, isFalse);
    });
  });

  group('CommandValidators.validatePackLinks & games & media', () {
    test('pack links accepts 1..15 valid urls and splits by dash', () {
      final links = CommandValidators.splitPackLinks(
        'https://youtu.be/aaa-https://tiktok.com/bbb',
      );
      expect(links, ['https://youtu.be/aaa', 'https://tiktok.com/bbb']);
      expect(CommandValidators.validatePackLinks(links).isValid, isTrue);

      expect(CommandValidators.validatePackLinks([]).isValid, isFalse);
      expect(
        CommandValidators.validatePackLinks(['not-a-url']).isValid,
        isFalse,
      );
      final sixteen = List.generate(16, (i) => 'https://example.com/$i');
      expect(CommandValidators.validatePackLinks(sixteen).isValid, isFalse);
    });

    test('games and aspect validators', () {
      expect(CommandValidators.validateDado(['5']).isValid, isTrue);
      expect(CommandValidators.validateDado(['11']).isValid, isFalse);
      expect(CommandValidators.validateMoneda(['cara']).isValid, isTrue);
      expect(CommandValidators.validateMoneda(['borde']).isValid, isFalse);
      expect(CommandValidators.validatePpt(['tijera']).isValid, isTrue);
      expect(CommandValidators.validatePpt(['fuego']).isValid, isFalse);
      expect(CommandValidators.validateAspectMode(['crop']).isValid, isTrue);
      expect(CommandValidators.validateAspectMode(['stretch']).isValid, isFalse);
    });

    test('unified validateCommand checks required media', () {
      final noMedia = CommandValidators.validateCommand(
        '.cortar',
        ['5', '15'],
        hasMedia: false,
      );
      expect(noMedia.isValid, isFalse);

      final withMedia = CommandValidators.validateCommand(
        '.cortar',
        ['5', '15'],
        hasMedia: true,
      );
      expect(withMedia.isValid, isTrue);

      expect(CommandValidators.validateCalidad([]).isValid, isTrue);
      expect(CommandValidators.validateCalidad(['suave']).isValid, isTrue);
      expect(CommandValidators.validateCalidad(['fuerte']).isValid, isTrue);
      expect(CommandValidators.validateCalidad(['ultra']).isValid, isFalse);

      expect(CommandValidators.validateAuto(['on', 'voz']).isValid, isTrue);
      expect(CommandValidators.validateAuto(['modo']).isValid, isFalse);
      expect(CommandValidators.validateAuto(['bad']).isValid, isFalse);
    });
  });
}
