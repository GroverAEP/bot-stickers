import 'package:flutter/material.dart';

/// Controles de paginación reutilizables para listas de chats.
class PaginationBar extends StatelessWidget {
  const PaginationBar({
    super.key,
    required this.page,
    required this.totalPages,
    required this.onPageChanged,
    this.totalItems,
    this.pageSize,
  });

  /// Índice de la página actual (0-based).
  final int page;
  final int totalPages;
  final ValueChanged<int> onPageChanged;
  final int? totalItems;
  final int? pageSize;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final total = totalPages < 1 ? 1 : totalPages;
    final current = page.clamp(0, total - 1);
    final desde = totalItems == null || pageSize == null
        ? null
        : (current * pageSize! + 1).clamp(0, totalItems!);
    final hasta = totalItems == null || pageSize == null
        ? null
        : (current * pageSize! + pageSize!).clamp(0, totalItems!);

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Container(
        padding: const EdgeInsets.fromLTRB(14, 4, 6, 4),
        decoration: BoxDecoration(
          color: theme.colorScheme.surface,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: theme.colorScheme.outline.withValues(alpha: 0.55),
          ),
        ),
        child: Row(
          children: [
            Expanded(
              child: Text(
                desde == null
                    ? 'Página ${current + 1} de $total'
                    : 'Página ${current + 1} de $total · $desde–$hasta de $totalItems',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
            _PagerButton(
              tooltip: 'Página anterior',
              icon: Icons.chevron_left_rounded,
              onPressed: current > 0 ? () => onPageChanged(current - 1) : null,
            ),
            const SizedBox(width: 4),
            _PagerButton(
              tooltip: 'Página siguiente',
              icon: Icons.chevron_right_rounded,
              onPressed: current < total - 1
                  ? () => onPageChanged(current + 1)
                  : null,
            ),
          ],
        ),
      ),
    );
  }
}

class _PagerButton extends StatelessWidget {
  const _PagerButton({
    required this.tooltip,
    required this.icon,
    required this.onPressed,
  });

  final String tooltip;
  final IconData icon;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final enabled = onPressed != null;
    return Tooltip(
      message: tooltip,
      child: Material(
        color: enabled
            ? theme.colorScheme.primaryContainer.withValues(alpha: 0.55)
            : theme.colorScheme.surfaceContainerHigh.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(999),
        child: InkWell(
          onTap: onPressed,
          borderRadius: BorderRadius.circular(999),
          child: SizedBox(
            width: 36,
            height: 36,
            child: Icon(
              icon,
              size: 22,
              color: enabled
                  ? theme.colorScheme.onPrimaryContainer
                  : theme.colorScheme.onSurfaceVariant.withValues(alpha: 0.4),
            ),
          ),
        ),
      ),
    );
  }
}
