// .fishper — Ollama actúa como gestor de Fish Audio.
//
// El modelo local interpreta un pedido en lenguaje natural, limpia las
// etiquetas de emoción ([feliz], [triste], etc.) del texto que se dirá, decide
// voz/velocidad/idioma y sugiere los comandos equivalentes; después Fish Audio
// sintetiza la nota de voz. El prompt es fijo para este comando y no modifica
// el prompt global de `.ajustes ia_prompt`.
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  estadoServidor,
  generarTexto,
  obtenerConfigOllama
} from '../utils/ollama.js'
import {
  aOggOpus,
  buscarVoces,
  cargarConfig,
  obtenerModelo,
  sintetizar,
  vozDelChat
} from '../utils/fishaudio.js'
import { vozPorIndice } from '../utils/fish-selector.js'
import { listarVocesFavoritas } from '../utils/fish-voces.js'

export const nombre = ['fishper']

const MAX_PEDIDO = 800

// Modelo preferido de .fishper: es liviano (~400 MB), tiene buen soporte de JSON
// (formato 'json') y razonamiento en español.
const MODELO_FISHPER = 'qwen2.5:0.5b'

/** Prompt fijo de Ollama para .fishper (no usa el prompt global de ajustes). */
export function construirPromptFishper(prefijo = '.') {
  return (
    'Eres el gestor de Fish Audio del bot de WhatsApp Citeva. ' +
    'Recibes un pedido para decir un texto con voz y respondes SOLO con un objeto JSON válido, ' +
    'sin markdown ni explicaciones, con estas claves:\n' +
    '{"texto":"texto exacto que dirá Fish Audio, SIN etiquetas de emoción como [feliz], [triste], [enojado], [risa], [susurro] ni acotaciones","voz":"nombre o ID de voz pedido, o vacío","velocidad":1.0,"idioma":"código es/en/pt o vacío","ptt":true,"comandos":["comandos del bot equivalentes"],"explicacion":"frase corta"}\n' +
    'Reglas:\n' +
    '- "texto" debe contener solo lo que se dirá en voz alta, sin etiquetas entre corchetes.\n' +
    `- "velocidad" entre 0.5 y 2.0; usa 1.0 si no se pide.\n` +
    '- "ptt" es true salvo que pidan audio normal.\n' +
    '- Si el pedido ya es texto para decir, úsalo en "texto" sin agregar nada.\n' +
    `- En "comandos" sugiere solo comandos de Fish Audio del bot (por ejemplo "${prefijo}fish voz Miku", "${prefijo}fish Hola"); usa [] si no aplica.\n` +
    'Ejemplo:\n' +
    'Pedido: "[feliz] Di hola a todos con voz de Miku más lento"\n' +
    'Respuesta: {"texto":"Hola a todos","voz":"Miku","velocidad":0.85,"idioma":"","ptt":true,"comandos":["' + prefijo + 'fish voz Miku","' + prefijo + 'fish Hola a todos"],"explicacion":"Saludo con voz Miku a velocidad lenta."}'
  )
}

const AYUDA = `🐟 *Fishper* — Ollama como gestor de Fish Audio

Escribe un pedido en lenguaje natural; Ollama decide el texto limpio (sin etiquetas como [feliz]), la voz, la velocidad y los comandos equivalentes, y Fish Audio genera la nota de voz.

• .fishper <pedido>
• Responde a un texto con .fishper para usarlo como pedido.

Ejemplos:
• .fishper [feliz] Di hola a todos con voz de Miku más lento
• .fishper Lee esto como nota de voz: [susurro] buenas noches
• .fishper audio normal: Hola desde Citeva

_Usa .preguntar si quieres que Ollama responda una pregunta en vez de decir un texto._
_Prompt fijo del comando; no cambia el de .ajustes ia_prompt._`

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function textoCitado(msg = {}) {
  const m = msg.message ?? {}
  const ctx = (m.extendedTextMessage ?? m.imageMessage ?? m.videoMessage ?? m.documentMessage)?.contextInfo
  const q = ctx?.quotedMessage
  return q?.conversation
    || q?.extendedTextMessage?.text
    || q?.imageMessage?.caption
    || q?.videoMessage?.caption
    || q?.documentMessage?.caption
    || ''
}

function extraerPedido(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo)
    ? texto.slice(prefijo.length).trim()
    : texto
  const espacio = sinPrefijo.search(/\s/)
  const resto = espacio === -1 ? '' : sinPrefijo.slice(espacio).trim()
  return (resto || textoCitado(msg)).trim()
}

