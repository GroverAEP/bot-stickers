// Caché en memoria del último medio audiovisual recibido por chat.
// Permite usar comandos como .mix sin necesidad de citar el video: se guarda
// el último video/imagen y se reutiliza durante unos minutos.
const TTL = 15 * 60 * 1000 // 15 minutos
const cache = new Map() // jid -> { key, message, ts }

function esMedia(m = {}) {
  return !!(
    m.videoMessage ||
    m.ptvMessage ||
    m.imageMessage ||
    (m.documentMessage && /^(video|image)\//i.test(m.documentMessage.mimetype || ''))
  )
}

/** Guarda el mensaje si contiene un video o imagen. */
export function registrarMedia(msg) {
  const jid = msg?.key?.remoteJid
  const m = msg?.message
  if (!jid || !m || !esMedia(m)) return

  cache.set(jid, {
    key: { ...msg.key },
    message: m,
    ts: Date.now()
  })

  // Limpieza básica para no crecer indefinidamente.
  if (cache.size > 200) {
    const ahora = Date.now()
    for (const [chat, entrada] of cache) {
      if (ahora - entrada.ts > TTL) cache.delete(chat)
    }
  }
}

/** Devuelve el último medio registrado en el chat (o null si expiró). */
export function obtenerUltimoMedia(jid) {
  const entrada = cache.get(jid)
  if (!entrada) return null
  if (Date.now() - entrada.ts > TTL) {
    cache.delete(jid)
    return null
  }
  return entrada
}
