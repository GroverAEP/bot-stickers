import { downloadMediaMessage } from '@whiskeysockets/baileys'
import ffmpegPath from 'ffmpeg-static'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'

export const nombre = ['separar', 'split', 'desunir', 'separar-audio']

const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg'

/**
 * Separa un video en dos buffers:
 * 1) videoMudo: video MP4 sin audio
 * 2) audioMp3: audio en MP3 extraído
 */
function separarVideoYAudio(buffer) {
  return new Promise(async (resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `sep_in_${id}.mp4`)
    const outVid = path.join(os.tmpdir(), `sep_vid_${id}.mp4`)
    const outAud = path.join(os.tmpdir(), `sep_aud_${id}.mp3`)
    fs.writeFileSync(inp, buffer)

    // 1) Extraer audio a MP3
    const ffAudio = spawn(FFMPEG, [
      '-y', '-nostdin',
      '-i', inp,
      '-vn',
      '-c:a', 'libmp3lame',
      '-q:a', '3',
      outAud
    ], { stdio: ['ignore', 'ignore', 'ignore'] })

    // 2) Extraer video mudo sin audio (stream copy)
    const ffVideo = spawn(FFMPEG, [
      '-y', '-nostdin',
      '-i', inp,
      '-an',
      '-c:v', 'copy',
      '-movflags', '+faststart',
      outVid
    ], { stdio: ['ignore', 'ignore', 'ignore'] })

    await Promise.all([
      new Promise((res) => { ffAudio.on('close', res); ffAudio.on('error', res); }),
      new Promise((res) => { ffVideo.on('close', res); ffVideo.on('error', res); })
    ])

    // Si falló el stream copy del video, intentamos con recodificación
    if (!fs.existsSync(outVid) || fs.statSync(outVid).size === 0) {
      await new Promise((res) => {
        const ffFallback = spawn(FFMPEG, [
          '-y', '-nostdin',
          '-i', inp,
          '-an',
          '-c:v', 'libx264',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          outVid
        ], { stdio: ['ignore', 'ignore', 'ignore'] })
        ffFallback.on('close', res)
        ffFallback.on('error', res)
      })
    }

    let videoMudo = null
    let audioMp3 = null

    try {
      if (fs.existsSync(outVid) && fs.statSync(outVid).size > 0) {
        videoMudo = fs.readFileSync(outVid)
      }
      if (fs.existsSync(outAud) && fs.statSync(outAud).size > 0) {
        audioMp3 = fs.readFileSync(outAud)
      }
    } catch {}

    for (const f of [inp, outVid, outAud]) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
    }

    resolve({ videoMudo, audioMp3 })
  })
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  const target = quoted
    ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    : msg

  const m = target.message
  const esVideo = !!m?.videoMessage || !!m?.ptvMessage

  if (!esVideo) {
    return sock.sendMessage(jid, {
      text: `✂️ *Separar audio y video*\n\n` +
        `Responde a cualquier video (o envíalo) con *${p}separar* para obtener el video mudo y la pista de audio MP3 por separado.`
    }, { quoted: msg })
  }

  try {
    await sock.sendMessage(jid, { text: '⏳ Separando video y audio...' }, { quoted: msg })
    const buffer = await downloadMediaMessage(target, 'buffer', {})
    const { videoMudo, audioMp3 } = await separarVideoYAudio(buffer)

    if (!videoMudo && !audioMp3) {
      return sock.sendMessage(jid, {
        text: '❌ No se pudo procesar el video.'
      }, { quoted: msg })
    }

    // 1) Enviar el video silenciado
    if (videoMudo) {
      await sock.sendMessage(jid, {
        video: videoMudo,
        mimetype: 'video/mp4',
        caption: '🎥 1/2 Video silenciado (sin audio)'
      }, { quoted: msg })
    }

    // 2) Enviar el audio extraído en MP3
    if (audioMp3) {
      await sock.sendMessage(jid, {
        audio: audioMp3,
        mimetype: 'audio/mpeg',
        ptt: false
      }, { quoted: msg })
    } else {
      await sock.sendMessage(jid, {
        text: 'ℹ️ El video no contenía pista de audio para extraer.'
      }, { quoted: msg })
    }
  } catch (err) {
    console.error('Error en comando separar:', err)
    await sock.sendMessage(jid, { text: '❌ Ocurrió un error al separar el video.' }, { quoted: msg })
  }
}
