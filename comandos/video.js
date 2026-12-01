import { downloadMediaMessage } from '@whiskeysockets/baileys'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { descargarVideoUrl } from '../utils/descargas.js'
import {
  buscarVideos,
  guardarSeleccion,
  resolverSeleccion
} from '../utils/busquedas.js'

export const nombre = ['video', 'v', 'mp4']

const URL_REGEX = /https?:\/\/[^\s]+/i
const MB = 1024 * 1024

/**
 * Convierte un sticker WebP (animado o estático) a formato video MP4 estándar (H.264).
 */
function stickerAMp4(buffer) {
  return new Promise(async (resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `vid_conv_in_${id}.webp`)
    const out = path.join(os.tmpdir(), `vid_conv_out_${id}.mp4`)
    fs.writeFileSync(inp, buffer)

    const ejecutarCmd = (bin, args) => new Promise((res) => {
      const p = spawn(bin, args, { stdio: ['ignore', 'ignore', 'ignore'] })
      p.on('error', () => res(false))
      p.on('close', (code) => res(code === 0))
    })

    let exito = await ejecutarCmd(FFMPEG, [
      '-y', '-nostdin',
      '-i', inp,
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      out
    ])

    if (!exito || !fs.existsSync(out) || fs.statSync(out).size === 0) {
      exito = await ejecutarCmd('magick', [inp, out])
      if (!exito || !fs.existsSync(out) || fs.statSync(out).size === 0) {
        exito = await ejecutarCmd('convert', [inp, out])
      }
    }

    let result = null
    try {
      if (exito && fs.existsSync(out) && fs.statSync(out).size > 0) {
        result = fs.readFileSync(out)
      }
    } catch {}

    for (const f of [inp, out]) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
    }
    resolve(result)
  })
}

function duracionVideo(ruta) {
  return new Promise((resolve) => {
    const ff = spawn(FFMPEG, ['-hide_banner', '-i', ruta], { stdio: ['ignore', 'ignore', 'pipe'] })
    let salida = ''
    ff.stderr.on('data', dato => { salida += dato.toString() })
    ff.on('error', () => resolve(null))
    ff.on('close', () => {
      const match = salida.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
      if (!match) return resolve(null)
      resolve(Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]))
    })
  })
}

/** Reduce un video solo como alternativa cuando WhatsApp rechaza el original. */
async function optimizarParaWhatsApp(buffer) {
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const entrada = path.join(os.tmpdir(), `video_in_${id}.mp4`)
  const salida = path.join(os.tmpdir(), `video_out_${id}.mp4`)
  fs.writeFileSync(entrada, buffer)

  try {
    const segundos = await duracionVideo(entrada)
    if (!segundos || segundos <= 0) return null

    // 1.9 GB deja margen para el límite habitual de 2 GB de WhatsApp.
    const limiteMb = Math.max(10, Number(config.maxVideoWhatsAppMb) || 1900)
    const bitrateTotal = Math.floor((limiteMb * MB * 8 * 0.94) / segundos)
    const bitrateAudio = Math.min(128000, Math.max(48000, Math.floor(bitrateTotal * 0.08)))
    const bitrateVideo = Math.max(120000, bitrateTotal - bitrateAudio)

    const exito = await new Promise(resolve => {
      const ff = spawn(FFMPEG, [
        '-y', '-nostdin', '-i', entrada,
        '-vf', "scale='min(iw,1280)':-2",
        '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', String(bitrateVideo),
        '-maxrate', String(Math.floor(bitrateVideo * 1.1)), '-bufsize', String(bitrateVideo * 2),
        '-c:a', 'aac', '-b:a', String(bitrateAudio),
        '-movflags', '+faststart', salida
      ], { stdio: ['ignore', 'ignore', 'ignore'] })
      ff.on('error', () => resolve(false))
      ff.on('close', code => resolve(code === 0 && fs.existsSync(salida) && fs.statSync(salida).size > 0))
    })
    return exito ? fs.readFileSync(salida) : null
  } finally {
    for (const archivo of [entrada, salida]) {
      try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
    }
  }
}

