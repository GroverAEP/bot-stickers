// .anime — Busca y consulta anime en AnimeFLV usando `scraper.py`.
//
// El trabajo de scraping lo hace el script de Python (Playwright). Este módulo
// lo ejecuta en un directorio temporal, lee el JSON generado y lo presenta en
// WhatsApp. No descarga episodios completos: devuelve enlaces para verlos o
// descargarlos desde el reproductor/servidores de la publicación.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'

export const nombre = ['anime', 'animeflv', 'animes']

const SCRIPT = path.resolve('scraper.py')
const PYTHON = process.env.PYTHON_BIN || 'python3'
const MAX_RESULTADOS = 8
const MAX_EPISODIOS = 40
const MAX_SINAPSIS = 700
const MAX_MENSAJE = 3500
const execFileAsync = promisify(execFile)

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function argumentos(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  return sinPrefijo.split(/\s+/).filter(Boolean).slice(1)
}

function recortar(texto = '', maximo = MAX_MENSAJE) {
  const limpio = String(texto || '').trim()
  if (limpio.length <= maximo) return limpio
  return `${limpio.slice(0, maximo).trimEnd()}…`
}

function esUrlEpisodio(texto = '') {
  return /\/\d{4}\/\d{2}\/\d{2}\/[^/]+-episodio-\d+\/?$/i.test(String(texto).trim())
}

function ultimaLinea(texto = '') {
  const lineas = String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  return lineas[lineas.length - 1] || ''
}

function mensajeDeError(err) {
  const detalle = ultimaLinea(err?.stderr) || String(err?.message || '')
  if (/ENOENT|not found|no such file/i.test(detalle) && /python/i.test(detalle)) {
    return 'No se encontró Python. Instala Python 3 y Playwright para usar este comando.'
  }
  if (/Executable doesn't exist|playwright install|browser.*not found/i.test(detalle)) {
    return 'Falta el navegador de Playwright. Ejecuta: playwright install chromium'
  }
  if (/ModuleNotFoundError|No module named/i.test(detalle)) {
    return `Falta una dependencia de Python: ${detalle}`
  }
  if (err?.killed || err?.signal === 'SIGTERM') {
    return 'La consulta tardó demasiado. Intenta de nuevo o usa un enlace directo.'
  }
  return detalle || 'No se pudo consultar AnimeFLV.'
}

/**
 * Ejecuta `scraper.py` en una carpeta temporal y entrega esa carpeta al
 * callback para leer los JSON. Al terminar, borra todo.
 */
async function conScraper(args, leer, { timeoutMs = 150000 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'citeva-anime-'))
  try {
    try {
      await execFileAsync(PYTHON, [SCRIPT, ...args, '-o', dir], {
        cwd: process.cwd(),
        timeout: timeoutMs,
        maxBuffer: 8 * 1024 * 1024
      })
    } catch (err) {
      throw new Error(mensajeDeError(err))
    }
    return await leer(dir)
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
  }
}

function leerJson(ruta) {
  if (!fs.existsSync(ruta)) {
    throw new Error('El scraper no generó la información esperada.')
  }
  try {
    return JSON.parse(fs.readFileSync(ruta, 'utf8'))
  } catch {
    throw new Error('El scraper devolvió un archivo inválido.')
  }
}

async function buscarAnime(consulta) {
  return conScraper(['buscar', consulta], (dir) => {
    return leerJson(path.join(dir, 'busqueda.json'))
  }, { timeoutMs: 90000 })
}

async function infoAnime(entrada) {
  return conScraper(['anime', entrada], (dir) => {
    const carpetas = fs.readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
    for (const carpeta of carpetas) {
      const ruta = path.join(dir, carpeta.name, 'anime.json')
      if (fs.existsSync(ruta)) return leerJson(ruta)
    }
    throw new Error('El scraper no generó la ficha del anime.')
  }, { timeoutMs: 90000 })
}

async function infoEpisodio(url) {
  const coincidencia = String(url).match(/\/([^/]+)-episodio-(\d+)\/?$/i)
  if (!coincidencia) {
    throw new Error('El enlace del episodio no es válido.')
  }
  const numero = coincidencia[2]
  return conScraper(['episodio', url], (dir) => {
    const carpetas = fs.readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
    for (const carpeta of carpetas) {
      const ruta = path.join(dir, carpeta.name, `episodio-${numero}.json`)
      if (fs.existsSync(ruta)) return leerJson(ruta)
    }
    throw new Error('El scraper no generó los datos del episodio.')
  }, { timeoutMs: 150000 })
}

