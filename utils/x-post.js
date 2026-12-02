// Utilidades para leer publicaciones de X/Twitter y descargar su multimedia.
//
// Se usa la API pública de FxTwitter (api.fxtwitter.com), que devuelve el
// texto, el autor y las URLs de todas las imágenes, GIFs y videos del post sin
// necesidad de iniciar sesión. No se descargan perfiles completos.
const FX_API = 'https://api.fxtwitter.com/status'
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

const URL_X = /https?:\/\/(?:www\.)?(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com\/[^\s]*?\/status(?:es)?\/(\d+)/i
const ID_X = /^\d{10,25}$/

/** Extrae el ID de un enlace de estado de X/Twitter (o de un ID suelto). */
export function extraerEstadoX(texto = '') {
  const limpio = String(texto || '').trim()
  const enlace = limpio.match(URL_X)
  if (enlace) return { id: enlace[1], url: enlace[0] }
  const id = limpio.match(ID_X)
  if (id) return { id: id[0], url: `https://x.com/i/status/${id[0]}` }
  return null
}

function mimeDeUrl(url = '') {
  const ruta = String(url).split('?')[0].toLowerCase()
  if (ruta.endsWith('.png')) return 'image/png'
  if (ruta.endsWith('.webp')) return 'image/webp'
  if (ruta.endsWith('.gif')) return 'image/gif'
  return 'image/jpeg'
}

function mejorVideo(media = {}) {
  const formatos = Array.isArray(media.formats) ? media.formats : []
  const mp4 = formatos
    .filter((f) => f?.url && (!f.container || f.container === 'mp4'))
    .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0))
  return mp4[0]?.url || media.url || ''
}

function normalizarMedia(media = {}) {
  const tipoOriginal = String(media.type || '').toLowerCase()
  const esVideo = tipoOriginal === 'video' || tipoOriginal === 'gif'
  if (esVideo) {
    const url = mejorVideo(media)
    if (!url) return null
    return {
      tipo: tipoOriginal === 'gif' ? 'gif' : 'video',
      url,
      miniatura: media.thumbnail_url || '',
      ancho: Number(media.width || 0),
      alto: Number(media.height || 0),
      duracion: Number(media.duration || 0),
      mimetype: 'video/mp4'
    }
  }

  if (tipoOriginal === 'photo' || tipoOriginal === 'image') {
    if (!media.url) return null
    // `name=large` pide la versión de mayor resolución a pbs.twimg.com.
    let url = String(media.url)
    if (!/[?&]name=/.test(url)) {
      url += `${url.includes('?') ? '&' : '?'}name=large`
    }
    return {
      tipo: 'photo',
      url,
      ancho: Number(media.width || 0),
      alto: Number(media.height || 0),
      duracion: 0,
      mimetype: mimeDeUrl(url)
    }
  }

  return null
}

/** Consulta un estado y devuelve autor, texto y multimedia normalizada. */
export async function obtenerPostX(id, { timeoutMs = 20000 } = {}) {
  const limpio = String(id || '').trim()
  if (!/^\d{10,25}$/.test(limpio)) {
    throw new Error('El enlace no contiene un ID de publicación válido.')
  }

  let respuesta
  try {
    respuesta = await fetch(`${FX_API}/${limpio}`, {
      headers: {
        'User-Agent': UA,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (err) {
    if (err?.name === 'TimeoutError') {
      throw new Error('La API de X tardó demasiado en responder.')
    }
    throw new Error('No se pudo consultar la publicación de X.')
  }

  const datos = await respuesta.json().catch(() => ({}))
  if (!respuesta.ok || datos.code !== 200 || !datos.tweet) {
    throw new Error(
      datos?.message && datos.message !== 'OK'
        ? `X respondió: ${datos.message}`
        : 'No se encontró la publicación. Verifica que sea pública.'
    )
  }

  const tweet = datos.tweet
  const media = (tweet.media?.all || [])
    .map(normalizarMedia)
    .filter(Boolean)

  return {
    id: tweet.id || limpio,
    url: tweet.url || `https://x.com/i/status/${limpio}`,
    autor: tweet.author?.screen_name || '',
    nombre: tweet.author?.name || '',
    texto: String(tweet.text || '').trim(),
    sensible: tweet.possibly_sensitive === true,
    fecha: tweet.created_at || '',
    media
  }
}

/**
 * Descarga un archivo multimedia con límite de tamaño.
 * @param {string} url
 * @param {{maxBytes?: number, timeoutMs?: number}} opciones
 */
export async function descargarMediaX(url, { maxBytes = 25 * 1024 * 1024, timeoutMs = 90000 } = {}) {
  let respuesta
  try {
    respuesta = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: '*/*',
        Referer: 'https://x.com/'
      },
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (err) {
    if (err?.name === 'TimeoutError') {
      throw new Error('La descarga tardó demasiado.')
    }
    throw new Error('No se pudo descargar el archivo.')
  }

  if (!respuesta.ok) {
    throw new Error(`El servidor de X respondió HTTP ${respuesta.status}.`)
  }

  const declarado = Number(respuesta.headers.get('content-length') || 0)
  if (declarado && declarado > maxBytes) {
    throw new Error(`El archivo supera el límite de ${Math.round(maxBytes / 1024 / 1024)} MB.`)
  }

  const buffer = Buffer.from(await respuesta.arrayBuffer())
  if (!buffer.length) throw new Error('El archivo llegó vacío.')
  if (buffer.length > maxBytes) {
    throw new Error(`El archivo supera el límite de ${Math.round(maxBytes / 1024 / 1024)} MB.`)
  }

  return {
    buffer,
    mimetype: respuesta.headers.get('content-type')?.split(';')[0] || ''
  }
}
