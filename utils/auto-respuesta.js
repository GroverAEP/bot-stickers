// Respuestas automáticas a menciones y citas del bot.
//
// El propietario activa el modo por chat con `.auto`. Cuando está activo, el
// bot contesta únicamente si lo mencionan con @ o si citan uno de sus mensajes.
// La respuesta sale del modelo local de Ollama y, opcionalmente, se convierte
// en nota de voz con Fish Audio.
import fs from 'node:fs'
import path from 'node:path'
import { crearEstado } from './estado.js'
import {
  estadoServidor,
  generarTexto,
  obtenerConfigOllama
} from './ollama.js'
import {
  aOggOpus,
  cargarConfig as cargarConfigFish,
  sintetizar,
  vozDelChat
} from './fishaudio.js'

const RUTA = path.resolve('data', 'auto-respuesta.json')
const MODOS = new Set(['texto', 'voz'])
const MAX_RESPUESTA = 900
const enCurso = new Set()

const SISTEMA = 'Eres Citeva, un asistente directo, útil y honesto. ' +
  'Respondes en español salvo que el usuario pida otro idioma. ' +
  'Si no sabes algo, dilo; no inventes datos. ' +
  'Tus respuestas se leen en voz alta: no uses markdown, listas, enlaces ni emojis. ' +
  'Sé breve: entre una y cuatro frases, máximo 700 caracteres.'

let cache = null

function cargar() {
  if (cache) return cache
  try {
    const datos = JSON.parse(fs.readFileSync(RUTA, 'utf8'))
    cache = datos && typeof datos === 'object' ? datos : {}
  } catch {
    cache = {}
  }
  return cache
}

function guardar() {
  fs.mkdirSync(path.dirname(RUTA), { recursive: true })
  const temporal = `${RUTA}.tmp`
  fs.writeFileSync(temporal, JSON.stringify(cache ?? {}, null, 2) + '\n')
  fs.renameSync(temporal, RUTA)
}

function normalizarModo(modo) {
  const limpio = String(modo || '').toLowerCase().trim()
  return MODOS.has(limpio) ? limpio : null
}

export function obtenerAuto(jid = '') {
  const valor = cargar()[jid]
  return {
    activo: valor?.activo === true,
    modo: normalizarModo(valor?.modo) || 'voz'
  }
}

export function activarAuto(jid, modo = 'voz') {
  const elegido = normalizarModo(modo) || 'voz'
  const datos = cargar()
  datos[jid] = { activo: true, modo: elegido, activadoEn: Date.now() }
  cache = datos
  guardar()
  return obtenerAuto(jid)
}

export function desactivarAuto(jid) {
  const datos = cargar()
  if (datos[jid]) {
    delete datos[jid]
    cache = datos
    guardar()
  }
  return obtenerAuto(jid)
}

export function cambiarModoAuto(jid, modo) {
  const elegido = normalizarModo(modo)
  if (!elegido) return null
  const datos = cargar()
  const actual = datos[jid] || {}
  datos[jid] = { ...actual, activo: true, modo: elegido }
  cache = datos
  guardar()
  return obtenerAuto(jid)
}

function soloNumero(jid = '') {
  return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
}

function identidadesBot(sock) {
  const me = sock?.authState?.creds?.me || {}
  return new Set(
    [me.id, me.lid, sock?.user?.id, sock?.user?.lid]
      .map(soloNumero)
      .filter(Boolean)
  )
}

export function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function contextoDe(msg = {}) {
  const m = msg.message || {}
  return m.extendedTextMessage?.contextInfo
    || m.imageMessage?.contextInfo
    || m.videoMessage?.contextInfo
    || m.documentMessage?.contextInfo
    || m.audioMessage?.contextInfo
    || null
}

export function textoCitado(msg = {}) {
  const citado = contextoDe(msg)?.quotedMessage
  if (!citado) return ''
  return citado.conversation
    || citado.extendedTextMessage?.text
    || citado.imageMessage?.caption
    || citado.videoMessage?.caption
    || citado.documentMessage?.caption
    || ''
}

/** true si el mensaje menciona al bot con @ o cita un mensaje suyo. */
export function esMencionOCita(sock, msg = {}) {
  const ctx = contextoDe(msg)
  const bot = identidadesBot(sock)
  if (!bot.size) return false

  const mencionados = [
    ...(ctx?.mentionedJid || []),
    ...(msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [])
  ]
  if (mencionados.some((jid) => bot.has(soloNumero(jid)))) return true

  const autorCitado = ctx?.participant || ctx?.participantAlt
  if (autorCitado && bot.has(soloNumero(autorCitado))) return true

  // Algunos clientes envían la mención solo como texto "@número".
  const texto = textoDe(msg)
  for (const numero of bot) {
    if (texto.includes(`@${numero}`)) return true
  }

  return false
}

