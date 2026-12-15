import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { instalarParcheStickerConAudio, marcarStickerConAudio, guardarAudioEnCache, agregarStreamingSidecar } from '../utils/sound-sticker.js'
import { agregarExifAWebp, agregarHashAudioAWebp } from '../utils/sticker-maker.js'
import { downloadMediaMessage, generateWAMessage, prepareWAMessageMedia } from '@whiskeysockets/baileys'
import { descargarVideoUrl } from '../utils/descargas.js'

export const nombre = ['mixlink', 'mixurl', 'saurl']

const URL_REGEX = /https?:\/\/[^\s]+/i

function obtenerFiltroEscala(modo, scale) {
  if (modo === 'crop') return `crop='min(iw,ih)':'min(iw,ih)',scale=${scale}:${scale}`
  if (modo === 'full') return `scale=${scale}:${scale}:force_original_aspect_ratio=decrease,pad=512:512:(512-iw)/2:(512-ih)/2:color=0x00000000`
  return `scale='if(gt(a,1),${scale},-2)':'if(gt(a,1),-2,${scale})'`
}

async function convertirVideoAStickerWebp(buffer, duracion, calidadInicial = 40, modoAspecto = 'aspect') {
  const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
  const inp = path.join(os.tmpdir(), `mixlink_vid_in_${id}.mp4`)
  fs.writeFileSync(inp, buffer)

  const MAX_STICKER_SIZE = 850 * 1024
  const fps = Math.max(1, Math.min(30, Number(config.fpsSticker) || 12))

  let tiers = [
    { quality: calidadInicial || 40, scale: 512 },
    { quality: Math.min(calidadInicial || 40, 30), scale: 440 },
    { quality: 22, scale: 380 },
    { quality: 16, scale: 320 },
    { quality: 10, scale: 280 },
    { quality: 8,  scale: 240 },
    { quality: 6,  scale: 200 },
    { quality: 5,  scale: 160 },
    { quality: 4,  scale: 128 },
    { quality: 3,  scale: 96 }
  ]

  let resultadoFinal = null
  const temporales = [inp]

  try {
    for (let i = 0; i < tiers.length; i++) {
      const tier = tiers[i]
      const out = path.join(os.tmpdir(), `mixlink_vid_out_${id}_${i}.webp`)
      temporales.push(out)

      const filtroVideo = `fps=${fps}:round=near,${obtenerFiltroEscala(modoAspecto, tier.scale)}`
      const args = [
        '-y', '-nostdin',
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
        ff.on('close', (code) => resolve(code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0))
      })

      if (exito) {
        const rawWebp = fs.readFileSync(out)
        if (rawWebp.length <= MAX_STICKER_SIZE || i === tiers.length - 1) {
          resultadoFinal = await agregarExifAWebp(rawWebp, { categories: ['⭐', '🎵', '😀'] })
          break
        }
      }
    }
  } catch (err) {
    console.error('Error al convertir video a sticker webp:', err)
  } finally {
    for (const f of temporales) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
    }
  }

  return resultadoFinal
}

function extraerAudioOpus(buffer, segundos) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `mixlink_in_${id}.mp4`)
    const out = path.join(os.tmpdir(), `mixlink_out_${id}.ogg`)
    fs.writeFileSync(inp, buffer)

    const bitrate = segundos > 120 ? '20k' : (segundos > 60 ? '24k' : '32k')

    const ff = spawn(FFMPEG, [
      '-y', '-nostdin',
      '-i', inp,
      '-vn', '-map', '0:a:0',
      '-t', String(segundos),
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
    ], { stdio: ['ignore', 'ignore', 'ignore'] })

    ff.on('error', () => limpiar(null))
    ff.on('close', (code) => {
      let audio = null
      try {
        if (code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0) {
          audio = fs.readFileSync(out)
          if (audio.length > 1024 * 1024) audio = null
        }
      } catch {}
      limpiar(audio)
    })

    function limpiar(result) {
      for (const f of [inp, out]) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
      }
      resolve(result)
    }
  })
}

