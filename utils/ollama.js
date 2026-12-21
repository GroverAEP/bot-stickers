// Gestión del servidor local de Ollama y de sus modelos.
//
// Ollama se ejecuta como un servidor HTTP independiente del bot
// (`ollama serve`). Este módulo lo inicia/detiene, lista e instala modelos y
// expone una función de chat reutilizable. En Termux el binario se instala con
// `pkg install ollama`.
import { spawn, execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import config from '../config.js'
import { obtenerAjustes, PROMPT_IA_POR_DEFECTO } from './ajustes.js'

const DIR_DATOS = path.resolve('data')
const RUTA_MODELO = path.join(DIR_DATOS, 'ollama-modelo.txt')
const RUTA_URL = path.join(DIR_DATOS, 'ollama-url.txt')
const RUTA_PID = path.join(DIR_DATOS, 'ollama.pid')
const RUTA_LOG = path.join(DIR_DATOS, 'ollama.log')

export const URL_POR_DEFECTO = 'http://127.0.0.1:11434'
export const MODELO_POR_DEFECTO = 'gemma3:1b'

export const MODELOS_RECOMENDADOS = [
  {
    nombre: 'qwen2.5:0.5b',
    tamano: '≈ 400 MB',
    ram: '2 GB o más',
    nota: 'La opción más liviana para Termux. Buena para resumir y conversar.'
  },
  {
    nombre: 'gemma3:270m',
    tamano: '≈ 300 MB',
    ram: '2 GB o más',
    nota: 'Muy ligero. Ideal si el teléfono tiene poca memoria libre.'
  },
  {
    nombre: 'gemma3:1b',
    tamano: '≈ 815 MB',
    ram: '4 GB o más',
    nota: 'Equilibrio entre calidad y consumo; modelo por defecto del bot.'
  },
  {
    nombre: 'llama3.2:1b',
    tamano: '≈ 1.3 GB',
    ram: '6 GB o más',
    nota: 'Respuestas algo mejores, pero más lento en teléfonos modestos.'
  },
  {
    nombre: 'qwen2.5:1.5b',
    tamano: '≈ 1 GB',
    ram: '6 GB o más',
    nota: 'Buena comprensión en español para equipos con más RAM.'
  }
]

function asegurarDirectorio() {
  fs.mkdirSync(DIR_DATOS, { recursive: true })
}

function leerArchivo(ruta) {
  try {
    return fs.readFileSync(ruta, 'utf8').trim()
  } catch {
    return ''
  }
}

function escribirArchivo(ruta, contenido) {
  asegurarDirectorio()
  const temporal = `${ruta}.tmp`
  fs.writeFileSync(temporal, contenido + '\n')
  fs.renameSync(temporal, ruta)
}

function borrarArchivo(ruta) {
  try { fs.unlinkSync(ruta) } catch {}
}

function limpiarUrl(url = '') {
  return String(url).trim().replace(/\/+$/, '')
}

function urlValida(url) {
  try {
    const u = new URL(url)
    return ['http:', 'https:'].includes(u.protocol)
  } catch {
    return false
  }
}

function nombreModeloValido(modelo = '') {
  return /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,119}$/.test(String(modelo).trim())
}

export function obtenerModeloOllama() {
  const guardado = leerArchivo(RUTA_MODELO)
  return nombreModeloValido(guardado) ? guardado : null
}

export function guardarModeloOllama(modelo) {
  const limpio = String(modelo || '').trim()
  if (!nombreModeloValido(limpio)) return false
  escribirArchivo(RUTA_MODELO, limpio)
  return true
}

export function restablecerModeloOllama() {
  borrarArchivo(RUTA_MODELO)
  return true
}

export function obtenerUrlOllama() {
  const guardada = limpiarUrl(leerArchivo(RUTA_URL))
  return urlValida(guardada) ? guardada : null
}

export function guardarUrlOllama(url) {
  const limpia = limpiarUrl(url)
  if (!urlValida(limpia)) return false
  escribirArchivo(RUTA_URL, limpia)
  return true
}

export function restablecerUrlOllama() {
  borrarArchivo(RUTA_URL)
  return true
}

function numeroEnRango(valor, minimo, maximo, porDefecto) {
  const numero = Number(valor)
  if (!Number.isFinite(numero)) return porDefecto
  return Math.min(maximo, Math.max(minimo, numero))
}

