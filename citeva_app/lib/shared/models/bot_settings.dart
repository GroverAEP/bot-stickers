import 'package:equatable/equatable.dart';
import 'json_parsers.dart';

class BotSettings extends Equatable {
  const BotSettings({
    this.chatId,
    this.prefijo = '.',
    this.soloMiChat = true,
    this.permitirPropietarioEnOtrosChats = true,
    this.permitirPropietarioEnGrupos = true,
    this.enviarAudio = true,
    this.maxSegundos = 300,
    this.audioStickerSegundos = 300,
    this.packSegundos = 5,
    this.calidadSticker = 40,
    this.fpsSticker = 12,
    this.modoAspecto = 'aspect',
    this.kickVotos = 15,
    this.kickMinutos = 60,
    this.accesoMinutos = 60,
    this.revisionMinutos = 5,
    this.avisosEncuesta = false,
    this.ollamaUrl = 'http://127.0.0.1:11434',
    this.ollamaModelo = 'gemma3:1b',
    this.iaPrompt =
        'Eres Cite, un personaje neutral, alegre y carismático, siempre entusiasmado. Responde de forma natural y limita cada respuesta a un máximo de 25 palabras.',
    this.iaMaxPalabras = 25,
    this.iaNumCtx = 1024,
    this.iaNumThread = 2,
    this.iaKeepAlive = '2m',
  });

  final String? chatId;
  final String prefijo;
  final bool soloMiChat;
  final bool permitirPropietarioEnOtrosChats;
  final bool permitirPropietarioEnGrupos;
  final bool enviarAudio;
  final int maxSegundos;
  final int audioStickerSegundos;
  final int packSegundos;
  final int calidadSticker;
  final int fpsSticker;
  final String modoAspecto;

  // Ajustes de encuestas (.kick / .autorizar / .revision)
  final int kickVotos;
  final int kickMinutos;
  final int accesoMinutos;
  final int revisionMinutos;
  final bool avisosEncuesta;

  // Ajustes globales de IA / Ollama (.ajustes ia_* y .ollama)
  final String ollamaUrl;
  final String ollamaModelo;
  final String iaPrompt;
  final int iaMaxPalabras;
  final int iaNumCtx;
  final int iaNumThread;
  final String iaKeepAlive;

  BotSettings copyWith({
    String? chatId,
    bool clearChatId = false,
    String? prefijo,
    bool? soloMiChat,
    bool? permitirPropietarioEnOtrosChats,
    bool? permitirPropietarioEnGrupos,
    bool? enviarAudio,
    int? maxSegundos,
    int? audioStickerSegundos,
    int? packSegundos,
    int? calidadSticker,
    int? fpsSticker,
    String? modoAspecto,
    int? kickVotos,
    int? kickMinutos,
    int? accesoMinutos,
    int? revisionMinutos,
    bool? avisosEncuesta,
    String? ollamaUrl,
    String? ollamaModelo,
    String? iaPrompt,
    int? iaMaxPalabras,
    int? iaNumCtx,
    int? iaNumThread,
    String? iaKeepAlive,
  }) {
    return BotSettings(
      chatId: clearChatId ? null : (chatId ?? this.chatId),
      prefijo: prefijo ?? this.prefijo,
      soloMiChat: soloMiChat ?? this.soloMiChat,
      permitirPropietarioEnOtrosChats: permitirPropietarioEnOtrosChats ??
          this.permitirPropietarioEnOtrosChats,
      permitirPropietarioEnGrupos:
          permitirPropietarioEnGrupos ?? this.permitirPropietarioEnGrupos,
      enviarAudio: enviarAudio ?? this.enviarAudio,
      maxSegundos: maxSegundos ?? this.maxSegundos,
      audioStickerSegundos: audioStickerSegundos ?? this.audioStickerSegundos,
      packSegundos: packSegundos ?? this.packSegundos,
      calidadSticker: calidadSticker ?? this.calidadSticker,
      fpsSticker: fpsSticker ?? this.fpsSticker,
      modoAspecto: modoAspecto ?? this.modoAspecto,
      kickVotos: kickVotos ?? this.kickVotos,
      kickMinutos: kickMinutos ?? this.kickMinutos,
      accesoMinutos: accesoMinutos ?? this.accesoMinutos,
      revisionMinutos: revisionMinutos ?? this.revisionMinutos,
      avisosEncuesta: avisosEncuesta ?? this.avisosEncuesta,
      ollamaUrl: ollamaUrl ?? this.ollamaUrl,
      ollamaModelo: ollamaModelo ?? this.ollamaModelo,
      iaPrompt: iaPrompt ?? this.iaPrompt,
      iaMaxPalabras: iaMaxPalabras ?? this.iaMaxPalabras,
      iaNumCtx: iaNumCtx ?? this.iaNumCtx,
      iaNumThread: iaNumThread ?? this.iaNumThread,
      iaKeepAlive: iaKeepAlive ?? this.iaKeepAlive,
    );
  }

