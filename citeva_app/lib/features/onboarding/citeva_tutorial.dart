import 'package:flutter/material.dart';

/// Presentación breve de las funciones principales del panel.
///
/// Se muestra automáticamente la primera vez que se entra al panel y puede
/// volver a abrirse desde Ajustes.
Future<void> showCitevaTutorial(BuildContext context) {
  return showDialog<void>(
    context: context,
    barrierDismissible: true,
    barrierColor: Colors.black.withValues(alpha: 0.62),
    builder: (_) => const _TutorialDialog(),
  );
}

class _TutorialPage {
  const _TutorialPage({
    required this.icon,
    required this.title,
    required this.description,
    required this.bullets,
    this.isWelcome = false,
  });

  final IconData icon;
  final String title;
  final String description;
  final List<String> bullets;
  final bool isWelcome;
}

const _tutorialPages = <_TutorialPage>[
  _TutorialPage(
    icon: Icons.auto_awesome_rounded,
    title: 'Bienvenido a Citeva Control',
    description:
        'Administra tu bot de WhatsApp desde el móvil, sin tocar la terminal.',
    bullets: [
      'Revisa el estado del bot y su conexión en tiempo real.',
      'Ejecuta comandos, gestiona accesos y ajusta la configuración.',
      'Esta guía es rápida y puedes omitirla cuando quieras.',
    ],
    isWelcome: true,
  ),
  _TutorialPage(
    icon: Icons.dashboard_customize_rounded,
    title: 'Panel',
    description: 'Tu bot de un vistazo, apenas entres.',
    bullets: [
      'Estado de WhatsApp y vinculación por código QR o de 8 dígitos.',
      'Uso de CPU, RAM y disco, comandos activos y tiempo encendido.',
      'Actividad por hora y estado de FFmpeg, yt-dlp, Ollama y otros servicios.',
    ],
  ),
  _TutorialPage(
    icon: Icons.terminal_rounded,
    title: 'Comandos',
    description: 'Todo lo que el bot puede hacer, a un toque.',
    bullets: [
      'Consola rápida para escribir un comando o buscar en el catálogo.',
      'Filtra por categoría, guarda favoritos y consulta alias y ejemplos.',
      'Ejecuta comandos, adjunta imágenes o videos y revisa el resultado.',
    ],
  ),
  _TutorialPage(
    icon: Icons.verified_user_rounded,
    title: 'Accesos',
    description: 'Tú decides quién puede usar el bot.',
    bullets: [
      'Autoriza chats privados y grupos, o retira el acceso cuando quieras.',
      'Administra los usuarios autorizados dentro de cada grupo.',
      'Asigna una voz de Fish Audio por chat para las respuestas de voz.',
    ],
  ),
  _TutorialPage(
    icon: Icons.tune_rounded,
    title: 'Ajustes y registros',
    description: 'Personaliza el bot y mantén todo bajo control.',
    bullets: [
      'Tema claro u oscuro, idioma, prefijo y configuración global o por chat.',
      'Gestiona Ollama, modelos RVC y componentes opcionales.',
      'Reinicia el bot o la sesión y revisa Logs y Diagnóstico si algo falla.',
    ],
  ),
];

class _TutorialDialog extends StatefulWidget {
  const _TutorialDialog();

  @override
  State<_TutorialDialog> createState() => _TutorialDialogState();
}

class _TutorialDialogState extends State<_TutorialDialog> {
  late final PageController _controller = PageController();
  int _index = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  bool get _isLast => _index == _tutorialPages.length - 1;

  void _goTo(int index) {
    _controller.animateToPage(
      index,
      duration: const Duration(milliseconds: 320),
      curve: Curves.easeOutCubic,
    );
  }

  void _close() => Navigator.of(context).pop();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final screenHeight = MediaQuery.sizeOf(context).height;
    final height = (screenHeight * 0.74).clamp(470.0, 620.0);

