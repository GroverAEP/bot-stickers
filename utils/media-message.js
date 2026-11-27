import { normalizeMessageContent } from '@whiskeysockets/baileys'

/** Desenvuelve mensajes efímeros o "ver una vez" hasta su contenido multimedia. */
export function normalizarMedia(message = {}) {
  return normalizeMessageContent(message) || message
}

/** Obtiene el contexto de una orden, incluso si se envió como pie de foto. */
export function contextoMedia(message = {}) {
  return message.extendedTextMessage?.contextInfo
    || message.imageMessage?.contextInfo
    || message.videoMessage?.contextInfo
    || message.audioMessage?.contextInfo
    || message.documentMessage?.contextInfo
    || message.stickerMessage?.contextInfo
    || normalizarMedia(message).extendedTextMessage?.contextInfo
}

/** Construye un mensaje descargable a partir de una cita de WhatsApp. */
export function objetivoMedia(msg) {
  const contexto = contextoMedia(msg.message)
  if (!contexto?.quotedMessage) {
    return { target: { ...msg, message: normalizarMedia(msg.message) }, contexto: null }
  }

  return {
    target: {
      key: {
        remoteJid: msg.key.remoteJid,
        id: contexto.stanzaId,
        participant: contexto.participant
      },
      message: normalizarMedia(contexto.quotedMessage)
    },
    contexto
  }
}

export function obtenerMedia(message = {}) {
  const contenido = normalizarMedia(message)
  if (contenido.imageMessage) return { tipo: 'image', media: contenido.imageMessage }
  if (contenido.videoMessage) return { tipo: 'video', media: contenido.videoMessage }
  if (contenido.audioMessage) return { tipo: 'audio', media: contenido.audioMessage }
  return null
}
