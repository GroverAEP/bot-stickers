// .pdfvideo — Convierte un PDF en un video MP4 (una página por diapositiva).
//
// Fuente del PDF:
//  • Responde a un PDF con el comando.
//  • Envía el PDF con el comando como pie de foto.
//
// Cada página se renderiza con pdftoppm y luego se unen con ffmpeg.
import { spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import config from '../config.js'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { crearEstado } from '../utils/estado.js'
import { descargarMediaConRespaldo } from '../utils/ultimo-media.js'

export const nombre = [
  'pdfvideo',
  'videopdf',
  'video-pdf',
  'pdf2video',
  'pdfavideo',
  'pdf-video',
  'vpdf',
  'pdf'
]

const MAX_PAGINAS = 60
const DUR_DEFECTO = 2.5
const DUR_MIN = 0.5
const DUR_MAX = 15
const ANCHO_DEFECTO = 1280
const FPS = 24

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function esPdf(documento) {
  if (!documento) return false
  const mime = documento.mimetype || ''
  const nombreArchivo = documento.fileName || documento.title || ''
  return /pdf/i.test(mime) || /\.pdf$/i.test(nombreArchivo)
}

function ayuda(p, c = 'pdfvideo') {
  return `📄➡️🎬 *PDF a video*\n\n` +
    `*Uso:*\n` +
    `• Responde a un PDF con *${p}${c}*.\n` +
    `• O envía el PDF con el pie de foto *${p}${c}*.\n\n` +
    `*Opciones:*\n` +
    `• *--dur <seg>* — segundos por página (0.5 a 15, por defecto ${DUR_DEFECTO}).\n` +
    `• *--ancho <px>* — ancho del video (320 a 1920, por defecto ${ANCHO_DEFECTO}).\n\n` +
    `*Ejemplos:*\n` +
    `• ${p}${c} --dur 3\n` +
    `• ${p}${c} --dur 2 --ancho 960\n\n` +
    `_Máximo ${MAX_PAGINAS} páginas._\n` +
    `_En Termux instala el renderizador: pkg install poppler_`
}

function parsearOpciones(texto, prefijo) {
  const limpio = String(texto || '').trim()
  const sinPrefijo = limpio.startsWith(prefijo) ? limpio.slice(prefijo.length).trim() : limpio
  const tokens = sinPrefijo.split(/\s+/).filter(Boolean)
  tokens.shift()

  let dur = DUR_DEFECTO
  let ancho = ANCHO_DEFECTO

  for (let i = 0; i < tokens.length; i++) {
    const low = tokens[i].toLowerCase()

    if (['--dur', '--duracion', '--seg', '--segundos'].includes(low)) {
      const valor = parseFloat(tokens[i + 1])
      if (Number.isFinite(valor)) dur = Math.min(Math.max(valor, DUR_MIN), DUR_MAX)
      i++
      continue
    }

    if (['--ancho', '--width', '--w'].includes(low)) {
      const valor = parseInt(tokens[i + 1], 10)
      if (Number.isFinite(valor)) ancho = Math.min(Math.max(valor, 320), 1920)
      i++
    }
  }

  // Ancho par para H.264
  ancho = Math.max(2, ancho - (ancho % 2))
  return { dur, ancho }
}

function correrProceso(bin, args) {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let hijo
    try {
      hijo = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (err) {
      return resolve({ code: -1, stdout, stderr: err.message })
    }
    hijo.stdout.on('data', (d) => { stdout += d.toString() })
    hijo.stderr.on('data', (d) => { stderr += d.toString() })
    hijo.on('error', (err) => resolve({ code: -1, stdout, stderr: err.message }))
    hijo.on('close', (code) => resolve({ code, stdout, stderr }))
  })
}

