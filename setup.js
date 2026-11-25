// Debe importarse PRIMERO.
import ffmpegPath from 'ffmpeg-static'
import { execSync } from 'child_process'
import fs from 'fs'

// Prioriza el ffmpeg del sistema (Termux o Linux) si está disponible,
// ya que cuenta con soporte completo de códecs nativos (como decodificación de webp animado).
// Si no existe, usa la ruta provista por ffmpeg-static.
function resolverFFmpeg() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH
  try {
    execSync('ffmpeg -version', { stdio: 'ignore' })
    return 'ffmpeg'
  } catch {}
  if (ffmpegPath && fs.existsSync(ffmpegPath)) return ffmpegPath
  return 'ffmpeg'
}

process.env.FFMPEG_PATH = resolverFFmpeg()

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
