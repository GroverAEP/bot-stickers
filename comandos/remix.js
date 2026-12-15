// .remix — Reemplaza el audio de un sticker con el sonido de TikTok u otra red.
//
// Flujo: responde a un sticker (o imagen/video) con `.remix <enlace>`. El bot
// descarga solo el audio del enlace con yt-dlp, lo convierte a Opus y lo une al
// sticker original como Sound Sticker. Si el sticker es animado, se repite el
// movimiento hasta cubrir la duración del audio.
import {
  downloadMediaMessage,
  generateWAMessage,
  prepareWAMessageMedia,
  normalizeMessageContent
} from '@whiskeysockets/baileys'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import config from '../config.js'
import { descargarAudioUrl, descargarVideoUrl } from '../utils/descargas.js'
import { esStickerAnimado, stickerAVideo } from '../utils/sticker-convert.js'
import { crearStickerDeImagen, agregarHashAudioAWebp } from '../utils/sticker-maker.js'
import {
  instalarParcheStickerConAudio,
  marcarStickerConAudio,
  guardarAudioEnCache,
  agregarStreamingSidecar
} from '../utils/sound-sticker.js'
import { convertirVideoAStickerWebp, extraerAudioOpus } from './mix.js'
import { crearEstado } from '../utils/estado.js'

export const nombre = [
  'remix',
  'reemplazar',
  'reemplazar-audio',
  'cambiar-audio',
  'sticker-remix',
  'audio-remix',
  'tiktok-audio'
]

const URL_REGEX = /https?:\/\/[^\s]+/i

function textoDe(mensaje = {}) {
  const contenido = normalizeMessageContent(mensaje) || mensaje || {}
  return contenido.conversation
    || contenido.extendedTextMessage?.text
    || contenido.imageMessage?.caption
    || contenido.videoMessage?.caption
    || contenido.documentMessage?.caption
    || ''
}

function contextoDe(message = {}) {
  return message.extendedTextMessage?.contextInfo
    || message.imageMessage?.contextInfo
    || message.videoMessage?.contextInfo
    || message.audioMessage?.contextInfo
    || message.documentMessage?.contextInfo
    || message.stickerMessage?.contextInfo
}

function contenidoDe(message = {}) {
  return normalizeMessageContent(message) || message
}

function targetDe(msg, contexto) {
  if (!contexto?.quotedMessage) {
    return { target: msg, contenido: contenidoDe(msg.message) }
  }
  return {
    target: {
      key: {
        remoteJid: msg.key.remoteJid,
        id: contexto.stanzaId,
        participant: contexto.participant
      },
      message: contexto.quotedMessage
    },
    contenido: contenidoDe(contexto.quotedMessage)
  }
}

/** Detecta el contenido visual que se usará como base del sticker. */
function visualDe(contenido = {}) {
  if (contenido.stickerMessage) {
    return { tipo: 'sticker', media: contenido.stickerMessage }
  }
  if (contenido.imageMessage) {
    return { tipo: 'imagen', media: contenido.imageMessage }
  }
  if (contenido.videoMessage) {
    return { tipo: 'video', media: contenido.videoMessage }
  }
  if (contenido.ptvMessage) {
    return { tipo: 'video', media: contenido.ptvMessage }
  }
  const documento = contenido.documentMessage
  if (documento && /^image\//i.test(documento.mimetype || '')) {
    return { tipo: 'imagen', media: documento }
  }
  if (documento && /^video\//i.test(documento.mimetype || '')) {
    return { tipo: 'video', media: documento }
  }
  return null
}

function duracionAudio(buffer) {
  return new Promise((resolve) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const archivo = path.join(os.tmpdir(), `remix_audio_${id}.mp3`)
    fs.writeFileSync(archivo, buffer)

    const proceso = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      archivo
    ], { stdio: ['ignore', 'pipe', 'ignore'] })

    let salida = ''
    proceso.stdout.on('data', (trozo) => { salida += trozo.toString() })
    proceso.on('error', () => limpiar(0))
    proceso.on('close', () => {
      const segundos = Number.parseFloat(salida.trim())
      limpiar(Number.isFinite(segundos) && segundos > 0 ? segundos : 0)
    })

    function limpiar(resultado) {
      try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
      resolve(resultado)
    }
  })
}

function ayuda(p) {
  return `🎵 *${p}remix* — Sticker con audio de TikTok u otras redes\n\n` +
    `*Dos formas de usarlo:*\n` +
    `• *${p}remix <enlace>* — Crea un Sound Sticker con el video y audio del enlace.\n` +
    `• Responde a un *sticker*, imagen o video con *${p}remix <enlace>* — Conserva el visual y reemplaza su audio.\n\n` +
    `*Ejemplos:*\n` +
    `• ${p}remix https://vm.tiktok.com/XXXXXXX/\n` +
    `• ${p}remix crop https://www.tiktok.com/@usuario/video/123456\n\n` +
    `_También sirve para cambiar el sonido de un Sound Sticker ya existente._\n` +
    `_Alias: ${p}reemplazar, ${p}cambiar-audio, ${p}tiktok-audio_`
}

