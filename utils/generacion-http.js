// Respaldo HTTP para generar imágenes y videos sin Chromium/Playwright.
//
// Pensado para Termux y equipos donde gflow-cli/Furryzone no pueden usar
// Chromium. Usa Pollinations:
//   • Imágenes: endpoint público legacy (no requiere clave).
//   • Video: requiere una clave de Pollinations (gratuita) en
//     POLLINATIONS_API_KEY o en config.generacionHttp.pollinationsKey.
//
// No sustituye a gflow cuando está disponible; los comandos lo usan como
// fallback automático.
import config from '../config.js'

const IMAGE_BASE = 'https://image.pollinations.ai/prompt/'
const GEN_BASE = 'https://gen.pollinations.ai'
const MEDIA_UPLOAD = 'https://media.pollinations.ai/upload'

function cfg() {
  return config.generacionHttp || {}
}

export function clavePollinations() {
  return String(
    process.env.POLLINATIONS_API_KEY ||
    process.env.POLLINATIONS_TOKEN ||
    cfg().pollinationsKey ||
    ''
  ).trim()
}

export function hayClavePollinations() {
  return Boolean(clavePollinations())
}

function timeoutMs(valor, porDefecto) {
  const n = Number(valor)
  return Number.isFinite(n) && n > 0 ? n : porDefecto
}

async function pedir(url, opciones = {}, ms = 180000) {
  const control = new AbortController()
  const temporizador = setTimeout(() => control.abort(), ms)
  try {
    return await fetch(url, { ...opciones, signal: control.signal })
  } finally {
    clearTimeout(temporizador)
  }
}

const DIMENSIONES = {
  '1:1': [1024, 1024],
  '16:9': [1280, 720],
  '9:16': [720, 1280],
  '4:3': [1024, 768],
  '3:4': [768, 1024]
}

function dimensiones(aspecto = '1:1') {
  return DIMENSIONES[aspecto] || DIMENSIONES['1:1']
}

function extDeMime(mime = '') {
  if (/jpe?g/i.test(mime)) return 'jpg'
  if (/webp/i.test(mime)) return 'webp'
  if (/gif/i.test(mime)) return 'gif'
  return 'png'
}

