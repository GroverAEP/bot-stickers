// .chat — Conversa con el modelo local de Ollama.
//
// Mantiene un historial corto por chat (en memoria) y usa el servidor de
// Ollama configurado con `.ollama`. Si el servidor no está corriendo, lo indica
// en lugar de fallar en silencio.
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  estadoServidor,
  generarTexto,
  obtenerConfigOllama
} from '../utils/ollama.js'

export const nombre = ['chat', 'asistente', 'charla']

const SYSTEM = 'Eres Citeva, un asistente útil, directo y honesto. ' +
  'Responde en español salvo que el usuario pida otro idioma. ' +
  'Si no sabes algo, dilo; no inventes datos. Sé breve cuando la pregunta sea simple.'

const MAX_HISTORIAL = 12
const MAX_TEXTO = 3200
const historiales = new Map()

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || ''
}

function textoCitado(msg = {}) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
  const q = ctx?.quotedMessage
  if (!q) return ''
  return q.conversation
    || q.extendedTextMessage?.text
    || q.imageMessage?.caption
    || q.videoMessage?.caption
    || ''
}

function argumentos(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  return sinPrefijo.split(/\s+/).filter(Boolean)
}

function ayuda(p) {
  return `💬 *${p}chat* — Conversa con Ollama\n\n` +
    `• *${p}chat <texto>* — Envía una pregunta o mensaje al modelo activo.\n` +
    `• *${p}chat nuevo* — Borra el historial de esta conversación.\n` +
    `• *${p}chat estado* — Muestra servidor y modelo activo.\n` +
    `• *${p}chat modelo* — Indica qué modelo estás usando.\n\n` +
    `_También puedes citar un texto con *${p}chat* para usarlo como pregunta._\n` +
    `_Administra el modelo con *${p}ollama* (iniciar, instalar, usar)._`
}

function historialDe(jid) {
  if (!historiales.has(jid)) historiales.set(jid, [])
  return historiales.get(jid)
}

function recordar(jid, usuario, asistente) {
  const lista = historialDe(jid)
  lista.push({ role: 'user', content: usuario })
  lista.push({ role: 'assistant', content: asistente })
  while (lista.length > MAX_HISTORIAL) lista.shift()
}

function dividirTexto(texto = '') {
  const limpio = String(texto).trim()
  if (!limpio) return ['(sin respuesta)']
  if (limpio.length <= MAX_TEXTO) return [limpio]

  const partes = []
  let resto = limpio
  while (resto.length > MAX_TEXTO) {
    let corte = resto.lastIndexOf('\n', MAX_TEXTO)
    if (corte < MAX_TEXTO * 0.6) corte = resto.lastIndexOf(' ', MAX_TEXTO)
    if (corte < MAX_TEXTO * 0.6) corte = MAX_TEXTO
    partes.push(resto.slice(0, corte).trim())
    resto = resto.slice(corte).trim()
  }
  if (resto) partes.push(resto)
  return partes
}

function estadoTexto(estado) {
  const cfg = obtenerConfigOllama()
  const servidor = estado.disponible ? `🟢 ${estado.url}` : `🔴 ${estado.url}`
  const modelo = estado.modeloInstalado
    ? `✅ ${estado.modelo}`
    : `⚠️ ${estado.modelo} (no instalado)`
  return `💬 *Estado de .chat*\n\n` +
    `• *Servidor:* ${servidor}\n` +
    `• *Modelo:* ${modelo}\n` +
    `• *Historial:* ${historiales.size ? 'activo en esta conversación' : 'vacío'}\n\n` +
    (estado.disponible && estado.modeloInstalado
      ? `_Escribe *${config.prefijo}chat <texto>* para empezar._`
      : `_Usa *${config.prefijo}ollama iniciar* e instala el modelo con *${config.prefijo}ollama instalar ${cfg.modelo}*._`)
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const args = argumentos(msg, p)
  const sub = (args[1] || '').toLowerCase()
  const pregunta = args.slice(1).join(' ').trim()

  let estadoMensaje = null
  const progreso = async (texto) => {
    if (!estadoMensaje) estadoMensaje = await crearEstado(sock, jid, texto, msg)
    else await estadoMensaje.editar(texto)
  }

  if (['ayuda', 'help', 'menu', 'menú'].includes(sub)) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  if (['nuevo', 'reset', 'limpiar', 'borrar'].includes(sub)) {
    historiales.delete(jid)
    return sock.sendMessage(jid, {
      text: '🧹 Historial de conversación borrado.'
    }, { quoted: msg })
  }

  if (['estado', 'status', 'info'].includes(sub)) {
    return sock.sendMessage(jid, {
      text: estadoTexto(await estadoServidor())
    }, { quoted: msg })
  }

  if (['modelo', 'modelos', 'llm'].includes(sub)) {
    const cfg = obtenerConfigOllama()
    return sock.sendMessage(jid, {
      text: `🧠 Modelo activo: *${cfg.modelo}*\nServidor: ${cfg.url}`
    }, { quoted: msg })
  }

  const citado = textoCitado(msg)
  const mensaje = pregunta || (citado ? citado.trim() : '')

  if (!mensaje) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  try {
    const estado = await estadoServidor({ timeoutMs: 2000 })
    if (!estado.disponible) {
      return sock.sendMessage(jid, {
        text: `🔴 Ollama no responde en *${estado.url}*.\n\n` +
          `• Inícialo con *${p}ollama iniciar*.\n` +
          `• Si usas otro equipo: *${p}ollama servidor <url>*.\n` +
          `• En Termux: \`pkg install ollama\``
      }, { quoted: msg })
    }

    if (!estado.modeloInstalado) {
      return sock.sendMessage(jid, {
        text: `⚠️ El modelo *${estado.modelo}* no está instalado.\n\n` +
          `• *${p}ollama instalar ${estado.modelo}*\n` +
          `• O elige otro con *${p}ollama usar <modelo>*.\n` +
          `• Mira opciones para Termux con *${p}ollama recomendar*.`
      }, { quoted: msg })
    }

    await progreso(`⏳ Pensando con *${estado.modelo}*...`)

    const historial = historialDe(jid)
    const salida = await generarTexto([
      { role: 'system', content: SYSTEM },
      ...historial,
      { role: 'user', content: mensaje }
    ], { numPredict: 512 })

    const respuesta = salida.texto || '(sin respuesta)'
    recordar(jid, mensaje, respuesta)

    const partes = dividirTexto(respuesta)
    await progreso(partes[0])
    for (let i = 1; i < partes.length; i++) {
      await sock.sendMessage(jid, { text: partes[i] }, { quoted: msg })
    }
  } catch (err) {
    console.error('Error en comando chat:', err)
    return progreso(`❌ ${err?.message || 'No pude obtener respuesta del modelo.'}`)
  }
}