  factory BotSettings.fromJson(Map<String, dynamic> json, {String? chatId}) {
    final kick = asJsonMap(json['kick']);
    return BotSettings(
      chatId: chatId ?? json['chat']?.toString(),
      prefijo: asString(json['prefijo'] ?? json['atajo'], '.'),
      soloMiChat: asBool(json['soloMiChat'], true),
      permitirPropietarioEnOtrosChats:
          asBool(json['permitirPropietarioEnOtrosChats'], true),
      permitirPropietarioEnGrupos:
          asBool(json['permitirPropietarioEnGrupos'], true),
      enviarAudio: asBool(json['enviarAudio'], true),
      maxSegundos: asInt(json['maxSegundos'], 300),
      audioStickerSegundos: asInt(json['audioStickerSegundos'], 300),
      packSegundos: asInt(json['packSegundos'], 5),
      calidadSticker: asInt(json['calidadSticker'], 40),
      fpsSticker: asInt(json['fpsSticker'], 12),
      modoAspecto: asString(json['modoAspecto'], 'aspect'),
      kickVotos: asInt(json['votos'] ?? kick['votos'], 15),
      kickMinutos: asInt(json['minutos'] ?? kick['minutos'], 60),
      accesoMinutos: asInt(json['accesoMinutos'] ?? kick['accesoMinutos'], 60),
      revisionMinutos:
          asInt(json['revisionMinutos'] ?? kick['revisionMinutos'], 5),
      avisosEncuesta: asBool(json['avisos'] ?? kick['avisos'], false),
      ollamaUrl: asString(json['ollamaUrl'], 'http://127.0.0.1:11434'),
      ollamaModelo: asString(json['ollamaModelo'], 'gemma3:1b'),
      iaPrompt: asString(
        json['iaPrompt'],
        'Eres Cite, un personaje neutral, alegre y carismático, siempre entusiasmado. Responde de forma natural y limita cada respuesta a un máximo de 25 palabras.',
      ),
      iaMaxPalabras: asInt(json['iaMaxPalabras'], 25),
      iaNumCtx: asInt(json['iaNumCtx'], 1024),
      iaNumThread: asInt(json['iaNumThread'], 2),
      iaKeepAlive: asString(json['iaKeepAlive'], '2m'),
    );
  }

  Map<String, dynamic> toJson() => {
        if (chatId != null) 'chat': chatId,
        'prefijo': prefijo,
        'atajo': prefijo,
        'soloMiChat': soloMiChat,
        'permitirPropietarioEnOtrosChats': permitirPropietarioEnOtrosChats,
        'permitirPropietarioEnGrupos': permitirPropietarioEnGrupos,
        'enviarAudio': enviarAudio,
        'maxSegundos': maxSegundos,
        'audioStickerSegundos': audioStickerSegundos,
        'packSegundos': packSegundos,
        'calidadSticker': calidadSticker,
        'fpsSticker': fpsSticker,
        'modoAspecto': modoAspecto,
        'votos': kickVotos,
        'minutos': kickMinutos,
        'accesoMinutos': accesoMinutos,
        'revisionMinutos': revisionMinutos,
        'avisos': avisosEncuesta,
        'ollamaUrl': ollamaUrl,
        'ollamaModelo': ollamaModelo,
        'iaPrompt': iaPrompt,
        'iaMaxPalabras': iaMaxPalabras,
        'iaNumCtx': iaNumCtx,
        'iaNumThread': iaNumThread,
        'iaKeepAlive': iaKeepAlive,
      };

  @override
  List<Object?> get props => [
        chatId,
        prefijo,
        soloMiChat,
        permitirPropietarioEnOtrosChats,
        permitirPropietarioEnGrupos,
        enviarAudio,
        maxSegundos,
        audioStickerSegundos,
        packSegundos,
        calidadSticker,
        fpsSticker,
        modoAspecto,
        kickVotos,
        kickMinutos,
        accesoMinutos,
        revisionMinutos,
        avisosEncuesta,
        ollamaUrl,
        ollamaModelo,
        iaPrompt,
        iaMaxPalabras,
        iaNumCtx,
        iaNumThread,
        iaKeepAlive,
      ];
}
