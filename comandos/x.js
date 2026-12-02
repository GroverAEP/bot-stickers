// .x — Descarga las imágenes y videos de una publicación de X/Twitter.
//
// Acepta enlaces de x.com, twitter.com o variantes como fxtwitter/vxtwitter.
// Usa `utils/x-post.js` para obtener todas las URLs del post y descargarlas.
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  descargarMediaX,
  extraerEstadoX,
  obtenerPostX
} from '../utils/x-post.js'
import { descargarVideoUrl } from '../utils/descargas.js'
import { enviarVideoConFallback } from './video.js'

export const nombre = ['x', 'post', 'tweet', 'twitter', 'xpost', 'xdl']

const MAX_MEDIA = 10
const MAX_VIDEO_MB = 250
const MAX_IMAGEN_MB = 30
const MB = 1024 * 1024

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
  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || null
  const citado = ctx?.quotedMessage
  if (!citado) return ''
  return citado.conversation
    || citado.extendedTextMessage?.text
    || citado.imageMessage?.caption
    || citado.videoMessage?.caption
    || ''
}

function argumentosDe(texto = '', prefijo = '.') {
  const limpio = String(texto || '').trim()
  if (!limpio.startsWith(prefijo)) return limpio
  // Quita el prefijo y el nombre del comando (.x, $post, etc.).
  return limpio.slice(prefijo.length).trim().replace(/^\S+\s*/, '').trim()
}

function ayuda(p) {
  return `📥 *${p}x* — Descargar imágenes y videos de X/Twitter\n\n` +
    `• *${p}x <enlace>* — Descarga todo el multimedia de la publicación.\n` +
    `• También puedes responder a un mensaje que contenga el enlace con *${p}x*.\n\n` +
    `_Ejemplo: ${p}x https://x.com/usuario/status/1234567890_\n` +
    `_Alias: ${p}post, ${p}tweet, ${p}twitter, ${p}xpost, ${p}xdl_\n` +
    `_Soporta hasta ${MAX_MEDIA} archivos por publicación._`
}

function recortarCaption(texto = '', maximo = 260) {
  const limpio = String(texto || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!limpio) return ''
  return limpio.length > maximo ? `${limpio.slice(0, maximo).trimEnd()}…` : limpio
}

function captionDe(post) {
  const autor = post.autor ? `@${post.autor}` : 'X/Twitter'
  const aviso = post.sensible ? '🔞 Publicación marcada como sensible.\n' : ''
  const texto = recortarCaption(post.texto)
  return `${aviso}📝 ${autor}${texto ? `\n${texto}` : ''}`
}

export async function ejecutar(sock, msg, deps = {}) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const consultarPost = deps.obtenerPostX || obtenerPostX
  const descargarArchivo = deps.descargarMediaX || descargarMediaX
  const enlace = extraerEstadoX(argumentosDe(textoDe(msg), p)) || extraerEstadoX(textoCitado(msg))

  if (!enlace) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const estado = await crearEstado(sock, jid, '🔎 Leyendo publicación de X...', msg)

  try {
    const post = await consultarPost(enlace.id)
    if (!post.media.length) {
      await estado.editar(
        `📝 La publicación de ${post.autor ? `@${post.autor}` : 'X'} no contiene ` +
        `imágenes ni videos descargables.`
      )
      return
    }

    const media = post.media.slice(0, MAX_MEDIA)
    const aviso = post.media.length > MAX_MEDIA
      ? `\n_Se descargarán los primeros ${MAX_MEDIA} de ${post.media.length} archivos._`
      : ''
    const caption = captionDe(post)

    let enviados = 0
    const fallos = []
    let intentoYtDlp = false
    const videosTotales = media.filter((m) => m.tipo === 'video' || m.tipo === 'gif').length

    for (let i = 0; i < media.length; i++) {
      const archivo = media[i]
      const esVideo = archivo.tipo === 'video' || archivo.tipo === 'gif'
      await estado.editar(
        `📥 Descargando ${i + 1}/${media.length}: ` +
        `${esVideo ? 'video' : 'imagen'}...${aviso}`
      )

      try {
        let buffer
        try {
          buffer = (await descargarArchivo(archivo.url, {
            maxBytes: (esVideo ? MAX_VIDEO_MB : MAX_IMAGEN_MB) * MB,
            timeoutMs: esVideo ? 120000 : 60000
          })).buffer
        } catch (errDescarga) {
          // Si el MP4 directo falla y solo hay un video, se reintenta con yt-dlp.
          if (esVideo && !intentoYtDlp && videosTotales === 1) {
            intentoYtDlp = true
            await estado.editar('🔁 Reintentando el video con yt-dlp...')
            buffer = await descargarVideoUrl(post.url)
            if (!buffer) throw errDescarga
          } else {
            throw errDescarga
          }
        }

        const texto = i === 0 ? caption : ''
        if (esVideo) {
          await enviarVideoConFallback(sock, jid, buffer, texto, msg)
        } else {
          await sock.sendMessage(jid, {
            image: buffer,
            mimetype: archivo.mimetype || 'image/jpeg',
            caption: texto
          }, { quoted: msg })
        }
        enviados++
      } catch (err) {
        console.error(`Error al descargar multimedia de X (${i + 1}/${media.length}):`, err)
        fallos.push(`${i + 1}. ${err?.message || 'Error de descarga'}`)
      }
    }

    if (!enviados) {
      await estado.editar(
        `❌ No se pudo descargar ningún archivo de la publicación.\n\n` +
        fallos.slice(0, 4).map((f) => `• ${f}`).join('\n')
      )
      return
    }

    if (fallos.length) {
      await estado.editar(
        `⚠️ Se enviaron *${enviados}/${media.length}* archivos.\n\n` +
        fallos.slice(0, 4).map((f) => `• ${f}`).join('\n')
      )
      return
    }

    // Todo salió bien: se elimina el mensaje de progreso.
    await estado.eliminar()
  } catch (err) {
    console.error('Error en comando x:', err)
    await estado.editar(`❌ ${err?.message || 'No se pudo procesar la publicación.'}`)
  }
}
