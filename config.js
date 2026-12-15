export default {
  prefijo: '.',
  // La atribución de los stickers está fijada internamente como "Citeva".
  // No se configura aquí para preservar la identidad del creador.
  // false = responde en tu chat personal, en chats privados y en grupos.
  // Siempre limitado al propietario; otros usuarios solo con .add_user.
  // true = el bot SOLO responde en tu chat personal (el chat contigo mismo "Tú").
  // Ignora grupos y chats de otras personas.
  soloMiChat: false,
  // true = el propietario (la cuenta que ejecuta el bot) puede usar CUALQUIER
  // comando en otros chats privados, nunca en grupos. false = solo tu chat "Tú".
  permitirPropietarioEnOtrosChats: true,
  // true = el propietario puede usar CUALQUIER comando en grupos.
  // Nadie más puede ejecutar comandos en grupos. false = los grupos se ignoran.
  permitirPropietarioEnGrupos: true,
  // Los permisos de usuarios en grupos y chats privados inician vacíos.
  // En grupos: .add_user @usuario / .delete_user @usuario.
  // En chat privado: .add_user / .delete_user (sin mención).
  // Opcional: número usado solo si npm start se ejecuta sin terminal interactiva.
  // En Termux, el bot preguntará el método de vinculación al iniciar.
  numeroParaCodigo: '',
  // Número del propietario (opcional), con código de país y sin "+".
  // Sirve para reconocer al dueño cuando el bot corre con OTRA cuenta de
  // WhatsApp (por ejemplo, en un servidor). Ej: '51999999999'.
  // Vacío = solo se reconoce al dueño por los mensajes enviados desde el
  // propio dispositivo del bot (fromMe).
  propietario: '',
  // Muestra en consola cada mensaje recibido (útil para diagnosticar). Ponlo en false cuando todo funcione.
  debug: true,
  // Enviar el audio del video después del sticker (solo comando .s)
  enviarAudio: true,
  // Duración máxima del video (segundos)
  maxSegundos: 300,
  // Solo se usa si WhatsApp rechaza un video descargado con .mp4/.video.
  // El original se intenta enviar primero, sin límite de descarga.
  maxVideoWhatsAppMb: 1900,
  // Segundos de audio que se incluyen en el sticker con sonido (.mix).
  // El formato de Sound Sticker de WhatsApp solo reproduce hasta 30 s.
  audioStickerSegundos: 30,
  // Calidad del sticker con sonido (0-100). Más bajo = más liviano.
  calidadSticker: 40,
  // FPS constante para videos convertidos a sticker (1-30). Más FPS = movimiento más fluido y archivo más pesado.
  fpsSticker: 12,
  // Modo de aspecto para stickers:
  // 'aspect' = mantiene la proporción real del video sin franjas vacías (ej: 512x292)
  // 'crop'   = recorta al centro a formato cuadrado 1:1 (512x512)
  // 'full'   = centra en cuadro 512x512 con márgenes transparentes
  modoAspecto: 'aspect',
  // Sticker packs (.pack)
  // Máximo de stickers por pack (1-60). WhatsApp admite hasta 60.
  packMaxStickers: 15,
  // Duración que se toma de cada video para el sticker animado del pack.
  packSegundos: 5,

  // Navegador para extraer cookies en descargas con yt-dlp (.video, .audio, .mixlink).
  // Opciones: 'firefox', 'chrome', 'chromium', 'brave', 'edge' o '' (vacío para auto-detectar).
  // También puedes colocar un archivo 'cookies.txt' en la carpeta raíz del bot.
  navegadorCookies: '',

  // ── Cola de comandos ───────────────────────────────────────────────
  // Cada chat ejecuta sus comandos de uno en uno (FIFO). Este límite es
  // global entre chats para que las conversiones pesadas no saturen la CPU.
  // Súbelo si tu equipo es potente; bájalo a 1 para máxima estabilidad.
  cola: {
    maxConcurrentes: 2
  },

  // ── Respaldo HTTP para generar imágenes/video sin Chromium ─────────
  // En Termux no hay Chromium/Playwright, así que .img, .furryzone y
  // .aivideo usan Pollinations por HTTP cuando gflow/Furryzone no están
  // disponibles. Las imágenes funcionan sin clave; el video necesita una
  // clave gratuita de https://enter.pollinations.ai/keys.
  generacionHttp: {
    // Vacío = lee POLLINATIONS_API_KEY del entorno.
    pollinationsKey: '',
    // Modelo de imagen de Pollinations ('' = flux).
    imagenModelo: '',
    // Modelo de video de Pollinations.
    videoModelo: 'google/veo-3.1-fast',
    // Duración del video en segundos (1-15).
    duracionVideo: 4
  },

  // ── Módulo nuevo: IA de audio/voz (.voz) ──────────────────────────
  // Hugging Face (Transformers.js) transcribe localmente con un modelo
  // Whisper cuantizado ONNX. Ollama procesa el texto con un modelo GGUF.
  // Cambio de voz y separación de pistas con la carpeta changevoice.
  changevoice: {
    // Voz RVC usada por defecto. Debe existir en changevoice/modelos/<voz>/.
    vozPorDefecto: 'miku',
    // Modelo de Demucs para separar voz e instrumental.
    // 'htdemucs' = rápido | 'htdemucs_ft' = mejor calidad (más lento).
    modeloDemucs: 'htdemucs',
    // 'auto', 'cpu:0' o 'cuda:0'.
    dispositivo: 'auto',
    // Semitonos por defecto al cambiar voz (12 para voz masculina → Miku).
    pitch: 0,
    // Duración máxima del audio a convertir (segundos). 150 s = 2:30 min.
    maxSegundos: 150
  },
  ia: {
    // Modelos Whisper pequeños y cuantizados de Hugging Face.
    // Alternativas: 'Xenova/whisper-tiny' (más liviano, ~41 MB),
    // 'Xenova/whisper-small', 'Xenova/whisper-tiny.en' (solo inglés).
    hfModelo: 'Xenova/whisper-base',
    // 'q8' = 8 bits (whisper-base ≈ 77 MB). También: 'fp16', 'fp32', 'int8'.
    hfCuantizacion: 'q8',
    // Idioma para la transcripción ('auto' para detección automática).
    hfIdioma: 'es',
    // Segundos máximos de audio que se procesan (1-600).
    maxSegundos: 60,
    // Servidor local de Ollama.
    ollamaUrl: 'http://127.0.0.1:11434',
    // Modelos ligeros ya cuantizados (GGUF). Ejemplos:
    // 'gemma3:1b' (815 MB, Q4_K_M), 'qwen2.5:0.5b' (397 MB, Q4_K_M),
    // 'llama3.2:1b' (1.3 GB, Q8_0).
    ollamaModelo: 'gemma3:1b',
    // Tiempo máximo de espera de Ollama (ms).
    ollamaTimeoutMs: 90000,
    // El prompt, el límite de palabras, el contexto, los hilos y el
    // keep_alive se configuran con `.ajustes ia_*` (global, sin reiniciar).
    // Generación de voz (.decir). Modelos MMS-TTS cuantizados de Hugging Face.
    // Español: 'Xenova/mms-tts-spa'. Inglés: 'Xenova/mms-tts-eng'.
    // Otros idiomas: 'Xenova/mms-tts-por', '-fra', '-deu', '-ita', etc.
    ttsModelo: 'Xenova/mms-tts-spa',
    ttsCuantizacion: 'q8',
    // Máximo de caracteres por nota de voz generada.
    ttsMaxCaracteres: 600,
    // true = envía el audio como nota de voz (PTT). false = audio normal.
    ttsPtt: true,
    // Perfiles de voz para el comando .vld (Miku, Teto, etc.).
    // `modelo` vacío usa el TTS base + transformación de tono.
    vld: {
      miku: { tono: 5, velocidad: 1.05, agudos: 3, eco: 0.12 },
      teto: { tono: 3, velocidad: 1.03, nasal: 2, agudos: 2, eco: 0.1 }
    },
    // Carpeta de caché de los modelos de Hugging Face.
    // Vacío = ~/.cache/bot-stickers/transformers
    cacheDir: '',
    // Fish Audio: genera notas de voz con modelos de la Voice Library.
    // La API key se lee de FISH_API_KEY si está vacía.
    fish: {
      apiKey: '',
      modelo: 's2.1-pro',       // s2.1-pro | s2.1-pro-free | s2-pro | drama-3
      voz: '',                   // reference_id por defecto
      idioma: '',                // '' = auto. Ej: 'es-MX'
      latency: 'balanced',       // 'balanced' (rápido) | 'normal' (más estable)
      velocidad: 1,              // 0.5 – 2.0
      maxCaracteres: 1000,
      ptt: true                  // true = nota de voz
    }
  }
}
