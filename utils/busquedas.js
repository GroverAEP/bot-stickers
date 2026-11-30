// Búsqueda de videos por nombre usando yt-dlp (YouTube) y memoria temporal de
// resultados por chat para elegir con .mp3 <n> / .mp4 <n>.
import { spawn } from 'node:child_process'

const selecciones = new Map() // chatId -> { resultados, ts }
const VIGENCIA_MS = 10 * 60 * 1000

function limpiarViejas() {
  const ahora = Date.now()
  for (const [chat, datos] of selecciones) {
    if (ahora - datos.ts > VIGENCIA_MS) selecciones.delete(chat)
  }
}

function segundosATexto(seg) {
  if (!Number.isFinite(seg) || seg <= 0) return '—'
  const s = Math.floor(seg % 60)
  const m = Math.floor((seg / 60) % 60)
  const h = Math.floor(seg / 3600)
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`
}

/**
 * Busca videos en YouTube y devuelve hasta `limite` resultados.
 * Cada resultado: { titulo, url, canal, duracion, segundos, miniatura }
 */
export function buscarVideos(texto, { limite = 5 } = {}) {
  return new Promise((resolve) => {
    const consulta = String(texto || '').trim()
    if (!consulta) return resolve([])

    const args = [
      '--flat-playlist',
      '--dump-json',
      '--no-warnings',
      '--no-check-certificates',
      '--playlist-end', String(limite),
      `ytsearch${limite}:${consulta}`
    ]

    const p = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'ignore'] })
    let salida = ''

    p.stdout.on('data', (d) => { salida += d.toString() })
    p.on('error', () => resolve([]))
    p.on('close', () => {
      const resultados = []
      for (const linea of salida.split('\n')) {
        if (!linea.trim()) continue
        try {
          const item = JSON.parse(linea)
          const id = item.id
          const url = item.url || (id ? `https://www.youtube.com/watch?v=${id}` : '')
          if (!url) continue
          resultados.push({
            titulo: item.title || 'Sin título',
            url,
            canal: item.channel || item.uploader || '',
            duracion: segundosATexto(Number(item.duration)),
            segundos: Number(item.duration) || 0,
            miniatura: item.thumbnails?.at(-1)?.url || ''
          })
        } catch {}
      }
      resolve(resultados.slice(0, limite))
    })
  })
}

export function guardarSeleccion(chatId, resultados) {
  limpiarViejas()
  selecciones.set(chatId, { resultados, ts: Date.now() })
}

export function obtenerSeleccion(chatId) {
  limpiarViejas()
  return selecciones.get(chatId)?.resultados || []
}

export function resolverSeleccion(chatId, indice) {
  const resultados = obtenerSeleccion(chatId)
  const numero = Number(indice)
  if (!Number.isInteger(numero) || numero < 1 || numero > resultados.length) return null
  return resultados[numero - 1] || null
}

export function formatearResultados(resultados, prefijo = '.') {
  return resultados.map((r, i) => {
    const extra = [r.canal, r.duracion].filter(Boolean).join(' · ')
    return `${i + 1}. *${r.titulo}*\n   ${extra ? `${extra}\n   ` : ''}${r.url}`
  }).join('\n\n')
}
