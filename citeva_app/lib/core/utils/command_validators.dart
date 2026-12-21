import 'package:equatable/equatable.dart';

import 'time_parser.dart';

class ValidationResult extends Equatable {
  const ValidationResult({
    required this.isValid,
    this.errorMessage,
    this.helpHint,
  });

  const ValidationResult.ok()
    : isValid = true,
      errorMessage = null,
      helpHint = null;

  const ValidationResult.fail(String message, {String? hint})
    : isValid = false,
      errorMessage = message,
      helpHint = hint;

  final bool isValid;
  final String? errorMessage;
  final String? helpHint;

  @override
  List<Object?> get props => [isValid, errorMessage, helpHint];
}

typedef _ArgValidator = ValidationResult Function(List<String> args);

class CommandValidators {
  CommandValidators._();

  static const Set<String> validRotations = {
    '90',
    '180',
    '270',
    'espejo',
    'vertical',
  };

  static const Set<String> validAspectModes = {'aspect', 'crop', 'full'};
  static const Set<String> validCoinSides = {'cara', 'cruz'};
  static const Set<String> validPptChoices = {'piedra', 'papel', 'tijera'};

  static final Map<String, _ArgValidator> _validators = {
    'cortar': validateCortar,
    'trim': validateCortar,
    'clip': validateCortar,
    'dividir': validateDividir,
    'partes': validateDividir,
    'splitvideo': validateDividir,
    'girar': validateGirar,
    'rotar': validateGirar,
    'voltear': validateGirar,
    'flip': validateGirar,
    'cv': validateCv,
    'velocidad': validateCv,
    'speed': validateCv,
    'adub': validateAdub,
    'insertaraudio': validateAdub,
    'iaudio': validateAdub,
    'dado': validateDado,
    'dice': validateDado,
    'moneda': validateMoneda,
    'coin': validateMoneda,
    'caraocruz': validateMoneda,
    'ppt': validatePpt,
    'rps': validatePpt,
    'piedrapapeltijera': validatePpt,
    's': validateAspectMode,
    'sticker': validateAspectMode,
    'mix': validateAspectMode,
    'sa': validateAspectMode,
    'mixsplit': validateAspectMode,
    'mix2': validateAspectMode,
    'partir': validateAspectMode,
    'mixlr': validateAspectMode,
    'mixh': validateAspectMode,
    'partirlr': validateAspectMode,
    'packn': validatePackArgs,
    'pack': validatePackArgs,
    'spack': validatePackArgs,
    'packa': validatePackArgs,
    'packaudio': validatePackArgs,
    'packconaudio': validatePackArgs,
    'decir': validateNonEmptyText,
    'tts': validateNonEmptyText,
    'traducir': validateNonEmptyText,
    'tr': validateNonEmptyText,
    'vld': validateVld,
    'vocaloid': validateVld,
    'mixlink': validateMixLink,
    'mixurl': validateMixLink,
    'remix': validateMixLink,
    'reemplazar': validateMixLink,
    'cambiar-audio': validateMixLink,
    'tiktok-audio': validateMixLink,
    'calidad': validateCalidad,
    'hd': validateCalidad,
    'nitido': validateCalidad,
    'mejorar': validateCalidad,
    'x': validateNonEmptyText,
    'post': validateNonEmptyText,
    'tweet': validateNonEmptyText,
    'twitter': validateNonEmptyText,
    'anime': validateNonEmptyText,
    'animeflv': validateNonEmptyText,
    'animes': validateNonEmptyText,
    'chat': validateNonEmptyText,
    'asistente': validateNonEmptyText,
    'fishper': validateNonEmptyText,
    'preguntar': validateNonEmptyText,
    'vozia': validateNonEmptyText,
    'auto': validateAuto,
    'autorespuesta': validateAuto,
  };

