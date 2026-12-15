import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'core/state/app_providers.dart';
import 'core/theme/app_theme.dart';
import 'features/access/access_screen.dart';
import 'features/auth/github_login_screen.dart';
import 'features/auth/splash_screen.dart';
import 'features/commands/commands_screen.dart';
import 'features/commands/execute_command_screen.dart';
import 'features/dashboard/dashboard_screen.dart';
import 'features/logs/diagnostics_screen.dart';
import 'features/logs/logs_screen.dart';
import 'features/results/results_screen.dart';
import 'features/settings/settings_screen.dart';
import 'features/termux/termux_control_screen.dart';
import 'shared/models/command_def.dart';
import 'shared/widgets/app_shell.dart';

final _rootNavigatorKey = GlobalKey<NavigatorState>(debugLabel: 'root');

final appRouterProvider = Provider<GoRouter>((ref) {
  return GoRouter(
    navigatorKey: _rootNavigatorKey,
    initialLocation: '/splash',
    routes: [
      GoRoute(
        path: '/splash',
        builder: (_, _) => const SplashScreen(),
      ),
      GoRoute(
        path: '/github-login',
        builder: (_, _) => const GitHubLoginScreen(),
      ),
      GoRoute(
        path: '/termux',
        builder: (_, _) => const TermuxControlScreen(),
      ),
      GoRoute(
        path: '/connect',
        builder: (_, _) => const TermuxControlScreen(),
      ),
      GoRoute(
        path: '/diagnostics',
        parentNavigatorKey: _rootNavigatorKey,
        builder: (_, _) => const DiagnosticsScreen(),
      ),
      GoRoute(
        path: '/commands/run',
        parentNavigatorKey: _rootNavigatorKey,
        builder: (_, state) {
          final extra = state.extra;
          CommandDef? cmd;
          String? rawInput;
          if (extra is Map) {
            final c = extra['command'];
            if (c is CommandDef) cmd = c;
            final r = extra['rawInput'];
            if (r is String) rawInput = r;
          }
          return ExecuteCommandScreen(
            initialCommand: cmd,
            initialRawInput: rawInput,
          );
        },
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) {
          return AppShell(navigationShell: navigationShell);
        },
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/dashboard',
                builder: (_, _) => const DashboardScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/commands',
                builder: (_, _) => const CommandsScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/results',
                builder: (_, _) => const ResultsScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/access',
                builder: (_, _) => const AccessScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/settings',
                builder: (_, _) => const SettingsScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/logs',
                builder: (_, _) => const LogsScreen(),
              ),
            ],
          ),
        ],
      ),
    ],
  );
});

class CitevaApp extends ConsumerWidget {
  const CitevaApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(appRouterProvider);
    final themeMode = ref.watch(themeModeProvider);
    final locale = ref.watch(localeProvider);

    return MaterialApp.router(
      title: 'Citeva Control',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      darkTheme: AppTheme.dark,
      themeMode: themeMode,
      locale: locale,
      supportedLocales: const [
        Locale('es'),
        Locale('en'),
      ],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      routerConfig: router,
    );
  }
}
