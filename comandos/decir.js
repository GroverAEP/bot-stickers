import config from '../config.js'
import {
  obtenerConfigIA,
  sintetizarVoz,
  limpiarEspacios
} from '../utils/ia-audio.js'

export const nombre = ['decir', 'tts', 'hablar', 'vozgen', 'generarvoz']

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

function textoCitadoDe(msg) {
  const citado = contextoDe(msg.message)?.quotedMessage
  if (!citado) return ''
  return citado.conversation
    || citado.extendedTextMessage?.text
    || citado.imageMessage?.caption
    || citado.videoMessage?.caption
    || citado.documentMessage?.caption
    || ''
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const cfg = obtenerConfigIA()

  const texto = textoDelMensaje(msg.message)
  const sinPrefijo = texto.slice(p.length).trim()
  const primerEspacio = sinPrefijo.search(/\s/)
  let contenido = primerEspacio === -1 ? '' : sinPrefijo.slice(primerEspacio).trim()

  if (!contenido) contenido = limpiarEspacios(textoCitadoDe(msg))
  if (!contenido) {
    return sock.sendMessage(jid, { text: ayuda(p, cfg) }, { quoted: msg })
  }

  const maximo = Math.max(10, Number(cfg.ttsMaxCaracteres) || 600)
  let nota = ''
  if (contenido.length > maximo) {
    contenido = contenido.slice(0, maximo)
    nota = `\n_Se generaron los primeros ${maximo} caracteres._`
  }

  try {
    const inicio = Date.now()
    const { ogg, segundos, modelo, cuantizacion } = await sintetizarVoz(contenido)
    const tiempo = ((Date.now() - inicio) / 1000).toFixed(1)

    await sock.sendMessage(jid, {
      audio: ogg,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: cfg.ttsPtt !== false,
      seconds: Math.max(1, Math.round(segundos))
    }, { quoted: msg })

    if (nota) {
      await sock.sendMessage(jid, { text: nota.trim() }, { quoted: msg })
    }

    if (config.debug) {
      console.log(`🗣️ TTS ${modelo} ${cuantizacion}: ${segundos.toFixed(1)}s de audio en ${tiempo}s`)
    }
  } catch (err) {
    console.error('Error en comando decir:', err)
    const mensaje = /Hugging Face no está instalado/.test(err.message)
      ? `⚠️ ${err.message}`
      : `❌ No se pudo generar la voz.\n${err.message}`
    await sock.sendMessage(jid, { text: mensaje }, { quoted: msg })
  }
}

function ayuda(p, cfg) {
  return `🗣️ *Comando Decir / TTS* (nuevo)

Genera una *nota de voz* a partir de texto:

• *${p}decir Hola, ¿cómo estás?*
• Responde a un mensaje de texto con *${p}decir* (sin escribir más).

_Alias: ${p}tts, ${p}hablar, ${p}vozgen, ${p}generarvoz_

Modelo por defecto: *${cfg.ttsModelo}* (${cfg.ttsCuantizacion}).

> Whisper se usa para *transcribir* audio; para *generar* voz se usa un modelo
> TTS (MMS/VITS cuantizado). Se cambia en *config.js* → \`ia.ttsModelo\`.`
}
