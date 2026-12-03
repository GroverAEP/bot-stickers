// .fusionar — Une varios videos en uno solo.
//
// Fuentes: los videos recientes del chat, el video citado (con los anteriores)
// o varios videos enviados seguidos. Normaliza resolución, FPS y audio para
// que la unión sea perfecta aunque los videos tengan formatos distintos.
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { crearEstado } from '../utils/estado.js'
import { contextoMedia } from '../utils/media-message.js'
import {
  descargarMediaConRespaldo,
  obtenerMediasRecientes,
  obtenerMediaRecientePorId
} from '../utils/ultimo-media.js'

export const nombre = [
  'fusionar',
  'fusionarvideos',
  'fusionar-videos',
  'vidfusi',
  'vidfusion',
  'videofusi',
  'unirvideos',
  'unir-videos',
  'mergevideos',
  'merge-videos',
  'concatenar',
  'juntarvideos',
  'unirvideo'
]

const MAX_VIDEOS = 8
const MAX_DURACION = 300 // segundos en total
const FPS = 30

function ayuda(p) {
  return `🎞️ *${p}fusionar* — Unir varios videos\n\n` +
    `*Uso:*\n` +
    `• ${p}fusionar — une los videos recientes del chat.\n` +
    `• ${p}fusionar 3 — une los últimos 3 videos.\n` +
    `• Responde a un video con ${p}fusionar 2 — usa el video citado y el anterior.\n\n` +
    `*Opciones:*\n` +
    `• *--recortar* — recorta para llenar el cuadro (sin bordes negros).\n` +
    `• *--vertical | --horizontal | --cuadrado* — orientación del resultado.\n` +
    `• *--silencio* — quita el audio de todos los videos.\n\n` +
    `_Máximo ${MAX_VIDEOS} videos y ${MAX_DURACION / 60} minutos en total._`
}

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.videoMessage?.caption
    || m.imageMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function parsearArgumentos(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  const tokens = sinPrefijo.split(/\s+/).filter(Boolean).slice(1)

  const opciones = {
    cantidad: null,
    recortar: false,
    orientacion: null,
    silencio: false
  }

  for (let i = 0; i < tokens.length; i++) {
    const low = tokens[i].toLowerCase()

    if (/^\d+$/.test(tokens[i]) && opciones.cantidad == null) {
      opciones.cantidad = Math.min(MAX_VIDEOS, Math.max(1, Number.parseInt(tokens[i], 10)))
      continue
    }
    if (['--n', '-n'].includes(low)) {
      const n = Number.parseInt(tokens[i + 1], 10)
      if (Number.isFinite(n)) {
        opciones.cantidad = Math.min(MAX_VIDEOS, Math.max(1, n))
        i++
      }
      continue
    }
    if (['--recortar', '--crop', '--cover'].includes(low)) {
      opciones.recortar = true
      continue
    }
    if (['--vertical', '--horizontal', '--cuadrado'].includes(low)) {
      opciones.orientacion = low.slice(2)
      continue
    }
    if (['--silencio', '--mudo', '--sin-audio'].includes(low)) {
      opciones.silencio = true
      continue
    }
  }

  return opciones
}

/** Reúne los videos objetivo del chat. */
function recolectarVideos(msg, opciones) {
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
      .filter((e) => e.tipo === 'video')
      .slice(0, opciones.cantidad || MAX_VIDEOS)
  } else {
    candidatos = recientes
      .filter((e) => e.tipo === 'video')
      .slice(0, opciones.cantidad || MAX_VIDEOS)
  }

  // Sin cantidad explícita, solo videos de los últimos 30 minutos.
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
      return true
    })
    .reverse()
}

async function descargarVideos(entradas, sock, jid, alProgresar) {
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

  await Promise.all(Array.from({ length: Math.min(2, entradas.length) }, () => trabajador()))
  return buffers
}

function sondearVideo(archivo) {
  return new Promise((resolve) => {
    const proceso = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration:stream=codec_type,width,height',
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
        const video = streams.find((s) => s.codec_type === 'video')
        if (!video) return resolve(null)
        resolve({
          width: Number(video.width) || 0,
          height: Number(video.height) || 0,
          duracion: Number.parseFloat(datos.format?.duration) || 0,
          tieneAudio: streams.some((s) => s.codec_type === 'audio')
        })
      } catch {
        resolve(null)
      }
    })
  })
}

function lienzoPara(info, orientacion) {
  if (orientacion === 'vertical') return { W: 720, H: 1280 }
  if (orientacion === 'horizontal') return { W: 1280, H: 720 }
  if (orientacion === 'cuadrado') return { W: 1080, H: 1080 }

  if (info?.width && info?.height) {
    const ratio = info.width / info.height
    if (ratio > 1.2) return { W: 1280, H: 720 }
    if (ratio < 0.83) return { W: 720, H: 1280 }
  }
  return { W: 1080, H: 1080 }
}

