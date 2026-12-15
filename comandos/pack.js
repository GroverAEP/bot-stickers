// .packn — Crea un pack de stickers (sin audio) a partir de enlaces.
// .packa — Crea sound stickers (con el audio de los videos) a partir de enlaces.
//
// Los enlaces se separan con "-". WhatsApp no admite audio dentro de un pack
// nativo, por lo que .packa envía los sound stickers uno por uno (sin citar),
// mientras que .packn envía un StickerPackMessage nativo.
import {
  proto,
  sha256,
  generateMessageIDV2,
  unixTimestampSeconds,
  encryptedStream,
  generateWAMessageFromContent,
  MEDIA_PATH_MAP,
  MEDIA_HKDF_KEY_MAPPING
} from '@whiskeysockets/baileys'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { PACK_STICKERS, AUTOR_STICKERS, MARCA_BOT } from '../utils/branding.js'
import { crearStickerDeImagen, agregarExifAWebp } from '../utils/sticker-maker.js'
import { esStickerAnimado } from '../utils/sticker-convert.js'
import { instalarParcheStickerConAudio } from '../utils/sound-sticker.js'
import { crearZip } from '../utils/zip.js'
import { descargarVideoUrl } from '../utils/descargas.js'
import { convertirVideoAStickerWebp, extraerAudioOpus, enviarStickerConAudio } from './mix.js'

export const nombre = [
  'pack', 'packn', 'stickerpack', 'spack', 'packstickers',
  'packa', 'packaudio', 'packconaudio', 'spacka'
]

// Alias que activan el modo con audio.
const ALIAS_AUDIO = new Set(['packa', 'packaudio', 'packconaudio', 'spacka'])


const MAX_STICKERS = Math.max(1, Math.min(60, Number(config.packMaxStickers) || 15))
const MAX_BYTES_ARCHIVO = 30 * 1024 * 1024
const MAX_BYTES_STICKER = 1024 * 1024
const EXT_IMAGEN = /\.(jpe?g|png|webp|gif|bmp|avif)(\?|#|$)/i
const EXT_VIDEO = /\.(mp4|mov|m4v|webm|mkv|avi)(\?|#|$)/i
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

// WhatsApp usa rutas y claves HKDF propias para los packs. Baileys no las trae
// de fábrica, así que se registran antes de cifrar/subir el paquete.
MEDIA_PATH_MAP['sticker-pack'] = MEDIA_PATH_MAP['sticker-pack'] || '/mms/sticker-pack'
MEDIA_PATH_MAP['thumbnail-sticker-pack'] = MEDIA_PATH_MAP['thumbnail-sticker-pack'] || '/mms/thumbnail-sticker-pack'
MEDIA_HKDF_KEY_MAPPING['sticker-pack'] = MEDIA_HKDF_KEY_MAPPING['sticker-pack'] || 'Sticker Pack'
MEDIA_HKDF_KEY_MAPPING['thumbnail-sticker-pack'] = MEDIA_HKDF_KEY_MAPPING['thumbnail-sticker-pack'] || 'Sticker Pack Thumbnail'

function idTemporal() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

function ejecutarFfmpeg(args) {
  return new Promise((resolve) => {
    const proceso = spawn(FFMPEG, ['-y', '-nostdin', ...args], { stdio: ['ignore', 'ignore', 'ignore'] })
    proceso.on('error', () => resolve(false))
    proceso.on('close', (codigo) => resolve(codigo === 0))
  })
}

/** Extrae enlaces incluso si vienen pegados con "-" (sin espacios). */
export function extraerEnlaces(texto = '') {
  const enlaces = []
  const partes = String(texto).split(/(?=https?:\/\/)/i)
  for (const parte of partes) {
    const encontrado = parte.match(/^https?:\/\/[^\s<>"']+/i)
    if (!encontrado) continue
    const url = encontrado[0].replace(/[-–—,;]+$/, '')
    if (url.length > 10) enlaces.push(url)
  }
  return [...new Set(enlaces)]
}

async function descargarDirecto(url) {
  try {
    const respuesta = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(45000),
      headers: { 'user-agent': UA, accept: 'image/*,video/*,*/*' }
    })
    if (!respuesta.ok) return null

    const tipo = String(respuesta.headers.get('content-type') || '').toLowerCase()
    const tamano = Number(respuesta.headers.get('content-length') || 0)
    if (tamano > MAX_BYTES_ARCHIVO) return null

    const buffer = Buffer.from(await respuesta.arrayBuffer())
    if (!buffer.length || buffer.length > MAX_BYTES_ARCHIVO) return null

    if (tipo.startsWith('image/')) return { tipo: 'imagen', buffer, contentType: tipo }
    if (tipo.startsWith('video/')) return { tipo: 'video', buffer }
    return null
  } catch {
    return null
  }
}

function esWebp(buffer) {
  return buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
}

function hashNombre(buffer) {
  return sha256(buffer).toString('base64url')
}

/** Duración en segundos usando ffprobe (0 si no se puede determinar). */
function duracionMultimedia(buffer) {
  return new Promise((resolve) => {
    const archivo = path.join(os.tmpdir(), `pack_dur_${idTemporal()}.bin`)
    const limpiar = () => {
      try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
    }
    try {
      fs.writeFileSync(archivo, buffer)
    } catch {
      return resolve(0)
    }

    const proceso = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      archivo
    ], { stdio: ['ignore', 'pipe', 'ignore'] })

    let salida = ''
    proceso.stdout.on('data', (trozo) => { salida += trozo.toString() })
    proceso.on('error', () => { limpiar(); resolve(0) })
    proceso.on('close', () => {
      const segundos = Number.parseFloat(salida.trim())
      limpiar()
      resolve(Number.isFinite(segundos) && segundos > 0 ? segundos : 0)
    })
  })
}

