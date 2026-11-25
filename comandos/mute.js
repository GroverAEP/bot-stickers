import { downloadMediaMessage } from '@whiskeysockets/baileys'
import ffmpegPath from 'ffmpeg-static'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'

export const nombre = ['mute', 'silenciar', 'sin-audio', 'sinaudio', 'quitar-audio']

const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg'

/**
 * Elimina la pista de audio de un video dejando solo el video mudo.
 * Intenta stream copy (-c:v copy) para velocidad instantánea sin pérdida de calidad;
 * si falla, recodifica a H.264.
 */
function eliminarAudio(buffer) {
  return new Promise(async (resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `mute_in_${id}.mp4`)
    const out = path.join(os.tmpdir(), `mute_out_${id}.mp4`)
    fs.writeFileSync(inp, buffer)

    // Intento 1: Stream copy (-c:v copy) ultra-rápido sin pérdida
    let ok = await ejecutarFfmpeg([
      '-y', '-nostdin',
      '-i', inp,
      '-an',
      '-c:v', 'copy',
      '-movflags', '+faststart',
      out
    ])

    // Intento 2: Fallback recodificando con libx264 si stream copy falló
    if (!ok || !fs.existsSync(out) || fs.statSync(out).size === 0) {
      ok = await ejecutarFfmpeg([
        '-y', '-nostdin',
        '-i', inp,
        '-an',
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        out
      ])
    }

    let resultado = null
    try {
      if (ok && fs.existsSync(out) && fs.statSync(out).size > 0) {
        resultado = fs.readFileSync(out)
      }
    } catch {}

    for (const f of [inp, out]) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
    }

    resolve(resultado)
  })
}

function ejecutarFfmpeg(args) {
  return new Promise((res) => {
    const ff = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] })
    ff.on('error', () => res(false))
    ff.on('close', (code) => res(code === 0))
  })
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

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
      text: `🔇 *Eliminar audio de un video*\n\n` +
        `Responde a cualquier video (o envíalo) con *${p}mute* para quitarle el sonido.`
    }, { quoted: msg })
  }

  try {
    await sock.sendMessage(jid, { text: '⏳ Eliminando audio del video...' }, { quoted: msg })
    const buffer = await downloadMediaMessage(target, 'buffer', {})
    const videoMudo = await eliminarAudio(buffer)

    if (!videoMudo) {
      return sock.sendMessage(jid, {
        text: '❌ No se pudo silenciar el video.'
      }, { quoted: msg })
    }

    await sock.sendMessage(jid, {
      video: videoMudo,
      mimetype: 'video/mp4',
      caption: '🔇 Video silenciado (sin audio)'
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando mute:', err)
    await sock.sendMessage(jid, { text: '❌ Ocurrió un error al procesar el video.' }, { quoted: msg })
  }
}
