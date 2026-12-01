import { downloadMediaMessage } from '@whiskeysockets/baileys'
import config from '../config.js'
import { descargarAudioDeSticker } from '../utils/sound-sticker.js'
import { stickerAVideo, esStickerAnimado } from '../utils/sticker-convert.js'
import { crearEstado } from '../utils/estado.js'

export const nombre = ['tovideo', 'tomp4', 'tovid']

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
      text: `🎬 *Sticker a video*\n\n` +
        `Responde a un sticker con *${p}tovideo* para convertirlo en video MP4.\n` +
        `_Si es un Sound Sticker, se incluye su audio._`
    }, { quoted: msg })
  }

  try {
    await progreso('⏳ Convirtiendo sticker a video MP4...')
    const stickerBuffer = await downloadMediaMessage(target, 'buffer', {})
    if (!stickerBuffer) {
      return progreso('❌ No se pudo descargar el sticker.')
    }

    let audioBuffer = await descargarAudioDeSticker(target).catch(() => null)
    if (!audioBuffer && ctx?.stanzaId) {
      audioBuffer = await descargarAudioDeSticker({
        key: { id: ctx.stanzaId },
        message: quoted
      }).catch(() => null)
    }

    const animado = esStickerAnimado(stickerBuffer, sticker)

    if (config.debug) {
      console.log(
        `[tovideo] Sticker: ${stickerBuffer.length} bytes | ` +
        `Animado: ${animado} | Audio: ${audioBuffer ? audioBuffer.length + ' bytes' : 'NO'}`
      )
    }

    const video = await stickerAVideo(stickerBuffer, { audioBuffer, animado })
    if (!video) {
      return progreso('❌ No se pudo generar el video a partir del sticker.')
    }

    const caption = audioBuffer
      ? '🎬 *Sticker convertido a video con audio*'
      : animado
        ? '🎬 *Sticker animado convertido a video*'
        : '🎬 *Sticker convertido a video*'

    await progreso('✅ Video generado. Enviando...')
    return sock.sendMessage(jid, {
      video,
      mimetype: 'video/mp4',
      caption
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando tovideo:', err)
    return progreso('❌ Error al procesar el sticker.')
  }
}
