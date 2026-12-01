// .girar — Rota o voltea un video (90°, 180°, 270°, espejo o vertical).
import config from '../config.js'
import {
  objetivoVideo,
  descargarVideo,
  procesarVideo,
  argumentosComando
} from '../utils/edicion-video.js'
import { enviarVideoConFallback } from './video.js'

export const nombre = ['girar', 'rotar', 'voltear', 'flip']

const MODOS = {
  '90': { filtro: 'transpose=1', etiqueta: '90°' },
  '180': { filtro: 'hflip,vflip', etiqueta: '180°' },
  '270': { filtro: 'transpose=2', etiqueta: '270°' },
  espejo: { filtro: 'hflip', etiqueta: 'espejo horizontal' },
  horizontal: { filtro: 'hflip', etiqueta: 'espejo horizontal' },
  h: { filtro: 'hflip', etiqueta: 'espejo horizontal' },
  vertical: { filtro: 'vflip', etiqueta: 'espejo vertical' },
  v: { filtro: 'vflip', etiqueta: 'espejo vertical' }
}

function ayuda(p) {
  return `🔄 *${p}girar* — Rota o voltea un video\n\n` +
    `*Uso:* ${p}girar <modo>\n` +
    `Modos: 90, 180, 270, espejo, vertical\n` +
    `Ejemplos:\n` +
    `• ${p}girar 90\n` +
    `• ${p}girar 270\n` +
    `• ${p}girar espejo\n\n` +
    `_Sin argumento gira 90°. Envía el video con el comando, respóndelo o usa el último video del chat._`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const args = argumentosComando(msg, p)
  const clave = (args[0] || '90').toLowerCase()
  const modo = MODOS[clave]

  if (!modo) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const objetivo = objetivoVideo(msg)
  if (!objetivo) {
    return sock.sendMessage(jid, {
      text: `⚠️ No encontré un video.\n\nEnvía el video con *${p}girar ${clave}* como pie de foto, respóndelo o usa el último video del chat.`
    }, { quoted: msg })
  }

  await sock.sendMessage(jid, { text: `⏳ Aplicando ${modo.etiqueta}...` })

  const buffer = await descargarVideo(objetivo)
  if (!buffer?.length) {
    return sock.sendMessage(jid, { text: '❌ No pude descargar el video.' }, { quoted: msg })
  }

  const salida = await procesarVideo(buffer, { filtro: modo.filtro })
  if (!salida?.length) {
    return sock.sendMessage(jid, { text: '❌ No pude girar el video.' }, { quoted: msg })
  }

  return enviarVideoConFallback(
    sock,
    jid,
    salida,
    `🔄 Video girado (${modo.etiqueta})`,
    null
  )
}
