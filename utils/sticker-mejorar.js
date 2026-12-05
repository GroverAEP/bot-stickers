// Mejora de calidad de stickers WebP.
//
// No inventa detalles que no existen, pero sí:
// - decodifica el sticker y lo vuelve a codificar con calidad alta,
// - lo escala hasta 512 px con Lanczos (tamaño máximo de WhatsApp),
// - conserva la transparencia y TODOS los frames de la animación,
// - aplica enfoque suave opcional para recuperar nitidez,
// - inyecta el EXIF de Citeva y ajusta la calidad para no superar el límite.
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { agregarExifAWebp } from './sticker-maker.js'

// WhatsApp acepta animaciones de hasta ~1 MB. Se deja un margen para el EXIF.
const MAX_BYTES = 1000 * 1024
const CALIDADES = [95, 90, 86, 82, 78, 74, 70, 66, 62, 58, 54, 50]
const CALIDADES_VIDEO = [95, 90, 86, 82, 78, 74, 70, 66, 62, 58, 54, 50]

export const NITIDEZ = {
  suave: '',
  media: ',unsharp=5:5:0.7:3:3:0.25',
  fuerte: ',unsharp=5:5:1.2:3:3:0.45'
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
  return "scale='if(gt(iw,ih),min(512,iw*2),-2)':'if(gt(iw,ih),-2,min(512,ih*2))':flags=lanczos+accurate_rnd+full_chroma_int,format=rgba"
}

/** Escala imágenes/videos externos según el modo de aspecto configurado. */
function filtroEscalaMedia(modoAspecto = 'aspect') {
  if (modoAspecto === 'crop') {
    return "crop='min(iw,ih)':'min(iw,ih)',scale=512:512:flags=lanczos+accurate_rnd+full_chroma_int"
  }
  if (modoAspecto === 'full') {
    return 'scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos+accurate_rnd+full_chroma_int,pad=512:512:(512-iw)/2:(512-ih)/2:color=0x00000000'
  }
  return filtroEscalaSticker()
}

function limpiarArchivos(archivos) {
  for (const archivo of archivos) {
    try { if (archivo && fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
  }
}

/** true si el WebP conserva frames animados reales (chunks ANMF). */
function tieneFramesAnimados(buffer) {
  try {
    return Buffer.isBuffer(buffer) && buffer.includes(Buffer.from('ANMF'))
  } catch {
    return false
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
  const fpsFinal = Math.max(1, Math.min(30, Number(fps) || 15))
  const vfBase = esSticker
    ? `${filtroEscalaSticker()}${enfoque}`
    : `${tipo === 'video' ? `fps=${fpsFinal}:round=near,` : ''}${filtroEscalaMedia(modoAspecto)}${enfoque}`

  // WebP animado necesita el encoder libwebp_anim: con libwebp se puede
  // conservar solo el primer frame y el sticker deja de animarse.
  const encoder = animado ? 'libwebp_anim' : 'libwebp'
  const calidades = tipo === 'video' ? CALIDADES_VIDEO : CALIDADES

  const codificar = async (calidad, { lossless = false, salida } = {}) => {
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
      '-vcodec', encoder,
      '-preset', 'picture',
      '-lossless', lossless ? '1' : '0',
      '-compression_level', '6',
      '-q:v', String(calidad),
      '-loop', '0',
      '-an',
      salida
    )

    const exito = await ejecutarFfmpeg(args)
    return exito && fs.existsSync(salida) && fs.statSync(salida).size > 0
  }

  let resultado = null
  let perdioAnimacion = false

  try {
    // Los stickers estáticos se intentan primero sin pérdida: así no se
    // degrada una imagen que ya venía comprimida. Si pesa demasiado, se baja
    // a compresión con calidad alta.
    if (!animado && tipo !== 'video') {
      const salida = path.join(os.tmpdir(), `calidad_out_${id}_lossless.webp`)
      temporales.push(salida)
      if (await codificar(100, { lossless: true, salida })) {
        const raw = fs.readFileSync(salida)
        const conExif = await agregarExifAWebp(raw, { categories: ['⭐', '✨', '💎'] })
        if (conExif && conExif.length <= MAX_BYTES) resultado = conExif
      }
    }

    if (!resultado) {
      for (let i = 0; i < calidades.length; i++) {
        const salida = path.join(os.tmpdir(), `calidad_out_${id}_${i}.webp`)
        temporales.push(salida)

        if (!await codificar(calidades[i], { salida })) continue

        const raw = fs.readFileSync(salida)
        const conExif = await agregarExifAWebp(raw, { categories: ['⭐', '✨', '💎'] })
        if (!conExif?.length) continue

        if (conExif.length <= MAX_BYTES || i === calidades.length - 1) {
          resultado = conExif
          break
        }
      }
    }

    if (resultado && animado && !tieneFramesAnimados(resultado)) {
      perdioAnimacion = true
    }
  } catch (err) {
    console.error('Error al mejorar sticker:', err)
  } finally {
    limpiarArchivos(temporales)
  }

  // Si una animación perdió sus frames, es preferible devolver el original
  // antes que enviar un sticker estático con sonido.
  if (perdioAnimacion) {
    console.warn('[calidad] El sticker animado perdió su animación al recodificar; se conserva el original')
    return buffer
  }

  return resultado
}
