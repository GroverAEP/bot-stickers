// Integración con la carpeta `changevoice` (RVC + Demucs).
//
// - `cambiar_voz.py`: convierte una voz a un modelo RVC (Miku por defecto).
// - `separar_audio.py`: separa una canción en voz e instrumental con Demucs.
// - `utilidades_audio.py`: une pistas y comprime audio.
//
// Los scripts pesados necesitan el entorno de `changevoice/.venv`. Si no
// existe, se usa `python3` y se muestra un mensaje claro si faltan módulos.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import config from '../config.js'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import {
  registrarHijo,
  contextoActual,
  verificarCancelado,
  errorCancelado
} from './cola.js'

// La raíz del bot es el directorio padre de `utils/`, sin depender del cwd
// desde donde se lance `node index.js` (Termux, script global, etc.).
const DIR_BOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const DIR_CHANGEVOICE = path.join(DIR_BOT, 'changevoice')
export const DIR_MODELOS = path.join(DIR_CHANGEVOICE, 'modelos')
const ARCHIVO_SELECCION = path.join(DIR_BOT, 'data', 'voz-seleccionada.json')

function pythonDelEntorno() {
  const venv = path.join(DIR_CHANGEVOICE, '.venv', 'bin', 'python')
  if (fs.existsSync(venv)) return venv
  const venvWindows = path.join(DIR_CHANGEVOICE, '.venv', 'Scripts', 'python.exe')
  if (process.platform === 'win32' && fs.existsSync(venvWindows)) return venvWindows
  return process.env.PYTHON_CHANGEVOICE || 'python3'
}

export const PYTHON = pythonDelEntorno()

export function configChangeVoice() {
  return {
    vozPorDefecto: 'miku',
    modeloDemucs: 'htdemucs',
    dispositivo: 'auto',
    pitch: 0,
    maxMb: 16,
    maxSegundos: 150,
    ...(config.changevoice || {})
  }
}

function normalizarChat(jid = '') {
  const [usuario, servidor] = String(jid).split('@')
  if (!usuario || !servidor) return ''
  return `${usuario.split(':')[0]}@${servidor}`
}

function leerSeleccion() {
  try {
    const datos = JSON.parse(fs.readFileSync(ARCHIVO_SELECCION, 'utf8'))
    return {
      defecto: typeof datos.defecto === 'string' ? datos.defecto : null,
      chats: datos.chats && typeof datos.chats === 'object' ? datos.chats : {}
    }
  } catch {
    return { defecto: null, chats: {} }
  }
}

function guardarSeleccion(datos) {
  fs.mkdirSync(path.dirname(ARCHIVO_SELECCION), { recursive: true })
  const temporal = `${ARCHIVO_SELECCION}.tmp`
  fs.writeFileSync(temporal, JSON.stringify(datos, null, 2) + '\n')
  fs.renameSync(temporal, ARCHIVO_SELECCION)
}

/** Lista los modelos RVC disponibles en `changevoice/modelos/*`. */
export function listarVoces() {
  const voces = []
  try {
    for (const entrada of fs.readdirSync(DIR_MODELOS, { withFileTypes: true })) {
      if (!entrada.isDirectory()) continue
      const carpeta = path.join(DIR_MODELOS, entrada.name)
      const pth = fs.readdirSync(carpeta).find((f) => /\.pth$/i.test(f))
      if (!pth) continue
      const indice = fs.readdirSync(carpeta).find((f) => /\.index$/i.test(f))
      voces.push({
        nombre: entrada.name.toLowerCase(),
        etiqueta: entrada.name,
        modelo: path.join(carpeta, pth),
        indice: indice ? path.join(carpeta, indice) : null
      })
    }
  } catch {}

  voces.sort((a, b) => {
    if (a.nombre === 'miku') return -1
    if (b.nombre === 'miku') return 1
    return a.nombre.localeCompare(b.nombre)
  })
  return voces
}

/** Voz seleccionada para un chat (por defecto Miku). */
export function vozSeleccionada(jid) {
  const cfg = configChangeVoice()
  const datos = leerSeleccion()
  const voces = listarVoces()
  const pedida = datos.chats[normalizarChat(jid)]
    || datos.defecto
    || cfg.vozPorDefecto
    || 'miku'
  return voces.find((v) => v.nombre === String(pedida).toLowerCase())
    || voces.find((v) => v.nombre === 'miku')
    || voces[0]
    || null
}

