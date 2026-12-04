// .furryzone — Genera imágenes furry con Perchance / Furchance.
//
// Usa Chromium + Playwright (furryzone_gen.py), escribe el prompt, elige el
// estilo opcional y pulsa el botón real #generateButtonEl. Devuelve la imagen
// generada por el proxy de Perchance.
import fs from 'fs'
import os from 'os'
import path from 'path'
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import { contextoMedia, normalizarMedia } from '../utils/media-message.js'
import {
  ejecutarFurryzone,
  formatearEstilos,
  listarEstilosFurryzone
} from '../utils/furryzone.js'
import { esTermux } from '../utils/entorno.js'
import { generarImagenHttp } from '../utils/generacion-http.js'

export const nombre = [
  'furryzone',
  'furry',
  'fz',
  'furrygen',
  'furryimage',
  'furrigen'
]

const MAX_PROMPT = 4000
const MAX_IMAGENES = 10

// Solo una generación a la vez: Chromium consume bastante memoria.
let cola = Promise.resolve()

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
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
  return `🦊 *FURRYZONE — Generación de IA*\n\n` +
    `*Generar imagen:*\n` +
    `• ${p}furryzone <descripción>\n` +
    `• ${p}furry <descripción>\n` +
    `• ${p}fz <descripción>\n\n` +
    `*Ejemplo:*\n` +
    `${p}furry un zorro rojo con sombrero de mago, fondo blanco\n\n` +
    `*Opciones:*\n` +
    `• *--estilo "<nombre>"* — elige un estilo artístico.\n` +
    `• *--neg "<texto>"* — prompt negativo.\n` +
    `• *--n <cantidad>* — genera varias imágenes (1-${MAX_IMAGENES}).\n` +
    `• *--nsfw* — activa contenido 18+ (Content Label 18+).\n` +
    `_Entrecomilla los valores con espacios._\n\n` +
    `*Ejemplo con cantidad:*\n` +
    `${p}fz un lobo con bufanda --n 4\n\n` +
    `*Estilos:*\n` +
    `• ${p}furrystyles — lista de estilos disponibles.\n` +
    `• ${p}furrystyles kawaii — filtra por nombre.\n\n` +
    `_También puedes responder a un texto con ${p}furryzone._\n` +
    `_Motor: Perchance / Furchance con Chromium (Playwright)._\n` +
    `_En Termux se usa automáticamente el respaldo HTTP de Pollinations (sin Chromium)._`
}

/** Divide respetando comillas simples/dobles para valores con espacios. */
function tokenizarFurryzone(texto) {
  const tokens = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  let m
  while ((m = re.exec(texto)) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3])
  }
  return tokens
}

/**
 * Separa el prompt de las opciones.
 *
 * Cada opción toma UN valor; si el valor tiene espacios hay que entrecomillarlo:
 *   .furryzone un zorro rojo --estilo "Furry - Kawaii Fusion" --neg "borroso"
 *
 * Así el orden da igual y el prompt nunca se come las opciones (ni al revés).
 */
export function parsearFurryzone(texto, prefijo) {
  const limpio = String(texto || '').trim()
  const sinPrefijo = limpio.startsWith(prefijo) ? limpio.slice(prefijo.length).trim() : limpio
  const tokens = tokenizarFurryzone(sinPrefijo)
  tokens.shift() // nombre del comando

  let estilo = ''
  let negativo = ''
  let cantidad = 1
  let nsfw = false
  const palabras = []

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    const low = token.toLowerCase()

    if (['--nsfw', '--18', '--18+', '--adult', '-nsfw'].includes(low)) {
      nsfw = true
      continue
    }

    if (['--n', '--num', '--count', '--cantidad', '-n'].includes(low)) {
      const valor = tokens[i + 1]
      if (valor !== undefined && !valor.startsWith('--')) {
        const n = parseInt(valor, 10)
        if (Number.isFinite(n)) cantidad = Math.min(Math.max(n, 1), MAX_IMAGENES)
        i++
      }
      continue
    }

    if (['--estilo', '--style', '-e'].includes(low)) {
      const valor = tokens[i + 1]
      if (valor !== undefined && !valor.startsWith('--')) {
        estilo = valor.trim()
        i++
      }
      continue
    }

    if (['--neg', '--negative', '--negativo'].includes(low)) {
      const valor = tokens[i + 1]
      if (valor !== undefined && !valor.startsWith('--')) {
        negativo = valor.trim()
        i++
      }
      continue
    }

    palabras.push(token)
  }

  const prompt = palabras.join(' ').trim()

  return { prompt, estilo, negativo, cantidad, nsfw }
}

