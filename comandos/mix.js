import {
  downloadContentFromMessage,
  generateWAMessage,
  prepareWAMessageMedia
} from '@whiskeysockets/baileys'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { instalarParcheStickerConAudio, marcarStickerConAudio, guardarAudioEnCache } from '../utils/sound-sticker.js'
import { agregarExifAWebp } from '../utils/sticker-maker.js'
import { duracionDeBuffer } from '../utils/edicion-video.js'
import {
  descargarMediaConRespaldo,
  obtenerUltimoMedia
} from '../utils/ultimo-media.js'

export const nombre = ['mix', 'sa', 'sticker-audio']

/** Extrae el video de un mensaje (video normal, nota de video o documento). */
function obtenerVideo(m = {}) {
  if (m.videoMessage) return m.videoMessage
  if (m.ptvMessage) return m.ptvMessage
  if (m.documentMessage && /^video\//i.test(m.documentMessage.mimetype || '')) return m.documentMessage
  return null
}

/** Comprueba si el mensaje contiene una imagen (normal o documento). */
function tieneImagen(m = {}) {
  return !!(m.imageMessage || (m.documentMessage && /^image\//i.test(m.documentMessage.mimetype || '')))
}

/** Descarga el video, cubriendo también las notas de video (ptvMessage). */
async function descargarVideo(target, video, sock = null) {
  const esPtv = !!target?.message?.ptvMessage && target.message.ptvMessage === video
  if (esPtv) {
    const stream = await downloadContentFromMessage(video, 'video')
    const partes = []
    for await (const parte of stream) partes.push(parte)
    return Buffer.concat(partes)
  }
  return descargarMediaConRespaldo(target, target?.key?.remoteJid, sock)
}


/**
 * Obtiene la expresión de escalado de FFmpeg según el modo de aspecto:
 * - 'aspect' (por defecto): mantiene la proporción real del video sin franjas vacías (ej: 512x292)
 * - 'crop': recorta al centro a formato cuadrado 1:1 (512x512)
 * - 'full': centra el video dentro de un cuadro 512x512 con márgenes transparentes
 */
function obtenerFiltroEscala(modo, scale) {
  if (modo === 'crop') {
    return `crop='min(iw,ih)':'min(iw,ih)',scale=${scale}:${scale}`
  }
  if (modo === 'full') {
    return `scale=${scale}:${scale}:force_original_aspect_ratio=decrease,pad=512:512:(512-iw)/2:(512-ih)/2:color=0x00000000`
  }
  // 'aspect': Redimensiona al formato de sticker de WhatsApp conservando su proporción exacta
  return `scale='if(gt(a,1),${scale},-2)':'if(gt(a,1),-2,${scale})'`
}

/** Lee opciones de .mix: --fps, --dur/--segundos y --calidad. */
function leerOpcionesMix(texto = '') {
  const leerNumero = (regex) => {
    const m = String(texto).match(regex)
    const n = m ? Number(String(m[1]).replace(',', '.')) : NaN
    return Number.isFinite(n) && n > 0 ? n : null
  }

  return {
    fps: leerNumero(/--(?:fps|cuadros|framerate)\s*[:=]?\s*(\d+)/i),
    dur: leerNumero(/--(?:dur|duraci[oó]n|segundos|secs?)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i),
    calidad: leerNumero(/--(?:calidad|quality|q)\s*[:=]?\s*(\d+)/i)
  }
}

/**
 * Convierte un video en un sticker animado WebP con loop infinito.
 * Adapta resolución y calidad para el límite de tamaño, sin reducir la tasa de
 * cuadros: así el movimiento se mantiene estable en videos largos.
 */
export async function convertirVideoAStickerWebp(
  buffer,
  duracion,
  calidadInicial = 40,
  modoAspecto = 'aspect',
  usarVisualizador = false,
  opciones = {}
) {
  const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
  const inp = path.join(os.tmpdir(), `mix_vid_in_${id}.mp4`)
  fs.writeFileSync(inp, buffer)

  // WhatsApp descarta o congela animaciones que superan ~1 MB.
  const MAX_STICKER_SIZE = Math.max(
    400 * 1024,
    Number(opciones.maxBytes) || 1000 * 1024
  )
  const fps = Math.max(
    1,
    Math.min(30, Number(opciones.fps ?? config.fpsSticker) || 12)
  )
  const calidadBase = Math.max(1, Math.min(100, Number(calidadInicial) || 40))

  // Para videos largos (por ejemplo 30 s) es mejor bajar un poco la
  // resolución y SUBIR la calidad que dejar la imagen a 96-200 px con
  // artefactos. El FPS se mantiene intacto en todos los intentos.
  const tiers = [
    { quality: calidadBase,            scale: 512 },
    { quality: Math.max(28, calidadBase - 10), scale: 512 },
    { quality: Math.max(24, calidadBase - 18), scale: 512 },
    { quality: 50,                     scale: 480 },
    { quality: 60,                     scale: 440 },
    { quality: 70,                     scale: 400 },
    { quality: 80,                     scale: 360 },
    { quality: 88,                     scale: 320 },
    { quality: 93,                     scale: 280 },
    { quality: 96,                     scale: 240 }
  ]

  let resultadoFinal = null
  const temporales = [inp]

  try {
    for (let i = 0; i < tiers.length; i++) {
      const tier = tiers[i]
      const out = path.join(os.tmpdir(), `mix_vid_out_${id}_${i}.webp`)
      temporales.push(out)

      const filtroVideo = `fps=${fps}:round=near,${obtenerFiltroEscala(modoAspecto, tier.scale)}`
      const filtros = usarVisualizador
        ? [
            '-filter_complex',
            `[0:v]${filtroVideo},format=rgba[video];` +
            '[0:a]showspectrum=s=256x64:mode=combined:color=rainbow:scale=log:slide=scroll,format=rgba[visualizador];' +
            '[video][visualizador]overlay=W-w-8:H-h-8:shortest=1[sticker]',
            '-map', '[sticker]'
          ]
        : ['-vf', filtroVideo]
      const args = [
        '-y', '-nostdin',
        '-i', inp,
        '-t', String(duracion),
        ...filtros,
        // libwebp_anim conserva todos los frames y sus tiempos; libwebp
        // puede quedarse con el primer cuadro al recodificar animaciones.
        '-vcodec', 'libwebp_anim',
        '-preset', 'picture',
        '-lossless', '0',
        '-compression_level', '6',
        '-q:v', String(tier.quality),
        '-loop', '0',
        '-an',
        out
      ]

      const exito = await new Promise((resolve) => {
        const ff = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] })
        ff.on('error', () => resolve(false))
        ff.on('close', (code) => {
          resolve(code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0)
        })
      })

      if (exito) {
        const rawWebp = fs.readFileSync(out)
        // Si entra dentro del tamaño máximo o si es el último intento disponible
        if (rawWebp.length <= MAX_STICKER_SIZE || i === tiers.length - 1) {
          resultadoFinal = await agregarExifAWebp(rawWebp, {
            categories: ['⭐', '🎵', '😀']
          })
          break
        }
      }
    }
  } catch (err) {
    console.error('Error al convertir video a sticker webp:', err)
  } finally {
    for (const f of temporales) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
    }
  }

  return resultadoFinal
}