/** Guarda la voz elegida para un chat. */
export function seleccionarVoz(jid, nombre) {
  const buscada = String(nombre || '').toLowerCase().trim()
  const voz = listarVoces().find((v) => v.nombre === buscada)
  if (!voz) return null

  const datos = leerSeleccion()
  const chat = normalizarChat(jid)
  if (chat) datos.chats[chat] = voz.nombre
  else datos.defecto = voz.nombre
  guardarSeleccion(datos)
  return voz
}

/** true si el entorno de Python de changevoice está creado. */
export function entornoInstalado() {
  return fs.existsSync(path.join(DIR_CHANGEVOICE, '.venv', 'bin', 'python'))
    || fs.existsSync(path.join(DIR_CHANGEVOICE, '.venv', 'Scripts', 'python.exe'))
}

function ultimaLineaUtil(texto = '') {
  const lineas = String(texto).trim().split('\n').map((l) => l.trim()).filter(Boolean)
  return lineas.slice(-3).join('\n')
}

function mensajeErrorPython(resultado) {
  const salida = `${resultado.stderr || ''}\n${resultado.stdout || ''}`
  if (/No module named ['"]?(rvc_python|rvc-python)/i.test(salida)
    || /No module named ['"]?demucs/i.test(salida)) {
    return 'Faltan las dependencias de changevoice. Ejecuta una vez:\n' +
      '`bash changevoice/setup.sh`\n' +
      '_(descarga PyTorch/Demucs y puede tardar varios minutos)._'
  }
  if (/No module named/i.test(salida)) {
    return `Faltan dependencias de Python en changevoice:\n${ultimaLineaUtil(salida)}\n\n` +
      'Ejecuta: `bash changevoice/setup.sh`'
  }
  return ultimaLineaUtil(salida) || `El script terminó con código ${resultado.code}.`
}

/** Ejecuta un script de changevoice con Python y devuelve su salida. */
export function ejecutarPython(script, args = [], { timeoutMs = 15 * 60 * 1000, onLog } = {}) {
  const contexto = contextoActual()
  return new Promise((resolve, reject) => {
    const rutaScript = path.join(DIR_CHANGEVOICE, script)
    if (!fs.existsSync(rutaScript)) {
      return reject(new Error(`No existe el script ${script} en changevoice.`))
    }
    if (contexto?.signal?.aborted) return reject(errorCancelado())

    let proceso
    try {
      proceso = spawn(PYTHON, [rutaScript, ...args], {
        cwd: DIR_CHANGEVOICE,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONUNBUFFERED: '1' }
      })
    } catch (err) {
      return reject(new Error(`No se pudo iniciar Python: ${err.message}`))
    }
    registrarHijo(proceso, contexto)

    let stdout = ''
    let stderr = ''
    let terminado = false
    const temporizador = setTimeout(() => {
      if (terminado) return
      terminado = true
      try { proceso.kill('SIGKILL') } catch {}
      reject(new Error('La conversión tardó demasiado y se canceló.'))
    }, timeoutMs)
    temporizador.unref?.()

    proceso.stdout.on('data', (d) => {
      const texto = d.toString()
      stdout += texto
      onLog?.(texto)
    })
    proceso.stderr.on('data', (d) => {
      const texto = d.toString()
      stderr += texto
      onLog?.(texto)
    })
    proceso.on('error', (err) => {
      if (terminado) return
      terminado = true
      clearTimeout(temporizador)
      reject(contexto?.signal?.aborted ? errorCancelado() : new Error(`No se pudo ejecutar Python: ${err.message}`))
    })
    proceso.on('close', (code) => {
      if (terminado) return
      terminado = true
      clearTimeout(temporizador)
      if (contexto?.signal?.aborted) return reject(errorCancelado())
      resolve({ code, stdout, stderr })
    })
  })
}

function extensionDe(mimetype = '') {
  const mime = String(mimetype).toLowerCase()
  if (mime.includes('ogg') || mime.includes('opus')) return '.ogg'
  if (mime.includes('mpeg') || mime.includes('mp3')) return '.mp3'
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return '.m4a'
  if (mime.includes('wav')) return '.wav'
  if (mime.includes('flac')) return '.flac'
  return '.bin'
}

function crearTemporal(prefijo) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `${prefijo}_`))
}

function borrarTemporal(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
}

