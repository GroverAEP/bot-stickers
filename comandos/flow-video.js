// .aivideo — Genera un video corto con Google Flow (gflow-cli).
//
// Usa la configuración más económica: omni-1.2-flash, 4 s y 360p. La
// generación lleva un tope duro de 5 créditos; si Flow cotiza más, gflow
// cancela antes de enviar y no se gasta nada.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  VIDEO_ASPECTOS,
  VIDEO_CREDITOS_MAX,
  VIDEO_DURACION,
  VIDEO_RESOLUCION,
  ajustesGflow,
  generarVideo,
  gflowDisponible
} from '../utils/gflow.js'
import {
  contextoMedia,
  normalizarMedia,
  objetivoMedia
} from '../utils/media-message.js'
import { descargarMediaConRespaldo } from '../utils/ultimo-media.js'
import { stickerAImagen } from '../utils/sticker-convert.js'
import { esTermux } from '../utils/entorno.js'
import { generarVideoHttp } from '../utils/generacion-http.js'

export const nombre = ['aivideo', 'iavideo', 'aiflow', 'flowvideo', 'vflow']

function textoDe(msg) {
  return msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || msg.message?.documentMessage?.caption
    || ''
}

function textoCitado(msg = {}) {
  const citado = contextoMedia(msg.message)?.quotedMessage
  if (!citado) return ''
  const m = normalizarMedia(citado)
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function ayuda(p) {
  return `🎬 *Video con Google Flow (AI)*\n\n` +
    `*Solo texto:*\n` +
    `• ${p}aivideo <descripción> [--horizontal]\n\n` +
    `*Con imagen de referencia:*\n` +
    `• Responde a una imagen con *${p}aivideo <movimiento>*\n` +
    `• O envía la imagen con el pie de foto *${p}aivideo <movimiento>*\n` +
    `_La imagen se anima con el prompt que escribas._\n\n` +
    `*Opciones:*\n` +
    `• *--horizontal* — video 16:9 (por defecto 9:16).\n` +
    `• *--referencia* — usa la imagen como referencia/ingrediente en vez de animarla.\n` +
    `• *--sin-imagen* — ignora la imagen citada y genera solo con texto.\n` +
    `• *--cuenta <perfil>* — elige la cuenta de Google Flow.\n\n` +
    `• Duración: *${VIDEO_DURACION} s* · Calidad: *${VIDEO_RESOLUCION}*\n` +
    `• Créditos máximos: *${VIDEO_CREDITOS_MAX}*\n\n` +
    `Ejemplo: *${p}aivideo un gato astronauta flotando en el espacio*\n` +
    `Ejemplo con imagen: responde a una foto con *${p}aivideo movimiento suave de cámara*`
}

function parsear(texto, prefijo) {
  const limpio = String(texto || '').trim()
  const sinPrefijo = limpio.startsWith(prefijo) ? limpio.slice(prefijo.length).trim() : limpio
  const tokens = sinPrefijo.split(/\s+/).filter(Boolean)
  tokens.shift() // nombre del comando

  const palabras = []
  let aspecto = '9:16'
  let cuenta = ''
  let modo = 'auto'
  let ignorarImagen = false

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    const clave = token.toLowerCase()

    if (['--referencia', '--ref', '-r'].includes(clave)) {
      modo = 'r2v'
      continue
    }
    if (['--animar', '--i2v', '--frame'].includes(clave)) {
      modo = 'i2v'
      continue
    }
    if (['--sin-imagen', '--texto', '--t2v'].includes(clave)) {
      ignorarImagen = true
      continue
    }
    if (['--horizontal', '--landscape', '-h'].includes(clave)) {
      aspecto = '16:9'
      continue
    }
    if (['--vertical', '--portrait', '-v'].includes(clave)) {
      aspecto = '9:16'
      continue
    }
    if (clave === '--aspecto' || clave === '--aspect') {
      const valor = tokens[++i]
      if (VIDEO_ASPECTOS.includes(valor)) aspecto = valor
      continue
    }
    if (clave.startsWith('--aspecto=') || clave.startsWith('--aspect=')) {
      const valor = token.split('=').slice(1).join('=')
      if (VIDEO_ASPECTOS.includes(valor)) aspecto = valor
      continue
    }
    if (clave === '--cuenta' || clave === '--perfil') {
      cuenta = tokens[++i] || ''
      continue
    }
    if (clave.startsWith('--cuenta=')) {
      cuenta = token.split('=').slice(1).join('=')
      continue
    }

    palabras.push(token)
  }

  return { prompt: palabras.join(' ').trim(), aspecto, cuenta, modo, ignorarImagen }
}

