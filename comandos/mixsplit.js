import {
  downloadContentFromMessage,
  generateWAMessage,
  prepareWAMessageMedia
} from '@whiskeysockets/baileys'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { marcarStickerConAudio, guardarAudioEnCache, agregarStreamingSidecar } from '../utils/sound-sticker.js'
import { agregarExifAWebp, agregarHashAudioAWebp } from '../utils/sticker-maker.js'
import {
  descargarMediaConRespaldo,
  obtenerUltimoMedia
} from '../utils/ultimo-media.js'
import { crearEstado } from '../utils/estado.js'

export const nombre = ['mixsplit', 'mix2', 'partir', 'splitmix', '2mix']

/** Extrae el video de un mensaje (video normal, nota de video o documento). */
function obtenerVideo(m = {}) {
  if (m.videoMessage) return m.videoMessage
  if (m.ptvMessage) return m.ptvMessage
  if (m.documentMessage && /^video\//i.test(m.documentMessage.mimetype || '')) return m.documentMessage
  return null
}

/** Comprueba si el mensaje contiene una imagen. */
function tieneImagen(m = {}) {
  return !!(m.imageMessage || (m.documentMessage && /^image\//i.test(m.documentMessage.mimetype || '')))
}

/** Descarga el video, soportando notas de video y mensajes estándar. */
async function descargarVideo(target, video, sock = null) {
  const esPtv = !!target?.message?.ptvMessage && target.message.ptvMessage === video
  if (esPtv) {
    const stream = await downloadContentFromMessage(video, 'video')
    const partes = []
    for await (const parte of stream) partes.push(parte)
    return Buffer.concat(partes)
  }
  return descargarMediaConRespaldo(target, target?.key?.remoteJid, sock)
}

/** Obtiene la duración exacta del video en segundos mediante FFmpeg. */
function obtenerDuracionExacta(buffer) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `probe_split_${id}.mp4`)
    fs.writeFileSync(inp, buffer)

    const ff = spawn(FFMPEG, ['-i', inp], { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    ff.stderr.on('data', d => { stderr += d })
    ff.on('close', () => {
      try { if (fs.existsSync(inp)) fs.unlinkSync(inp) } catch {}
      const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
      if (m) {
        const seg = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
        return resolve(seg)
      }
      resolve(0)
    })
    ff.on('error', () => {
      try { if (fs.existsSync(inp)) fs.unlinkSync(inp) } catch {}
      resolve(0)
    })
  })
}

function obtenerFiltroEscala(modo, scale) {
  if (modo === 'crop') {
    return `crop='min(iw,ih)':'min(iw,ih)',scale=${scale}:${scale}`
  }
  if (modo === 'full') {
    return `scale=${scale}:${scale}:force_original_aspect_ratio=decrease,pad=512:512:(512-iw)/2:(512-ih)/2:color=0x00000000`
  }
  return `scale='if(gt(a,1),${scale},-2)':'if(gt(a,1),-2,${scale})'`
}

/**
 * Convierte un segmento del video (ss a ss+duracion) en un sticker animado WebP.
 */
async function convertirSegmentoAWebp({ buffer, ss = 0, duracion, calidadInicial = 40, modoAspecto = 'aspect', etiqueta = '' }) {
  const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
  const inp = path.join(os.tmpdir(), `split_in_${id}.mp4`)
  fs.writeFileSync(inp, buffer)

  const MAX_STICKER_SIZE = 850 * 1024
  const fps = Math.max(1, Math.min(30, Number(config.fpsSticker) || 12))

  const tiers = [
    { quality: calidadInicial || 40, scale: 512 },
    { quality: Math.min(calidadInicial || 40, 30), scale: 440 },
    { quality: 22, scale: 380 },
    { quality: 16, scale: 320 },
    { quality: 10, scale: 280 },
    { quality: 8,  scale: 240 },
    { quality: 6,  scale: 200 }
  ]

  let resultadoFinal = null
  const temporales = [inp]

  try {
    for (let i = 0; i < tiers.length; i++) {
      const tier = tiers[i]
      const out = path.join(os.tmpdir(), `split_out_${id}_${i}.webp`)
      temporales.push(out)

      const filtroVideo = `fps=${fps}:round=near,${obtenerFiltroEscala(modoAspecto, tier.scale)}`
      const args = [
        '-y', '-nostdin',
        ...(ss > 0 ? ['-ss', String(ss)] : []),
        '-i', inp,
        '-t', String(duracion),
        '-vf', filtroVideo,
        '-vcodec', 'libwebp',
        '-lossless', '0',
        '-compression_level', '6',
        '-q:v', String(tier.quality),
        '-loop', '0',
        '-an',
        out
      ]

      const exito = await new Promise((resolve) => {
        const ff = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] })
        ff.on('error', () => resolve(false))
        ff.on('close', (code) => {
          resolve(code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0)
        })
      })

      if (exito) {
        const rawWebp = fs.readFileSync(out)
        if (rawWebp.length <= MAX_STICKER_SIZE || i === tiers.length - 1) {
          resultadoFinal = await agregarExifAWebp(rawWebp, {
            pack: config.pack || 'Citeva',
            author: etiqueta ? `${config.autor || 'Citeva'} (${etiqueta})` : (config.autor || 'Citeva'),
            categories: ['⭐', '🎵', '✂️']
          })
          break
        }
      }
    }
  } catch (err) {
    console.error('Error al convertir segmento a webp:', err)
  } finally {
    for (const f of temporales) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
    }
  }

  return resultadoFinal
}

