import { downloadMediaMessage } from '@whiskeysockets/baileys'
import ffmpegPath from 'ffmpeg-static'
import { spawn } from 'child_process'
import sharp from 'sharp'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { descargarAudioDeSticker } from '../utils/sound-sticker.js'

export const nombre = ['vs', 'vsa', 'desmix', 'unmix', 'stickervideo', 'svideo', 'sacarvideo']

const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg'

/**
 * Convierte un sticker WebP (animado o estático) y su audio (si tiene) en un video MP4 estándar.
 */
async function stickerConAudioAMp4(stickerBuffer, audioBuffer) {
  const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
  const meta = await sharp(stickerBuffer, { animated: true }).metadata().catch(() => null)
  const esAnimado = (meta?.pages || 0) > 1

  const temporales = []
  let inpVisual = null
  let esGif = false

  if (esAnimado) {
    // Convierte el WebP animado a GIF para que FFmpeg pueda reproducirlo y loopearlo con precisión
    const gifBuf = await sharp(stickerBuffer, { animated: true }).gif().toBuffer()
    inpVisual = path.join(os.tmpdir(), `vs_anim_${id}.gif`)
    fs.writeFileSync(inpVisual, gifBuf)
    temporales.push(inpVisual)
    esGif = true
  } else {
    // Si es estático, lo exporta a PNG
    const pngBuf = await sharp(stickerBuffer).png().toBuffer()
    inpVisual = path.join(os.tmpdir(), `vs_stat_${id}.png`)
    fs.writeFileSync(inpVisual, pngBuf)
    temporales.push(inpVisual)
  }

  let inpAudio = null
  if (audioBuffer) {
    inpAudio = path.join(os.tmpdir(), `vs_aud_${id}.ogg`)
    fs.writeFileSync(inpAudio, audioBuffer)
    temporales.push(inpAudio)
  }

  const outVid = path.join(os.tmpdir(), `vs_out_${id}.mp4`)
  temporales.push(outVid)

  return new Promise((resolve) => {
    let args = []

    if (inpAudio) {
      if (esGif) {
        // Sticker animado con audio: loopea el GIF y termina cuando acabe el audio
        args = [
          '-y', '-nostdin',
          '-avoid_negative_ts', 'make_zero',
          '-ignore_loop', '0',
          '-i', inpVisual,
          '-i', inpAudio,
          '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '23',
          '-pix_fmt', 'yuv420p',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-shortest',
          '-movflags', '+faststart',
          outVid
        ]
      } else {
        // Sticker estático con audio: imagen fija durante la duración del audio
        args = [
          '-y', '-nostdin',
          '-avoid_negative_ts', 'make_zero',
          '-loop', '1',
          '-i', inpVisual,
          '-i', inpAudio,
          '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '23',
          '-pix_fmt', 'yuv420p',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-shortest',
          '-movflags', '+faststart',
          outVid
        ]
      }
    } else {
      if (esGif) {
        // Sticker animado sin audio: convierte el GIF directamente a MP4
        args = [
          '-y', '-nostdin',
          '-i', inpVisual,
          '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '23',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          outVid
        ]
      } else {
        // Sticker estático sin audio: genera un clip de 3 segundos
        args = [
          '-y', '-nostdin',
          '-loop', '1',
          '-t', '3',
          '-i', inpVisual,
          '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '23',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          outVid
        ]
      }
    }

    const ff = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] })

    ff.on('error', () => limpiar(null))
    ff.on('close', (code) => {
      let resultado = null
      try {
        if (code === 0 && fs.existsSync(outVid) && fs.statSync(outVid).size > 0) {
          resultado = fs.readFileSync(outVid)
        }
      } catch {}
      limpiar(resultado)
    })

    function limpiar(res) {
      for (const f of temporales) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
      }
      resolve(res)
    }
  })
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.stickerMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  const target = quoted
    ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    : msg

  const sticker = target.message?.stickerMessage
  if (!sticker) {
    return sock.sendMessage(jid, {
      text: `🎵➡️🎬 *Extraer Video de Sticker con Audio*\n\n` +
        `Convierte un sticker con sonido (Sound Sticker) en un video MP4 reproducible con su pista de audio original.\n\n` +
        `*Uso:*\n` +
        `• Responde a un sticker con audio escribiendo *${p}vs*\n` +
        `• O envía un sticker con audio con *${p}vs* como pie de foto.`
    }, { quoted: msg })
  }

  await sock.sendMessage(jid, { text: '⏳ Extrayendo video y audio del sticker...' }, { quoted: msg })

  try {
    // 1. Descarga el sticker (WebP)
    const stickerBuffer = await downloadMediaMessage(target, 'buffer', {})
    if (!stickerBuffer) {
      return sock.sendMessage(jid, { text: '❌ No se pudo descargar el sticker.' }, { quoted: msg })
    }

    // 2. Extrae el audio si es un Sound Sticker
    const audioBuffer = await descargarAudioDeSticker(target).catch(() => null)

    // 3. Convierte a video MP4 con audio incluido
    const videoBuffer = await stickerConAudioAMp4(stickerBuffer, audioBuffer)
    if (!videoBuffer) {
      return sock.sendMessage(jid, { text: '❌ No se pudo generar el video a partir del sticker.' }, { quoted: msg })
    }

    const caption = audioBuffer
      ? '🎬 *Video extraído del sticker con audio con éxito*'
      : '🎬 *Video generado a partir del sticker (sin audio)*'

    await sock.sendMessage(jid, {
      video: videoBuffer,
      mimetype: 'video/mp4',
      caption
    }, { quoted: msg })

  } catch (err) {
    console.error('Error en comando vs:', err)
    await sock.sendMessage(jid, { text: '❌ Ocurrió un error al procesar el sticker.' }, { quoted: msg })
  }
}
