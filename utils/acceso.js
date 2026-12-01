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

function listaJids(jids) {
  const lista = Array.isArray(jids) ? jids : [jids]
  return [...new Set(lista.map(normalizarJid).filter(Boolean))]
}

export function usuarioPermitidoEnChat(chatJid, usuarioJids) {
  const chat = normalizarJid(chatJid)
  const candidatos = listaJids(usuarioJids)
  const usuarios = cargarAccesos().get(chat)
  if (!usuarios || !candidatos.length) return false

  const ahora = Date.now()
  const encontrados = candidatos.filter((usuario) => usuarios.has(usuario))
  if (!encontrados.length) return false

  let permitido = false
  let cambios = false
  for (const usuario of encontrados) {
    const expiry = usuarios.get(usuario)

    // null = todavía no ha usado el bot: el tiempo empieza con este uso.
    if (expiry === null) {
      usuarios.set(usuario, ahora + ACCESO_DURACION_MS)
      permitido = true
      cambios = true
    } else if (ahora < expiry) {
      permitido = true
    } else {
      // Tiempo agotado: se retira esa identidad automáticamente.
      usuarios.delete(usuario)
      cambios = true
    }
  }

  if (usuarios.size === 0) cargarAccesos().delete(chat)
  if (cambios) guardarAccesos()
  return permitido
}

export function agregarUsuarioPermitido(chatJid, jid) {
  const chat = normalizarJid(chatJid)
  const usuariosJid = listaJids(jid)
  if (!chat || !usuariosJid.length) return false
  const accesos = cargarAccesos()
  const usuarios = accesos.get(chat) || new Map()
  for (const usuario of usuariosJid) {
    usuarios.set(usuario, null) // el tiempo empieza con el primer uso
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