function ayuda(p) {
  return `🍥 *${p}anime* — AnimeFLV\n\n` +
    `• *${p}anime <texto>* — Busca animes por nombre.\n` +
    `• *${p}anime info <slug|url>* — Ficha, sinopsis y episodios.\n` +
    `• *${p}anime ep <slug|url> [número]* — Enlaces para ver o descargar un episodio.\n` +
    `• *${p}anime poster <slug|url>* — Manda la portada del anime.\n\n` +
    `*Ejemplos:*\n` +
    `• ${p}anime dark machine\n` +
    `• ${p}anime info dark-machine-the-animation\n` +
    `• ${p}anime ep dark-machine-the-animation 1\n\n` +
    `_Alias: ${p}animeflv, ${p}animes_`
}

function formatearBusqueda(data, p) {
  const resultados = (data.resultados || []).slice(0, MAX_RESULTADOS)
  if (!resultados.length) {
    return `❌ No encontré animes para *${data.consulta}*.`
  }
  const lista = resultados
    .map((r, i) => `${i + 1}. *${r.titulo}*\n   ${r.url}`)
    .join('\n\n')
  return recortar(
    `🔎 *Resultados para "${data.consulta}"*\n\n${lista}\n\n` +
    `_Usa *${p}anime info <slug|url>* para ver la ficha y los episodios._`
  )
}

function resumenEpisodios(episodios = []) {
  if (!episodios.length) return 'Sin episodios registrados.'
  const numeros = episodios.map((e) => e.episodio)
  const rango = numeros.length > 1
    ? `${Math.min(...numeros)}–${Math.max(...numeros)}`
    : `${numeros[0]}`
  const visibles = episodios.length <= MAX_EPISODIOS
    ? episodios
    : [...episodios.slice(0, 10), null, ...episodios.slice(-10)]
  const lineas = visibles.map((e) => {
    if (!e) return '   …'
    return `• Ep ${e.episodio}${e.fecha ? ` — ${e.fecha}` : ''}`
  })
  return `*Episodios (${episodios.length}, del ${rango}):*\n${lineas.join('\n')}`
}

function formatearInfo(data, p) {
  const sinopsis = recortar(data.sinopsis, MAX_SINAPSIS)
  return recortar(
    `🍥 *${data.titulo || data.slug}*\n\n` +
    (sinopsis ? `📖 ${sinopsis}\n\n` : '') +
    `${resumenEpisodios(data.episodios || [])}\n\n` +
    `*Ver un episodio:*\n` +
    `• ${p}anime ep ${data.slug} <número>\n\n` +
    `🔗 ${data.url}`
  )
}

function formatearEpisodio(data, p) {
  const servidores = []
  for (const s of data.servidores || []) {
    const enlace = s.embed_url || (s.streams || [])[0]
    if (!enlace || servidores.some((x) => x.enlace === enlace)) continue
    const primera = String(s.nombre || '').split(/\r?\n/)[0].trim()
    const nombre = /^opci[oó]n\s*\d*$/i.test(primera)
      ? `Servidor ${servidores.length + 1}`
      : (primera || `Servidor ${servidores.length + 1}`)
    servidores.push({ nombre, enlace })
  }

  const descargas = (data.descargas || [])
    .filter((d) => d.url)
    .map((d) => ({
      nombre: d.servidor || 'Descarga',
      enlace: d.url,
      formato: d.formato || ''
    }))

  const bloques = [`📺 *${data.titulo || `Episodio ${data.episodio}`}*`]
  if (data.anime?.titulo) bloques.push(`🍥 ${data.anime.titulo}`)
  if (data.fecha_publicacion) {
    bloques.push(`📅 ${String(data.fecha_publicacion).slice(0, 10)}`)
  }

  if (servidores.length) {
    bloques.push(
      `\n▶️ *Ver online*\n` +
      servidores.map((s) => `• ${s.nombre}: ${s.enlace}`).join('\n')
    )
  }

  if (descargas.length) {
    bloques.push(
      `\n⬇️ *Descargas*\n` +
      descargas.map((d) => `• ${d.nombre}${d.formato ? ` (${d.formato})` : ''}: ${d.enlace}`).join('\n')
    )
  }

  if (!servidores.length && !descargas.length) {
    bloques.push('\n_No se encontraron enlaces para este episodio._')
  }

  bloques.push(`\n🔗 ${data.url}`)
  bloques.push(`\n_Ver otro episodio: ${p}anime ep ${data.slug} <número>_`)
  return recortar(bloques.join('\n'))
}

