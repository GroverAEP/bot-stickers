import webpmux from 'node-webpmux'
import { createHash } from 'node:crypto'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { AUTOR_STICKERS, ID_PACK_STICKERS, PACK_STICKERS } from './branding.js'


const EXIF_HEADER = Buffer.from([
  0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x16, 0x00, 0x00, 0x00
])

/** Construye el bloque EXIF (cabecera TIFF + JSON) que lee WhatsApp. */
function construirExif(meta) {
  const jsonBuf = Buffer.from(JSON.stringify(meta), 'utf-8')
  const exif = Buffer.concat([Buffer.from(EXIF_HEADER), jsonBuf])
  exif.writeUIntLE(jsonBuf.length, 14, 4)
  return exif
}

/** Lee el JSON de un bloque EXIF existente (tolerante a cabeceras raras). */
function leerExif(exif) {
  if (!Buffer.isBuffer(exif) || exif.length === 0) return {}
  const inicio = exif.indexOf(0x7b) // '{'
  if (inicio < 0) return {}
  try {
    const meta = JSON.parse(exif.subarray(inicio).toString('utf-8'))
    return meta && typeof meta === 'object' ? meta : {}
  } catch {
    return {}
  }
}


/**
 * Inserta metadatos EXIF compatibles con WhatsApp (pack, autor, emojis)
 * en un buffer WebP utilizando 'node-webpmux' (100% JavaScript puro, compatible con Termux ARM64).
 */
export async function agregarExifAWebp(webpBuffer, { categories = ['⭐', '😀'] } = {}) {

  const exif = construirExif({
    'sticker-pack-id': ID_PACK_STICKERS,
    'sticker-pack-name': PACK_STICKERS,
    'sticker-pack-publisher': AUTOR_STICKERS,
    'emojis': categories
  })

  const img = new webpmux.Image()
  await img.load(webpBuffer)
  img.exif = exif
  return await img.save(null)
}

/**
 * Añade `sound-sha256` al EXIF del sticker, conservando el resto de metadatos.
 *
 * WhatsApp empareja la imagen del sound sticker con su audio comparando este
 * hash con el SHA-256 del OGG/Opus que viaja en el campo 26. Sin él, el
 * sticker se muestra pero el sonido no se reproduce.
 */
export async function agregarHashAudioAWebp(webpBuffer, audioBuffer) {
  if (!Buffer.isBuffer(webpBuffer) || webpBuffer.length < 12) {
    throw new Error('WebP inválido para sound sticker')
  }
  if (!Buffer.isBuffer(audioBuffer) || audioBuffer.length === 0) {
    throw new Error('Audio vacío para sound sticker')
  }

  const img = new webpmux.Image()
  await img.load(webpBuffer)
  const meta = leerExif(img.exif)
  meta['sound-sha256'] = createHash('sha256').update(audioBuffer).digest('hex')
  img.exif = construirExif(meta)
  return await img.save(null)
}

/**
 * Convierte un buffer de imagen (JPG, PNG, etc.) a sticker WebP con EXIF
 * utilizando FFmpeg directamente, sin librerías nativas de C++ (evita errores de Sharp/libvips en Termux).
 */
export function crearStickerDeImagen(buffer, modoAspecto = 'aspect', opciones = {}) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `s_img_in_${id}.bin`)
    const out = path.join(os.tmpdir(), `s_img_out_${id}.webp`)
    fs.writeFileSync(inp, buffer)

    let vf = "scale='if(gt(a,1),512,-2)':'if(gt(a,1),-2,512)'"
    if (modoAspecto === 'crop') {
      vf = "crop='min(iw,ih)':'min(iw,ih)',scale=512:512"
    } else if (modoAspecto === 'full') {
      vf = 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(512-iw)/2:(512-ih)/2:color=0x00000000'
    }

    const ff = spawn(FFMPEG, [
      '-y', '-nostdin',
      '-i', inp,
      '-vf', vf,
      '-vcodec', 'libwebp',
      '-lossless', '0',
      '-q:v', '75',
      out
    ], { stdio: ['ignore', 'ignore', 'ignore'] })

    ff.on('error', () => limpiar(null))
    ff.on('close', async (code) => {
      let resultado = null
      try {
        if (code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0) {
          const raw = fs.readFileSync(out)
          resultado = await agregarExifAWebp(raw, opciones)
        }
      } catch (err) {
        console.error('Error al inyectar EXIF en sticker de imagen:', err)
      }
      limpiar(resultado)
    })

    function limpiar(res) {
      for (const f of [inp, out]) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
      }
      resolve(res)
    }
  })
}
