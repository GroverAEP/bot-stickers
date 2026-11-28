import config from '../config.js'

export const nombre = ['traducir', 'translate', 'tr']

/**
 * Traduce texto usando el endpoint público de Google Translate (sin API key).
 * Si falla, cae al servicio MyMemory como respaldo.
 */
async function traducirTexto(texto, { origen = 'auto', destino = 'en' } = {}) {
  // 1) Google Translate (gtx)
  try {
    const url = 'https://translate.googleapis.com/translate_a/single' +
      `?client=gtx&sl=${encodeURIComponent(origen)}&tl=${encodeURIComponent(destino)}` +
      `&dt=t&q=${encodeURIComponent(texto)}`
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (respuesta.ok) {
      const datos = await respuesta.json()
      const resultado = (datos?.[0] || []).map((parte) => parte?.[0] || '').join('')
      if (resultado.trim()) {
        return { texto: resultado.trim(), idiomaDetectado: datos?.[2] || origen, motor: 'Google' }
      }
    }
  } catch {}

  // 2) MyMemory (respaldo)
  try {
    const par = `${origen === 'auto' ? (destino === 'en' ? 'es' : 'en') : origen}|${destino}`
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(texto)}&langpair=${encodeURIComponent(par)}`
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (respuesta.ok) {
      const datos = await respuesta.json()
      const resultado = datos?.responseData?.translatedText || ''
      if (resultado.trim()) {
        return { texto: resultado.trim(), idiomaDetectado: par.split('|')[0], motor: 'MyMemory' }
      }
    }
  } catch {}

  throw new Error('No se pudo contactar con el servicio de traducción.')
}

function textoDelMensaje(m = {}) {
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const textoPropio = textoDelMensaje(msg.message)
  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
  const textoCitado = textoDelMensaje(ctx?.quotedMessage)

  // Quita el nombre del comando y detecta un idioma destino opcional (en/es).
  const palabras = textoPropio.slice(p.length).trim().split(/\s+/)
  palabras.shift() // descarta el comando (traducir / tr / translate)
  let resto = palabras.join(' ').trim()
  const primerToken = palabras[0]?.toLowerCase() || ''
  let destino = ''
  if (['en', 'ing', 'ingles', 'inglés'].includes(primerToken)) {
    destino = 'en'
    resto = palabras.slice(1).join(' ').trim()
  } else if (['es', 'esp', 'español', 'espanol'].includes(primerToken)) {
    destino = 'es'
    resto = palabras.slice(1).join(' ').trim()
  }

  const texto = resto || textoCitado.trim()

  if (!texto) {
    return sock.sendMessage(jid, {
      text: `🌐 *Traductor Español ↔ Inglés*\n\n` +
        `• *${p}traducir <texto>* — traduce automáticamente (español→inglés / inglés→español).\n` +
        `• *${p}traducir en <texto>* — fuerza traducción al inglés.\n` +
        `• *${p}traducir es <texto>* — fuerza traducción al español.\n\n` +
        `_También puedes responder a un mensaje de texto con ${p}traducir._`
    }, { quoted: msg })
  }

  if (texto.length > 5000) {
    return sock.sendMessage(jid, {
      text: '❌ El texto es demasiado largo (máx. 5000 caracteres).'
    }, { quoted: msg })
  }

  try {
    let resultado
    let destinoFinal
    if (destino) {
      resultado = await traducirTexto(texto, { origen: 'auto', destino })
      destinoFinal = destino
    } else {
      // Sin dirección explícita: detectamos traduciendo al inglés.
      const haciaIngles = await traducirTexto(texto, { origen: 'auto', destino: 'en' })
      const detectado = (haciaIngles.idiomaDetectado || '').toLowerCase()
      if (detectado.startsWith('en')) {
        // Ya estaba en inglés: traducimos al español.
        resultado = await traducirTexto(texto, { origen: 'en', destino: 'es' })
        destinoFinal = 'es'
      } else {
        resultado = haciaIngles
        destinoFinal = 'en'
      }
    }

    const emoji = destinoFinal === 'en' ? '🇬🇧' : '🇪🇸'

    return sock.sendMessage(jid, {
      text: `${emoji} *Traducción:*\n\n${resultado.texto}`
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando traducir:', err)
    return sock.sendMessage(jid, {
      text: `❌ No se pudo traducir. ${err.message || ''}`.trim()
    }, { quoted: msg })
  }
}
