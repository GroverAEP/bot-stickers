// Reglas de acceso a comandos.
//
// - Chat propio ("Tú"): siempre permitido.
// - Otros chats privados: el propietario puede usarlos si la opción está activa.
// - Grupos: propietario y usuarios añadidos explícitamente por el propietario.
// - Canales, estados y otros tipos: siempre ignorados.
import fs from 'node:fs'
import path from 'node:path'

const ARCHIVO_USUARIOS = path.resolve('data', 'usuarios-permitidos.json')
let accesosPorChat = null

// Tiempo de acceso otorgado por .add_user: 15 minutos desde el primer uso.
const ACCESO_DURACION_MS = 15 * 60 * 1000

export function normalizarJid(jid = '') {
  const [usuario, servidor] = String(jid).split('@')
  if (!usuario || !servidor) return ''
  return `${usuario.split(':')[0]}@${servidor}`
}

function normalizarExpiry(valor) {
  if (valor === null || valor === undefined) return null
  const numero = Number(valor)
  return Number.isFinite(numero) && numero > 0 ? numero : null
}

function cargarAccesos() {
  if (accesosPorChat) return accesosPorChat
  try {
    const datos = JSON.parse(fs.readFileSync(ARCHIVO_USUARIOS, 'utf8'))
    const entradas = datos.accesos || {}
    accesosPorChat = new Map(
      Object.entries(entradas).map(([chat, usuarios]) => {
        const chatNorm = normalizarJid(chat)
        if (!chatNorm) return null
        const mapa = new Map()

        if (Array.isArray(usuarios)) {
          for (const jid of usuarios) {
            const usuario = normalizarJid(jid)
            if (usuario) mapa.set(usuario, null)
          }
        } else if (usuarios && typeof usuarios === 'object') {
          for (const [jid, expiry] of Object.entries(usuarios)) {
            const usuario = normalizarJid(jid)
            if (usuario) mapa.set(usuario, normalizarExpiry(expiry))
          }
        }

        return mapa.size ? [chatNorm, mapa] : null
      }).filter(Boolean)
    )
  } catch {
    accesosPorChat = new Map()
  }
  return accesosPorChat
}

function guardarAccesos() {
  const carpeta = path.dirname(ARCHIVO_USUARIOS)
  fs.mkdirSync(carpeta, { recursive: true })
  const temporal = `${ARCHIVO_USUARIOS}.tmp`
  const accesos = Object.fromEntries(
    [...cargarAccesos()]
      .map(([chat, usuarios]) => [chat, Object.fromEntries([...usuarios])])
      .filter(([, usuarios]) => Object.keys(usuarios).length)
  )
  fs.writeFileSync(temporal, JSON.stringify({ accesos }, null, 2) + '\n')
  fs.renameSync(temporal, ARCHIVO_USUARIOS)
}

export function usuarioPermitidoEnChat(chatJid, usuarioJid) {
  const chat = normalizarJid(chatJid)
  const usuario = normalizarJid(usuarioJid)
  const usuarios = cargarAccesos().get(chat)
  if (!usuarios || !usuarios.has(usuario)) return false

  const expiry = usuarios.get(usuario)
  const ahora = Date.now()

  // null = todavía no ha usado el bot: el tiempo empieza con este uso.
  if (expiry === null) {
    usuarios.set(usuario, ahora + ACCESO_DURACION_MS)
    guardarAccesos()
    return true
  }

  if (ahora < expiry) return true

  // Tiempo agotado: se retira el acceso automáticamente.
  usuarios.delete(usuario)
  if (usuarios.size === 0) cargarAccesos().delete(chat)
  guardarAccesos()
  return false
}

export function agregarUsuarioPermitido(chatJid, jid) {
  const chat = normalizarJid(chatJid)
  const usuario = normalizarJid(jid)
  if (!chat || !usuario) return false
  const accesos = cargarAccesos()
  const usuarios = accesos.get(chat) || new Map()
  usuarios.set(usuario, null) // el tiempo empieza con el primer uso
  accesos.set(chat, usuarios)
  guardarAccesos()
  return true
}

export function eliminarUsuarioPermitido(chatJid, jid) {
  const chat = normalizarJid(chatJid)
  const usuario = normalizarJid(jid)
  const accesos = cargarAccesos()
  const usuarios = accesos.get(chat)
  const eliminado = usuarios?.delete(usuario) || false
  if (usuarios?.size === 0) accesos.delete(chat)
  if (eliminado) guardarAccesos()
  return eliminado
}

export function listarUsuariosPermitidos(chatJid) {
  const usuarios = cargarAccesos().get(normalizarJid(chatJid))
  return usuarios ? [...usuarios.keys()] : []
}

export function permitirComando({
  soloMiChat = true,
  permitirPropietarioEnOtrosChats = true,
  permitirPropietarioEnGrupos = true,
  esPropio = false,
  esGrupo = false,
  esPrivado = false,
  esPropietario = false,
  esUsuarioPermitido = false
} = {}) {
  if (esPropio) return true
  if (esGrupo) {
    if (esPropietario && permitirPropietarioEnGrupos) return true
    return esUsuarioPermitido
  }
  if (esPrivado) {
    if (esPropietario && permitirPropietarioEnOtrosChats) return true
    if (soloMiChat) return false
    return esUsuarioPermitido
  }
  return false
}
