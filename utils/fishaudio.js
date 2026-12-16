// utils/fishaudio.js — Cliente mínimo de la API de Fish Audio (sin dependencias).
// Requiere Node 18+ (fetch global) y FFmpeg en el PATH (ya lo usa el bot).
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { obtenerKeys } from './fish-keys.js'
import { obtenerModeloFish } from './fish-modelo.js'

const API = 'https://api.fish.audio'
const keysDesactivadas = new Set()

const DEFAULTS = {
  apiKey: '',
  modelo: 's2.1-pro',   // s2.1-pro | s2.1-pro-free | s2-pro | drama-3
  voz: '',              // reference_id por defecto (vacío = voz por defecto de Fish Audio)
  idioma: '',           // '' = autodetectar. Ej: 'es-MX' (solo afecta cómo se leen números/fechas)
  mp3Bitrate: 128,      // 64 | 128 | 192
  latency: 'balanced',  // 'balanced' (rápido) | 'normal' (más estable)
  velocidad: 1,         // 0.5 – 2.0
  maxCaracteres: 1000,
  ptt: true,            // true = nota de voz
  timeoutMs: 60000
}

let cache
export async function cargarConfig() {
  if (cache) return cache
  let delBot = {}
  try {
    const m = await import(new URL('../config.js', import.meta.url).href)
    delBot = m.default?.fish ?? {}
  } catch { /* sin config.js: se usan los valores por defecto */ }

  const env = process.env
  cache = {
    ...DEFAULTS,
    ...delBot,
    ...(env.FISH_MODEL && { modelo: env.FISH_MODEL }),
    ...(env.FISH_VOICE_ID && { voz: env.FISH_VOICE_ID })
  }

  // Hasta 4 API keys: env, config y las guardadas en data/fish-keys.json.
  const keys = []
  if (env.FISH_API_KEY) keys.push(env.FISH_API_KEY)
  if (delBot.apiKey) keys.push(delBot.apiKey)
  keys.push(...obtenerKeys())
  cache.apiKeys = [...new Set(keys.map((k) => String(k).trim()).filter(Boolean))].slice(0, 4)
  cache.apiKey = cache.apiKeys[0] || ''
  // Override del modelo seleccionado desde el bot (si existe).
  const modeloOverride = obtenerModeloFish()
  if (modeloOverride) cache.modelo = modeloOverride
  return cache
}

export function limpiarCache() {
  cache = undefined
}

class FishError extends Error {
  constructor(mensaje, status) { super(mensaje); this.status = status }
}

async function pedir(ruta, opciones = {}, cfg) {
  cfg ??= await cargarConfig()
  const keys = (cfg.apiKeys && cfg.apiKeys.length ? cfg.apiKeys : (cfg.apiKey ? [cfg.apiKey] : []))
  const activas = keys.filter((k) => !keysDesactivadas.has(k))

  if (activas.length === 0) {
    throw new FishError('No hay API keys disponibles de Fish Audio. Configura una con .ajustes fish_key <key>.', 401)
  }

  let ultimoError = null
  for (const key of activas) {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), cfg.timeoutMs)
    try {
      const res = await fetch(API + ruta, {
        ...opciones,
        signal: ctrl.signal,
        headers: { Authorization: `Bearer ${key}`, ...opciones.headers }
      })
      if (!res.ok) {
        let detalle = ''
        try { const j = await res.json(); detalle = j.message || j.reason || '' } catch {}
        const pista = {
          401: 'API key inválida.',
          402: 'Saldo insuficiente en Fish Audio.',
          429: 'Demasiadas peticiones, intenta en unos segundos.'
        }[res.status]

        // Desactiva la key si falla por autenticación/saldo/límite o error de servidor.
        const desactivar = [401, 402, 429].includes(res.status) || res.status >= 500
        const err = new FishError(`${pista ?? 'Error de Fish Audio'} (HTTP ${res.status}${detalle ? `: ${detalle}` : ''})`, res.status)
        if (desactivar) {
          keysDesactivadas.add(key)
          ultimoError = err
          continue
        }
        throw err
      }
      return res
    } catch (e) {
      if (e.name === 'AbortError') {
        keysDesactivadas.add(key)
        ultimoError = new FishError('Fish Audio tardó demasiado en responder.', 504)
        continue
      }
      if (e instanceof FishError) throw e
      keysDesactivadas.add(key)
      ultimoError = e
      continue
    } finally {
      clearTimeout(t)
    }
  }

  throw ultimoError || new FishError('Todas las API keys de Fish Audio fallaron.', 401)
}

/** Texto → Buffer MP3. `voz` es el reference_id del modelo de voz. */
export async function sintetizar(texto, { voz, cfg } = {}) {
  cfg ??= await cargarConfig()
  const referencia = voz ?? cfg.voz
  const cuerpo = {
    text: texto,
    format: 'mp3',
    mp3_bitrate: cfg.mp3Bitrate,
    latency: cfg.latency,
    normalize: true,
    prosody: { speed: cfg.velocidad, volume: 0 },
    ...(referencia && { reference_id: referencia }),
    ...(cfg.idioma && { language: cfg.idioma })
  }
  const res = await pedir('/v1/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', model: cfg.modelo },
    body: JSON.stringify(cuerpo)
  }, cfg)
  return Buffer.from(await res.arrayBuffer())
}

