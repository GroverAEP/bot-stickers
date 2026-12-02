// .frame — Extrae un fotograma de un video en un segundo concreto.
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  argumentosComando,
  descargarVideo,
  duracionDeBuffer,
  formatearTiempo,
  objetivoVideo,
  parsearSegundos
} from '../utils/edicion-video.js'

export const nombre = ['frame', 'fotograma', 'miniatura', 'thumb', 'captura', 'frameimg']

function ayuda(p) {
  return `🖼️ *${p}frame* — Fotograma de un video\n\n` +
    `*Uso:* ${p}frame <segundo>\n` +
    `Ejemplos:\n` +
    `• ${p}frame 5\n` +
    `• ${p}frame 1:30\n` +
    `• ${p}frame 00:02:10\n\n` +
    `_Responde a un video, envíalo con el comando o usa el último video del chat._`
}

function extraerFrame(buffer, segundo) {
  return new Promise((resolve) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const entrada = path.join(os.tmpdir(), `frame_in_${id}.mp4`)
    const salida = path.join(os.tmpdir(), `frame_out_${id}.jpg`)

    try {
      fs.writeFileSync(entrada, buffer)
    } catch {
      return resolve(null)
    }

    const args = [
      '-y', '-nostdin',
      '-ss', String(segundo),
      '-i', entrada,
      '-frames:v', '1',
      '-q:v', '2',
      salida
    ]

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
  const segundo = parsearSegundos(args[0])

  if (segundo == null || segundo < 0) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const objetivo = objetivoVideo(msg)
  if (!objetivo) {
    return sock.sendMessage(jid, {
      text: `⚠️ No encontré un video.\n\n` +
        `Responde a un video con *${p}frame ${args[0] || ''}* o envíalo con el comando.\n\n${ayuda(p)}`
    }, { quoted: msg })
  }

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  try {
    await progreso('🎞️ Descargando video...')
    const buffer = await descargarVideo(objetivo, sock)
    if (!buffer?.length) {
      return progreso('❌ No pude descargar el video.')
    }

    const duracion = await duracionDeBuffer(buffer)
    if (duracion > 0 && segundo >= duracion) {
      return progreso(
        `❌ El segundo ${formatearTiempo(segundo)} supera la duración del video (${formatearTiempo(duracion)}).`
      )
    }

    await progreso(`🖼️ Extrayendo fotograma en ${formatearTiempo(segundo)}...`)
    const imagen = await extraerFrame(buffer, segundo)
    if (!imagen?.length) {
      return progreso('❌ No pude extraer el fotograma.')
    }

    await progreso('✅ Fotograma listo. Enviando...')
    await estado.eliminar()
    return sock.sendMessage(jid, {
      image: imagen,
      mimetype: 'image/jpeg',
      caption: `🖼️ *Fotograma* en ${formatearTiempo(segundo)}`
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando frame:', err)
    return progreso(`❌ Error al extraer el fotograma.\n${err.message || err}`)
  }
}
