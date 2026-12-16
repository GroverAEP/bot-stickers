import {
  normalizeMessageContent,
  downloadMediaMessage
} from '@whiskeysockets/baileys'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { esStickerAnimado, stickerAVideo } from '../utils/sticker-convert.js'
import { crearStickerDeImagen } from '../utils/sticker-maker.js'
import { instalarParcheStickerConAudio } from '../utils/sound-sticker.js'
import {
  convertirVideoAStickerWebp,
  enviarStickerConAudio,
  extraerAudioOpus
} from './mix.js'

export const nombre = ['ssa', 'saa', 'sticker-sound', 'soundsticker', 'ssa-audio']

// El comando gestiona sus propias reacciones (⚡ en el paso 2), así que el
// index no debe añadir ⏳/✅/❌ encima.
export const sinReaccion = true

const TTL = 30 * 60 * 1000
const MAX_SOUND_BYTES = 1000 * 1000
const cache = new Map() // jid -> { buffer, animated, seconds, ts }

function contextoDe(message = {}) {
  return message.extendedTextMessage?.contextInfo
    || message.imageMessage?.contextInfo
    || message.videoMessage?.contextInfo
    || message.audioMessage?.contextInfo
    || message.documentMessage?.contextInfo
    || message.stickerMessage?.contextInfo
}

function contenidoDe(message = {}) {
  return normalizeMessageContent(message) || message
}

function targetDe(msg, contexto) {
  if (!contexto?.quotedMessage) return { target: msg, contenido: contenidoDe(msg.message) }
  return {
    target: {
      key: {
        remoteJid: msg.key.remoteJid,
        id: contexto.stanzaId,
        participant: contexto.participant
      },
      message: contexto.quotedMessage
    },
    contenido: contenidoDe(contexto.quotedMessage)
  }
}

function limpiarCache() {
  const ahora = Date.now()
  for (const [chat, datos] of cache) {
    if (ahora - datos.ts > TTL) cache.delete(chat)
  }
  if (cache.size > 200) cache.delete(cache.keys().next().value)
}

function guardarEnCache(jid, datos) {
  limpiarCache()
  cache.set(jid, { ...datos, ts: Date.now() })
}

function obtenerDeCache(jid) {
  const datos = cache.get(jid)
  if (!datos) return null
  if (Date.now() - datos.ts > TTL) {
    cache.delete(jid)
    return null
  }
  return datos
}

function ejecutarFfprobe(args) {
  return new Promise((resolve) => {
    const proceso = spawn('ffprobe', args, { stdio: ['ignore', 'pipe', 'ignore'] })
    let salida = ''
    proceso.stdout.on('data', (trozo) => { salida += trozo.toString() })
    proceso.on('error', () => resolve(''))
    proceso.on('close', () => resolve(salida))
  })
}

async function duracionAudio(buffer) {
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const archivo = path.join(os.tmpdir(), `ssa_audio_${id}.bin`)
  try {
    fs.writeFileSync(archivo, buffer)
    const salida = await ejecutarFfprobe([
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      archivo
    ])
    const segundos = Number.parseFloat(salida.trim())
    return Number.isFinite(segundos) && segundos > 0 ? segundos : 0
  } finally {
    try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
  }
}

async function infoSticker(buffer) {
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const archivo = path.join(os.tmpdir(), `ssa_sticker_${id}.webp`)
  try {
    fs.writeFileSync(archivo, buffer)
    const salida = await ejecutarFfprobe([
      '-v', 'error',
      '-count_frames',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=nb_read_frames,avg_frame_rate',
      '-of', 'default=noprint_wrappers=1',
      archivo
    ])
    let frames = 0
    let fps = 0
    for (const linea of salida.split('\n')) {
      const [clave, valor] = linea.split('=')
      if (clave === 'nb_read_frames') frames = Number(valor)
      if (clave === 'avg_frame_rate') {
        const [num, den] = String(valor).split('/').map(Number)
        if (num && den) fps = num / den
      }
    }
    return {
      seconds: frames > 0 && fps > 0 ? frames / fps : 0,
      fps: fps > 0 ? fps : 0
    }
  } finally {
    try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
  }
}

