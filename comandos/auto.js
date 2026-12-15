// .auto — Activa respuestas automáticas a menciones y citas del bot.
//
// Solo el propietario puede cambiar la configuración. El estado es por chat:
// activar en un grupo no afecta a los demás chats.
import config from '../config.js'
import { obtenerConfigOllama } from '../utils/ollama.js'
import {
  activarAuto,
  cambiarModoAuto,
  cambiarVozAuto,
  desactivarAuto,
  historialAuto,
  limpiarHistorialAuto,
  obtenerAuto,
  perfilesVozAuto,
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
    `• *${p}auto on voz miku* — Activa la voz con un perfil concreto.\n` +
    `• *${p}auto modo texto|voz* — Cambia el formato sin desactivarlo.\n` +
    `• *${p}auto voz [perfil|fish|fish:<id>|reset]* — Elige la voz.\n` +
    `• *${p}auto historial* — Muestra el historial de la conversación.\n` +
    `• *${p}auto historial borrar* — Borra el historial de este chat.\n` +
    `• *${p}auto off* — Desactiva las respuestas automáticas.\n\n` +
    `_Voces locales: ${perfilesVozAuto().join(', ') || 'ninguna'}._\n` +
    `_Sin voz elegida se usa Fish Audio (la voz de ${p}fish voz)._`
}

function esPerfilLocal(voz = '') {
  return perfilesVozAuto().includes(String(voz).toLowerCase())
}

/** Texto corto que describe la voz configurada. */
function descripcionVoz(auto) {
  const voz = String(auto?.voz || '').trim()
  if (!voz) return '🔊 Fish Audio (voz de este chat)'
  const perfil = voz.toLowerCase()
  if (esPerfilLocal(perfil)) return `🎤 ${perfil} (voz local)`
  if (perfil === 'fish') return '🔊 Fish Audio (voz de este chat)'
  if (perfil.startsWith('fish:')) return `🔊 Fish Audio (${voz.slice(5)})`
  return `🔊 Fish Audio (${voz})`
}

function estadoTexto(p, jid) {
  const auto = obtenerAuto(jid)
  if (!auto.activo) {
    return `🤖 *Respuestas automáticas: desactivadas*\n\n` +
      `Actívalas con *${p}auto on* (voz) o *${p}auto on texto*.\n` +
      `_Solo el propietario puede cambiar esta configuración._`
  }
  return `🤖 *Respuestas automáticas: activas*\n\n` +
    `• *Formato:* ${auto.modo === 'voz' ? '🔊 nota de voz' : '💬 texto'}\n` +
    `• *Voz:* ${descripcionVoz(auto)}\n` +
    `• *Se activa cuando:* mencionan al bot con @ o citan un mensaje suyo.\n` +
    `• *Modelo:* ${obtenerConfigOllama().modelo}\n` +
    `• *Historial:* ${historialAuto(jid).length} mensajes guardados.\n\n` +
    `• Cambia el formato con *${p}auto modo texto|voz*.\n` +
    `• Cambia la voz con *${p}auto voz <perfil>*.\n` +
    `• Desactívalas con *${p}auto off*.`
}

