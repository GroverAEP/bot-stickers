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
import { instalarParcheStickerConAudio, marcarStickerConAudio, guardarAudioEnCache, agregarStreamingSidecar } from '../utils/sound-sticker.js'
import { agregarExifAWebp, agregarHashAudioAWebp } from '../utils/sticker-maker.js'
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
 * FPS real del video (1-30). Se usa con `.mix fps` para conservar la tasa de
 * cuadros original en vez de la configurada por defecto.
 */
function fpsDeBuffer(buffer) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const archivo = path.join(os.tmpdir(), `mix_fps_${id}.mp4`)
    try {
      fs.writeFileSync(archivo, buffer)
    } catch {
      return resolve(0)
    }

    const ff = spawn('ffprobe', [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=avg_frame_rate,r_frame_rate',
      '-of', 'json',
      archivo
    ], { stdio: ['ignore', 'pipe', 'ignore'] })

    let salida = ''
    ff.stdout.on('data', (trozo) => { salida += trozo.toString() })
    ff.on('error', () => limpiar(0))
    ff.on('close', () => {
      let fps = 0
      try {
        const stream = JSON.parse(salida)?.streams?.[0] || {}
        const valor = stream.avg_frame_rate && stream.avg_frame_rate !== '0/0'
          ? stream.avg_frame_rate
          : stream.r_frame_rate
        const [num, den] = String(valor || '').split('/').map(Number)
        if (Number.isFinite(num) && num > 0) {
          fps = den && Number.isFinite(den) ? num / den : num
        }
      } catch {}
      if (!Number.isFinite(fps) || fps <= 0) fps = 0
      limpiar(Math.round(Math.min(30, Math.max(1, fps)) * 100) / 100)
    })

    function limpiar(resultado) {
      try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
      resolve(resultado)
    }
  })
}


/**
 * Obtiene la expresión de escalado de FFmpeg según el modo de aspecto:
 * - 'aspect' (por defecto): mantiene la proporción real del video sin franjas vacías (ej: 512x292)
 * - 'crop': recorta al centro a formato cuadrado 1:1 (512x512)
 * - 'full': centra el video dentro de un cuadro 512x512 con márgenes transparentes
 */
function dimensionesDeRatio(modo, scale) {
  const texto = String(modo || '')
  const m = texto.match(/(\d+(?:[.,]\d+)?)\s*[:xX\/]\s*(\d+(?:[.,]\d+)?)/)
  if (!m) return null
  const w = Math.max(1, Math.round(Number(m[1])))
  const h = Math.max(1, Math.round(Number(m[2])))
  const maxLado = Math.max(1, Math.round(Number(scale) || 512))
  const largo = Math.max(w, h)
  const ancho = Math.max(1, Math.round((maxLado * w) / largo))
  const alto = Math.max(1, Math.round((maxLado * h) / largo))
  return { ancho, alto }
}

