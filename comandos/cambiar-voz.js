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
import {
  cambiarVozBuffer,
  separarMusicaBuffer,
  mezclarVozConInstrumental,
  listarVoces,
  vozSeleccionada,
  configChangeVoice,
  entornoInstalado,
  duracionAudioBuffer,
  formatearDuracion
} from '../utils/changevoice.js'

export const nombre = [
  'cambiarvoz',
  'changevoice',
  'cvoz',
  'rvoz',
  'vozcambio',
  'vozcambiar'
]

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function audioDe(m = {}) {
  const n = normalizarMedia(m)
  if (n.audioMessage) return n.audioMessage
  if (n.documentMessage && /^audio\//i.test(n.documentMessage.mimetype || '')) {
    return n.documentMessage
  }
  return null
}

function mimetypeDe(target) {
  return audioDe(target.message)?.mimetype || 'audio/mpeg'
}

function parsearOpciones(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  const tokens = sinPrefijo.split(/\s+/).filter(Boolean).slice(1)
  const voces = listarVoces().map((v) => v.nombre)

  const opciones = {
    voz: null,
    pitch: null,
    completo: false
  }

  for (const token of tokens) {
    const t = token.toLowerCase()
    if (['full', 'completo', 'cancion', 'canción', 'separar', 'mezclar'].includes(t)) {
      opciones.completo = true
      continue
    }
    if (/^[+-]?\d+$/.test(token)) {
      opciones.pitch = Number.parseInt(token, 10)
      continue
    }
    if (t.startsWith('--pitch=')) {
      const valor = Number.parseInt(t.split('=')[1], 10)
      if (Number.isFinite(valor)) opciones.pitch = valor
      continue
    }
    if (voces.includes(t)) opciones.voz = t
  }

  return opciones
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const cfg = configChangeVoice()
  const opciones = parsearOpciones(msg, p)

  const voz = opciones.voz
    ? listarVoces().find((v) => v.nombre === opciones.voz)
    : vozSeleccionada(jid)

  if (!voz) {
    return sock.sendMessage(jid, {
      text: `❌ No hay ningún modelo de voz instalado.\n\n` +
        `Coloca un modelo RVC en \`changevoice/modelos/<voz>/\` ` +
        `(.pth y .indice) y ejecuta \`bash changevoice/setup.sh\`.`
    }, { quoted: msg })
  }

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
      text: `🎤 *Cambiar voz → ${voz.nombre}*\n\n` +
        `Responde a una voz o audio con *${p}cambiarvoz*.\n\n` +
        `*Opciones:*\n` +
        `• *${p}cambiarvoz* — convierte la voz con la voz seleccionada.\n` +
        `• *${p}cambiarvoz miku* — usa Miku en esta conversión.\n` +
        `• *${p}cambiarvoz 12* — sube 12 semitonos (voz masculina).\n` +
        `• *${p}cambiarvoz full* — separa la canción, convierte la voz y la mezcla con el instrumental.\n\n` +
        `⏱️ Límite: *2:30 min* de audio por conversión.\n` +
        `🛑 Para detenerlo: *${p}cancelar*.\n\n` +
        `Voz actual: *${voz.nombre}*` +
        `${entornoInstalado() ? '' : '\n\n⚠️ Entorno no instalado. Ejecuta: `bash changevoice/setup.sh`'}`
    }, { quoted: msg })
  }

  try {
    await progreso('⬇️ Descargando audio...')
    const buffer = await descargarMediaConRespaldo(target, jid, sock)
    if (!buffer?.length) return progreso('❌ No se pudo descargar el audio.')

    const mimetype = mimetypeDe(target)
    const pitch = Number.isFinite(opciones.pitch) ? opciones.pitch : (Number(cfg.pitch) || 0)

    if (opciones.completo) {
      const maxSegundos = Number(cfg.maxSegundos) || 150
      const duracion = await duracionAudioBuffer(buffer, mimetype)
      if (duracion > maxSegundos + 0.05) {
        return progreso(
          `❌ El audio dura ${formatearDuracion(duracion)}.\n` +
          `El máximo para cambiar la voz es ${formatearDuracion(maxSegundos)} (2:30 min).`
        )
      }

      await progreso('🎼 Separando voz e instrumental...')
      const { voz: pistaVoz, instrumental } = await separarMusicaBuffer(buffer, { mimetype })

      await progreso(`🎤 Convirtiendo la voz a *${voz.nombre}*...\n` +
        '_En CPU puede tardar 1–2 minutos por cada 10 s de audio._')
      const convertida = await cambiarVozBuffer(pistaVoz, {
        voz,
        mimetype: 'audio/mpeg',
        pitch
      })

      await progreso('🎚️ Mezclando la voz convertida con el instrumental...')
      const mezcla = await mezclarVozConInstrumental(convertida.buffer, instrumental)

      await estado?.eliminar()
      return sock.sendMessage(jid, {
        audio: mezcla,
        mimetype: 'audio/mpeg',
        ptt: false,
        fileName: `cancion_${voz.nombre}.mp3`
      }, { quoted: msg })
    }

    await progreso(`🎤 Convirtiendo voz a *${voz.nombre}*...\n` +
      '_En CPU puede tardar 1–2 minutos por cada 10 s de audio._')
    const resultado = await cambiarVozBuffer(buffer, { voz, mimetype, pitch })

    await estado?.eliminar()
    return sock.sendMessage(jid, {
      audio: resultado.buffer,
      mimetype: 'audio/mpeg',
      ptt: false,
      fileName: `voz_${voz.nombre}.mp3`
    }, { quoted: msg })
  } catch (err) {
    if (err?.cancelado) {
      await estado?.eliminar()
      return
    }
    console.error('Error en comando cambiarvoz:', err)
    return progreso(`❌ No se pudo cambiar la voz.\n${err.message || err}`)
  }
}