/**
 * Extrae el audio del video a OGG/Opus optimizado para WhatsApp Sound Stickers.
 * Resuelve problemas de timestamps negativos (-avoid_negative_ts make_zero)
 * y limpia metadatos de contenedor (-map_metadata -1) para evitar el error
 * "No se puede reproducir audio" en WhatsApp.
 */
export function extraerAudioOpus(buffer, segundos) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `mix_in_${id}.mp4`)
    const out = path.join(os.tmpdir(), `mix_out_${id}.ogg`)
    fs.writeFileSync(inp, buffer)

    const bitrate = segundos > 120 ? '20k' : (segundos > 60 ? '24k' : '32k')

    const ff = spawn(FFMPEG, [
      '-y', '-nostdin',
      '-i', inp,
      '-vn', '-map', '0:a:0',
      '-t', String(segundos),
      '-c:a', 'libopus',
      '-b:a', bitrate,
      '-vbr', 'on',
      '-compression_level', '10',
      '-frame_duration', '20',
      '-ar', '48000',
      '-ac', '1',
      '-avoid_negative_ts', 'make_zero',
      '-map_metadata', '-1',
      '-f', 'ogg',
      out
    ], { stdio: ['ignore', 'ignore', 'ignore'] })

    ff.on('error', () => limpiar(null))
    ff.on('close', (code) => {
      let audio = null
      try {
        if (code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0) {
          audio = fs.readFileSync(out)
          // Límite de seguridad para sound stickers en WhatsApp (~1 MB)
          if (audio.length > 1024 * 1024) audio = null
        }
      } catch {}
      limpiar(audio)
    })

    function limpiar(result) {
      for (const f of [inp, out]) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
      }
      resolve(result)
    }
  })
}

