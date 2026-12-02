// .cortaraudio — Recorta un audio (o el audio de un video) entre dos segundos.
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import { normalizarMedia, objetivoMedia } from '../utils/media-message.js'
import {
  descargarMediaConRespaldo,
  obtenerUltimoMedia
} from '../utils/ultimo-media.js'
import {
  argumentosComando,
  duracionDeBuffer,
  formatearTiempo,
  parsearSegundos
} from '../utils/edicion-video.js'

export const nombre = [
  'cortaraudio',
  'cortar-audio',
  'cortar_audio',
  'trim-audio',
  'audiotrim',
  'recortaraudio',
  'cortar-musica'
]

function ayuda(p) {
  return `🎵 *${p}cortaraudio* — Recorta un audio\n\n` +
    `*Uso:* ${p}cortaraudio <inicio> [fin]\n` +
    `Ejemplos:\n` +
    `• ${p}cortaraudio 0 30  (primeros 30 segundos)\n` +
    `• ${p}cortaraudio 1:20 1:50  (del 1:20 al 1:50)\n` +
    `• ${p}cortaraudio 10  (desde el segundo 10 hasta el final)\n\n` +
    `_Responde a un audio o video, envíalo con el comando o usa el último medio del chat._`
}

/** Devuelve el contenido de audio/video de un mensaje. */
function audioDe(mensaje = {}) {
  const m = normalizarMedia(mensaje) || mensaje
  if (m.audioMessage) return { tipo: 'audio', media: m.audioMessage }
  if (m.videoMessage) return { tipo: 'video', media: m.videoMessage }
  if (m.ptvMessage) return { tipo: 'video', media: m.ptvMessage }
  if (m.documentMessage && /^(audio|video)\//i.test(m.documentMessage.mimetype || '')) {
    return { tipo: 'documento', media: m.documentMessage }
  }
  return null
}

function objetivoAudio(msg) {
  const jid = msg.key.remoteJid
  const propio = audioDe(msg.message)
  if (propio) return { target: msg, ...propio }

  const { target, contexto } = objetivoMedia(msg)
  if (contexto?.quotedMessage) {
    const citado = audioDe(target.message)
    if (citado) return { target, ...citado }
  }

  const ultimo = obtenerUltimoMedia(jid)
  const ultimoMedia = ultimo ? audioDe(ultimo.message) : null
  if (ultimo && ultimoMedia) {
    return {
      target: { key: ultimo.key, message: ultimo.message },
      ...ultimoMedia
    }
  }

  return null
}

function recortarAudio(buffer, inicio, fin) {
  return new Promise((resolve) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const entrada = path.join(os.tmpdir(), `caudio_in_${id}`)
    const salida = path.join(os.tmpdir(), `caudio_out_${id}.mp3`)

    try {
      fs.writeFileSync(entrada, buffer)
    } catch {
      return resolve(null)
    }

    const args = ['-y', '-nostdin', '-ss', String(inicio), '-i', entrada]
    if (fin != null) args.push('-t', String(Math.max(0.1, fin - inicio)))
    args.push('-vn', '-c:a', 'libmp3lame', '-q:a', '3', salida)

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

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const args = argumentosComando(msg, p)

  const inicio = parsearSegundos(args[0])
  const finTexto = args[1]
  const fin = finTexto != null ? parsearSegundos(finTexto) : null

  if (inicio == null || (finTexto != null && fin == null) || (fin != null && fin <= inicio)) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const objetivo = objetivoAudio(msg)
  if (!objetivo) {
    return sock.sendMessage(jid, {
      text: `⚠️ No encontré un audio.\n\n` +
        `Responde a un audio o video con *${p}cortaraudio ${args[0] || ''} ${finTexto || ''}* ` +
        `o envíalo con el comando.\n\n${ayuda(p)}`
    }, { quoted: msg })
  }

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  try {
    await progreso('🎧 Descargando audio...')
    const buffer = await descargarMediaConRespaldo(objetivo.target, jid, sock)
    if (!buffer?.length) {
      return progreso('❌ No pude descargar el audio.')
    }

    const duracion = await duracionDeBuffer(buffer)
    if (duracion > 0 && inicio >= duracion) {
      return progreso(`❌ El inicio (${formatearTiempo(inicio)}) supera la duración (${formatearTiempo(duracion)}).`)
    }

    const final = fin != null
      ? (duracion > 0 ? Math.min(fin, duracion) : fin)
      : duracion || null

    if (final != null && final <= inicio) {
      return progreso('❌ El tramo seleccionado está vacío.')
    }

    await progreso('✂️ Cortando audio...')
    const recortado = await recortarAudio(buffer, inicio, final)
    if (!recortado?.length) {
      return progreso('❌ No pude cortar el audio. ¿El video tiene pista de sonido?')
    }

    await progreso('✅ Audio cortado. Enviando...')
    await estado.eliminar()
    return sock.sendMessage(jid, {
      audio: recortado,
      mimetype: 'audio/mpeg',
      ptt: false
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando cortaraudio:', err)
    return progreso(`❌ Error al cortar el audio.\n${err.message || err}`)
  }
}
