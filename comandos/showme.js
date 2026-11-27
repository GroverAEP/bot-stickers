import { downloadMediaMessage } from '@whiskeysockets/baileys'
import config from '../config.js'
import { objetivoMedia, obtenerMedia } from '../utils/media-message.js'

export const nombre = ['showme', 'veruna', 'veronce', 'viewonce']

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const { target } = objetivoMedia(msg)
  const contenido = obtenerMedia(target.message)

  if (!contenido) {
    return sock.sendMessage(jid, {
      text: `Responde a una imagen, video o audio de una sola visualización con *${config.prefijo}showme*.`
    }, { quoted: msg })
  }

  try {
    await sock.sendMessage(jid, { text: '⏳ Recuperando el contenido…' }, { quoted: msg })
    // La URL de mensajes "ver una vez" expira con frecuencia. Baileys pide al
    // dispositivo que re-suban el medio ante un 404/410 y vuelve a descargarlo.
    const contextoDescarga = typeof sock.updateMediaMessage === 'function'
      ? {
          reuploadRequest: mensaje => sock.updateMediaMessage(mensaje),
          logger: { info: () => {} }
        }
      : undefined
    const buffer = await downloadMediaMessage(target, 'buffer', {}, contextoDescarga)
    if (!buffer?.length) throw new Error('No se pudo descargar el medio')

    if (contenido.tipo === 'image') {
      return sock.sendMessage(jid, { image: buffer, mimetype: contenido.media.mimetype || 'image/jpeg' }, { quoted: msg })
    }
    if (contenido.tipo === 'video') {
      return sock.sendMessage(jid, { video: buffer, mimetype: contenido.media.mimetype || 'video/mp4' }, { quoted: msg })
    }
    return sock.sendMessage(jid, {
      audio: buffer,
      mimetype: contenido.media.mimetype || 'audio/ogg; codecs=opus',
      ptt: !!contenido.media.ptt
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando showme:', err)
    return sock.sendMessage(jid, { text: '❌ No pude recuperar ese contenido. Debe estar disponible en la conversación.' }, { quoted: msg })
  }
}
