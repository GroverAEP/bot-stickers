// .preguntar — Pregunta a Ollama y responde con una nota de voz de Fish Audio.
//
// Combina los dos motores del bot: el modelo local redacta la respuesta y Fish
// Audio la convierte en audio. Si Fish no está configurado o falla, la respuesta
// se envía como texto para no perder la contestación.
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  estadoServidor,
  generarTexto,
  obtenerConfigOllama
} from '../utils/ollama.js'
import {
  aOggOpus,
  cargarConfig as cargarConfigFish,
  sintetizar,
  vozDelChat
} from '../utils/fishaudio.js'
import { textoCitado, textoDe } from '../utils/auto-respuesta.js'

export const nombre = ['preguntar', 'vozia', 'audioia', 'respuestavoz', 'pensar']

const SISTEMA = 'Eres Citeva, un asistente directo, útil y honesto. ' +
  'Respondes en español salvo que el usuario pida otro idioma. ' +
  'Si no sabes algo, dilo; no inventes datos. ' +
  'Tus respuestas se convierten a voz: no uses markdown, listas, enlaces ni emojis. ' +
  'Sé claro y breve, entre una y cuatro frases, máximo 700 caracteres.'

const MAX_RESPUESTA = 900

function ayuda(p) {
  return `🗣️ *${p}preguntar* — Pregunta y recibe una respuesta en audio\n\n` +
    `El modelo local de Ollama piensa la respuesta y Fish Audio la convierte en nota de voz.\n\n` +
    `• *${p}preguntar ¿Por qué el cielo es azul?*\n` +
    `• Responde a un texto con *${p}preguntar* para usar ese texto como pregunta.\n\n` +
    `_Alias: ${p}vozia, ${p}audioia, ${p}respuestavoz, ${p}pensar_\n` +
    `_Si Fish Audio no está disponible, la respuesta llega como texto._\n` +
    `_Configura el modelo con *${p}ollama* y la voz con *${p}fish voz*._`
}

function extraerPregunta(msg, prefijo) {
  const texto = textoDe(msg).trim()
  if (!texto.startsWith(prefijo)) return ''
  const sinPrefijo = texto.slice(prefijo.length).trim()
  const espacio = sinPrefijo.search(/\s/)
  return espacio === -1 ? '' : sinPrefijo.slice(espacio).trim()
}

function recortar(texto = '') {
  const limpio = String(texto).trim()
  return limpio.length > MAX_RESPUESTA
    ? `${limpio.slice(0, MAX_RESPUESTA).trimEnd()}…`
    : limpio
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const pregunta = (extraerPregunta(msg, p) || textoCitado(msg)).trim()

  if (!pregunta) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const marca = await crearEstado(sock, jid, '⏳ Pensando la respuesta...', msg)
  let respuesta = ''

  try {
    const estado = await estadoServidor({ timeoutMs: 2500 })
    if (!estado.disponible) {
      const cfg = obtenerConfigOllama()
      await marca.editar(
        `🔴 Ollama no responde en ${estado.url}.\n\n` +
        `• Inícialo con *${p}ollama iniciar*.\n` +
        `• Instala el modelo con *${p}ollama instalar ${cfg.modelo}*.\n` +
        `• En Termux: \`pkg install ollama\``
      )
      return
    }

    if (!estado.modeloInstalado) {
      await marca.editar(
        `⚠️ El modelo *${estado.modelo}* no está instalado.\n\n` +
        `• *${p}ollama instalar ${estado.modelo}*\n` +
        `• O elige otro con *${p}ollama usar <modelo>*.\n` +
        `• Mira opciones con *${p}ollama recomendar*.`
      )
      return
    }

    const salida = await generarTexto([
      { role: 'system', content: SISTEMA },
      { role: 'user', content: pregunta }
    ], { numPredict: 420, temperatura: 0.6 })

    respuesta = recortar(salida.texto)
    if (!respuesta) throw new Error('El modelo devolvió una respuesta vacía.')

    await marca.editar('🔊 Generando nota de voz...')

    try {
      const cfgFish = await cargarConfigFish()
      const voz = (await vozDelChat(jid)) ?? cfgFish.voz
      const maximo = Math.max(10, Number(cfgFish.maxCaracteres) || 1000)
      const paraVoz = respuesta.length > maximo ? respuesta.slice(0, maximo) : respuesta
      const mp3 = await sintetizar(paraVoz, { voz, cfg: cfgFish })
      const ogg = await aOggOpus(mp3)

      await sock.sendMessage(jid, {
        audio: ogg,
        mimetype: 'audio/ogg; codecs=opus',
        ptt: cfgFish.ptt !== false
      }, { quoted: msg })

      await marca.eliminar()

      if (respuesta.length > maximo) {
        await sock.sendMessage(jid, {
          text: `_La respuesta completa era más larga; se enviaron los primeros ${maximo} caracteres._`
        }, { quoted: msg })
      }
    } catch (errFish) {
      console.error('Error de Fish Audio en .preguntar:', errFish)
      await marca.editar(
        `⚠️ No pude generar el audio: ${errFish.message}\n\n` +
        `*Respuesta:*\n${respuesta}`
      )
    }
  } catch (err) {
    console.error('Error en comando preguntar:', err)
    await marca.editar(`❌ ${err?.message || 'No pude generar la respuesta.'}`)
  }
}
