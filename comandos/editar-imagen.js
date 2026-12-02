// .editar / .i2i — Edita o transforma una imagen con Google Flow (gflow-cli).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  ASPECTOS,
  MODELOS,
  ajustesGflow,
  editarImagen
} from '../utils/gflow.js'
import {
  normalizarMedia,
  objetivoMedia
} from '../utils/media-message.js'
import {
  descargarMediaConRespaldo,
  obtenerUltimoMedia
} from '../utils/ultimo-media.js'
import { stickerAImagen } from '../utils/sticker-convert.js'

export const nombre = ['editar', 'edit', 'i2i', 'editarimg', 'editar-imagen']

const MAX_BYTES = 20 * 1024 * 1024

function textoDe(msg) {
  return msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || msg.message?.documentMessage?.caption
    || ''
}

function ayuda(p) {
  return `🖌️ *Editar imagen con Google Flow*\n\n` +
    `Responde a una imagen (o envíala con el comando) y escribe qué cambiar.\n\n` +
    `*Uso:* ${p}editar <instrucción>\n` +
    `Ejemplo: ${p}editar cambia solo el fondo por una playa al atardecer, mantén el resto igual\n\n` +
    `*Opciones:*\n` +
    `• ${p}editar <texto> --aspecto 16:9\n` +
    `• ${p}editar <texto> --modelo nano-pro\n` +
    `• ${p}editar <texto> -n 2  (1 a 4 variantes)\n` +
    `• ${p}editar <texto> --cuenta <perfil>\n\n` +
    `Aspectos: ${ASPECTOS.join(', ')}\n` +
    `Modelos: ${MODELOS.join(', ')}\n\n` +
    `_i2i no edita píxeles exactos: genera una imagen nueva guiada por tu referencia._\n` +
    `_Si Google rechaza la instrucción por políticas, acórtala o indica un solo cambio._\n` +
    `_Configura la cuenta con ${p}ajustes gflow._`
}

function parsear(texto, p, cfg) {
  const sinPrefijo = texto.trim().startsWith(p)
    ? texto.trim().slice(p.length).trim()
    : texto.trim()
  const tokens = sinPrefijo.split(/\s+/).filter(Boolean)
  tokens.shift()

  let aspecto = cfg.aspecto
  let modelo = cfg.modelo
  let cantidad = cfg.cantidad
  let cuenta = cfg.cuenta
  const palabras = []

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    const low = t.toLowerCase()
    const siguiente = () => tokens[i + 1]

    if (['--aspecto', '--aspect', '-a'].includes(low)) {
      const v = siguiente()
      if (v && ASPECTOS.includes(v)) { aspecto = v; i++ }
      continue
    }
    if (['--modelo', '--model', '-m'].includes(low)) {
      const v = siguiente()
      if (v && MODELOS.includes(v)) { modelo = v; i++ }
      continue
    }
    if (['--cantidad', '--count', '-n'].includes(low)) {
      const n = Number(siguiente())
      if (Number.isInteger(n) && n >= 1 && n <= 4) { cantidad = n; i++ }
      continue
    }
    if (['--cuenta', '--profile', '-p'].includes(low)) {
      const v = siguiente()
      if (v) { cuenta = v; i++ }
      continue
    }
    palabras.push(t)
  }

  return { prompt: palabras.join(' ').trim(), aspecto, modelo, cantidad, cuenta }
}

function extensionDe(mimetype = '') {
  if (/jpe?g/i.test(mimetype)) return 'jpg'
  if (/webp/i.test(mimetype)) return 'webp'
  if (/gif/i.test(mimetype)) return 'gif'
  return 'png'
}

