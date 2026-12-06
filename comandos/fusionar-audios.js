// .audfusi — Mezcla varios audios en un solo MP3.
//
// Superpone los audios (suenan al mismo tiempo, no uno después de otro). La
// duración del resultado es la del audio más largo. Normaliza muestra, canales
// y códec para que la mezcla funcione aunque los audios tengan formatos
// distintos (MP3, OGG, M4A, WAV…). Compatible con Termux: solo usa FFmpeg del
// sistema.
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { crearEstado } from '../utils/estado.js'
import { contextoMedia, normalizarMedia } from '../utils/media-message.js'
import {
  descargarMediaConRespaldo,
  obtenerMediasRecientes,
  obtenerMediaRecientePorId,
  tipoDeMedia
} from '../utils/ultimo-media.js'

export const nombre = [
  'audfusi',
  'audfusion',
  'audiofusi',
  'fusionaraudios',
  'fusionar-audios',
  'uniraudios',
  'unir-audios',
  'mezclaraudios',
  'mezclar-audios',
  'superponeraudios',
  'mixaudios',
  'mergeaudios',
  'concatenaraudios'
]

const MAX_AUDIOS = 12
const MAX_DURACION = 600 // segundos de la mezcla (el audio más largo)

function ayuda(p) {
  return `🎧 *${p}audfusi* — Mezclar varios audios\n\n` +
    `*Uso:*\n` +
    `• ${p}audfusi — mezcla los audios recientes del chat.\n` +
    `• ${p}audfusi 2 — mezcla los últimos 2 audios.\n` +
    `• Responde a un audio con ${p}audfusi 2 — usa el audio citado y el anterior.\n\n` +
    `_Los audios suenan al mismo tiempo, no uno después de otro._\n` +
    `_La duración final es la del audio más largo._\n` +
    `_Acepta notas de voz, audios y archivos MP3, OGG, M4A o WAV._\n` +
    `_Máximo ${MAX_AUDIOS} audios y ${MAX_DURACION / 60} minutos de duración._`
}

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function parsearArgumentos(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  const tokens = sinPrefijo.split(/\s+/).filter(Boolean).slice(1)

  let cantidad = null
  for (let i = 0; i < tokens.length; i++) {
    if (/^\d+$/.test(tokens[i]) && cantidad == null) {
      cantidad = Math.min(MAX_AUDIOS, Math.max(1, Number.parseInt(tokens[i], 10)))
      continue
    }
    if (['--n', '-n'].includes(tokens[i].toLowerCase())) {
      const n = Number.parseInt(tokens[i + 1], 10)
      if (Number.isFinite(n)) {
        cantidad = Math.min(MAX_AUDIOS, Math.max(1, n))
        i++
      }
    }
  }
  return { cantidad }
}

function esAudio(m = {}) {
  return tipoDeMedia(normalizarMedia(m)) === 'audio'
}

function recolectarAudios(msg, opciones) {
  const jid = msg.key.remoteJid
  const recientes = obtenerMediasRecientes(jid)
  const ctx = contextoMedia(msg.message)
  const anclaId = ctx?.stanzaId || msg.key.id
  const ancla = obtenerMediaRecientePorId(jid, anclaId)

  let candidatos
  if (ancla) {
    const indice = recientes.findIndex((e) => e.key?.id === ancla.key?.id)
    const desde = indice >= 0 ? recientes.slice(indice) : [ancla, ...recientes]
    candidatos = desde
      .filter((e) => e.tipo === 'audio')
      .slice(0, opciones.cantidad || MAX_AUDIOS)
  } else {
    candidatos = recientes
      .filter((e) => e.tipo === 'audio')
      .slice(0, opciones.cantidad || MAX_AUDIOS)
  }

  if (opciones.cantidad == null) {
    const limite = Date.now() - 30 * 60 * 1000
    candidatos = candidatos.filter((e) => e.ts >= limite)
  }

  const vistos = new Set()
  return candidatos
    .filter((e) => {
      const id = e.key?.id || Math.random()
      if (vistos.has(id)) return false
      vistos.add(id)
      return esAudio(e.message)
    })
    .reverse()
}

async function descargarAudios(entradas, sock, jid, alProgresar) {
  const buffers = new Array(entradas.length).fill(null)
  let indice = 0
  let listos = 0

  async function trabajador() {
    while (indice < entradas.length) {
      const i = indice++
      try {
        buffers[i] = await descargarMediaConRespaldo(
          { key: entradas[i].key, message: entradas[i].message },
          jid,
          sock
        )
      } catch {}
      listos++
      alProgresar?.(listos, entradas.length)
    }
  }

  await Promise.all(Array.from({ length: Math.min(3, entradas.length) }, () => trabajador()))
  return buffers
}

function sondearAudio(archivo) {
  return new Promise((resolve) => {
    const proceso = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration:stream=codec_type',
      '-of', 'json',
      archivo
    ], { stdio: ['ignore', 'pipe', 'ignore'] })

    let salida = ''
    proceso.stdout.on('data', (d) => { salida += d.toString() })
    proceso.on('error', () => resolve(null))
    proceso.on('close', (codigo) => {
      if (codigo !== 0) return resolve(null)
      try {
        const datos = JSON.parse(salida)
        const streams = datos.streams || []
        if (!streams.some((s) => s.codec_type === 'audio')) return resolve(null)
        const duracion = Number.parseFloat(datos.format?.duration) || 0
        resolve({ duracion })
      } catch {
        resolve(null)
      }
    })
  })
}

