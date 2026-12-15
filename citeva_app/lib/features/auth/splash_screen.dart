import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/api/api_endpoints.dart';
import '../../core/state/app_providers.dart';

class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});

  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _bootstrap());
  }

  Future<void> _bootstrap() async {
    await ref.read(authConfigProvider.notifier).loadStoredToken();
    final auth = ref.read(authConfigProvider);

    if (auth.demoMode) {
      await Future<void>.delayed(const Duration(milliseconds: 250));
      if (!mounted) return;
      context.go('/dashboard');
      return;
    }

    // 1. Verificar sesión de GitHub antes de permitir acceso y arranque.
    final ghUser = ref.read(githubSessionProvider);
    final ghToken = await ref.read(appStorageProvider).getGitHubToken();
    if (!mounted) return;

    if (ghUser == null || ghToken.isEmpty) {
      context.go('/github-login');
      return;
    }

    // 2. Comprobar si el bot local en la carpeta del git pull ya está activo.
    final localAlive = await _checkLocalBot();
    if (!mounted) return;
    if (localAlive) {
      await ref.read(authConfigProvider.notifier).saveConnection(
            baseUrl: 'http://127.0.0.1:3000',
            token: '',
            demoMode: false,
          );
      if (!mounted) return;
      context.go('/dashboard');
    } else {
      context.go('/termux');
    }
  }

  Future<bool> _checkLocalBot() async {
    try {
      final dio = Dio(
        BaseOptions(
          baseUrl: 'http://127.0.0.1:3000',
          connectTimeout: const Duration(milliseconds: 1200),
          receiveTimeout: const Duration(milliseconds: 1200),
        ),
      );
      final res = await dio.get<dynamic>(ApiEndpoints.health);
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 76,
              height: 76,
              decoration: BoxDecoration(
                color: theme.colorScheme.primaryContainer,
                borderRadius: BorderRadius.circular(22),
              ),
              child: Icon(
                Icons.auto_awesome_rounded,
                size: 40,
                color: theme.colorScheme.primary,
              ),
            ),
            const SizedBox(height: 18),
            Text(
              'Citeva Control',
              style: theme.textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              'Verificando cuenta GitHub y servidores...',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 22),
            const SizedBox(
              width: 28,
              height: 28,
              child: CircularProgressIndicator(strokeWidth: 2.5),
            ),
          ],
        ),
      ),
    );
  }
}