/** Devuelve la imagen objetivo: citada, adjunta o el último medio del chat. */
function imagenObjetivo(msg) {
  const { target } = objetivoMedia(msg)
  const m = normalizarMedia(target.message)

  if (m.imageMessage) {
    return {
      target,
      tipo: 'imagen',
      mimetype: m.imageMessage.mimetype || 'image/png'
    }
  }
  if (m.stickerMessage) {
    return { target, tipo: 'sticker', mimetype: 'image/png' }
  }
  if (m.documentMessage && /^image\//i.test(m.documentMessage.mimetype || '')) {
    return {
      target,
      tipo: 'imagen',
      mimetype: m.documentMessage.mimetype || 'image/png'
    }
  }

  // Si la orden no cita ni adjunta imagen, usa la última imagen del chat.
  const ultimo = obtenerUltimoMedia(msg.key?.remoteJid)
  if (ultimo?.message?.imageMessage) {
    return {
      target: { key: ultimo.key, message: ultimo.message },
      tipo: 'imagen',
      mimetype: ultimo.message.imageMessage.mimetype || 'image/png'
    }
  }

  return null
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const cfg = ajustesGflow()

  const { prompt, aspecto, modelo, cantidad, cuenta } = parsear(textoDe(msg), p, cfg)
  if (!prompt) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const objetivo = imagenObjetivo(msg)
  if (!objetivo) {
    return sock.sendMessage(jid, {
      text: `⚠️ No encontré una imagen para editar.\n\n` +
        `Responde a una imagen con *${p}editar <instrucción>* o envíala como pie de foto.\n\n${ayuda(p)}`
    }, { quoted: msg })
  }

  const estado = await crearEstado(
    sock,
    jid,
    `🖌️ Preparando edición...\n\n_${prompt.slice(0, 200)}_\n\n_Puede tardar un momento._`,
    msg
  )

  let rutaRef = null
  try {
    await estado.editar('⬇️ Descargando imagen de referencia...')
    let buffer = await descargarMediaConRespaldo(objetivo.target, jid, sock)
    if (!buffer?.length) {
      return estado.editar('❌ No pude descargar la imagen de referencia.')
    }

    if (objetivo.tipo === 'sticker') {
      await estado.editar('🖼️ Convirtiendo sticker a imagen...')
      const convertida = await stickerAImagen(buffer)
      if (!convertida) {
        return estado.editar('❌ No pude convertir el sticker a imagen.')
      }
      buffer = convertida
    }

    if (buffer.length > MAX_BYTES) {
      return estado.editar('❌ La imagen supera el límite de 20 MB de Google Flow.')
    }

    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    rutaRef = path.join(os.tmpdir(), `gflow_ref_${id}.${extensionDe(objetivo.mimetype)}`)
    fs.writeFileSync(rutaRef, buffer)

    await estado.editar(
      `🎨 Editando imagen...\n\n_${prompt.slice(0, 200)}_\n\n_Puede tardar un momento._`
    )

    const enviadas = new Set()
    const entregar = async (imagen) => {
      if (enviadas.size === 0) await estado.eliminar()
      const caption = enviadas.size === 0
        ? `🖌️ *Imagen editada* · ${modelo} · ${aspecto}` +
          (cantidad > 1 ? `\n_${cantidad} variantes_` : '')
        : ''
      await sock.sendMessage(jid, {
        image: imagen.buffer,
        mimetype: imagen.mimetype || 'image/png',
        caption
      }, { quoted: msg })
      enviadas.add(imagen.nombre)
    }

    const resultado = await editarImagen({
      prompt,
      referencia: rutaRef,
      aspecto,
      modelo,
      cantidad,
      cuenta,
      prefijo: p,
      timeoutMs: cfg.esperaSegundos * 1000,
      onImagen: entregar
    })

    if (!resultado.ok && !enviadas.size) {
      return estado.editar(`❌ No se pudo editar la imagen.\n\n${resultado.error || ''}`.trim())
    }

    for (const imagen of resultado.imagenes) {
      if (!enviadas.has(imagen.nombre)) await entregar(imagen)
    }
  } catch (err) {
    console.error('Error en comando editar imagen:', err)
    return estado.editar(`❌ Error al editar la imagen.\n${err.message || err}`)
  } finally {
    if (rutaRef) {
      try { fs.unlinkSync(rutaRef) } catch {}
    }
  }
}