function ejecutarFfmpeg(args, { timeoutMs = 120000 } = {}) {
  const contexto = contextoActual()
  return new Promise((resolve, reject) => {
    if (contexto?.signal?.aborted) return reject(errorCancelado())
    const proceso = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    registrarHijo(proceso, contexto)
    let stderr = ''
    let terminado = false
    const temporizador = setTimeout(() => {
      if (terminado) return
      terminado = true
      try { proceso.kill('SIGKILL') } catch {}
      reject(new Error('FFmpeg tardó demasiado.'))
    }, timeoutMs)
    temporizador.unref?.()

    proceso.stderr.on('data', (d) => { stderr += d.toString() })
    proceso.on('error', (err) => {
      if (terminado) return
      terminado = true
      clearTimeout(temporizador)
      reject(contexto?.signal?.aborted ? errorCancelado() : new Error(`FFmpeg no está disponible: ${err.message}`))
    })
    proceso.on('close', (code) => {
      if (terminado) return
      terminado = true
      clearTimeout(temporizador)
      if (contexto?.signal?.aborted) return reject(errorCancelado())
      if (code !== 0) return reject(new Error(ultimaLineaUtil(stderr) || `FFmpeg terminó con código ${code}.`))
      resolve()
    })
  })
}

function ejecutarFfprobe(args) {
  return new Promise((resolve) => {
    const proceso = spawn('ffprobe', args, { stdio: ['ignore', 'pipe', 'ignore'] })
    let salida = ''
    proceso.stdout.on('data', (d) => { salida += d.toString() })
    proceso.on('error', () => resolve(''))
    proceso.on('close', () => resolve(salida))
  })
}

/** Duración en segundos de un archivo de audio (0 si no se puede leer). */
export async function duracionAudioArchivo(ruta) {
  const salida = await ejecutarFfprobe([
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    ruta
  ])
  const segundos = Number.parseFloat(String(salida).trim())
  return Number.isFinite(segundos) && segundos > 0 ? segundos : 0
}

/** Duración en segundos de un buffer de audio (0 si no se puede leer). */
export async function duracionAudioBuffer(buffer, mimetype = 'audio/mpeg') {
  const dir = crearTemporal('dur')
  const entrada = path.join(dir, `audio${extensionDe(mimetype)}`)
  try {
    fs.writeFileSync(entrada, buffer)
    return await duracionAudioArchivo(entrada)
  } finally {
    borrarTemporal(dir)
  }
}

