import { downloadMediaMessage } from '@whiskeysockets/baileys'
import config from '../config.js'
import { stickerAImagen, esStickerAnimado } from '../utils/sticker-convert.js'
import { crearEstado } from '../utils/estado.js'

export const nombre = ['toimg', 'toimage', 'stickerimg']

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.stickerMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  const target = quoted
    ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    : msg

  const sticker = target.message?.stickerMessage
  if (!sticker) {
    return sock.sendMessage(jid, {
      text: `🖼️ *Sticker a imagen*\n\n` +
        `Responde a un sticker con *${p}toimg* para convertirlo en imagen PNG.\n` +
        `_Si el sticker es animado, se envía el primer fotograma._`
    }, { quoted: msg })
  }

  try {
    await progreso('⏳ Convirtiendo sticker a imagen...')
    const stickerBuffer = await downloadMediaMessage(target, 'buffer', {})
    if (!stickerBuffer) {
      return progreso('❌ No se pudo descargar el sticker.')
    }

    const animado = esStickerAnimado(stickerBuffer, sticker)
    const imagen = await stickerAImagen(stickerBuffer)
    if (!imagen) {
      return progreso('❌ No se pudo convertir el sticker a imagen.')
    }

    await progreso('✅ Imagen generada. Enviando...')
    return sock.sendMessage(jid, {
      image: imagen,
      mimetype: 'image/png',
      caption: animado
        ? '🖼️ *Primer fotograma del sticker animado*'
        : '🖼️ *Sticker convertido a imagen*'
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando toimg:', err)
    return progreso('❌ Error al procesar el sticker.')
  }
}
