import 'package:citeva_app/core/utils/time_parser.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('TimeParser.parseToSeconds', () {
    test('parses integer and decimal seconds', () {
      expect(TimeParser.parseToSeconds('0'), 0.0);
      expect(TimeParser.parseToSeconds('5'), 5.0);
      expect(TimeParser.parseToSeconds('15'), 15.0);
      expect(TimeParser.parseToSeconds('12.5'), 12.5);
      expect(TimeParser.parseToSeconds('  45  '), 45.0);
    });

    test('parses mm:ss formats', () {
      expect(TimeParser.parseToSeconds('0:05'), 5.0);
      expect(TimeParser.parseToSeconds('1:30'), 90.0);
      expect(TimeParser.parseToSeconds('02:00'), 120.0);
      expect(TimeParser.parseToSeconds('10:59.5'), 659.5);
    });

    test('parses hh:mm:ss formats', () {
      expect(TimeParser.parseToSeconds('00:01:30'), 90.0);
      expect(TimeParser.parseToSeconds('1:02:03'), 3723.0);
      expect(TimeParser.parseToSeconds('02:00:00'), 7200.0);
    });

    test('rejects invalid or out-of-range times', () {
      expect(TimeParser.parseToSeconds(''), isNull);
      expect(TimeParser.parseToSeconds('-5'), isNull);
      expect(TimeParser.parseToSeconds('abc'), isNull);
      expect(TimeParser.parseToSeconds('1:60'), isNull);
      expect(TimeParser.parseToSeconds('1:75'), isNull);
      expect(TimeParser.parseToSeconds('01:60:00'), isNull);
      expect(TimeParser.parseToSeconds('1:2:3:4'), isNull);
      expect(TimeParser.parseToSeconds('1:'), isNull);
    });
  });

  group('TimeParser formatting', () {
    test('formatSeconds formats mm:ss and hh:mm:ss', () {
      expect(TimeParser.formatSeconds(5), '00:05');
      expect(TimeParser.formatSeconds(90), '01:30');
      expect(TimeParser.formatSeconds(3723), '01:02:03');
    });

    test('formatUptime formats readable duration', () {
      expect(TimeParser.formatUptime(0), '0s');
      expect(TimeParser.formatUptime(45), '45s');
      expect(TimeParser.formatUptime(125), '2m 5s');
      expect(TimeParser.formatUptime(3660), '1h 1m');
      expect(TimeParser.formatUptime(90060), '1d 1h 1m');
    });
  });
}
