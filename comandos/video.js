import { downloadMediaMessage } from '@whiskeysockets/baileys'
import ffmpegPath from 'ffmpeg-static'
import { spawn } from 'child_process'
import sharp from 'sharp'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'

export const nombre = ['video', 'v', 'mp4', 'tovideo']

const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg'
const URL_REGEX = /https?:\/\/[^\s]+/i

/**
 * Convierte un sticker WebP (animado o estático) a formato video MP4 estándar (H.264/AAC).
 */
async function stickerAMp4(buffer) {
  const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
  const meta = await sharp(buffer, { animated: true }).metadata().catch(() => null)
  const esAnimado = (meta?.pages || 0) > 1

  const temporales = []
  let inpVisual = null
  if (esAnimado) {
    const gifBuf = await sharp(buffer, { animated: true }).gif().toBuffer()
    inpVisual = path.join(os.tmpdir(), `vid_conv_in_${id}.gif`)
    fs.writeFileSync(inpVisual, gifBuf)
    temporales.push(inpVisual)
  } else {
    const pngBuf = await sharp(buffer).png().toBuffer()
    inpVisual = path.join(os.tmpdir(), `vid_conv_in_${id}.png`)
    fs.writeFileSync(inpVisual, pngBuf)
    temporales.push(inpVisual)
  }

  const out = path.join(os.tmpdir(), `vid_conv_out_${id}.mp4`)
  temporales.push(out)

  return new Promise((resolve) => {
    const args = esAnimado
      ? [
          '-y', '-nostdin',
          '-i', inpVisual,
          '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v', 'libx264',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          out
        ]
      : [
          '-y', '-nostdin',
          '-loop', '1',
          '-t', '3',
          '-i', inpVisual,
          '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v', 'libx264',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          out
        ]

    const ff = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] })

    ff.on('error', () => limpiar(null))
    ff.on('close', (code) => {
      let result = null
      try {
        if (code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0) {
          result = fs.readFileSync(out)
        }
      } catch {}
      limpiar(result)
    })

    function limpiar(res) {
      for (const f of temporales) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
      }
      resolve(res)
    }
  })
}

/**
 * Descarga video desde un enlace (YouTube, TikTok, etc.) en MP4 usando yt-dlp.
 */
function descargarVideoUrl(url) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const outTemplate = path.join(os.tmpdir(), `ytdl_vid_${id}.%(ext)s`)
    const finalMp4 = path.join(os.tmpdir(), `ytdl_vid_${id}.mp4`)

    const args = [
      '--ffmpeg-location', FFMPEG,
      '-f', 'bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
      '--merge-output-format', 'mp4',
      '--max-filesize', '60M',
      '--no-playlist',
      '-o', outTemplate,
      url
    ]

    const ytdl = spawn('yt-dlp', args, { stdio: ['ignore', 'ignore', 'ignore'] })

    ytdl.on('error', () => limpiar(null))
    ytdl.on('close', (code) => {
      let result = null
      try {
        if (code === 0 && fs.existsSync(finalMp4) && fs.statSync(finalMp4).size > 0) {
          result = fs.readFileSync(finalMp4)
        }
      } catch {}
      limpiar(result)
    })

    function limpiar(res) {
      try { if (fs.existsSync(finalMp4)) fs.unlinkSync(finalMp4) } catch {}
      resolve(res)
    }
  })
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const textoPropio = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.videoMessage?.caption
    || msg.message?.imageMessage?.caption || ''

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  const textoCitado = quoted?.conversation
    || quoted?.extendedTextMessage?.text
    || quoted?.videoMessage?.caption || ''

  // 1) ¿Hay una URL en el mensaje o en el citado?
  const matchUrl = textoPropio.match(URL_REGEX) || textoCitado.match(URL_REGEX)
  if (matchUrl) {
    const url = matchUrl[0]
    await sock.sendMessage(jid, { text: `⏳ Descargando video desde el enlace...` }, { quoted: msg })

    try {
      const videoBuffer = await descargarVideoUrl(url)
      if (!videoBuffer) {
        return sock.sendMessage(jid, {
          text: '❌ No se pudo descargar el video del enlace. Verifica que sea público y no exceda 60 MB.'
        }, { quoted: msg })
      }

      return sock.sendMessage(jid, {
        video: videoBuffer,
        mimetype: 'video/mp4',
        caption: '✅ Video descargado con éxito'
      }, { quoted: msg })
    } catch (err) {
      console.error('Error al descargar video por URL:', err)
      return sock.sendMessage(jid, { text: '❌ Ocurrió un error al procesar el enlace de video.' }, { quoted: msg })
    }
  }

  // 2) ¿Se está respondiendo a un sticker, video o nota de video?
  const target = quoted
    ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    : msg

  const m = target.message
  const esSticker = !!m?.stickerMessage
  const esVideo = !!m?.videoMessage || !!m?.ptvMessage

  if (!esSticker && !esVideo) {
    return sock.sendMessage(jid, {
      text: `🎬 *Comando Video*\n\n` +
        `• Para descargar desde un enlace: envía *${p}video <link>* (YouTube, TikTok, etc.).\n` +
        `• Para convertir un sticker a video normal: responde al sticker con *${p}video*.\n` +
        `• Para descargar un video de WhatsApp: responde al video con *${p}video*.`
    }, { quoted: msg })
  }

  try {
    await sock.sendMessage(jid, { text: '⏳ Procesando video...' }, { quoted: msg })
    const buffer = await downloadMediaMessage(target, 'buffer', {})

    let videoMp4 = buffer
    if (esSticker) {
      videoMp4 = await stickerAMp4(buffer)
      if (!videoMp4) {
        return sock.sendMessage(jid, { text: '❌ No pude convertir el sticker a video MP4.' }, { quoted: msg })
      }
    }

    await sock.sendMessage(jid, {
      video: videoMp4,
      mimetype: 'video/mp4',
      caption: esSticker ? '✅ Sticker convertido a video MP4' : '✅ Video extraído con éxito'
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando video:', err)
    await sock.sendMessage(jid, { text: '❌ Ocurrió un error al procesar el video.' }, { quoted: msg })
  }
}