function normalizarKeepAlive(valor) {
  if (typeof valor === 'number') return valor <= 0 ? 0 : `${Math.round(valor)}m`
  const texto = String(valor ?? '').trim().toLowerCase()
  if (!texto) return '2m'
  if (/^\d+$/.test(texto)) return Number(texto) <= 0 ? 0 : `${Number(texto)}m`
  if (/^\d+(s|m|h)$/.test(texto)) return texto
  return '2m'
}

/** URL, modelo, prompt y límites efectivos, combinando config.js y ajustes. */
export function obtenerConfigOllama() {
  const cfg = config.ia || {}
  const ajustes = obtenerAjustes('')
  const maxPalabras = Math.round(
    numeroEnRango(ajustes.iaMaxPalabras, 5, 200, 25)
  )
  const numCtx = Math.round(
    numeroEnRango(ajustes.iaNumCtx, 256, 8192, 1024)
  )
  const numThread = Math.round(
    numeroEnRango(ajustes.iaNumThread, 1, 16, 2)
  )
  const prompt = String(ajustes.iaPrompt || '').trim() || PROMPT_IA_POR_DEFECTO

  return {
    url: limpiarUrl(obtenerUrlOllama() || cfg.ollamaUrl || URL_POR_DEFECTO),
    modelo: obtenerModeloOllama() || cfg.ollamaModelo || MODELO_POR_DEFECTO,
    timeoutMs: Math.max(1000, Number(cfg.ollamaTimeoutMs) || 90000),
    prompt,
    maxPalabras,
    // Limita el contexto y los hilos para no saturar Termux o equipos modestos.
    numCtx,
    numThread,
    keepAlive: normalizarKeepAlive(ajustes.iaKeepAlive),
    numPredict: Math.max(32, Math.min(512, Math.ceil(maxPalabras * 4)))
  }
}