function recortar(texto = '', maximo = 240) {
  const limpio = String(texto).replace(/\s+/g, ' ').trim()
  if (limpio.length <= maximo) return limpio
  return `${limpio.slice(0, maximo - 1).trimEnd()}…`
}

/** Quita etiquetas de emoción entre corchetes y marcas de formato. */
export function limpiarTextoFish(texto = '') {
  return String(texto)
    .replace(/\[[^\]\n]{1,40}\]/g, ' ')
    .replace(/[*_~`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function extraerJson(texto = '') {
  const limpio = String(texto || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim()

  try {
    return JSON.parse(limpio)
  } catch {}

  const inicio = limpio.indexOf('{')
  const fin = limpio.lastIndexOf('}')
  if (inicio >= 0 && fin > inicio) {
    try {
      return JSON.parse(limpio.slice(inicio, fin + 1))
    } catch {}
  }

  // Respaldo: recuperar al menos el campo "texto" si el JSON quedó incompleto.
  const coincidencia = limpio.match(/"texto"\s*:\s*"((?:\\.|[^"\\])*)(?:"|$)/)
  if (coincidencia) {
    let valor = coincidencia[1]
    try {
      valor = JSON.parse(`"${valor}"`)
    } catch {
      valor = valor
        .replace(/\\n/g, ' ')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\')
    }
    return { texto: valor }
  }

  return null
}

function normalizarPtt(valor) {
  if (typeof valor === 'boolean') return valor
  const texto = String(valor ?? '').trim().toLowerCase()
  if (['false', 'no', '0', 'audio', 'normal'].includes(texto)) return false
  if (['true', 'si', 'sí', '1', 'nota', 'ptt', 'voz'].includes(texto)) return true
  return undefined
}

function normalizarVelocidad(valor) {
  const numero = Number(String(valor ?? '').replace(',', '.').replace(/[^\d.]/g, ''))
  if (!Number.isFinite(numero) || numero <= 0) return undefined
  return Math.min(2, Math.max(0.5, numero))
}

function normalizarIdioma(valor) {
  const raw = String(valor ?? '').trim().toLowerCase()
  if (!raw) return ''
  const alias = {
    español: 'es',
    espanol: 'es',
    spanish: 'es',
    inglés: 'en',
    ingles: 'en',
    english: 'en',
    portugués: 'pt',
    portugues: 'pt',
    portuguese: 'pt',
    francés: 'fr',
    frances: 'fr',
    french: 'fr',
    italiano: 'it',
    italian: 'it',
    japonés: 'ja',
    japones: 'ja',
    japanese: 'ja'
  }
  const base = alias[raw] || raw
  if (/^[a-z]{2}(?:-[a-z]{2})?$/i.test(base)) return base
  const codigo = base.split(/[-_ ]/)[0]
  if (alias[codigo]) return alias[codigo]
  return /^[a-z]{2}$/i.test(codigo) ? codigo : ''
}

function normalizarComandos(valor, prefijo) {
  const lista = Array.isArray(valor)
    ? valor
    : (typeof valor === 'string' && valor.trim() ? [valor] : [])
  const vistos = new Set()
  const resultado = []
  for (const item of lista) {
    let comando = String(item ?? '').replace(/[\r\n]+/g, ' ').trim().replace(/^`+|`+$/g, '')
    if (!comando) continue
    if (!comando.startsWith(prefijo)) {
      comando = `${prefijo}${comando.replace(/^\.+/, '').trim()}`
    }
    comando = recortar(comando, 100)
    if (!comando || vistos.has(comando)) continue
    vistos.add(comando)
    resultado.push(comando)
    if (resultado.length >= 5) break
  }
  return resultado
}

/**
 * Interpreta la respuesta JSON de Ollama. Devuelve un objeto normalizado o
 * null si no se pudo reconocer.
 */
export function interpretarSalidaFishper(raw = '', prefijo = '.') {
  const dato = extraerJson(raw)
  if (!dato || typeof dato !== 'object' || Array.isArray(dato)) return null

  const texto = limpiarTextoFish(typeof dato.texto === 'string' ? dato.texto : '')
  if (!texto) return null

  return {
    texto,
    voz: typeof dato.voz === 'string' ? dato.voz.trim().slice(0, 120) : '',
    velocidad: normalizarVelocidad(dato.velocidad),
    idioma: normalizarIdioma(dato.idioma),
    ptt: normalizarPtt(dato.ptt),
    comandos: normalizarComandos(dato.comandos, prefijo),
    explicacion: typeof dato.explicacion === 'string'
      ? recortar(dato.explicacion, 200)
      : ''
  }
}

function limpiarVozPedida(raw = '') {
  let voz = String(raw || '').trim().replace(/^["'`]+|["'`]+$/g, '')
  voz = voz.replace(/^(?:con\s+)?(?:la\s+)?(?:voz|voice)\s*(?:de|del)?\s*/i, '').trim()
  voz = voz.replace(/^["'`]+|["'`]+$/g, '')
  return recortar(voz, 120)
}

function nombreVoz(id = '') {
  if (!id) return ''
  const favorita = listarVocesFavoritas().find((v) => v.id === id)
  return favorita?.titulo || id
}

async function resolverVoz(chatId, pedidaRaw, cfg, actual) {
  const pedida = limpiarVozPedida(pedidaRaw)
  const etiquetaActual = actual ? nombreVoz(actual) : 'voz por defecto'
  if (!pedida) return { voz: actual, etiqueta: etiquetaActual, aviso: '' }

  const clave = pedida.toLowerCase()
  if (['reset', 'defecto', 'default', 'predeterminada', 'por defecto'].includes(clave)) {
    return {
      voz: cfg.voz,
      etiqueta: cfg.voz ? nombreVoz(cfg.voz) : 'voz por defecto',
      aviso: ''
    }
  }

  if (/^\d{1,2}$/.test(pedida)) {
    const voz = vozPorIndice(chatId, pedida)
    if (voz) return { voz: voz.id, etiqueta: voz.titulo, aviso: '' }
    return {
      voz: actual,
      etiqueta: etiquetaActual,
      aviso: `No hay una voz número ${pedida} en la última búsqueda; usé la voz actual.`
    }
  }

  if (/^[a-f0-9]{24,}$/i.test(pedida)) {
    try {
      const modelo = await obtenerModelo(pedida, cfg)
      if (modelo) {
        return { voz: modelo.id || pedida, etiqueta: modelo.titulo || pedida, aviso: '' }
      }
    } catch {}
    return {
      voz: actual,
      etiqueta: etiquetaActual,
      aviso: `No encontré la voz con ID ${pedida}; usé la voz actual.`
    }
  }

  try {
    const voces = await buscarVoces(pedida, { cfg, limite: 3 })
    if (voces[0]) return { voz: voces[0].id, etiqueta: voces[0].titulo, aviso: '' }
  } catch (e) {
    return {
      voz: actual,
      etiqueta: etiquetaActual,
      aviso: `No pude buscar la voz "${pedida}" (${e.message}); usé la voz actual.`
    }
  }

  return {
    voz: actual,
    etiqueta: etiquetaActual,
    aviso: `No encontré la voz "${pedida}"; usé la voz actual.`
  }
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const responder = (texto) => sock.sendMessage(jid, { text: texto }, { quoted: msg })

  const pedido = extraerPedido(msg, p)
  if (!pedido || /^(ayuda|help|menu|menú)$/i.test(pedido)) {
    return responder(AYUDA)
  }
  if (pedido.length > MAX_PEDIDO) {
    return responder(`❌ Pedido muy largo (${pedido.length}/${MAX_PEDIDO} caracteres). Resúmelo e intenta de nuevo.`)
  }

  const marca = await crearEstado(sock, jid, '🧠 Fishper: analizando el pedido con Ollama...', msg)

  try {
    const cfgOllama = obtenerConfigOllama()
    const estado = await estadoServidor({ timeoutMs: 2500 })
    if (!estado.disponible) {
      await marca.editar(
        `🔴 Ollama no responde en ${estado.url}.\n\n` +
        `• Inícialo con *${p}ollama iniciar*.\n` +
        `• Instala el modelo con *${p}ollama instalar ${cfgOllama.modelo}*.\n` +
        `• En Termux: \`pkg install ollama\``
      )
      return
    }
    // Usa el modelo preferido; si no está instalado, usa el primero disponible.
    const modeloFishper = estado.modelos.some((m) => m.nombre === MODELO_FISHPER)
      ? MODELO_FISHPER
      : (estado.modelos[0]?.nombre || MODELO_FISHPER)
    if (!estado.modelos.length) {
      await marca.editar(
        `⚠️ No hay modelos instalados en Ollama.\n\n` +
        `• Instala uno con *${p}ollama instalar qwen2.5:0.5b* (recomendado).\n` +
        `• O elige otro con *${p}ollama recomendar*.`
      )
      return
    }

    const salida = await generarTexto(
      [{ role: 'user', content: `Pedido: ${pedido}` }],
      {
        prompt: construirPromptFishper(p),
        modelo: modeloFishper,
        maxPalabras: 160,
        numPredict: 512,
        temperatura: 0.2,
        format: 'json'
      }
    )

    const decision = interpretarSalidaFishper(salida.texto, p)
    if (!decision) {
      await marca.editar(
        `⚠️ Ollama no devolvió una decisión válida para Fishper.\n\n` +
        `Intenta reformular el pedido o usa directamente *${p}fish <texto>*.\n` +
        `_Puedes probar con un modelo más capaz: ${p}ollama usar qwen2.5:1.5b_`
      )
      return
    }

    const cfg = await cargarConfig()
    let texto = limpiarTextoFish(decision.texto)
    if (!texto) {
      await marca.editar('⚠️ El texto quedó vacío después de quitar las etiquetas de emoción. Reformula el pedido.')
      return
    }

    const maxCaracteres = Math.max(10, Number(cfg.maxCaracteres) || 1000)
    const recortes = []
    if (texto.length > maxCaracteres) {
      texto = texto.slice(0, maxCaracteres).trimEnd()
      recortes.push(`_El texto se recortó a ${maxCaracteres} caracteres._`)
    }

    const velocidad = decision.velocidad ?? Math.min(2, Math.max(0.5, Number(cfg.velocidad) || 1))
    const idioma = decision.idioma || cfg.idioma || ''
    const ptt = decision.ptt ?? (cfg.ptt !== false)

    const actual = (await vozDelChat(jid)) ?? cfg.voz
    const { voz, etiqueta, aviso } = await resolverVoz(jid, decision.voz, cfg, actual)

    await marca.editar('🔊 Fishper: generando nota de voz con Fish Audio...')

    const cfgVoz = { ...cfg, velocidad, idioma, ptt }
    try {
      const mp3 = await sintetizar(texto, { voz, cfg: cfgVoz })

      try {
        const ogg = await aOggOpus(mp3)
        await sock.sendMessage(jid, {
          audio: ogg,
          mimetype: 'audio/ogg; codecs=opus',
          ptt
        }, { quoted: msg })
      } catch {
        await sock.sendMessage(jid, {
          audio: mp3,
          mimetype: 'audio/mpeg',
          ptt: false
        }, { quoted: msg })
      }

      const lineas = [
        `🐟 *Fishper*${decision.explicacion ? ` — ${decision.explicacion}` : ''}`,
        `• *Voz:* ${etiqueta || 'voz por defecto'}`,
        `• *Velocidad:* ${velocidad.toFixed(2)}x${idioma ? ` · *Idioma:* ${idioma}` : ''} · *Formato:* ${ptt ? 'nota de voz' : 'audio'}`
      ]
      if (decision.comandos.length) {
        lineas.push(`• *Comandos:* ${decision.comandos.map((c) => `\`${c}\``).join(' · ')}`)
      }
      lineas.push(`• *Texto:* ${recortar(texto, 280)}`)
      if (aviso) lineas.push(`⚠️ ${aviso}`)
      lineas.push(...recortes)
      await marca.editar(lineas.join('\n'))
    } catch (errFish) {
      console.error('Error de Fish Audio en .fishper:', errFish)
      const lineas = [
        `⚠️ No pude generar el audio: ${errFish.message}`,
        '',
        `• *Voz:* ${etiqueta || 'voz por defecto'}`,
        `• *Texto:* ${recortar(texto, 280)}`
      ]
      if (decision.comandos.length) {
        lineas.push(`• *Comandos:* ${decision.comandos.map((c) => `\`${c}\``).join(' · ')}`)
      }
      if (aviso) lineas.push(`⚠️ ${aviso}`)
      lineas.push(recortes.join('\n'))
      await marca.editar(lineas.filter(Boolean).join('\n'))
    }
  } catch (err) {
    console.error('Error en comando fishper:', err)
    await marca.editar(`❌ ${err?.message || 'No pude completar el pedido con Fishper.'}`)
  }
}
