import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_endpoints.dart';
import '../../core/platform/platform_info.dart';
import '../../core/state/app_providers.dart';
import '../../core/storage/app_storage.dart';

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
    final storage = ref.read(appStorageProvider);

    // Acceso privado: sin una clave válida no se muestra la aplicación.
    if (!storage.hasValidLicense()) {
      if (!mounted) return;
      context.go('/activation');
      return;
    }

    if (auth.demoMode) {
      await Future<void>.delayed(const Duration(milliseconds: 250));
      if (!mounted) return;
      context.go('/dashboard');
      return;
    }

    // Primera ejecución: la carpeta donde se descargará el bot es obligatoria.
    if (!storage.hasTermuxFolder()) {
      final folder = await _askInstallFolder(storage);
      if (folder == null) return;
      await storage.setTermuxFolder(folder);
      await storage.setPendingInitialInstall(true);
    }

    final port = storage.getBotPort();
    final localUrl = 'http://127.0.0.1:$port';

    // Comprueba si el bot local en Termux ya está corriendo en el puerto configurado.
    final localAlive = await _checkLocalBot(localUrl);
    if (!mounted) return;
    if (localAlive) {
      await ref
          .read(authConfigProvider.notifier)
          .saveConnection(baseUrl: localUrl, token: '', demoMode: false);
      if (!mounted) return;
      context.go('/dashboard');
    } else {
      context.go('/termux');
    }
  }

  Future<bool> _checkLocalBot(String localUrl) async {
    try {
      final dio = Dio(
        BaseOptions(
          baseUrl: localUrl,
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

  Future<String?> _askInstallFolder(AppStorage storage) async {
    final controller = TextEditingController(
      text: storage.hasTermuxFolder() ? storage.getTermuxFolder() : '',
    );
    String? error;

    final folder = await showDialog<String>(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) => PopScope(
        canPop: false,
        child: StatefulBuilder(
          builder: (context, setLocal) {
            void submit() {
              final value = controller.text.trim();
              final validation = AppStorage.validateTermuxFolder(value);
              if (validation != null) {
                setLocal(() => error = validation);
                return;
              }
              Navigator.of(context).pop(value);
            }

            return AlertDialog(
              title: const Text('Carpeta de instalación'),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('¿En qué carpeta quieres instalar el bot?'),
                    const SizedBox(height: 8),
                    Text(
                      PlatformInfo.isDesktop
                          ? 'Se clonará el repositorio público en la carpeta elegida y el bot se ejecutará directamente en este sistema.'
                          : 'Se descargará el repositorio público dentro de \$HOME en Termux. Puedes cambiarla después desde el motor local.',
                      style: Theme.of(dialogContext).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 16),
                    TextField(
                      controller: controller,
                      readOnly: true,
                      onTap: () async {
                        // ignore: deprecated_member_use
                        final picked = await FilePicker.getDirectoryPath(
                          dialogTitle: 'Selecciona la carpeta del bot',
                        );
                        if (picked == null) return;
                        setLocal(() {
                          controller.text = AppStorage.termuxPathFromPicker(
                            picked,
                          );
                          error = null;
                        });
                      },
                      decoration: InputDecoration(
                        labelText: 'Carpeta del bot',
                        hintText: 'Toca para buscar una carpeta',
                        helperText: 'Selecciona la carpeta real en el teléfono',
                        errorText: error,
                        suffixIcon: const Icon(Icons.folder_open_rounded),
                      ),
                    ),
                  ],
                ),
              ),
              actions: [
                FilledButton.icon(
                  onPressed: submit,
                  icon: const Icon(Icons.arrow_forward_rounded),
                  label: const Text('Continuar'),
                ),
              ],
            );
          },
        ),
      ),
    );

    controller.dispose();
    return folder;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: DecoratedBox(
        decoration: BoxDecoration(
          gradient: RadialGradient(
            center: const Alignment(0, -0.35),
            radius: 1.05,
            colors: [
              theme.colorScheme.primary.withValues(alpha: 0.14),
              theme.scaffoldBackgroundColor,
            ],
          ),
        ),
        child: Center(
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: 1),
            duration: const Duration(milliseconds: 450),
            curve: Curves.easeOutCubic,
            builder: (context, t, child) => Opacity(
              opacity: t,
              child: Transform.scale(scale: 0.94 + 0.06 * t, child: child),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: const EdgeInsets.all(4),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(24),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.22),
                        blurRadius: 24,
                        offset: const Offset(0, 10),
                      ),
                    ],
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(20),
                    child: Image.asset(
                      'assets/Logo.png',
                      width: 92,
                      height: 92,
                      fit: BoxFit.cover,
                    ),
                  ),
                ),
                const SizedBox(height: 20),
                Text(
                  'Citeva Control',
                  style: theme.textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.3,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'Verificando motor local en Termux...',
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
        ),
      ),
    );
  }
}
