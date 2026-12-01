import config from '../config.js'
import {
  buscarVideos,
  formatearResultados,
  guardarSeleccion
} from '../utils/busquedas.js'
import { crearEstado } from '../utils/estado.js'

export const nombre = ['buscar', 'search', 'recomendar', 'recomendaciones']

const PLATAFORMAS = {
  youtube: 'youtube', yt: 'youtube',
  tiktok: 'tiktok', tk: 'tiktok',
  instagram: 'instagram', ig: 'instagram',
  facebook: 'facebook', fb: 'facebook'
}

function textoDe(msg) {
  return msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || msg.message?.documentMessage?.caption
    || ''
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(p) ? texto.slice(p.length).trim() : texto
  const partes = sinPrefijo.split(/\s+/).filter(Boolean).slice(1)

  let plataforma = 'youtube'
  if (partes.length && PLATAFORMAS[partes[0].toLowerCase()]) {
    plataforma = PLATAFORMAS[partes[0].toLowerCase()]
    partes.shift()
  }

  const consulta = partes.join(' ').trim()
  if (!consulta) {
    return sock.sendMessage(jid, {
      text: `🔎 *Buscar videos*\n\n` +
        `• *${p}buscar <texto>* — 5 recomendaciones de YouTube\n` +
        `• *${p}buscar tiktok <texto>* — intenta buscar en TikTok\n` +
        `• *${p}buscar instagram <texto>* — intenta buscar en Instagram\n` +
        `• *${p}buscar facebook <texto>* — intenta buscar en Facebook\n\n` +
        `_También puedes usar ${p}buscar <link> con una URL directa._\n` +
        `_Luego descarga con ${p}mp3 <número> o ${p}mp4 <número>._`
    }, { quoted: msg })
  }

  // URL directa: no hay búsqueda, se devuelve tal cual para descargar.
  if (/^https?:\/\//i.test(consulta)) {
    return sock.sendMessage(jid, {
      text: `🔗 Enlace detectado:\n${consulta}\n\nDescárgalo con *${p}mp3 ${consulta}* o *${p}mp4 ${consulta}*.`
    }, { quoted: msg })
  }

  if (plataforma !== 'youtube') {
    const etiqueta = plataforma === 'tiktok' ? 'TikTok'
      : plataforma === 'instagram' ? 'Instagram' : 'Facebook'
    return sock.sendMessage(jid, {
      text: `⚠️ La búsqueda por nombre en *${etiqueta}* no está disponible de forma estable con yt-dlp.\n\n` +
        `Puedes:\n` +
        `1. Buscar en YouTube: *${p}buscar ${consulta}*\n` +
        `2. Enviar un enlace directo de ${etiqueta}: *${p}mp3 <link>* o *${p}mp4 <link>*`
    }, { quoted: msg })
  }

  await progreso(`🔎 Buscando en YouTube: *${consulta}*...`)
  const resultados = await buscarVideos(consulta, { limite: 5 })

  if (!resultados.length) {
    return progreso(`❌ No encontré resultados para *${consulta}*.`)
  }

  guardarSeleccion(jid, resultados)

  return progreso(
    `🎬 *Recomendaciones para "${consulta}"*\n\n` +
    formatearResultados(resultados) +
    `\n\nDescarga con *${p}mp3 <número>* o *${p}mp4 <número>*.`
  )
}
