// Eliminacion de fondo para stickers/imágenes con el modelo de fondo
// transparente de Hugging Face Transformers (Xenova/modnet).
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'

let segmentadorFondo = null
let segmentadorFondoPromesa = null

async function obtenerSegmentadorFondo() {
  if (!segmentadorFondoPromesa) {
    segmentadorFondoPromesa = (async () => {
      const modulo = await import('@huggingface/transformers')
      return modulo.pipeline('background-removal', 'Xenova/modnet')
    })()
    segmentadorFondoPromesa.catch(() => { segmentadorFondoPromesa = null })
  }
  return segmentadorFondoPromesa
}

function ejecutarFfmpeg(args) {
  return new Promise((resolve) => {
    const proceso = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'ignore'] })
    proceso.on('error', () => resolve(false))
    proceso.on('close', (codigo) => resolve(codigo === 0))
  })
}

function idTemporal() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

function limpiarArchivos(archivos) {
  for (const archivo of archivos) {
    try { if (archivo && fs.existsSync(archivo)) fs.unlinkSync(archivo) } catch {}
  }
}

/** Remueve el fondo de una imagen estatica, devolviendo un PNG con transparencia. */
export async function quitarFondoImagen(buffer) {
  const id = idTemporal()
  const entrada = path.join(os.tmpdir(), `qf_in_${id}.png`)
  const salida = path.join(os.tmpdir(), `qf_out_${id}.png`)
  const temporales = [entrada, salida]

  try {
    fs.writeFileSync(entrada, buffer)
    const ok = await ejecutarFfmpeg([
      '-y', '-nostdin', '-i', entrada, '-pix_fmt', 'rgba', '-c:v', 'png', salida
    ])
    if (!ok || !fs.existsSync(salida) || fs.statSync(salida).size === 0) {
      throw new Error('No se pudo preparar la imagen para quitar fondo')
    }

    const segmentador = await obtenerSegmentadorFondo()
    const resultado = await segmentador(entrada)
    await resultado.save(salida)
    if (!fs.existsSync(salida) || fs.statSync(salida).size === 0) {
      throw new Error('El modelo no pudo procesar la imagen')
    }

    return fs.readFileSync(salida)
  } finally {
    limpiarArchivos(temporales)
  }
}

/** Remueve el fondo de un sticker animado procesando frames (limitado por FPS/tamaño). */
export async function quitarFondoAnimado(buffer, { fps = 10, maxFrames = 60 } = {}) {
  const id = idTemporal()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf_'))
  const temporales = [path.join(dir, 'in.webp'), path.join(dir, 'out.webp')]
  const framesEntrada = path.join(dir, 'frame_%04d.png')
  const patronFramesSalida = path.join(dir, 'fondo_%04d.png')

  try {
    fs.writeFileSync(temporales[0], buffer)
    const ok = await ejecutarFfmpeg([
      '-y', '-nostdin',
      '-i', temporales[0],
      '-vf', `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease`,
      '-start_number', '1',
      framesEntrada
    ])
    if (!ok) throw new Error('No se pudo extraer frames del sticker')

    const nombres = fs.readdirSync(dir).filter((f) => /^frame_\d+\.png$/.test(f)).sort()
    if (!nombres.length) throw new Error('No se pudieron extraer frames')

    const framesConFondo = nombres.slice(0, Math.max(1, maxFrames))
    const segmentador = await obtenerSegmentadorFondo()
    for (let i = 0; i < framesConFondo.length; i++) {
      const origen = path.join(dir, framesConFondo[i])
      const destino = patronFramesSalida.replace('%04d', String(i + 1).padStart(4, '0'))
      const imagen = await segmentador(origen)
      await imagen.save(destino)
    }

    const ok2 = await ejecutarFfmpeg([
      '-y', '-nostdin',
      '-framerate', String(Math.round(Number(fps) || 10)),
      '-i', patronFramesSalida,
      '-c:v', 'libwebp_anim',
      '-q:v', '75',
      '-loop', '0',
      temporales[1]
    ])
    if (!ok2 || !fs.existsSync(temporales[1]) || fs.statSync(temporales[1]).size === 0) {
      throw new Error('No se pudo reconstruir el sticker animado sin fondo')
    }

    return fs.readFileSync(temporales[1])
  } finally {
    try { if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true }) } catch {}
  }
}
