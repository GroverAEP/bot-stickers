import config from '../config.js'
import { normalizarJid } from '../utils/acceso.js'
import { obtenerAjustes } from '../utils/ajustes.js'
import { crearEncuesta, hayEncuestaAbierta } from '../utils/encuestas.js'
import { nombreDeParticipante } from '../utils/nombres.js'

export const nombre = ['kick', 'expulsar', 'ban']

function contextoDe(message = {}) {
  return message.extendedTextMessage?.contextInfo
    || message.imageMessage?.contextInfo
    || message.videoMessage?.contextInfo
    || message.documentMessage?.contextInfo
}

function usuarioMencionado(msg) {
  const ctx = contextoDe(msg.message)
  return ctx?.mentionedJid?.[0] || ctx?.participant || ''
}

function esAdmin(participante) {
  return participante?.admin === 'admin'
    || participante?.admin === 'superadmin'
    || participante?.isAdmin === true
    || participante?.isSuperAdmin === true
}

// Un participante puede venir identificado por LID, JID (PN) o ambos.
function identidadesDe(participante = {}) {
  return [participante.id, participante.lid, participante.phoneNumber]
    .map(normalizarJid)
    .filter(Boolean)
}

// Identidades del propio bot (id y LID), para reconocerlo aunque el grupo
// use direccionamiento por LID.
function identidadesBot(sock) {
  const me = sock.authState?.creds?.me || {}
  return new Set(
    [me.id, me.lid, sock.user?.id, sock.user?.lid]
      .map(normalizarJid)
      .filter(Boolean)
  )
}

function buscarParticipante(meta, jids) {
  const objetivo = new Set(jids)
  return meta.participants.find((p) => identidadesDe(p).some((id) => objetivo.has(id)))
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  // Si ya hay una encuesta abierta en el grupo, se ignora sin responder.
  if (hayEncuestaAbierta(jid)) return

  if (!jid?.endsWith('@g.us')) {
    return sock.sendMessage(jid, {
      text: `El comando *${p}kick* solo funciona en grupos.`
    }, { quoted: msg })
  }

  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption || ''
  const sub = texto.slice(p.length).trim().split(/\s+/)[1]?.toLowerCase() || ''

  const ajustes = obtenerAjustes(jid)
  let umbral = ajustes.votos
  const duracionSeg = Math.round(ajustes.minutos * 60)
  const duracion = ajustes.minutos === 0
    ? 'sin límite'
    : (duracionSeg < 60 ? `${duracionSeg} s` : `${ajustes.minutos} min`)

  let meta
  try {
    meta = await sock.groupMetadata(jid)
  } catch (err) {
    console.error('Error al leer el grupo:', err)
    return sock.sendMessage(jid, { text: '❌ No pude leer la información del grupo.' }, { quoted: msg })
  }

  const idsBot = identidadesBot(sock)
  const bot = buscarParticipante(meta, idsBot)
  const admins = meta.participants.filter(esAdmin)

  // Si el grupo tiene menos miembros que los votos configurados, se usa el
  // 50% del tamaño del grupo (mínimo 1 voto).
  umbral = Math.max(1, Math.min(umbral, Math.floor(meta.participants.length / 2)))

  // Diagnóstico: permite verificar si el bot es admin y con qué identidad.
  if (['info', 'estado', 'status', 'ver'].includes(sub)) {
    const lineas = admins.slice(0, 20).map((a) => {
      const numero = (a.phoneNumber || a.id || '').split('@')[0]
      return `• @${numero} (${a.admin})`
    }).join('\n') || '_sin administradores detectados_'

    return sock.sendMessage(jid, {
      text: `ℹ️ *Diagnóstico del grupo*\n\n` +
        `Modo de direccionamiento: *${meta.addressingMode || 'desconocido'}*\n` +
        `Identidad del bot: ${[...idsBot].map((x) => `\`${x}\``).join(', ') || '_no detectada_'}\n` +
        `¿Bot encontrado?: ${bot ? '✅ Sí' : '❌ No'}\n` +
        `¿Bot es admin?: ${esAdmin(bot) ? '✅ Sí' : '❌ No'}\n` +
        `Participantes: *${meta.participants.length}*\n\n` +
        `*Ajustes:* votos *${umbral}*, cierre *${duracion}*, avisos *${ajustes.avisos ? 'Sí' : 'No'}*\n` +
        `Usa *${p}ajustes* para cambiarlos.\n\n` +
        `*Administradores:*\n${lineas}`,
      mentions: admins.map((a) => a.id).filter(Boolean)
    }, { quoted: msg })
  }

  if (!bot) {
    return sock.sendMessage(jid, {
      text: `❌ No pude reconocer mi cuenta entre los participantes del grupo.\n` +
        `Esto puede pasar en grupos con direccionamiento LID. Usa *${p}kick info* para ver el diagnóstico.`
    }, { quoted: msg })
  }

  if (!esAdmin(bot)) {
    return sock.sendMessage(jid, {
      text: '❌ Necesito ser *administrador* del grupo para iniciar una votación de expulsión.'
    }, { quoted: msg })
  }

  const mencion = normalizarJid(usuarioMencionado(msg))
  if (!mencion) {
    return sock.sendMessage(jid, {
      text: `Menciona o responde al usuario a expulsar.\nEjemplo: *${p}kick @usuario*`
    }, { quoted: msg })
  }

  const participante = buscarParticipante(meta, [mencion])
  if (!participante) {
    return sock.sendMessage(jid, { text: '❌ Ese usuario no está en el grupo.' }, { quoted: msg })
  }

  const objetivo = normalizarJid(participante.id || mencion)
  const nombreObjetivo = nombreDeParticipante(meta, objetivo)

  if (identidadesDe(participante).some((id) => idsBot.has(id))) {
    return sock.sendMessage(jid, { text: '❌ No puedo expulsarme a mí mismo.' }, { quoted: msg })
  }

  if (esAdmin(participante)) {
    return sock.sendMessage(jid, {
      text: '❌ No puedo iniciar una votación para expulsar a un administrador.'
    }, { quoted: msg })
  }

  // Verificación final por si otra encuesta se abrió mientras se consultaba.
  if (hayEncuestaAbierta(jid)) return

  try {
    const enviado = await crearEncuesta(sock, msg, {
      objetivo,
      umbral,
      duracionMin: ajustes.minutos,
      avisos: ajustes.avisos,
      nombreObjetivo
    })
    if (!enviado) return

    return sock.sendMessage(jid, {
      text: `🗳️ *Encuesta de expulsión abierta*\n\n` +
        `Objetivo: *${nombreObjetivo}*\n` +
        `Se necesitan *${umbral} votos "Sí"* para eliminarlo del grupo.\n` +
        `Cierre automático: *${duracion}*.\n\n` +
        `_Mientras esta encuesta siga abierta no se puede iniciar otra._`,
      mentions: [objetivo]
    }, { quoted: msg })
  } catch (err) {
    console.error('Error al crear la encuesta de expulsión:', err)
    return sock.sendMessage(jid, {
      text: '❌ No pude crear la encuesta de expulsión.'
    }, { quoted: msg })
  }
}
