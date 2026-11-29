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

export function normalizarJid(jid = '') {
  const [usuario, servidor] = String(jid).split('@')
  if (!usuario || !servidor) return ''
  return `${usuario.split(':')[0]}@${servidor}`
}

function cargarAccesos() {
  if (accesosPorChat) return accesosPorChat
  try {
    const datos = JSON.parse(fs.readFileSync(ARCHIVO_USUARIOS, 'utf8'))
    accesosPorChat = new Map(
      Object.entries(datos.accesos || {}).map(([chat, usuarios]) => [
        normalizarJid(chat),
        new Set((usuarios || []).map(normalizarJid).filter(Boolean))
      ]).filter(([chat]) => chat)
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
    [...cargarAccesos()].map(([chat, usuarios]) => [chat, [...usuarios].sort()]).filter(([, usuarios]) => usuarios.length)
  )
  fs.writeFileSync(temporal, JSON.stringify({ accesos }, null, 2) + '\n')
  fs.renameSync(temporal, ARCHIVO_USUARIOS)
}

export function usuarioPermitidoEnChat(chatJid, usuarioJid) {
  return cargarAccesos().get(normalizarJid(chatJid))?.has(normalizarJid(usuarioJid)) || false
}

export function agregarUsuarioPermitido(chatJid, jid) {
  const chat = normalizarJid(chatJid)
  const usuario = normalizarJid(jid)
  if (!chat || !usuario) return false
  const accesos = cargarAccesos()
  const usuarios = accesos.get(chat) || new Set()
  usuarios.add(usuario)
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
  return [...(cargarAccesos().get(normalizarJid(chatJid)) || [])]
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
  if (esGrupo) {
    if (permitirPropietarioEnGrupos === false) return false
    return esPropietario || esUsuarioPermitido
  }

  if (!esPrivado) return false

  const puedePropietarioPrivado = permitirPropietarioEnOtrosChats !== false
    && esPropietario

  if (soloMiChat) return esPropio || puedePropietarioPrivado || esUsuarioPermitido

  // Con soloMiChat desactivado se mantiene el comportamiento anterior:
  // se responde a otras personas en privado, pero el propietario solo si
  // la opción de propietario está activa.
  return !esPropietario || puedePropietarioPrivado || esUsuarioPermitido
}
