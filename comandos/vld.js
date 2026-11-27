import config from '../config.js'
import {
  obtenerConfigIA,
  sintetizarVozVLD,
  limpiarEspacios
} from '../utils/ia-audio.js'

export const nombre = ['vld', 'vocaloid', 'vozld']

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

const PERFILES = ['miku', 'teto']

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const cfg = obtenerConfigIA()

  const texto = textoDelMensaje(msg.message)
  const sinPrefijo = texto.slice(p.length).trim()
  const partes = sinPrefijo.split(/\s+/)
  const posibleVoz = (partes[1] || '').toLowerCase()
  const voz = PERFILES.includes(posibleVoz) ? posibleVoz : null
  let contenido = voz ? partes.slice(2).join(' ').trim() : ''

  if (!voz) {
    // Permite responder a un texto con ".vld miku".
    const primer = partes[1] || ''
    if (PERFILES.includes(primer.toLowerCase()) === false && primer) {
      // Si no se indicó perfil, intenta tomar el primer token como texto
      // y usa el perfil por defecto (miku).
      contenido = partes.slice(1).join(' ').trim()
    }
  }

  if (!contenido) contenido = limpiarEspacios(textoCitadoDe(msg))
  if (!contenido || !voz) {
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
    const { ogg, segundos } = await sintetizarVozVLD(contenido, voz)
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
      console.log(`🎤 VLD ${voz}: ${segundos.toFixed(1)}s de audio en ${tiempo}s`)
    }
  } catch (err) {
    console.error('Error en comando vld:', err)
    const mensaje = /Hugging Face no está instalado/.test(err.message)
      ? `⚠️ ${err.message}`
      : `❌ No se pudo generar la voz.\n${err.message}`
    await sock.sendMessage(jid, { text: mensaje }, { quoted: msg })
  }
}

function ayuda(p, cfg) {
  const perfiles = Object.keys(cfg.vld || {}).join(', ') || 'miku, teto'
  return `🎤 *Comando VLD — Voces de personajes*\n\n` +
    `Genera una nota de voz con un perfil de voz:\n\n` +
    `• *${p}vld miku Hola, soy Miku.*\n` +
    `• *${p}vld teto Hola, soy Teto.*\n\n` +
    `_Responde a un texto con ${p}vld miku para convertirlo._\n\n` +
    `Perfiles disponibles: *${perfiles}*.\n` +
    `Modelo base: *${cfg.ttsModelo}* (${cfg.ttsCuantizacion}).`
}
