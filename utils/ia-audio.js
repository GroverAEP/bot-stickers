// Módulo de IA de audio/voz.
//
// - Hugging Face (Transformers.js): transcripción local con Whisper cuantizado
//   (ONNX q8). No requiere Python ni GPU.
// - Ollama: modelos pequeños cuantizados (GGUF) para limpiar, resumir o
//   responder preguntas sobre la transcripción.
//
// Este módulo es opcional: si `@huggingface/transformers` no está instalado o
// Ollama no está corriendo, el resto del bot sigue funcionando normalmente.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import config from '../config.js'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { obtenerConfigOllama } from './ollama.js'

const DEFAULTS = {
  hfModelo: 'Xenova/whisper-base',
  hfCuantizacion: 'q8',
  hfIdioma: 'es',
  maxSegundos: 60,
  ollamaUrl: 'http://127.0.0.1:11434',
  ollamaModelo: 'gemma3:1b',
  ollamaTimeoutMs: 90000,
  ttsModelo: 'Xenova/mms-tts-spa',
  ttsCuantizacion: 'q8',
  ttsMaxCaracteres: 600,
  ttsPtt: true,
  vld: {
    miku: { tono: 5, velocidad: 1.05, agudos: 3, eco: 0.12 },
    teto: { tono: 3, velocidad: 1.03, nasal: 2, agudos: 2, eco: 0.1 }
  },
  cacheDir: ''
}

const pipelines = new Map()
const pipelinesTTS = new Map()

export function obtenerConfigIA() {
  const cfg = config.ia || {}
  const cacheDir = cfg.cacheDir
    || path.join(os.homedir(), '.cache', 'bot-stickers', 'transformers')
  const ollama = obtenerConfigOllama()

  return {
    ...DEFAULTS,
    ...cfg,
    cacheDir,
    maxSegundos: Math.max(1, Math.min(600, Number(cfg.maxSegundos) || DEFAULTS.maxSegundos)),
    // El modelo, la URL y los límites de recursos pueden cambiarse en
    // caliente con `.ollama` y `.ajustes ia_*` sin editar config.js.
    ollamaUrl: ollama.url,
    ollamaModelo: ollama.modelo,
    ollamaTimeoutMs: ollama.timeoutMs,
    ollamaPrompt: ollama.prompt,
    ollamaMaxPalabras: ollama.maxPalabras,
    ollamaNumCtx: ollama.numCtx,
    ollamaNumThread: ollama.numThread,
    ollamaKeepAlive: ollama.keepAlive,
    ollamaNumPredict: ollama.numPredict
  }
}

function idTemporal() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Convierte cualquier audio/video a PCM Float32 mono 16 kHz (lo que espera
 * Whisper). Devuelve un Float32Array y libera los temporales.
 */
export function convertirAudioIA(buffer, opciones = {}) {
  const cfg = obtenerConfigIA()
  const maxSegundos = Math.max(1, Math.min(600, Number(opciones.maxSegundos) || cfg.maxSegundos))

  return new Promise((resolve, reject) => {
    const id = idTemporal()
    const entrada = path.join(os.tmpdir(), `ia_audio_in_${id}`)
    fs.writeFileSync(entrada, buffer)

    const ff = spawn(FFMPEG, [
      '-y', '-nostdin',
      '-i', entrada,
      '-vn',
      '-t', String(maxSegundos),
      '-ar', '16000',
      '-ac', '1',
      '-f', 'f32le',
      'pipe:1'
    ], { stdio: ['ignore', 'pipe', 'pipe'] })

    const trozos = []
    let errorFfmpeg = ''
    let terminado = false

    const limpiar = () => {
      try { fs.unlinkSync(entrada) } catch {}
    }

    const fallar = (mensaje) => {
      if (terminado) return
      terminado = true
      limpiar()
      reject(new Error(mensaje))
    }

    ff.on('error', () => fallar('FFmpeg no está disponible para procesar el audio.'))
    ff.stdout.on('data', (trozo) => trozos.push(trozo))
    ff.stderr.on('data', (trozo) => {
      if (errorFfmpeg.length < 4000) errorFfmpeg += trozo.toString()
    })
    ff.on('close', (codigo) => {
      if (terminado) return
      terminado = true
      limpiar()

      if (codigo !== 0 || trozos.length === 0) {
        const sinAudio = /does not contain any stream|Output file .* does not contain/i.test(errorFfmpeg)
        return reject(new Error(sinAudio
          ? 'El archivo no contiene una pista de audio.'
          : 'No se pudo extraer el audio del archivo.'))
      }

      const bytes = Buffer.concat(trozos)
      const muestras = new Float32Array(
        bytes.buffer,
        bytes.byteOffset,
        Math.floor(bytes.byteLength / 4)
      )

      if (!muestras.length) {
        return reject(new Error('El audio quedó vacío después de procesarlo.'))
      }
      resolve(muestras)
    })
  })
}