/** Normaliza un texto para comparar nombres (sin acentos ni mayúsculas). */
function normalizar(texto = '') {
  return String(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * Busca voces en la Voice Library.
 * Ordena por precisión del nombre: coincidencia exacta, prefijo, subcadena y
 * finalmente coincidencia de todas las palabras. Dentro de cada grupo conserva
 * el orden de popularidad que devuelve Fish Audio.
 */
export async function buscarVoces(titulo, { idioma = 'es', limite = 5, cfg } = {}) {
  cfg ??= await cargarConfig()
  const consulta = normalizar(titulo)
  const cantidad = Math.max(1, Number(limite) || 5)

  const pedirPagina = async (conIdioma) => {
    const q = new URLSearchParams({
      page_size: String(consulta ? Math.min(Math.max(cantidad * 6, 30), 100) : Math.max(cantidad, 10)),
      sort_by: 'task_count',
      ...(titulo && { title: titulo }),
      ...(conIdioma && idioma && { language: idioma })
    })
    const res = await pedir(`/model?${q}`, {}, cfg)
    const data = await res.json()
    return data.items ?? []
  }

  let items = await pedirPagina(Boolean(idioma))

  // Si la búsqueda con idioma devuelve pocos resultados, se complementa sin
  // filtrar por idioma para no perder voces con el nombre exacto.
  if (consulta && items.length < Math.max(3, cantidad) && idioma) {
    const sinIdioma = await pedirPagina(false)
    const vistos = new Set(items.map((m) => m._id ?? m.id))
    for (const modelo of sinIdioma) {
      const id = modelo._id ?? modelo.id
      if (!vistos.has(id)) {
        vistos.add(id)
        items.push(modelo)
      }
    }
  }

  let resultado = items.map((m) => ({
    id: m._id ?? m.id,
    titulo: m.title,
    idiomas: m.languages ?? [],
    descripcion: m.description ?? ''
  }))

  if (consulta) {
    const tokens = consulta.split(/\s+/).filter(Boolean)
    const puntuar = (voz) => {
      const t = normalizar(voz.titulo)
      if (t === consulta) return 0
      if (t.startsWith(consulta)) return 1
      if (t.includes(consulta)) return 2
      const encontrados = tokens.filter((token) => t.includes(token)).length
      if (encontrados === tokens.length) return 3
      return 4 + (tokens.length - encontrados)
    }

    resultado = resultado
      .map((voz) => ({ ...voz, _puntos: puntuar(voz) }))
      .sort((a, b) => a._puntos - b._puntos)

    // Si hay coincidencias razonables, se descartan las que no se parecen al
    // nombre buscado. Si no hay ninguna, se conserva lo que devolvió Fish.
    const precisas = resultado.filter((voz) => voz._puntos <= 3)
    if (precisas.length) resultado = precisas
    resultado = resultado.map(({ _puntos, ...voz }) => voz)
  }

  return resultado.slice(0, cantidad)
}

/** Devuelve {id, titulo} si la voz existe, o null si no. */
export async function obtenerModelo(id, cfg) {
  cfg ??= await cargarConfig()
  try {
    const res = await pedir(`/model/${encodeURIComponent(id)}`, {}, cfg)
    const m = await res.json()
    return { id: m._id ?? m.id ?? id, titulo: m.title }
  } catch (e) {
    if (e.status === 404 || e.status === 400 || e.status === 422) return null
    throw e
  }
}

/** MP3 → OGG/Opus mono (formato nativo de las notas de voz de WhatsApp). */
export async function aOggOpus(mp3) {
  const base = join(tmpdir(), `fish-${randomUUID()}`)
  const entrada = `${base}.mp3`, salida = `${base}.ogg`
  await writeFile(entrada, mp3)
  try {
    await new Promise((ok, fallo) => {
      const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', entrada, '-vn',
        '-c:a', 'libopus', '-b:a', '32k', '-ar', '48000', '-ac', '1', '-f', 'ogg', salida])
      let err = ''
      p.stderr.on('data', d => { err += d })
      p.on('error', fallo)
      p.on('close', c => c === 0 ? ok() : fallo(new Error(err.trim() || `ffmpeg salió con código ${c}`)))
    })
    return await readFile(salida)
  } finally {
    await Promise.allSettled([unlink(entrada), unlink(salida)])
  }
}

// ── Voz elegida por chat (data/fish-voz.json) ────────────────────────────────
const ARCHIVO = join(process.cwd(), 'data', 'fish-voz.json')

async function leer() {
  try { return JSON.parse(await readFile(ARCHIVO, 'utf8')) } catch { return {} }
}
export async function vozDelChat(chatId) {
  return (await leer())[chatId] ?? null
}
export async function guardarVozDelChat(chatId, voz) {
  const datos = await leer()
  if (voz) datos[chatId] = voz; else delete datos[chatId]
  await mkdir(dirname(ARCHIVO), { recursive: true })
  await writeFile(ARCHIVO, JSON.stringify(datos, null, 2))
}