  static final Set<String> mediaRequiredCommands = {
    's',
    'sticker',
    'mix',
    'sa',
    'mixsplit',
    'mix2',
    'partir',
    'mixlr',
    'mixh',
    'partirlr',
    'mixcolor',
    'mixc',
    'calidad',
    'hd',
    'nitido',
    'mejorar',
    'cortar',
    'trim',
    'dividir',
    'partes',
    'girar',
    'rotar',
    'mute',
    'silenciar',
    'separar',
    'split',
    'cv',
    'velocidad',
    'vs',
    'toimg',
    'tovideo',
  };

  /// Valida comando, argumentos y requisito de adjunto multimedia.
  static ValidationResult validateCommand(
    String command,
    List<String> args, {
    bool hasMedia = false,
  }) {
    final normalized = command.trim().toLowerCase().replaceFirst(
      RegExp(r'^[.!/-]+'),
      '',
    );
    if (normalized.isEmpty) {
      return const ValidationResult.fail('Selecciona o escribe un comando.');
    }

    if (mediaRequiredCommands.contains(normalized) && !hasMedia) {
      return ValidationResult.fail(
        'El comando .$normalized requiere adjuntar un archivo multimedia.',
        hint: 'Adjunta una imagen, video o sticker antes de ejecutar.',
      );
    }

    final validator = _validators[normalized];
    if (validator == null) {
      return const ValidationResult.ok();
    }
    return validator(args);
  }

  /// `.cortar <inicio> [fin]` — inicio/fin en segundos, `mm:ss` o `hh:mm:ss` y `fin > inicio`.
  static ValidationResult validateCortar(List<String> args) {
    const hint =
        'Formato: .cortar <inicio> [fin]. Ej: .cortar 5 15 o .cortar 1:30 2:00';
    if (args.isEmpty) {
      return const ValidationResult.fail(
        'Faltan los parámetros de tiempo para .cortar.',
        hint: hint,
      );
    }
    if (args.length > 2) {
      return const ValidationResult.fail(
        'Demasiados argumentos para .cortar (máximo inicio y fin).',
        hint: hint,
      );
    }

    final start = TimeParser.parseToSeconds(args[0]);
    if (start == null) {
      return const ValidationResult.fail(
        'El tiempo inicial es inválido. Usa segundos (5) o mm:ss / hh:mm:ss.',
        hint: hint,
      );
    }

    if (args.length == 2) {
      final end = TimeParser.parseToSeconds(args[1]);
      if (end == null) {
        return const ValidationResult.fail(
          'El tiempo final es inválido. Usa segundos (15) o mm:ss / hh:mm:ss.',
          hint: hint,
        );
      }
      if (end <= start) {
        return const ValidationResult.fail(
          'El tiempo final debe ser mayor que el tiempo inicial.',
          hint: hint,
        );
      }
    }

    return const ValidationResult.ok();
  }

  /// `.dividir <n>` — entero entre 2 y 10.
  static ValidationResult validateDividir(List<String> args) {
    const hint = 'Formato: .dividir <2-10>. Ej: .dividir 3';
    if (args.isEmpty) {
      return const ValidationResult.fail(
        'Indica en cuántas partes dividir el video (entre 2 y 10).',
        hint: hint,
      );
    }
    final count = int.tryParse(args[0].trim());
    if (count == null || count < 2 || count > 10) {
      return const ValidationResult.fail(
        'La cantidad de partes debe ser un número entero entre 2 y 10.',
        hint: hint,
      );
    }
    return const ValidationResult.ok();
  }

  /// `.girar <90|180|270|espejo|vertical>`
  static ValidationResult validateGirar(List<String> args) {
    const hint = 'Opciones válidas: 90, 180, 270, espejo o vertical.';
    if (args.isEmpty) {
      return const ValidationResult.fail(
        'Falta la dirección de rotación o volteo para .girar.',
        hint: hint,
      );
    }
    final option = args[0].trim().toLowerCase();
    if (!validRotations.contains(option)) {
      return ValidationResult.fail(
        'Opción "$option" no válida para .girar.',
        hint: hint,
      );
    }
    return const ValidationResult.ok();
  }

