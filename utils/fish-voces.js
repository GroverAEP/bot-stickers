// Voces de Fish Audio guardadas ("cargadas") para reutilizarlas en cualquier
// grupo desde la app o desde comandos. Se guardan en `data/fish-voces.json`.
import fs from 'node:fs'
import path from 'node:path'

const RUTA = path.resolve('data', 'fish-voces.json')
const MAXIMO = 30

let cache = null

function normalizarVoz(voz) {
  const id = String(voz?.id || '').trim()
  if (!id) return null
  const idiomas = Array.isArray(voz?.idiomas)
    ? voz.idiomas.map((i) => String(i)).filter(Boolean).slice(0, 8)
    : []
  return {
    id,
    titulo: String(voz?.titulo || voz?.title || id).trim() || id,
    idiomas
  }
}

function cargar() {
  if (cache) return cache
  try {
    const datos = JSON.parse(fs.readFileSync(RUTA, 'utf8'))
    const lista = Array.isArray(datos?.voces) ? datos.voces : []
    cache = lista.map(normalizarVoz).filter(Boolean).slice(0, MAXIMO)
  } catch {
    cache = []
  }
  return cache
}

function guardar(voces) {
  cache = voces.slice(0, MAXIMO)
  fs.mkdirSync(path.dirname(RUTA), { recursive: true })
  const temporal = `${RUTA}.tmp`
  fs.writeFileSync(temporal, JSON.stringify({ voces: cache }, null, 2) + '\n')
  fs.renameSync(temporal, RUTA)
}

export const MAXIMO_VOCES = MAXIMO

export function listarVocesFavoritas() {
  return cargar().map((v) => ({ ...v, idiomas: [...v.idiomas] }))
}

export function agregarVozFavorita(voz) {
  const limpia = normalizarVoz(voz)
  if (!limpia) return { ok: false, motivo: 'vacia' }
  const actuales = cargar()
  const existente = actuales.find((v) => v.id === limpia.id)
  if (existente) {
    existente.titulo = limpia.titulo
    if (limpia.idiomas.length) existente.idiomas = limpia.idiomas
    guardar(actuales)
    return { ok: true, agregada: false, total: actuales.length }
  }
  if (actuales.length >= MAXIMO) {
    return { ok: false, motivo: 'lleno', total: actuales.length }
  }
  actuales.push(limpia)
  guardar(actuales)
  return { ok: true, agregada: true, total: actuales.length }
}

export function quitarVozFavorita(id) {
  const limpio = String(id || '').trim()
  if (!limpio) return { ok: false, motivo: 'vacia' }
  const actuales = cargar()
  const filtradas = actuales.filter((v) => v.id !== limpio)
  const quitada = filtradas.length !== actuales.length
  if (quitada) guardar(filtradas)
  return { ok: true, quitada, total: filtradas.length }
}