function limpiarTexto(texto = '', sock = null) {
  let limpio = String(texto || '')
  for (const numero of identidadesBot(sock)) {
    limpio = limpio.replaceAll(`@${numero}`, ' ')
  }
  return limpio.replace(/\s+/g, ' ').trim()
}

function construirPregunta(texto, citado) {
  const nuevo = String(texto || '').trim()
  const anterior = String(citado || '').trim()

  if (nuevo && anterior) {
    return `El usuario cita este mensaje anterior: "${anterior}"\n\n` +
      `Su mensaje nuevo es: "${nuevo}"\n\n` +
      'Responde al mensaje nuevo usando el citado como contexto.'
  }
  if (nuevo) return nuevo
  if (anterior) {
    return `El usuario citó este mensaje: "${anterior}"\n\n` +
      'Responde de forma breve y natural, como si continuaras la conversación.'
  }
  return 'El usuario te mencionó sin escribir nada. Salúdalo brevemente y pregunta en qué puedes ayudar.'
}

function recortar(texto = '') {
  const limpio = String(texto).trim()
  return limpio.length > MAX_RESPUESTA
    ? `${limpio.slice(0, MAX_RESPUESTA).trimEnd()}…`
    : limpio
}

async function responderConVoz(sock, jid, texto, msg) {
  const cfgFish = await cargarConfigFish()
  const voz = (await vozDelChat(jid)) ?? cfgFish.voz
  const maximo = Math.max(10, Number(cfgFish.maxCaracteres) || 1000)
  const paraVoz = texto.length > maximo ? texto.slice(0, maximo) : texto
  const mp3 = await sintetizar(paraVoz, { voz, cfg: cfgFish })
  const ogg = await aOggOpus(mp3)
  await sock.sendMessage(jid, {
    audio: ogg,
    mimetype: 'audio/ogg; codecs=opus',
    ptt: cfgFish.ptt !== false
  }, { quoted: msg })
}

/**
 * Procesa una mención/cita si la respuesta automática está activa en el chat.
 * Devuelve true si el mensaje fue atendido.
 */
export async function procesarAutoRespuesta(sock, msg, opciones = {}) {
  if (!msg?.key?.remoteJid || msg.key.fromMe) return false

  const jid = msg.key.remoteJid
  const ajustes = obtenerAuto(jid)
  if (!ajustes.activo) return false
  if (!esMencionOCita(sock, msg)) return false

  const texto = limpiarTexto(textoDe(msg), sock)
  const citado = limpiarTexto(textoCitado(msg), sock)
  if (!texto && !citado) return false

  // Evita dos respuestas simultáneas al mismo chat.
  if (enCurso.has(jid)) return false
  enCurso.add(jid)

  const marca = await crearEstado(sock, jid, '⏳ Pensando...', msg)
  try {
    const estado = await estadoServidor({ timeoutMs: 2500 })
    if (!estado.disponible) {
      const cfg = obtenerConfigOllama()
      await marca.editar(
        `🔴 Ollama no responde en ${estado.url}. ` +
        `Inícialo con *${opciones.prefijo || '.'}ollama iniciar* e instala *${cfg.modelo}*.`
      )
      return true
    }
    if (!estado.modeloInstalado) {
      await marca.editar(
        `⚠️ El modelo *${estado.modelo}* no está instalado. ` +
        `Instálalo con *${opciones.prefijo || '.'}ollama instalar ${estado.modelo}*.`
      )
      return true
    }

    const salida = await generarTexto([
      { role: 'system', content: SISTEMA },
      { role: 'user', content: construirPregunta(texto, citado) }
    ], { numPredict: 380, temperatura: 0.5 })

    const respuesta = recortar(salida.texto)
    if (!respuesta) throw new Error('El modelo devolvió una respuesta vacía.')

    if (ajustes.modo === 'texto') {
      await marca.editar(respuesta)
      return true
    }

    await marca.editar('🔊 Generando nota de voz...')
    try {
      await responderConVoz(sock, jid, respuesta, msg)
      await marca.eliminar()
    } catch (errFish) {
      console.error('Error de Fish Audio en respuesta automática:', errFish)
      await marca.editar(`⚠️ No pude generar el audio: ${errFish.message}\n\n${respuesta}`)
    }
  } catch (err) {
    console.error('Error en respuesta automática:', err)
    await marca.editar(`❌ ${err?.message || 'No pude generar la respuesta automática.'}`)
  } finally {
    enCurso.delete(jid)
  }

  return true
}
