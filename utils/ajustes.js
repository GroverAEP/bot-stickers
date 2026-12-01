// Ajustes persistentes de las encuestas de expulsión (.kick).
//
// Se guardan en `data/ajustes.json` con dos niveles:
//   - `global`: valores por defecto para todos los grupos.
//   - `grupos`: overrides por grupo (solo los valores modificados).
//
// Configurar desde un chat privado modifica los valores globales; hacerlo en
// un grupo crea/actualiza el override de ese grupo.
import fs from 'node:fs'
import path from 'node:path'
import { normalizarJid } from './acceso.js'

const RUTA = path.resolve('data', 'ajustes.json')

export const AJUSTES_POR_DEFECTO = Object.freeze({
  votos: 15,          // Votos "Sí" necesarios (1-100)
  minutos: 60,        // Cierre automático de .kick en minutos (0 = sin límite)
  accesoMinutos: 60,  // Cierre automático de .autorizar en minutos (0 = sin límite)
  revisionMinutos: 5, // Cierre automático de .revision en minutos (1-15)
  atajo: '.',         // Símbolo/atajo para ejecutar comandos (solo global)
  avisos: false       // Anunciar progreso de la votación
})

let cache = null

function cargar() {
  if (cache) return cache
  try {
    const datos = JSON.parse(fs.readFileSync(RUTA, 'utf8'))
    cache = {
      global: { ...(datos.global || {}) },
      grupos: { ...(datos.grupos || {}) }
    }
  } catch {
    cache = { global: {}, grupos: {} }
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

export function esGrupo(jid = '') {
  return String(jid).endsWith('@g.us')
}

function claveDe(chatJid, global) {
  if (global || !esGrupo(chatJid)) return null
  return normalizarJid(chatJid)
}

/** Ajustes efectivos para un chat (global + override del grupo). */
export function obtenerAjustes(chatJid) {
  const datos = cargar()
  const override = claveDe(chatJid) ? datos.grupos[claveDe(chatJid)] || {} : {}
  return { ...AJUSTES_POR_DEFECTO, ...datos.global, ...override }
}

/** ¿El grupo tiene ajustes propios guardados? */
export function tieneOverride(chatJid) {
  const clave = claveDe(chatJid)
  return !!(clave && cargar().grupos[clave])
}

/**
 * Guarda cambios. Si `global` es true (o el chat no es un grupo) se modifican
 * los valores globales; en caso contrario, el override del grupo.
 */
export function guardarAjustes(chatJid, cambios, { global = false } = {}) {
  const datos = cargar()
  const clave = claveDe(chatJid, global)

  if (!clave) {
    datos.global = { ...datos.global, ...cambios }
  } else {
    datos.grupos[clave] = { ...(datos.grupos[clave] || {}), ...cambios }
  }

  guardar()
  return obtenerAjustes(chatJid)
}

/** Elimina el override del grupo o restablece los valores globales. */
export function restablecerAjustes(chatJid, { global = false } = {}) {
  const datos = cargar()
  const clave = claveDe(chatJid, global)

  if (!clave) datos.global = {}
  else delete datos.grupos[clave]

  guardar()
  return obtenerAjustes(chatJid)
}
