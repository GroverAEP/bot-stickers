import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/api/dio_client.dart';
import '../../core/api/remote_bot_repository.dart';
import '../../core/state/app_providers.dart';
import '../../core/storage/app_storage.dart';
import '../../core/utils/app_error.dart';
import '../../core/utils/time_parser.dart';
import '../../shared/models/health_info.dart';

class ServerConfigScreen extends ConsumerStatefulWidget {
  const ServerConfigScreen({super.key});

  @override
  ConsumerState<ServerConfigScreen> createState() =>
      _ServerConfigScreenState();
}

class _ServerConfigScreenState extends ConsumerState<ServerConfigScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _urlCtrl;
  late final TextEditingController _tokenCtrl;

  bool _obscureToken = true;
  bool _testing = false;
  bool _saving = false;
  HealthInfo? _healthInfo;
  String? _testError;

  @override
  void initState() {
    super.initState();
    final auth = ref.read(authConfigProvider);
    _urlCtrl = TextEditingController(text: auth.baseUrl);
    _tokenCtrl = TextEditingController(text: auth.token);
    if (auth.token.isEmpty) {
      ref.read(appStorageProvider).getToken().then((stored) {
        if (mounted && _tokenCtrl.text.isEmpty && stored.isNotEmpty) {
          _tokenCtrl.text = stored;
        }
      });
    }
  }

  @override
  void dispose() {
    _urlCtrl.dispose();
    _tokenCtrl.dispose();
    super.dispose();
  }

  String? _validateUrl(String? value) {
    final v = value?.trim() ?? '';
    if (v.isEmpty) return 'Ingresa la URL del servidor.';
    final uri = Uri.tryParse(v);
    if (uri == null ||
        (uri.scheme != 'http' && uri.scheme != 'https') ||
        uri.host.isEmpty) {
      return 'Usa una URL válida (ej. https://mi-servidor:3000).';
    }
    return null;
  }

  Future<void> _testConnection() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _testing = true;
      _healthInfo = null;
      _testError = null;
    });

    try {
      final cleanUrl = AppStorage.normalizeBaseUrl(_urlCtrl.text);
      final token = _tokenCtrl.text.trim();
      final client = DioClient(
        baseUrl: cleanUrl,
        tokenProvider: () async => token,
      );
      final repo = RemoteBotRepository(client);
      final health = await repo.getHealth();
      if (!mounted) return;
      setState(() {
        _healthInfo = health;
      });
    } catch (e) {
      final mapped = AppErrorMapper.map(e);
      if (!mounted) return;
      setState(() {
        _testError = mapped.message;
      });
    } finally {
      if (mounted) setState(() => _testing = false);
    }
  }

  Future<void> _saveAndConnect() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() => _saving = true);
    try {
      await ref.read(authConfigProvider.notifier).saveConnection(
            baseUrl: _urlCtrl.text,
            token: _tokenCtrl.text,
            demoMode: false,
          );
      if (!mounted) return;
      context.go('/dashboard');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _enterDemoMode() async {
    await ref.read(authConfigProvider.notifier).enableDemoMode();
    if (!mounted) return;
    context.go('/dashboard');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final auth = ref.watch(authConfigProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Conectar a Citeva'),
        actions: [
          if (auth.isConfigured)
            IconButton(
              tooltip: 'Volver al panel',
              onPressed: () => context.go('/dashboard'),
              icon: const Icon(Icons.close),
            ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 520),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 54,
                          height: 54,
                          decoration: BoxDecoration(
                            color: theme.colorScheme.primaryContainer,
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: Icon(
                            Icons.hub_rounded,
                            color: theme.colorScheme.primary,
                            size: 28,
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Configuración del backend',
                                style: theme.textTheme.titleLarge?.copyWith(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              Text(
                                'Conecta la app al servidor Node.js + Baileys de Citeva.',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: theme.colorScheme.onSurfaceVariant,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 24),
                    TextFormField(
                      controller: _urlCtrl,
                      keyboardType: TextInputType.url,
                      textInputAction: TextInputAction.next,
                      validator: _validateUrl,
                      decoration: const InputDecoration(
                        labelText: 'URL del backend',
                        hintText: 'https://mi-servidor:3000',
                        prefixIcon: Icon(Icons.link_rounded),
                      ),
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: _tokenCtrl,
                      obscureText: _obscureToken,
                      textInputAction: TextInputAction.done,
                      decoration: InputDecoration(
                        labelText: 'Token de acceso (Bearer)',
                        hintText: 'Guardado de forma segura en el dispositivo',
                        prefixIcon: const Icon(Icons.key_rounded),
                        suffixIcon: IconButton(
                          onPressed: () =>
                              setState(() => _obscureToken = !_obscureToken),
                          icon: Icon(
                            _obscureToken
                                ? Icons.visibility_outlined
                                : Icons.visibility_off_outlined,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 18),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: _testing ? null : _testConnection,
                            icon: _testing
                                ? const SizedBox(
                                    width: 16,
                                    height: 16,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                    ),
                                  )
                                : const Icon(Icons.network_check_rounded),
                            label: Text(
                              _testing ? 'Probando...' : 'Probar conexión',
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: _saving ? null : _saveAndConnect,
                            icon: const Icon(Icons.check_rounded),
                            label: const Text('Guardar y entrar'),
                          ),
                        ),
                      ],
                    ),
                    if (_healthInfo != null) ...[
                      const SizedBox(height: 18),
                      _HealthSuccessCard(health: _healthInfo!),
                    ],
                    if (_testError != null) ...[
                      const SizedBox(height: 18),
                      Card(
                        color: theme.colorScheme.errorContainer
                            .withValues(alpha: 0.35),
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Row(
                            children: [
                              Icon(
                                Icons.warning_amber_rounded,
                                color: theme.colorScheme.error,
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Text(
                                  _testError!,
                                  style: theme.textTheme.bodyMedium,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 24),
                    const Divider(),
                    const SizedBox(height: 16),
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Icon(
                                  Icons.science_outlined,
                                  color: theme.colorScheme.secondary,
                                ),
                                const SizedBox(width: 10),
                                Text(
                                  'Explorar sin backend (Modo Demo)',
                                  style: theme.textTheme.titleMedium?.copyWith(
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'Usa datos simulados locales para probar el dashboard, catálogo de comandos, validadores, accesos, ajustes y visor de logs.',
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                            ),
                            const SizedBox(height: 12),
                            SizedBox(
                              width: double.infinity,
                              child: OutlinedButton.icon(
                                onPressed: _enterDemoMode,
                                icon: const Icon(Icons.play_arrow_rounded),
                                label: const Text('Entrar en Modo Demo'),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _HealthSuccessCard extends StatelessWidget {
  const _HealthSuccessCard({required this.health});

  final HealthInfo health;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.check_circle_rounded,
                  color: Color(0xFF22C55E),
                ),
                const SizedBox(width: 8),
                Text(
                  'Conexión exitosa (/api/health)',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 16,
              runSpacing: 8,
              children: [
                _InfoPill(label: 'Versión', value: health.version),
                _InfoPill(
                  label: 'Uptime',
                  value: TimeParser.formatUptime(health.uptimeSeconds),
                ),
                _InfoPill(label: 'Prefijo', value: health.prefix),
                _InfoPill(
                  label: 'Número',
                  value: health.number.isEmpty ? 'Sin vincular' : health.number,
                ),
                _InfoPill(
                  label: 'Comandos activos',
                  value: '${health.activeCommands}',
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _InfoPill extends StatelessWidget {
  const _InfoPill({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: theme.textTheme.labelSmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        Text(
          value,
          style: theme.textTheme.bodyMedium?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }
}
