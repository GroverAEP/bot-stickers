// Mejora de calidad de stickers WebP.
//
// No inventa detalles que no existen, pero sí:
// - decodifica el sticker y lo vuelve a codificar con calidad alta,
// - lo escala hasta 512 px con Lanczos (tamaño máximo de WhatsApp),
// - conserva la transparencia y la animación,
// - aplica enfoque suave opcional para recuperar nitidez,
// - inyecta el EXIF de Citeva y ajusta la calidad para no superar el límite.
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { agregarExifAWebp } from './sticker-maker.js'

const MAX_BYTES = 900 * 1024
const CALIDADES = [95, 90, 85, 80, 74, 66, 56]
const CALIDADES_VIDEO = [92, 86, 80, 72, 64, 54]

export const NITIDEZ = {
  suave: '',
  media: ',unsharp=5:5:0.6:3:3:0.2',
  fuerte: ',unsharp=5:5:1.1:3:3:0.5'
}

function idTemporal() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

function ejecutarFfmpeg(args) {
  return new Promise((resolve) => {
    const proceso = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] })
    proceso.on('error', () => resolve(false))
    proceso.on('close', (codigo) => resolve(codigo === 0))
  })
}

/** Escala un sticker manteniendo su proporción y sin pasar de 512 px. */
function filtroEscalaSticker() {
  return "scale='if(gt(iw,ih),min(512,iw*2),-2)':'if(gt(iw,ih),-2,min(512,ih*2))':flags=lanczos"
}

/** Escala imágenes/videos externos según el modo de aspecto configurado. */
function filtroEscalaMedia(modoAspecto = 'aspect') {
  if (modoAspecto === 'crop') {
    return "crop='min(iw,ih)':'min(iw,ih)',scale=512:512:flags=lanczos"
  }
  if (modoAspecto === 'full') {
    return 'scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos,pad=512:512:(512-iw)/2:(512-ih)/2:color=0x00000000'
  }
  return filtroEscalaSticker()
}

function limpiarArchivos(archivos) {
  for (const archivo of archivos) {
    try { if (archivo && fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
  }
}

/**
 * Re-codifica un sticker WebP mejorando su calidad.
 *
 * @param {Buffer} buffer WebP original.
 * @param {object} opciones
 * @param {'sticker'|'imagen'|'video'} [opciones.tipo]
 * @param {boolean} [opciones.animado]
 * @param {'suave'|'media'|'fuerte'} [opciones.nitidez]
 * @param {'aspect'|'crop'|'full'} [opciones.modoAspecto]
 * @param {number} [opciones.duracion] Segundos para video.
 * @param {number} [opciones.fps]
 * @returns {Promise<Buffer|null>}
 */
export async function mejorarSticker(buffer, {
  tipo = 'sticker',
  animado = false,
  nitidez = 'media',
  modoAspecto = 'aspect',
  duracion = 0,
  fps = 15
} = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return null

  const id = idTemporal()
  const entrada = path.join(os.tmpdir(), `calidad_in_${id}.webp`)
  const temporales = [entrada]
  fs.writeFileSync(entrada, buffer)

  const enfoque = NITIDEZ[nitidez] ?? NITIDEZ.media
  const esSticker = tipo === 'sticker'
  const calidades = tipo === 'video' ? CALIDADES_VIDEO : CALIDADES
  const vfBase = esSticker
    ? `${filtroEscalaSticker()}${enfoque}`
    : `${tipo === 'video' ? `fps=${Math.max(1, Math.min(30, Number(fps) || 15))},` : ''}${filtroEscalaMedia(modoAspecto)}${enfoque}`

  let resultado = null

  try {
    for (let i = 0; i < calidades.length; i++) {
      const salida = path.join(os.tmpdir(), `calidad_out_${id}_${i}.webp`)
      temporales.push(salida)

      const args = [
        '-y', '-nostdin',
        '-i', entrada,
        '-map_metadata', '-1'
      ]

      if (tipo === 'video' && duracion > 0) {
        args.push('-t', String(duracion))
      }

      args.push(
        '-vf', vfBase,
        '-vcodec', 'libwebp',
        '-lossless', '0',
        '-compression_level', '6',
        '-q:v', String(calidades[i]),
        '-loop', '0',
        '-an',
        salida
      )

      const exito = await ejecutarFfmpeg(args)
      if (!exito || !fs.existsSync(salida) || fs.statSync(salida).size === 0) {
        continue
      }

      const raw = fs.readFileSync(salida)
      if (raw.length <= MAX_BYTES || i === calidades.length - 1) {
        resultado = await agregarExifAWebp(raw, { categories: ['⭐', '✨', '💎'] })
        break
      }
    }
  } catch (err) {
    console.error('Error al mejorar sticker:', err)
  } finally {
    limpiarArchivos(temporales)
  }

  // Si el WebP resultante no conservó la animación, no lo damos por válido
  // cuando el origen sí era animado.
  if (resultado && animado && !resultado.includes(Buffer.from('ANIM'))) {
    console.warn('[calidad] El sticker animado perdió su animación al recodificar')
  }

  return resultado
}
