// .stickerfile — Descarga el sticker animado citado como archivo WebP.
//
// Funciona con stickers animados normales y con los enviados desde WhatsApp
// Plus (siguen siendo WebP animados dentro de WhatsApp). Sirve para guardarlos
// fuera de WhatsApp o volver a usarlos en otros chats.
import config from '../config.js'
import { downloadMediaMessage } from '@whiskeysockets/baileys'
import { crearEstado } from '../utils/estado.js'
import { contextoMedia } from '../utils/media-message.js'
import { esStickerAnimado } from '../utils/sticker-convert.js'

export const nombre = [
  'stickerfile',
  'sticker-file',
  'webp',
  'guardarsticker',
  'sacaresticker',
  'extraersticker',
  'stickerraw',
  'descargarsticker'
]

function ayuda(p) {
  return `🧩 *${p}stickerfile* — Descargar un sticker\n\n` +
    `*Uso:* responde a un sticker con *${p}stickerfile*\n\n` +
    `• Descarga el sticker original en formato WebP.\n` +
    `• Conserva la animación y el audio de los stickers animados.\n` +
    `• Funciona también con stickers de WhatsApp Plus.\n\n` +
    `_Para convertirlo a video usa *${p}tovideo*._`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  try {
    const ctx = contextoMedia(msg.message)
    const quoted = ctx?.quotedMessage

    // Prioriza el sticker citado; si el propio mensaje es un sticker, lo usa.
    let target = null
    if (quoted?.stickerMessage) {
      target = {
        key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant },
        message: quoted
      }
    } else if (msg.message?.stickerMessage) {
      target = { key: msg.key, message: msg.message }
    }

    if (!target) {
      return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
    }

    await progreso('🧩 Descargando sticker...')
    const buffer = await downloadMediaMessage(target, 'buffer', {})
    if (!buffer?.length) {
      return progreso('❌ No pude descargar el sticker.')
    }

    const sticker = target.message.stickerMessage
    const animado = esStickerAnimado(buffer, sticker)
    const nombreArchivo = `sticker_${Date.now()}.webp`

    await progreso('✅ Sticker descargado. Enviando...')
    await estado?.eliminar()

    return sock.sendMessage(jid, {
      document: buffer,
      mimetype: 'image/webp',
      fileName: nombreArchivo,
      caption: animado
        ? '🧩 *Sticker animado* (WebP con animación)'
        : '🧩 *Sticker* (WebP)'
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando stickerfile:', err)
    return progreso(`❌ Error al descargar el sticker.\n${err.message || err}`)
  }
}