/** Formatea segundos como m:ss. */
export function formatearDuracion(segundos) {
  const total = Math.max(0, Math.round(Number(segundos) || 0))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** Convierte un buffer de audio a la voz indicada usando RVC. */
export async function cambiarVozBuffer(buffer, {
  voz,
  mimetype = 'audio/mpeg',
  pitch = 0,
  dispositivo,
  indexRate,
  proteccion
} = {}) {
  const modelo = typeof voz === 'string'
    ? listarVoces().find((v) => v.nombre === voz.toLowerCase())
    : voz
  if (!modelo) throw new Error(`La voz "${voz}" no está instalada en changevoice/modelos.`)

  const cfg = configChangeVoice()
  const dir = crearTemporal('cvoz')
  const entrada = path.join(dir, `entrada${extensionDe(mimetype)}`)
  const salida = path.join(dir, 'salida.mp3')

  try {
    fs.writeFileSync(entrada, buffer)
    verificarCancelado()

    const duracion = await duracionAudioArchivo(entrada)
    const maxSegundos = Number(cfg.maxSegundos) || 150
    if (duracion > maxSegundos + 0.05) {
      throw new Error(
        `El audio dura ${formatearDuracion(duracion)} y el máximo para cambiar ` +
        `la voz es ${formatearDuracion(maxSegundos)} (2:30 min).`
      )
    }
    verificarCancelado()

    const args = [
      '--entrada', entrada,
      '--salida', salida,
      '--modelo', modelo.modelo,
      '--device', dispositivo || cfg.dispositivo || 'auto',
      '--pitch', String(Number(pitch) || 0)
    ]
    if (modelo.indice) args.push('--indice', modelo.indice)
    if (Number.isFinite(indexRate)) args.push('--index-rate', String(indexRate))
    if (Number.isFinite(proteccion)) args.push('--proteccion', String(proteccion))

    const resultado = await ejecutarPython('cambiar_voz.py', args)
    if (resultado.code !== 0 || !fs.existsSync(salida)) {
      throw new Error(mensajeErrorPython(resultado))
    }
    return { buffer: fs.readFileSync(salida), voz: modelo, formato: 'mp3' }
  } finally {
    borrarTemporal(dir)
  }
}

/** Separa un audio en voz e instrumental con Demucs. */
export async function separarMusicaBuffer(buffer, {
  mimetype = 'audio/mpeg',
  dispositivo,
  modelo
} = {}) {
  const cfg = configChangeVoice()
  const dir = crearTemporal('stems')
  const entrada = path.join(dir, `cancion${extensionDe(mimetype)}`)
  const salidaDir = path.join(dir, 'separado')

  try {
    fs.writeFileSync(entrada, buffer)
    verificarCancelado()
    const resultado = await ejecutarPython('separar_audio.py', [
      '--entrada', entrada,
      '--salida-dir', salidaDir,
      '--modelo', modelo || cfg.modeloDemucs || 'htdemucs',
      '--device', dispositivo || cfg.dispositivo || 'auto',
      '--mp3'
    ], { timeoutMs: 30 * 60 * 1000 })

    if (resultado.code !== 0) throw new Error(mensajeErrorPython(resultado))

    const archivos = fs.existsSync(salidaDir) ? fs.readdirSync(salidaDir) : []
    const voz = archivos.find((f) => /_vocals\.mp3$/i.test(f))
    const instrumental = archivos.find((f) => /_instrumental\.mp3$/i.test(f))
    if (!voz || !instrumental) {
      throw new Error('Demucs no generó las pistas de voz e instrumental.')
    }

    return {
      voz: fs.readFileSync(path.join(salidaDir, voz)),
      instrumental: fs.readFileSync(path.join(salidaDir, instrumental))
    }
  } finally {
    borrarTemporal(dir)
  }
}

/** Concatena varios audios en orden (no los superpone). */
export async function unirAudiosBuffers(buffers) {
  if (!Array.isArray(buffers) || buffers.length < 2) {
    throw new Error('Necesitas al menos dos audios para unir.')
  }

  const dir = crearTemporal('unir')
  const salida = path.join(dir, 'unido.mp3')
  const entradas = []

  try {
    buffers.forEach((buffer, i) => {
      const ruta = path.join(dir, `audio_${i}.bin`)
      fs.writeFileSync(ruta, buffer)
      entradas.push(ruta)
    })

    const filtros = []
    for (let i = 0; i < entradas.length; i++) {
      filtros.push(
        `[${i}:a]aformat=sample_fmts=fltp:sample_rates=48000:` +
        `channel_layouts=stereo[a${i}]`
      )
    }
    filtros.push(
      `${entradas.map((_, i) => `[a${i}]`).join('')}` +
      `concat=n=${entradas.length}:v=0:a=1[out]`
    )

    const args = ['-y', '-nostdin', '-hide_banner', '-loglevel', 'error']
    for (const ruta of entradas) args.push('-i', ruta)
    args.push(
      '-filter_complex', filtros.join(';'),
      '-map', '[out]',
      '-ac', '2',
      '-ar', '48000',
      '-c:a', 'libmp3lame',
      '-b:a', '256k',
      salida
    )

    await ejecutarFfmpeg(args, { timeoutMs: 10 * 60 * 1000 })
    if (!fs.existsSync(salida)) throw new Error('FFmpeg no generó el audio unido.')
    return fs.readFileSync(salida)
  } finally {
    borrarTemporal(dir)
  }
}

/** Mezcla la voz convertida con el instrumental original. */
export async function mezclarVozConInstrumental(vozBuffer, instrumentalBuffer) {
  const dir = crearTemporal('mixvoz')
  const voz = path.join(dir, 'voz.mp3')
  const instrumental = path.join(dir, 'instrumental.mp3')
  const salida = path.join(dir, 'mezcla.mp3')

  try {
    fs.writeFileSync(voz, vozBuffer)
    fs.writeFileSync(instrumental, instrumentalBuffer)

    await ejecutarFfmpeg([
      '-y', '-nostdin', '-hide_banner', '-loglevel', 'error',
      '-i', voz,
      '-i', instrumental,
      '-filter_complex',
      '[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[v];' +
      '[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[i];' +
      '[v][i]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95[out]',
      '-map', '[out]',
      '-ac', '2',
      '-ar', '48000',
      '-c:a', 'libmp3lame',
      '-b:a', '256k',
      salida
    ], { timeoutMs: 10 * 60 * 1000 })

    if (!fs.existsSync(salida)) throw new Error('No se pudo mezclar la voz con el instrumental.')
    return fs.readFileSync(salida)
  } finally {
    borrarTemporal(dir)
  }
}

export { mensajeErrorPython }
