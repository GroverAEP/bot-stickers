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

  if (!msg.key.fromMe) {
    return sock.sendMessage(jid, { text: '❌ Solo el propietario del bot puede administrar el acceso.' }, { quoted: msg })
  }

  const esGrupo = jid.endsWith('@g.us')
  // En grupos se debe mencionar/responder al miembro. En un chat privado el
  // destinatario del chat es el usuario que se autoriza o retira.
  const usuario = normalizarJid(esGrupo ? usuarioMencionado(msg) : jid)
  if (!usuario) {
    return sock.sendMessage(jid, { text: `Menciona o responde al usuario. Ejemplo: *${config.prefijo}${comando} @usuario*.` }, { quoted: msg })
  }

  if (comando === 'add_user') {
    agregarUsuarioPermitido(jid, usuario)
    return sock.sendMessage(jid, {
      text: esGrupo
        ? `✅ @${usuario.split('@')[0]} puede usar los comandos del bot en este grupo.`
        : '✅ Este contacto puede usar los comandos del bot en este chat privado.',
      mentions: [usuario]
    }, { quoted: msg })
  }

  if (eliminarUsuarioPermitido(jid, usuario)) {
    return sock.sendMessage(jid, {
      text: esGrupo
        ? `✅ Se retiró el acceso de @${usuario.split('@')[0]} en este grupo.`
        : '✅ Se retiró el acceso de este contacto en este chat privado.',
      mentions: [usuario]
    }, { quoted: msg })
  }
  return sock.sendMessage(jid, {
    text: `ℹ️ @${usuario.split('@')[0]} no tenía acceso autorizado.`,
    mentions: [usuario]
  }, { quoted: msg })
}
