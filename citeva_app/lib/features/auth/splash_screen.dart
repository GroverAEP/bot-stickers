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

    if (auth.demoMode) {
      await Future<void>.delayed(const Duration(milliseconds: 250));
      if (!mounted) return;
      context.go('/dashboard');
      return;
    }

    final storage = ref.read(appStorageProvider);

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
    );
  }
}
