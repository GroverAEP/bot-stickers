import config from '../config.js'
import { normalizarJid } from '../utils/acceso.js'
import { obtenerTopLikes, totalLikes } from '../utils/likes.js'

export const nombre = ['top', 'likes', 'ranking', 'top5']

function identidades(participante = {}) {
  return [participante.id, participante.lid, participante.phoneNumber]
    .map(normalizarJid)
    .filter(Boolean)
}

function nombreVisible(participante) {
  const nombre = participante?.name || participante?.notify || participante?.verifiedName || ''
  if (nombre && nombre !== '~') return nombre
  return ''
}

function medalla(posicion) {
  return ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'][posicion] || `${posicion + 1}.`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  if (!jid?.endsWith('@g.us')) {
    return sock.sendMessage(jid, {
      text: `El comando *${p}top* solo funciona en grupos.`
    }, { quoted: msg })
  }

  const top = obtenerTopLikes(jid, 5)
  const total = totalLikes(jid)

  if (!top.length) {
    return sock.sendMessage(jid, {
      text: `📊 *Top de likes del grupo*\n\n` +
        `Todavía no hay reacciones registradas.\n\n` +
        `_Reacciona a los mensajes de otros miembros con cualquier emoji y ` +
        `el bot irá sumando sus likes. Luego usa *${p}top* para ver el ranking._`
    }, { quoted: msg })
  }

  let meta
  try {
    meta = await sock.groupMetadata(jid)
  } catch {
    meta = { participants: [] }
  }

  const porIdentidad = new Map()
  for (const participante of meta.participants || []) {
    for (const id of identidades(participante)) {
      if (!porIdentidad.has(id)) porIdentidad.set(id, participante)
    }
  }

  const lineas = top.map((item, i) => {
    const numero = item.jid.split('@')[0]
    const participante = porIdentidad.get(normalizarJid(item.jid))
    const nombre = nombreVisible(participante)
    const etiqueta = nombre ? `${nombre} (@${numero})` : `@${numero}`
    return `${medalla(i)} ${etiqueta} — *${item.likes}* ${item.likes === 1 ? 'like' : 'likes'}`
  })

  return sock.sendMessage(jid, {
    text: `🏆 *Top 5 con más likes del grupo*\n\n` +
      lineas.join('\n') +
      `\n\n📈 Reacciones registradas en total: *${total}*\n` +
      `_Se cuenta cada reacción recibida en los mensajes de cada miembro._`,
    mentions: top.map((item) => item.jid)
  }, { quoted: msg })
}
