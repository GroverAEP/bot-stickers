import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import { contextoMedia, normalizarMedia } from '../utils/media-message.js'
import {
  descargarMediaConRespaldo,
  obtenerMediasRecientes,
  obtenerMediaRecientePorId,
  tipoDeMedia
} from '../utils/ultimo-media.js'
import { unirAudiosBuffers } from '../utils/changevoice.js'

export const nombre = [
  'unir',
  'uniraudio',
  'uniraudios',
  'juntar',
  'juntaraudios',
  'concatenaraudios',
  'pegaraudios'
]

const MAX_AUDIOS = 12

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function parsearCantidad(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  const tokens = sinPrefijo.split(/\s+/).filter(Boolean).slice(1)
  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      return Math.min(MAX_AUDIOS, Math.max(1, Number.parseInt(token, 10)))
    }
  }
  return null
}

function esAudio(m = {}) {
  return tipoDeMedia(normalizarMedia(m)) === 'audio'
}

function recolectarAudios(msg, cantidad) {
  const jid = msg.key.remoteJid
  const recientes = obtenerMediasRecientes(jid)
  const ctx = contextoMedia(msg.message)
  const anclaId = ctx?.stanzaId || msg.key.id
  const ancla = obtenerMediaRecientePorId(jid, anclaId)

  let candidatos
  if (ancla) {
    const indice = recientes.findIndex((e) => e.key?.id === ancla.key?.id)
    const desde = indice >= 0 ? recientes.slice(indice) : [ancla, ...recientes]
    candidatos = desde.filter((e) => esAudio(e.message))
  } else {
    candidatos = recientes.filter((e) => esAudio(e.message))
  }

  if (cantidad == null) {
    const limite = Date.now() - 30 * 60 * 1000
    candidatos = candidatos.filter((e) => e.ts >= limite)
  }

  const vistos = new Set()
  return candidatos
    .filter((e) => {
      const id = e.key?.id || Math.random()
      if (vistos.has(id)) return false
      vistos.add(id)
      return true
    })
    .slice(0, cantidad || MAX_AUDIOS)
    .reverse()
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const cantidad = parsearCantidad(msg, p)

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  try {
    const entradas = recolectarAudios(msg, cantidad)
    if (entradas.length < 2) {
      return sock.sendMessage(jid, {
        text: `🔗 *Unir audios en orden*\n\n` +
          `Envía dos o más audios seguidos y escribe *${p}unir*, ` +
          `o responde a uno de ellos con *${p}unir*.\n\n` +
          `• *${p}unir* — une los audios recientes en orden.\n` +
          `• *${p}unir 2* — une los últimos 2 audios.\n\n` +
          `_A diferencia de ${p}audfusi (simultáneo), este comando los pega uno tras otro._`
      }, { quoted: msg })
    }

    await progreso(`⬇️ Descargando ${entradas.length} audios...`)
    const buffers = []
    for (let i = 0; i < entradas.length; i++) {
      const buffer = await descargarMediaConRespaldo(
        { key: entradas[i].key, message: entradas[i].message },
        jid,
        sock
      )
      if (buffer?.length) buffers.push(buffer)
      await progreso(`⬇️ Descargando audios... (${i + 1}/${entradas.length})`)
    }

    if (buffers.length < 2) {
      return progreso('❌ No se pudieron descargar al menos 2 audios.')
    }

    await progreso(`🔗 Uniendo ${buffers.length} audios en orden...`)
    const audio = await unirAudiosBuffers(buffers)

    await estado?.eliminar()
    return sock.sendMessage(jid, {
      audio,
      mimetype: 'audio/mpeg',
      ptt: false,
      fileName: 'audios_unidos.mp3'
    }, { quoted: msg })
  } catch (err) {
    if (err?.cancelado) {
      await estado?.eliminar()
      return
    }
    console.error('Error en comando unir:', err)
    return progreso(`❌ No se pudieron unir los audios.\n${err.message || err}`)
  }
}
