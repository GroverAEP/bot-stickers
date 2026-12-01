import { downloadMediaMessage } from '@whiskeysockets/baileys'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { descargarAudioDeSticker } from '../utils/sound-sticker.js'
import { crearEstado } from '../utils/estado.js'

export const nombre = ['vs', 'vsa', 'desmix', 'unmix', 'stickervideo', 'svideo', 'sacarvideo']


/**
 * Convierte un sticker WebP (animado o estático) y su pista de audio opcional a un video MP4 estándar.
 * Utiliza FFmpeg directamente (con fallback a ImageMagick si estuviera disponible)
 * evitando librerías nativas como sharp que causan conflictos de GLib/SIGSEGV.
 */
function stickerConAudioAMp4(stickerBuffer, audioBuffer) {
  return new Promise(async (resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inpWebp = path.join(os.tmpdir(), `vs_inp_${id}.webp`)
    const baseVid = path.join(os.tmpdir(), `vs_base_${id}.mp4`)
    const inpAud = path.join(os.tmpdir(), `vs_aud_${id}.ogg`)
    const outVid = path.join(os.tmpdir(), `vs_out_${id}.mp4`)

    fs.writeFileSync(inpWebp, stickerBuffer)
    const temporales = [inpWebp, baseVid, inpAud, outVid]

    const ejecutarCmd = (bin, args) => new Promise((res) => {
      const p = spawn(bin, args, { stdio: ['ignore', 'ignore', 'ignore'] })
      p.on('error', () => res(false))
      p.on('close', (code) => res(code === 0))
    })

    // Paso 1: Convertir WebP (animado o estático) a video MP4 base
    let exitoBase = await ejecutarCmd(FFMPEG, [
      '-y', '-nostdin',
      '-i', inpWebp,
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-pix_fmt', 'yuv420p',
      baseVid
    ])

    // Fallback: si FFmpeg no tiene soporte nativo de webp animado, intentar con ImageMagick (magick o convert)
    if (!exitoBase || !fs.existsSync(baseVid) || fs.statSync(baseVid).size === 0) {
      exitoBase = await ejecutarCmd('magick', [inpWebp, baseVid])
      if (!exitoBase || !fs.existsSync(baseVid) || fs.statSync(baseVid).size === 0) {
        exitoBase = await ejecutarCmd('convert', [inpWebp, baseVid])
      }
    }

    if (!exitoBase || !fs.existsSync(baseVid) || fs.statSync(baseVid).size === 0) {
      limpiar(null)
      return
    }

    // Paso 2: Si tiene audio, loopear el video de forma sincronizada hasta que termine el audio
    let exitoFinal = false
    if (audioBuffer && audioBuffer.length > 0) {
      fs.writeFileSync(inpAud, audioBuffer)
      exitoFinal = await ejecutarCmd(FFMPEG, [
        '-y', '-nostdin',
        '-avoid_negative_ts', 'make_zero',
        '-stream_loop', '-1',
        '-i', baseVid,
        '-i', inpAud,
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-shortest',
        '-movflags', '+faststart',
        outVid
      ])
    } else {
      // Si no tiene audio, el video base es el video final
      try {
        fs.copyFileSync(baseVid, outVid)
        exitoFinal = true
      } catch {}
    }

    let resultado = null
    try {
      if (exitoFinal && fs.existsSync(outVid) && fs.statSync(outVid).size > 0) {
        resultado = fs.readFileSync(outVid)
      }
    } catch {}

    function limpiar(res) {
      for (const f of temporales) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
      }
      resolve(res)
    }

    limpiar(resultado)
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
        `Convierte un sticker con sonido (Sound Sticker) en un video MP4 con su pista de audio original.\n\n` +
        `*Uso:*\n` +
        `• Responde a un sticker con audio escribiendo *${p}vs*\n` +
        `• O envía un sticker con audio con *${p}vs* como pie de foto.`
    }, { quoted: msg })
  }

  await progreso('⏳ Extrayendo video y audio del sticker...')

  try {
    // 1. Descarga el sticker (WebP)
    const stickerBuffer = await downloadMediaMessage(target, 'buffer', {})
    if (!stickerBuffer) {
      return progreso('❌ No se pudo descargar el sticker.')
    }

    // 2. Extrae el audio si es un Sound Sticker (en el sticker, cita o caché)
    let audioBuffer = await descargarAudioDeSticker(target).catch(() => null)
    if (!audioBuffer && ctx?.stanzaId) {
      audioBuffer = await descargarAudioDeSticker({ key: { id: ctx.stanzaId }, message: quoted }).catch(() => null)
    }

    if (config.debug) {
      console.log(`[vs] Sticker: ${stickerBuffer.length} bytes | Audio: ${audioBuffer ? audioBuffer.length + ' bytes' : 'NO DETECTADO'}`)
    }

    // 3. Convierte a video MP4 con audio incluido
    const videoBuffer = await stickerConAudioAMp4(stickerBuffer, audioBuffer)
    if (!videoBuffer) {
      return progreso('❌ No se pudo generar el video a partir del sticker.')
    }

    const caption = audioBuffer
      ? '🎬 *Video y audio extraídos del sticker con éxito*'
      : '🎬 *Video generado a partir del sticker (sin audio)*\n\n_Nota: Si el sticker fue enviado antes de actualizar el bot o WhatsApp no adjuntó la pista de audio en la cita, puedes enviar un video nuevo con .mix para probar._'

    await progreso('✅ Video generado. Enviando...')
    return sock.sendMessage(jid, {
      video: videoBuffer,
      mimetype: 'video/mp4',
      caption
    }, { quoted: msg })

  } catch (err) {
    console.error('Error en comando vs:', err)
    return progreso('❌ Ocurrió un error al procesar el sticker.')
  }
}