export async function ejecutar(sock, msg, opciones = {}) {
  instalarParcheStickerConAudio()

  const usarVisualizador = opciones.visualizador === true
  const comando = usarVisualizador ? `${config.prefijo}mixcolor` : `${config.prefijo}mix`

  const jid = msg.key.remoteJid
  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.videoMessage?.caption
    || msg.message?.imageMessage?.caption || ''

  const opcionesMix = leerOpcionesMix(texto)

  // Detección del modo de aspecto: 'aspect' (por defecto), 'crop' (recortar 1:1) o 'full' (con márgenes)
  let modoAspecto = config.modoAspecto || 'aspect'
  if (/\b(crop|c|cuadrado)\b/i.test(texto)) modoAspecto = 'crop'
  else if (/\b(full|f|completo)\b/i.test(texto)) modoAspecto = 'full'
  else if (/\b(aspect|a|aspecto)\b/i.test(texto)) modoAspecto = 'aspect'

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
    || msg.message?.documentMessage?.contextInfo
  const quoted = ctx?.quotedMessage
  const maxSegundos = config.maxSegundos || 300

  // 1) Video del propio mensaje (enviado con el comando como pie de foto).
  let target = msg
  let video = obtenerVideo(msg.message)

  // 2) Video citado.
  if (!video && quoted && obtenerVideo(quoted)) {
    target = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    video = obtenerVideo(quoted)
  }

  // 3) Último video enviado al chat (permite usar .mix sin citar).
  if (!video) {
    const ultimo = obtenerUltimoMedia(jid)
    if (ultimo && obtenerVideo(ultimo.message)) {
      target = { key: { remoteJid: jid, id: ultimo.key.id, participant: ultimo.key.participant }, message: ultimo.message }
      video = obtenerVideo(ultimo.message)
    }
  }

  if (!video) {
    const hayImagen = tieneImagen(msg.message)
      || (quoted && tieneImagen(quoted))
      || tieneImagen(obtenerUltimoMedia(jid)?.message || {})
    return sock.sendMessage(jid, {
      text: hayImagen
        ? `*${comando}* necesita un video con audio. Para imágenes usa *${config.prefijo}s*.`
        : `Envía un video con *${comando}* como pie de foto o responde a un video con audio.\n\n` +
          `También puedes enviar el video y luego *${comando}* (sin citar) dentro de los próximos minutos.\n` +
          `Creo un sticker animado que reproduce el sonido del video (máx. ${maxSegundos} s de duración).\n` +
          (usarVisualizador
            ? '_Incluye un ecualizador multicolor sincronizado con el audio._'
            : `_Opciones de aspecto: *${config.prefijo}mix* (aspecto natural), *${config.prefijo}mix crop* (recortado 1:1)._`)
    }, { quoted: msg })
  }

  const segundosVideo = Number(video.seconds || 0)

  try {
    const buffer = await descargarVideo(target, video, sock)

    // Se usa la duración real del archivo: algunos videos no traen `seconds`
    // o lo traen redondeado, y el sticker debe abarcar el video completo.
    const duracionReal = await duracionDeBuffer(buffer)
    const duracionVideo = duracionReal > 0
      ? duracionReal
      : (segundosVideo || maxSegundos)

    if (duracionVideo > maxSegundos + 0.5 && !opcionesMix.dur) {
      return sock.sendMessage(jid, {
        text: `El video dura ${Math.round(duracionVideo)} s y el máximo es ${maxSegundos} s.\n` +
          `_Puedes recortarlo con *${config.prefijo}mix --dur 30* (o el segundo que quieras)._`
      }, { quoted: msg })
    }

    // --dur permite crear un sticker de exactamente N segundos, incluso si el
    // video original es más largo. El audio y el video usan la misma duración.
    const duracionFinal = opcionesMix.dur
      ? Math.min(duracionVideo, opcionesMix.dur, maxSegundos)
      : duracionVideo
    const duracionAudio = duracionFinal

    // 1) Generar sticker animado WebP con aspecto adecuado y compresión adaptativa
    const stickerWebp = await convertirVideoAStickerWebp(
      buffer,
      duracionFinal,
      opcionesMix.calidad ?? config.calidadSticker ?? 40,
      modoAspecto,
      usarVisualizador,
      {
        fps: opcionesMix.fps ?? config.fpsSticker ?? 12,
        maxBytes: 1000 * 1024
      }
    )

    if (!stickerWebp) {
      throw new Error('No se pudo procesar el video a WebP animado')
    }

    // 2) Audio del video en OGG/Opus optimizado
    const audio = await extraerAudioOpus(buffer, duracionAudio)

    // 3) Se genera el mensaje completo (sube el sticker) y se le inyecta el audio
    const waMsg = await generateWAMessage(jid, {
      sticker: stickerWebp,
      isAnimated: true
    }, {
      userJid: sock.authState.creds.me.id,
      upload: sock.waUploadToServer,
      quoted: msg
    })

    const stickerMsg = waMsg.message.stickerMessage
    if (stickerMsg) {
      stickerMsg.isAnimated = true
      stickerMsg.contextInfo = stickerMsg.contextInfo || {}
      stickerMsg.stickerSentTs = Date.now()
      stickerMsg.isAvatar = false
      stickerMsg.isAiSticker = false
      stickerMsg.isLottie = false
      stickerMsg.accessibilityLabel = stickerMsg.accessibilityLabel || ''
    }

    if (audio) {
      const { audioMessage } = await prepareWAMessageMedia({
        audio,
        mimetype: 'audio/ogg; codecs=opus',
        ptt: false,
        seconds: Math.round(duracionAudio)
      }, { upload: sock.waUploadToServer })

      if (stickerMsg) {
        stickerMsg.soundStickerVersion = 0
        stickerMsg.stickerEmoji = stickerMsg.stickerEmoji || '🎵'
      }

      if (audioMessage) {
        audioMessage.contextInfo = audioMessage.contextInfo || {}
        delete audioMessage.ptt
      }

      marcarStickerConAudio(waMsg.message, audioMessage)
      if (audio) {
        guardarAudioEnCache(waMsg.key?.id, audio)
        if (stickerMsg?.fileSha256) guardarAudioEnCache(stickerMsg.fileSha256, audio)
      }
    }

    await sock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id })

    if (!audio) {
      await sock.sendMessage(jid, {
        text: 'El video no tiene audio, así que envié el sticker animado sin sonido.'
      }, { quoted: msg })
    }
  } catch (err) {
    console.error('Error mix:', err)
    await sock.sendMessage(jid, {
      text: 'No pude crear el sticker con audio 😕'
    }, { quoted: msg })
  }
}

