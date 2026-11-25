// Debe importarse PRIMERO.
import ffmpegPath from 'ffmpeg-static'
import fs from 'fs'

// Prioriza ruta del sistema (e.g. en Termux o entornos personalizados) o ffmpeg-static si existe
if (!process.env.FFMPEG_PATH) {
  if (ffmpegPath && fs.existsSync(ffmpegPath)) {
    process.env.FFMPEG_PATH = ffmpegPath
  } else {
    process.env.FFMPEG_PATH = 'ffmpeg'
  }
}

// libsignal imprime "Bad MAC / Failed to decrypt / Session error" con console.*;
// son mensajes viejos que no se pueden descifrar y no afectan al bot. Se silencian.
const ruido = /Bad MAC|Failed to decrypt|Session error|Closing open session|Closing session|Opening session|Removing old closed session|SessionEntry|_chains|registrationId|currentRatchet|indexInfo|pendingPreKey/i
for (const nivel of ['log', 'info', 'warn', 'error']) {
  const original = console[nivel].bind(console)
  console[nivel] = (...args) => {
    const texto = args.map(a => (typeof a === 'string' ? a : a?.message || '')).join(' ')
    if (ruido.test(texto)) return
    original(...args)
  }
}
