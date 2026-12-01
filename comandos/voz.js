import { downloadMediaMessage } from '@whiskeysockets/baileys'
import config from '../config.js'
import { audioDeSticker } from '../utils/sound-sticker.js'
import {
  obtenerConfigIA,
  convertirAudioIA,
  transcribirConHuggingFace,
  consultarOllama,
  estadoMotores,
  limpiarEspacios
} from '../utils/ia-audio.js'
import { crearEstado } from '../utils/estado.js'

export const nombre = ['voz', 'stt', 'transcribir', 'ia']

function textoDelMensaje(m = {}) {
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function contextoDe(m = {}) {
  return m.extendedTextMessage?.contextInfo
    || m.audioMessage?.contextInfo
    || m.videoMessage?.contextInfo
    || m.documentMessage?.contextInfo
    || m.imageMessage?.contextInfo
}

/** Devuelve el mensaje de audio/video que se debe descargar. */
function mediaDe(m = {}) {
  const documento = m.documentMessage
  if (documento && /^(audio|video)\//i.test(documento.mimetype || '')) return documento

  const stickerAudio = audioDeSticker(m)
  if (stickerAudio) return stickerAudio

  return m.audioMessage || m.videoMessage || null
}

async function enviarTexto(sock, jid, texto, quoted) {
  const MAX = 3500
  const partes = []
  let resto = texto
  while (resto.length > MAX) {
    let corte = resto.lastIndexOf('\n', MAX)
    if (corte < MAX * 0.6) corte = resto.lastIndexOf(' ', MAX)
    if (corte < MAX * 0.6) corte = MAX
    partes.push(resto.slice(0, corte))
    resto = resto.slice(corte).trimStart()
  }
  if (resto) partes.push(resto)

  for (let i = 0; i < partes.length; i++) {
    await sock.sendMessage(jid, { text: partes[i] }, i === 0 ? { quoted } : undefined)
  }
}

function textoEstado(estado) {
  const { hf, ollama } = estado

  const hfLinea = hf.disponible
    ? `✅ Hugging Face (Transformers.js)\n   STT: *${hf.modelo}* · cuantización *${hf.cuantizacion}*\n   TTS: *${hf.ttsModelo}* · cuantización *${hf.ttsCuantizacion}*`
    : `❌ Hugging Face\n   ${hf.error}`

  let ollamaLinea
  if (ollama.disponible) {
    const instalado = ollama.modeloInstalado
      ? '✅ instalado'
      : '⚠️ no instalado (ejecuta: ollama pull ' + ollama.modelo + ')'
    const lista = ollama.modelos.length
      ? `\n   Modelos: ${ollama.modelos.slice(0, 12).join(', ')}${ollama.modelos.length > 12 ? '…' : ''}`
      : ''
    ollamaLinea = `✅ Ollama en ${ollama.url}\n   Modelo: *${ollama.modelo}* (${instalado})${lista}`
  } else {
    ollamaLinea = `❌ Ollama en ${ollama.url}\n   ${ollama.error}`
  }

  return `🧠 *Motores de IA de audio*

*Hugging Face* — transcripción de voz (STT)
${hfLinea}

*Ollama* — limpieza, resumen y preguntas
${ollamaLinea}`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const cfg = obtenerConfigIA()

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  const texto = textoDelMensaje(msg.message)
  const partes = texto.slice(p.length).trim().split(/\s+/)
  const sub = (partes[1] || '').toLowerCase()
  const resto = partes.slice(2).join(' ').trim()

  // Estado de los motores (no requiere audio)
  if (['estado', 'status', 'motores', 'modelos'].includes(sub)) {
    const estado = await estadoMotores()
    return sock.sendMessage(jid, { text: textoEstado(estado) }, { quoted: msg })
  }

  if (['ayuda', 'help'].includes(sub)) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const ctx = contextoDe(msg.message)
  const quoted = ctx?.quotedMessage
  const target = quoted
    ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    : msg

  const media = mediaDe(target.message)
  if (!media) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  let modo = 'transcribir'
  if (['limpio', 'limpiar', 'corregir'].includes(sub)) modo = 'limpio'
  else if (['resumen', 'resumir', 'resume'].includes(sub)) modo = 'resumen'
  else if (['pregunta', 'preguntar', 'q'].includes(sub)) modo = 'pregunta'

  if (modo === 'pregunta' && !resto) {
    return sock.sendMessage(jid, {
      text: `❓ Escribe la pregunta después del comando.\nEjemplo: *${p}voz pregunta ¿De qué habla el audio?*`
    }, { quoted: msg })
  }

  // Si el audio viene dentro de un sticker con sonido, se descarga aparte.
  const esSticker = !!audioDeSticker(target.message)
  const descargaTarget = esSticker
    ? { key: target.key, message: { audioMessage: audioDeSticker(target.message) } }
    : target

  const limite = cfg.maxSegundos

  await progreso('⏳ Extrayendo audio y transcribiendo…')

  try {
    const buffer = await downloadMediaMessage(descargaTarget, 'buffer', {})
    const muestras = await convertirAudioIA(buffer, { maxSegundos: limite })
    const { texto: transcripcion } = await transcribirConHuggingFace(muestras, {
      modelo: cfg.hfModelo,
      cuantizacion: cfg.hfCuantizacion,
      idioma: cfg.hfIdioma
    })

    if (!transcripcion) {
      return progreso('🤷 No se detectó voz inteligible en el audio.')
    }

    // La respuesta normal contiene solo el texto reconocido, sin detalles del modelo.
    let salida = transcripcion

    if (modo !== 'transcribir') {
      await progreso(`🧠 Procesando con *Ollama* (${cfg.ollamaModelo})...`)

      try {
        const resultado = await consultarOllama(transcripcion, {
          modo,
          pregunta: resto
        })
        if (resultado.texto) {
          salida = resultado.texto
        }
      } catch (err) {
        salida += `\n\n⚠️ Ollama no pudo procesar el texto: ${err.message}`
      }
    }

    await progreso('✅ Transcripción lista.')
    return enviarTexto(sock, jid, salida, msg)
  } catch (err) {
    console.error('Error en comando voz:', err)
    const mensaje = /Hugging Face no está instalado/.test(err.message)
      ? `⚠️ ${err.message}`
      : /pista de audio|extraer el audio/.test(err.message)
        ? `❌ ${err.message}`
        : `❌ No se pudo transcribir el audio.\n${err.message}`
    return progreso(mensaje)
  }
}

function ayuda(p) {
  const cfg = obtenerConfigIA()
  return `🎙️ *Comando Voz / IA* (nuevo)

Responde a una *nota de voz*, *audio*, *video* o *sticker con sonido*:

• *${p}voz* — transcribe la voz con Hugging Face (Whisper cuantizado).
• *${p}voz limpio* — transcribe y corrige la puntuación con Ollama.
• *${p}voz resumen* — transcribe y resume con Ollama.
• *${p}voz pregunta <texto>* — responde una pregunta sobre el audio.
• *${p}voz estado* — muestra el estado de Hugging Face y Ollama.
• *${p}decir <texto>* — genera una nota de voz con Hugging Face (TTS).

_Alias: ${p}stt, ${p}transcribir, ${p}ia · ${p}tts, ${p}hablar_

Modelos por defecto:
• STT: *${cfg.hfModelo}* (${cfg.hfCuantizacion})
• TTS: *${cfg.ttsModelo}* (${cfg.ttsCuantizacion})
• Ollama: *${cfg.ollamaModelo}*

Se pueden cambiar en *config.js* → bloque \`ia\`.`
}
