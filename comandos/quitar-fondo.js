import {
  downloadMediaMessage,
  generateWAMessage,
  prepareWAMessageMedia,
  normalizeMessageContent
} from '@whiskeysockets/baileys'
import config from '../config.js'
import { objetivoMedia } from '../utils/media-message.js'
import { esStickerAnimado } from '../utils/sticker-convert.js'
import { quitarFondoImagen, quitarFondoAnimado } from '../utils/quitar-fondo.js'
import { crearStickerDeImagen, agregarExifAWebp, agregarHashAudioAWebp } from '../utils/sticker-maker.js'
import {
  instalarParcheStickerConAudio,
  marcarStickerConAudio,
  guardarAudioEnCache,
  descargarAudioDeSticker,
  audioDeSticker,
  agregarStreamingSidecar
} from '../utils/sound-sticker.js'
import { crearEstado } from '../utils/estado.js'
import { extraerAudioOpus } from './mix.js'

export const nombre = ['quitarfondo', 'sinfondo', 'nofondo', 'removerfondo', 'bgremove']

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || ''
}

function ayuda(p) {
  return `🎨 *${p}quitarfondo* — Quita el fondo de una imagen o sticker\n\n` +
    `• Responde a una *imagen*, *sticker* o *video* con el comando.\n` +
    `• Usa el modelo de detección de fondo transparente (Xenova/modnet).\n` +
    `• El resultado conserva transparencia y, si el origen es un Sound Sticker, conserva el audio.\n\n` +
    `_Tip: para un sticker animado usa un FPS menor y máximo frames (por defecto 10 FPS / 60 frames)._\n` +
    `_Para un fondo verde/purple conviene probar ${p}hd sobre el resultado si queda borroso._`
}

function argumentos(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  return sinPrefijo.split(/\s+/).filter(Boolean)
}

export async function ejecutar(sock, msg) {
  instalarParcheStickerConAudio()

  const jid = msg.key.remoteJid
  const p = config.prefijo
  const args = argumentos(msg, p)
  const comando = (args[0] || '').toLowerCase()
  const fpsArg = Number(args[1] || 10)
  const maxFramesArg = Number(args[2] || 60)
  const fpsFinal = Number.isFinite(fpsArg) && fpsArg > 0 ? Math.min(30, Math.round(fpsArg)) : 10
  const maxFramesFinal = Number.isFinite(maxFramesArg) && maxFramesArg > 0 ? Math.min(300, Math.round(maxFramesArg)) : 60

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
    return progreso(ayuda(p))
  }

  let tipo = 'sticker'
  let animado = false
  let buffer = null

  try {
    await progreso('⏳ Descargando contenido para quitar fondo...')

    buffer = await downloadMediaMessage(target, 'buffer', {})
    if (!buffer?.length) throw new Error('Contenido vacío')

    if (sticker) {
      animado = esStickerAnimado(buffer, sticker)
      tipo = animado ? 'sticker-animado' : 'sticker'
    } else if (imagen) {
      tipo = 'imagen'
    } else if (video) {
      tipo = 'video'
      animado = true
    }

    let stickerWebp = null

    if (animado) {
      await progreso(`⏳ Quita fondo: procesando frames (${fpsFinal} FPS / ${maxFramesFinal} frames)...`)
      stickerWebp = await quitarFondoAnimado(buffer, { fps: fpsFinal, maxFrames: maxFramesFinal })
      if (!stickerWebp?.length) throw new Error('No se pudo quitar el fondo del sticker animado')
      stickerWebp = await agregarExifAWebp(stickerWebp, { categories: ['✨', '🎨', '⭐'] })
    } else {
      const fondo = await quitarFondoImagen(buffer)
      if (!fondo?.length) throw new Error('No se pudo quitar el fondo')
      stickerWebp = await crearStickerDeImagen(fondo, 'aspect', { categories: ['✨', '🎨', '⭐'] })
      if (!stickerWebp?.length) throw new Error('No se pudo convertir el fondo transparente a sticker')
    }

    let audioBuffer = null
    let audioSegundos = 0

    if (sticker) {
      audioBuffer = await descargarAudioDeSticker(target).catch(() => null)
      audioSegundos = Number(audioDeSticker(target.message)?.seconds || 0) || 0
    }

    if (!audioBuffer?.length && (tipo === 'video' || tipo === 'sticker-animado')) {
      const duracion = tipo === 'video'
        ? Math.min(Number(video?.seconds || 0) || 10, config.maxSegundos || 300, 30)
        : 10
      audioBuffer = await extraerAudioOpus(buffer, duracion).catch(() => null)
      audioSegundos = duracion
    }

    if (stickerWebp?.length) {
      await progreso(
        audioBuffer?.length
          ? '✅ Fondo quitado y audio preparado. Enviando Sound Sticker...'
          : '✅ Fondo quitado. Enviando sticker...'
      )

      if (audioBuffer?.length) {
        const stickerConHash = await agregarHashAudioAWebp(stickerWebp, audioBuffer).catch((err) => {
          console.error('quitar-fondo: no se pudo añadir sound-sha256:', err)
          return stickerWebp
        })

        const waMsg = await generateWAMessage(jid, {
          sticker: stickerConHash,
          isAnimated: animado,
          width: 512,
          height: 512
        }, {
          userJid: sock.authState.creds.me.id,
          upload: sock.waUploadToServer,
          quoted: msg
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
          seconds: Math.max(1, Math.ceil(audioSegundos || 1))
        }, { upload: sock.waUploadToServer })

        if (audioMessage) {
          await agregarStreamingSidecar(audioMessage, audioBuffer)
          delete audioMessage.ptt
        }

        marcarStickerConAudio(waMsg.message, audioMessage)

        await sock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id })

        if (waMsg.key?.id) guardarAudioEnCache(waMsg.key.id, audioBuffer)
        if (stickerMsg?.fileSha256) guardarAudioEnCache(stickerMsg.fileSha256, audioBuffer)
      } else {
        await sock.sendMessage(jid, { sticker: stickerWebp, isAnimated: animado }, { quoted: msg })
      }

      await progreso('✅ Fondo quitado correctamente.')
    } else {
      return progreso('❌ No se pudo generar el sticker sin fondo.')
    }
  } catch (err) {
    console.error('Error en comando quitarfondo:', err)
    return progreso('❌ No pude quitar el fondo.')
  }
}