export async function ejecutar(sock, msg, deps = {}) {
  instalarParcheStickerConAudio()

  const bajarAudio = deps.descargarAudioUrl || descargarAudioUrl
  const bajarVideo = deps.descargarVideoUrl || descargarVideoUrl
  const bajarMedio = deps.downloadMediaMessage || downloadMediaMessage

  const jid = msg.key.remoteJid
  const p = config.prefijo
  const contexto = contextoDe(msg.message)
  const { target, contenido } = targetDe(msg, contexto)
  const visual = visualDe(contenido)

  const textoPropio = textoDe(msg.message)
  const textoCitado = contexto?.quotedMessage ? textoDe(contexto.quotedMessage) : ''
  const url = textoPropio.match(URL_REGEX)?.[0] || textoCitado.match(URL_REGEX)?.[0] || ''

  if (!url) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  let modoAspecto = config.modoAspecto || 'aspect'
  if (/\b(crop|c|cuadrado)\b/i.test(textoPropio)) modoAspecto = 'crop'
  else if (/\b(full|f|completo)\b/i.test(textoPropio)) modoAspecto = 'full'
  else if (/\b(aspect|a|aspecto)\b/i.test(textoPropio)) modoAspecto = 'aspect'

  const estado = await crearEstado(
    sock,
    jid,
    visual ? '🎧 Descargando audio del enlace...' : '🎬 Descargando video del enlace...',
    msg
  )

  try {
    const limite = Math.min(30, Math.max(
      1,
      Number(config.audioStickerSegundos) || Number(config.maxSegundos) || 300
    ))
    let segundos = 0
    let audioFuente = null
    let stickerWebp = null
    let animado = false

    if (!visual) {
      // Sin sticker citado: se crea el Sound Sticker desde el video del enlace.
      const video = await bajarVideo(url)
      if (!video?.length) {
        await estado.editar(
          '❌ No pude descargar el video. Verifica que el enlace sea público o usa un enlace directo de TikTok.'
        )
        return
      }
      segundos = Math.min(limite, Math.max(1, await duracionAudio(video) || 15))
      audioFuente = video

      await estado.editar('🎨 Creando el sticker desde el video...')
      stickerWebp = await convertirVideoAStickerWebp(
        video,
        segundos,
        config.calidadSticker ?? 40,
        modoAspecto
      )
      animado = true
    } else {
      // Con sticker/imagen citado: se conserva el visual y se cambia el audio.
      const audioMp3 = await bajarAudio(url)
      if (!audioMp3?.length) {
        await estado.editar(
          '❌ No pude descargar el audio. Verifica que el enlace sea público o usa un enlace directo de TikTok.'
        )
        return
      }
      segundos = Math.min(limite, Math.max(1, await duracionAudio(audioMp3) || 15))
      audioFuente = audioMp3

      await estado.editar('🎨 Preparando el sticker...')
      const buffer = await bajarMedio(target, 'buffer', {})
      if (!buffer?.length) throw new Error('El sticker está vacío o ya no está disponible.')

      if (visual.tipo === 'sticker') {
        animado = esStickerAnimado(buffer, visual.media)
        if (animado) {
          const video = await stickerAVideo(buffer, { audioBuffer: audioMp3, animado: true })
          if (!video) throw new Error('No se pudo preparar el sticker animado.')
          stickerWebp = await convertirVideoAStickerWebp(
            video,
            segundos,
            config.calidadSticker ?? 40,
            modoAspecto
          )
        } else {
          stickerWebp = buffer
        }
      } else if (visual.tipo === 'imagen') {
        stickerWebp = await crearStickerDeImagen(
          buffer,
          modoAspecto,
          { categories: ['⭐', '🎵', '😀'] }
        )
      } else {
        stickerWebp = await convertirVideoAStickerWebp(
          buffer,
          segundos,
          config.calidadSticker ?? 40,
          modoAspecto
        )
        animado = true
      }
    }

    if (!stickerWebp?.length) throw new Error('No se pudo generar el sticker.')

    await estado.editar('🎚️ Convirtiendo el audio...')
    const audioOgg = await extraerAudioOpus(audioFuente, segundos)
    if (!audioOgg?.length) {
      throw new Error('No se pudo convertir el audio a Opus.')
    }

    await estado.editar('📤 Enviando sticker con audio...')
    const stickerConHash = await agregarHashAudioAWebp(stickerWebp, audioOgg).catch((err) => {
      console.error('remix: no se pudo añadir sound-sha256:', err)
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

    const stickerMsg = waMsg.message.stickerMessage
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
      audio: audioOgg,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: false,
      seconds: Math.round(segundos)
    }, { upload: sock.waUploadToServer })

    if (audioMessage) {
      await agregarStreamingSidecar(audioMessage, audioOgg)
      audioMessage.contextInfo = audioMessage.contextInfo || {}
      delete audioMessage.ptt
    }

    marcarStickerConAudio(waMsg.message, audioMessage)
    if (waMsg.key?.id) guardarAudioEnCache(waMsg.key.id, audioOgg)
    if (stickerMsg?.fileSha256) guardarAudioEnCache(stickerMsg.fileSha256, audioOgg)

    await sock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id })
    await estado.eliminar()
  } catch (err) {
    console.error('Error en comando remix:', err)
    await estado.editar(`❌ ${err?.message || 'No se pudo crear el sticker con ese audio.'}`)
  }
}
