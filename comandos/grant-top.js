import config from '../config.js'
import { normalizarJid } from '../utils/acceso.js'
import { obtenerTopLikes } from '../utils/likes.js'
import * as autorizar from './autorizar.js'

export const nombre = ['grant_top', 'grant_random', 'grant_likes', 'top_grant']

function identidades(participante = {}) {
  return [participante.id, participante.lid, participante.phoneNumber]
    .map(normalizarJid)
    .filter(Boolean)
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  if (!jid?.endsWith('@g.us')) {
    return sock.sendMessage(jid, {
      text: `El comando *${p}grant_top* solo funciona en grupos.`
    }, { quoted: msg })
  }

  const top = obtenerTopLikes(jid, 5)
  if (!top.length) {
    return sock.sendMessage(jid, {
      text: `📊 Aún no hay likes registrados en este grupo.\n` +
        `_Reacciona a los mensajes de otros miembros y vuelve a intentarlo._`
    }, { quoted: msg })
  }

  const elegido = top[Math.floor(Math.random() * top.length)].jid
  const numero = elegido.split('@')[0]

  await sock.sendMessage(jid, {
    text: `🎲 Seleccionado al azar del top 5: *@${numero}*\n` +
      `Se abrirá la encuesta para darle acceso a los comandos del bot.`,
    mentions: [elegido]
  }, { quoted: msg })

  // Reutiliza .autorizar para abrir la encuesta Sí/No con la duración configurada.
  const fakeMsg = {
    ...msg,
    message: {
      extendedTextMessage: {
        text: `${p}autorizar @${numero}`,
        contextInfo: { mentionedJid: [elegido] }
      }
    }
  }

  return autorizar.ejecutar(sock, fakeMsg)
}
