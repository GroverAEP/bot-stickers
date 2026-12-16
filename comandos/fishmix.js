// .fishmix — cambia el audio del sticker/imagen/GIF/video citado por una voz
// generada con Fish Audio a partir del texto indicado.
//
// Ejemplo: responde a un sticker con ".fishmix Hola, ¿cómo estás?" y el bot
// devuelve ese mismo visual como Sound Sticker con la voz de Fish.
import {
  downloadMediaMessage,
  normalizeMessageContent
} from '@whiskeysockets/baileys'
import config from '../config.js'
import {
  cargarConfig,
  sintetizar,
  aOggOpus,
  vozDelChat
} from '../utils/fishaudio.js'
import { duracionDeBuffer } from '../utils/edicion-video.js'
import { esStickerAnimado, stickerAVideo } from '../utils/sticker-convert.js'
import { crearStickerDeImagen } from '../utils/sticker-maker.js'
import { instalarParcheStickerConAudio } from '../utils/sound-sticker.js'
import {
  convertirVideoAStickerWebp,
  enviarStickerConAudio
} from './mix.js'

export const nombre = ['fishmix', 'fmix', 'stickervoz', 'sticker-fish']

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function textoCitado(msg = {}) {
  const m = msg.message || {}
  const ctx = m.extendedTextMessage?.contextInfo
    || m.imageMessage?.contextInfo
    || m.videoMessage?.contextInfo
    || m.documentMessage?.contextInfo
    || m.stickerMessage?.contextInfo
  const q = ctx?.quotedMessage
  return q?.conversation
    || q?.extendedTextMessage?.text
    || q?.imageMessage?.caption
    || q?.videoMessage?.caption
    || q?.documentMessage?.caption
    || ''
}

function contextoDe(message = {}) {
  return message.extendedTextMessage?.contextInfo
    || message.imageMessage?.contextInfo
    || message.videoMessage?.contextInfo
    || message.documentMessage?.contextInfo
    || message.stickerMessage?.contextInfo
}

