// Caché en memoria del último medio audiovisual recibido por chat.
// Permite usar comandos como .mix sin necesidad de citar el video: se guarda
// el último video/imagen y se reutiliza durante unos minutos.
//
// También guarda los medios por ID de mensaje: al citar un mensaje enviado
// por la propia cuenta, WhatsApp a veces entrega la cita sin url/directPath y
// la descarga falla. Con la copia original se puede reintentar la descarga.
import { downloadMediaMessage } from '@whiskeysockets/baileys'

const TTL = 60 * 60 * 1000 // 60 minutos
const MAX_POR_CHAT = 50
const MAX_HISTORIAL = 60
const cache = new Map() // jid -> { key, message, ts }
const cachePorId = new Map() // jid -> Map(id -> { key, message, ts })
const historial = new Map() // jid -> [{ key, message, ts, tipo, albumId }]

function esMedia(m = {}) {
  return !!(
    m.videoMessage ||
    m.ptvMessage ||
    m.imageMessage ||
    m.audioMessage ||
    (m.documentMessage && /^(video|image|audio)\//i.test(m.documentMessage.mimetype || ''))
  )
}

/** Tipo de medio del mensaje: image, video, audio o documento. */
export function tipoDeMedia(m = {}) {
  if (m.imageMessage) return 'image'
  if (m.videoMessage || m.ptvMessage) return 'video'
  if (m.audioMessage) return 'audio'
  if (m.documentMessage) {
    const mime = m.documentMessage.mimetype || ''
    if (/^image\//i.test(mime)) return 'image'
    if (/^video\//i.test(mime)) return 'video'
    if (/^audio\//i.test(mime)) return 'audio'
  }
  return null
}

/** Devuelve la parte de imagen de un mensaje (o null). */
export function imagenDeMedia(m = {}) {
  if (m.imageMessage) return m.imageMessage
  if (m.documentMessage && /^image\//i.test(m.documentMessage.mimetype || '')) {
    return m.documentMessage
  }
  return null
}

/** ID del álbum al que pertenece una imagen enviada como conjunto. */
export function albumDeMedia(m = {}) {
  const parent = m?.messageContextInfo?.messageAssociation?.parentMessageKey
  return parent?.id || null
}

/** Guarda el mensaje si contiene un video o imagen. */
export function registrarMedia(msg) {
  const jid = msg?.key?.remoteJid
  const m = msg?.message
  if (!jid || !m || !esMedia(m)) return

  const tipo = tipoDeMedia(m)
  const entrada = {
    key: { ...msg.key },
    message: m,
    ts: Date.now(),
    tipo,
    albumId: albumDeMedia(m)
  }
  cache.set(jid, entrada)
  cachePorId.set(jid, cachePorId.get(jid) || new Map())

  const id = msg?.key?.id
  if (id) {
    const porChat = cachePorId.get(jid)
    porChat.set(id, entrada)
    while (porChat.size > MAX_POR_CHAT) {
      porChat.delete(porChat.keys().next().value)
    }
  }

  // Historial ordenado de más nuevo a más antiguo (para álbumes y slideshows).
  const lista = historial.get(jid) || []
  if (!lista.some((e) => e.key?.id === id) && tipo) {
    lista.unshift(entrada)
    while (lista.length > MAX_HISTORIAL) lista.pop()
    historial.set(jid, lista)
  }

  // Limpieza básica para no crecer indefinidamente.
  if (cache.size > 200) {
    const ahora = Date.now()
    for (const [chat, entradaChat] of cache) {
      if (ahora - entradaChat.ts > TTL) cache.delete(chat)
    }
  }
}

/** Historial de medios recientes del chat (más nuevo primero). */
export function obtenerMediasRecientes(jid) {
  const lista = historial.get(jid) || []
  const ahora = Date.now()
  return lista.filter((e) => ahora - e.ts <= TTL)
}

/** Entrada del historial por ID de mensaje. */
export function obtenerMediaRecientePorId(jid, id) {
  if (!id) return null
  return obtenerMediasRecientes(jid).find((e) => e.key?.id === id) || null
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

/** Devuelve el medio original registrado con un ID de mensaje. */
export function obtenerMediaPorId(jid, id) {
  if (!jid || !id) return null
  const porChat = cachePorId.get(jid)
  if (!porChat) return null
  const entrada = porChat.get(id)
  if (!entrada) return null
  if (Date.now() - entrada.ts > TTL) {
    porChat.delete(id)
    return null
  }
  return entrada
}

/**
 * Descarga el medio de un mensaje. Si la cita viene incompleta (sin url ni
 * directPath) reintenta con la copia original guardada por ID de mensaje y,
 * si no está, pide al dispositivo original que vuelva a subir el medio.
 */
export async function descargarMediaConRespaldo(target, jid, sock = null) {
  const chat = jid || target?.key?.remoteJid
  try {
    return await downloadMediaMessage(target, 'buffer', {})
  } catch (err) {
    const original = obtenerMediaPorId(chat, target?.key?.id)
    if (original?.message) {
      try {
        return await downloadMediaMessage(
          { key: original.key, message: original.message },
          'buffer',
          {}
        )
      } catch {}
    }

    if (sock?.updateMediaMessage && target?.key && target?.message) {
      try {
        await sock.updateMediaMessage({ key: target.key, message: target.message })
        return await downloadMediaMessage(target, 'buffer', {})
      } catch {}
    }

    throw err
  }
}
