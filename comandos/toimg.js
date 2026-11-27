import { downloadMediaMessage } from '@whiskeysockets/baileys'
import config from '../config.js'
import { stickerAImagen, esStickerAnimado } from '../utils/sticker-convert.js'

export const nombre = ['toimg', 'toimage', 'stickerimg']

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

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

  await sock.sendMessage(jid, {
    text: '⏳ Convirtiendo sticker a imagen...'
  }, { quoted: msg })

  try {
    const stickerBuffer = await downloadMediaMessage(target, 'buffer', {})
    if (!stickerBuffer) {
      return sock.sendMessage(jid, { text: '❌ No se pudo descargar el sticker.' }, { quoted: msg })
    }

    const animado = esStickerAnimado(stickerBuffer, sticker)
    const imagen = await stickerAImagen(stickerBuffer)
    if (!imagen) {
      return sock.sendMessage(jid, { text: '❌ No se pudo convertir el sticker a imagen.' }, { quoted: msg })
    }

    return sock.sendMessage(jid, {
      image: imagen,
      mimetype: 'image/png',
      caption: animado
        ? '🖼️ *Primer fotograma del sticker animado*'
        : '🖼️ *Sticker convertido a imagen*'
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando toimg:', err)
    return sock.sendMessage(jid, { text: '❌ Error al procesar el sticker.' }, { quoted: msg })
  }
}
