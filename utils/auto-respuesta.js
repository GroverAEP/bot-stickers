// Respuestas automáticas a menciones y citas del bot.
//
// El propietario activa el modo por chat con `.auto`. Cuando está activo, el
// bot contesta únicamente si lo mencionan con @ o si citan uno de sus mensajes.
// La respuesta sale del modelo local de Ollama (con historial por chat) y,
// opcionalmente, se convierte en nota de voz con Fish Audio o con un perfil
// local (Miku, Teto).
// No genera mensajes de progreso: envía directamente la respuesta final (texto
// o nota de voz) o, en caso de error, un único mensaje final.
import fs from 'node:fs'
import path from 'node:path'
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
import { obtenerConfigIA, sintetizarVozVLD } from './ia-audio.js'

const RUTA = path.resolve('data', 'auto-respuesta.json')
const RUTA_HISTORIAL = path.resolve('data', 'auto-historial.json')
const MODOS = new Set(['texto', 'voz'])
const MAX_RESPUESTA = 900
const MAX_HISTORIAL = 8
const MAX_CHARS_HISTORIAL = 2400
const enCurso = new Set()

// Prompt propio del modo automático: evita saludos y muletillas repetidas y
// obliga a usar el historial para responder con contexto.
const PROMPT_AUTO =
  'Eres un participante más de este chat de WhatsApp. Responde en español, ' +
  'de forma breve (1 a 3 frases), natural y directa, usando el historial de ' +
  'la conversación para mantener el hilo. No saludes, no te presentes y no ' +
  'repitas muletillas como "Hola, ¿cómo estás?" en cada respuesta: saluda solo ' +
  'si el usuario te saluda o inicia la conversación. No repitas la pregunta ' +
  'del usuario ni frases ya dichas. Si no sabes algo, dilo con claridad. ' +
  'Evita emojis excesivos.'

let cache = null
let cacheHistorial = null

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

/** Perfiles de voz locales disponibles (miku, teto…). */
export function perfilesVozAuto() {
  return Object.keys(obtenerConfigIA().vld || {})
}

function limpiarVoz(voz) {
  const valor = String(voz || '').trim()
  return valor || ''
}

export function obtenerAuto(jid = '') {
  const valor = cargar()[jid]
  return {
    activo: valor?.activo === true,
    modo: normalizarModo(valor?.modo) || 'voz',
    voz: limpiarVoz(valor?.voz)
  }
}

