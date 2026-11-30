// Almacenamiento persistente de hasta 4 API keys de Fish Audio.
// Se guardan en `data/fish-keys.json` (no se sube al repositorio).
import fs from 'node:fs'
import path from 'node:path'

const RUTA = path.resolve('data', 'fish-keys.json')
const MAXIMO = 4

let cache = null

function cargar() {
  if (cache) return cache
  try {
    const datos = JSON.parse(fs.readFileSync(RUTA, 'utf8'))
    cache = Array.isArray(datos?.keys) ? datos.keys.filter(Boolean) : []
  } catch {
    cache = []
  }
  return cache
}

function guardar(keys) {
  cache = keys.slice(0, MAXIMO)
  fs.mkdirSync(path.dirname(RUTA), { recursive: true })
  const temporal = `${RUTA}.tmp`
  fs.writeFileSync(temporal, JSON.stringify({ keys: cache }, null, 2) + '\n')
  fs.renameSync(temporal, RUTA)
}

export const MAXIMO_KEYS = MAXIMO

export function obtenerKeys() {
  return [...cargar()]
}

export function agregarKey(key) {
  const limpio = String(key || '').trim()
  if (!limpio) return { ok: false, motivo: 'vacía' }
  const actuales = cargar()
  if (actuales.includes(limpio)) return { ok: true, duplicada: true, total: actuales.length }
  if (actuales.length >= MAXIMO) return { ok: false, motivo: 'lleno', total: actuales.length }
  actuales.push(limpió)
  guardar(actuales)
  return { ok: true, total: actuales.length }
}

export function eliminarKeys() {
  guardar([])
  return true
}

export function enmascarar(key) {
  if (!key) return ''
  if (key.length <= 8) return '***'
  return `${key.slice(0, 4)}…${key.slice(-4)}`
}