  /// `.cv <velocidad>` — entre 1.0 y 3.0
  static ValidationResult validateCv(List<String> args) {
    const hint = 'Formato: .cv <1.0 - 3.0>. Ej: .cv 1.5';
    if (args.isEmpty) {
      return const ValidationResult.fail(
        'Indica la velocidad deseada entre 1.0 y 3.0.',
        hint: hint,
      );
    }
    final speed = double.tryParse(args[0].trim().replaceAll(',', '.'));
    if (speed == null || speed < 1.0 || speed > 3.0) {
      return const ValidationResult.fail(
        'La velocidad debe estar entre 1.0 y 3.0.',
        hint: hint,
      );
    }
    return const ValidationResult.ok();
  }

  /// `.adub <inicio | inicio-fin>`
  static ValidationResult validateAdub(List<String> args) {
    const hint = 'Formato: .adub 5 o .adub 5-15 (en segundos o mm:ss).';
    if (args.isEmpty) {
      return const ValidationResult.fail(
        'Indica el segundo o rango donde insertar el audio.',
        hint: hint,
      );
    }
    final raw = args[0].trim();
    if (raw.contains('-')) {
      final parts = raw.split('-');
      if (parts.length != 2) {
        return const ValidationResult.fail(
          'Rango inválido para .adub.',
          hint: hint,
        );
      }
      final start = TimeParser.parseToSeconds(parts[0]);
      final end = TimeParser.parseToSeconds(parts[1]);
      if (start == null || end == null || end <= start) {
        return const ValidationResult.fail(
          'El rango debe tener inicio y fin válidos (fin > inicio).',
          hint: hint,
        );
      }
      return const ValidationResult.ok();
    }
    if (TimeParser.parseToSeconds(raw) == null) {
      return const ValidationResult.fail(
        'El punto de inserción debe ser un tiempo válido.',
        hint: hint,
      );
    }
    return const ValidationResult.ok();
  }

  /// `.dado [1-10]`
  static ValidationResult validateDado(List<String> args) {
    if (args.isEmpty) return const ValidationResult.ok();
    final n = int.tryParse(args[0].trim());
    if (n == null || n < 1 || n > 10) {
      return const ValidationResult.fail(
        'Puedes lanzar entre 1 y 10 dados.',
        hint: 'Ej: .dado 3',
      );
    }
    return const ValidationResult.ok();
  }

  /// `.moneda [cara|cruz]`
  static ValidationResult validateMoneda(List<String> args) {
    if (args.isEmpty) return const ValidationResult.ok();
    final side = args[0].trim().toLowerCase();
    if (!validCoinSides.contains(side)) {
      return const ValidationResult.fail(
        'La apuesta debe ser "cara" o "cruz".',
        hint: 'Ej: .moneda cara',
      );
    }
    return const ValidationResult.ok();
  }

  /// `.ppt [piedra|papel|tijera]`
  static ValidationResult validatePpt(List<String> args) {
    if (args.isEmpty) return const ValidationResult.ok();
    final choice = args[0].trim().toLowerCase();
    if (!validPptChoices.contains(choice)) {
      return const ValidationResult.fail(
        'Elige piedra, papel o tijera.',
        hint: 'Ej: .ppt tijera',
      );
    }
    return const ValidationResult.ok();
  }

  /// `.s [aspect|crop|full]` / `.mix [aspect|crop|full]`
  static ValidationResult validateAspectMode(List<String> args) {
    if (args.isEmpty) return const ValidationResult.ok();
    final mode = args[0].trim().toLowerCase();
    if (!validAspectModes.contains(mode)) {
      return ValidationResult.fail(
        'Modo de aspecto inválido "$mode".',
        hint: 'Usa aspect, crop o full.',
      );
    }
    return const ValidationResult.ok();
  }

  /// `.packn` / `.packa` — enlaces separados por `-`, espacios o saltos de línea (1..15).
  static ValidationResult validatePackArgs(List<String> args) {
    final joined = args.join(' ').trim();
    if (joined.isEmpty) {
      return const ValidationResult.fail(
        'Agrega al menos 1 enlace para crear el pack (máximo 15).',
        hint: 'Ej: .packn https://youtu.be/xxxx-https://tiktok.com/xxxx',
      );
    }
    final links = splitPackLinks(joined);
    return validatePackLinks(links);
  }

