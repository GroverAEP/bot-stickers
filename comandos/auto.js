// .auto — Activa respuestas automáticas a menciones y citas del bot.
//
// Solo el propietario puede cambiar la configuración. El estado es por chat:
// activar en un grupo no afecta a los demás chats.
import config from '../config.js'
import { obtenerConfigOllama } from '../utils/ollama.js'
import {
  activarAuto,
  cambiarModoAuto,
  desactivarAuto,
  obtenerAuto,
  textoDe
} from '../utils/auto-respuesta.js'

export const nombre = ['auto', 'autorespuesta', 'automencion', 'mencion', 'autochat']

function soloNumero(jid = '') {
  return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
}

function esPropietario(msg) {
  if (msg.key?.fromMe) return true
  const numero = soloNumero(config.propietario)
  if (!numero) return false
  return soloNumero(msg.key?.participant || msg.key?.remoteJid) === numero
}

function argumentos(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  return sinPrefijo.split(/\s+/).filter(Boolean)
}

function ayuda(p) {
  return `🤖 *${p}auto* — Respuestas automáticas\n\n` +
    `Cuando está activo, el bot responde si lo mencionan con @ o si citan un mensaje suyo.\n\n` +
    `• *${p}auto* — Muestra el estado de este chat.\n` +
    `• *${p}auto on* — Activa respuestas en audio (voz).\n` +
    `• *${p}auto on texto* — Activa respuestas en texto.\n` +
    `• *${p}auto on voz* — Activa respuestas en nota de voz.\n` +
    `• *${p}auto modo texto|voz* — Cambia el formato sin desactivarlo.\n` +
    `• *${p}auto off* — Desactiva las respuestas automáticas.\n\n` +
    `_Solo el propietario puede activarlo o desactivarlo._\n` +
    `_La configuración se guarda por chat._`
}

function estadoTexto(p, jid) {
  const auto = obtenerAuto(jid)
  if (!auto.activo) {
    return `🤖 *Respuestas automáticas: desactivadas*\n\n` +
      `Actívalas con *${p}auto on* (voz) o *${p}auto on texto*.\n` +
      `_Solo el propietario puede cambiar esta configuración._`
  }
  return `🤖 *Respuestas automáticas: activas*\n\n` +
    `• *Formato:* ${auto.modo === 'voz' ? '🔊 nota de voz (Fish Audio)' : '💬 texto'}\n` +
    `• *Se activa cuando:* mencionan al bot con @ o citan un mensaje suyo.\n` +
    `• *Modelo:* ${obtenerConfigOllama().modelo}\n\n` +
    `• Cambia el formato con *${p}auto modo texto|voz*.\n` +
    `• Desactívalas con *${p}auto off*.`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const args = argumentos(msg, p)
  const sub = (args[1] || '').toLowerCase()
  const opcion = (args[2] || '').toLowerCase()

  if (!sub || ['estado', 'status', 'info'].includes(sub)) {
    return sock.sendMessage(jid, { text: estadoTexto(p, jid) }, { quoted: msg })
  }

  if (['ayuda', 'help', 'menu', 'menú'].includes(sub)) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  if (!esPropietario(msg)) {
    return sock.sendMessage(jid, {
      text: '❌ Solo el propietario del bot puede activar o desactivar las respuestas automáticas.'
    }, { quoted: msg })
  }

  if (['on', 'activar', 'encender', 'enable'].includes(sub)) {
    if (opcion && !['texto', 'voz'].includes(opcion)) {
      return sock.sendMessage(jid, {
        text: `❌ Formato inválido. Usa *${p}auto on texto* o *${p}auto on voz*.`
      }, { quoted: msg })
    }
    const auto = activarAuto(jid, opcion || 'voz')
    return sock.sendMessage(jid, {
      text: `✅ Respuestas automáticas activadas en este chat.\n\n` +
        `• *Formato:* ${auto.modo === 'voz' ? '🔊 nota de voz' : '💬 texto'}\n` +
        `• *Disparador:* mención con @ o cita de un mensaje del bot.\n\n` +
        `_Desactívalas con *${p}auto off*._`
    }, { quoted: msg })
  }

  if (['off', 'desactivar', 'apagar', 'disable'].includes(sub)) {
    desactivarAuto(jid)
    return sock.sendMessage(jid, {
      text: '🛑 Respuestas automáticas desactivadas en este chat.'
    }, { quoted: msg })
  }

  if (['modo', 'formato'].includes(sub)) {
    if (!opcion || !['texto', 'voz'].includes(opcion)) {
      return sock.sendMessage(jid, {
        text: `Usa *${p}auto modo texto* o *${p}auto modo voz*.`
      }, { quoted: msg })
    }
    const auto = cambiarModoAuto(jid, opcion)
    return sock.sendMessage(jid, {
      text: `✅ Formato cambiado a *${auto.modo === 'voz' ? 'nota de voz' : 'texto'}* para este chat.`
    }, { quoted: msg })
  }

  return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
}
