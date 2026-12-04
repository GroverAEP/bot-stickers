// Reglas de acceso a comandos.
//
// - Chat propio ("Tú"): siempre permitido.
// - Otros chats privados: el propietario puede usarlos si la opción está activa.
// - Grupos: propietario y usuarios añadidos explícitamente por el propietario.
// - Canales, estados y otros tipos: siempre ignorados.
import fs from 'node:fs'
import path from 'node:path'

const ARCHIVO_USUARIOS = path.resolve('data', 'usuarios-permitidos.json')
const ARCHIVO_GRUPOS_ABIERTOS = path.resolve('data', 'grupos-abiertos.json')
let accesosPorChat = null
let gruposAbiertos = null

export function normalizarJid(jid = '') {
  const [usuario, servidor] = String(jid).split('@')
  if (!usuario || !servidor) return ''
  return `${usuario.split(':')[0]}@${servidor}`
}

// ── Acceso abierto por grupo ─────────────────────────────────────────────
// Cuando el propietario o un administrador usa .activargrupo, todos los
// miembros de ese grupo pueden usar el bot. El permiso es por grupo y no se
// guarda miembro por miembro.

function cargarGruposAbiertos() {
  if (gruposAbiertos) return gruposAbiertos
  try {
    const datos = JSON.parse(fs.readFileSync(ARCHIVO_GRUPOS_ABIERTOS, 'utf8'))
    const entradas = Array.isArray(datos.grupos)
      ? datos.grupos
      : Object.keys(datos.grupos || {})
    gruposAbiertos = new Set(entradas.map(normalizarJid).filter(Boolean))
  } catch {
    gruposAbiertos = new Set()
  }
  return gruposAbiertos
}

function guardarGruposAbiertos() {
  const carpeta = path.dirname(ARCHIVO_GRUPOS_ABIERTOS)
  fs.mkdirSync(carpeta, { recursive: true })
  const temporal = `${ARCHIVO_GRUPOS_ABIERTOS}.tmp`
  const grupos = [...cargarGruposAbiertos()].sort()
  fs.writeFileSync(temporal, JSON.stringify({ grupos }, null, 2) + '\n')
  fs.renameSync(temporal, ARCHIVO_GRUPOS_ABIERTOS)
}

/** ¿El grupo tiene el acceso abierto para todos sus miembros? */
export function grupoConAccesoAbierto(chatJid) {
  const chat = normalizarJid(chatJid)
  return chat.endsWith('@g.us') && cargarGruposAbiertos().has(chat)
}

/** Abre el acceso del bot a todos los miembros del grupo. */
export function abrirAccesoGrupo(chatJid) {
  const chat = normalizarJid(chatJid)
  if (!chat.endsWith('@g.us')) return false
  const grupos = cargarGruposAbiertos()
  if (grupos.has(chat)) return false
  grupos.add(chat)
  guardarGruposAbiertos()
  return true
}

/** Cierra el acceso abierto del grupo. */
export function cerrarAccesoGrupo(chatJid) {
  const chat = normalizarJid(chatJid)
  const grupos = cargarGruposAbiertos()
  const eliminado = grupos.delete(chat)
  if (eliminado) guardarGruposAbiertos()
  return eliminado
}

/** Lista los grupos con acceso abierto. */
export function listarGruposConAccesoAbierto() {
  return [...cargarGruposAbiertos()]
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
          // Se aceptan registros antiguos con expiración, pero el acceso ya
          // no caduca: todas las identidades quedan como permanentes.
          for (const jid of Object.keys(usuarios)) {
            const usuario = normalizarJid(jid)
            if (usuario) mapa.set(usuario, null)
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
      .map(([chat, usuarios]) => [
        chat,
        Object.fromEntries([...usuarios.keys()].map((usuario) => [usuario, null]))
      ])
      .filter(([, usuarios]) => Object.keys(usuarios).length)
  )
  fs.writeFileSync(temporal, JSON.stringify({ accesos }, null, 2) + '\n')
  fs.renameSync(temporal, ARCHIVO_USUARIOS)
}

function listaJids(jids) {
  const lista = Array.isArray(jids) ? jids : [jids]
  return [...new Set(lista.map(normalizarJid).filter(Boolean))]
}

export function usuarioPermitidoEnChat(chatJid, usuarioJids) {
  const chat = normalizarJid(chatJid)
  const candidatos = listaJids(usuarioJids)
  if (!candidatos.length) return false

  // Los grupos activados con .activargrupo dejan entrar a todos sus miembros.
  if (grupoConAccesoAbierto(chat)) return true

  const usuarios = cargarAccesos().get(chat)
  if (!usuarios) return false

  // El acceso otorgado con .add_user es permanente hasta .delete_user.
  return candidatos.some((usuario) => usuarios.has(usuario))
}

export function agregarUsuarioPermitido(chatJid, jid) {
  const chat = normalizarJid(chatJid)
  const usuariosJid = listaJids(jid)
  if (!chat || !usuariosJid.length) return false
  const accesos = cargarAccesos()
  const usuarios = accesos.get(chat) || new Map()
  for (const usuario of usuariosJid) {
    usuarios.set(usuario, null) // acceso permanente hasta .delete_user
  }
  accesos.set(chat, usuarios)
  guardarAccesos()
  return true
}

export function eliminarUsuarioPermitido(chatJid, jid) {
  const chat = normalizarJid(chatJid)
  const usuariosJid = listaJids(jid)
  const accesos = cargarAccesos()
  const usuarios = accesos.get(chat)
  let eliminado = false
  for (const usuario of usuariosJid) {
    if (usuarios?.delete(usuario)) eliminado = true
  }
  if (usuarios?.size === 0) accesos.delete(chat)
  if (eliminado) guardarAccesos()
  return eliminado
}

export function listarUsuariosPermitidos(chatJid) {
  const usuarios = cargarAccesos().get(normalizarJid(chatJid))
  return usuarios ? [...usuarios.keys()] : []
}

export function listarTodosLosAccesos() {
  const resultado = []
  for (const [chat, usuarios] of cargarAccesos().entries()) {
    if (!usuarios.size) continue
    resultado.push({
      chat,
      isGroup: chat.endsWith('@g.us'),
      users: [...usuarios.keys()].map((jid) => ({ jid, expiresAt: null }))
    })
  }
  return resultado
}

export function limpiarChatPermitido(chatJid) {
  const chat = normalizarJid(chatJid)
  const accesos = cargarAccesos()
  const eliminado = accesos.delete(chat)
  if (eliminado) guardarAccesos()
  return eliminado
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
    // Los contactos autorizados con .add_user también pueden usar el bot en
    // su chat privado, aunque soloMiChat esté activo.
    return esUsuarioPermitido
  }
  return false
}