function esperaDeReintento(texto, res) {
  const cabecera = Number(res.headers.get('retry-after'))
  if (Number.isFinite(cabecera) && cabecera > 0) return Math.min(70000, cabecera * 1000)
  const m = String(texto || '').match(/retry after\s+(\d+)\s*s/i)
  if (m) return Math.min(70000, (Number(m[1]) + 2) * 1000)
  return 12000
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

/** Una petición de imagen con reintentos para los límites gratuitos. */
async function pedirImagen(url, headers, ms) {
  let ultimo = { error: 'Sin respuesta de Pollinations.' }

  for (let intento = 0; intento < 3; intento++) {
    try {
      const res = await pedir(url, { headers }, ms)
      const tipo = res.headers.get('content-type') || ''

      if (res.ok && /^image\//i.test(tipo)) {
        const buffer = Buffer.from(await res.arrayBuffer())
        if (buffer.length) {
          return {
            ok: true,
            mimetype: tipo.split(';')[0] || 'image/jpeg',
            buffer
          }
        }
        ultimo = { error: 'Pollinations devolvió una imagen vacía.' }
        continue
      }

      let detalle = ''
      try { detalle = (await res.text()).slice(0, 500) } catch {}

      // 402 FREE_LIMIT / 503 / 429: esperar el tiempo indicado y reintentar.
      if ([402, 429, 503].includes(res.status) && intento < 2) {
        await dormir(esperaDeReintento(detalle, res))
        continue
      }

      return {
        ok: false,
        error: `Pollinations respondió ${res.status}${detalle ? `: ${detalle}` : ''}`
      }
    } catch (err) {
      ultimo = {
        error: err?.name === 'AbortError'
          ? 'Pollinations tardó demasiado en responder.'
          : (err?.message || String(err))
      }
      if (intento < 2) await dormir(3000)
    }
  }

  return { ok: false, error: ultimo.error }
}

/**
 * Genera imágenes con Pollinations.
 * Devuelve { ok, imagenes: [{ nombre, mimetype, buffer }], error }.
 *
 * Con clave usa gen.pollinations.ai (sin el límite gratuito de 1 imagen/45 s).
 * Sin clave usa el endpoint público legacy y reintenta cuando aplica el límite.
 */
export async function generarImagenHttp({
  prompt,
  aspecto = '1:1',
  cantidad = 1,
  negativo = '',
  semilla = null,
  onImagen = null,
  timeout = null
} = {}) {
  const texto = String(prompt || '').trim()
  if (!texto) return { ok: false, imagenes: [], error: 'El prompt está vacío.' }

  const [ancho, alto] = dimensiones(aspecto)
  const modelo = String(
    process.env.POLLINATIONS_IMAGE_MODEL || cfg().imagenModelo || 'flux'
  ).trim() || 'flux'
  const key = clavePollinations()
  const n = Math.min(4, Math.max(1, Number(cantidad) || 1))
  const ms = timeoutMs(timeout, 180000)
  const imagenes = []
  let ultimoError = ''

  for (let i = 0; i < n; i++) {
    const seed = Number.isInteger(semilla)
      ? semilla + i
      : Math.floor(Math.random() * 2147483647)
    const params = new URLSearchParams({
      width: String(ancho),
      height: String(alto),
      model: modelo,
      nologo: 'true',
      seed: String(seed)
    })
    if (negativo) params.set('negative_prompt', negativo)

    const base = key ? `${GEN_BASE}/image/` : IMAGE_BASE
    const url = `${base}${encodeURIComponent(texto)}?${params}`
    const headers = key ? { Authorization: `Bearer ${key}` } : {}
    const res = await pedirImagen(url, headers, ms)

    if (!res.ok) {
      ultimoError = res.error
      continue
    }

    const imagen = {
      nombre: `pollinations_${seed}.${extDeMime(res.mimetype)}`,
      mimetype: res.mimetype,
      buffer: res.buffer
    }
    imagenes.push(imagen)
    if (typeof onImagen === 'function') {
      try { await onImagen(imagen, imagenes.length) } catch {}
    }
  }

  if (!imagenes.length) {
    return {
      ok: false,
      imagenes: [],
      error: `No pude generar la imagen por HTTP.\n${ultimoError || 'Sin detalle.'}`
    }
  }

  return {
    ok: true,
    imagenes,
    error: null,
    aviso: imagenes.length < n ? ultimoError || null : null,
    proveedor: 'pollinations'
  }
}

/** Sube una imagen a Pollinations y devuelve una URL pública temporal. */
async function subirImagen(buffer, mimetype, key) {
  const tipo = mimetype || 'image/png'
  const res = await pedir(MEDIA_UPLOAD, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      data: `data:${tipo};base64,${buffer.toString('base64')}`,
      contentType: tipo,
      name: `referencia.${extDeMime(tipo)}`
    })
  }, 120000)

  let datos = null
  try { datos = await res.json() } catch {}
  if (!res.ok || !datos?.url) {
    throw new Error(
      `No pude subir la imagen de referencia (${res.status})` +
      (datos?.error ? `: ${datos.error}` : '')
    )
  }
  return datos.url
}

async function esperarJob(url, headers, ms) {
  const inicio = Date.now()
  let actual = url
  while (Date.now() - inicio < ms) {
    const res = await pedir(actual, { headers }, 120000)
    if (res.status === 202) {
      const siguiente = res.headers.get('location')
      if (!siguiente) throw new Error('Pollinations no devolvió la ubicación del trabajo.')
      actual = siguiente.startsWith('http') ? siguiente : `${GEN_BASE}${siguiente}`
      await new Promise((r) => setTimeout(r, 3000))
      continue
    }
    return res
  }
  throw new Error('La generación del video superó el tiempo de espera.')
}

