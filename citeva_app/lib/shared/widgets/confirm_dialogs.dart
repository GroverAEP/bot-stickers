import 'package:flutter/material.dart';

Future<bool> showConfirmDialog(
  BuildContext context, {
  required String title,
  required String message,
  String confirmLabel = 'Confirmar',
  bool destructive = false,
}) async {
  final result = await showDialog<bool>(
    context: context,
    builder: (ctx) {
      final theme = Theme.of(ctx);
      return AlertDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancelar'),
          ),
          FilledButton(
            style: destructive
                ? FilledButton.styleFrom(
                    backgroundColor: theme.colorScheme.error,
                    foregroundColor: theme.colorScheme.onError,
                  )
                : null,
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(confirmLabel),
          ),
        ],
      );
    },
  );
  return result ?? false;
}

/// Confirmación doble para acciones críticas (reiniciar bot / cerrar sesión de WhatsApp).
Future<bool> showDoubleConfirmDialog(
  BuildContext context, {
  required String title,
  required String firstMessage,
  required String secondMessage,
  required String confirmLabel,
}) async {
  final first = await showConfirmDialog(
    context,
    title: title,
    message: firstMessage,
    confirmLabel: 'Continuar',
    destructive: true,
  );
  if (!first || !context.mounted) return false;

  return showConfirmDialog(
    context,
    title: 'Confirmación final',
    message: secondMessage,
    confirmLabel: confirmLabel,
    destructive: true,
  );
}
