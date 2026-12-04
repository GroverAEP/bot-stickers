import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { descargarAudioUrl } from '../utils/descargas.js'
import {
  buscarVideos,
  guardarSeleccion,
  resolverSeleccion
} from '../utils/busquedas.js'
import { crearEstado } from '../utils/estado.js'
import {
  descargarMediaConRespaldo,
  obtenerUltimoMedia
} from '../utils/ultimo-media.js'

export const nombre = ['audio', 'mp3', 'tomp3', 'a']

const URL_REGEX = /https?:\/\/[^\s]+/i

/**
 * Extrae audio de un buffer de video a formato MP3 de alta calidad con FFmpeg.
 */
function extraerAudioMp3(buffer) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inp = path.join(os.tmpdir(), `audio_in_${id}.mp4`)
    const out = path.join(os.tmpdir(), `audio_out_${id}.mp3`)
    fs.writeFileSync(inp, buffer)

    const ff = spawn(FFMPEG, [
      '-y', '-nostdin',
      '-i', inp,
      '-vn',
      '-c:a', 'libmp3lame',
      '-q:a', '3',
      out
    ], { stdio: ['ignore', 'ignore', 'ignore'] })

    ff.on('error', () => limpiar(null))
    ff.on('close', (code) => {
      let result = null
      try {
        if (code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0) {
          result = fs.readFileSync(out)
        }
      } catch {}
      limpiar(result)
    })

    function limpiar(res) {
      for (const f of [inp, out]) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
      }
      resolve(res)
    }
  })
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  let estado = null
  const editarOriginal = !!msg.key?.fromMe
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg, { editarOriginal })
    else await estado.editar(texto)
  }

  const textoPropio = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.videoMessage?.caption
    || msg.message?.imageMessage?.caption || ''

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  const textoCitado = quoted?.conversation
    || quoted?.extendedTextMessage?.text
    || quoted?.videoMessage?.caption || ''

  // 1) ¿Hay una URL en el mensaje o en el mensaje citado?
  const matchUrl = textoPropio.match(URL_REGEX) || textoCitado.match(URL_REGEX)

  // 1b) Búsqueda por nombre o selección numérica de una búsqueda previa.
  const soloTexto = textoPropio.trim()
  const sinPrefijo = soloTexto.startsWith(p) ? soloTexto.slice(p.length).trim() : soloTexto
  const consulta = sinPrefijo.split(/\s+/).filter(Boolean).slice(1).join(' ').trim()

  let url = matchUrl?.[0] || ''
  if (!url && consulta) {
    if (/^\d+$/.test(consulta)) {
      const seleccion = resolverSeleccion(jid, consulta)
      if (seleccion) url = seleccion.url
    }

    if (!url) {
      await progreso(`🔎 Buscando audio: *${consulta}*...`)
      const resultados = await buscarVideos(consulta, { limite: 5 })
      if (!resultados.length) {
        return progreso(`❌ No encontré resultados para *${consulta}*.`)
      }
      guardarSeleccion(jid, resultados)
      url = resultados[0].url
      await progreso(
        `🎵 Elegí: *${resultados[0].titulo}*` +
        `${resultados[0].canal ? ` — ${resultados[0].canal}` : ''}\n${url}`
      )
    }
  }

  if (url) {
    await progreso('⏳ Descargando audio desde el enlace...')

    try {
      const audioBuffer = await descargarAudioUrl(url)
      if (!audioBuffer) {
        return progreso('❌ No se pudo descargar el audio del enlace. Verifica que sea válido y público (máx. 60 MB).')
      }

      await progreso('✅ Audio descargado. Enviando...')
      return sock.sendMessage(jid, {
        audio: audioBuffer,
        mimetype: 'audio/mpeg',
        ptt: false
      }, { quoted: msg })
    } catch (err) {
      console.error('Error en descarga de audio por URL:', err)
      return progreso('❌ Ocurrió un error al procesar el audio del enlace.')
    }
  }

  // 2) ¿Se está respondiendo o enviando un video en WhatsApp?
  let target = quoted
    ? { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    : msg

  let media = target.message?.videoMessage || target.message?.audioMessage

  // Si no hay video/audio citado ni propio, usa el último video del chat.
  if (!media) {
    const ultimo = obtenerUltimoMedia(jid)
    const ultimoMedia = ultimo?.message?.videoMessage || ultimo?.message?.audioMessage
    if (ultimo && ultimoMedia) {
      target = { key: ultimo.key, message: ultimo.message }
      media = ultimoMedia
    }
  }

  if (!media) {
    return sock.sendMessage(jid, {
      text: `🎵 *Comando Audio*\n\n` +
        `• Para extraer el audio de un video: responde al video con *${p}audio*.\n` +
        `• Para descargar desde un enlace: envía *${p}audio <link>* (YouTube, TikTok, etc.).`
    }, { quoted: msg })
  }

  try {
    await progreso('⏳ Extrayendo audio del video...')
    const buffer = await descargarMediaConRespaldo(target, jid, sock)
    const audioMp3 = await extraerAudioMp3(buffer)

    if (!audioMp3) {
      return progreso('❌ No pude extraer el audio del video (puede que no tenga pista de sonido).')
    }

    await progreso('✅ Audio extraído. Enviando...')
    return sock.sendMessage(jid, {
      audio: audioMp3,
      mimetype: 'audio/mpeg',
      ptt: false
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando audio:', err)
    return progreso('❌ Error al procesar el audio del video.')
  }
}
