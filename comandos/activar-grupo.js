// .activargrupo — Reactiva el bot en un grupo desactivado por votación.
//
// Solo el propietario o un administrador del grupo pueden usarlo. Es uno de
// los pocos comandos que se atienden cuando el grupo está desactivado.
import config from '../config.js'
import {
  abrirAccesoGrupo,
  grupoConAccesoAbierto,
  normalizarJid
} from '../utils/acceso.js'
import { activarGrupo, estaDesactivado } from '../utils/grupos-desactivados.js'

export const nombre = [
  'activargrupo',
  'activargp',
  'reactivar',
  'encendergrupo',
  'grupoon'
]

function soloNumero(jid = '') {
  return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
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

function buscarParticipante(meta, jids) {
  const objetivo = new Set(jids.map(normalizarJid).filter(Boolean))
  return (meta?.participants || [])
    .find((p) => identidades(p).some((id) => objetivo.has(id)))
}

function ayuda(p) {
  return `🔌 *Activar el bot en el grupo*\n\n` +
    `Reactiva el bot y abre su uso a todos los miembros del grupo.\n` +
    `_Uso: ${p}activargrupo_\n\n` +
    `Solo el propietario o un administrador del grupo pueden usarlo.`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  if (!jid?.endsWith('@g.us')) {
    return sock.sendMessage(jid, {
      text: `El comando *${p}activargrupo* solo funciona en grupos.`
    }, { quoted: msg })
  }

  const estabaDesactivado = estaDesactivado(jid)

  const esPropietario = msg.key.fromMe
    || (config.propietario && soloNumero(config.propietario) === soloNumero(msg.key.participant || msg.key.remoteJid))

  let permitido = esPropietario
  if (!permitido) {
    try {
      const meta = await sock.groupMetadata(jid)
      const remitente = buscarParticipante(meta, [
        msg.key.participant,
        msg.key.participantAlt,
        msg.key.remoteJid,
        msg.key.remoteJidAlt
      ])
      permitido = esAdmin(remitente)
    } catch (err) {
      console.error('Error al leer el grupo para activar:', err)
      return sock.sendMessage(jid, {
        text: '❌ No pude leer la información del grupo.'
      }, { quoted: msg })
    }
  }

  if (!permitido) {
    return sock.sendMessage(jid, {
      text: `❌ Solo el propietario o un administrador pueden reactivar el bot en este grupo.`
    }, { quoted: msg })
  }

  const reactivado = estabaDesactivado ? activarGrupo(jid) : false
  const abiertoAhora = abrirAccesoGrupo(jid)
  const yaAbierto = !abiertoAhora && grupoConAccesoAbierto(jid)

  if (reactivado || abiertoAhora) {
    return sock.sendMessage(jid, {
      text: `✅ El bot quedó *activado* en este grupo.\n\n` +
        `Todos los miembros de este grupo pueden usar los comandos ` +
        `(el acceso es solo para este grupo).`
    }, { quoted: msg })
  }

  if (yaAbierto) {
    return sock.sendMessage(jid, {
      text: `ℹ️ El bot ya está activo y el acceso ya está abierto ` +
        `para todos los miembros de este grupo.`
    }, { quoted: msg })
  }

  return sock.sendMessage(jid, {
    text: `ℹ️ El bot ya está activo en este grupo.`
  }, { quoted: msg })
}
