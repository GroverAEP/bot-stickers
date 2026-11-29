import config from '../config.js'
import {
  agregarUsuarioPermitido,
  eliminarUsuarioPermitido,
  normalizarJid
} from '../utils/acceso.js'
import { tienePermisoAddUser } from '../utils/kick-contador.js'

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

function soloNumero(jid = '') {
  return String(jid).split('@')[0].split(':')[0].replace(/\\D/g, '')
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const remitente = msg.key.participant || msg.key.remoteJid
  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || ''
  const comando = texto.slice(config.prefijo.length).trim().split(/\s+/)[0].toLowerCase()

  const esPropietario = msg.key.fromMe
    || (config.propietario && soloNumero(config.propietario) === soloNumero(remitente))
  const esAddUser = comando === 'add_user'
  const puedeAdministrar = esPropietario
    || (esAddUser && tienePermisoAddUser(jid, remitente))

  if (!puedeAdministrar) {
    return sock.sendMessage(jid, {
      text: '❌ No tienes permiso para administrar el acceso en este chat.'
    }, { quoted: msg })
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
