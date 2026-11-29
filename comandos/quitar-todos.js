import config from '../config.js'
import {
  eliminarUsuarioPermitido,
  listarUsuariosPermitidos,
  normalizarJid
} from '../utils/acceso.js'

export const nombre = ['quitar_todos', 'clear_users', 'limpiar_accesos']

function textoDe(msg) {
  return msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || msg.message?.documentMessage?.caption
    || ''
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  if (!msg.key.fromMe) {
    return sock.sendMessage(jid, {
      text: '❌ Solo el propietario del bot puede quitar todos los accesos.'
    }, { quoted: msg })
  }

  const usuarios = listarUsuariosPermitidos(jid)
  if (usuarios.length === 0) {
    return sock.sendMessage(jid, {
      text: 'ℹ️ No hay usuarios con acceso autorizado en este chat.'
    }, { quoted: msg })
  }

  let eliminados = 0
  for (const usuario of usuarios) {
    if (eliminarUsuarioPermitido(jid, usuario)) eliminados++
  }

  return sock.sendMessage(jid, {
    text: `✅ Se retiró el acceso de *${eliminados}* usuario(s) de este chat.`
  }, { quoted: msg })
}
