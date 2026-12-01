import 'package:flutter/material.dart';

class CitevaColors {
  CitevaColors._();

  static const Color brandEmerald = Color(0xFF10B981);
  static const Color brandMint = Color(0xFF34D399);
  static const Color brandViolet = Color(0xFF7C3AED);
  static const Color brandCyan = Color(0xFF06B6D4);

  // Dark palette
  static const Color darkBackground = Color(0xFF0B1018);
  static const Color darkSurface = Color(0xFF121926);
  static const Color darkSurfaceElevated = Color(0xFF1B2436);
  static const Color darkBorder = Color(0xFF28354D);

  // Light palette
  static const Color lightBackground = Color(0xFFF4F7FB);
  static const Color lightSurface = Color(0xFFFFFFFF);
  static const Color lightSurfaceElevated = Color(0xFFEAF0F7);
  static const Color lightBorder = Color(0xFFD5DFEC);

  // Semantic
  static const Color success = Color(0xFF22C55E);
  static const Color warning = Color(0xFFF59E0B);
  static const Color error = Color(0xFFEF4444);
  static const Color info = Color(0xFF38BDF8);
}

class AppTheme {
  AppTheme._();

  static ThemeData get dark {
    const colorScheme = ColorScheme(
      brightness: Brightness.dark,
      primary: CitevaColors.brandEmerald,
      onPrimary: Color(0xFF032117),
      primaryContainer: Color(0xFF0D4D3A),
      onPrimaryContainer: Color(0xFFA7F3D0),
      secondary: CitevaColors.brandViolet,
      onSecondary: Colors.white,
      secondaryContainer: Color(0xFF3B1F7A),
      onSecondaryContainer: Color(0xFFDDD6FE),
      tertiary: CitevaColors.brandCyan,
      onTertiary: Color(0xFF04222A),
      error: CitevaColors.error,
      onError: Colors.white,
      surface: CitevaColors.darkSurface,
      onSurface: Color(0xFFF1F5F9),
      surfaceContainerHighest: CitevaColors.darkSurfaceElevated,
      onSurfaceVariant: Color(0xFF94A3B8),
      outline: CitevaColors.darkBorder,
      outlineVariant: Color(0xFF1E293B),
    );

    return _buildTheme(colorScheme, CitevaColors.darkBackground);
  }

  static ThemeData get light {
    const colorScheme = ColorScheme(
      brightness: Brightness.light,
      primary: Color(0xFF059669),
      onPrimary: Colors.white,
      primaryContainer: Color(0xFFD1FAE5),
      onPrimaryContainer: Color(0xFF064E3B),
      secondary: CitevaColors.brandViolet,
      onSecondary: Colors.white,
      secondaryContainer: Color(0xFFEDE9FE),
      onSecondaryContainer: Color(0xFF4C1D95),
      tertiary: Color(0xFF0891B2),
      onTertiary: Colors.white,
      error: Color(0xFFDC2626),
      onError: Colors.white,
      surface: CitevaColors.lightSurface,
      onSurface: Color(0xFF0F172A),
      surfaceContainerHighest: CitevaColors.lightSurfaceElevated,
      onSurfaceVariant: Color(0xFF475569),
      outline: CitevaColors.lightBorder,
      outlineVariant: Color(0xFFE2E8F0),
    );

    return _buildTheme(colorScheme, CitevaColors.lightBackground);
  }

  static ThemeData _buildTheme(ColorScheme colorScheme, Color scaffoldBg) {
    final isDark = colorScheme.brightness == Brightness.dark;
    return ThemeData(
      useMaterial3: true,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: scaffoldBg,
      appBarTheme: AppBarTheme(
        backgroundColor: scaffoldBg,
        foregroundColor: colorScheme.onSurface,
        elevation: 0,
        scrolledUnderElevation: 1,
        centerTitle: false,
      ),
      cardTheme: CardThemeData(
        color: colorScheme.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: colorScheme.outline.withValues(alpha: 0.65)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: isDark
            ? CitevaColors.darkSurfaceElevated
            : CitevaColors.lightSurfaceElevated,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: colorScheme.outline),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: colorScheme.outline),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: colorScheme.primary, width: 1.8),
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 14,
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(48, 48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(48, 48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          minimumSize: const Size(48, 48),
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(
          minimumSize: const Size(48, 48),
        ),
      ),
      chipTheme: ChipThemeData(
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(10),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: colorScheme.surface,
        indicatorColor: colorScheme.primaryContainer,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
      ),
      navigationRailTheme: NavigationRailThemeData(
        backgroundColor: colorScheme.surface,
        indicatorColor: colorScheme.primaryContainer,
      ),
    );
  }
}
