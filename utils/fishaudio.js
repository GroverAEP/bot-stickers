// utils/fishaudio.js — Cliente mínimo de la API de Fish Audio (sin dependencias).
// Requiere Node 18+ (fetch global) y FFmpeg en el PATH (ya lo usa el bot).
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

const API = 'https://api.fish.audio'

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
    ...(env.FISH_API_KEY && { apiKey: env.FISH_API_KEY }),
    ...(env.FISH_MODEL && { modelo: env.FISH_MODEL }),
    ...(env.FISH_VOICE_ID && { voz: env.FISH_VOICE_ID })
  }
  return cache
}

class FishError extends Error {
  constructor(mensaje, status) { super(mensaje); this.status = status }
}

async function pedir(ruta, opciones = {}, cfg) {
  if (!cfg.apiKey) {
    throw new FishError('Falta la API key. Define FISH_API_KEY o config.fish.apiKey.', 401)
  }
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), cfg.timeoutMs)
  try {
    const res = await fetch(API + ruta, {
      ...opciones,
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${cfg.apiKey}`, ...opciones.headers }
    })
    if (!res.ok) {
      let detalle = ''
      try { const j = await res.json(); detalle = j.message || j.reason || '' } catch {}
      const pista = {
        401: 'API key inválida.',
        402: 'Saldo insuficiente en Fish Audio.',
        429: 'Demasiadas peticiones, intenta en unos segundos.'
      }[res.status]
      throw new FishError(`${pista ?? 'Error de Fish Audio'} (HTTP ${res.status}${detalle ? `: ${detalle}` : ''})`, res.status)
    }
    return res
  } catch (e) {
    if (e.name === 'AbortError') throw new FishError('Fish Audio tardó demasiado en responder.', 504)
    throw e
  } finally {
    clearTimeout(t)
  }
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

/** Busca voces en la Voice Library (ordenadas por popularidad). */
export async function buscarVoces(titulo, { idioma = 'es', limite = 5, cfg } = {}) {
  cfg ??= await cargarConfig()
  const q = new URLSearchParams({
    page_size: String(limite),
    sort_by: 'task_count',
    ...(titulo && { title: titulo }),
    ...(idioma && { language: idioma })
  })
  const res = await pedir(`/model?${q}`, {}, cfg)
  const data = await res.json()
  return (data.items ?? []).map(m => ({
    id: m._id ?? m.id,
    titulo: m.title,
    idiomas: m.languages ?? []
  }))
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