function extensionDe(mimetype = '') {
  if (/jpe?g/i.test(mimetype)) return 'jpg'
  if (/webp/i.test(mimetype)) return 'webp'
  if (/gif/i.test(mimetype)) return 'gif'
  return 'png'
}

/** Imagen citada o enviada como pie de foto con el comando. */
function imagenObjetivo(msg) {
  const { target } = objetivoMedia(msg)
  const m = normalizarMedia(target.message)

  if (m.imageMessage) {
    return { target, tipo: 'imagen', mimetype: m.imageMessage.mimetype || 'image/png' }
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

  return null
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const cfg = ajustesGflow()

  const { prompt, aspecto, cuenta, modo, ignorarImagen } = parsear(textoDe(msg), p)

  const imagen = ignorarImagen ? null : imagenObjetivo(msg)
  let promptFinal = prompt
  if (!promptFinal && imagen) {
    promptFinal = 'Anima la imagen de forma natural, con movimiento suave de cámara.'
  }
  if (!promptFinal) promptFinal = textoCitado(msg).trim()

  if (!promptFinal) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const estado = await crearEstado(
    sock,
    jid,
    imagen
      ? '🎬 Animando la imagen de referencia...'
      : `🎬 Generando video...\n\n` +
        `_${VIDEO_DURACION} s · ${VIDEO_RESOLUCION} · máx. ${VIDEO_CREDITOS_MAX} créditos_`,
    msg
  )

  let rutaRef = null
  let bufferRef = null
  let mimeRef = imagen?.mimetype || 'image/png'

  try {
    if (imagen) {
      let buffer = await descargarMediaConRespaldo(imagen.target, jid, sock)
      if (!buffer?.length) {
        return estado.editar('❌ No pude descargar la imagen de referencia.')
      }
      if (imagen.tipo === 'sticker') {
        const convertida = await stickerAImagen(buffer)
        if (!convertida) {
          return estado.editar('❌ No pude convertir el sticker a imagen.')
        }
        buffer = convertida
        mimeRef = 'image/png'
      }

      bufferRef = buffer
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      rutaRef = path.join(os.tmpdir(), `aivideo_ref_${id}.${extensionDe(mimeRef)}`)
      fs.writeFileSync(rutaRef, buffer)
    }

    // En Termux, gflow/Furryzone no pueden usar Chromium: se genera por HTTP.
    const usarHttp = esTermux() || !(await gflowDisponible())
    const opcionesComunes = {
      prompt: promptFinal,
      aspecto,
      timeout: Math.max(600, cfg.esperaSegundos) * 1000
    }

    let resultado
    if (usarHttp) {
      resultado = await generarVideoHttp({
        ...opcionesComunes,
        referencia: bufferRef,
        mimetypeReferencia: mimeRef
      })
    } else {
      resultado = await generarVideo({
        prompt: promptFinal,
        aspecto,
        cuenta: cuenta || cfg.cuenta,
        referencia: rutaRef || '',
        modo: modo === 'r2v' && rutaRef ? 'r2v' : 'auto',
        timeoutMs: Math.max(600, cfg.esperaSegundos) * 1000,
        prefijo: p
      })

      // Si gflow no puede arrancar Chromium, se reintenta por HTTP.
      if (!resultado.ok && /no está instalado|ENOENT|Chromium|Playwright/i.test(resultado.error || '')) {
        resultado = await generarVideoHttp({
          ...opcionesComunes,
          referencia: bufferRef,
          mimetypeReferencia: mimeRef
        })
      }
    }

    if (!resultado.ok || !resultado.video) {
      return estado.editar(resultado.error || '❌ No se pudo generar el video.')
    }

    await estado.eliminar()

    const creditos = resultado.creditos == null
      ? ''
      : ` · ${resultado.creditos} ${resultado.creditos === 1 ? 'crédito' : 'créditos'}`
    const via = resultado.proveedor === 'pollinations' ? ' · vía Pollinations' : ''
    const caption = `🎬 Video generado${creditos}${via}`

    return sock.sendMessage(jid, {
      video: resultado.video.buffer,
      mimetype: 'video/mp4',
      caption
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando aivideo:', err)
    return estado.editar(`❌ Error al generar el video.\n${err.message || err}`)
  } finally {
    if (rutaRef) {
      try { fs.unlinkSync(rutaRef) } catch {}
    }
  }
}