async function cargarLibreriaHuggingFace() {
  let libreria
  try {
    libreria = await import('@huggingface/transformers')
  } catch {
    throw new Error(
      'El motor de Hugging Face no está instalado. Ejecuta: ' +
      'npm install @huggingface/transformers'
    )
  }

  const cfg = obtenerConfigIA()
  fs.mkdirSync(cfg.cacheDir, { recursive: true })
  libreria.env.cacheDir = cfg.cacheDir
  libreria.env.allowLocalModels = false
  return libreria
}

async function obtenerPipelineDe(tipo, modelo, cuantizacion, cache) {
  const clave = `${modelo}|${cuantizacion}`

  if (!cache.has(clave)) {
    const promesa = (async () => {
      const libreria = await cargarLibreriaHuggingFace()
      return libreria.pipeline(tipo, modelo, {
        dtype: cuantizacion || 'q8'
      })
    })()

    cache.set(clave, promesa)
  }

  try {
    return await cache.get(clave)
  } catch (err) {
    cache.delete(clave)
    throw err
  }
}

function obtenerPipeline(modelo, cuantizacion) {
  return obtenerPipelineDe('automatic-speech-recognition', modelo, cuantizacion, pipelines)
}

function obtenerPipelineTTS(modelo, cuantizacion) {
  return obtenerPipelineDe('text-to-speech', modelo, cuantizacion, pipelinesTTS)
}

/**
 * Transcribe muestras Float32 (16 kHz mono) con un modelo Whisper de Hugging
 * Face. El modelo se descarga la primera vez y queda cacheado.
 */
export async function transcribirConHuggingFace(muestras, opciones = {}) {
  const cfg = obtenerConfigIA()
  const modelo = opciones.modelo || cfg.hfModelo
  const cuantizacion = opciones.cuantizacion || cfg.hfCuantizacion
  const idioma = opciones.idioma ?? cfg.hfIdioma

  const asr = await obtenerPipeline(modelo, cuantizacion)

  const parametros = {
    task: 'transcribe',
    chunk_length_s: 30,
    stride_length_s: 5
  }

  // Los modelos terminados en `.en` solo aceptan inglés y no usan `language`.
  if (idioma && idioma !== 'auto' && !/\.en$/i.test(modelo)) {
    parametros.language = idioma
  }

  const salida = await asr(muestras, parametros)
  const texto = Array.isArray(salida)
    ? salida.map((parte) => parte?.text || '').join(' ')
    : (salida?.text || '')

  return {
    texto: limpiarEspacios(texto),
    modelo,
    cuantizacion
  }
}

/** Extrae audio y transcribe en un solo paso. */
export async function transcribirBuffer(buffer, opciones = {}) {
  const muestras = await convertirAudioIA(buffer, opciones)
  return transcribirConHuggingFace(muestras, opciones)
}

/**
 * Genera voz (texto a voz) con un modelo MMS/VITS cuantizado de Hugging Face.
 * Devuelve las muestras Float32 y la frecuencia de muestreo.
 */
export async function generarVozConHuggingFace(texto, opciones = {}) {
  const cfg = obtenerConfigIA()
  const modelo = opciones.modelo || cfg.ttsModelo
  const cuantizacion = opciones.cuantizacion || cfg.ttsCuantizacion
  const maxCaracteres = Math.max(10, Number(cfg.ttsMaxCaracteres) || 600)
  const limpio = limpiarEspacios(texto).slice(0, maxCaracteres)

  if (!limpio) throw new Error('No hay texto para generar la voz.')

  const tts = await obtenerPipelineTTS(modelo, cuantizacion)
  const salida = await tts(limpio)
  const audio = salida?.audio

  if (!audio?.length) throw new Error('El modelo de voz no devolvió audio.')

  return {
    audio,
    samplingRate: Number(salida.sampling_rate) || 16000,
    modelo,
    cuantizacion,
    texto: limpio
  }
}

