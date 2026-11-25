import {
  downloadMediaMessage,
  generateWAMessage,
  prepareWAMessageMedia
} from '@whiskeysockets/baileys'
import { Exif } from 'wa-sticker-formatter'
import ffmpegPath from 'ffmpeg-static'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { instalarParcheStickerConAudio, marcarStickerConAudio, guardarAudioEnCache } from '../utils/sound-sticker.js'

export const nombre = ['mix', 'sa', 'sticker-audio']

const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg'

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

/**
 * Convierte un video en un sticker animado WebP con loop infinito.
 * Adapta la resolución al aspecto indicado y reduce progresivamente la calidad
 * y tasa de cuadros si el archivo excede ~850 KB para que WhatsApp lo reproduzca fluido.
 */
async function convertirVideoAStickerWebp(buffer, duracion, calidadInicial = 40, modoAspecto = 'aspect') {
  const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
  const inp = path.join(os.tmpdir(), `mix_vid_in_${id}.mp4`)
  fs.writeFileSync(inp, buffer)

  // WhatsApp descarta o congela stickers animados que superan ~850-1000 KB.
  const MAX_STICKER_SIZE = 850 * 1024

  let tiers = [
    { fps: 12, quality: calidadInicial || 40, scale: 512 },
    { fps: 10, quality: Math.min(calidadInicial || 40, 30), scale: 440 },
    { fps: 9,  quality: 22, scale: 380 },
    { fps: 8,  quality: 16, scale: 320 },
    { fps: 6,  quality: 10, scale: 280 },
    { fps: 5,  quality: 8,  scale: 240 },
    { fps: 4,  quality: 6,  scale: 220 },
    { fps: 3,  quality: 5,  scale: 200 },
    { fps: 2,  quality: 4,  scale: 180 },
    { fps: 1,  quality: 3,  scale: 160 },
    { fps: 0.5, quality: 3, scale: 140 }
  ]

  // Optimización según duración para evitar sobrepasar los 850 KB de WhatsApp y procesar rápido
  if (duracion > 150) {
    tiers = tiers.filter(t => t.fps <= 1 && t.scale <= 160)
  } else if (duracion > 90) {
    tiers = tiers.filter(t => t.fps <= 1.5 && t.scale <= 180)
  } else if (duracion > 45) {
    tiers = tiers.filter(t => t.fps <= 3 && t.scale <= 220)
  } else if (duracion > 20) {
    tiers = tiers.filter(t => t.fps <= 6 && t.scale <= 320)
  } else if (duracion > 12) {
    tiers = tiers.filter(t => t.fps <= 9 && t.scale <= 440)
  }

  let resultadoFinal = null
  const temporales = [inp]

  try {
    for (let i = 0; i < tiers.length; i++) {
      const tier = tiers[i]
      const out = path.join(os.tmpdir(), `mix_vid_out_${id}_${i}.webp`)
      temporales.push(out)

      const vf = `fps=${tier.fps},${obtenerFiltroEscala(modoAspecto, tier.scale)}`
      const args = [
        '-y', '-nostdin',
        '-i', inp,
        '-t', String(duracion),
        '-vf', vf,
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
          const exif = new Exif({
            pack: config.pack || 'Citeva',
            author: config.autor || 'Citeva',
            categories: ['⭐', '🎵', '😀']
          })
          resultadoFinal = await exif.add(rawWebp)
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
function extraerAudioOpus(buffer, segundos) {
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

export async function ejecutar(sock, msg) {
  instalarParcheStickerConAudio()

  const jid = msg.key.remoteJid
  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.videoMessage?.caption
    || msg.message?.imageMessage?.caption || ''

  // Detección del modo de aspecto: 'aspect' (por defecto), 'crop' (recortar 1:1) o 'full' (con márgenes)
  let modoAspecto = config.modoAspecto || 'aspect'
  if (/\b(crop|c|cuadrado)\b/i.test(texto)) modoAspecto = 'crop'
  else if (/\b(full|f|completo)\b/i.test(texto)) modoAspecto = 'full'
  else if (/\b(aspect|a|aspecto)\b/i.test(texto)) modoAspecto = 'aspect'

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  // Usa el mensaje citado si existe; si no, el propio mensaje
  const target = quoted
    ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    : msg

  const m = target.message
  const media = m?.videoMessage || m?.imageMessage
  const maxSegundos = config.maxSegundos || 300

  if (!media) {
    return sock.sendMessage(jid, {
      text: `Envía o responde a un *video con audio* usando *${config.prefijo}mix*.\n\n` +
        `Creo un sticker animado que reproduce el sonido del video (máx. ${maxSegundos} s de duración).\n` +
        `_Opciones de aspecto: *${config.prefijo}mix* (aspecto natural), *${config.prefijo}mix crop* (recortado 1:1)._`
    }, { quoted: msg })
  }

  if (!m.videoMessage) {
    return sock.sendMessage(jid, {
      text: `*${config.prefijo}mix* necesita un video con audio. Para imágenes usa *${config.prefijo}s*.`
    }, { quoted: msg })
  }

  const segundosVideo = Number(media.seconds || 0)
  if (segundosVideo > maxSegundos) {
    return sock.sendMessage(jid, {
      text: `El video debe durar máximo ${maxSegundos} segundos.`
    }, { quoted: msg })
  }

  try {
    const buffer = await downloadMediaMessage(target, 'buffer', {})

    const duracionVideo = Math.min(segundosVideo || maxSegundos, maxSegundos)
    const duracionAudio = Math.min(
      config.audioStickerSegundos || maxSegundos,
      duracionVideo
    )

    // 1) Generar sticker animado WebP con aspecto adecuado y compresión adaptativa
    const stickerWebp = await convertirVideoAStickerWebp(
      buffer,
      duracionVideo,
      config.calidadSticker ?? 40,
      modoAspecto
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
