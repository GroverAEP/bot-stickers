import { downloadMediaMessage } from '@whiskeysockets/baileys'
import ffmpegPath from 'ffmpeg-static'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'

export const nombre = ['vimg', 'imgvideo', 'fotoaudio', 'fa', 'videoimagen', 'videofoto']

const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg'
const URL_REGEX = /https?:\/\/[^\s]+/i

/**
 * Descarga audio de un enlace (YouTube, TikTok, etc.) en MP3 usando yt-dlp.
 */
function descargarAudioUrl(url) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const outTemplate = path.join(os.tmpdir(), `ytdl_vimg_${id}.%(ext)s`)
    const finalMp3 = path.join(os.tmpdir(), `ytdl_vimg_${id}.mp3`)

    const args = [
      '--ffmpeg-location', FFMPEG,
      '-x',
      '--audio-format', 'mp3',
      '--audio-quality', '4',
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
        if (code === 0 && fs.existsSync(finalMp3) && fs.statSync(finalMp3).size > 0) {
          result = fs.readFileSync(finalMp3)
        }
      } catch {}
      limpiar(result)
    })

    function limpiar(res) {
      try { if (fs.existsSync(finalMp3)) fs.unlinkSync(finalMp3) } catch {}
      resolve(res)
    }
  })
}

/**
 * Combina un buffer de imagen con un buffer de audio creando un video MP4
 * cuya duración coincide exactamente con la longitud del audio.
 */
function combinarImagenYAudio(imgBuffer, audioBuffer, esWebp = false) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const extImg = esWebp ? 'webp' : 'jpg'
    const inpImg = path.join(os.tmpdir(), `vimg_img_${id}.${extImg}`)
    const inpAud = path.join(os.tmpdir(), `vimg_aud_${id}.bin`)
    const outVid = path.join(os.tmpdir(), `vimg_out_${id}.mp4`)

    fs.writeFileSync(inpImg, imgBuffer)
    fs.writeFileSync(inpAud, audioBuffer)

    // Redimensiona respetando proporción hasta un máximo de 1280px y asegura dimensiones pares
    const vf = "scale='min(1280,iw)':-2:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2"

    const args = [
      '-y', '-nostdin',
      '-avoid_negative_ts', 'make_zero',
      '-loop', '1',
      '-i', inpImg,
      '-i', inpAud,
      '-c:v', 'libx264',
      '-tune', 'stillimage',
      '-preset', 'veryfast',
      '-crf', '23',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-ar', '44100',
      '-pix_fmt', 'yuv420p',
      '-vf', vf,
      '-shortest',
      '-movflags', '+faststart',
      outVid
    ]

    const ff = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] })

    ff.on('error', () => limpiar(null))
    ff.on('close', (code) => {
      let result = null
      try {
        if (code === 0 && fs.existsSync(outVid) && fs.statSync(outVid).size > 0) {
          result = fs.readFileSync(outVid)
        }
      } catch {}
      limpiar(result)
    })

    function limpiar(res) {
      for (const f of [inpImg, inpAud, outVid]) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
      }
      resolve(res)
    }
  })
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const textoPropio = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption || ''

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  const textoCitado = quoted?.conversation
    || quoted?.extendedTextMessage?.text
    || quoted?.imageMessage?.caption
    || quoted?.videoMessage?.caption || ''

  // 1. Identificar la imagen / sticker (origen: mensaje actual o citado)
  let imgTarget = null
  let esSticker = false

  if (msg.message?.imageMessage) {
    imgTarget = msg
  } else if (msg.message?.stickerMessage) {
    imgTarget = msg
    esSticker = true
  } else if (quoted?.imageMessage) {
    imgTarget = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
  } else if (quoted?.stickerMessage) {
    imgTarget = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    esSticker = true
  }

  // 2. Identificar el audio (origen: enlace URL, audio/nota de voz, o video)
  const matchUrl = textoPropio.match(URL_REGEX) || textoCitado.match(URL_REGEX)
  let audioUrl = matchUrl ? matchUrl[0] : null
  let audioTarget = null

  if (!audioUrl) {
    if (msg.message?.audioMessage) {
      audioTarget = msg
    } else if (quoted?.audioMessage) {
      audioTarget = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    } else if (quoted?.videoMessage && imgTarget !== quoted) {
      // Si el citado es un video y la imagen provino del mensaje actual, usamos el audio del video
      audioTarget = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    }
  }

  // Si no hay imagen ni audio
  if (!imgTarget && !audioTarget && !audioUrl) {
    return sock.sendMessage(jid, {
      text: `🖼️➕🎵 *Generador de Video (Imagen + Audio)*\n\n` +
        `Crea un video MP4 combinando una imagen fija con un archivo o enlace de audio.\n\n` +
        `*Formas de usarlo:*\n` +
        `1️⃣ Envía una imagen con *${p}vimg* respondiendo a un audio o nota de voz.\n` +
        `2️⃣ Responde a una imagen con *${p}vimg <enlace>* (YouTube, TikTok, etc.).\n` +
        `3️⃣ Envía un audio con *${p}vimg* respondiendo a una imagen o sticker.`
    }, { quoted: msg })
  }

  // Si falta la imagen
  if (!imgTarget) {
    return sock.sendMessage(jid, {
      text: `⚠️ *Falta la imagen.* Envía una imagen con *${p}vimg* respondiendo al audio o nota de voz.`
    }, { quoted: msg })
  }

  // Si falta el audio
  if (!audioTarget && !audioUrl) {
    return sock.sendMessage(jid, {
      text: `⚠️ *Falta el audio.*\n` +
        `• Responde a un audio enviando la imagen con *${p}vimg*, o\n` +
        `• Responde a la imagen escribiendo *${p}vimg <enlace_de_audio>* (ej. YouTube).`
    }, { quoted: msg })
  }

  await sock.sendMessage(jid, { text: '⏳ Procesando video a partir de la imagen y el audio...' }, { quoted: msg })

  try {
    // Descargar imagen
    const imgBuffer = await downloadMediaMessage(imgTarget, 'buffer', {})
    if (!imgBuffer) {
      return sock.sendMessage(jid, { text: '❌ No se pudo descargar la imagen.' }, { quoted: msg })
    }

    // Obtener audio
    let audioBuffer = null
    if (audioUrl) {
      audioBuffer = await descargarAudioUrl(audioUrl)
      if (!audioBuffer) {
        return sock.sendMessage(jid, {
          text: '❌ No se pudo descargar el audio del enlace proporcionado.'
        }, { quoted: msg })
      }
    } else {
      audioBuffer = await downloadMediaMessage(audioTarget, 'buffer', {})
      if (!audioBuffer) {
        return sock.sendMessage(jid, { text: '❌ No se pudo descargar el audio.' }, { quoted: msg })
      }
    }

    // Crear video
    const videoBuffer = await combinarImagenYAudio(imgBuffer, audioBuffer, esSticker)
    if (!videoBuffer) {
      return sock.sendMessage(jid, { text: '❌ Ocurrió un error al generar el video con FFmpeg.' }, { quoted: msg })
    }

    await sock.sendMessage(jid, {
      video: videoBuffer,
      mimetype: 'video/mp4',
      caption: '🎬 *Video creado con éxito*'
    }, { quoted: msg })

  } catch (err) {
    console.error('Error en comando vimg:', err)
    await sock.sendMessage(jid, { text: '❌ Ocurrió un error inesperado al procesar el video.' }, { quoted: msg })
  }
}
