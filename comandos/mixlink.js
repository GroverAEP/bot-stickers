import { downloadContentFromMessage } from '@whiskeysockets/baileys'
import config from '../config.js'
import { instalarParcheStickerConAudio } from '../utils/sound-sticker.js'
import { descargarVideoUrl } from '../utils/descargas.js'
import { duracionDeBuffer } from '../utils/edicion-video.js'
import { descargarMediaConRespaldo, obtenerUltimoMedia } from '../utils/ultimo-media.js'
import {
  convertirVideoAStickerWebp,
  enviarStickerConAudio,
  extraerAudioOpus
} from './mix.js'

export const nombre = ['mixlink', 'mixurl', 'saurl']

const URL_REGEX = /https?:\/\/[^\s]+/i

function obtenerVideo(m = {}) {
  if (m.videoMessage) return m.videoMessage
  if (m.ptvMessage) return m.ptvMessage
  if (m.documentMessage && /^video\//i.test(m.documentMessage.mimetype || '')) return m.documentMessage
  return null
}

async function descargarVideo(target, video, sock = null) {
  if (target?.message?.ptvMessage === video) {
    const stream = await downloadContentFromMessage(video, 'video')
    const partes = []
    for await (const parte of stream) partes.push(parte)
    return Buffer.concat(partes)
  }
  return descargarMediaConRespaldo(target, target?.key?.remoteJid, sock)
}

export async function ejecutar(sock, msg) {
  instalarParcheStickerConAudio()

  const jid = msg.key.remoteJid
  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.videoMessage?.caption
    || msg.message?.imageMessage?.caption
    || msg.message?.documentMessage?.caption || ''

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
    || msg.message?.documentMessage?.contextInfo
  const quoted = ctx?.quotedMessage
  const textoCitado = quoted?.conversation
    || quoted?.extendedTextMessage?.text
    || quoted?.videoMessage?.caption
    || quoted?.imageMessage?.caption
    || quoted?.documentMessage?.caption || ''

  const textoOpciones = `${texto} ${textoCitado}`
  let modoAspecto = config.modoAspecto || 'aspect'
  if (/\b(crop|c|cuadrado)\b/i.test(textoOpciones)) modoAspecto = 'crop'
  else if (/\b(full|f|completo)\b/i.test(textoOpciones)) modoAspecto = 'full'
  else if (/\b(aspect|a|aspecto)\b/i.test(textoOpciones)) modoAspecto = 'aspect'

  const matchUrl = texto.match(URL_REGEX) || textoCitado.match(URL_REGEX)

  let targetMedia = msg
  let video = obtenerVideo(msg.message)
  if (!video && quoted && obtenerVideo(quoted)) {
    targetMedia = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    video = obtenerVideo(quoted)
  }
  if (!video && !matchUrl) {
    const ultimo = obtenerUltimoMedia(jid)
    if (ultimo && obtenerVideo(ultimo.message)) {
      targetMedia = { key: { remoteJid: jid, id: ultimo.key.id, participant: ultimo.key.participant }, message: ultimo.message }
      video = obtenerVideo(ultimo.message)
    }
  }

  if (!matchUrl && !video) {
    return sock.sendMessage(jid, {
      text: `Envía un enlace de video con *${config.prefijo}mixlink <url>* o responde a un video con audio.\n\nCreo un sticker animado con audio.`
    }, { quoted: msg })
  }

  try {
    const buffer = matchUrl
      ? await descargarVideoUrl(matchUrl[0])
      : await descargarVideo(targetMedia, video, sock)

    if (!buffer?.length) {
      return sock.sendMessage(jid, {
        text: '❌ No se pudo descargar el video. Verifica que el enlace sea público y disponible.'
      }, { quoted: msg })
    }

    const maxSegundos = config.maxSegundos || 300
    const duracionReal = await duracionDeBuffer(buffer)
    const segundosMedia = Number(video?.seconds || 0)
    const duracionVideo = Math.min(
      duracionReal > 0 ? duracionReal : (segundosMedia || maxSegundos),
      maxSegundos
    )
    const duracionAudio = Math.min(
      config.audioStickerSegundos || maxSegundos,
      duracionVideo,
      30
    )

    const stickerWebp = await convertirVideoAStickerWebp(
      buffer,
      duracionVideo,
      config.calidadSticker ?? 40,
      modoAspecto
    )
    if (!stickerWebp) throw new Error('No se pudo procesar el video a WebP animado')

    const audio = await extraerAudioOpus(buffer, duracionAudio)

    await enviarStickerConAudio(sock, jid, {
      sticker: stickerWebp,
      audio,
      segundos: duracionAudio,
      animado: true,
      quoted: msg
    })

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