function limpiarTemporal(ruta) {
  if (!ruta) return
  try { fs.rmSync(ruta, { force: true }) } catch {}
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const texto = textoDe(msg)
  const opciones = parsearFurryzone(texto, p)

  // Subcomando rápido: lista de estilos.
  if (['estilos', 'styles', 'lista', 'list', 'estilo', 'style'].includes(opciones.prompt.toLowerCase())) {
    const estado = await crearEstado(sock, jid, '🦊 Consultando estilos de Furryzone...', msg)
    try {
      const estilos = await listarEstilosFurryzone()
      return estado.editar(formatearEstilos(estilos))
    } catch (err) {
      return estado.editar(`❌ No pude obtener los estilos.\n${err.message || err}`)
    }
  }

  let prompt = opciones.prompt
  if (!prompt) prompt = textoCitado(msg).trim()

  if (!prompt) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  if (prompt.length > MAX_PROMPT) {
    return sock.sendMessage(jid, {
      text: `❌ El prompt es muy largo (${prompt.length}/${MAX_PROMPT} caracteres).`
    }, { quoted: msg })
  }

  const cantidad = opciones.cantidad || 1

  const estado = await crearEstado(
    sock,
    jid,
    cantidad > 1
      ? `🦊 *Furryzone* abriendo el generador...\n_Se generarán ${cantidad} imágenes. Esto puede tardar varios minutos._`
      : '🦊 *Furryzone* abriendo el generador...\n_Esto puede tardar entre 20 y 60 segundos._',
    msg
  )

  const base = path.join(
    os.tmpdir(),
    `furryzone_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`
  )
  const salida = base

  // Prompt combinado para el respaldo HTTP (el estilo se describe en texto).
  const promptHttp = [
    prompt,
    opciones.estilo ? `estilo ${opciones.estilo}` : '',
    'furry art, personaje antropomórfico'
  ].filter(Boolean).join(', ')

  const generarPorHttp = async () => {
    const res = await generarImagenHttp({
      prompt: promptHttp,
      negativo: opciones.negativo,
      cantidad,
      aspecto: '1:1'
    })
    if (!res.ok) return { ok: false, error: res.error }
    return {
      ok: true,
      style: opciones.estilo,
      nsfw: opciones.nsfw,
      imagenes: res.imagenes.map((img) => ({
        buffer: img.buffer,
        mime: img.mimetype
      }))
    }
  }

  const tarea = async () => {
    const usarHttp = esTermux()
    await estado.editar(
      usarHttp
        ? `🎨 Generando ${cantidad > 1 ? `${cantidad} imágenes` : 'la imagen'} por HTTP...\n_Respaldo sin Chromium para Termux._`
        : cantidad > 1
          ? `🎨 Generando ${cantidad} imágenes...\n_El navegador está pulsando Generate ${cantidad} veces. Espera un momento._`
          : '🎨 Generando la imagen...\n_El navegador está pulsando Generate. Espera un momento._'
    )

    let resultado
    if (usarHttp) {
      resultado = await generarPorHttp()
    } else {
      const timeoutMs = 120000 + cantidad * 190000
      resultado = await ejecutarFurryzone({
        prompt,
        negative: opciones.negativo,
        style: opciones.estilo,
        output: salida,
        count: cantidad,
        nsfw: opciones.nsfw
      }, { timeoutMs })

      if (!resultado.ok && /Chromium|Playwright|python|ENOENT|browser/i.test(resultado.error || '')) {
        resultado = await generarPorHttp()
      }
    }

    if (!resultado.ok) {
      limpiarTemporal(salida)
      const detalle = String(resultado.error || 'Error desconocido').trim()
      await estado.editar(
        `❌ No pude generar la imagen.\n\n${detalle}\n\n` +
        `_En Termux se usa el respaldo HTTP automáticamente._\n` +
        `_En PC, si falta Playwright: pip install playwright && python3 -m playwright install chromium_`
      )
      return
    }

    const imagenes = Array.isArray(resultado.imagenes) && resultado.imagenes.length
      ? resultado.imagenes
      : (Array.isArray(resultado.images) && resultado.images.length
        ? resultado.images.map((i) => ({ path: i.path, mime: i.mime }))
        : (resultado.path ? [{ path: resultado.path, mime: resultado.mime }] : []))

    if (!imagenes.length) {
      limpiarTemporal(salida)
      await estado.editar('❌ El generador no devolvió ninguna imagen. Intenta de nuevo.')
      return
    }

    const cabecera = [
      '🦊 *Furryzone*',
      `• Prompt: ${prompt.length > 220 ? prompt.slice(0, 217) + '…' : prompt}`,
      resultado.style ? `• Estilo: ${resultado.style}` : '',
      opciones.negativo ? `• Negativo: ${opciones.negativo.slice(0, 120)}` : '',
      resultado.nsfw ? '• Contenido: 🔞 18+' : '',
      imagenes.length > 1 ? `• Imágenes: ${imagenes.length}/${cantidad}` : ''
    ].filter(Boolean).join('\n')

    await estado.editar('✅ Imagen generada. Enviando...')
    await estado.eliminar()

    for (let i = 0; i < imagenes.length; i++) {
      const imagen = imagenes[i]
      let buffer = imagen.buffer
      if (!buffer) {
        try {
          buffer = fs.readFileSync(imagen.path)
        } catch (err) {
          console.error('No pude leer la imagen generada:', imagen.path, err.message)
          limpiarTemporal(imagen.path)
          continue
        }
      }

      const caption = imagenes.length === 1
        ? cabecera
        : `${cabecera}\n• Imagen ${i + 1}/${imagenes.length}`

      try {
        await sock.sendMessage(jid, {
          image: buffer,
          mimetype: imagen.mime || imagen.mimetype || 'image/jpeg',
          caption
        }, { quoted: i === 0 ? msg : undefined })
      } catch (err) {
        console.error('No pude enviar la imagen generada:', err.message)
      } finally {
        limpiarTemporal(imagen.path)
      }
    }
  }

  const ejecucion = cola.then(tarea).catch(async (err) => {
    console.error('Error en comando furryzone:', err)
    limpiarTemporal(salida)
    await estado.editar(`❌ Error al generar la imagen.\n${err.message || err}`)
  })
  cola = ejecucion.catch(() => {})
  return ejecucion
}
