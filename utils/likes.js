// Conteo de "likes" por reacciones en grupos.
//
// WhatsApp no tiene un sistema de "me gusta": el equivalente más cercano son
// las reacciones a los mensajes. Cuando alguien reacciona al mensaje de un
// miembro, se suma un punto al autor del mensaje. Si retira la reacción, se
// descuenta. Solo se guardan conteos, no el contenido de los mensajes.
import fs from 'node:fs'
import path from 'node:path'
import { normalizarJid } from './acceso.js'

const RUTA = path.resolve('data', 'likes.json')
const MAX_REACCIONES_POR_GRUPO = 50000

let cache = null
let guardadoPendiente = null

function cargar() {
  if (cache) return cache
  try {
    const datos = JSON.parse(fs.readFileSync(RUTA, 'utf8'))
    cache = { grupos: datos.grupos && typeof datos.grupos === 'object' ? datos.grupos : {} }
  } catch {
    cache = { grupos: {} }
  }
  return cache
}

function guardarAhora() {
  const datos = cargar()
  try {
    fs.mkdirSync(path.dirname(RUTA), { recursive: true })
    const temporal = `${RUTA}.tmp`
    fs.writeFileSync(temporal, JSON.stringify(datos, null, 2) + '\n')
    fs.renameSync(temporal, RUTA)
  } catch (err) {
    console.error('No se pudo guardar el conteo de likes:', err)
  }
}

function programarGuardado() {
  if (guardadoPendiente) return
  guardadoPendiente = setTimeout(() => {
    guardadoPendiente = null
    guardarAhora()
  }, 1500)
  guardadoPendiente.unref?.()
}

function grupo(jid) {
  const datos = cargar()
  if (!datos.grupos[jid]) {
    datos.grupos[jid] = { conteo: {}, reacciones: {} }
  }
  if (!datos.grupos[jid].conteo) datos.grupos[jid].conteo = {}
  if (!datos.grupos[jid].reacciones) datos.grupos[jid].reacciones = {}
  return datos.grupos[jid]
}

function recortarReacciones(datos) {
  const claves = Object.keys(datos.reacciones)
  if (claves.length <= MAX_REACCIONES_POR_GRUPO) return
  for (const clave of claves.slice(0, claves.length - MAX_REACCIONES_POR_GRUPO)) {
    delete datos.reacciones[clave]
  }
}

function cambiarConteo(datos, jid, delta) {
  const clave = normalizarJid(jid)
  if (!clave) return
  const actual = Number(datos.conteo[clave] || 0) + delta
  if (actual <= 0) delete datos.conteo[clave]
  else datos.conteo[clave] = actual
}

/**
 * Procesa una reacción entrante. Devuelve `true` si el mensaje era una
 * reacción (para que el llamador no lo trate como comando).
 */
export function procesarReaccionLikes(msg) {
  const chat = msg?.key?.remoteJid
  if (!chat?.endsWith('@g.us')) return false

  const reaccion = msg?.message?.reactionMessage
  if (!reaccion) return false

  const objetivo = reaccion.key
  if (!objetivo?.id) return true

  // No se cuentan reacciones a mensajes propios del bot.
  if (objetivo.fromMe) return true

  const votante = normalizarJid(
    msg.key.participantAlt || msg.key.participant || msg.key.remoteJid
  )
  const autor = normalizarJid(
    objetivo.participantAlt || objetivo.participant || ''
  )

  if (!votante || !autor) return true

  const datos = grupo(chat)
  const clave = `${objetivo.id}|${votante}`
  const existente = datos.reacciones[clave]
  const texto = String(reaccion.text || '').trim()

  if (!texto) {
    // Reacción retirada.
    if (existente) {
      delete datos.reacciones[clave]
      cambiarConteo(datos, existente.autor || autor, -1)
      programarGuardado()
    }
    return true
  }

  if (!existente) {
    datos.reacciones[clave] = { autor, emoji: texto }
    cambiarConteo(datos, autor, 1)
    recortarReacciones(datos)
    programarGuardado()
  } else if (existente.emoji !== texto) {
    // Cambió el emoji: sigue siendo una sola reacción.
    existente.emoji = texto
    programarGuardado()
  }

  return true
}

/** Devuelve el top de miembros con más reacciones recibidas. */
export function obtenerTopLikes(chat, limite = 5) {
  if (!chat?.endsWith('@g.us')) return []
  const datos = grupo(chat)

  return Object.entries(datos.conteo)
    .map(([jid, likes]) => ({ jid, likes: Number(likes) || 0 }))
    .filter((item) => item.likes > 0)
    .sort((a, b) => b.likes - a.likes || a.jid.localeCompare(b.jid))
    .slice(0, limite)
}

/** Total de reacciones registradas en el grupo. */
export function totalLikes(chat) {
  if (!chat?.endsWith('@g.us')) return 0
  return Object.values(grupo(chat).conteo)
    .reduce((total, valor) => total + (Number(valor) || 0), 0)
}

// Guarda lo pendiente al cerrar el proceso (best effort).
process.on('exit', () => {
  if (guardadoPendiente) {
    clearTimeout(guardadoPendiente)
    guardadoPendiente = null
    guardarAhora()
  }
})