export async function ejecutar(sock, msg) {
  instalarParcheStickerConAudio()

  const jid = msg.key.remoteJid
  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.videoMessage?.caption
    || msg.message?.imageMessage?.caption || ''

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
  const quoted = ctx?.quotedMessage
  const textoCitado = quoted?.conversation
    || quoted?.extendedTextMessage?.text
    || quoted?.videoMessage?.caption
    || quoted?.imageMessage?.caption || ''

  // El modo de aspecto puede venir en el comando o en el mensaje citado.
  const textoOpciones = `${texto} ${textoCitado}`
  let modoAspecto = config.modoAspecto || 'aspect'
  if (/\b(crop|c|cuadrado)\b/i.test(textoOpciones)) modoAspecto = 'crop'
  else if (/\b(full|f|completo)\b/i.test(textoOpciones)) modoAspecto = 'full'
  else if (/\b(aspect|a|aspecto)\b/i.test(textoOpciones)) modoAspecto = 'aspect'

  // 1) URL en el propio mensaje o en el citado.
  const matchUrl = texto.match(URL_REGEX) || textoCitado.match(URL_REGEX)

  // 2) Si el propio mensaje trae un video/imagen, se usa ese; si no, el citado.
  const propioMedia = msg.message?.videoMessage || msg.message?.imageMessage
  const targetMedia = propioMedia
    ? msg
    : (quoted ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted } : null)
  const mediaCitada = targetMedia?.message?.videoMessage || targetMedia?.message?.imageMessage

  if (!matchUrl && !mediaCitada) {
    return sock.sendMessage(jid, {
      text: `Envía un enlace de video con *${config.prefijo}mixlink <url>* o responde a un video con audio.\n\nCreo un sticker animado con audio.`
    }, { quoted: msg })
  }

  try {
    let buffer = null
    if (matchUrl) {
      buffer = await descargarVideoUrl(matchUrl[0])
    } else {
      buffer = await downloadMediaMessage(targetMedia, 'buffer', {})
    }

    if (!buffer) {
      return sock.sendMessage(jid, { text: '❌ No se pudo descargar el video. Verifica que el enlace sea público y disponible.' }, { quoted: msg })
    }

    const maxSegundos = config.maxSegundos || 300
    const segundosMedia = Number(mediaCitada?.seconds || 0)
    const duracionVideo = Math.min(segundosMedia || maxSegundos, maxSegundos)
    const duracionAudio = Math.min(config.audioStickerSegundos || maxSegundos, duracionVideo, 30)

    const stickerWebp = await convertirVideoAStickerWebp(buffer, duracionVideo, config.calidadSticker ?? 40, modoAspecto)
    if (!stickerWebp) throw new Error('No se pudo procesar el video a WebP animado')

    const audio = await extraerAudioOpus(buffer, duracionAudio)

    const stickerConHash = audio
      ? await agregarHashAudioAWebp(stickerWebp, audio).catch((err) => {
          console.error('mixlink: no se pudo añadir sound-sha256:', err)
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
      quoted: msg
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
        seconds: Math.round(duracionAudio)
      }, { upload: sock.waUploadToServer })

      if (audioMessage) {
        await agregarStreamingSidecar(audioMessage, audio)
        audioMessage.contextInfo = audioMessage.contextInfo || {}
        delete audioMessage.ptt
      }

      marcarStickerConAudio(waMsg.message, audioMessage)
      if (audio) {
        guardarAudioEnCache(waMsg.key?.id, audio)
        if (stickerMsg?.fileSha256) guardarAudioEnCache(stickerMsg.fileSha256, audio)
      }
    }

    await sock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id })

    if (!audio) {
      await sock.sendMessage(jid, {
        text: 'El video no tiene audio, así que envié el sticker animado sin sonido.'
      }, { quoted: msg })
    }
  } catch (err) {
    console.error('Error mixlink:', err)
    await sock.sendMessage(jid, {
      text: 'No pude crear el sticker con audio 😕'
    }, { quoted: msg })
  }
}