    return Dialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      backgroundColor: theme.colorScheme.surface,
      surfaceTintColor: Colors.transparent,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(28),
        side: BorderSide(
          color: theme.colorScheme.outline.withValues(alpha: 0.45),
        ),
      ),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 460),
        child: SizedBox(
          height: height.toDouble(),
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 12, 8, 0),
                child: Row(
                  children: [
                    Container(
                      width: 34,
                      height: 34,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: theme.colorScheme.primary.withValues(
                          alpha: 0.12,
                        ),
                        borderRadius: BorderRadius.circular(11),
                      ),
                      child: Icon(
                        Icons.explore_rounded,
                        size: 19,
                        color: theme.colorScheme.primary,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Text(
                      'Guía rápida',
                      style: theme.textTheme.labelLarge?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                    const Spacer(),
                    TextButton(onPressed: _close, child: const Text('Omitir')),
                  ],
                ),
              ),
              Expanded(
                child: PageView.builder(
                  controller: _controller,
                  itemCount: _tutorialPages.length,
                  onPageChanged: (index) => setState(() => _index = index),
                  itemBuilder: (context, index) {
                    return _TutorialPageView(
                      page: _tutorialPages[index],
                      index: index,
                      total: _tutorialPages.length,
                    );
                  },
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 4, 24, 20),
                child: Column(
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: List.generate(_tutorialPages.length, (i) {
                        final active = i == _index;
                        return AnimatedContainer(
                          duration: const Duration(milliseconds: 220),
                          curve: Curves.easeOutCubic,
                          margin: const EdgeInsets.symmetric(horizontal: 3),
                          width: active ? 22 : 7,
                          height: 7,
                          decoration: BoxDecoration(
                            color: active
                                ? theme.colorScheme.primary
                                : theme.colorScheme.outline.withValues(
                                    alpha: 0.55,
                                  ),
                            borderRadius: BorderRadius.circular(99),
                          ),
                        );
                      }),
                    ),
                    const SizedBox(height: 18),
                    Row(
                      children: [
                        if (_index > 0) ...[
                          OutlinedButton(
                            onPressed: () => _goTo(_index - 1),
                            child: const Text('Anterior'),
                          ),
                          const SizedBox(width: 10),
                        ],
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: _isLast
                                ? _close
                                : () => _goTo(_index + 1),
                            icon: Icon(
                              _isLast
                                  ? Icons.check_rounded
                                  : Icons.arrow_forward_rounded,
                              size: 19,
                            ),
                            iconAlignment: _isLast
                                ? IconAlignment.start
                                : IconAlignment.end,
                            label: Text(_isLast ? 'Empezar' : 'Siguiente'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TutorialPageView extends StatelessWidget {
  const _TutorialPageView({
    required this.page,
    required this.index,
    required this.total,
  });

  final _TutorialPage page;
  final int index;
  final int total;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(24, 10, 24, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: page.isWelcome ? const EdgeInsets.all(3) : EdgeInsets.zero,
            decoration: page.isWelcome
                ? BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(22),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.16),
                        blurRadius: 16,
                        offset: const Offset(0, 6),
                      ),
                    ],
                  )
                : null,
            child: Container(
              width: 68,
              height: 68,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                gradient: page.isWelcome
                    ? null
                    : LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [
                          theme.colorScheme.primary.withValues(alpha: 0.2),
                          theme.colorScheme.primary.withValues(alpha: 0.07),
                        ],
                      ),
                borderRadius: BorderRadius.circular(page.isWelcome ? 19 : 20),
                border: page.isWelcome
                    ? null
                    : Border.all(
                        color: theme.colorScheme.primary.withValues(
                          alpha: 0.24,
                        ),
                      ),
              ),
              child: page.isWelcome
                  ? ClipRRect(
                      borderRadius: BorderRadius.circular(19),
                      child: Image.asset(
                        'assets/Logo.png',
                        width: 68,
                        height: 68,
                        fit: BoxFit.cover,
                      ),
                    )
                  : Icon(page.icon, size: 32, color: theme.colorScheme.primary),
            ),
          ),
          const SizedBox(height: 18),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
            decoration: BoxDecoration(
              color: theme.colorScheme.primary.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(99),
            ),
            child: Text(
              'PASO ${index + 1} DE $total',
              style: theme.textTheme.labelSmall?.copyWith(
                color: theme.colorScheme.primary,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.8,
              ),
            ),
          ),
          const SizedBox(height: 12),
          Text(
            page.title,
            style: theme.textTheme.headlineSmall?.copyWith(
              fontWeight: FontWeight.w800,
              letterSpacing: -0.3,
              height: 1.18,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            page.description,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 16),
          ...page.bullets.map(
            (bullet) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(top: 1),
                    child: Icon(
                      Icons.check_circle_rounded,
                      size: 18,
                      color: theme.colorScheme.primary,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      bullet,
                      style: theme.textTheme.bodyMedium?.copyWith(height: 1.45),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
