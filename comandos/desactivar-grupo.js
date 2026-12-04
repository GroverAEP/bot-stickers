// .desactivargrupo — Votación para desactivar el bot en el grupo.
//
// Igual que .kick: crea una encuesta nativa de WhatsApp (Sí / No). Cuando se
// alcanza el umbral de votos "Sí", el bot deja de responder en ese grupo hasta
// que el propietario o un administrador use .activargrupo.
import config from '../config.js'
import { obtenerAjustes } from '../utils/ajustes.js'
import { crearEncuesta, hayEncuestaAbierta } from '../utils/encuestas.js'
import { estaDesactivado } from '../utils/grupos-desactivados.js'

export const nombre = [
  'desactivargrupo',
  'desactivargp',
  'apagargrupo',
  'offgrup',
  'grupooff',
  'suspendergrupo'
]

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function ayuda(p) {
  return `🔌 *Desactivar el bot en el grupo*\n\n` +
    `Inicia una votación para apagar el bot en este grupo.\n` +
    `_Uso: ${p}desactivargrupo_\n\n` +
    `Cuando se alcancen los votos "Sí" necesarios, el bot dejará de responder ` +
    `en el grupo. Para volver a activarlo: *${p}activargrupo* ` +
    `(propietario o administrador).`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  if (hayEncuestaAbierta(jid)) return

  if (!jid?.endsWith('@g.us')) {
    return sock.sendMessage(jid, {
      text: `El comando *${p}desactivargrupo* solo funciona en grupos.\n\n${ayuda(p)}`
    }, { quoted: msg })
  }

  if (estaDesactivado(jid)) {
    return sock.sendMessage(jid, {
      text: `ℹ️ El bot ya está desactivado en este grupo.\n` +
        `Un propietario o administrador puede reactivarlo con *${p}activargrupo*.`
    }, { quoted: msg })
  }

  const ajustes = obtenerAjustes(jid)

  let meta
  try {
    meta = await sock.groupMetadata(jid)
  } catch (err) {
    console.error('Error al leer el grupo para desactivar:', err)
    return sock.sendMessage(jid, {
      text: '❌ No pude leer la información del grupo.'
    }, { quoted: msg })
  }

  // Si el grupo tiene menos miembros que los votos configurados, se usa el
  // 50% del tamaño del grupo (mínimo 1 voto), igual que en .kick.
  const umbral = Math.max(
    1,
    Math.min(ajustes.votos, Math.floor(meta.participants.length / 2))
  )
  const duracionSeg = Math.round(ajustes.minutos * 60)
  const duracion = ajustes.minutos === 0
    ? 'sin límite'
    : (duracionSeg < 60 ? `${duracionSeg} s` : `${ajustes.minutos} min`)

  // Verificación final por si otra encuesta se abrió mientras se consultaba.
  if (hayEncuestaAbierta(jid)) return

  try {
    const enviado = await crearEncuesta(sock, msg, {
      objetivo: jid,
      umbral,
      duracionMin: ajustes.minutos,
      avisos: ajustes.avisos,
      tipo: 'desactivar',
      nombreObjetivo: 'el bot'
    })
    if (!enviado) return

    return sock.sendMessage(jid, {
      text: `🗳️ *Encuesta de desactivación abierta*\n\n` +
        `Se necesitan *${umbral} votos "Sí"* para desactivar el bot en este grupo.\n` +
        `Cierre automático: *${duracion}*.\n\n` +
        `_Mientras esta encuesta siga abierta no se puede iniciar otra._`
    }, { quoted: msg })
  } catch (err) {
    console.error('Error al crear la encuesta de desactivación:', err)
    return sock.sendMessage(jid, {
      text: '❌ No pude crear la encuesta de desactivación.'
    }, { quoted: msg })
  }
}
