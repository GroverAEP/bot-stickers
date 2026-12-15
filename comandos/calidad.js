// .calidad / .hd / .nitido — Mejora la calidad de un sticker WebP.
//
// No recupera información que el sticker original ya perdió, pero re-codifica
// con calidad alta, escala hasta 512 px, conserva transparencia/animación y
// puede aplicar enfoque. También acepta imágenes y videos como origen.
import {
  downloadMediaMessage,
  generateWAMessage,
  prepareWAMessageMedia,
  normalizeMessageContent
} from '@whiskeysockets/baileys'
import config from '../config.js'
import { objetivoMedia } from '../utils/media-message.js'
import { esStickerAnimado } from '../utils/sticker-convert.js'
import { mejorarSticker } from '../utils/sticker-mejorar.js'
import {
  instalarParcheStickerConAudio,
  marcarStickerConAudio,
  guardarAudioEnCache,
  descargarAudioDeSticker,
  audioDeSticker,
  agregarStreamingSidecar
} from '../utils/sound-sticker.js'
import { agregarHashAudioAWebp } from '../utils/sticker-maker.js'
import { crearEstado } from '../utils/estado.js'
import { extraerAudioOpus } from './mix.js'

export const nombre = ['calidad', 'hd', 'mejorar', 'upscale', 'nitido', 'sharp', 'enfoque', 'restaurar']

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || ''
}

function ayuda(p) {
  return `💎 *${p}calidad* — Mejora la calidad de un sticker\n\n` +
    `• *${p}hd* — Responde a un sticker, imagen o video y lo re-codifica en alta calidad.\n` +
    `• *${p}nitido* — Igual que *${p}hd* pero aplica más enfoque.\n` +
    `• *${p}calidad suave* — Solo mejora la codificación, sin enfoque.\n` +
    `• *${p}calidad fuerte* — Enfoque intenso para stickers borrosos.\n\n` +
    `_Conserva transparencia, animación y el audio si es un Sound Sticker._\n` +
    `_No puede recuperar detalles que el sticker original ya perdió._`
}

function modoNitidez(texto, comando) {
  if (/\b(suave|soft|natural)\b/i.test(texto)) return 'suave'
  if (/\b(fuerte|sharp|max|maximo|máximo)\b/i.test(texto)) return 'fuerte'
  if (['nitido', 'sharp', 'enfoque', 'restaurar'].includes(comando)) return 'fuerte'
  return 'media'
}

function argumentos(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  return sinPrefijo.split(/\s+/).filter(Boolean)
}

/**
 * Envía el sticker mejorado. Si hay audio, lo adjunta como Sound Sticker
 * usando el mismo formato que WhatsApp espera.
 */
async function enviarMejorado(sock, jid, stickerBuffer, {
  animado = false,
  audioBuffer = null,
  audioSegundos = 0,
  quoted = null
} = {}) {
  if (!audioBuffer?.length) {
    return sock.sendMessage(jid, {
      sticker: stickerBuffer,
      isAnimated: animado
    }, quoted ? { quoted } : undefined)
  }

  const stickerConHash = await agregarHashAudioAWebp(stickerBuffer, audioBuffer).catch((err) => {
    console.error('calidad: no se pudo añadir sound-sha256:', err)
    return stickerBuffer
  })

  const waMsg = await generateWAMessage(jid, {
    sticker: stickerConHash,
    isAnimated: animado,
    width: 512,
    height: 512
  }, {
    userJid: sock.authState.creds.me.id,
    upload: sock.waUploadToServer,
    quoted
  })

  const stickerMsg = waMsg.message?.stickerMessage
  if (stickerMsg) {
    stickerMsg.isAnimated = animado
    stickerMsg.contextInfo = stickerMsg.contextInfo || {}
    stickerMsg.stickerSentTs = Date.now()
    stickerMsg.isAvatar = false
    stickerMsg.isAiSticker = false
    stickerMsg.isLottie = false
    stickerMsg.accessibilityLabel = stickerMsg.accessibilityLabel || ''
  }

  const { audioMessage } = await prepareWAMessageMedia({
    audio: audioBuffer,
    mimetype: 'audio/ogg; codecs=opus',
    ptt: false,
    seconds: Math.max(1, Math.round(audioSegundos || 1))
  }, { upload: sock.waUploadToServer })

  if (audioMessage) {
    await agregarStreamingSidecar(audioMessage, audioBuffer)
    audioMessage.contextInfo = audioMessage.contextInfo || {}
    delete audioMessage.ptt
  }

  marcarStickerConAudio(waMsg.message, audioMessage)
  if (waMsg.key?.id) guardarAudioEnCache(waMsg.key.id, audioBuffer)
  if (stickerMsg?.fileSha256) guardarAudioEnCache(stickerMsg.fileSha256, audioBuffer)

  await sock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id })
  return waMsg
}

export async function ejecutar(sock, msg) {
  instalarParcheStickerConAudio()

  const jid = msg.key.remoteJid
  const p = config.prefijo
  const args = argumentos(msg, p)
  const comando = (args[0] || '').toLowerCase()
  const nitidez = modoNitidez(textoDe(msg), comando)

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  const { target } = objetivoMedia(msg)
  const contenido = normalizeMessageContent(target.message) || target.message || {}

  const sticker = contenido.stickerMessage
  const imagen = contenido.imageMessage
  const video = contenido.videoMessage || contenido.ptvMessage

  if (!sticker && !imagen && !video) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  let tipo = 'sticker'
  let animado = false
  let duracion = 0
  let audioBuffer = null
  let audioSegundos = 0

  if (sticker) {
    animado = !!sticker.isAnimated
  } else if (imagen) {
    tipo = 'imagen'
  } else {
    tipo = 'video'
    animado = true
    duracion = Math.min(
      Number(video.seconds || 0) || (config.maxSegundos || 300),
      config.maxSegundos || 300
    )
  }

  try {
    await progreso('⏳ Mejorando calidad del sticker...')

    const buffer = await downloadMediaMessage(target, 'buffer', {})
    if (!buffer?.length) {
      return progreso('❌ No pude descargar el sticker o medio.')
    }

    if (sticker) {
      animado = esStickerAnimado(buffer, sticker)
      audioBuffer = await descargarAudioDeSticker(target).catch(() => null)
      const protoAudio = audioDeSticker(target.message)
      audioSegundos = Number(protoAudio?.seconds || 0)
    } else if (tipo === 'video') {
      const limiteAudio = Math.min(duracion, config.audioStickerSegundos || duracion, 30)
      audioBuffer = await extraerAudioOpus(buffer, limiteAudio).catch(() => null)
      audioSegundos = limiteAudio
    }

    const mejorado = await mejorarSticker(buffer, {
      tipo,
      animado,
      nitidez,
      modoAspecto: config.modoAspecto || 'aspect',
      duracion,
      fps: config.fpsSticker || 15
    })

    if (!mejorado?.length) {
      return progreso('❌ No pude mejorar la calidad del sticker.')
    }

    await progreso('✅ Calidad mejorada. Enviando...')

    await enviarMejorado(sock, jid, mejorado, {
      animado,
      audioBuffer,
      audioSegundos,
      quoted: msg
    })

    return progreso(audioBuffer?.length
      ? '✅ Sound sticker mejorado y enviado.'
      : '✅ Sticker mejorado y enviado.')
  } catch (err) {
    console.error('Error en comando calidad:', err)
    return progreso('❌ Ocurrió un error al mejorar el sticker.')
  }
}
