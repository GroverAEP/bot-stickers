import { downloadMediaMessage } from '@whiskeysockets/baileys'
import config from '../config.js'
import { objetivoMedia, obtenerMedia } from '../utils/media-message.js'

export const nombre = ['showme', 'veruna', 'veronce', 'viewonce']

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const { target } = objetivoMedia(msg)

  // Si se responde a un mensaje "ver una vez", el medio viaja en el citado;
  // si no, se intenta leer el propio mensaje (por si es el medio directo).
  const contenido = obtenerMedia(target.message) || obtenerMedia(msg.message)

  if (!contenido) {
    return sock.sendMessage(jid, {
      text: `Responde a una imagen, video o audio de una sola visualización con *${config.prefijo}showme*.`
    }, { quoted: msg })
  }

  try {
    // La URL de los mensajes "ver una vez" expira rápido. Baileys pide al
    // dispositivo que re-suba el medio ante un 404/410 y vuelve a descargarlo.
    const contextoDescarga = typeof sock.updateMediaMessage === 'function'
      ? {
          reuploadRequest: mensaje => sock.updateMediaMessage(mensaje),
          logger: { info: () => {} }
        }
      : undefined
    const buffer = await downloadMediaMessage(target, 'buffer', {}, contextoDescarga)
    if (!buffer?.length) throw new Error('No se pudo descargar el medio')

    const mimetype = contenido.media.mimetype || ''

    if (contenido.tipo === 'image') {
      return sock.sendMessage(jid, {
        image: buffer,
        mimetype: mimetype || 'image/jpeg'
      }, { quoted: msg })
    }
    if (contenido.tipo === 'video') {
      return sock.sendMessage(jid, {
        video: buffer,
        mimetype: mimetype || 'video/mp4'
      }, { quoted: msg })
    }
    return sock.sendMessage(jid, {
      audio: buffer,
      mimetype: mimetype || 'audio/ogg; codecs=opus',
      ptt: !!contenido.media.ptt
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando showme:', err)
    return sock.sendMessage(jid, {
      text: '❌ No pude recuperar ese contenido. Debe estar disponible en la conversación.'
    }, { quoted: msg })
  }
}
