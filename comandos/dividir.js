// .dividir — Divide un video en varias partes de igual duración.
import config from '../config.js'
import {
  objetivoVideo,
  descargarVideo,
  duracionDeBuffer,
  procesarVideo,
  argumentosComando
} from '../utils/edicion-video.js'
import { enviarVideoConFallback } from './video.js'
import { crearEstado } from '../utils/estado.js'

export const nombre = ['dividir', 'splitvideo', 'partes', 'partirvideo']

const MAX_PARTES = 10

function ayuda(p) {
  return `🎬 *${p}dividir* — Divide un video en partes iguales\n\n` +
    `*Uso:* ${p}dividir <cantidad>\n` +
    `Ejemplos:\n` +
    `• ${p}dividir 2  (dos mitades)\n` +
    `• ${p}dividir 3  (tres partes)\n\n` +
    `_Cantidad entre 2 y ${MAX_PARTES}. Envía el video con el comando, respóndelo o usa el último video del chat._`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const args = argumentosComando(msg, p)

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  const cantidadTexto = args[0] || '2'
  const cantidad = /^\d+$/.test(cantidadTexto) ? Number(cantidadTexto) : NaN
  if (!Number.isInteger(cantidad) || cantidad < 2 || cantidad > MAX_PARTES) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const objetivo = objetivoVideo(msg)
  if (!objetivo) {
    return sock.sendMessage(jid, {
      text: `⚠️ No encontré un video.\n\nEnvía el video con *${p}dividir ${cantidad}* como pie de foto, respóndelo o usa el último video del chat.`
    }, { quoted: msg })
  }

  await progreso(`⏳ Dividiendo el video en ${cantidad} partes...`)

  const buffer = await descargarVideo(objetivo, sock)
  if (!buffer?.length) {
    return progreso('❌ No pude descargar el video.')
  }

  const duracion = await duracionDeBuffer(buffer)
  if (!duracion || duracion <= 0) {
    return progreso('❌ No pude determinar la duración del video.')
  }

  const segmento = duracion / cantidad
  const fallidos = []

  for (let i = 0; i < cantidad; i++) {
    const inicio = i * segmento
    const fin = i === cantidad - 1 ? duracion : (i + 1) * segmento
    const parte = await procesarVideo(buffer, {
      inicio,
      duracion: Math.max(0.1, fin - inicio)
    })

    if (!parte?.length) {
      fallidos.push(i + 1)
      continue
    }

    try {
      await enviarVideoConFallback(
        sock,
        jid,
        parte,
        `🎬 Parte ${i + 1}/${cantidad}`,
        null
      )
    } catch (err) {
      console.error(`No se pudo enviar la parte ${i + 1}:`, err?.message || err)
      fallidos.push(i + 1)
    }
  }

  if (fallidos.length) {
    return progreso(`⚠️ No se pudieron generar las partes: ${fallidos.join(', ')}.`)
  }

  return progreso('✅ Partes generadas y enviadas.')
}