function ayudaVoz(p, auto) {
  const perfiles = perfilesVozAuto()
  return `🎙️ *Voz del modo automático*\n\n` +
    `• *Actual:* ${descripcionVoz(auto)}\n` +
    `• *Perfiles locales:* ${perfiles.join(', ') || 'ninguno'}\n\n` +
    `*Uso:*\n` +
    `• *${p}auto voz miku* — usa el perfil local Miku.\n` +
    `• *${p}auto voz fish* — usa Fish Audio (voz de ${p}fish voz).\n` +
    `• *${p}auto voz fish:<id>* — usa una voz concreta de Fish Audio.\n` +
    `• *${p}auto voz <id>* — igual que *fish:<id>*.\n` +
    `• *${p}auto voz reset* — vuelve a Fish Audio por defecto.`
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
    // Formatos: on · on texto · on voz · on voz miku · on miku
    const esFormato = ['texto', 'voz'].includes(opcion)
    const modo = esFormato ? opcion : 'voz'
    const voz = args[3] || (opcion && !esFormato ? args[2] : '')

    if (voz && !esPerfilLocal(voz) && !/^fish(:|$)/i.test(voz)) {
      // Se acepta también un id directo de Fish Audio.
      if (!/^[a-z0-9_-]{8,}$/i.test(voz)) {
        return sock.sendMessage(jid, {
          text: `❌ Voz desconocida: *${voz}*.\n` +
            `Perfiles locales: ${perfilesVozAuto().join(', ') || 'ninguno'}.\n` +
            `También puedes usar *fish*, *fish:<id>* o un id de Fish Audio.`
        }, { quoted: msg })
      }
    }

    const auto = activarAuto(jid, modo, voz || undefined)
    return sock.sendMessage(jid, {
      text: `✅ Respuestas automáticas activadas en este chat.\n\n` +
        `• *Formato:* ${auto.modo === 'voz' ? '🔊 nota de voz' : '💬 texto'}\n` +
        (auto.modo === 'voz' ? `• *Voz:* ${descripcionVoz(auto)}\n` : '') +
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
    const formato = args[2]?.toLowerCase()
    if (!formato || !['texto', 'voz'].includes(formato)) {
      return sock.sendMessage(jid, {
        text: `Usa *${p}auto modo texto* o *${p}auto modo voz*.`
      }, { quoted: msg })
    }
    const auto = cambiarModoAuto(jid, formato)
    return sock.sendMessage(jid, {
      text: `✅ Formato cambiado a *${auto.modo === 'voz' ? 'nota de voz' : 'texto'}* para este chat.`
    }, { quoted: msg })
  }

  if (['voz', 'voice', 'perfil'].includes(sub)) {
    const valor = args.slice(2).join(' ').trim()
    const autoActual = obtenerAuto(jid)

    if (!valor) {
      return sock.sendMessage(jid, { text: ayudaVoz(p, autoActual) }, { quoted: msg })
    }

    const limpio = valor.toLowerCase()
    if (['reset', 'default', 'off', 'quitar', 'ninguna'].includes(limpio)) {
      const auto = cambiarVozAuto(jid, '')
      return sock.sendMessage(jid, {
        text: `✅ Voz restablecida.\n\n• *Actual:* ${descripcionVoz(auto)}`
      }, { quoted: msg })
    }

    if (!esPerfilLocal(limpio) && !/^fish(:|$)/i.test(limpio) && !/^[a-z0-9_-]{8,}$/i.test(limpio)) {
      return sock.sendMessage(jid, {
        text: `❌ Voz desconocida: *${valor}*.\n` +
          `Perfiles locales: ${perfilesVozAuto().join(', ') || 'ninguno'}.\n` +
          `Usa *${p}auto voz fish* para Fish Audio o *${p}auto voz fish:<id>*.`
      }, { quoted: msg })
    }

    const auto = cambiarVozAuto(jid, valor)
    return sock.sendMessage(jid, {
      text: `✅ Voz cambiada.\n\n• *Actual:* ${descripcionVoz(auto)}\n` +
        `_Se aplicará en las próximas respuestas automáticas de este chat._`
    }, { quoted: msg })
  }

  if (['historial', 'history', 'contexto'].includes(sub)) {
    const accion = (args[2] || '').toLowerCase()
    if (['borrar', 'limpiar', 'reset', 'clear'].includes(accion)) {
      limpiarHistorialAuto(jid)
      return sock.sendMessage(jid, {
        text: '🧹 Historial de la conversación borrado para este chat.'
      }, { quoted: msg })
    }

    const lista = historialAuto(jid)
    if (!lista.length) {
      return sock.sendMessage(jid, {
        text: `📭 No hay historial guardado en este chat.\n` +
          `_Se irá creando con las respuestas automáticas._`
      }, { quoted: msg })
    }

    const lineas = lista.slice(-8).map((m) => {
      const quien = m.role === 'assistant' ? '🤖' : '👤'
      const texto = String(m.content || '').replace(/\s+/g, ' ').slice(0, 120)
      return `${quien} ${texto}`
    })
    return sock.sendMessage(jid, {
      text: `🧠 *Historial de este chat* (${lista.length} mensajes)\n\n` +
        `${lineas.join('\n')}\n\n` +
        `_Bórralo con *${p}auto historial borrar*._`
    }, { quoted: msg })
  }

  return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
}
