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
      child: Row(
        children: [
          Expanded(
            child: Text(
              desde == null
                  ? 'Página ${current + 1} de $total'
                  : 'Página ${current + 1} de $total · $desde–$hasta de $totalItems',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ),
          IconButton(
            tooltip: 'Página anterior',
            onPressed: current > 0 ? () => onPageChanged(current - 1) : null,
            icon: const Icon(Icons.chevron_left_rounded),
          ),
          IconButton(
            tooltip: 'Página siguiente',
            onPressed: current < total - 1
                ? () => onPageChanged(current + 1)
                : null,
            icon: const Icon(Icons.chevron_right_rounded),
          ),
        ],
      ),
    );
  }
}
