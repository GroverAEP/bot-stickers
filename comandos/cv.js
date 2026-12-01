import { downloadMediaMessage } from '@whiskeysockets/baileys'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'

export const nombre = ['cv', 'velocidad', 'speed', 'cambiarvelocidad']


/**
 * Construye la cadena de filtros 'atempo' para FFmpeg.
 * Como cada filtro 'atempo' solo soporta entre 0.5 y 2.0,
 * se encadenan varios filtros si la velocidad supera 2.0 (ej. 3.0 => atempo=2.0,atempo=1.5).
 */
function construirFiltroAudio(v) {
  const filtros = []
  let rem = v
  while (rem > 2.0) {
    filtros.push('atempo=2.0')
    rem /= 2.0
  }
  while (rem < 0.5) {
    filtros.push('atempo=0.5')
    rem /= 0.5
  }
  filtros.push(`atempo=${rem.toFixed(4)}`)
  return filtros.join(',')
}

/**
 * Verifica si el archivo de video contiene una pista de audio.
 */
function tienePistaAudio(videoPath) {
  return new Promise((resolve) => {
    const ff = spawn(FFMPEG, [
      '-nostdin',
      '-i', videoPath
    ], { stdio: ['ignore', 'pipe', 'pipe'] })

    let errLog = ''
    ff.stderr.on('data', (d) => { errLog += d.toString() })
    ff.on('close', () => {
      // Si en los streams figura 'Audio:', tiene pista de audio
      resolve(/Audio:\s/i.test(errLog))
    })
    ff.on('error', () => resolve(false))
  })
}

/**
 * Modifica la velocidad del video y de su audio según el factor indicado.
 */
function procesarVelocidadVideo(buffer, velocidad) {
  return new Promise(async (resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `cv_in_${id}.mp4`)
    const out = path.join(os.tmpdir(), `cv_out_${id}.mp4`)
    fs.writeFileSync(inp, buffer)

    const tieneAudio = await tienePistaAudio(inp)
    const filtroVideo = `setpts=(1/${velocidad})*PTS`

    const args = [
      '-y', '-nostdin',
      '-i', inp,
      '-vf', filtroVideo
    ]

    if (tieneAudio) {
      args.push('-af', construirFiltroAudio(velocidad))
      args.push('-c:a', 'aac', '-b:a', '128k')
    } else {
      args.push('-an')
    }

    args.push(
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '22',
      '-movflags', '+faststart',
      out
    )

    const exito = await new Promise((res) => {
      const ff = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] })
      ff.on('close', (code) => res(code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0))
      ff.on('error', () => res(false))
    })

    let resultado = null
    try {
      if (exito && fs.existsSync(out) && fs.statSync(out).size > 0) {
        resultado = fs.readFileSync(out)
      }
    } catch {}

    for (const f of [inp, out]) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
    }

    resolve(resultado)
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

  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.videoMessage?.caption
    || msg.message?.imageMessage?.caption || ''

  // Extraer el argumento de velocidad (ejemplo: .cv 1.2, .cv 1.4, .cv x2, etc.)
  const partes = texto.trim().split(/\s+/)
  const argVel = partes.slice(1).join(' ')
  const match = argVel.match(/(?:x)?(\d+(?:[.,]\d+)?)(?:x)?/i)

  if (!match) {
    return sock.sendMessage(jid, {
      text: `⏩ *Cambiar velocidad de un video*\n\n` +
        `Uso: Responde a un video (o envíalo) con *${p}cv <velocidad>*\n` +
        `Rango permitido: *1.0* hasta *3.0*\n\n` +
        `_Ejemplos:_\n` +
        `• *${p}cv 1.2*\n` +
        `• *${p}cv 1.4*\n` +
        `• *${p}cv 2.0*\n` +
        `• *${p}cv 3.0*`
    }, { quoted: msg })
  }

  const velocidad = parseFloat(match[1].replace(',', '.'))
  if (isNaN(velocidad) || velocidad < 1.0 || velocidad > 3.0) {
    return sock.sendMessage(jid, {
      text: `⚠️ La velocidad debe estar en un rango entre *1.0* y *3.0*.\n\n` +
        `_Ejemplos: *${p}cv 1.2*, *${p}cv 1.5*, *${p}cv 2.0*, *${p}cv 3.0*_`
    }, { quoted: msg })
  }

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
      text: `⚠️ Debes enviar o responder a un video con *${p}cv ${velocidad}*.`
    }, { quoted: msg })
  }

  try {
    await progreso(`⏳ Ajustando velocidad a *x${velocidad}*...`)

    const buffer = await downloadMediaMessage(target, 'buffer', {})
    const videoAcelerado = await procesarVelocidadVideo(buffer, velocidad)

    if (!videoAcelerado) {
      return progreso('❌ No se pudo procesar la velocidad del video.')
    }

    await progreso('✅ Video procesado. Enviando...')
    return sock.sendMessage(jid, {
      video: videoAcelerado,
      mimetype: 'video/mp4',
      caption: `⏩ Video procesado a velocidad *x${velocidad}*`
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando cv:', err)
    return progreso('❌ Ocurrió un error al cambiar la velocidad del video.')
  }
}
