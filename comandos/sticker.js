import { downloadMediaMessage } from '@whiskeysockets/baileys'
import { Sticker, StickerTypes, Exif } from 'wa-sticker-formatter'
import ffmpegPath from 'ffmpeg-static'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'

export const nombre = ['s', 'sticker']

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
 * Convierte un video en sticker animado WebP con FFmpeg directo,
 * adaptando su resolución al aspecto adecuado y comprimiendo de forma adaptativa.
 */
async function convertirVideoASticker(buffer, duracion, modoAspecto = 'aspect') {
  const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
  const inp = path.join(os.tmpdir(), `s_vid_in_${id}.mp4`)
  fs.writeFileSync(inp, buffer)

  const MAX_STICKER_SIZE = 850 * 1024

  let tiers = [
    { fps: 12, quality: 45, scale: 512 },
    { fps: 10, quality: 32, scale: 440 },
    { fps: 9,  quality: 24, scale: 380 },
    { fps: 8,  quality: 18, scale: 320 },
    { fps: 6,  quality: 12, scale: 280 },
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
      const out = path.join(os.tmpdir(), `s_vid_out_${id}_${i}.webp`)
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
        if (rawWebp.length <= MAX_STICKER_SIZE || i === tiers.length - 1) {
          const exif = new Exif({
            pack: config.pack || 'Citeva',
            author: config.autor || 'Citeva',
            categories: ['⭐', '😀', '😊']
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

function extraerAudio(buffer) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `in_${id}.mp4`)
    const out = path.join(os.tmpdir(), `out_${id}.mp3`)
    fs.writeFileSync(inp, buffer)

    const ff = spawn(FFMPEG, [
      '-y', '-nostdin',
      '-i', inp,
      '-vn',
      '-acodec', 'libmp3lame',
      '-q:a', '4',
      out
    ], { stdio: ['ignore', 'ignore', 'ignore'] })

    ff.on('error', () => limpiar(null))
    ff.on('close', () => limpiar(fs.existsSync(out) ? fs.readFileSync(out) : null))

    function limpiar(result) {
      for (const f of [inp, out]) { try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {} }
      resolve(result)
    }
  })
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption || ''

  // Detección del modo de aspecto: 'aspect' (por defecto), 'crop' (recortar 1:1) o 'full' (con márgenes)
  let modoAspecto = config.modoAspecto || 'aspect'
  if (/\b(crop|c|cuadrado)\b/i.test(texto)) modoAspecto = 'crop'
  else if (/\b(full|f|completo)\b/i.test(texto)) modoAspecto = 'full'
  else if (/\b(aspect|a|aspecto)\b/i.test(texto)) modoAspecto = 'aspect'

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  // Usa el mensaje citado si existe; si no, el propio mensaje
  const target = quoted
    ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    : msg

  const m = target.message
  const media = m?.imageMessage || m?.videoMessage
  if (!media) {
    return sock.sendMessage(jid, {
      text: `Envía o responde a una imagen/video/gif con *${config.prefijo}s*\n\n` +
        `_Opciones: *${config.prefijo}s* (aspecto natural), *${config.prefijo}s crop* (recortado 1:1), *${config.prefijo}s full* (con márgenes)._`
    }, { quoted: msg })
  }

  const esVideo = !!m.videoMessage
  const maxSegundos = config.maxSegundos || 300
  if (esVideo && Number(media.seconds || 0) > maxSegundos) {
    return sock.sendMessage(jid, {
      text: `El video debe durar máximo ${maxSegundos} segundos.`
    }, { quoted: msg })
  }

  try {
    const buffer = await downloadMediaMessage(target, 'buffer', {})

    let stickerBuffer = null

    if (esVideo) {
      // 1) Para videos: conversión optimizada con aspecto proporcional y compresión adaptativa
      const duracion = Math.min(Number(media.seconds || 0) || maxSegundos, maxSegundos)
      stickerBuffer = await convertirVideoASticker(buffer, duracion, modoAspecto)
      if (!stickerBuffer) throw new Error('Fallo al convertir video a sticker')
    } else {
      // 2) Para imágenes: usa wa-sticker-formatter respetando el modo de aspecto
      let stickerType = StickerTypes.DEFAULT
      if (modoAspecto === 'crop') stickerType = StickerTypes.CROPPED
      else if (modoAspecto === 'full') stickerType = StickerTypes.FULL

      const sticker = new Sticker(buffer, {
        pack: config.pack || 'Citeva',
        author: config.autor || 'Citeva',
        type: stickerType,
        quality: 70,
        categories: ['⭐', '😀', '😊']
      })
      stickerBuffer = await sticker.build()
    }

    await sock.sendMessage(jid, {
      sticker: stickerBuffer,
      isAnimated: esVideo
    }, { quoted: msg })

    // Audio del video si está configurado (solo comando .s)
    if (esVideo && config.enviarAudio) {
      const audio = await extraerAudio(buffer)
      if (audio) {
        await sock.sendMessage(jid, {
          audio,
          mimetype: 'audio/mpeg',
          ptt: false
        }, { quoted: msg })
      }
    }
  } catch (err) {
    console.error('Error sticker:', err)
    await sock.sendMessage(jid, { text: 'No pude crear el sticker 😕' }, { quoted: msg })
  }
}
