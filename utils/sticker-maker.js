import webpmux from 'node-webpmux'
import ffmpegPath from 'ffmpeg-static'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'

const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg'

/**
 * Inserta metadatos EXIF compatibles con WhatsApp (pack, autor, emojis)
 * en un buffer WebP utilizando 'node-webpmux' (100% JavaScript puro, compatible con Termux ARM64).
 */
export async function agregarExifAWebp(webpBuffer, { pack, author, categories = ['⭐', '😀'] } = {}) {
  const nombrePack = pack || config.pack || 'Citeva'
  const autorPack = author || config.autor || 'Citeva'

  const json = JSON.stringify({
    'sticker-pack-id': 'https://github.com/GroverAEP/bot-stickers',
    'sticker-pack-name': nombrePack,
    'sticker-pack-publisher': autorPack,
    'emojis': categories
  })

  const exifHeader = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00
  ])
  const jsonBuf = Buffer.from(json, 'utf-8')
  const exif = Buffer.concat([exifHeader, jsonBuf])
  exif.writeUIntLE(jsonBuf.length, 14, 4)

  const img = new webpmux.Image()
  await img.load(webpBuffer)
  img.exif = exif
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