/**
 * Genera un video corto por HTTP (Pollinations). Requiere clave.
 * Devuelve { ok, video: { nombre, mimetype, buffer }, error }.
 */
export async function generarVideoHttp({
  prompt,
  aspecto = '9:16',
  referencia = null,
  mimetypeReferencia = 'image/png',
  timeout = null
} = {}) {
  const texto = String(prompt || '').trim()
  if (!texto) return { ok: false, video: null, error: 'El prompt está vacío.' }

  const key = clavePollinations()
  if (!key) {
    return {
      ok: false,
      video: null,
      error:
        '🎬 Para generar video por HTTP en Termux necesitas una clave de Pollinations.\n\n' +
        '1) Crea una clave gratis en https://enter.pollinations.ai/keys\n' +
        '2) Expórtala antes de iniciar el bot:\n' +
        '   `export POLLINATIONS_API_KEY="tu_clave"`\n' +
        '   `npm start`\n\n' +
        '_En PC también puedes instalar gflow-cli y usar Google Flow sin clave._'
    }
  }

  const modelo = String(
    process.env.POLLINATIONS_VIDEO_MODEL || cfg().videoModelo || 'google/veo-3.1-fast'
  ).trim() || 'google/veo-3.1-fast'
  const duracion = Math.min(15, Math.max(1, Number(
    process.env.POLLINATIONS_VIDEO_DURATION || cfg().duracionVideo || 4
  ) || 4))
  const ms = timeoutMs(timeout, 600000)
  const params = new URLSearchParams({
    model: modelo,
    duration: String(duracion),
    aspectRatio: aspecto === '16:9' ? '16:9' : '9:16'
  })

  try {
    if (referencia?.length) {
      const urlRef = await subirImagen(referencia, mimetypeReferencia, key)
      params.set('image', urlRef)
    }

    const url = `${GEN_BASE}/video/${encodeURIComponent(texto)}?${params}`
    const headers = { Authorization: `Bearer ${key}` }
    const res = await pedir(url, {
      headers: { ...headers, Prefer: 'respond-async' }
    }, ms)

    if (res.status === 202) {
      const job = res.headers.get('location')
      if (!job) throw new Error('Pollinations no devolvió el trabajo asíncrono.')
      const ubicacion = job.startsWith('http') ? job : `${GEN_BASE}${job}`
      const listo = await esperarJob(ubicacion, headers, ms)
      return await leerVideo(listo)
    }

    return await leerVideo(res)
  } catch (err) {
    return {
      ok: false,
      video: null,
      error: err?.name === 'AbortError'
        ? 'Pollinations tardó demasiado en generar el video.'
        : `No pude generar el video por HTTP.\n${err?.message || err}`
    }
  }
}

async function leerVideo(res) {
  const tipo = res.headers.get('content-type') || ''
  if (!res.ok) {
    let detalle = ''
    try {
      const datos = await res.json()
      detalle = datos?.error?.message || datos?.error || JSON.stringify(datos)
    } catch {
      try { detalle = (await res.text()).slice(0, 500) } catch {}
    }
    return {
      ok: false,
      video: null,
      error: `Pollinations respondió ${res.status}${detalle ? `: ${detalle}` : ''}`
    }
  }

  if (!/video\//i.test(tipo) && !/octet-stream/i.test(tipo)) {
    let detalle = ''
    try { detalle = (await res.text()).slice(0, 500) } catch {}
    return {
      ok: false,
      video: null,
      error: `Pollinations devolvió un formato inesperado (${tipo || 'sin tipo'}).${detalle ? `\n${detalle}` : ''}`
    }
  }

  const buffer = Buffer.from(await res.arrayBuffer())
  if (!buffer.length) {
    return { ok: false, video: null, error: 'Pollinations devolvió un video vacío.' }
  }

  return {
    ok: true,
    video: { nombre: `pollinations_${Date.now()}.mp4`, mimetype: 'video/mp4', buffer },
    error: null,
    proveedor: 'pollinations'
  }
}