export async function enlaceASticker(url, { conAudio = false } = {}) {
  const modo = config.modoAspecto || 'aspect'
  const categorias = { categories: ['✨', '📦', '⭐'] }

  // Enlaces directos a imagen/video: se descargan sin pasar por yt-dlp.
  let directo = null
  if (EXT_IMAGEN.test(url) || EXT_VIDEO.test(url)) {
    directo = await descargarDirecto(url)
  }

  if (directo?.tipo === 'imagen') {
    if (esWebp(directo.buffer)) {
      return {
        buffer: await agregarExifAWebp(directo.buffer, categorias),
        animado: esStickerAnimado(directo.buffer),
        audio: null,
        segundos: 0
      }
    }
    const buffer = await crearStickerDeImagen(directo.buffer, modo, categorias)
    return buffer ? { buffer, animado: false, audio: null, segundos: 0 } : null
  }

  let video = directo?.tipo === 'video' ? directo.buffer : null
  if (!video) video = await descargarVideoUrl(url)
  if (!video) {
    // Último intento: el enlace podría ser una imagen sin extensión.
    const alterno = await descargarDirecto(url)
    if (alterno?.tipo === 'imagen') {
      const buffer = await crearStickerDeImagen(alterno.buffer, modo, categorias)
      return buffer ? { buffer, animado: false, audio: null, segundos: 0 } : null
    }
    return null
  }

  const maxSegundos = Number(config.maxSegundos) || 300
  let duracionVideo
  let duracionAudio = 0

  if (conAudio) {
    // Mismo criterio que .mix: se usa la duración real del video (hasta
    // maxSegundos) y el audio se limita con audioStickerSegundos.
    const segundosVideo = await duracionMultimedia(video)
    duracionVideo = Math.min(segundosVideo || maxSegundos, maxSegundos)
    duracionAudio = Math.min(
      Number(config.audioStickerSegundos) || maxSegundos,
      duracionVideo
    )
  } else {
    duracionVideo = Math.max(
      1,
      Math.min(Number(config.packSegundos) || 5, maxSegundos)
    )
  }

  const buffer = await convertirVideoAStickerWebp(
    video,
    duracionVideo,
    config.calidadSticker ?? 40,
    modo
  )
  if (!buffer) return null

  // En modo audio se extrae el sonido del video para crear un sound sticker.
  // El formato solo reproduce hasta 30 s de audio.
  const duracionSonido = Math.min(duracionAudio, 30)
  const audio = conAudio ? await extraerAudioOpus(video, duracionSonido) : null
  return { buffer, animado: true, audio, segundos: audio ? duracionSonido : 0 }
}

