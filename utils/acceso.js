// Reglas de acceso a comandos.
//
// - Chat propio ("Tú"): siempre permitido.
// - Otros chats privados: el propietario puede usarlos si la opción está activa.
// - Grupos: propietario y usuarios añadidos explícitamente por el propietario.
// - Canales, estados y otros tipos: siempre ignorados.
import fs from 'node:fs'
import path from 'node:path'

const ARCHIVO_USUARIOS = path.resolve('data', 'usuarios-permitidos.json')
let usuariosPermitidos = null

export function normalizarJid(jid = '') {
  const [usuario, servidor] = String(jid).split('@')
  if (!usuario || !servidor) return ''
  return `${usuario.split(':')[0]}@${servidor}`
}

function cargarUsuarios() {
  if (usuariosPermitidos) return usuariosPermitidos
  try {
    const datos = JSON.parse(fs.readFileSync(ARCHIVO_USUARIOS, 'utf8'))
    usuariosPermitidos = new Set((datos.usuarios || []).map(normalizarJid).filter(Boolean))
  } catch {
    usuariosPermitidos = new Set()
  }
  return usuariosPermitidos
}

function guardarUsuarios() {
  const carpeta = path.dirname(ARCHIVO_USUARIOS)
  fs.mkdirSync(carpeta, { recursive: true })
  const temporal = `${ARCHIVO_USUARIOS}.tmp`
  fs.writeFileSync(temporal, JSON.stringify({ usuarios: [...cargarUsuarios()].sort() }, null, 2) + '\n')
  fs.renameSync(temporal, ARCHIVO_USUARIOS)
}

export function usuarioPermitido(jid) {
  return cargarUsuarios().has(normalizarJid(jid))
}

export function agregarUsuarioPermitido(jid) {
  const usuario = normalizarJid(jid)
  if (!usuario) return false
  cargarUsuarios().add(usuario)
  guardarUsuarios()
  return true
}

export function eliminarUsuarioPermitido(jid) {
  const eliminado = cargarUsuarios().delete(normalizarJid(jid))
  if (eliminado) guardarUsuarios()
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
  if (esGrupo) {
    if (permitirPropietarioEnGrupos === false) return false
    return esPropietario || esUsuarioPermitido
  }

  if (!esPrivado) return false

  const puedePropietarioPrivado = permitirPropietarioEnOtrosChats !== false
    && esPropietario

  if (soloMiChat) return esPropio || puedePropietarioPrivado

  // Con soloMiChat desactivado se mantiene el comportamiento anterior:
  // se responde a otras personas en privado, pero el propietario solo si
  // la opción de propietario está activa.
  return !esPropietario || puedePropietarioPrivado
}
