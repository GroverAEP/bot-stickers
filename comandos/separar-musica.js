import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  normalizarMedia,
  objetivoMedia
} from '../utils/media-message.js'
import {
  descargarMediaConRespaldo,
  obtenerUltimoMedia
} from '../utils/ultimo-media.js'
import { separarMusicaBuffer } from '../utils/changevoice.js'

export const nombre = [
  'separarmusica',
  'sepmusica',
  'stems',
  'vozinstrumental',
  'instrumental',
  'separarvoz',
  'separarvoces',
  'separarcancion'
]

function audioDe(m = {}) {
  const n = normalizarMedia(m)
  if (n.audioMessage) return n.audioMessage
  if (n.documentMessage && /^audio\//i.test(n.documentMessage.mimetype || '')) {
    return n.documentMessage
  }
  return null
}

function mimetypeDe(target) {
  const audio = audioDe(target.message)
  return audio?.mimetype || 'audio/mpeg'
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  const { target: citado } = objetivoMedia(msg)
  let target = citado

  if (!audioDe(target.message)) {
    const ultimo = obtenerUltimoMedia(jid)
    if (ultimo && audioDe(ultimo.message)) {
      target = { key: ultimo.key, message: ultimo.message }
    }
  }

  if (!audioDe(target.message)) {
    return sock.sendMessage(jid, {
      text: `🎼 *Separar música en voz e instrumental*\n\n` +
        `Responde a una canción o audio con *${p}separarmusica*.\n` +
        `También puedes enviar el audio y escribir el comando.\n\n` +
        `_Genera dos pistas: voz y instrumental (Demucs)._\n` +
        `_Puede tardar varios minutos en CPU._`
    }, { quoted: msg })
  }

  try {
    await progreso('⬇️ Descargando audio...')
    const buffer = await descargarMediaConRespaldo(target, jid, sock)
    if (!buffer?.length) {
      return progreso('❌ No se pudo descargar el audio.')
    }

    await progreso('🎼 Separando voz e instrumental con Demucs...\n' +
      '_La primera vez descarga el modelo y puede tardar._')

    const { voz, instrumental } = await separarMusicaBuffer(buffer, {
      mimetype: mimetypeDe(target)
    })

    await estado?.eliminar()

    await sock.sendMessage(jid, {
      text: '🎼 *Separación completada*\n' +
        '• 1/2 Voz\n' +
        '• 2/2 Instrumental\n\n' +
        `_Convierte la voz con *${p}cambiarvoz*._`
    }, { quoted: msg })

    await sock.sendMessage(jid, {
      audio: voz,
      mimetype: 'audio/mpeg',
      ptt: false,
      fileName: 'voz.mp3'
    })
    await sock.sendMessage(jid, {
      audio: instrumental,
      mimetype: 'audio/mpeg',
      ptt: false,
      fileName: 'instrumental.mp3'
    })
  } catch (err) {
    if (err?.cancelado) {
      await estado?.eliminar()
      return
    }
    console.error('Error en comando separarmusica:', err)
    return progreso(`❌ No se pudo separar la música.\n${err.message || err}`)
  }
}