/**
 * Envía un sticker ya generado junto con su audio como Sound Sticker,
 * sin citar ningún mensaje. Se reutiliza en .ssa y .packa.
 */
export async function enviarStickerConAudio(sock, jid, {
  sticker,
  audio = null,
  segundos = 0,
  animado = true
} = {}) {
  if (!sticker?.length) throw new Error('Sticker vacío')

  const userJid = sock.authState?.creds?.me?.id || sock.user?.id
  const waMsg = await generateWAMessage(jid, {
    sticker,
    isAnimated: animado
  }, {
    userJid,
    upload: sock.waUploadToServer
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

  if (audio?.length) {
    const duracion = Math.max(1, Math.round(Number(segundos) || 1))
    const { audioMessage } = await prepareWAMessageMedia({
      audio,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: false,
      seconds: duracion
    }, { upload: sock.waUploadToServer })

    if (stickerMsg) {
      stickerMsg.soundStickerVersion = 0
      stickerMsg.stickerEmoji = stickerMsg.stickerEmoji || '🎵'
    }
    if (audioMessage) {
      audioMessage.contextInfo = audioMessage.contextInfo || {}
      delete audioMessage.ptt
    }

    marcarStickerConAudio(waMsg.message, audioMessage)
    guardarAudioEnCache(waMsg.key?.id, audio)
    if (stickerMsg?.fileSha256) guardarAudioEnCache(stickerMsg.fileSha256, audio)
  }

  await sock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id })
  return waMsg
}