/**
 * Extrae el audio de un segmento específico (ss a ss+duracion) en formato OGG/Opus.
 */
function extraerSegmentoAudioOpus({ buffer, ss = 0, duracion }) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `split_aud_in_${id}.mp4`)
    const out = path.join(os.tmpdir(), `split_aud_out_${id}.ogg`)
    fs.writeFileSync(inp, buffer)

    const bitrate = duracion > 120 ? '20k' : (duracion > 60 ? '24k' : '32k')

    const args = [
      '-y', '-nostdin',
      ...(ss > 0 ? ['-ss', String(ss)] : []),
      '-i', inp,
      '-vn', '-map', '0:a:0',
      '-t', String(duracion),
      '-c:a', 'libopus',
      '-b:a', bitrate,
      '-vbr', 'on',
      '-compression_level', '10',
      '-frame_duration', '20',
      '-ar', '48000',
      '-ac', '1',
      '-avoid_negative_ts', 'make_zero',
      '-map_metadata', '-1',
      '-f', 'ogg',
      out
    ]

    const ff = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] })

    const limpiar = (res) => {
      try { if (fs.existsSync(inp)) fs.unlinkSync(inp) } catch {}
      try { if (fs.existsSync(out)) fs.unlinkSync(out) } catch {}
      resolve(res)
    }

    ff.on('error', () => limpiar(null))
    ff.on('close', (code) => {
      let audio = null
      try {
        if (code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0) {
          audio = fs.readFileSync(out)
        }
      } catch {}
      limpiar(audio)
    })
  })
}

/**
 * Envía un sticker animado inyectándole su pista de audio correspondiente.
 */