function obtenerFiltroEscala(modo, scale) {
  if (modo === 'crop') {
    return `crop='min(iw,ih)':'min(iw,ih)',scale=${scale}:${scale}`
  }
  if (modo === 'full') {
    return `scale=${scale}:${scale}:force_original_aspect_ratio=decrease,pad=512:512:(512-iw)/2:(512-ih)/2:color=0x00000000`
  }
  const dims = dimensionesDeRatio(modo, scale)
  if (dims) {
    // Ratio personalizado: todo el video entra completo (sin recortar) dentro del
    // cuadro definido, con barras transparentes si la proporcion es diferente.
    const { ancho, alto } = dims
    return `scale=${ancho}:${alto}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${ancho}:${alto}:(${ancho}-iw)/2:(${alto}-ih)/2:color=0x00000000`
  }
  // 'aspect': Redimensiona al formato de sticker de WhatsApp conservando su proporción exacta
  return `scale='if(gt(a,1),${scale},-2)':'if(gt(a,1),-2,${scale})'`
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
  fpsPersonalizado = null,
  modoHd = false
) {
  const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
  const inp = path.join(os.tmpdir(), `mix_vid_in_${id}.mp4`)
  fs.writeFileSync(inp, buffer)

  // WhatsApp descarta o congela stickers animados que superan ~850 KB. Se usa
  // el mismo límite en ambos modos para que el sticker animado se reproduzca.
  const MAX_STICKER_SIZE = 850 * 1024
  const fps = Math.max(
    1,
    Math.min(30, Number(fpsPersonalizado) || Number(config.fpsSticker) || 12)
  )

  const calidadBase = Number(calidadInicial) || 40

  // En modo HD nunca se baja a resoluciones minúsculas: se mantiene 512 px y
  // se reduce la calidad gradualmente, con enfoque para compensar la compresión.
  const tiers = modoHd
    ? [
        // Se ordenan del mayor a menor calidad para elegir primero la mejor opción
        // que cumpla el límite de tamaño y no perder calidad innecesariamente.
        { quality: 92, scale: 512 },
        { quality: 85, scale: 512 },
        { quality: 84, scale: 480 },
        { quality: 80, scale: 448 },
        { quality: 76, scale: 416 },
        { quality: 72, scale: 384 },
        { quality: 68, scale: 352 },
        { quality: 64, scale: 320 },
        { quality: 60, scale: 288 },
        { quality: 56, scale: 256 },
        { quality: 54, scale: 224 },
        { quality: 52, scale: 192 },
        { quality: 50, scale: 160 },
        { quality: 48, scale: 144 },
        { quality: 46, scale: 128 },
        { quality: 44, scale: 112 },
        { quality: 42, scale: 96 },
        { quality: 40, scale: 80 }
      ]
    : [
        { quality: calidadBase, scale: 512 },
        { quality: Math.min(calidadBase, 30), scale: 440 },
        { quality: 22, scale: 380 },
        { quality: 16, scale: 320 },
        { quality: 10, scale: 280 },
        { quality: 8,  scale: 240 },
        { quality: 6,  scale: 200 },
        { quality: 5,  scale: 160 },
        { quality: 4,  scale: 128 },
        { quality: 3,  scale: 96 }
      ]

  let resultadoFinal = null
  const temporales = [inp]

  try {
    for (let i = 0; i < tiers.length; i++) {
      const tier = tiers[i]
      const out = path.join(os.tmpdir(), `mix_vid_out_${id}_${i}.webp`)
      temporales.push(out)

      // En HD se añade un enfoque suave para recuperar nitidez tras la compresión.
      const enfoque = modoHd ? ',unsharp=5:5:0.8:3:3:0.3' : ''
      const filtroVideo = `fps=${fps}:round=near,${obtenerFiltroEscala(modoAspecto, tier.scale)}${enfoque}`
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
        // Se usa siempre libwebp (no libwebp_anim): este último puede marcar
        // frames con método de disposición que WhatsApp no reproduce y deja el
        // sticker congelado. libwebp conserva la animación de forma compatible.
        '-vcodec', 'libwebp',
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
  const MAX_AUDIO_BYTES = 1024 * 1024
  const baseBitrate = segundos > 120 ? '20k' : (segundos > 60 ? '24k' : '32k')
  const intentos = [...new Set([baseBitrate, '16k', '12k'])]

  const codificar = (bitrate) => new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `mix_in_${id}.mp4`)
    const out = path.join(os.tmpdir(), `mix_out_${id}.ogg`)
    fs.writeFileSync(inp, buffer)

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

  return (async () => {
    let ultimo = null
    for (const bitrate of intentos) {
      const audio = await codificar(bitrate)
      if (!audio) return null
      ultimo = audio
      if (audio.length <= MAX_AUDIO_BYTES) return audio
    }
    return ultimo
  })()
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

  // `.mix fps` (o `.mix crop fps`) conserva el FPS real del video original.
  const usarFpsOriginal = /\bfps\b/i.test(texto)
  // `.mix hd` mejora la calidad del sticker (más resolución/calidad y enfoque).
  const usarHd = /\bhd\b/i.test(texto)

  // Detección del modo de aspecto: 'aspect' (por defecto), 'crop' (recortar 1:1) o 'full' (con márgenes)
  let modoAspecto = config.modoAspecto || 'aspect'
  if (/\b(crop|c|cuadrado)\b/i.test(texto)) modoAspecto = 'crop'
  else if (/\b(full|f|completo)\b/i.test(texto)) modoAspecto = 'full'
  else if (/\b(aspect|a|aspecto)\b/i.test(texto)) modoAspecto = 'aspect'

  // Ratio personalizado: `.mix 1:1`, `.mix 16:9`, etc. Se usa la proporción
  // completa del video dentro del cuadro indicado (sin recortar).
  const ratioPersonalizado = texto.match(/\b(\d{1,3}(?:[.,]\d+)?)\s*:\s*(\d{1,3}(?:[.,]\d+)?)\b/)
  if (ratioPersonalizado) {
    const anio = Math.max(1, Math.round(Number(ratioPersonalizado[1])))
    const adenio = Math.max(1, Math.round(Number(ratioPersonalizado[2])))
    modoAspecto = `${anio}:${adenio}`
  }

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

    if (duracionVideo > maxSegundos + 0.5) {
      return sock.sendMessage(jid, {
        text: `El video dura ${Math.round(duracionVideo)} s y el máximo es ${maxSegundos} s.`
      }, { quoted: msg })
    }

    // El audio acompaña al sticker durante toda la duración del video, pero
    // el formato de sound sticker solo reproduce hasta 30 s.
    const duracionAudio = Math.min(duracionVideo, 30)

    // Con `.mix fps` se usa la tasa de cuadros real del archivo original.
    const fpsOriginal = usarFpsOriginal ? await fpsDeBuffer(buffer) : null

    // 1) Generar sticker animado WebP con aspecto adecuado y compresión adaptativa
    const stickerWebp = await convertirVideoAStickerWebp(
      buffer,
      duracionVideo,
      config.calidadSticker ?? 40,
      modoAspecto,
      usarVisualizador,
      fpsOriginal || null,
      usarHd
    )

    if (!stickerWebp) {
      throw new Error('No se pudo procesar el video a WebP animado')
    }

    // 2) Audio del video en OGG/Opus optimizado
    const audio = await extraerAudioOpus(buffer, duracionAudio)

    // El EXIF del sticker debe llevar el SHA-256 del audio para que WhatsApp
    // empareje imagen y sonido.
    const stickerConHash = audio
      ? await agregarHashAudioAWebp(stickerWebp, audio).catch((err) => {
          console.error('mix: no se pudo añadir sound-sha256:', err)
          return stickerWebp
        })
      : stickerWebp

    // 3) Se genera el mensaje completo (sube el sticker) y se le inyecta el audio
    const waMsg = await generateWAMessage(jid, {
      sticker: stickerConHash,
      isAnimated: true,
      width: 512,
      height: 512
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
        seconds: Math.max(1, Math.ceil(duracionAudio))
      }, { upload: sock.waUploadToServer })

      if (audioMessage) {
        // Sin este campo WhatsApp muestra el sticker pero no reproduce el audio.
        await agregarStreamingSidecar(audioMessage, audio)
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
  animado = true,
  quoted = null
} = {}) {
  if (!sticker?.length) throw new Error('Sticker vacío')

  const stickerConHash = audio?.length
    ? await agregarHashAudioAWebp(sticker, audio).catch((err) => {
        console.error('enviarStickerConAudio: no se pudo añadir sound-sha256:', err)
        return sticker
      })
    : sticker

  const userJid = sock.authState?.creds?.me?.id || sock.user?.id
  const waMsg = await generateWAMessage(jid, {
    sticker: stickerConHash,
    isAnimated: animado,
    width: 512,
    height: 512
  }, {
    userJid,
    upload: sock.waUploadToServer,
    ...(quoted ? { quoted } : {})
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
    const duracion = Math.max(1, Math.ceil(Number(segundos) || 1))
    const { audioMessage } = await prepareWAMessageMedia({
      audio,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: false,
      seconds: duracion
    }, { upload: sock.waUploadToServer })

    if (audioMessage) {
      await agregarStreamingSidecar(audioMessage, audio)
      delete audioMessage.ptt
    }

    marcarStickerConAudio(waMsg.message, audioMessage)
    guardarAudioEnCache(waMsg.key?.id, audio)
    if (stickerMsg?.fileSha256) guardarAudioEnCache(stickerMsg.fileSha256, audio)
  }

  await sock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id })
  return waMsg
}