async function resolverEpisodio(entrada, numero) {
  if (esUrlEpisodio(entrada)) return entrada

  const anime = await infoAnime(entrada)
  const episodios = anime.episodios || []
  if (!episodios.length) {
    throw new Error(`*${anime.titulo || anime.slug}* no tiene episodios registrados.`)
  }
  if (!/^\d+$/.test(String(numero || ''))) {
    throw new Error(
      `Indica el número de episodio. Por ejemplo: *${config.prefijo}anime ep ${anime.slug} 1*`
    )
  }
  const buscado = Number(numero)
  const episodio = episodios.find((e) => Number(e.episodio) === buscado)
  if (!episodio) {
    throw new Error(
      `El episodio *${buscado}* no existe. Disponibles: ` +
      `${episodios[0].episodio}–${episodios[episodios.length - 1].episodio}.`
    )
  }
  return episodio.url
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const args = argumentos(msg, p)
  const sub = (args[0] || '').toLowerCase()

  if (!sub) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const estado = await crearEstado(sock, jid, '🔎 Consultando AnimeFLV...', msg)

  try {
    if (['buscar', 'search', 'b'].includes(sub)) {
      const consulta = args.slice(1).join(' ').trim()
      if (!consulta) {
        await estado.editar(ayuda(p))
        return
      }
      await estado.editar(`🔎 Buscando *${consulta}*...`)
      const data = await buscarAnime(consulta)
      await estado.editar(formatearBusqueda(data, p))
      return
    }

    if (['info', 'ficha', 'detalle'].includes(sub)) {
      const entrada = args[1]
      if (!entrada) {
        await estado.editar(`❌ Indica un anime.\n\n${ayuda(p)}`)
        return
      }
      await estado.editar('🔎 Leyendo la ficha del anime...')
      const data = await infoAnime(entrada)
      const texto = formatearInfo(data, p)

      if (data.poster) {
        try {
          await sock.sendMessage(jid, {
            image: { url: data.poster },
            caption: texto
          }, { quoted: msg })
          await estado.eliminar()
          return
        } catch {
          // Si la portada falla, se envía solo el texto.
        }
      }
      await estado.editar(texto)
      return
    }

    if (['poster', 'portada', 'imagen'].includes(sub)) {
      const entrada = args[1]
      if (!entrada) {
        await estado.editar(`❌ Indica un anime.\n\n${ayuda(p)}`)
        return
      }
      await estado.editar('🖼️ Buscando la portada...')
      const data = await infoAnime(entrada)
      if (!data.poster) {
        await estado.editar('❌ Ese anime no tiene portada disponible.')
        return
      }
      await sock.sendMessage(jid, {
        image: { url: data.poster },
        caption: `🍥 *${data.titulo || data.slug}*\n${data.url}`
      }, { quoted: msg })
      await estado.eliminar()
      return
    }

    if (['ep', 'episodio', 'cap', 'capitulo', 'ver'].includes(sub)) {
      const entrada = args[1]
      if (!entrada) {
        await estado.editar(
          `❌ Indica el anime o el enlace del episodio.\n\n` +
          `Ejemplo: *${p}anime ep dark-machine-the-animation 1*`
        )
        return
      }
      await estado.editar('🔎 Buscando el episodio...')
      const url = await resolverEpisodio(entrada, args[2])
      await estado.editar('📺 Leyendo servidores y enlaces...')
      const data = await infoEpisodio(url)
      await estado.editar(formatearEpisodio(data, p))
      return
    }

    // Sin subcomando reconocido: se busca el texto completo.
    const consulta = args.join(' ').trim()
    await estado.editar(`🔎 Buscando *${consulta}*...`)
    const data = await buscarAnime(consulta)
    await estado.editar(formatearBusqueda(data, p))
  } catch (err) {
    console.error('Error en comando anime:', err)
    await estado.editar(`❌ ${err?.message || 'No se pudo consultar AnimeFLV.'}`)
  }
}