export function esServidorLocal(url = '') {
  try {
    const host = new URL(url).hostname
    return ['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(host)
  } catch {
    return false
  }
}

function coincideModelo(nombre = '', objetivo = '') {
  const a = String(nombre).toLowerCase()
  const b = String(objetivo).toLowerCase()
  if (a === b) return true
  if (!b.includes(':') && (a === `${b}:latest` || a.split(':')[0] === b)) return true
  if (!a.includes(':') && a === b.split(':')[0]) return true
  return false
}

/** Consulta /api/tags. Nunca lanza: devuelve `disponible: false` si no responde. */
export async function estadoServidor({ timeoutMs = 2500 } = {}) {
  const { url, modelo } = obtenerConfigOllama()
  try {
    const respuesta = await fetch(`${url}/api/tags`, {
      signal: AbortSignal.timeout(timeoutMs)
    })
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`)
    const datos = await respuesta.json().catch(() => ({}))
    const modelos = (datos.models || []).map((m) => ({
      nombre: m.name,
      tamano: Number(m.size || 0),
      modificado: m.modified_at || null,
      familia: m.details?.family || '',
      parametros: m.details?.parameter_size || '',
      cuantizacion: m.details?.quantization_level || ''
    }))

    return {
      disponible: true,
      url,
      modelo,
      modelos,
      modeloInstalado: modelos.some((m) => coincideModelo(m.nombre, modelo))
    }
  } catch (err) {
    return {
      disponible: false,
      url,
      modelo,
      modelos: [],
      modeloInstalado: false,
      error: err?.name === 'TimeoutError'
        ? 'Ollama no respondió a tiempo.'
        : (err?.message || 'Ollama no responde.')
    }
  }
}

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function esperarServidor(esperarMs = 20000) {
  const inicio = Date.now()
  while (Date.now() - inicio < esperarMs) {
    const estado = await estadoServidor({ timeoutMs: 1500 })
    if (estado.disponible) return estado
    await esperar(500)
  }
  return estadoServidor({ timeoutMs: 1500 })
}

/** Inicia `ollama serve` en segundo plano si no está corriendo. */
export async function iniciarServidor({ esperarMs = 25000 } = {}) {
  const { url } = obtenerConfigOllama()

  const actual = await estadoServidor({ timeoutMs: 1500 })
  if (actual.disponible) return { yaEstaba: true, ...actual }

  if (!esServidorLocal(url)) {
    throw new Error(
      `El servidor configurado (${url}) no es local. Inícialo en ese equipo y vuelve a intentarlo.`
    )
  }

  const u = new URL(url)
  const hostOllama = `${u.hostname}:${u.port || '11434'}`
  const env = {
    ...process.env,
    OLLAMA_HOST: hostOllama,
    // Un solo modelo y una sola petición a la vez para no saturar Termux.
    OLLAMA_NUM_PARALLEL: process.env.OLLAMA_NUM_PARALLEL || '1',
    OLLAMA_MAX_LOADED_MODELS: process.env.OLLAMA_MAX_LOADED_MODELS || '1'
  }
  asegurarDirectorio()

  let descriptor = null
  try {
    descriptor = fs.openSync(RUTA_LOG, 'a')
  } catch {}

  let hijo
  try {
    hijo = await new Promise((resolve, reject) => {
      const proceso = spawn('ollama', ['serve'], {
        detached: true,
        stdio: ['ignore', descriptor ?? 'ignore', descriptor ?? 'ignore'],
        env
      })
      proceso.once('error', (err) => {
        reject(err?.code === 'ENOENT'
          ? new Error('Ollama no está instalado. En Termux ejecuta: pkg install ollama')
          : err)
      })
      proceso.once('spawn', () => resolve(proceso))
    })
  } finally {
    if (descriptor != null) {
      try { fs.closeSync(descriptor) } catch {}
    }
  }

  hijo.unref()
  if (hijo.pid) {
    try { escribirArchivo(RUTA_PID, String(hijo.pid)) } catch {}
  }

  const estado = await esperarServidor(esperarMs)
  if (!estado.disponible) {
    throw new Error(
      `Ollama se inició pero no respondió en ${url}. Revisa ${RUTA_LOG} o inicia "ollama serve" manualmente.`
    )
  }

  return { yaEstaba: false, pid: hijo.pid, ...estado }
}

function procesoVivo(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function ejecutarPkill() {
  return new Promise((resolve) => {
    execFile('pkill', ['-f', 'ollama serve'], () => resolve())
  })
}

/** Detiene el servidor local (PID guardado o, como respaldo, pkill). */
export async function detenerServidor() {
  const { url } = obtenerConfigOllama()
  if (!esServidorLocal(url)) {
    throw new Error(
      `El servidor configurado (${url}) es remoto; detenlo desde ese equipo.`
    )
  }

  const pid = Number.parseInt(leerArchivo(RUTA_PID), 10)
  let detenido = false

  if (procesoVivo(pid)) {
    try {
      process.kill(pid, 'SIGTERM')
      detenido = true
    } catch {}
  }

  if (!detenido) {
    await ejecutarPkill()
    detenido = true
  }

  borrarArchivo(RUTA_PID)

  const inicio = Date.now()
  while (Date.now() - inicio < 8000) {
    const estado = await estadoServidor({ timeoutMs: 1000 })
    if (!estado.disponible) return { detenido: true, ...estado }
    await esperar(500)
  }

  return { detenido: false, ...(await estadoServidor({ timeoutMs: 1500 })) }
}

function formatearTamano(bytes = 0) {
  if (!bytes) return '—'
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}

export function resumenModelo(m = {}) {
  const detalles = [m.familia, m.parametros, m.cuantizacion].filter(Boolean).join(' · ')
  return `${m.nombre} — ${formatearTamano(m.tamano)}${detalles ? ` (${detalles})` : ''}`
}

/**
 * Descarga un modelo con /api/pull y reporta el progreso.
 * @param {string} modelo
 * @param {(info: {status: string, porcentaje: number, completado: number, total: number}) => void} [onProgreso]
 */
export async function instalarModelo(modelo, onProgreso = () => {}) {
  const limpio = String(modelo || '').trim()
  if (!nombreModeloValido(limpio)) {
    throw new Error('Nombre de modelo inválido. Ejemplo: qwen2.5:0.5b')
  }

  const { url } = obtenerConfigOllama()
  let respuesta
  try {
    respuesta = await fetch(`${url}/api/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: limpio, stream: true })
    })
  } catch {
    throw new Error(`No se pudo conectar con Ollama en ${url}. Usa .ollama iniciar`)
  }

  if (!respuesta.ok || !respuesta.body) {
    const detalle = await respuesta.text().catch(() => '')
    throw new Error(`Ollama rechazó la descarga: ${detalle || `HTTP ${respuesta.status}`}`)
  }

  const lector = Readable.fromWeb(respuesta.body)
  let buffer = ''
  let ultimoEstado = ''
  let error = null

  const procesarLinea = (linea) => {
    const texto = linea.trim()
    if (!texto) return
    let dato
    try { dato = JSON.parse(texto) } catch { return }

    if (dato.error) {
      error = new Error(dato.error)
      return
    }

    const total = Number(dato.total || 0)
    const completado = Number(dato.completed || 0)
    const porcentaje = total > 0 ? Math.min(100, Math.round((completado / total) * 100)) : null
    const estado = dato.status || ultimoEstado
    ultimoEstado = estado
    onProgreso({ status: estado, porcentaje, completado, total })
  }

  for await (const trozo of lector) {
    buffer += trozo.toString()
    let salto
    while ((salto = buffer.indexOf('\n')) >= 0) {
      const linea = buffer.slice(0, salto)
      buffer = buffer.slice(salto + 1)
      procesarLinea(linea)
      if (error) throw error
    }
  }
  if (buffer.trim()) procesarLinea(buffer)
  if (error) throw error

  const estado = await estadoServidor()
  if (!estado.disponible) {
    throw new Error('El modelo terminó de descargarse, pero Ollama dejó de responder.')
  }
  return estado
}

