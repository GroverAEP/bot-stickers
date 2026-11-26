import { execSync } from 'child_process'

// En Termux, FFmpeg se instala con `pkg install ffmpeg`. Evitamos ffmpeg-static:
// no distribuye binarios Android y su postinstall suele fallar en ARM64.
function resolverFFmpeg() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH
  try {
    execSync('ffmpeg -version', { stdio: 'ignore' })
    return 'ffmpeg'
  } catch {}
  throw new Error('FFmpeg no está disponible. En Termux ejecuta: pkg install ffmpeg')
}

export const FFMPEG_PATH = resolverFFmpeg()
process.env.FFMPEG_PATH = FFMPEG_PATH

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