async function enviarStickerConAudio(sock, jid, stickerWebp, audio, duracionAudio, quotedMsg) {
  const stickerConHash = audio
    ? await agregarHashAudioAWebp(stickerWebp, audio).catch((err) => {
        console.error('mixsplit: no se pudo añadir sound-sha256:', err)
        return stickerWebp
      })
    : stickerWebp

  const waMsg = await generateWAMessage(jid, {
    sticker: stickerConHash,
    isAnimated: true,
    width: 512,
    height: 512
  }, {
    userJid: sock.authState.creds.me.id,
    upload: sock.waUploadToServer,
    quoted: quotedMsg
  })

  const stickerMsg = waMsg.message.stickerMessage
  if (stickerMsg) {
    stickerMsg.isAnimated = true
    stickerMsg.contextInfo = stickerMsg.contextInfo || {}
    stickerMsg.stickerSentTs = Date.now()
    stickerMsg.isAvatar = false
    stickerMsg.isAiSticker = false
    stickerMsg.isLottie = false
    stickerMsg.accessibilityLabel = stickerMsg.accessibilityLabel || ''
  }

  if (audio) {
    const { audioMessage } = await prepareWAMessageMedia({
      audio,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: false,
      seconds: Math.max(1, Math.round(duracionAudio))
    }, { upload: sock.waUploadToServer })

    if (audioMessage) {
      await agregarStreamingSidecar(audioMessage, audio)
      audioMessage.contextInfo = audioMessage.contextInfo || {}
      delete audioMessage.ptt
    }

    marcarStickerConAudio(waMsg.message, audioMessage)
    guardarAudioEnCache(waMsg.key?.id, audio)
    if (stickerMsg?.fileSha256) guardarAudioEnCache(stickerMsg.fileSha256, audio)
  }

  await sock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id })
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.videoMessage?.caption
    || msg.message?.imageMessage?.caption
    || ''

  let modoAspecto = config.modoAspecto || 'aspect'
  if (/\b(crop|recorte|c)\b/i.test(texto)) modoAspecto = 'crop'
  else if (/\b(full|f|cuadro)\b/i.test(texto)) modoAspecto = 'full'
  else if (/\b(aspect|a|aspecto)\b/i.test(texto)) modoAspecto = 'aspect'

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
    || msg.message?.documentMessage?.contextInfo
  const quoted = ctx?.quotedMessage
  const maxSegundos = config.maxSegundos || 300

  // 1) Video del mensaje
  let target = msg
  let video = obtenerVideo(msg.message)

  // 2) Video citado
  if (!video && quoted && obtenerVideo(quoted)) {
    target = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    video = obtenerVideo(quoted)
  }

  // 3) Último video del chat
  if (!video) {
    const ultimo = obtenerUltimoMedia(jid)
    if (ultimo && obtenerVideo(ultimo.message)) {
      target = { key: { remoteJid: jid, id: ultimo.key.id, participant: ultimo.key.participant }, message: ultimo.message }
      video = obtenerVideo(ultimo.message)
    }
  }

  if (!video) {
    const hayImagen = tieneImagen(msg.message) || (quoted && tieneImagen(quoted))
    return sock.sendMessage(jid, {
      text: hayImagen
        ? `*${config.prefijo}mixsplit* necesita un video. Para imágenes usa *${config.prefijo}s*.`
        : `✂️ *Comando Partir Video en 2 Stickers con Audio:*\n\n` +
          `Responde a un video o envíalo con *${config.prefijo}mixsplit* (o *${config.prefijo}mix2* / *${config.prefijo}partir*).\n\n` +
          `El video se dividirá exactamente a la mitad y generará:\n` +
          `• *Sticker 1:* Mitad 1 con su audio correspondiente.\n` +
          `• *Sticker 2:* Mitad 2 con su audio correspondiente.\n\n` +
          `_Opciones de aspecto: *${config.prefijo}mixsplit crop* (1:1), *${config.prefijo}mixsplit aspect* (natural)._`
    }, { quoted: msg })
  }

  const segundosVideo = Number(video.seconds || 0)
  if (segundosVideo > maxSegundos) {
    return sock.sendMessage(jid, {
      text: `El video debe durar máximo ${maxSegundos} segundos.`
    }, { quoted: msg })
  }

  await progreso('⏳ Cortando video a la mitad y generando los 2 stickers con audio...')

  try {
    const buffer = await descargarVideo(target, video, sock)
    const duracionExacta = (await obtenerDuracionExacta(buffer)) || segundosVideo || 10

    if (duracionExacta < 1) {
      return progreso('❌ El video es demasiado corto para dividirlo.')
    }

    const mitad = duracionExacta / 2
    const duracionParte1 = mitad
    const duracionParte2 = duracionExacta - mitad
    // El sound sticker solo reproduce hasta 30 s de audio por sticker.
    const audioParte1 = Math.min(duracionParte1, 30)
    const audioParte2 = Math.min(duracionParte2, 30)

    // ─────────────────────── PARTE 1 (0 a mitad) ───────────────────────
    const [sticker1, audio1] = await Promise.all([
      convertirSegmentoAWebp({
        buffer,
        ss: 0,
        duracion: duracionParte1,
        calidadInicial: config.calidadSticker ?? 40,
        modoAspecto,
        etiqueta: 'Parte 1/2'
      }),
      extraerSegmentoAudioOpus({
        buffer,
        ss: 0,
        duracion: audioParte1
      })
    ])

    if (!sticker1) {
      throw new Error('No se pudo procesar la Parte 1 del video')
    }

    await enviarStickerConAudio(sock, jid, sticker1, audio1, audioParte1, msg)

    // Pequeña pausa entre stickers para garantizar orden de llegada en WhatsApp
    await new Promise(r => setTimeout(r, 600))

    // ─────────────────────── PARTE 2 (mitad al final) ───────────────────────
    const [sticker2, audio2] = await Promise.all([
      convertirSegmentoAWebp({
        buffer,
        ss: mitad,
        duracion: duracionParte2,
        calidadInicial: config.calidadSticker ?? 40,
        modoAspecto,
        etiqueta: 'Parte 2/2'
      }),
      extraerSegmentoAudioOpus({
        buffer,
        ss: mitad,
        duracion: audioParte2
      })
    ])

    if (!sticker2) {
      throw new Error('No se pudo procesar la Parte 2 del video')
    }

    await enviarStickerConAudio(sock, jid, sticker2, audio2, audioParte2, msg)

    if (!audio1 && !audio2) {
      await progreso('ℹ️ El video no contenía pista de audio, por lo que ambos stickers se enviaron animados sin sonido.')
    } else {
      await progreso('✅ Stickers generados y enviados.')
    }
  } catch (err) {
    console.error('Error en mixsplit:', err)
    return progreso('❌ Ocurrió un error al partir el video en 2 stickers.')
  }
}