/** Convierte muestras Float32 a OGG/Opus (formato de nota de voz de WhatsApp). */
export function convertirVozAOgg(muestras, samplingRate = 16000, opciones = {}) {
  const filtros = opciones.filtros || opciones.filtro || ''
  return new Promise((resolve, reject) => {
    const args = [
      '-y', '-nostdin',
      '-f', 'f32le',
      '-ar', String(Math.round(samplingRate)),
      '-ac', '1',
      '-i', 'pipe:0'
    ]
    if (filtros) args.push('-af', filtros)
    args.push(
      '-c:a', 'libopus',
      '-b:a', '32k',
      '-vbr', 'on',
      '-application', 'voip',
      '-f', 'ogg',
      'pipe:1'
    )
    const ff = spawn(FFMPEG, args, { stdio: ['pipe', 'pipe', 'pipe'] })

    const trozos = []
    let errorFfmpeg = ''
    let terminado = false

    const fallar = (mensaje) => {
      if (terminado) return
      terminado = true
      reject(new Error(mensaje))
    }

    ff.on('error', () => fallar('FFmpeg no está disponible para convertir la voz.'))
    ff.stdin.on('error', () => {})
    ff.stdout.on('data', (trozo) => trozos.push(trozo))
    ff.stderr.on('data', (trozo) => {
      if (errorFfmpeg.length < 4000) errorFfmpeg += trozo.toString()
    })
    ff.on('close', (codigo) => {
      if (terminado) return
      terminado = true
      if (codigo !== 0 || trozos.length === 0) {
        return reject(new Error('No se pudo convertir la voz a OGG/Opus.'))
      }
      resolve(Buffer.concat(trozos))
    })

    ff.stdin.end(Buffer.from(
      muestras.buffer,
      muestras.byteOffset,
      muestras.byteLength
    ))
  })
}

/** Genera la voz y la devuelve lista para enviar como nota de voz. */
export async function sintetizarVoz(texto, opciones = {}) {
  const voz = await generarVozConHuggingFace(texto, opciones)
  const ogg = await convertirVozAOgg(voz.audio, voz.samplingRate, opciones)
  return {
    ...voz,
    ogg,
    segundos: voz.audio.length / voz.samplingRate
  }
}

/** Construye el filtro FFmpeg para un perfil de voz VLD. */
function filtroVLD(perfil, samplingRate) {
  const partes = []
  const tono = Number(perfil?.tono) || 0
  if (tono) {
    const ratio = Math.pow(2, tono / 12)
    partes.push(`asetrate=${Math.round(samplingRate * ratio)}`)
    partes.push(`aresample=${Math.round(samplingRate)}`)
    const atempo = 1 / ratio
    if (atempo >= 0.5 && atempo <= 2) partes.push(`atempo=${atempo.toFixed(5)}`)
  }
  const velocidad = Number(perfil?.velocidad) || 1
  if (velocidad && velocidad !== 1 && velocidad >= 0.5 && velocidad <= 2) {
    partes.push(`atempo=${velocidad.toFixed(5)}`)
  }
  const agudos = Number(perfil?.agudos) || 0
  if (agudos) partes.push(`highshelf=f=3000:g=${agudos}`)
  const nasal = Number(perfil?.nasal) || 0
  if (nasal) partes.push(`equalizer=f=1200:t=q:w=1.2:g=${nasal}`)
  if (Number(perfil?.eco) > 0) partes.push('aecho=0.8:0.7:25:0.12')
  return partes.join(',')
}

/** Sintetiza voz con un perfil VLD (Miku, Teto, etc.). */
export async function sintetizarVozVLD(texto, voz, opciones = {}) {
  const cfg = obtenerConfigIA()
  const perfiles = cfg.vld || {}
  const perfil = perfiles[voz]
  if (!perfil) throw new Error(`El perfil de voz "${voz}" no está disponible.`)

  if (perfil.modelo) {
    const salida = await sintetizarVoz(texto, {
      ...opciones,
      modelo: perfil.modelo,
      cuantizacion: perfil.cuantizacion || cfg.ttsCuantizacion
    })
    return { ...salida, perfil: voz }
  }

  const base = await generarVozConHuggingFace(texto, opciones)
  const filtros = filtroVLD(perfil, base.samplingRate)
  const ogg = await convertirVozAOgg(base.audio, base.samplingRate, { filtros })
  return {
    ...base,
    ogg,
    segundos: base.audio.length / base.samplingRate,
    perfil: voz
  }
}

export function limpiarEspacios(texto = '') {
  return String(texto).replace(/\s+/g, ' ').trim()
}

