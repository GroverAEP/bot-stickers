export default {
  prefijo: '.',
  // La atribución de los stickers está fijada internamente como "Citeva".
  // No se configura aquí para preservar la identidad del creador.
  // true = el bot SOLO responde en tu chat personal (el chat contigo mismo "Tú").
  // Ignora grupos y chats de otras personas.
  soloMiChat: true,
  // Opcional: número usado solo si npm start se ejecuta sin terminal interactiva.
  // En Termux, el bot preguntará el método de vinculación al iniciar.
  numeroParaCodigo: '',
  // Muestra en consola cada mensaje recibido (útil para diagnosticar). Ponlo en false cuando todo funcione.
  debug: true,
  // Enviar el audio del video después del sticker (solo comando .s)
  enviarAudio: true,
  // Duración máxima del video (segundos)
  maxSegundos: 300,
  // Segundos de audio que se incluyen en el sticker con sonido (.mix)
  audioStickerSegundos: 300,
  // Calidad del sticker con sonido (0-100). Más bajo = más liviano.
  calidadSticker: 40,
  // FPS constante para videos convertidos a sticker (1-30). Más FPS = movimiento más fluido y archivo más pesado.
  fpsSticker: 12,
  // Modo de aspecto para stickers:
  // 'aspect' = mantiene la proporción real del video sin franjas vacías (ej: 512x292)
  // 'crop'   = recorta al centro a formato cuadrado 1:1 (512x512)
  // 'full'   = centra en cuadro 512x512 con márgenes transparentes
  modoAspecto: 'aspect'
}