/** Genera una portada estática 512x512 (tray icon) a partir de un sticker. */
async function crearPortada(stickerBuffer) {
  const id = idTemporal()
  const entrada = path.join(os.tmpdir(), `pack_cover_in_${id}.webp`)
  const salida = path.join(os.tmpdir(), `pack_cover_out_${id}.webp`)
  try {
    fs.writeFileSync(entrada, stickerBuffer)
    const ok = await ejecutarFfmpeg([
      '-i', entrada,
      '-frames:v', '1',
      '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(512-iw)/2:(512-ih)/2:color=0x00000000',
      '-vcodec', 'libwebp',
      '-lossless', '0',
      '-q:v', '80',
      salida
    ])
    if (ok && fs.existsSync(salida) && fs.statSync(salida).size > 0) {
      return fs.readFileSync(salida)
    }
  } catch {}
  finally {
    for (const archivo of [entrada, salida]) {
      try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
    }
  }
  return stickerBuffer
}

/** Miniatura JPEG 252x252 para la vista previa del pack. */
async function crearMiniatura(stickerBuffer) {
  const id = idTemporal()
  const entrada = path.join(os.tmpdir(), `pack_thumb_in_${id}.webp`)
  const salida = path.join(os.tmpdir(), `pack_thumb_out_${id}.jpg`)
  try {
    fs.writeFileSync(entrada, stickerBuffer)
    const ok = await ejecutarFfmpeg([
      '-i', entrada,
      '-frames:v', '1',
      '-vf', 'scale=252:252:force_original_aspect_ratio=decrease,pad=252:252:(252-iw)/2:(252-ih)/2:color=white',
      '-q:v', '3',
      salida
    ])
    if (ok && fs.existsSync(salida) && fs.statSync(salida).size > 0) {
      return fs.readFileSync(salida)
    }
  } catch {}
  finally {
    for (const archivo of [entrada, salida]) {
      try { if (fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
    }
  }
  return null
}

async function limpiarArchivo(archivo) {
  try { if (archivo && fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
}

/** Envía un pack nativo de WhatsApp. Devuelve true si se envió. */
export async function enviarPackNativo(sock, jid, stickers) {
  if (typeof sock.waUploadToServer !== 'function') return false

  const packId = generateMessageIDV2(sock.user?.id)
  const archivos = []
  const metadatos = []
  const usados = new Set()

  for (const sticker of stickers) {
    let nombreArchivo = `${hashNombre(sticker.buffer)}.webp`
    if (usados.has(nombreArchivo)) {
      nombreArchivo = `${hashNombre(sticker.buffer)}-${metadatos.length}.webp`
    }
    usados.add(nombreArchivo)
    archivos.push({ nombre: nombreArchivo, datos: sticker.buffer })
    metadatos.push({
      fileName: nombreArchivo,
      mimetype: 'image/webp',
      isAnimated: !!sticker.animado,
      emojis: ['✨'],
      accessibilityLabel: '‎'
    })
  }

  const portada = await crearPortada(stickers[0].buffer)
  const nombrePortada = `${packId}.webp`
  archivos.push({ nombre: nombrePortada, datos: portada })

  const zip = crearZip(archivos)
  const cifrado = await encryptedStream(zip, 'sticker-pack', {
    logger: sock.logger,
    opts: {}
  })

  let subida = null
  try {
    subida = await sock.waUploadToServer(cifrado.encFilePath, {
      fileEncSha256B64: cifrado.fileEncSha256.toString('base64'),
      mediaType: 'sticker-pack'
    })
  } finally {
    await limpiarArchivo(cifrado.encFilePath)
  }
  if (!subida?.directPath) return false

  const datos = {
    name: `${PACK_STICKERS} Pack`,
    publisher: AUTOR_STICKERS,
    packDescription: `${stickers.length} stickers · ${MARCA_BOT}`,
    stickerPackId: packId,
    stickerPackOrigin: proto.Message.StickerPackMessage.StickerPackOrigin.USER_CREATED,
    stickerPackSize: zip.length,
    stickers: metadatos,
    fileSha256: cifrado.fileSha256,
    fileEncSha256: cifrado.fileEncSha256,
    mediaKey: cifrado.mediaKey,
    directPath: subida.directPath,
    fileLength: cifrado.fileLength,
    mediaKeyTimestamp: unixTimestampSeconds(),
    trayIconFileName: nombrePortada
  }

  // Miniatura de la vista previa (opcional; se ignora si falla).
  try {
    const miniatura = await crearMiniatura(portada)
    if (miniatura?.length) {
      const cifradoMini = await encryptedStream(miniatura, 'thumbnail-sticker-pack', {
        logger: sock.logger,
        opts: {}
      })
      let subidaMini = null
      try {
        subidaMini = await sock.waUploadToServer(cifradoMini.encFilePath, {
          fileEncSha256B64: cifradoMini.fileEncSha256.toString('base64'),
          mediaType: 'thumbnail-sticker-pack'
        })
      } finally {
        await limpiarArchivo(cifradoMini.encFilePath)
      }
      if (subidaMini?.directPath) {
        datos.thumbnailDirectPath = subidaMini.directPath
        datos.thumbnailSha256 = cifradoMini.fileSha256
        datos.thumbnailEncSha256 = cifradoMini.fileEncSha256
        datos.thumbnailHeight = 252
        datos.thumbnailWidth = 252
        datos.imageDataHash = sha256(miniatura).toString('base64')
      }
    }
  } catch (err) {
    console.error('Miniatura del pack omitida:', err?.message || err)
  }

  const stickerPackMessage = proto.Message.StickerPackMessage.fromObject(datos)
  const contenido = proto.Message.create({ stickerPackMessage })
  const mensaje = generateWAMessageFromContent(jid, contenido, {
    timestamp: new Date(),
    userJid: sock.user?.id,
    messageId: generateMessageIDV2(sock.user?.id)
  })

  await sock.relayMessage(jid, mensaje.message, { messageId: mensaje.key.id })
  return true
}

async function enviarStickersIndividuales(sock, jid, stickers) {
  for (const sticker of stickers) {
    try {
      await sock.sendMessage(jid, {
        sticker: sticker.buffer,
        isAnimated: !!sticker.animado
      })
    } catch (err) {
      console.error('No se pudo enviar un sticker del pack:', err?.message || err)
    }
  }
}

function responderAyuda(sock, jid, msg) {
  const p = config.prefijo
  return sock.sendMessage(jid, {
    text: `📦 *Packs de stickers*\n\n` +
      `• *${p}pack* ó *${p}packn* — pack *sin audio* (hasta ${MAX_STICKERS}).\n` +
      `• *${p}packa* — stickers *con audio* de los videos (hasta ${MAX_STICKERS}).\n\n` +
      `Envía los enlaces separados por guiones:\n` +
      `*${p}packa enlace1-enlace2-enlace3*\n\n` +
      `• Acepta imágenes directas y videos de YouTube, TikTok, Instagram, etc.\n` +
      `• Puedes usar espacios o saltos de línea entre enlaces.\n` +
      `• ${p}packn recorta los videos a ${Number(config.packSegundos) || 5} s.\n` +
      `• ${p}packa usa la duración del video (máx. ${Number(config.maxSegundos) || 300} s) y audio hasta ${Number(config.audioStickerSegundos) || 300} s, igual que ${p}mix.\n` +
      `_WhatsApp no permite audio dentro de un pack nativo: ${p}packa envía sound stickers uno por uno._`
  }, { quoted: msg })
}

/** Detecta si el comando usado es la variante con audio (.packa). */
function esComandoConAudio(texto = '') {
  const limpio = String(texto).trim()
  if (!limpio.startsWith(config.prefijo)) return false
  const comando = limpio.slice(config.prefijo.length).trim().split(/\s+/)[0].toLowerCase()
  return ALIAS_AUDIO.has(comando)
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || ''

  const conAudio = esComandoConAudio(texto)
  if (conAudio) instalarParcheStickerConAudio()

  const enlaces = extraerEnlaces(texto).slice(0, MAX_STICKERS)
  if (!enlaces.length) return responderAyuda(sock, jid, msg)

  const titulo = conAudio ? '📦 *Sound stickers (con audio)*' : '📦 *Pack de stickers*'
  let estado = null
  const actualizar = async (hechos, extra = '') => {
    if (!estado?.key) return
    try {
      await sock.sendMessage(jid, {
        text: `${titulo}\nGenerando ${hechos}/${enlaces.length}${extra}...`,
        edit: estado.key
      })
    } catch {}
  }

  try {
    estado = await sock.sendMessage(jid, {
      text: `${titulo}\nGenerando 0/${enlaces.length}...`
    })
  } catch {}

  const stickers = []
  const fallidos = []

  for (let i = 0; i < enlaces.length; i++) {
    await actualizar(i, conAudio ? ' · extrayendo audio' : '')
    try {
      const sticker = await enlaceASticker(enlaces[i], { conAudio })
      if (!sticker?.buffer?.length) {
        fallidos.push(i + 1)
        continue
      }
      if (sticker.buffer.length > MAX_BYTES_STICKER) {
        fallidos.push(i + 1)
        continue
      }
      stickers.push(sticker)
    } catch (err) {
      console.error(`Error al procesar enlace ${i + 1} del pack:`, err?.message || err)
      fallidos.push(i + 1)
    }
  }

  if (!stickers.length) {
    const textoError = `❌ No pude generar ningún sticker de los ${enlaces.length} enlaces.`
    if (estado?.key) {
      try {
        await sock.sendMessage(jid, { text: textoError, edit: estado.key })
      } catch {
        await sock.sendMessage(jid, { text: textoError })
      }
    } else {
      await sock.sendMessage(jid, { text: textoError })
    }
    return
  }

  let resumen = ''

  if (conAudio) {
    // WhatsApp no admite audio dentro de un pack: se envían como sound stickers.
    let conSonido = 0
    let sinSonido = 0
    const erroresEnvio = []

    for (let i = 0; i < stickers.length; i++) {
      const sticker = stickers[i]
      await actualizar(i, ' · enviando')
      try {
        await enviarStickerConAudio(sock, jid, {
          sticker: sticker.buffer,
          audio: sticker.audio,
          segundos: sticker.segundos,
          animado: sticker.animado
        })
        if (sticker.audio) conSonido++
        else sinSonido++
      } catch (err) {
        console.error(`No se pudo enviar el sticker ${i + 1} con audio:`, err?.message || err)
        try {
          await sock.sendMessage(jid, {
            sticker: sticker.buffer,
            isAnimated: !!sticker.animado
          })
          sinSonido++
        } catch {
          erroresEnvio.push(i + 1)
        }
      }
    }

    resumen = `✅ Sound stickers listos: *${conSonido + sinSonido}*\n` +
      `🔊 Con audio: *${conSonido}*` +
      (sinSonido ? ` · 🔇 Sin audio: *${sinSonido}*` : '') +
      (fallidos.length ? `\n⚠️ No se pudieron procesar: ${fallidos.join(', ')}` : '') +
      (erroresEnvio.length ? `\n❌ No se pudieron enviar: ${erroresEnvio.join(', ')}` : '') +
      (sinSonido ? '\n_Las imágenes y videos sin pista de audio se envían sin sonido._' : '')
  } else {
    await actualizar(stickers.length, ' · enviando pack')

    let nativo = false
    try {
      nativo = await enviarPackNativo(sock, jid, stickers)
    } catch (err) {
      console.error('No se pudo enviar el pack nativo, se usarán stickers individuales:', err?.message || err)
    }

    if (!nativo) await enviarStickersIndividuales(sock, jid, stickers)

    resumen = `✅ Pack listo: *${stickers.length}* sticker${stickers.length === 1 ? '' : 's'}` +
      (fallidos.length ? `\n⚠️ No se pudieron procesar: ${fallidos.join(', ')}` : '') +
      (nativo ? '' : '\n_Enviados como stickers individuales._')
  }

  if (estado?.key) {
    try {
      await sock.sendMessage(jid, { text: resumen, edit: estado.key })
    } catch {}
  }
}

