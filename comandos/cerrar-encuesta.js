import config from '../config.js'
import { normalizarJid } from '../utils/acceso.js'
import { cerrarEncuesta, estadoEncuesta, hayEncuestaAbierta } from '../utils/encuestas.js'

export const nombre = ['cerrar', 'cerrar_encuesta', 'close_poll', 'cancelar_encuesta', 'cancelar_votacion']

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

  if (!jid?.endsWith('@g.us')) {
    return sock.sendMessage(jid, {
      text: `El comando *${p}cerrar* solo funciona en grupos.`
    }, { quoted: msg })
  }

  if (!hayEncuestaAbierta(jid)) {
    return sock.sendMessage(jid, {
      text: 'ℹ️ No hay ninguna encuesta abierta en este grupo.'
    }, { quoted: msg })
  }

  const estado = estadoEncuesta(jid)

  let meta
  try {
    meta = await sock.groupMetadata(jid)
  } catch (err) {
    console.error('Error al leer el grupo:', err)
    return sock.sendMessage(jid, { text: '❌ No pude leer la información del grupo.' }, { quoted: msg })
  }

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
      text: '❌ Solo el propietario o un administrador del grupo puede cerrar la encuesta.'
    }, { quoted: msg })
  }

  const cerrado = cerrarEncuesta(jid)
  if (!cerrado) {
    return sock.sendMessage(jid, {
      text: 'ℹ️ No hay ninguna encuesta abierta en este grupo.'
    }, { quoted: msg })
  }

  const numero = cerrado.objetivo.split('@')[0]
  const nombreObjetivo = cerrado.nombre || numero
  const tipoTexto = cerrado.tipo === 'acceso'
    ? 'dar acceso'
    : cerrado.tipo === 'revision'
      ? 'aceptar'
      : 'expulsar'

  return sock.sendMessage(jid, {
    text: `🛑 Encuesta cerrada manualmente.\n\n` +
      `Era para *${tipoTexto}* a *${nombreObjetivo}*.\n` +
      `Votos "Sí" acumulados: *${cerrado.votosSi}/${cerrado.umbral}*.\n` +
      `_No se realizó ninguna acción._`,
    mentions: [cerrado.objetivo]
  }, { quoted: msg })
}