  static List<String> splitPackLinks(String raw) {
    return raw
        .split(RegExp(r'(?:-(?=https?://)|[\s\n]+)'))
        .map((e) => e.trim())
        .where((e) => e.isNotEmpty)
        .toList();
  }

  static ValidationResult validatePackLinks(List<String> links) {
    const hint = 'Ingresa entre 1 y 15 enlaces válidos (http:// o https://).';
    if (links.isEmpty) {
      return const ValidationResult.fail(
        'Agrega al menos 1 enlace para el pack.',
        hint: hint,
      );
    }
    if (links.length > 15) {
      return const ValidationResult.fail(
        'El máximo permitido por pack es de 15 enlaces.',
        hint: hint,
      );
    }
    for (final link in links) {
      if (!isValidHttpUrl(link)) {
        return ValidationResult.fail(
          'Enlace inválido: "$link". Debe comenzar con http:// o https://',
          hint: hint,
        );
      }
    }
    return const ValidationResult.ok();
  }

  static ValidationResult validateNonEmptyText(List<String> args) {
    if (args.join(' ').trim().isEmpty) {
      return const ValidationResult.fail(
        'Este comando requiere un texto de entrada.',
      );
    }
    return const ValidationResult.ok();
  }

  static ValidationResult validateVld(List<String> args) {
    const hint = 'Formato: .vld <miku|teto> <texto>';
    if (args.length < 2) {
      return const ValidationResult.fail(
        'Indica la voz (miku o teto) y el texto.',
        hint: hint,
      );
    }
    final voice = args[0].trim().toLowerCase();
    if (voice != 'miku' && voice != 'teto') {
      return ValidationResult.fail(
        'Perfil de voz inválido "$voice". Usa miku o teto.',
        hint: hint,
      );
    }
    return const ValidationResult.ok();
  }

  static ValidationResult validateMixLink(List<String> args) {
    const hint = 'Formato: .mixlink <url> [aspect|crop|full]';
    if (args.isEmpty || !isValidHttpUrl(args[0])) {
      return const ValidationResult.fail(
        'Ingresa una URL válida para descargar y convertir.',
        hint: hint,
      );
    }
    if (args.length > 1 && !validAspectModes.contains(args[1].toLowerCase())) {
      return const ValidationResult.fail(
        'Modo de aspecto inválido. Usa aspect, crop o full.',
        hint: hint,
      );
    }
    return const ValidationResult.ok();
  }

  static bool isValidHttpUrl(String raw) {
    final uri = Uri.tryParse(raw.trim());
    if (uri == null) return false;
    return (uri.scheme == 'http' || uri.scheme == 'https') &&
        uri.host.isNotEmpty;
  }

  static ValidationResult validateCalidad(List<String> args) {
    if (args.isEmpty) return const ValidationResult.ok();
    final mode = args[0].trim().toLowerCase();
    if (mode != 'suave' && mode != 'fuerte') {
      return ValidationResult.fail(
        'Modo "$mode" inválido para .calidad.',
        hint: 'Usa suave, fuerte o sin argumento (enfoque balanceado).',
      );
    }
    return const ValidationResult.ok();
  }

  static ValidationResult validateAuto(List<String> args) {
    const hint =
        'Uso: .auto on [texto|voz], .auto modo texto|voz, .auto off, .auto estado';
    if (args.isEmpty) return const ValidationResult.ok();
    final first = args[0].trim().toLowerCase();
    if (!{'on', 'off', 'modo', 'estado'}.contains(first)) {
      return ValidationResult.fail(
        'Subcomando "$first" inválido para .auto.',
        hint: hint,
      );
    }
    if (first == 'modo' && args.length < 2) {
      return const ValidationResult.fail(
        'Indica el formato: texto o voz.',
        hint: hint,
      );
    }
    return const ValidationResult.ok();
  }
}
