// .aivideo — Genera un video corto con Google Flow (gflow-cli).
//
// Usa la configuración más económica: omni-1.2-flash, 4 s y 360p. La
// generación lleva un tope duro de 5 créditos; si Flow cotiza más, gflow
// cancela antes de enviar y no se gasta nada.
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  VIDEO_ASPECTOS,
  VIDEO_CREDITOS_MAX,
  VIDEO_DURACION,
  VIDEO_RESOLUCION,
  ajustesGflow,
  generarVideo
} from '../utils/gflow.js'

export const nombre = ['aivideo', 'aiflow', 'flowvideo', 'vflow']

function textoDe(msg) {
  return msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || msg.message?.documentMessage?.caption
    || ''
}

function ayuda(p) {
  return `🎬 *Video con Google Flow (AI)*\n\n` +
    `Genera un clip corto desde una descripción.\n` +
    `_Uso: ${p}aivideo <descripción> [--horizontal] [--cuenta <perfil>]_\n\n` +
    `• Duración: *${VIDEO_DURACION} s* · Calidad: *${VIDEO_RESOLUCION}*\n` +
    `• Créditos máximos: *${VIDEO_CREDITOS_MAX}*\n` +
    `• Por defecto es vertical (9:16); usa *--horizontal* para 16:9.\n\n` +
    `Ejemplo: *${p}aivideo un gato astronauta flotando en el espacio*`
}

function parsear(texto, prefijo) {
  const limpio = String(texto || '').trim()
  const sinPrefijo = limpio.startsWith(prefijo) ? limpio.slice(prefijo.length).trim() : limpio
  const tokens = sinPrefijo.split(/\s+/).filter(Boolean)

  const palabras = []
  let aspecto = '9:16'
  let cuenta = ''

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    const clave = token.toLowerCase()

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

  return { prompt: palabras.join(' ').trim(), aspecto, cuenta }
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const cfg = ajustesGflow()

  const { prompt, aspecto, cuenta } = parsear(textoDe(msg), p)
  if (!prompt) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const estado = await crearEstado(
    sock,
    jid,
    `🎬 Generando video...\n\n` +
      `_${VIDEO_DURACION} s · ${VIDEO_RESOLUCION} · máx. ${VIDEO_CREDITOS_MAX} créditos_`,
    msg
  )

  try {
    const resultado = await generarVideo({
      prompt,
      aspecto,
      cuenta: cuenta || cfg.cuenta,
      timeoutMs: Math.max(600, cfg.esperaSegundos) * 1000,
      prefijo: p
    })

    if (!resultado.ok || !resultado.video) {
      return estado.editar(resultado.error || '❌ No se pudo generar el video.')
    }

    await estado.eliminar()

    const creditos = resultado.creditos == null
      ? ''
      : ` · ${resultado.creditos} ${resultado.creditos === 1 ? 'crédito' : 'créditos'}`
    const caption = `🎬 Video generado${creditos}`

    return sock.sendMessage(jid, {
      video: resultado.video.buffer,
      mimetype: 'video/mp4',
      caption
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando aivideo:', err)
    return estado.editar(`❌ Error al generar el video.\n${err.message || err}`)
  }
}