/** Detecta el visual que se usará como sticker (sticker, imagen, GIF o video). */
function visualDe(contenido = {}) {
  if (contenido.stickerMessage) {
    return { tipo: 'sticker', media: contenido.stickerMessage }
  }
  if (contenido.imageMessage) {
    return { tipo: 'imagen', media: contenido.imageMessage }
  }
  if (contenido.videoMessage) {
    return { tipo: contenido.videoMessage.gifPlayback ? 'gif' : 'video', media: contenido.videoMessage }
  }
  if (contenido.ptvMessage) {
    return { tipo: contenido.ptvMessage.gifPlayback ? 'gif' : 'video', media: contenido.ptvMessage }
  }

  const documento = contenido.documentMessage
  if (documento) {
    const mime = documento.mimetype || ''
    if (/^image\/gif/i.test(mime)) return { tipo: 'gif', media: documento }
    if (/^image\//i.test(mime)) return { tipo: 'imagen', media: documento }
    if (/^video\//i.test(mime)) return { tipo: 'video', media: documento }
  }
  return null
}

/**
 * Prepara el WebP animado que acompañará a la voz.
 * Se exporta para poder probar la conversión sin llamar a Fish Audio.
 */
export async function prepararStickerVoz({ tipo, buffer, media = {}, audio, duracion }) {
  const modo = config.modoAspecto || 'aspect'
  const calidad = Math.max(85, Number(config.calidadSticker) || 40)
  const segundos = Math.max(1, Number(duracion) || 1)

  if (tipo === 'sticker') {
    const animado = esStickerAnimado(buffer, media)
    if (animado) return { sticker: buffer, animado: true }

    const video = await stickerAVideo(buffer, { audioBuffer: audio, animado: false })
    if (!video) throw new Error('No pude animar el sticker para darle voz.')
    const sticker = await convertirVideoAStickerWebp(
      video,
      segundos,
      calidad,
      modo,
      false,
      1,
      true
    )
    if (!sticker) throw new Error('No pude convertir el sticker a Sound Sticker.')
    return { sticker, animado: true }
  }

  if (tipo === 'imagen') {
    const base = await crearStickerDeImagen(buffer, modo)
    if (!base) throw new Error('No pude convertir la imagen a sticker.')
    const video = await stickerAVideo(base, { audioBuffer: audio, animado: false })
    if (!video) throw new Error('No pude animar la imagen para darle voz.')
    const sticker = await convertirVideoAStickerWebp(
      video,
      segundos,
      calidad,
      modo,
      false,
      1,
      true
    )
    if (!sticker) throw new Error('No pude convertir la imagen a Sound Sticker.')
    return { sticker, animado: true }
  }

  // GIF o video: se conserva el movimiento original. Si dura más que la voz,
  // se recorta para que no quede un final silencioso.
  const duracionMedia = await duracionDeBuffer(buffer)
    || Number(media.seconds || 0)
    || segundos
  const duracionVisual = Math.max(1, Math.min(duracionMedia, segundos))
  const sticker = await convertirVideoAStickerWebp(
    buffer,
    duracionVisual,
    Number(config.calidadSticker) || 40,
    modo
  )
  if (!sticker) throw new Error('No pude convertir el GIF/video a Sound Sticker.')
  return { sticker, animado: true }
}

export async function ejecutar(sock, msg) {
  instalarParcheStickerConAudio()

  const jid = msg.key.remoteJid
  const responder = (texto) => sock.sendMessage(jid, { text: texto }, { quoted: msg })

  // Texto después del comando; si no hay, se usa el texto citado.
  const completo = textoDe(msg).trim()
  const prefijo = config.prefijo
  const sinPrefijo = completo.startsWith(prefijo)
    ? completo.slice(prefijo.length).trim()
    : completo
  const partes = sinPrefijo.split(/\s+/).filter(Boolean)
  const texto = (partes.slice(1).join(' ').trim() || textoCitado(msg).trim()).trim()

  // Visual citado (o enviado junto al comando como pie de foto).
  const ctx = contextoDe(msg.message)
  const citado = ctx?.quotedMessage
  let target = msg
  let contenido = normalizeMessageContent(msg.message) || msg.message || {}
  let visual = visualDe(contenido)

  if (citado) {
    const contenidoCitado = normalizeMessageContent(citado) || citado
    const visualCitado = visualDe(contenidoCitado)
    if (visualCitado) {
      target = {
        key: {
          remoteJid: jid,
          id: ctx.stanzaId,
          participant: ctx.participant
        },
        message: citado
      }
      contenido = contenidoCitado
      visual = visualCitado
    }
  }

  if (!visual) {
    return responder(
      `🐟🎨 *${prefijo}fishmix* — sticker con voz de Fish Audio\n\n` +
      `Responde a un *sticker*, *imagen*, *GIF* o *video* con:\n` +
      `*${prefijo}fishmix <texto>*\n\n` +
      `_El visual citado se conserva y el audio se reemplaza por la voz de Fish Audio._`
    )
  }

  if (!texto) {
    return responder(`Escribe el texto para la voz. Ejemplo: *${prefijo}fishmix Hola, ¿cómo estás?*`)
  }

  try {
    const cfg = await cargarConfig()
    if (texto.length > cfg.maxCaracteres) {
      return responder(`❌ Texto muy largo (${texto.length}/${cfg.maxCaracteres} caracteres).`)
    }

    const buffer = await downloadMediaMessage(target, 'buffer', {})
    if (!buffer?.length) throw new Error('No pude descargar el sticker/imagen/GIF/video citado.')

    await sock.sendPresenceUpdate?.('recording', jid).catch(() => {})

    const voz = (await vozDelChat(jid)) ?? cfg.voz
    const mp3 = await sintetizar(texto, { voz, cfg })
    const audio = await aOggOpus(mp3)

    // Se usa la duración real completa de la voz: no se recorta el audio de
    // Fish, ni siquiera si supera el límite general de sound stickers.
    const duracionReal = await duracionDeBuffer(audio)
    const duracion = Math.max(1, duracionReal || 1)

    const { sticker, animado } = await prepararStickerVoz({
      tipo: visual.tipo,
      buffer,
      media: visual.media,
      audio,
      duracion
    })

    await enviarStickerConAudio(sock, jid, {
      sticker,
      audio,
      segundos: duracion,
      animado,
      quoted: msg
    })
  } catch (err) {
    console.error('Error en fishmix:', err)
    await responder(`❌ ${err?.message || 'No pude crear el sticker con la voz de Fish Audio.'}`)
  }
}
