import config from '../config.js'
import { normalizarJid } from '../utils/acceso.js'
import { obtenerAjustes } from '../utils/ajustes.js'
import { crearEncuesta, hayEncuestaAbierta } from '../utils/encuestas.js'
import { nombreDeParticipante } from '../utils/nombres.js'

export const nombre = ['autorizar', 'grant', 'votar_add']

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

function identidades(participante = {}) {
  return [participante.id, participante.lid, participante.phoneNumber]
    .map(normalizarJid)
    .filter(Boolean)
}

function identidadesBot(sock) {
  const me = sock.authState?.creds?.me || {}
  return new Set(
    [me.id, me.lid, sock.user?.id, sock.user?.lid]
      .map(normalizarJid)
      .filter(Boolean)
  )
}

function buscarParticipante(meta, jids) {
  const objetivo = new Set(jids.map(normalizarJid).filter(Boolean))
  return meta.participants.find((p) => identidades(p).some((id) => objetivo.has(id)))
}

function soloNumero(jid = '') {
  return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  if (hayEncuestaAbierta(jid)) return

  if (!jid?.endsWith('@g.us')) {
    return sock.sendMessage(jid, {
      text: `El comando *${p}autorizar* solo funciona en grupos.`
    }, { quoted: msg })
  }

  const ajustes = obtenerAjustes(jid)
  const umbral = ajustes.votos
  const minutos = ajustes.accesoMinutos ?? 60
  const duracion = minutos === 0 ? 'sin límite' : `${minutos} min`

  let meta
  try {
    meta = await sock.groupMetadata(jid)
  } catch (err) {
    console.error('Error al leer el grupo:', err)
    return sock.sendMessage(jid, { text: '❌ No pude leer la información del grupo.' }, { quoted: msg })
  }

  // Permisos: propietario o administrador del grupo.
  const remitente = buscarParticipante(meta, [
    msg.key.participant,
    msg.key.participantAlt,
    msg.key.remoteJid,
    msg.key.remoteJidAlt
  ])
  const esPropietario = msg.key.fromMe
    || (config.propietario && soloNumero(config.propietario) === soloNumero(msg.key.participant || msg.key.remoteJid))

  if (!esPropietario && !esAdmin(remitente)) {
    return sock.sendMessage(jid, {
      text: '❌ Solo el propietario o un administrador del grupo puede iniciar esta votación.'
    }, { quoted: msg })
  }

  const mencion = normalizarJid(usuarioMencionado(msg))
  if (!mencion) {
    return sock.sendMessage(jid, {
      text: `Menciona o responde al usuario a autorizar.\nEjemplo: *${p}autorizar @usuario*`
    }, { quoted: msg })
  }

  const participante = buscarParticipante(meta, [mencion])
  if (!participante) {
    return sock.sendMessage(jid, { text: '❌ Ese usuario no está en el grupo.' }, { quoted: msg })
  }

  const objetivo = normalizarJid(participante.id || mencion)
  const nombreObjetivo = nombreDeParticipante(meta, objetivo)

  if (hayEncuestaAbierta(jid)) return

  try {
    const enviado = await crearEncuesta(sock, msg, {
      objetivo,
      umbral,
      duracionMin: minutos,
      avisos: ajustes.avisos,
      tipo: 'acceso',
      nombreObjetivo
    })
    if (!enviado) return

    return sock.sendMessage(jid, {
      text: `🗳️ *Encuesta de acceso abierta*\n\n` +
        `Objetivo: *${nombreObjetivo}*\n` +
        `Se necesitan *${umbral} votos "Sí"* para darle acceso a los comandos del bot.\n` +
        `Cierre automático: *${duracion}*.\n\n` +
        `_Mientras esta encuesta siga abierta no se puede iniciar otra._`,
      mentions: [objetivo]
    }, { quoted: msg })
  } catch (err) {
    console.error('Error al crear la encuesta de acceso:', err)
    return sock.sendMessage(jid, {
      text: '❌ No pude crear la encuesta de acceso.'
    }, { quoted: msg })
  }
}