function construirPrompt(texto, opciones = {}) {
  const modo = opciones.modo || 'limpio'
  const pregunta = (opciones.pregunta || '').trim()
  const transcripcion = limpiarEspacios(texto).slice(0, 12000)

  if (modo === 'resumen') {
    return 'Resume el siguiente texto en español, en 3 a 5 oraciones claras. ' +
      'No inventes información que no aparezca en el texto.\n\n' +
      `Texto:\n"""\n${transcripcion}\n"""`
  }

  if (modo === 'pregunta') {
    return 'Responde la pregunta usando únicamente la información del texto. ' +
      'Si la respuesta no está en el texto, dilo claramente. Responde en español, ' +
      'en una sola oración corta y sin repetir ideas.\n\n' +
      `Pregunta: ${pregunta || '¿De qué trata el texto?'}\n\n` +
      `Texto:\n"""\n${transcripcion}\n"""`
  }

  return 'Corrige la puntuación, las mayúsculas y los errores evidentes de esta ' +
    'transcripción de voz en español. No cambies el significado ni agregues ' +
    'información. Devuelve únicamente el texto corregido.\n\n' +
    `Transcripción:\n"""\n${transcripcion}\n"""`
}

/**
 * Ejecuta un modelo pequeño de Ollama sobre la transcripción.
 * Modos: 'limpio' (por defecto), 'resumen' o 'pregunta'.
 */
export async function consultarOllama(texto, opciones = {}) {
  const cfg = obtenerConfigIA()
  const modelo = opciones.modelo || cfg.ollamaModelo
  const base = (opciones.url || cfg.ollamaUrl).replace(/\/+$/, '')
  const timeoutMs = Math.max(1000, Number(opciones.timeoutMs) || cfg.ollamaTimeoutMs)
  const modo = opciones.modo || 'limpio'

  const cuerpo = {
    model: modelo,
    prompt: construirPrompt(texto, opciones),
    stream: false,
    keep_alive: cfg.ollamaKeepAlive,
    options: {
      temperature: 0.2,
      num_predict: modo === 'limpio' ? 400 : modo === 'resumen' ? 300 : 160,
      num_ctx: cfg.ollamaNumCtx,
      num_thread: cfg.ollamaNumThread,
      num_batch: 32
    }
  }

  let respuesta
  try {
    respuesta = await fetch(`${base}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (err) {
    if (err?.name === 'TimeoutError') {
      throw new Error(`Ollama tardó más de ${Math.round(timeoutMs / 1000)} s en responder.`)
    }
    throw new Error(`No se pudo conectar con Ollama en ${base}. ¿Está corriendo "ollama serve"?`)
  }

  const datos = await respuesta.json().catch(() => ({}))
  if (!respuesta.ok || datos.error) {
    const detalle = datos.error || `HTTP ${respuesta.status}`
    if (/not found|pull/i.test(detalle)) {
      throw new Error(`El modelo "${modelo}" no está en Ollama. Ejecuta: ollama pull ${modelo}`)
    }
    throw new Error(`Ollama respondió con un error: ${detalle}`)
  }

  return {
    texto: limpiarEspacios(datos.response || ''),
    modelo
  }
}

async function estadoHuggingFace() {
  const cfg = obtenerConfigIA()
  try {
    await import('@huggingface/transformers')
    return {
      disponible: true,
      modelo: cfg.hfModelo,
      cuantizacion: cfg.hfCuantizacion,
      ttsModelo: cfg.ttsModelo,
      ttsCuantizacion: cfg.ttsCuantizacion,
      cacheDir: cfg.cacheDir
    }
  } catch (err) {
    return {
      disponible: false,
      modelo: cfg.hfModelo,
      ttsModelo: cfg.ttsModelo,
      error: 'Falta @huggingface/transformers (npm install @huggingface/transformers).'
    }
  }
}

async function estadoOllama() {
  const cfg = obtenerConfigIA()
  const base = cfg.ollamaUrl.replace(/\/+$/, '')
  try {
    const respuesta = await fetch(`${base}/api/tags`, {
      signal: AbortSignal.timeout(3000)
    })
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`)
    const datos = await respuesta.json()
    const modelos = (datos.models || []).map((m) => m.name)
    return {
      disponible: true,
      url: base,
      modelo: cfg.ollamaModelo,
      modelos,
      modeloInstalado: modelos.some((nombre) =>
        nombre === cfg.ollamaModelo || nombre.startsWith(`${cfg.ollamaModelo}:`)
      )
    }
  } catch (err) {
    return {
      disponible: false,
      url: base,
      modelo: cfg.ollamaModelo,
      modelos: [],
      error: err?.message || 'Ollama no responde.'
    }
  }
}

/** Estado de los dos motores, sin descargar ni cargar modelos. */
export async function estadoMotores() {
  const [hf, ollama] = await Promise.all([estadoHuggingFace(), estadoOllama()])
  return { hf, ollama }
}
