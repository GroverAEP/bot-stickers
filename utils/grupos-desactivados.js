// Grupos con el bot desactivado por votación (.desactivargrupo).
//
// Cuando un grupo se desactiva, el bot deja de responder comandos y respuestas
// automáticas allí hasta que el propietario o un administrador use
// .activargrupo. El estado se guarda en data/grupos-desactivados.json.
import fs from 'node:fs'
import path from 'node:path'
import { normalizarJid } from './acceso.js'

const RUTA = path.resolve('data', 'grupos-desactivados.json')

// Comandos que sí se atienden en un grupo desactivado (para poder reactivarlo).
export const COMANDOS_REACTIVACION = new Set([
  'activargrupo',
  'activargp',
  'reactivar',
  'encendergrupo',
  'grupoon'
])

let cache = null

function cargar() {
  if (cache) return cache
  try {
    const datos = JSON.parse(fs.readFileSync(RUTA, 'utf8'))
    cache = { grupos: { ...(datos.grupos || {}) } }
  } catch {
    cache = { grupos: {} }
  }
  return cache
}

function guardar() {
  const datos = cargar()
  fs.mkdirSync(path.dirname(RUTA), { recursive: true })
  const temporal = `${RUTA}.tmp`
  fs.writeFileSync(temporal, JSON.stringify(datos, null, 2) + '\n')
  fs.renameSync(temporal, RUTA)
}

/** ¿El bot está desactivado en este grupo? */
export function estaDesactivado(jid) {
  const clave = normalizarJid(jid)
  if (!clave) return false
  return !!cargar().grupos[clave]
}

/** Desactiva el bot en el grupo. Devuelve true si cambió el estado. */
export function desactivarGrupo(jid, info = {}) {
  const clave = normalizarJid(jid)
  if (!clave) return false
  const datos = cargar()
  if (datos.grupos[clave]) return false
  datos.grupos[clave] = {
    desde: Date.now(),
    nombre: String(info.nombre || '').slice(0, 80),
    votos: Number(info.votos) || 0,
    iniciador: normalizarJid(info.iniciador || '') || ''
  }
  guardar()
  return true
}

/** Reactiva el bot en el grupo. Devuelve true si estaba desactivado. */
export function activarGrupo(jid) {
  const clave = normalizarJid(jid)
  if (!clave) return false
  const datos = cargar()
  if (!datos.grupos[clave]) return false
  delete datos.grupos[clave]
  guardar()
  return true
}

/** Lista de grupos desactivados. */
export function listarDesactivados() {
  return Object.entries(cargar().grupos).map(([jid, info]) => ({ jid, ...info }))
}

/** ¿El nombre de comando puede ejecutarse en un grupo desactivado? */
export function esComandoDeReactivacion(nombre) {
  return COMANDOS_REACTIVACION.has(String(nombre || '').toLowerCase())
}