function escaparConcat(ruta) {
  return ruta.replace(/'/g, "'\\''")
}

function paginasOrdenadas(directorio, prefijo) {
  let archivos = []
  try {
    archivos = fs.readdirSync(directorio)
  } catch {
    return []
  }
  return archivos
    .filter((f) => f.startsWith(prefijo) && f.toLowerCase().endsWith('.png'))
    .map((f) => {
      const m = f.match(/(\d+)\.png$/i)
      return { archivo: f, numero: m ? parseInt(m[1], 10) : 0 }
    })
    .sort((a, b) => a.numero - b.numero)
    .map((x) => path.join(directorio, x.archivo))
}

/**
 * Renderiza las páginas del PDF probando los motores disponibles.
 * En Termux: `pkg install poppler`, `pkg install mupdf` o
 * `pkg install ghostscript`. Todos producen pagina-1.png, pagina-2.png…
 */
async function renderizarPaginas(rutaPdf, temporal) {
  const prefijo = 'pagina'

  const motores = [
    {
      nombre: 'pdftoppm (poppler)',
      bin: 'pdftoppm',
      args: [
        '-png', '-r', '120', '-f', '1', '-l', String(MAX_PAGINAS),
        rutaPdf, path.join(temporal, prefijo)
      ]
    },
    {
      nombre: 'pdftocairo (poppler)',
      bin: 'pdftocairo',
      args: [
        '-png', '-r', '120', '-f', '1', '-l', String(MAX_PAGINAS),
        rutaPdf, path.join(temporal, prefijo)
      ]
    },
    {
      nombre: 'mutool (mupdf)',
      bin: 'mutool',
      args: [
        'draw', '-r', '120', '-o', path.join(temporal, `${prefijo}-%d.png`),
        rutaPdf, `1-${MAX_PAGINAS}`
      ]
    },
    {
      nombre: 'gs (ghostscript)',
      bin: 'gs',
      args: [
        '-dSAFER', '-dBATCH', '-dNOPAUSE',
        '-sDEVICE=png16m', '-r120',
        '-dFirstPage=1', `-dLastPage=${MAX_PAGINAS}`,
        `-sOutputFile=${path.join(temporal, `${prefijo}-%d.png`)}`,
        rutaPdf
      ]
    }
  ]

  const errores = []
  for (const motor of motores) {
    const resultado = await correrProceso(motor.bin, motor.args)
    const paginas = paginasOrdenadas(temporal, prefijo)
    if (paginas.length) return { ok: true, paginas, motor: motor.nombre }

    const detalle = (resultado.stderr || resultado.stdout || '').trim()
      .split('\n').slice(-3).join('\n')
    if (detalle) errores.push(`${motor.nombre}: ${detalle}`)
  }

  return {
    ok: false,
    paginas: [],
    error:
      'No pude convertir el PDF a imágenes.\n' +
      'Instala un renderizador de PDF:\n' +
      '• Termux: `pkg install poppler` (recomendado)\n' +
      '• Alternativas: `pkg install mupdf` o `pkg install ghostscript`\n' +
      '• Debian/Ubuntu: `sudo apt install poppler-utils`\n' +
      (errores.length ? `\nDetalle: ${errores.slice(-2).join(' | ')}` : '')
  }
}

/**
 * Convierte un buffer PDF en un buffer MP4.
 * Devuelve { video, paginas, dur, ancho }.
 * onProgress(texto) permite ir editando el mensaje de estado.
 */
export async function convertirPdfABuffer(
  pdfBuffer,
  { dur = DUR_DEFECTO, ancho = ANCHO_DEFECTO, onProgress = async () => {} } = {}
) {
  if (!Buffer.isBuffer(pdfBuffer) || !pdfBuffer.length) {
    throw new Error('El PDF está vacío.')
  }

  const temporal = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfvideo_'))
  try {
    const rutaPdf = path.join(temporal, 'entrada.pdf')
    fs.writeFileSync(rutaPdf, pdfBuffer)

    await onProgress(
      `🖼️ Convirtiendo las primeras ${MAX_PAGINAS} páginas...\n` +
      `_Puede tardar según el tamaño del PDF._`
    )

    const render = await renderizarPaginas(rutaPdf, temporal)
    const paginas = render.paginas
    if (!render.ok || !paginas.length) {
      throw new Error(render.error || 'No pude convertir el PDF a imágenes.')
    }

    await onProgress(
      `🎬 Creando el video con ${paginas.length} página(s)...\n_Esto puede tardar un poco._`
    )

    const lista = path.join(temporal, 'lista.txt')
    const lineas = []
    for (const pagina of paginas) {
      lineas.push(`file '${escaparConcat(pagina)}'`)
      lineas.push(`duration ${dur}`)
    }
    // La última imagen se repite para que su duración se aplique.
    lineas.push(`file '${escaparConcat(paginas[paginas.length - 1])}'`)
    fs.writeFileSync(lista, lineas.join('\n') + '\n')

    const salida = path.join(temporal, 'salida.mp4')
    const filtro = `scale=${ancho}:-2:flags=lanczos,format=yuv420p`
    const ff = await correrProceso(FFMPEG, [
      '-y', '-nostdin',
      '-f', 'concat',
      '-safe', '0',
      '-i', lista,
      '-vf', filtro,
      '-r', String(FPS),
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '26',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      '-an',
      salida
    ])

    if (ff.code !== 0 || !fs.existsSync(salida) || fs.statSync(salida).size === 0) {
      const detalle = (ff.stderr || '').trim().split('\n').slice(-4).join('\n')
      throw new Error(detalle || 'No pude crear el video con ffmpeg.')
    }

    return {
      video: fs.readFileSync(salida),
      paginas: paginas.length,
      dur,
      ancho
    }
  } finally {
    try { fs.rmSync(temporal, { recursive: true, force: true }) } catch {}
  }
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const { dur, ancho } = parsearOpciones(textoDe(msg), p)

  const propio = msg.message?.documentMessage
  const contexto = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.documentMessage?.contextInfo
    || msg.message?.imageMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
  const citado = contexto?.quotedMessage?.documentMessage

  let target = null
  if (esPdf(propio)) {
    target = msg
  } else if (esPdf(citado)) {
    target = {
      key: {
        remoteJid: jid,
        id: contexto.stanzaId,
        participant: contexto.participant
      },
      message: contexto.quotedMessage
    }
  }

  if (!target) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const estado = await crearEstado(sock, jid, '📄 Descargando el PDF...', msg)

  try {
    const pdfBuffer = await descargarMediaConRespaldo(target, jid, sock)
    if (!pdfBuffer || !pdfBuffer.length) {
      return estado.editar('❌ No pude descargar el PDF.')
    }

    const { video, paginas, dur: durFinal } = await convertirPdfABuffer(pdfBuffer, {
      dur,
      ancho,
      onProgress: (texto) => estado.editar(texto)
    })

    const segundos = (paginas * durFinal).toFixed(1)
    const mb = (video.length / (1024 * 1024)).toFixed(1)

    await estado.editar('✅ Video creado. Enviando...')
    await estado.eliminar()

    return sock.sendMessage(jid, {
      video,
      mimetype: 'video/mp4',
      caption:
        `📄➡️🎬 *PDF a video*\n` +
        `• Páginas: ${paginas}\n` +
        `• Duración: ~${segundos}s\n` +
        `• Tamaño: ${mb} MB`
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando pdfvideo:', err)
    return estado.editar(`❌ Error al convertir el PDF.\n${err.message || err}`)
  }
}
