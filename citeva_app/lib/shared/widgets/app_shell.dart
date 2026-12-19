import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/state/app_providers.dart';
import '../../core/ws/ws_service.dart';

class AppShell extends ConsumerStatefulWidget {
  const AppShell({
    super.key,
    required this.navigationShell,
  });

  final StatefulNavigationShell navigationShell;

  @override
  ConsumerState<AppShell> createState() => _AppShellState();
}

class _AppShellState extends ConsumerState<AppShell> {
  Timer? _serverCheckTimer;
  bool _redirectingHome = false;

  @override
  void dispose() {
    _serverCheckTimer?.cancel();
    super.dispose();
  }

  void _programarRevisionServidor() {
    if (_redirectingHome) return;
    _serverCheckTimer?.cancel();
    _serverCheckTimer = Timer(
      const Duration(milliseconds: 1500),
      _revisarServidor,
    );
  }

  Future<void> _revisarServidor() async {
    if (!mounted || _redirectingHome) return;
    if (ref.read(authConfigProvider).demoMode) return;
    try {
      final health = await ref.read(botRepositoryProvider).getHealth();
      if (!mounted || _redirectingHome) return;
      if (!health.ok) _volverAlInicio();
    } catch (_) {
      if (mounted) _volverAlInicio();
    }
  }

  void _volverAlInicio() {
    if (!mounted || _redirectingHome) return;
    _redirectingHome = true;
    context.go('/termux');
    Future<void>.delayed(const Duration(seconds: 2), () {
      if (mounted) _redirectingHome = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(wsConnectionStateProvider, (previous, next) {
      final prev = previous?.asData?.value;
      final current = next.asData?.value;
      if (prev == WsConnectionState.connected &&
          (current == WsConnectionState.reconnecting ||
              current == WsConnectionState.disconnected)) {
        _programarRevisionServidor();
      }
    });
    final strings = ref.watch(appStringsProvider);
    final auth = ref.watch(authConfigProvider);
    final wsAsync = ref.watch(wsConnectionStateProvider);
    final wsState = wsAsync.asData?.value ?? WsConnectionState.disconnected;
    // Precarga los destinos (id + nombre + tipo) desde que se abre el panel.
    ref.watch(chatsProvider);

    final destinations = [
      NavigationDestination(
        icon: const Icon(Icons.dashboard_outlined),
        selectedIcon: const Icon(Icons.dashboard),
        label: strings.navDashboard,
      ),
      NavigationDestination(
        icon: const Icon(Icons.terminal_outlined),
        selectedIcon: const Icon(Icons.terminal),
        label: strings.navCommands,
      ),
      NavigationDestination(
        icon: const Icon(Icons.perm_media_outlined),
        selectedIcon: const Icon(Icons.perm_media),
        label: strings.navResults,
      ),
      NavigationDestination(
        icon: const Icon(Icons.verified_user_outlined),
        selectedIcon: const Icon(Icons.verified_user),
        label: strings.navAccess,
      ),
      NavigationDestination(
        icon: const Icon(Icons.tune_outlined),
        selectedIcon: const Icon(Icons.tune),
        label: strings.navSettings,
      ),
      NavigationDestination(
        icon: const Icon(Icons.article_outlined),
        selectedIcon: const Icon(Icons.article),
        label: strings.navLogs,
      ),
    ];

    final showReconnectingBanner = !auth.demoMode &&
        (wsState == WsConnectionState.reconnecting ||
            wsState == WsConnectionState.connecting);

    return LayoutBuilder(
      builder: (context, constraints) {
        final useRail = constraints.maxWidth >= 820;

        Widget bodyWithBanners = Column(
          children: [
            if (auth.demoMode)
              Material(
                color: Theme.of(context).colorScheme.secondaryContainer,
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 6,
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.science_outlined, size: 18),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          strings.demoBanner,
                          style: Theme.of(context).textTheme.labelMedium,
                        ),
                      ),
                      TextButton(
                        onPressed: () => context.go('/termux'),
                        child: const Text('Motor Termux'),
                      ),
                    ],
                  ),
                ),
              ),
            if (showReconnectingBanner)
              Material(
                color: const Color(0xFF92400E).withValues(alpha: 0.9),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 6,
                  ),
                  child: Row(
                    children: [
                      const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          strings.reconnectingWs,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            Expanded(child: widget.navigationShell),
          ],
        );

        if (useRail) {
          return Scaffold(
            body: SafeArea(
              child: Row(
                children: [
                  NavigationRail(
                    selectedIndex: widget.navigationShell.currentIndex,
                    onDestinationSelected: (idx) =>
                        widget.navigationShell.goBranch(idx),
                    labelType: NavigationRailLabelType.all,
                    leading: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      child: CircleAvatar(
                        backgroundColor:
                            Theme.of(context).colorScheme.primaryContainer,
                        child: Icon(
                          Icons.auto_awesome,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                      ),
                    ),
                    destinations: destinations
                        .map(
                          (d) => NavigationRailDestination(
                            icon: d.icon,
                            selectedIcon: d.selectedIcon,
                            label: Text(d.label),
                          ),
                        )
                        .toList(),
                  ),
                  const VerticalDivider(width: 1),
                  Expanded(child: bodyWithBanners),
                ],
              ),
            ),
          );
        }

        return Scaffold(
          body: SafeArea(child: bodyWithBanners),
          bottomNavigationBar: NavigationBar(
            selectedIndex: widget.navigationShell.currentIndex,
            onDestinationSelected: (idx) => widget.navigationShell.goBranch(idx),
            destinations: destinations,
          ),
        );
      },
    );
  }
}