export function mezclarAudios({ audios }) {
  return new Promise((resolve) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `audfusi_${id}_`))
    const salida = path.join(dir, 'audio.mp3')
    const rutas = []

    try {
      audios.forEach((audio, i) => {
        const ruta = path.join(dir, `audio_${i}.bin`)
        fs.writeFileSync(ruta, audio.buffer)
        rutas.push(ruta)
      })
    } catch (err) {
      fs.rmSync(dir, { recursive: true, force: true })
      return resolve({ buffer: null, error: `No se pudieron preparar los audios: ${err.message}` })
    }

    ;(async () => {
      try {
        const infos = []
        for (const ruta of rutas) {
          const info = await sondearAudio(ruta)
          if (!info) {
            fs.rmSync(dir, { recursive: true, force: true })
            return resolve({
              buffer: null,
              error: 'Uno de los archivos no tiene una pista de audio válida.'
            })
          }
          infos.push(info)
        }

        const total = Math.max(...infos.map((info) => info.duracion), 0)
        if (total > MAX_DURACION) {
          fs.rmSync(dir, { recursive: true, force: true })
          return resolve({
            buffer: null,
            error: `El audio más largo dura ${Math.round(total)}s y el máximo es ${MAX_DURACION}s. ` +
              'Recórtalo antes de mezclar.'
          })
        }

        const n = rutas.length
        const filtros = []
        for (let i = 0; i < n; i++) {
          filtros.push(
            `[${i}:a]aresample=44100,` +
            `aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`
          )
        }
        // Mezcla simultánea (superposición), no concatenación: todos los audios
        // empiezan en 0 y el resultado dura lo que el audio más largo.
        filtros.push(
          `${Array.from({ length: n }, (_, i) => `[a${i}]`).join('')}` +
          `amix=inputs=${n}:duration=longest:dropout_transition=0:normalize=0,` +
          `alimiter=limit=0.95[aout]`
        )

        const args = ['-y', '-nostdin', '-hide_banner', '-loglevel', 'error']
        for (const ruta of rutas) args.push('-i', ruta)
        args.push(
          '-filter_complex', filtros.join(';'),
          '-map', '[aout]',
          '-c:a', 'libmp3lame',
          '-q:a', '3',
          '-ar', '44100',
          '-ac', '2',
          '-movflags', '+faststart',
          salida
        )

        const proceso = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] })
        let error = ''
        proceso.stderr.on('data', (d) => { error += d.toString() })
        proceso.on('error', (err) => finalizar(null, err.message))
        proceso.on('close', (codigo) => {
          let buffer = null
          try {
            if (codigo === 0 && fs.existsSync(salida) && fs.statSync(salida).size > 0) {
              buffer = fs.readFileSync(salida)
            }
          } catch {}
          finalizar(
            buffer,
            codigo === 0
              ? ''
              : (error.trim().split('\n').slice(-3).join('\n') || `FFmpeg salió con código ${codigo}`)
          )
        })

        function finalizar(buffer, mensajeError) {
          try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
          resolve({ buffer, error: mensajeError, duracion: total })
        }
      } catch (err) {
        try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
        resolve({ buffer: null, error: err.message || String(err) })
      }
    })()
  })
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const opciones = parsearArgumentos(msg, p)

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  try {
    const entradas = recolectarAudios(msg, opciones)
    if (entradas.length < 2) {
      return sock.sendMessage(jid, {
        text: `⚠️ Necesito al menos 2 audios para mezclar.\n\n` +
          `Envía los audios seguidos y escribe *${p}audfusi*, o responde a uno de ellos.\n\n${ayuda(p)}`
      }, { quoted: msg })
    }

    await progreso(`⬇️ Descargando ${entradas.length} audios...`)
    const buffers = await descargarAudios(entradas, sock, jid, (listos, total) => {
      progreso(`⬇️ Descargando audios... (${listos}/${total})`).catch(() => {})
    })

    const audios = []
    for (let i = 0; i < entradas.length; i++) {
      if (buffers[i]?.length) audios.push({ buffer: buffers[i] })
    }

    if (audios.length < 2) {
      return progreso('❌ No pude descargar al menos 2 audios. Inténtalo de nuevo.')
    }

    await progreso(`🎧 Mezclando ${audios.length} audios...`)
    const resultado = await mezclarAudios({ audios })

    if (!resultado.buffer?.length) {
      return progreso(`❌ No pude mezclar los audios.\n${resultado.error || ''}`.trim())
    }

    await estado?.eliminar()
    return sock.sendMessage(jid, {
      audio: resultado.buffer,
      mimetype: 'audio/mpeg',
      ptt: false
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando audfusi:', err)
    return progreso(`❌ Error al mezclar los audios.\n${err.message || err}`)
  }
}