export function fusionar({ videos, opciones }) {
  return new Promise((resolve) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `fusionar_${id}_`))
    const salida = path.join(dir, 'video.mp4')
    const rutas = []

    try {
      videos.forEach((video, i) => {
        const ruta = path.join(dir, `video_${i}.mp4`)
        fs.writeFileSync(ruta, video.buffer)
        rutas.push(ruta)
      })
    } catch (err) {
      fs.rmSync(dir, { recursive: true, force: true })
      return resolve({ buffer: null, error: `No se pudieron preparar los videos: ${err.message}` })
    }

    ;(async () => {
      try {
        const infos = []
        for (const ruta of rutas) {
          const info = await sondearVideo(ruta)
          if (!info) {
            fs.rmSync(dir, { recursive: true, force: true })
            return resolve({ buffer: null, error: 'Uno de los archivos no es un video válido.' })
          }
          infos.push(info)
        }

        const n = rutas.length
        const { W, H } = lienzoPara(infos[0], opciones.orientacion)
        const total = infos.reduce((suma, info) => suma + info.duracion, 0)

        if (total > MAX_DURACION) {
          fs.rmSync(dir, { recursive: true, force: true })
          return resolve({
            buffer: null,
            error: `La duración total es ${Math.round(total)}s y el máximo es ${MAX_DURACION}s. ` +
              'Usa menos videos o recórtalos antes.'
          })
        }

        const conAudio = !opciones.silencio && infos.some((info) => info.tieneAudio)
        const filtros = []

        for (let i = 0; i < n; i++) {
          const base = `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=`
          const ajuste = opciones.recortar
            ? `${base}increase,crop=${W}:${H}`
            : `${base}decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black`
          filtros.push(`${ajuste},fps=${FPS},setsar=1,format=yuv420p[v${i}]`)

          if (conAudio) {
            if (infos[i].tieneAudio) {
              const dur = Math.max(0.1, infos[i].duracion)
              filtros.push(
                `[${i}:a]aresample=44100,apad=whole_dur=${dur.toFixed(3)},` +
                `aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`
              )
            } else {
              filtros.push(
                `aevalsrc=0:d=${Math.max(0.1, infos[i].duracion).toFixed(3)}:s=44100,` +
                `aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`
              )
            }
          }
        }

        const entradasConcat = []
        for (let i = 0; i < n; i++) {
          entradasConcat.push(`[v${i}]`)
          if (conAudio) entradasConcat.push(`[a${i}]`)
        }

        filtros.push(
          `${entradasConcat.join('')}concat=n=${n}:v=1:a=${conAudio ? 1 : 0}[vout]` +
          (conAudio ? '[aout]' : '')
        )

        const args = ['-y', '-nostdin', '-hide_banner', '-loglevel', 'error']
        for (const ruta of rutas) args.push('-i', ruta)
        args.push(
          '-filter_complex', filtros.join(';'),
          '-map', '[vout]'
        )
        if (conAudio) args.push('-map', '[aout]', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2')
        args.push(
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '23',
          '-pix_fmt', 'yuv420p',
          '-r', String(FPS),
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
    const entradas = recolectarVideos(msg, opciones)
    if (entradas.length < 2) {
      return sock.sendMessage(jid, {
        text: `⚠️ Necesito al menos 2 videos para fusionar.\n\n` +
          `Envía los videos seguidos y escribe *${p}fusionar*, o responde a uno de ellos.\n\n${ayuda(p)}`
      }, { quoted: msg })
    }

    await progreso(`⬇️ Descargando ${entradas.length} videos...`)
    const buffers = await descargarVideos(entradas, sock, jid, (listos, total) => {
      progreso(`⬇️ Descargando videos... (${listos}/${total})`).catch(() => {})
    })

    const videos = []
    for (let i = 0; i < entradas.length; i++) {
      if (buffers[i]?.length) videos.push({ buffer: buffers[i] })
    }

    if (videos.length < 2) {
      return progreso('❌ No pude descargar al menos 2 videos. Inténtalo de nuevo.')
    }

    await progreso(`🎬 Uniendo ${videos.length} videos...`)
    const resultado = await fusionar({ videos, opciones })

    if (!resultado.buffer?.length) {
      return progreso(`❌ No pude unir los videos.\n${resultado.error || ''}`.trim())
    }

    const detalles = [
      '🎞️ *Videos unidos*',
      `• ${videos.length} videos`,
      resultado.duracion ? `• ${resultado.duracion.toFixed(1)}s` : '',
      opciones.silencio ? '• Sin audio' : ''
    ].filter(Boolean).join('\n')

    await estado?.eliminar()
    return sock.sendMessage(jid, {
      video: resultado.buffer,
      mimetype: 'video/mp4',
      caption: detalles,
      gifPlayback: false
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando fusionar:', err)
    return progreso(`❌ Error al fusionar los videos.\n${err.message || err}`)
  }
}
