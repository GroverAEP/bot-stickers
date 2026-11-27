// Conversiones de stickers WebP (estáticos o animados) a imagen y video.
// Usa FFmpeg del sistema y, como respaldo, ImageMagick si está disponible.
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'

function ejecutarCmd(bin, args) {
  return new Promise((resolve) => {
    const proceso = spawn(bin, args, { stdio: ['ignore', 'ignore', 'ignore'] })
    proceso.on('error', () => resolve(false))
    proceso.on('close', (codigo) => resolve(codigo === 0))
  })
}

function idTemporal() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

/** Duración en segundos de un archivo multimedia usando ffprobe (null si falla). */
function duracionDeArchivo(archivo) {
  return new Promise((resolve) => {
    const proceso = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      archivo
    ], { stdio: ['ignore', 'pipe', 'ignore'] })

    let salida = ''
    proceso.stdout.on('data', (trozo) => { salida += trozo.toString() })
    proceso.on('error', () => resolve(null))
    proceso.on('close', (codigo) => {
      const segundos = Number.parseFloat(salida.trim())
      resolve(codigo === 0 && Number.isFinite(segundos) && segundos > 0 ? segundos : null)
    })
  })
}

/** true si el WebP contiene animación (chunk ANIM) o WhatsApp lo marcó como animado. */
export function esStickerAnimado(buffer, sticker = {}) {
  if (sticker?.isAnimated) return true
  try {
    return buffer.includes(Buffer.from('ANIM'))
  } catch {
    return false
  }
}

/**
 * Convierte un sticker WebP a PNG. Si es animado, devuelve el primer fotograma.
 */
export function stickerAImagen(buffer) {
  return new Promise(async (resolve) => {
    const id = idTemporal()
    const entrada = path.join(os.tmpdir(), `toimg_in_${id}.webp`)
    const salida = path.join(os.tmpdir(), `toimg_out_${id}.png`)
    fs.writeFileSync(entrada, buffer)

    let exito = await ejecutarCmd(FFMPEG, [
      '-y', '-nostdin',
      '-i', entrada,
      '-frames:v', '1',
      '-c:v', 'png',
      salida
    ])

    if (!exito || !fs.existsSync(salida) || fs.statSync(salida).size === 0) {
      exito = await ejecutarCmd('magick', [`${entrada}[0]`, salida])
      if (!exito || !fs.existsSync(salida) || fs.statSync(salida).size === 0) {
        exito = await ejecutarCmd('convert', [`${entrada}[0]`, salida])
      }
    }

    let resultado = null
    try {
      if (exito && fs.existsSync(salida) && fs.statSync(salida).size > 0) {
        resultado = fs.readFileSync(salida)
      }
    } catch {}

    for (const archivo of [entrada, salida]) {
      try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
    }
    resolve(resultado)
  })
}

/**
 * Convierte un sticker WebP a MP4. Si recibe audio (Sound Sticker), lo incluye
 * y repite el video hasta que termine el audio.
 */
export function stickerAVideo(buffer, { audioBuffer = null, animado = false } = {}) {
  return new Promise(async (resolve) => {
    const id = idTemporal()
    const entrada = path.join(os.tmpdir(), `tovideo_in_${id}.webp`)
    const baseVid = path.join(os.tmpdir(), `tovideo_base_${id}.mp4`)
    const entradaAudio = path.join(os.tmpdir(), `tovideo_audio_${id}.ogg`)
    const salida = path.join(os.tmpdir(), `tovideo_out_${id}.mp4`)
    const temporales = [entrada, baseVid, entradaAudio, salida]

    fs.writeFileSync(entrada, buffer)

    // Paso 1: WebP (animado o estático) -> MP4 base.
    let exitoBase = await ejecutarCmd(FFMPEG, [
      '-y', '-nostdin',
      '-i', entrada,
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-pix_fmt', 'yuv420p',
      baseVid
    ])

    if (!exitoBase || !fs.existsSync(baseVid) || fs.statSync(baseVid).size === 0) {
      exitoBase = await ejecutarCmd('magick', [entrada, baseVid])
      if (!exitoBase || !fs.existsSync(baseVid) || fs.statSync(baseVid).size === 0) {
        exitoBase = await ejecutarCmd('convert', [entrada, baseVid])
      }
    }

    if (!exitoBase || !fs.existsSync(baseVid) || fs.statSync(baseVid).size === 0) {
      return limpiar(null)
    }

    // Paso 2: si hay audio, repetir el video hasta completar el audio.
    // Si es estático y no hay audio, generar un video de 1 segundo.
    let exitoFinal = false
    if (audioBuffer && audioBuffer.length > 0) {
      fs.writeFileSync(entradaAudio, audioBuffer)
      const duracionAudio = await duracionDeArchivo(entradaAudio)
      const args = [
        '-y', '-nostdin',
        '-avoid_negative_ts', 'make_zero',
        '-stream_loop', '-1',
        '-i', baseVid,
        '-i', entradaAudio,
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-shortest'
      ]
      // `-shortest` no siempre detiene un video en bucle; fijar la duración
      // exacta del audio evita que el MP4 quede más largo de lo debido.
      if (duracionAudio) args.push('-t', duracionAudio.toFixed(3))
      args.push('-movflags', '+faststart', salida)

      exitoFinal = await ejecutarCmd(FFMPEG, args)
    } else if (!animado) {
      exitoFinal = await ejecutarCmd(FFMPEG, [
        '-y', '-nostdin',
        '-stream_loop', '-1',
        '-i', baseVid,
        '-t', '1',
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '23',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        salida
      ])
    } else {
      try {
        fs.copyFileSync(baseVid, salida)
        exitoFinal = true
      } catch {}
    }

    let resultado = null
    try {
      if (exitoFinal && fs.existsSync(salida) && fs.statSync(salida).size > 0) {
        resultado = fs.readFileSync(salida)
      }
    } catch {}

    function limpiar(res) {
      for (const archivo of temporales) {
        try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
      }
      resolve(res)
    }

    limpiar(resultado)
  })
}
