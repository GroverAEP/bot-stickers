import config from '../config.js'
import { normalizarJid } from '../utils/acceso.js'
import {
  guardarAjustes,
  obtenerAjustes,
  restablecerAjustes
} from '../utils/ajustes.js'

export const nombre = ['ajustes', 'config']

function textoDe(msg) {
  return msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || msg.message?.documentMessage?.caption
    || ''
}

function soloNumero(jid = '') {
  return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
}

function esPropietario(msg) {
  if (msg.key?.fromMe) return true
  const numero = soloNumero(config.propietario)
  if (!numero) return false
  return soloNumero(msg.key?.participant || msg.key?.remoteJid) === numero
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
  return meta.participants.find((p) => identidades(p).some((id) => objetivo.has(id)))
}

function ayuda(ajustes, alcance, prefijo) {
  const minutos = ajustes.minutos === 0 ? 'sin límite' : `${ajustes.minutos} min`
  return `⚙️ *Ajustes de .kick* — ${alcance}\n\n` +
    `• Votos "Sí" necesarios: *${ajustes.votos}*\n` +
    `• Cierre automático: *${minutos}*\n` +
    `• Avisos de progreso: *${ajustes.avisos ? 'Sí' : 'No'}*\n\n` +
    `*Comandos:*\n` +
    `• ${prefijo}ajustes votos <1-100>\n` +
    `• ${prefijo}ajustes minutos <0-1440>\n` +
    `• ${prefijo}ajustes avisos <si|no>\n` +
    `• ${prefijo}ajustes reset\n\n` +
    `_0 minutos = la encuesta no se cierra automáticamente._`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const enGrupo = jid?.endsWith('@g.us')
  const alcance = enGrupo ? 'este grupo' : 'global (todos los grupos)'

  // Permisos: propietario, o administrador del grupo.
  if (!esPropietario(msg)) {
    if (!enGrupo) {
      return sock.sendMessage(jid, {
        text: '❌ Solo el propietario del bot puede cambiar los ajustes globales.'
      }, { quoted: msg })
    }

    let meta
    try {
      meta = await sock.groupMetadata(jid)
    } catch (err) {
      console.error('Error al leer el grupo para ajustes:', err)
      return sock.sendMessage(jid, { text: '❌ No pude leer la información del grupo.' }, { quoted: msg })
    }

    const remitente = buscarParticipante(meta, [
      msg.key.participant,
      msg.key.participantAlt,
      msg.key.remoteJid,
      msg.key.remoteJidAlt
    ])

    if (!esAdmin(remitente)) {
      return sock.sendMessage(jid, {
        text: '❌ Solo el propietario o un administrador del grupo puede cambiar los ajustes.'
      }, { quoted: msg })
    }
  }

  const partes = textoDe(msg).slice(p.length).trim().split(/\s+/)
  const sub = (partes[1] || '').toLowerCase()
  const valor = partes.slice(2).join(' ').trim()
  const opciones = { global: !enGrupo }

  if (!sub || ['ayuda', 'help', 'ver'].includes(sub)) {
    return sock.sendMessage(jid, {
      text: ayuda(obtenerAjustes(jid), alcance, p)
    }, { quoted: msg })
  }

  if (['reset', 'restablecer', 'default', 'defecto'].includes(sub)) {
    const ajustes = restablecerAjustes(jid, opciones)
    return sock.sendMessage(jid, {
      text: `✅ ${enGrupo
        ? 'Ajustes propios de este grupo eliminados; se usarán los globales.'
        : 'Ajustes globales restablecidos a los valores por defecto.'}\n\n` +
        ayuda(ajustes, alcance, p)
    }, { quoted: msg })
  }

  if (['votos', 'voto', 'umbral'].includes(sub)) {
    const numero = /^\d+$/.test(valor) ? Number(valor) : NaN
    if (!Number.isInteger(numero) || numero < 1 || numero > 100) {
      return sock.sendMessage(jid, {
        text: `❌ Indica un número entero entre *1* y *100*.\nEjemplo: *${p}ajustes votos 20*`
      }, { quoted: msg })
    }

    const ajustes = guardarAjustes(jid, { votos: numero }, opciones)
    return sock.sendMessage(jid, {
      text: `✅ Votos "Sí" necesarios: *${ajustes.votos}* (${alcance}).`
    }, { quoted: msg })
  }

  if (['minutos', 'tiempo', 'duracion', 'duración', 'segundos'].includes(sub)) {
    const match = valor.match(/^(\d+(?:\.\d+)?)(s|m|min)?$/i)
    if (!match) {
      return sock.sendMessage(jid, {
        text: `❌ Formato inválido. Usa minutos o segundos.\n` +
          `Ejemplos: *${p}ajustes minutos 30*, *${p}ajustes minutos 15s*, *${p}ajustes minutos 0* (sin límite)`
      }, { quoted: msg })
    }

    let numero = Number(match[1])
    const unidad = (match[2] || 'm').toLowerCase()
    if (unidad === 's') numero = numero / 60

    if (!Number.isFinite(numero) || numero < 0 || numero > 1440) {
      return sock.sendMessage(jid, {
        text: `❌ El tiempo debe estar entre *0* y *1440 minutos* (o *15* y *86400* segundos).\n` +
          `Ejemplo: *${p}ajustes minutos 15s* (mínimo 15 segundos)`
      }, { quoted: msg })
    }

    if (numero > 0 && numero < 0.25) {
      return sock.sendMessage(jid, {
        text: `❌ El mínimo es *15 segundos* (0.25 minutos).\n` +
          `Ejemplo: *${p}ajustes minutos 15s*`
      }, { quoted: msg })
    }

    const ajustes = guardarAjustes(jid, { minutos: numero }, opciones)
    const segundos = Math.round(ajustes.minutos * 60)
    const texto = ajustes.minutos === 0
      ? 'sin límite'
      : (segundos < 60 ? `${segundos} s` : `${ajustes.minutos} min`)
    return sock.sendMessage(jid, {
      text: `✅ Cierre automático: *${texto}* (${alcance}).`
    }, { quoted: msg })
  }

  if (['avisos', 'aviso', 'progreso'].includes(sub)) {
    const normalizado = valor.toLowerCase()
    const activar = ['si', 'sí', 'on', 'true', '1', 'activar', 'activado'].includes(normalizado)
    const desactivar = ['no', 'off', 'false', '0', 'desactivar', 'desactivado'].includes(normalizado)

    if (!activar && !desactivar) {
      return sock.sendMessage(jid, {
        text: `❌ Indica *si* o *no*.\nEjemplo: *${p}ajustes avisos si*`
      }, { quoted: msg })
    }

    const ajustes = guardarAjustes(jid, { avisos: activar }, opciones)
    return sock.sendMessage(jid, {
      text: `✅ Avisos de progreso: *${ajustes.avisos ? 'Sí' : 'No'}* (${alcance}).`
    }, { quoted: msg })
  }

  return sock.sendMessage(jid, {
    text: `❌ Opción desconocida: *${sub}*\n\n` +
      ayuda(obtenerAjustes(jid), alcance, p)
  }, { quoted: msg })
}
