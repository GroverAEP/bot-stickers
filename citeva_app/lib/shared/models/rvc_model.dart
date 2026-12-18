import 'package:equatable/equatable.dart';

import 'json_parsers.dart';

class RvcModel extends Equatable {
  const RvcModel({
    required this.nombre,
    required this.etiqueta,
    this.archivo = '',
    this.indice = '',
    this.sizeBytes = 0,
    this.predeterminado = false,
  });

  final String nombre;
  final String etiqueta;
  final String archivo;
  final String indice;
  final int sizeBytes;
  final bool predeterminado;

  bool get tieneIndice => indice.isNotEmpty;

  String get tamanoLegible {
    if (sizeBytes <= 0) return '';
    const mb = 1024 * 1024;
    if (sizeBytes >= mb) {
      return '${(sizeBytes / mb).toStringAsFixed(1)} MB';
    }
    return '${(sizeBytes / 1024).toStringAsFixed(0)} KB';
  }

  factory RvcModel.fromJson(Map<String, dynamic> json) => RvcModel(
        nombre: asString(json['nombre']),
        etiqueta: asString(json['etiqueta'] ?? json['nombre']),
        archivo: asString(json['archivo']),
        indice: asString(json['indice']),
        sizeBytes: asInt(json['sizeBytes']),
        predeterminado: asBool(json['predeterminado']),
      );

  @override
  List<Object?> get props => [
        nombre,
        etiqueta,
        archivo,
        indice,
        sizeBytes,
        predeterminado,
      ];
}
