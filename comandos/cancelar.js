// .cancelar — detiene las ejecuciones de comandos activas.
//
// Es un comando "inmediato": no entra en la cola, para poder cancelar justo
// el comando pesado que está ocupando la CPU. Cancela las ejecuciones del
// chat actual; el propietario puede usar `.cancelar todo` para detener todas.
import config from '../config.js'
import { abortarEjecuciones, estadoCola } from '../utils/cola.js'

export const nombre = ['cancelar', 'cancel', 'cancelarcomando', 'detener', 'parar', 'abortar', 'stop']

// Se ejecuta sin pasar por la cola.
export const inmediata = true

const soloNumero = (jid = '') => String(jid).split('@')[0].split(':')[0]

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function argumentoDe(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  return (sinPrefijo.split(/\s+/).filter(Boolean)[1] || '').toLowerCase()
}

function esPropietario(msg) {
  if (msg.key?.fromMe) return true
  const propio = soloNumero(config.propietario || '')
  if (!propio) return false
  const remitente = msg.key?.participant || msg.key?.remoteJid || ''
  return soloNumero(remitente) === propio
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const arg = argumentoDe(msg, p)
  const quiereTodo = ['todo', 'todos', 'all', 'global'].includes(arg)

  if (quiereTodo && !esPropietario(msg)) {
    return sock.sendMessage(jid, {
      text: `⚠️ Solo el propietario puede cancelar *todas* las ejecuciones.\n` +
        `Usa *${p}cancelar* para detener las de este chat.`
    }, { quoted: msg })
  }

  const { canceladas, activas, pendientes } = abortarEjecuciones({
    jid,
    todo: quiereTodo
  })

  if (!canceladas) {
    const estado = estadoCola()
    return sock.sendMessage(jid, {
      text: `ℹ️ No hay ejecuciones activas${quiereTodo ? '' : ' en este chat'}.\n` +
        `_En cola: ${estado.pendientes} · Activas: ${estado.activas}._`
    }, { quoted: msg })
  }

  return sock.sendMessage(jid, {
    text: `🛑 *Ejecución cancelada*\n` +
      `• Detenidas: ${canceladas}\n` +
      `• Quedan activas: ${activas}\n` +
      `• En cola: ${pendientes}\n\n` +
      `_Los procesos de audio/video se detienen de inmediato._`
  }, { quoted: msg })
}
