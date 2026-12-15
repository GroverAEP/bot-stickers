import config from '../config.js'
import {
  listarVoces,
  seleccionarVoz,
  vozSeleccionada,
  entornoInstalado,
  configChangeVoice
} from '../utils/changevoice.js'

export const nombre = [
  'voces',
  'vozlist',
  'listavoces',
  'vozsel',
  'setvoz',
  'seleccionarvoz',
  'usarvoz',
  'vozmodelo',
  'vozactual'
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

function estadoEntorno() {
  return entornoInstalado()
    ? '✅ Entorno de changevoice instalado.'
    : '⚠️ Entorno no instalado. Ejecuta: `bash changevoice/setup.sh`'
}

function listaVoces(actual) {
  const voces = listarVoces()
  if (!voces.length) {
    return '❌ No hay modelos de voz en `changevoice/modelos`.'
  }
  return voces
    .map((v) => `${v.nombre === actual?.nombre ? '✅' : '▫️'} *${v.nombre}*`)
    .join('\n')
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const cfg = configChangeVoice()
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(p) ? texto.slice(p.length).trim() : texto
  const tokens = sinPrefijo.split(/\s+/).filter(Boolean)
  const argumento = (tokens[1] || '').toLowerCase()

  const actual = vozSeleccionada(jid)
  const voces = listarVoces()

  if (!argumento || ['lista', 'listar', 'ver', 'estado', 'actual'].includes(argumento)) {
    return sock.sendMessage(jid, {
      text: `🎤 *Voces de changevoice*\n\n` +
        `${listaVoces(actual)}\n\n` +
        `Voz actual: *${actual?.nombre || cfg.vozPorDefecto || 'miku'}*\n` +
        `${estadoEntorno()}\n\n` +
        `*Seleccionar una voz:*\n` +
        `• *${p}voces miku*\n` +
        `• *${p}vozsel <voz>*\n\n` +
        `_Por defecto se usa *miku*. Los modelos se leen de_ ` +
        '`changevoice/modelos/<voz>/`.'
    }, { quoted: msg })
  }

  if (argumento === 'default' || argumento === 'reiniciar') {
    const voz = seleccionarVoz(jid, 'miku')
    if (!voz) {
      return sock.sendMessage(jid, {
        text: '❌ El modelo de Miku no está instalado en `changevoice/modelos/miku`.'
      }, { quoted: msg })
    }
    return sock.sendMessage(jid, {
      text: `✅ Voz restablecida a *miku* (predeterminada).`
    }, { quoted: msg })
  }

  const voz = voces.find((v) => v.nombre === argumento)
  if (!voz) {
    return sock.sendMessage(jid, {
      text: `❌ La voz *${argumento}* no está instalada.\n\n` +
        `${listaVoces(actual)}\n\n` +
        `Añade un modelo RVC en \`changevoice/modelos/${argumento}/\` ` +
        `(archivos .pth y .index) o usa una de las voces disponibles.`
    }, { quoted: msg })
  }

  seleccionarVoz(jid, voz.nombre)
  return sock.sendMessage(jid, {
    text: `✅ Voz seleccionada: *${voz.nombre}*\n` +
      `_Se usará en ${p}cambiarvoz para este chat._`
  }, { quoted: msg })
}
