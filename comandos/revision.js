import config from '../config.js'
import { normalizarJid } from '../utils/acceso.js'
import { obtenerAjustes } from '../utils/ajustes.js'
import { crearEncuesta, hayEncuestaAbierta } from '../utils/encuestas.js'
import { nombreDeParticipante } from '../utils/nombres.js'

export const nombre = ['revision', 'revisar', 'solicitud']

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

// La lista de solicitudes puede traer el JID en distintas propiedades según
// la versión de WhatsApp/Baileys.
function jidDeSolicitud(item = {}) {
  const candidato = item.jid || item.id || item.pn || item.lid || item.user
  if (!candidato) return ''
  return String(candidato).includes('@') ? normalizarJid(candidato) : `${candidato}@s.whatsapp.net`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  if (hayEncuestaAbierta(jid)) return

  if (!jid?.endsWith('@g.us')) {
    return sock.sendMessage(jid, {
      text: `El comando *${p}revision* solo funciona en grupos.`
    }, { quoted: msg })
  }

  const ajustes = obtenerAjustes(jid)
  const umbral = ajustes.votos
  const minutos = ajustes.revisionMinutos ?? 5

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

  let solicitudes
  try {
    const lista = await sock.groupRequestParticipantsList(jid)
    solicitudes = (Array.isArray(lista) ? lista : [])
      .map(jidDeSolicitud)
      .filter(Boolean)
  } catch (err) {
    console.error('Error al leer las solicitudes pendientes:', err)
    return sock.sendMessage(jid, {
      text: '❌ No pude leer las solicitudes pendientes del grupo. ¿Sigo siendo administrador?'
    }, { quoted: msg })
  }

  if (!solicitudes.length) {
    return sock.sendMessage(jid, {
      text: '📭 No hay solicitudes pendientes para unirse al grupo.'
    }, { quoted: msg })
  }

  if (hayEncuestaAbierta(jid)) return

  const objetivo = solicitudes[Math.floor(Math.random() * solicitudes.length)]
  const nombreObjetivo = nombreDeParticipante(meta, objetivo)

  try {
    const enviado = await crearEncuesta(sock, msg, {
      objetivo,
      umbral,
      duracionMin: minutos,
      avisos: ajustes.avisos,
      tipo: 'revision',
      nombreObjetivo
    })
    if (!enviado) return

    return sock.sendMessage(jid, {
      text: `🗳️ *Encuesta de revisión abierta*\n\n` +
        `Solicitud elegida al azar: *${nombreObjetivo}*\n` +
        `Se necesitan *${umbral} votos "Sí"* para aceptar a este usuario en el grupo.\n` +
        `Cierre automático: *${minutos} min*.\n\n` +
        `_Mientras esta encuesta siga abierta no se puede iniciar otra._`,
      mentions: [objetivo]
    }, { quoted: msg })
  } catch (err) {
    console.error('Error al crear la encuesta de revisión:', err)
    return sock.sendMessage(jid, {
      text: '❌ No pude crear la encuesta de revisión.'
    }, { quoted: msg })
  }
}
