import { downloadMediaMessage } from '@whiskeysockets/baileys'
import ffmpegPath from 'ffmpeg-static'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'

export const nombre = ['vaudio', 'merge', 'fusionar', 'unir', 'videoaudio', 'mixvideo']

const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg'
const URL_REGEX = /https?:\/\/[^\s]+/i

/**
 * Descarga audio de un enlace (YouTube, TikTok, etc.) en MP3 usando yt-dlp.
 */
function descargarAudioUrl(url) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const outTemplate = path.join(os.tmpdir(), `ytdl_vaudio_${id}.%(ext)s`)
    const finalMp3 = path.join(os.tmpdir(), `ytdl_vaudio_${id}.mp3`)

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
 * Detecta si el video contiene pista de audio.
 */
function tienePistaAudio(videoPath) {
  return new Promise((resolve) => {
    const ff = spawn(FFMPEG, [
      '-nostdin',
      '-i', videoPath
    ], { stdio: ['ignore', 'pipe', 'pipe'] })

    let errLog = ''
    ff.stderr.on('data', (d) => { errLog += d.toString() })
    ff.on('close', () => resolve(/Audio:\s/i.test(errLog)))
    ff.on('error', () => resolve(false))
  })
}

/**
 * Fusiona un video y un audio en MP4.
 * - Modo reemplazar (por defecto): sustituye el audio original por el nuevo audio.
 * - Modo mezclar ('mix'): combina el audio del video con el nuevo audio usando 'amix'.
 */
