import config from '../config.js'
import {
  agregarUsuarioPermitido,
  eliminarUsuarioPermitido,
  normalizarJid
} from '../utils/acceso.js'

export const nombre = ['add_user', 'delete_user']

function obtenerContexto(message = {}) {
  return message.extendedTextMessage?.contextInfo
    || message.imageMessage?.contextInfo
    || message.videoMessage?.contextInfo
}

function usuarioMencionado(msg) {
  const contexto = obtenerContexto(msg.message)
  return contexto?.mentionedJid?.[0] || contexto?.participant || ''
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || ''
  const comando = texto.slice(config.prefijo.length).trim().split(/\s+/)[0].toLowerCase()

  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: `Este comando se usa dentro de un grupo. Menciona al usuario: *${config.prefijo}${comando} @usuario*.` }, { quoted: msg })
  }
  if (!msg.key.fromMe) {
    return sock.sendMessage(jid, { text: '❌ Solo el propietario del bot puede administrar el acceso.' }, { quoted: msg })
  }

  const usuario = normalizarJid(usuarioMencionado(msg))
  if (!usuario) {
    return sock.sendMessage(jid, { text: `Menciona o responde al usuario. Ejemplo: *${config.prefijo}${comando} @usuario*.` }, { quoted: msg })
  }

  if (comando === 'add_user') {
    agregarUsuarioPermitido(usuario)
    return sock.sendMessage(jid, {
      text: `✅ @${usuario.split('@')[0]} puede usar los comandos del bot en grupos.`,
      mentions: [usuario]
    }, { quoted: msg })
  }

  if (eliminarUsuarioPermitido(usuario)) {
    return sock.sendMessage(jid, {
      text: `✅ Se retiró el acceso de @${usuario.split('@')[0]} en todos los grupos.`,
      mentions: [usuario]
    }, { quoted: msg })
  }
  return sock.sendMessage(jid, {
    text: `ℹ️ @${usuario.split('@')[0]} no tenía acceso autorizado.`,
    mentions: [usuario]
  }, { quoted: msg })
}
