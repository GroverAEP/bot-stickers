import { downloadMediaMessage } from '@whiskeysockets/baileys'
import ffmpegPath from 'ffmpeg-static'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'

export const nombre = ['video', 'v', 'mp4', 'tovideo']

const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg'
const URL_REGEX = /https?:\/\/[^\s]+/i

/**
 * Convierte un sticker WebP (animado o estático) a formato video MP4 estándar (H.264).
 */
function stickerAMp4(buffer) {
  return new Promise(async (resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `vid_conv_in_${id}.webp`)
    const out = path.join(os.tmpdir(), `vid_conv_out_${id}.mp4`)
    fs.writeFileSync(inp, buffer)

    const ejecutarCmd = (bin, args) => new Promise((res) => {
      const p = spawn(bin, args, { stdio: ['ignore', 'ignore', 'ignore'] })
      p.on('error', () => res(false))
      p.on('close', (code) => res(code === 0))
    })

    let exito = await ejecutarCmd(FFMPEG, [
      '-y', '-nostdin',
      '-i', inp,
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      out
    ])

    if (!exito || !fs.existsSync(out) || fs.statSync(out).size === 0) {
      exito = await ejecutarCmd('magick', [inp, out])
      if (!exito || !fs.existsSync(out) || fs.statSync(out).size === 0) {
        exito = await ejecutarCmd('convert', [inp, out])
      }
    }

    let result = null
    try {
      if (exito && fs.existsSync(out) && fs.statSync(out).size > 0) {
        result = fs.readFileSync(out)
      }
    } catch {}

    for (const f of [inp, out]) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
    }
    resolve(result)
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
      '-f', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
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

  // 1) ¿Hay una URL en el mensaje o en el mensaje citado?
  const matchUrl = textoPropio.match(URL_REGEX) || textoCitado.match(URL_REGEX)
  if (matchUrl) {
    const url = matchUrl[0]
    await sock.sendMessage(jid, { text: `⏳ Descargando video desde el enlace...` }, { quoted: msg })

    try {
      const videoBuffer = await descargarVideoUrl(url)
      if (!videoBuffer) {
        return sock.sendMessage(jid, {
          text: '❌ No se pudo descargar el video del enlace. Verifica que sea público y menor a 60 MB.'
        }, { quoted: msg })
      }

      return sock.sendMessage(jid, {
        video: videoBuffer,
        mimetype: 'video/mp4',
        caption: '🎬 Video descargado con éxito'
      }, { quoted: msg })
    } catch (err) {
      console.error('Error en descarga de video por URL:', err)
      return sock.sendMessage(jid, { text: '❌ Ocurrió un error al procesar el enlace de video.' }, { quoted: msg })
    }
  }

  // 2) ¿Se está respondiendo a un sticker? (convierte sticker a MP4)
  const target = quoted
    ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    : msg

  const m = target.message
  if (m?.stickerMessage) {
    await sock.sendMessage(jid, { text: '⏳ Convirtiendo sticker a video MP4...' }, { quoted: msg })

    try {
      const stickerBuffer = await downloadMediaMessage(target, 'buffer', {})
      if (!stickerBuffer) {
        return sock.sendMessage(jid, { text: '❌ No se pudo descargar el sticker.' }, { quoted: msg })
      }

      const videoBuffer = await stickerAMp4(stickerBuffer)
      if (!videoBuffer) {
        return sock.sendMessage(jid, { text: '❌ Falló la conversión del sticker a video.' }, { quoted: msg })
      }

      return sock.sendMessage(jid, {
        video: videoBuffer,
        mimetype: 'video/mp4',
        caption: '🎬 Sticker convertido a video con éxito'
      }, { quoted: msg })
    } catch (err) {
      console.error('Error al convertir sticker a video:', err)
      return sock.sendMessage(jid, { text: '❌ Error al procesar el sticker.' }, { quoted: msg })
    }
  }

  // 3) Si no es URL ni sticker, mostrar mensaje de ayuda
  return sock.sendMessage(jid, {
    text: `🎬 *Descargador y Conversor de Video*\n\n` +
      `*Opciones de uso:*\n` +
      `1️⃣ *Descargar enlace:* Envía *${p}video <link>* (YouTube, TikTok, etc.)\n` +
      `2️⃣ *Sticker a video:* Responde a cualquier sticker con *${p}video* para convertirlo a MP4.`
  }, { quoted: msg })
}