function fusionarVideoConAudio(videoBuffer, audioBuffer, mezclarAudios = false) {
  return new Promise(async (resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inpVid = path.join(os.tmpdir(), `vaudio_v_${id}.mp4`)
    const inpAud = path.join(os.tmpdir(), `vaudio_a_${id}.bin`)
    const outVid = path.join(os.tmpdir(), `vaudio_out_${id}.mp4`)

    fs.writeFileSync(inpVid, videoBuffer)
    fs.writeFileSync(inpAud, audioBuffer)

    const tieneAudioOriginal = mezclarAudios ? await tienePistaAudio(inpVid) : false

    let args = []
    if (mezclarAudios && tieneAudioOriginal) {
      args = [
        '-y', '-nostdin',
        '-avoid_negative_ts', 'make_zero',
        '-i', inpVid,
        '-i', inpAud,
        '-filter_complex', '[0:a][1:a]amix=inputs=2:duration=first:dropout_transition=2[aout]',
        '-map', '0:v:0',
        '-map', '[aout]',
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-movflags', '+faststart',
        outVid
      ]
    } else {
      args = [
        '-y', '-nostdin',
        '-avoid_negative_ts', 'make_zero',
        '-i', inpVid,
        '-i', inpAud,
        '-map', '0:v:0',
        '-map', '1:a:0',
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-shortest',
        '-movflags', '+faststart',
        outVid
      ]
    }

    const ejecutarFfmpeg = (argumentos) => new Promise((res) => {
      const ff = spawn(FFMPEG, argumentos, { stdio: ['ignore', 'ignore', 'ignore'] })
      ff.on('error', () => res(false))
      ff.on('close', (code) => {
        res(code === 0 && fs.existsSync(outVid) && fs.statSync(outVid).size > 0)
      })
    })

    let exito = await ejecutarFfmpeg(args)

    // Fallback: si '-c:v copy' falla (p.ej. contenedor o codec incompatible), re-codificar video
    if (!exito) {
      const argsFallback = args.map(arg => arg === 'copy' ? 'libx264' : arg)
      argsFallback.splice(argsFallback.indexOf('libx264') + 1, 0, '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p')
      exito = await ejecutarFfmpeg(argsFallback)
    }

    let resultado = null
    try {
      if (exito && fs.existsSync(outVid) && fs.statSync(outVid).size > 0) {
        resultado = fs.readFileSync(outVid)
      }
    } catch {}

    for (const f of [inpVid, inpAud, outVid]) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
    }
    resolve(resultado)
  })
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const textoPropio = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.videoMessage?.caption
    || msg.message?.audioMessage?.caption || ''

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.audioMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  const textoCitado = quoted?.conversation
    || quoted?.extendedTextMessage?.text
    || quoted?.videoMessage?.caption || ''

  const textoCompleto = (textoPropio + ' ' + textoCitado).toLowerCase()
  const mezclar = /\b(mix|mezclar|ambos)\b/i.test(textoCompleto)

  // 1. Identificar Video
  let vidTarget = null
  if (msg.message?.videoMessage) {
    vidTarget = msg
  } else if (quoted?.videoMessage) {
    vidTarget = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
  }

  // 2. Identificar Audio (por enlace URL o archivo de audio/voz)
  const matchUrl = textoPropio.match(URL_REGEX) || textoCitado.match(URL_REGEX)
  let audioUrl = matchUrl ? matchUrl[0] : null
  let audTarget = null

  if (!audioUrl) {
    if (msg.message?.audioMessage) {
      audTarget = msg
    } else if (quoted?.audioMessage) {
      audTarget = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    }
  }

  // Si no hay video ni audio
  if (!vidTarget && !audTarget && !audioUrl) {
    return sock.sendMessage(jid, {
      text: `🎬➕🎵 *Fusionar Audio con Video*\n\n` +
        `Reemplaza o mezcla el audio de un video con cualquier pista de sonido o enlace.\n\n` +
        `*Formas de usarlo:*\n` +
        `1️⃣ Envía un video con *${p}vaudio* respondiendo a un audio o nota de voz.\n` +
        `2️⃣ Responde a un video con *${p}vaudio <enlace>* (YouTube, TikTok, etc.).\n` +
        `3️⃣ Envía un audio con *${p}vaudio* respondiendo a un video.\n\n` +
        `_💡 Agrega *mix* (ej. *${p}vaudio mix*) para mezclar el audio original con el nuevo en lugar de reemplazarlo._`
    }, { quoted: msg })
  }

  if (!vidTarget) {
    return sock.sendMessage(jid, {
      text: `⚠️ *Falta el video.* Envía un video con *${p}vaudio* respondiendo al audio, o responde a un video con el audio.`
    }, { quoted: msg })
  }

  if (!audTarget && !audioUrl) {
    return sock.sendMessage(jid, {
      text: `⚠️ *Falta el audio.*\n` +
        `• Responde al video con *${p}vaudio <enlace_de_audio>*, o\n` +
        `• Envía el video respondiendo a una nota de voz o pista de audio con *${p}vaudio*.`
    }, { quoted: msg })
  }

  await sock.sendMessage(jid, {
    text: mezclar
      ? '⏳ Mezclando audios y fusionando con el video...'
      : '⏳ Insertando audio en el video...'
  }, { quoted: msg })

  try {
    const videoBuffer = await downloadMediaMessage(vidTarget, 'buffer', {})
    if (!videoBuffer) {
      return sock.sendMessage(jid, { text: '❌ No se pudo descargar el video.' }, { quoted: msg })
    }

    let audioBuffer = null
    if (audioUrl) {
      audioBuffer = await descargarAudioUrl(audioUrl)
      if (!audioBuffer) {
        return sock.sendMessage(jid, {
          text: '❌ No se pudo descargar el audio del enlace proporcionado.'
        }, { quoted: msg })
      }
    } else {
      audioBuffer = await downloadMediaMessage(audTarget, 'buffer', {})
      if (!audioBuffer) {
        return sock.sendMessage(jid, { text: '❌ No se pudo descargar el audio.' }, { quoted: msg })
      }
    }

    const resultadoVideo = await fusionarVideoConAudio(videoBuffer, audioBuffer, mezclar)
    if (!resultadoVideo) {
      return sock.sendMessage(jid, { text: '❌ Ocurrió un error al fusionar el video con el audio.' }, { quoted: msg })
    }

    await sock.sendMessage(jid, {
      video: resultadoVideo,
      mimetype: 'video/mp4',
      caption: mezclar ? '🎬 *Video con audios mezclados con éxito*' : '🎬 *Video con audio fusionado con éxito*'
    }, { quoted: msg })

  } catch (err) {
    console.error('Error en comando vaudio:', err)
    await sock.sendMessage(jid, { text: '❌ Ocurrió un error inesperado al procesar el video.' }, { quoted: msg })
  }
}
