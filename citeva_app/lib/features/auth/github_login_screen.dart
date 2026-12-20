import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/auth/github_auth_service.dart';
import '../../core/state/app_providers.dart';
import '../../core/storage/app_storage.dart';
import '../../core/utils/app_error.dart';

class GitHubLoginScreen extends ConsumerStatefulWidget {
  const GitHubLoginScreen({super.key});

  @override
  ConsumerState<GitHubLoginScreen> createState() => _GitHubLoginScreenState();
}

class _GitHubLoginScreenState extends ConsumerState<GitHubLoginScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _repoCtrl;
  late final TextEditingController _tokenCtrl;
  late final TextEditingController _clientIdCtrl;

  int _authMethod = 0; // 0 = PAT, 1 = Device Flow OAuth
  bool _obscureToken = true;
  bool _loading = false;
  bool _cancelledDeviceFlow = false;
  GitHubDeviceCode? _deviceCode;
  String? _error;

  @override
  void initState() {
    super.initState();
    final storage = ref.read(appStorageProvider);
    _repoCtrl = TextEditingController(text: storage.getTermuxRepo());
    _tokenCtrl = TextEditingController();
    _clientIdCtrl = TextEditingController(text: AppStorage.envGitHubClientId);
  }

  @override
  void dispose() {
    _cancelledDeviceFlow = true;
    _repoCtrl.dispose();
    _tokenCtrl.dispose();
    _clientIdCtrl.dispose();
    super.dispose();
  }

  Future<void> _signInWithPat() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await ref
          .read(githubSessionProvider.notifier)
          .signInWithToken(token: _tokenCtrl.text, repoUrl: _repoCtrl.text);
      if (!mounted) return;
      context.go('/termux');
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = AppErrorMapper.map(e).message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _startDeviceFlow() async {
    final clientId = _clientIdCtrl.text.trim();
    if (clientId.isEmpty) {
      setState(
        () => _error = 'Ingresa el Client ID de tu OAuth App de GitHub.',
      );
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
      _cancelledDeviceFlow = false;
      _deviceCode = null;
    });

    try {
      final gh = ref.read(githubAuthServiceProvider);
      final code = await gh.startDeviceFlow(clientId: clientId);
      if (!mounted) return;
      setState(() => _deviceCode = code);

      final accessToken = await gh.pollDeviceFlowToken(
        clientId: clientId,
        code: code,
        isCancelled: () => _cancelledDeviceFlow || !mounted,
      );

      await ref
          .read(githubSessionProvider.notifier)
          .signInWithToken(token: accessToken, repoUrl: _repoCtrl.text);
      if (!mounted) return;
      context.go('/termux');
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = AppErrorMapper.map(e).message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Acceso con GitHub')),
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
                          width: 56,
                          height: 56,
                          decoration: BoxDecoration(
                            color: theme.colorScheme.primaryContainer,
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: Icon(
                            Icons.verified_user_rounded,
                            color: theme.colorScheme.primary,
                            size: 30,
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Inicia sesión con tu cuenta GitHub',
                                style: theme.textTheme.titleLarge?.copyWith(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              Text(
                                'Se validará tu acceso al repositorio antes de hacer git pull y levantar los servidores (Citeva + Ollama).',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: theme.colorScheme.onSurfaceVariant,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 22),
                    TextFormField(
                      controller: _repoCtrl,
                      keyboardType: TextInputType.url,
                      validator: (v) {
                        if (GitHubAuthService.parseOwnerRepo(v ?? '') == null) {
                          return 'Ingresa un repo válido (ej. https://github.com/usuario/bot-stickers.git).';
                        }
                        return null;
                      },
                      decoration: const InputDecoration(
                        labelText: 'Repositorio GitHub (carpeta git pull)',
                        hintText:
                            'https://github.com/GroverAEP/bot-stickers.git',
                        prefixIcon: Icon(Icons.source_outlined),
                      ),
                    ),
                    const SizedBox(height: 16),
                    SegmentedButton<int>(
                      segments: const [
                        ButtonSegment(
                          value: 0,
                          icon: Icon(Icons.key_rounded),
                          label: Text('Token (PAT)'),
                        ),
                        ButtonSegment(
                          value: 1,
                          icon: Icon(Icons.devices_rounded),
                          label: Text('OAuth Device'),
                        ),
                      ],
                      selected: {_authMethod},
                      onSelectionChanged: _loading
                          ? null
                          : (s) => setState(() {
                              _authMethod = s.first;
                              _error = null;
                            }),
                    ),
                    const SizedBox(height: 16),
                    if (_authMethod == 0) ...[
                      TextFormField(
                        controller: _tokenCtrl,
                        obscureText: _obscureToken,
                        validator: (v) {
                          if ((v ?? '').trim().isEmpty) {
                            return 'Ingresa tu Personal Access Token de GitHub.';
                          }
                          return null;
                        },
                        decoration: InputDecoration(
                          labelText: 'GitHub Personal Access Token',
                          hintText: 'ghp_... o github_pat_...',
                          prefixIcon: const Icon(Icons.lock_outline_rounded),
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
                      const SizedBox(height: 8),
                      Text(
                        'Se guarda cifrado en el dispositivo para validar acceso al repo y autenticar git pull.',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 16),
                      FilledButton.icon(
                        onPressed: _loading ? null : _signInWithPat,
                        icon: _loading
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Icon(Icons.login_rounded),
                        label: Text(
                          _loading
                              ? 'Verificando acceso en GitHub...'
                              : 'Verificar cuenta y continuar',
                        ),
                      ),
                    ] else ...[
                      TextFormField(
                        controller: _clientIdCtrl,
                        decoration: const InputDecoration(
                          labelText: 'GitHub OAuth Client ID',
                          hintText: 'Ov23li...',
                          prefixIcon: Icon(Icons.badge_outlined),
                        ),
                      ),
                      const SizedBox(height: 12),
                      if (_deviceCode != null) ...[
                        Card(
                          color: theme.colorScheme.primaryContainer.withValues(
                            alpha: 0.35,
                          ),
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              children: [
                                Text(
                                  'Abre ${_deviceCode!.verificationUri} e ingresa:',
                                  style: theme.textTheme.bodySmall,
                                  textAlign: TextAlign.center,
                                ),
                                const SizedBox(height: 8),
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    SelectableText(
                                      _deviceCode!.userCode,
                                      style: theme.textTheme.headlineSmall
                                          ?.copyWith(
                                            fontFamily: 'monospace',
                                            fontWeight: FontWeight.w800,
                                            letterSpacing: 2.5,
                                          ),
                                    ),
                                    IconButton(
                                      tooltip: 'Copiar código',
                                      onPressed: () {
                                        Clipboard.setData(
                                          ClipboardData(
                                            text: _deviceCode!.userCode,
                                          ),
                                        );
                                        ScaffoldMessenger.of(
                                          context,
                                        ).showSnackBar(
                                          const SnackBar(
                                            content: Text('Código copiado.'),
                                          ),
                                        );
                                      },
                                      icon: const Icon(Icons.copy_rounded),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                const LinearProgressIndicator(),
                                const SizedBox(height: 6),
                                Text(
                                  'Esperando confirmación en GitHub...',
                                  style: theme.textTheme.labelSmall,
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                      ],
                      FilledButton.icon(
                        onPressed: _loading ? null : _startDeviceFlow,
                        icon: const Icon(Icons.qr_code_rounded),
                        label: const Text('Generar código de GitHub'),
                      ),
                    ],
                    if (_error != null) ...[
                      const SizedBox(height: 16),
                      Card(
                        color: theme.colorScheme.errorContainer.withValues(
                          alpha: 0.45,
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Row(
                            children: [
                              Icon(
                                Icons.gpp_bad_outlined,
                                color: theme.colorScheme.error,
                              ),
                              const SizedBox(width: 10),
                              Expanded(child: Text(_error!)),
                            ],
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 22),
                    const Divider(),
                    const SizedBox(height: 8),
                    TextButton.icon(
                      onPressed: () async {
                        await ref
                            .read(authConfigProvider.notifier)
                            .enableDemoMode();
                        if (!context.mounted) return;
                        context.go('/dashboard');
                      },
                      icon: const Icon(Icons.science_outlined),
                      label: const Text('Modo Demo (sin cuenta GitHub)'),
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
