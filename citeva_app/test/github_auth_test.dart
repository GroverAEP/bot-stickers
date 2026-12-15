import 'package:citeva_app/core/auth/github_auth_service.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('GitHubAuthService.parseOwnerRepo', () {
    test('parses HTTPS git URLs and owner/repo slugs', () {
      expect(
        GitHubAuthService.parseOwnerRepo(
          'https://github.com/GroverAEP/bot-stickers.git',
        ),
        ('GroverAEP', 'bot-stickers'),
      );
      expect(
        GitHubAuthService.parseOwnerRepo(
          'https://github.com/GroverAEP/bot-stickers',
        ),
        ('GroverAEP', 'bot-stickers'),
      );
      expect(
        GitHubAuthService.parseOwnerRepo('GroverAEP/bot-stickers'),
        ('GroverAEP', 'bot-stickers'),
      );
    });

    test('rejects invalid repo inputs', () {
      expect(GitHubAuthService.parseOwnerRepo(''), isNull);
      expect(GitHubAuthService.parseOwnerRepo('only-owner'), isNull);
    });
  });
}
