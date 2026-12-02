import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  descargarMediaConRespaldo,
  obtenerUltimoMedia
} from '../utils/ultimo-media.js'

export const nombre = ['separar', 'split', 'desunir', 'separar-audio']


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

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  let target = quoted
    ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    : msg

  let esVideo = !!target.message?.videoMessage || !!target.message?.ptvMessage

  // Si no hay video citado ni en el propio mensaje, usa el último video
  // reciente del chat (igual que .mix).
  if (!esVideo) {
    const ultimo = obtenerUltimoMedia(jid)
    if (ultimo && (ultimo.message?.videoMessage || ultimo.message?.ptvMessage)) {
      target = { key: ultimo.key, message: ultimo.message }
      esVideo = true
    }
  }

  if (!esVideo) {
    return sock.sendMessage(jid, {
      text: `✂️ *Separar audio y video*\n\n` +
        `Responde a cualquier video (o envíalo) con *${p}separar* para obtener el video mudo y la pista de audio MP3 por separado.`
    }, { quoted: msg })
  }

  try {
    await progreso('⏳ Separando video y audio...')
    const buffer = await descargarMediaConRespaldo(target, jid, sock)
    const { videoMudo, audioMp3 } = await separarVideoYAudio(buffer)

    if (!videoMudo && !audioMp3) {
      return progreso('❌ No se pudo procesar el video.')
    }

    await progreso('✅ Video y audio separados. Enviando...')

    // 1) Enviar el video silenciado
    if (videoMudo) {
      await sock.sendMessage(jid, {
        video: videoMudo,
        mimetype: 'video/mp4',
        caption: '🎥 1/2 Video silenciado (sin audio)'
      })
    }

    // 2) Enviar el audio extraído en MP3
    if (audioMp3) {
      await sock.sendMessage(jid, {
        audio: audioMp3,
        mimetype: 'audio/mpeg',
        ptt: false
      })
    } else {
      await progreso('ℹ️ El video no contenía pista de audio para extraer.')
    }
  } catch (err) {
    console.error('Error en comando separar:', err)
    return progreso('❌ Ocurrió un error al separar el video.')
  }
}
