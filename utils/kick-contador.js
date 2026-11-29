// Contador oculto de expulsiones (.kick) por usuario y por grupo.
//
// Cuando un usuario alcanza 10 expulsiones en un grupo, gana permiso para
// usar `.add_user` en ese mismo grupo. Los datos se guardan localmente en
// `data/kick-contador.json` (no se sube al repositorio).
import fs from 'node:fs'
import path from 'node:path'
import { normalizarJid } from './acceso.js'

const RUTA = path.resolve('data', 'kick-contador.json')
const LIMITE = 10

let cache = null

function cargar() {
  if (cache) return cache
  try {
    cache = JSON.parse(fs.readFileSync(RUTA, 'utf8'))
    if (!cache || typeof cache !== 'object') cache = {}
  } catch {
    cache = {}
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

export function registrarKick(chatJid, usuarioJid) {
  const chat = normalizarJid(chatJid)
  const usuario = normalizarJid(usuarioJid)
  if (!chat || !usuario) return 0

  const datos = cargar()
  if (!datos[chat]) datos[chat] = {}
  datos[chat][usuario] = (datos[chat][usuario] || 0) + 1
  guardar()
  return datos[chat][usuario]
}

export function contarKicks(chatJid, usuarioJid) {
  const datos = cargar()
  return datos[normalizarJid(chatJid)]?.[normalizarJid(usuarioJid)] || 0
}

export function tienePermisoAddUser(chatJid, usuarioJid) {
  return contarKicks(chatJid, usuarioJid) >= LIMITE
}

export function limpiarContador(chatJid, usuarioJid) {
  const datos = cargar()
  const chat = normalizarJid(chatJid)
  const usuario = normalizarJid(usuarioJid)
  if (datos[chat]?.[usuario]) {
    delete datos[chat][usuario]
    if (Object.keys(datos[chat]).length === 0) delete datos[chat]
    guardar()
    return true
  }
  return false
}