export function activarAuto(jid, modo = 'voz', voz) {
  const elegido = normalizarModo(modo) || 'voz'
  const datos = cargar()
  datos[jid] = {
    activo: true,
    modo: elegido,
    ...(voz !== undefined && { voz: limpiarVoz(voz) }),
    activadoEn: Date.now()
  }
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

export function cambiarModoAuto(jid, modo, voz) {
  const elegido = normalizarModo(modo)
  if (!elegido) return null
  const datos = cargar()
  const actual = datos[jid] || {}
  datos[jid] = {
    ...actual,
    activo: true,
    modo: elegido,
    ...(voz !== undefined && { voz: limpiarVoz(voz) })
  }
  cache = datos
  guardar()
  return obtenerAuto(jid)
}

/** Cambia solo la voz del modo automático (perfil local o voz de Fish Audio). */
export function cambiarVozAuto(jid, voz) {
  const datos = cargar()
  const actual = datos[jid] || {}
  datos[jid] = { ...actual, activo: true, voz: limpiarVoz(voz) }
  cache = datos
  guardar()
  return obtenerAuto(jid)
}

// ── Historial de conversación por chat ───────────────────────────────────────
function cargarHistorial() {
  if (cacheHistorial) return cacheHistorial
  try {
    const datos = JSON.parse(fs.readFileSync(RUTA_HISTORIAL, 'utf8'))
    cacheHistorial = datos && typeof datos === 'object' ? datos : {}
  } catch {
    cacheHistorial = {}
  }
  return cacheHistorial
}

function guardarHistorial() {
  fs.mkdirSync(path.dirname(RUTA_HISTORIAL), { recursive: true })
  const temporal = `${RUTA_HISTORIAL}.tmp`
  fs.writeFileSync(temporal, JSON.stringify(cacheHistorial ?? {}, null, 2) + '\n')
  fs.renameSync(temporal, RUTA_HISTORIAL)
}

function normalizarEntradaHistorial(texto = '') {
  return String(texto).replace(/\s+/g, ' ').trim().slice(0, 400)
}

export function historialAuto(jid = '') {
  const lista = cargarHistorial()[jid]
  return Array.isArray(lista) ? lista : []
}

function agregarHistorial(jid, usuario, asistente) {
  const datos = cargarHistorial()
  const lista = Array.isArray(datos[jid]) ? datos[jid] : []
  lista.push(
    { role: 'user', content: normalizarEntradaHistorial(usuario) },
    { role: 'assistant', content: normalizarEntradaHistorial(asistente) }
  )

  let recortada = lista.slice(-MAX_HISTORIAL)
  while (
    recortada.length > 2 &&
    recortada.reduce((total, m) => total + m.content.length, 0) > MAX_CHARS_HISTORIAL
  ) {
    recortada.shift()
  }

  datos[jid] = recortada
  cacheHistorial = datos
  guardarHistorial()
}

/** Borra el historial de un chat. */
export function limpiarHistorialAuto(jid = '') {
  const datos = cargarHistorial()
  if (datos[jid]) {
    delete datos[jid]
    cacheHistorial = datos
    guardarHistorial()
  }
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

// Quita un saludo inicial cuando el usuario no saludó, para evitar respuestas
// repetitivas del tipo "Hola, ¿cómo estás?" en cada mensaje.
const SALUDO_INICIAL =
  /^(?:¡?\s*(?:hola|buenas(?:\s+(?:tardes|noches|días))?|buenos\s+días|hey|qué\s+tal)\b[^.!?\n]{0,40}[.!?…]?\s*)+/i

function quitarSaludoRepetido(respuesta = '', entrada = '') {
  const usuarioSaluda =
    /(^|\s)(hola|buenas|buenos\s+días|hey|qué\s+tal)(\s|$|[,.!?])/i.test(entrada)
  if (usuarioSaluda) return respuesta
  const limpio = String(respuesta).replace(SALUDO_INICIAL, '').trim()
  return limpio.length >= 10 ? limpio : respuesta
}

async function responderConVoz(sock, jid, texto, msg, ajustes = {}) {
  const cfgFish = await cargarConfigFish()
  const cfgIA = obtenerConfigIA()
  const perfiles = cfgIA.vld || {}
  const vozConfig = String(ajustes.voz || '').trim()
  const perfil = vozConfig.toLowerCase()

  // Perfil local (miku, teto…): TTS de Hugging Face + transformación de tono.
  if (perfil && perfiles[perfil]) {
    const maximo = Math.max(10, Number(cfgIA.ttsMaxCaracteres) || 600)
    const paraVoz = texto.length > maximo ? texto.slice(0, maximo) : texto
    const { ogg } = await sintetizarVozVLD(paraVoz, perfil)
    await sock.sendMessage(jid, {
      audio: ogg,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: cfgIA.ttsPtt !== false
    }, { quoted: msg })
    return
  }

  // Fish Audio: 'fish' usa la voz del chat (.fish voz) o la de config.
  let voz
  if (perfil.startsWith('fish:')) voz = vozConfig.slice(5).trim()
  else if (vozConfig && perfil !== 'fish') voz = vozConfig
  else voz = (await vozDelChat(jid)) ?? cfgFish.voz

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

  // Sin mensajes de progreso: se envía directamente el texto final o la nota
  // de voz. Solo puede haber la respuesta del modelo (o el error final).
  try {
    const estado = await estadoServidor({ timeoutMs: 2500 })
    if (!estado.disponible) {
      await sock.sendMessage(jid, {
        text: `🔴 Ollama no responde en ${estado.url}. ` +
          `Inícialo con *${opciones.prefijo || '.'}ollama iniciar* e instala *${obtenerConfigOllama().modelo}*.`
      }, { quoted: msg })
      return true
    }
    if (!estado.modeloInstalado) {
      await sock.sendMessage(jid, {
        text: `⚠️ El modelo *${estado.modelo}* no está instalado. ` +
          `Instálalo con *${opciones.prefijo || '.'}ollama instalar ${estado.modelo}*.`
      }, { quoted: msg })
      return true
    }

    const pregunta = construirPregunta(texto, citado)
    const salida = await generarTexto(
      [...historialAuto(jid), { role: 'user', content: pregunta }],
      {
        prompt: PROMPT_AUTO,
        temperatura: 0.7,
        maxPalabras: Math.max(40, Math.min(80, obtenerConfigOllama().maxPalabras || 40))
      }
    )

    let respuesta = recortar(salida.texto)
    if (!respuesta) throw new Error('El modelo devolvió una respuesta vacía.')
    respuesta = quitarSaludoRepetido(respuesta, texto || citado)

    // Guarda el turno para que las próximas respuestas tengan contexto.
    agregarHistorial(jid, texto || `Contexto citado: ${citado}`, respuesta)

    if (ajustes.modo === 'texto') {
      await sock.sendMessage(jid, { text: respuesta }, { quoted: msg })
      return true
    }

    try {
      await responderConVoz(sock, jid, respuesta, msg, ajustes)
      return true
    } catch (errVoz) {
      console.error('Error al generar la voz de respuesta automática:', errVoz)
      await sock.sendMessage(jid, {
        text: `⚠️ No pude generar el audio: ${errVoz.message}\n\n${respuesta}`
      }, { quoted: msg })
      return true
    }
  } catch (err) {
    console.error('Error en respuesta automática:', err)
    try {
      await sock.sendMessage(jid, {
        text: `❌ ${err?.message || 'No pude generar la respuesta automática.'}`
      }, { quoted: msg })
    } catch {}
  } finally {
    enCurso.delete(jid)
  }

  return true
}