function soloAudioOVideo(contenido) {
  if (contenido?.audioMessage) return { tipo: 'audio', media: contenido.audioMessage }
  if (contenido?.videoMessage) return { tipo: 'video', media: contenido.videoMessage }
  if (contenido?.ptvMessage) return { tipo: 'video', media: contenido.ptvMessage }
  const documento = contenido?.documentMessage
  if (documento) {
    if (/^audio\//i.test(documento.mimetype || '')) return { tipo: 'audio', media: documento }
    if (/^video\//i.test(documento.mimetype || '')) return { tipo: 'video', media: documento }
  }
  return null
}

/** Imagen normal o documento de imagen (JPG, PNG, etc.), sin incluir GIF. */
function imagenDe(contenido) {
  if (contenido?.imageMessage) return contenido.imageMessage
  const documento = contenido?.documentMessage
  const mime = documento?.mimetype || ''
  if (documento && /^image\//i.test(mime) && !/^image\/gif/i.test(mime)) return documento
  return null
}

/** GIF animado: documento image/gif o video marcado como GIF por WhatsApp. */
function gifDe(contenido) {
  const documento = contenido?.documentMessage
  if (documento && /^image\/gif/i.test(documento.mimetype || '')) return documento
  if (contenido?.videoMessage?.gifPlayback) return contenido.videoMessage
  if (contenido?.ptvMessage?.gifPlayback) return contenido.ptvMessage
  return null
}

function responderAyuda(sock, jid, msg) {
  const p = config.prefijo
  return sock.sendMessage(jid, {
    text: `🎵 *${p}ssa* — Sticker con audio en dos pasos\n\n` +
      `1) Envía o cita un *sticker* o una *imagen* con *${p}ssa* para guardarlo en caché.\n` +
      `2) Responde a un audio o video con *${p}ssa* para crear el sound sticker.\n\n` +
      `_Si usas un video, el bot extrae su audio. Si el sticker es más largo que el audio, se recorta a la duración del audio._\n` +
      `_La caché se limpia después de crear el sound sticker, así puedes empezar con otro._`
  }, { quoted: msg })
}

export async function ejecutar(sock, msg) {
  instalarParcheStickerConAudio()

  const jid = msg.key.remoteJid

  // El comando no envía mensajes de texto: solo reacciona.
  // Paso 1 (guardar sticker) → ⚡ · Paso 2 (fusionar con audio) → ✅.
  const reaccionar = async (emoji) => {
    try {
      await sock.sendMessage(jid, { react: { text: emoji, key: msg.key } })
    } catch {}
  }

  const contexto = contextoDe(msg.message)
  const { target, contenido } = targetDe(msg, contexto)
  const sticker = contenido?.stickerMessage
  const imagen = imagenDe(contenido)
  const gif = gifDe(contenido)
  const mediaAudio = soloAudioOVideo(contenido)

  // Paso 1: guardar el sticker, la imagen o el GIF en caché (solo reacción ⚡).
  if (sticker || imagen || gif) {
    try {
      await reaccionar('⚡')

      const buffer = await downloadMediaMessage(target, 'buffer', {})
      if (!buffer?.length) throw new Error('Contenido vacío')

      if (sticker) {
        const animated = esStickerAnimado(buffer, sticker)
        const info = animated ? await infoSticker(buffer) : { seconds: 0, fps: 0 }

        guardarEnCache(jid, {
          buffer,
          animated,
          seconds: info.seconds || 5,
          fps: info.fps || 0,
          fuenteKey: target.key,
          comandoKey: msg.key
        })

        return
      }

      // GIF animado: se convierte directamente a sticker WebP animado.
      if (gif) {
        const segundosGif = Number(gif.seconds || 0) || await duracionAudio(buffer) || 5
        const stickerBuffer = await convertirVideoAStickerWebp(
          buffer,
          Math.min(segundosGif, config.maxSegundos || 300),
          config.calidadSticker ?? 40,
          config.modoAspecto || 'aspect'
        )
        if (!stickerBuffer?.length) throw new Error('No se pudo convertir el GIF')

        const info = await infoSticker(stickerBuffer)
        guardarEnCache(jid, {
          buffer: stickerBuffer,
          animated: true,
          seconds: info.seconds || segundosGif,
          fps: info.fps || 0,
          fuenteKey: target.key,
          comandoKey: msg.key
        })
        return
      }

      // Imagen (JPG, PNG, etc.): se convierte a sticker WebP estático.
      const stickerBuffer = await crearStickerDeImagen(
        buffer,
        config.modoAspecto || 'aspect',
        { categories: ['✨', '📦', '⭐'] }
      )
      if (!stickerBuffer?.length) throw new Error('No se pudo convertir la imagen')

      guardarEnCache(jid, {
        buffer: stickerBuffer,
        animated: false,
        seconds: 0,
        fps: 0,
        fuenteKey: target.key,
        comandoKey: msg.key
      })

      return
    } catch (err) {
      console.error('Error al guardar sticker/imagen para .ssa:', err)
      return reaccionar('❌')
    }
  }

  // Paso 2: combinar el sticker guardado con el audio citado.
  if (mediaAudio) {
    const guardado = obtenerDeCache(jid)
    if (!guardado) {
      return sock.sendMessage(jid, {
        text: `📭 No hay ningún sticker en caché.\n` +
          `Primero envía o cita un sticker con *${config.prefijo}ssa* y luego responde al audio.`
      }, { quoted: msg })
    }

    try {
      // El sticker ya está en caché: solo se reacciona con electricidad, sin
      // mensajes de progreso en el chat.
      await reaccionar('⚡')

      const audioBuffer = await downloadMediaMessage(target, 'buffer', {})
      if (!audioBuffer?.length) throw new Error('Audio vacío')

      const segundosAudio = Number(mediaAudio.media?.seconds || 0) || await duracionAudio(audioBuffer)
      const limite = config.audioStickerSegundos || config.maxSegundos || 300
      const duracion = Math.max(1, Math.min(segundosAudio || guardado.seconds || 10, limite))

      const audioOgg = await extraerAudioOpus(audioBuffer, duracion)
      if (!audioOgg) throw new Error('No se pudo convertir el audio')

      let stickerWebp = guardado.buffer

      if (guardado.animated) {
        const duracionGuardada = Number(guardado.seconds) || 0
        // Si el sticker original ya entra en la duración del audio, se envía
        // tal cual: así se conserva exactamente su calidad y sus FPS, sin
        // decodificarlo a video y volver a comprimirlo.
        const yaCabe = duracionGuardada > 0 && duracionGuardada <= duracion + 0.05

        if (!yaCabe) {
          // Solo se re-codifica cuando hay que recortar el sticker al audio.
          // En modo HD se mantiene 512 px y la mayor calidad posible.
          const video = await stickerAVideo(guardado.buffer, {
            audioBuffer,
            animado: true
          })
          if (!video) throw new Error('No se pudo preparar el sticker animado')
          stickerWebp = await convertirVideoAStickerWebp(
            video,
            duracion,
            Math.max(85, Number(config.calidadSticker) || 40),
            config.modoAspecto || 'aspect',
            false,
            Number(guardado.fps) || null,
            true
          )
          if (!stickerWebp) throw new Error('No se pudo regenerar el sticker')
        }
      } else {
        // Un sticker estático o imagen debe convertirse a WebP animado
        // (`isAnimated: true`) para que WhatsApp reproduzca el audio del
        // Sound Sticker de forma confiable.
        const video = await stickerAVideo(guardado.buffer, {
          audioBuffer,
          animado: false
        })
        if (video) {
          const convertido = await convertirVideoAStickerWebp(
            video,
            Math.min(duracion, 2),
            Math.max(85, Number(config.calidadSticker) || 40),
            config.modoAspecto || 'aspect',
            false,
            1,
            true
          )
          if (convertido) stickerWebp = convertido
        }
      }

      if (stickerWebp.length + audioOgg.length > MAX_SOUND_BYTES) {
        console.warn(
          `Sound sticker .ssa grande: ${stickerWebp.length} B sticker + ${audioOgg.length} B audio ` +
          `(límite recomendado ${MAX_SOUND_BYTES} B)`
        )
      }

      await enviarStickerConAudio(sock, jid, {
        sticker: stickerWebp,
        audio: audioOgg,
        segundos: duracion,
        animado: true,
        quoted: msg
      })

      // La caché se consume al enviar el sound sticker: el siguiente .ssa
      // empieza limpio con otro sticker o imagen.
      cache.delete(jid)

      // Al completar el sticker se borran los mensajes usados: el sticker o
      // imagen guardado, el audio/video citado y los comandos .ssa. Se ignora
      // cualquier error (por ejemplo, si el bot no es admin en un grupo).
      const usados = [
        guardado.fuenteKey,
        guardado.comandoKey,
        target.key,
        msg.key
      ].filter(Boolean)
      const borrados = new Set()
      for (const clave of usados) {
        if (!clave?.id || borrados.has(clave.id)) continue
        borrados.add(clave.id)
        try { await sock.sendMessage(jid, { delete: clave }) } catch {}
      }

      // Fusión completada: ✅ como confirmación final.
      await reaccionar('✅')
    } catch (err) {
      console.error('Error al crear sound sticker .ssa:', err)
      return reaccionar('❌')
    }

    return
  }

  // Si ya hay un sticker en caché y no se envió medio, solo se confirma con
  // electricidad (sin mensajes de ayuda).
  if (obtenerDeCache(jid)) return reaccionar('⚡')

  return responderAyuda(sock, jid, msg)
}
