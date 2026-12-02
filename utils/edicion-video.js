// Utilidades compartidas para los comandos de edición de video
// (.cortar, .dividir, .girar): localizar el video, descargarlo, medir su
// duración y procesarlo con FFmpeg.
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { normalizarMedia } from './media-message.js'
import {
  descargarMediaConRespaldo,
  obtenerUltimoMedia
} from './ultimo-media.js'

function idTemporal() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

function contextoDe(message = {}) {
  return message.extendedTextMessage?.contextInfo
    || message.imageMessage?.contextInfo
    || message.videoMessage?.contextInfo
    || message.audioMessage?.contextInfo
    || message.documentMessage?.contextInfo
    || message.stickerMessage?.contextInfo
    || normalizarMedia(message).extendedTextMessage?.contextInfo
}

/** Devuelve el contenido de video de un mensaje (video, nota de video o documento). */
export function videoDe(mensaje = {}) {
  const m = normalizarMedia(mensaje) || mensaje
  if (m.videoMessage) return m.videoMessage
  if (m.ptvMessage) return m.ptvMessage
  if (m.documentMessage && /^video\//i.test(m.documentMessage.mimetype || '')) return m.documentMessage
  return null
}

/** Texto del mensaje, incluido el pie de foto. */
export function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

/** Argumentos escritos después del comando. */
export function argumentosComando(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  return sinPrefijo.split(/\s+/).filter(Boolean).slice(1)
}

/**
 * Busca el video objetivo: el enviado con el comando, el citado o el último
 * video reciente del chat (igual que .mix).
 */
export function objetivoVideo(msg) {
  const jid = msg.key.remoteJid
  const propio = videoDe(msg.message)
  if (propio) return { target: msg, video: propio }

  const ctx = contextoDe(msg.message)
  const citado = ctx?.quotedMessage ? videoDe(ctx.quotedMessage) : null
  if (citado) {
    return {
      target: {
        key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant },
        message: ctx.quotedMessage
      },
      video: citado
    }
  }

  const ultimo = obtenerUltimoMedia(jid)
  const videoUltimo = ultimo ? videoDe(ultimo.message) : null
  if (ultimo && videoUltimo) {
    return {
      target: {
        key: { remoteJid: jid, id: ultimo.key.id, participant: ultimo.key.participant },
        message: ultimo.message
      },
      video: videoUltimo
    }
  }

  return null
}

/** Descarga el video a un Buffer. */
export async function descargarVideo(objetivo, sock = null) {
  try {
    return await descargarMediaConRespaldo(
      objetivo.target,
      objetivo.target?.key?.remoteJid,
      sock
    )
  } catch (err) {
    console.error('No se pudo descargar el video:', err?.message || err)
    return null
  }
}

/** Duración en segundos de un archivo (0 si no se puede determinar). */
export function duracionDeArchivo(archivo) {
  return new Promise((resolve) => {
    const proceso = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      archivo
    ], { stdio: ['ignore', 'pipe', 'ignore'] })

    let salida = ''
    proceso.stdout.on('data', (trozo) => { salida += trozo.toString() })
    proceso.on('error', () => resolve(0))
    proceso.on('close', () => {
      const segundos = Number.parseFloat(salida.trim())
      resolve(Number.isFinite(segundos) && segundos > 0 ? segundos : 0)
    })
  })
}

/** Duración en segundos de un Buffer de video (0 si no se puede determinar). */
export async function duracionDeBuffer(buffer) {
  const archivo = path.join(os.tmpdir(), `edit_dur_${idTemporal()}.mp4`)
  try {
    fs.writeFileSync(archivo, buffer)
    return await duracionDeArchivo(archivo)
  } catch {
    return 0
  } finally {
    try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
  }
}

/**
 * Recorta y/o filtra un video con FFmpeg y devuelve el MP4 resultante.
 * @param {Buffer} buffer
 * @param {{inicio?: number, duracion?: number, filtro?: string}} opciones
 */
export function procesarVideo(buffer, { inicio = null, duracion = null, filtro = null } = {}) {
  return new Promise((resolve) => {
    const id = idTemporal()
    const entrada = path.join(os.tmpdir(), `edit_in_${id}.mp4`)
    const salida = path.join(os.tmpdir(), `edit_out_${id}.mp4`)

    try {
      fs.writeFileSync(entrada, buffer)
    } catch {
      return resolve(null)
    }

    const args = ['-y', '-nostdin']
    if (inicio != null) args.push('-ss', String(inicio))
    args.push('-i', entrada)
    if (duracion != null) args.push('-t', String(duracion))
    if (filtro) args.push('-vf', filtro)
    args.push(
      '-map', '0:v:0',
      '-map', '0:a:0?',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      salida
    )

    const proceso = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] })
    proceso.on('error', () => finalizar(null))
    proceso.on('close', (codigo) => {
      let resultado = null
      try {
        if (codigo === 0 && fs.existsSync(salida) && fs.statSync(salida).size > 0) {
          resultado = fs.readFileSync(salida)
        }
      } catch {}
      finalizar(resultado)
    })

    function finalizar(resultado) {
      for (const archivo of [entrada, salida]) {
        try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
      }
      resolve(resultado)
    }
  })
}

/** Convierte "90", "1:30" o "01:02:03" a segundos. Devuelve null si no es válido. */
export function parsearSegundos(valor) {
  if (valor == null) return null
  const texto = String(valor).trim()
  if (!texto) return null
  if (/^\d+(?:\.\d+)?$/.test(texto)) return Number(texto)

  const partes = texto.split(':')
  if (partes.length < 2 || partes.length > 3) return null
  if (!partes.every((parte) => /^\d+$/.test(parte))) return null
  const numeros = partes.map(Number)
  if (numeros.slice(1).some((n) => n > 59)) return null
  if (numeros.length === 2) return numeros[0] * 60 + numeros[1]
  return numeros[0] * 3600 + numeros[1] * 60 + numeros[2]
}

/** Formatea segundos como "12s", "1:05" o "1:02:03". */
export function formatearTiempo(segundos) {
  const total = Math.max(0, Math.round(Number(segundos) || 0))
  const horas = Math.floor(total / 3600)
  const minutos = Math.floor((total % 3600) / 60)
  const segs = total % 60
  if (horas > 0) return `${horas}:${String(minutos).padStart(2, '0')}:${String(segs).padStart(2, '0')}`
  if (minutos > 0) return `${minutos}:${String(segs).padStart(2, '0')}`
  return `${segs}s`
}
