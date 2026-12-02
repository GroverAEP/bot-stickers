// .cortar — Recorta un video entre un segundo inicial y uno final.
import config from '../config.js'
import {
  objetivoVideo,
  descargarVideo,
  duracionDeBuffer,
  procesarVideo,
  parsearSegundos,
  formatearTiempo,
  argumentosComando
} from '../utils/edicion-video.js'
import { enviarVideoConFallback } from './video.js'
import { crearEstado } from '../utils/estado.js'

export const nombre = ['cortar', 'trim', 'clip']

function ayuda(p) {
  return `✂️ *${p}cortar* — Recorta un video\n\n` +
    `*Uso:* ${p}cortar <inicio> <fin>\n` +
    `Ejemplos:\n` +
    `• ${p}cortar 5 15  (del segundo 5 al 15)\n` +
    `• ${p}cortar 0 30  (primeros 30 segundos)\n` +
    `• ${p}cortar 10    (desde el segundo 10 hasta el final)\n` +
    `• ${p}cortar 1:30 2:00  (también acepta minutos:segundos)\n\n` +
    `_Envía el video con el comando, respóndelo o usa el último video del chat._`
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

  const inicio = parsearSegundos(args[0])
  const finTexto = args[1]
  const fin = finTexto != null ? parsearSegundos(finTexto) : null

  if (inicio == null || (finTexto != null && fin == null) || (fin != null && fin <= inicio)) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const objetivo = objetivoVideo(msg)
  if (!objetivo) {
    return sock.sendMessage(jid, {
      text: `⚠️ No encontré un video.\n\nEnvía el video con *${p}cortar ${args[0] || ''} ${finTexto || ''}* como pie de foto, respóndelo o usa el último video del chat.`
    }, { quoted: msg })
  }

  await progreso('⏳ Cortando video...')

  const buffer = await descargarVideo(objetivo, sock)
  if (!buffer?.length) {
    return progreso('❌ No pude descargar el video.')
  }

  const duracion = await duracionDeBuffer(buffer)
  const final = duracion > 0
    ? Math.min(fin != null ? fin : duracion, duracion)
    : fin

  if (final == null) {
    return progreso('❌ No pude determinar la duración del video. Indica el segundo final.')
  }

  if (inicio >= final) {
    return progreso(
      `❌ El inicio (${formatearTiempo(inicio)}) debe ser menor que el final (${formatearTiempo(final)}).`
    )
  }

  const salida = await procesarVideo(buffer, {
    inicio,
    duracion: final - inicio
  })

  if (!salida?.length) {
    return progreso('❌ No pude cortar el video.')
  }

  await progreso('✅ Video cortado. Enviando...')
  return enviarVideoConFallback(
    sock,
    jid,
    salida,
    `✂️ Corte de ${formatearTiempo(inicio)} a ${formatearTiempo(final)}`,
    null
  )
}