export async function eliminarModelo(modelo) {
  const limpio = String(modelo || '').trim()
  if (!nombreModeloValido(limpio)) {
    throw new Error('Nombre de modelo inválido.')
  }

  const { url } = obtenerConfigOllama()
  let respuesta
  try {
    respuesta = await fetch(`${url}/api/delete`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: limpio })
    })
  } catch {
    throw new Error(`No se pudo conectar con Ollama en ${url}. Usa .ollama iniciar`)
  }

  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => '')
    throw new Error(`No se pudo borrar el modelo: ${detalle || `HTTP ${respuesta.status}`}`)
  }

  return estadoServidor()
}

function limitarPalabras(texto = '', maximo = 0) {
  const limpio = String(texto).trim()
  if (!maximo || maximo < 1) return limpio
  const palabras = limpio.split(/\s+/).filter(Boolean)
  if (palabras.length <= maximo) return limpio
  const recorte = palabras.slice(0, maximo).join(' ').replace(/[.,;:!?…-]+$/u, '')
  return `${recorte}…`
}

/**
 * Genera texto con /api/chat.
 * @param {Array<{role: string, content: string}>} mensajes
 * @param {object} opciones
 */
export async function generarTexto(mensajes, opciones = {}) {
  const cfg = obtenerConfigOllama()
  const modelo = opciones.modelo || cfg.modelo
  const timeoutMs = Math.max(1000, Number(opciones.timeoutMs) || cfg.timeoutMs)
  const temperatura = Number.isFinite(opciones.temperatura) ? opciones.temperatura : 0.4
  const numPredict = Math.max(
    16,
    Math.min(1024, Number(opciones.numPredict) || cfg.numPredict)
  )
  const maxPalabras = Math.max(
    5,
    Math.min(200, Number(opciones.maxPalabras) || cfg.maxPalabras)
  )
  const prompt = String(opciones.prompt || cfg.prompt).trim()
  const incluirPrompt = opciones.incluirPrompt !== false

  const mensajesFinales = incluirPrompt
    ? [
        { role: 'system', content: prompt },
        ...mensajes.filter((m) => m?.role !== 'system')
      ]
    : mensajes

  let respuesta
  try {
    respuesta = await fetch(`${cfg.url}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelo,
        messages: mensajesFinales,
        stream: false,
        keep_alive: opciones.keepAlive ?? cfg.keepAlive,
        ...(opciones.format ? { format: opciones.format } : {}),
        options: {
          temperature: temperatura,
          num_predict: numPredict,
          num_ctx: cfg.numCtx,
          num_thread: cfg.numThread,
          num_batch: 32
        }
      }),
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (err) {
    if (err?.name === 'TimeoutError') {
      throw new Error(`Ollama tardó más de ${Math.round(timeoutMs / 1000)} s en responder.`)
    }
    throw new Error(`No se pudo conectar con Ollama en ${cfg.url}. ¿Está corriendo "ollama serve"?`)
  }

  const datos = await respuesta.json().catch(() => ({}))
  if (!respuesta.ok || datos.error) {
    const detalle = datos.error || `HTTP ${respuesta.status}`
    if (/not found|pull/i.test(detalle)) {
      throw new Error(`El modelo "${modelo}" no está instalado. Usa .ollama instalar ${modelo}`)
    }
    throw new Error(`Ollama respondió con un error: ${detalle}`)
  }

  return {
    texto: limitarPalabras(String(datos.message?.content || '').trim(), maxPalabras),
    modelo,
    tokens: Number(datos.eval_count || 0),
    duracionMs: Number(datos.total_duration || 0) / 1e6
  }
}

/** Últimas líneas del log de `ollama serve`. */
export function leerLogOllama(lineas = 20) {
  try {
    const contenido = fs.readFileSync(RUTA_LOG, 'utf8')
    return contenido.trimEnd().split('\n').slice(-Math.max(1, lineas)).join('\n')
  } catch {
    return ''
  }
}
