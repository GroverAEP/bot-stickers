// .img / .imagen — Genera imágenes desde un texto con Google Flow (gflow-cli).
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  ASPECTOS,
  MODELOS,
  ajustesGflow,
  generarImagen
} from '../utils/gflow.js'
import { contextoMedia, normalizarMedia } from '../utils/media-message.js'

export const nombre = ['img', 'imagen', 'imagina', 't2i', 'generar']

function textoDe(msg) {
  return msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || msg.message?.documentMessage?.caption
    || ''
}

function textoCitado(msg) {
  const ctx = contextoMedia(msg.message)
  const c = ctx?.quotedMessage
  if (!c) return ''
  const m = normalizarMedia(c)
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || ''
}

function ayuda(p) {
  return `🎨 *Generar imagen con Google Flow*\n\n` +
    `*Uso:* ${p}img <descripción>\n` +
    `Ejemplo: ${p}img un gato astronauta estilo kawaii, fondo blanco\n\n` +
    `*Opciones:*\n` +
    `• ${p}img <texto> --aspecto 16:9\n` +
    `• ${p}img <texto> --modelo nano-pro\n` +
    `• ${p}img <texto> -n 2  (1 a 4 imágenes)\n` +
    `• ${p}img <texto> --cuenta <perfil>\n\n` +
    `Aspectos: ${ASPECTOS.join(', ')}\n` +
    `Modelos: ${MODELOS.join(', ')}\n\n` +
    `_También puedes responder a un texto con ${p}img._\n` +
    `_Si Google rechaza el prompt por políticas, acórtalo o describe una sola persona._\n` +
    `_Configura la cuenta con ${p}ajustes gflow._`
}

/**
 * Separa el prompt de las opciones. Acepta tanto --aspecto 16:9 como -n 2.
 */
function parsear(texto, p, cfg) {
  const sinPrefijo = texto.trim().startsWith(p)
    ? texto.trim().slice(p.length).trim()
    : texto.trim()
  const tokens = sinPrefijo.split(/\s+/).filter(Boolean)
  tokens.shift() // nombre del comando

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

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const cfg = ajustesGflow()

  let { prompt, aspecto, modelo, cantidad, cuenta } = parsear(textoDe(msg), p, cfg)
  if (!prompt) prompt = textoCitado(msg).trim()

  if (!prompt) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const estado = await crearEstado(
    sock,
    jid,
    `🎨 Generando imagen...\n\n_${prompt.slice(0, 200)}_\n\n_Puede tardar un momento._`,
    msg
  )

  try {
    const enviadas = new Set()

    // Se entrega cada imagen en cuanto gflow la escribe en disco.
    const entregar = async (imagen) => {
      if (enviadas.size === 0) await estado.eliminar()
      const caption = enviadas.size === 0
        ? `🎨 *Imagen generada* · ${modelo} · ${aspecto}` +
          (cantidad > 1 ? `\n_${cantidad} variantes_` : '')
        : ''
      await sock.sendMessage(jid, {
        image: imagen.buffer,
        mimetype: imagen.mimetype || 'image/png',
        caption
      }, { quoted: msg })
      enviadas.add(imagen.nombre)
    }

    const resultado = await generarImagen({
      prompt,
      aspecto,
      modelo,
      cantidad,
      cuenta,
      prefijo: p,
      timeoutMs: cfg.esperaSegundos * 1000,
      onImagen: entregar
    })

    if (!resultado.ok && !enviadas.size) {
      return estado.editar(`❌ No se pudo generar la imagen.\n\n${resultado.error || ''}`.trim())
    }

    // Por si alguna imagen no se detectó durante la generación.
    for (const imagen of resultado.imagenes) {
      if (!enviadas.has(imagen.nombre)) await entregar(imagen)
    }
  } catch (err) {
    console.error('Error en comando imagen:', err)
    return estado.editar(`❌ Error al generar la imagen.\n${err.message || err}`)
  }
}