export async function enviarVideoConFallback(sock, jid, buffer, caption, quoted) {
  try {
    return await sock.sendMessage(jid, { video: buffer, mimetype: 'video/mp4', caption }, { quoted })
  } catch (errorOriginal) {
    console.warn('WhatsApp rechazó el video original; optimizando:', errorOriginal.message)
    const optimizado = await optimizarParaWhatsApp(buffer)
    if (!optimizado) throw errorOriginal
    return sock.sendMessage(jid, {
      video: optimizado,
      mimetype: 'video/mp4',
      caption: '🎬 Video optimizado automáticamente para WhatsApp'
    }, { quoted })
  }
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const textoPropio = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.videoMessage?.caption
    || msg.message?.imageMessage?.caption || ''

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  const textoCitado = quoted?.conversation
    || quoted?.extendedTextMessage?.text
    || quoted?.videoMessage?.caption || ''

  // 1) ¿Hay una URL en el mensaje o en el mensaje citado?
  const matchUrl = textoPropio.match(URL_REGEX) || textoCitado.match(URL_REGEX)

  // 1b) Búsqueda por nombre o selección numérica de una búsqueda previa.
  const soloTexto = textoPropio.trim()
  const sinPrefijo = soloTexto.startsWith(p) ? soloTexto.slice(p.length).trim() : soloTexto
  const consulta = sinPrefijo.split(/\s+/).filter(Boolean).slice(1).join(' ').trim()

  let url = matchUrl?.[0] || ''
  if (!url && consulta) {
    if (/^\d+$/.test(consulta)) {
      const seleccion = resolverSeleccion(jid, consulta)
      if (seleccion) url = seleccion.url
    }

    if (!url) {
      await sock.sendMessage(jid, { text: `🔎 Buscando video: *${consulta}*...` }, { quoted: msg })
      const resultados = await buscarVideos(consulta, { limite: 5 })
      if (!resultados.length) {
        return sock.sendMessage(jid, {
          text: `❌ No encontré resultados para *${consulta}*.`
        }, { quoted: msg })
      }
      guardarSeleccion(jid, resultados)
      url = resultados[0].url
      await sock.sendMessage(jid, {
        text: `🎬 Elegí: *${resultados[0].titulo}*${resultados[0].canal ? ` — ${resultados[0].canal}` : ''}\n${url}`
      }, { quoted: msg })
    }
  }

  if (url) {
    await sock.sendMessage(jid, { text: `⏳ Descargando video desde el enlace...` }, { quoted: msg })

    try {
      const videoBuffer = await descargarVideoUrl(url)
      if (!videoBuffer) {
        return sock.sendMessage(jid, {
          text: '❌ No se pudo descargar el video del enlace. Verifica que sea público y disponible.'
        }, { quoted: msg })
      }

      return enviarVideoConFallback(sock, jid, videoBuffer, '🎬 Video descargado con éxito', msg)
    } catch (err) {
      console.error('Error en descarga de video por URL:', err)
      return sock.sendMessage(jid, { text: '❌ Ocurrió un error al procesar el enlace de video.' }, { quoted: msg })
    }
  }

  // 2) ¿Se está respondiendo a un sticker? (convierte sticker a MP4)
  const target = quoted
    ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    : msg

  const m = target.message
  if (m?.stickerMessage) {
    await sock.sendMessage(jid, { text: '⏳ Convirtiendo sticker a video MP4...' }, { quoted: msg })

    try {
      const stickerBuffer = await downloadMediaMessage(target, 'buffer', {})
      if (!stickerBuffer) {
        return sock.sendMessage(jid, { text: '❌ No se pudo descargar el sticker.' }, { quoted: msg })
      }

      const videoBuffer = await stickerAMp4(stickerBuffer)
      if (!videoBuffer) {
        return sock.sendMessage(jid, { text: '❌ Falló la conversión del sticker a video.' }, { quoted: msg })
      }

      return sock.sendMessage(jid, {
        video: videoBuffer,
        mimetype: 'video/mp4',
        caption: '🎬 Sticker convertido a video con éxito'
      }, { quoted: msg })
    } catch (err) {
      console.error('Error al convertir sticker a video:', err)
      return sock.sendMessage(jid, { text: '❌ Error al procesar el sticker.' }, { quoted: msg })
    }
  }

  // 3) Si no es URL ni sticker, mostrar mensaje de ayuda
  return sock.sendMessage(jid, {
    text: `🎬 *Descargador y Conversor de Video*\n\n` +
      `*Opciones de uso:*\n` +
      `1️⃣ *Descargar enlace:* Envía *${p}video <link>* (YouTube, TikTok, etc.)\n` +
      `2️⃣ *Sticker a video:* Responde a cualquier sticker con *${p}video* para convertirlo a MP4.`
  }, { quoted: msg })
}
