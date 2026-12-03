// .slideshow — Crea un video a partir de varias imágenes con transiciones,
// efecto Ken Burns y, opcionalmente, una voz generada con Fish Audio.
//
// Fuentes de imágenes:
//  • Un álbum de WhatsApp (todas las fotos del conjunto).
//  • Las últimas N imágenes recientes del chat.
//  • Las imágenes anteriores a la foto citada.
//
// Fuente de audio:
//  • `--decir "texto"` → voz de Fish Audio (la voz configurada en el chat).
//  • Un audio o video citado (se usa su pista de audio).
//  • `--musica` → usa el último audio/video reciente del chat.
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'
import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { crearEstado } from '../utils/estado.js'
import { normalizarMedia, contextoMedia } from '../utils/media-message.js'
import {
  descargarMediaConRespaldo,
  obtenerMediasRecientes,
  obtenerMediaRecientePorId,
  obtenerUltimoMedia,
  imagenDeMedia,
  tipoDeMedia,
  albumDeMedia
} from '../utils/ultimo-media.js'
import { duracionDeBuffer } from '../utils/edicion-video.js'
import { cargarConfig as cargarFish, sintetizar, vozDelChat, obtenerModelo } from '../utils/fishaudio.js'

export const nombre = [
  'slideshow',
  'videoimagenes',
  'video-imagenes',
  'video_imagenes',
  'paseslide',
  'presentacion',
  'pelicula',
  'albumvideo',
  'fotopelicula'
]

const MAX_IMAGENES = 12
const FPS = 25

function ayuda(p, c = 'slideshow') {
  return `🎬 *${p}${c}* — Video con varias imágenes\n\n` +
    `*Uso:*\n` +
    `• ${p}${c} — usa las imágenes recientes del chat.\n` +
    `• ${p}${c} 5 — usa las últimas 5 imágenes.\n` +
    `• ${p}${c} 5 --decir "Hola, este es mi video" — con voz de Fish Audio.\n` +
    `• Responde a un audio o video con ${p}${c} 5 — usa ese audio.\n` +
    `• Envía un álbum de fotos y luego ${p}${c} — usa todo el álbum.\n\n` +
    `*Opciones:*\n` +
    `• *--decir <texto>* — narración con la voz de Fish del chat.\n` +
    `• *--voz <id>* — usa otra voz de Fish solo para este video.\n` +
    `  _--voz default vuelve a la voz por defecto. Busca IDs con ${p}fish buscar._\n` +
    `• *--dur <seg>* — segundos por imagen sin audio (por defecto 3).\n` +
    `• *--trans fundido|deslizar|zoom* — transición (por defecto fundido).\n` +
    `• *--vertical | --horizontal | --cuadrado* — orientación forzada.\n` +
    `• *--musica* — usa el último audio/video del chat.\n` +
    `• *--sin-zoom* — desactiva el movimiento Ken Burns (más rápido).\n\n` +
    `_Máximo ${MAX_IMAGENES} imágenes. Con audio, la duración del video se ajusta al audio._`
}

/** Divide el texto respetando comillas dobles, tipográficas y angulares. */
function tokenizar(texto) {
  const tokens = []
  const re = /"([^"]*)"|“([^”]*)”|«([^»]*)»|(\S+)/g
  let m
  while ((m = re.exec(texto)) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3] ?? m[4])
  }
  return tokens
}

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
  const ctx = contextoMedia(msg.message)
  const q = ctx?.quotedMessage
  return q?.conversation
    || q?.extendedTextMessage?.text
    || q?.imageMessage?.caption
    || q?.videoMessage?.caption
    || ''
}

export function parsearArgumentos(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  const resto = sinPrefijo.replace(/^\S+\s*/, '')
  const tokens = tokenizar(resto)

  const opciones = {
    cantidad: null,
    duracion: null,
    transicion: 'fade',
    orientacion: null,
    zoom: true,
    textoFish: '',
    vozFish: null,
    usarUltimoAudio: false
  }

  const siguienteNumero = (i) => {
    const n = Number.parseFloat(tokens[i + 1])
    return Number.isFinite(n) ? { valor: n, i: i + 1 } : null
  }

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    const low = t.toLowerCase()

    if (/^\d+$/.test(t) && opciones.cantidad == null) {
      opciones.cantidad = Math.min(MAX_IMAGENES, Math.max(1, Number.parseInt(t, 10)))
      continue
    }

    if (['--n', '-n'].includes(low)) {
      const r = siguienteNumero(i)
      if (r) {
        opciones.cantidad = Math.min(MAX_IMAGENES, Math.max(1, Math.round(r.valor)))
        i = r.i
      }
      continue
    }

    if (['--dur', '--duracion', '--segundos'].includes(low)) {
      const r = siguienteNumero(i)
      if (r) {
        opciones.duracion = Math.min(10, Math.max(1, r.valor))
        i = r.i
      }
      continue
    }

    if (['--trans', '--transicion'].includes(low)) {
      const valor = (tokens[i + 1] || '').toLowerCase()
      const mapa = {
        fundido: 'fade', fade: 'fade',
        deslizar: 'slideleft', slide: 'slideleft', desliza: 'slideleft',
        zoom: 'zoomin', acercar: 'zoomin',
        circulo: 'circleopen', disolver: 'dissolve'
      }
      if (mapa[valor]) { opciones.transicion = mapa[valor]; i++ }
      continue
    }

    if (['--vertical', '--horizontal', '--cuadrado'].includes(low)) {
      opciones.orientacion = low.slice(2)
      continue
    }

    if (['--sin-zoom', '--no-zoom', '--estatico'].includes(low)) {
      opciones.zoom = false
      continue
    }

    if (['--musica', '--música', '--audio'].includes(low)) {
      opciones.usarUltimoAudio = true
      continue
    }

    if (['--voz', '--voice', '--id-voz', '--voz-id'].includes(low)) {
      const valor = tokens[i + 1]
      if (valor && !valor.startsWith('--')) {
        opciones.vozFish = valor.trim()
        i++
      }
      continue
    }

    if (['--decir', '--texto', '--fish', '--tts', '--narracion', '--narración'].includes(low)) {
      const trozos = []
      let j = i + 1
      while (j < tokens.length && !/^--/.test(tokens[j]) && !/^-[a-z]$/i.test(tokens[j])) {
        trozos.push(tokens[j])
        j++
      }
      opciones.textoFish = trozos.join(' ').trim()
      i = j - 1
      continue
    }
  }

  return opciones
}

/** Reúne las imágenes objetivo: álbum, ventana citada o recientes del chat. */
export function recolectarImagenes(msg, opciones) {
  const jid = msg.key.remoteJid
  const recientes = obtenerMediasRecientes(jid)
  const ctx = contextoMedia(msg.message)
  const anclaId = ctx?.stanzaId || msg.key.id

  let ancla = obtenerMediaRecientePorId(jid, anclaId)

  // El mensaje que trae el comando puede ser una imagen con pie de foto que
  // todavía no está en el historial (por ejemplo, ejecución desde la app).
  if (!ancla && imagenDeMedia(msg.message)) {
    ancla = {
      key: { ...msg.key },
      message: msg.message,
      ts: Date.now(),
      tipo: 'image',
      albumId: albumDeMedia(msg.message)
    }
  }

  if (!ancla && ctx?.quotedMessage && imagenDeMedia(ctx.quotedMessage)) {
    ancla = {
      key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant },
      message: ctx.quotedMessage,
      ts: Date.now(),
      tipo: 'image',
      albumId: albumDeMedia(ctx.quotedMessage)
    }
  }

  let candidatas = []

  if (ancla) {
    // Si la imagen pertenece a un álbum, el conjunto es el álbum completo.
    if (ancla.albumId) {
      candidatas = recientes
        .filter((e) => e.tipo === 'image' && e.albumId === ancla.albumId)
        .reverse()
    }

    // Si no hay álbum, se toman las imágenes anteriores a la citada (incluida).
    if (!candidatas.length) {
      const indice = recientes.findIndex((e) => e.key?.id === ancla.key?.id)
      let hasta
      if (indice >= 0) {
        hasta = recientes.slice(indice)
      } else {
        hasta = [ancla, ...recientes]
      }
      candidatas = hasta
        .filter((e) => e.tipo === 'image')
        .slice(0, opciones.cantidad || MAX_IMAGENES)
        .reverse()
    }
  } else {
    const recientesImg = recientes.filter((e) => e.tipo === 'image')
    candidatas = recientesImg
      .slice(0, opciones.cantidad || MAX_IMAGENES)
      .reverse()
  }

  // Sin cantidad explícita se usan todas las recientes (máximo por seguridad),
  // pero solo las de los últimos 15 minutos para no mezclar conversaciones viejas.
  if (!ancla?.albumId && opciones.cantidad == null) {
    const limite = Date.now() - 15 * 60 * 1000
    candidatas = candidatas.filter((e) => e.ts >= limite)
  }

  // Deduplica conservando el orden.
  const vistas = new Set()
  return candidatas.filter((e) => {
    const id = e.key?.id || Math.random()
    if (vistas.has(id)) return false
    vistas.add(id)
    return !!imagenDeMedia(e.message)
  })
}

/** Audio citado o último audio/video del chat (si se pidió con --musica). */
function objetivoAudio(msg, opciones) {
  const jid = msg.key.remoteJid
  const ctx = contextoMedia(msg.message)
  const q = ctx?.quotedMessage ? normalizarMedia(ctx.quotedMessage) : null
  const tipoCitado = q ? tipoDeMedia(q) : null

  if (q && (tipoCitado === 'audio' || tipoCitado === 'video')) {
    return {
      target: {
        key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant },
        message: ctx.quotedMessage
      },
      tipo: tipoCitado
    }
  }

  if (opciones.usarUltimoAudio) {
    const ultimo = obtenerUltimoMedia(jid)
    const tipo = ultimo ? tipoDeMedia(normalizarMedia(ultimo.message)) : null
    if (ultimo && (tipo === 'audio' || tipo === 'video')) {
      return {
        target: { key: ultimo.key, message: ultimo.message },
        tipo
      }
    }
  }

  return null
}

function extensionDeImagen(mimetype = '') {
  if (/png/i.test(mimetype)) return 'png'
  if (/webp/i.test(mimetype)) return 'webp'
  return 'jpg'
}

/** Descarga las imágenes con concurrencia limitada y conserva el orden. */
async function descargarImagenes(entradas, sock, jid, alProgresar) {
  const buffers = new Array(entradas.length).fill(null)
  let indice = 0
  let listas = 0

  async function trabajador() {
    while (indice < entradas.length) {
      const i = indice++
      const entrada = entradas[i]
      try {
        buffers[i] = await descargarMediaConRespaldo(
          { key: entrada.key, message: entrada.message },
          jid,
          sock
        )
      } catch {}
      listas++
      alProgresar?.(listas, entradas.length)
    }
  }

  const total = Math.min(3, entradas.length)
  await Promise.all(Array.from({ length: total }, () => trabajador()))
  return buffers
}

function dimensionesDeImagen(archivo) {
  return new Promise((resolve) => {
    const proceso = spawn('ffprobe', [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height',
      '-of', 'csv=s=x:p=0',
      archivo
    ], { stdio: ['ignore', 'pipe', 'ignore'] })

    let salida = ''
    proceso.stdout.on('data', (d) => { salida += d.toString() })
    proceso.on('error', () => resolve(null))
    proceso.on('close', (codigo) => {
      const [w, h] = String(salida).trim().split('x').map(Number)
      resolve(codigo === 0 && w > 0 && h > 0 ? { width: w, height: h } : null)
    })
  })
}

function lienzoPara(dimensiones, orientacion) {
  if (orientacion === 'vertical') return { W: 720, H: 1280 }
  if (orientacion === 'horizontal') return { W: 1280, H: 720 }
  if (orientacion === 'cuadrado') return { W: 1080, H: 1080 }

  if (dimensiones) {
    const ratio = dimensiones.width / dimensiones.height
    if (ratio > 1.2) return { W: 1280, H: 720 }
    if (ratio < 0.83) return { W: 720, H: 1280 }
  }
  return { W: 1080, H: 1080 }
}

/**
 * Construye el MP4 con FFmpeg en una sola pasada (transiciones + Ken Burns).
 * @returns {Promise<{buffer: Buffer|null, error: string}>}
 */
export function crearVideo({ imagenes, audio, duracionAudio, opciones }) {
  return new Promise(async (resolve) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `slideshow_${id}_`))
    const salida = path.join(dir, 'video.mp4')
    const rutas = []

    try {
      imagenes.forEach((imagen, i) => {
        const ext = extensionDeImagen(imagen.mimetype)
        const ruta = path.join(dir, `img_${i}.${ext}`)
        fs.writeFileSync(ruta, imagen.buffer)
        rutas.push(ruta)
      })
    } catch (err) {
      fs.rmSync(dir, { recursive: true, force: true })
      return resolve({ buffer: null, error: `No se pudieron preparar las imágenes: ${err.message}` })
    }

    let rutaAudio = null
    if (audio?.buffer?.length) {
      rutaAudio = path.join(dir, 'audio.bin')
      try { fs.writeFileSync(rutaAudio, audio.buffer) } catch { rutaAudio = null }
    }

    try {
      const n = rutas.length
      const { W, H } = lienzoPara(await dimensionesDeImagen(rutas[0]), opciones.orientacion)

      const fade = 0.6
      let segDur
      if (rutaAudio && duracionAudio > 0) {
        // Reparte el audio entre las imágenes y descuenta los solapes.
        segDur = Math.max(1.2, (duracionAudio + (n - 1) * fade) / n)
      } else {
        segDur = Math.min(10, Math.max(1, opciones.duracion || 3))
      }

      let frames = Math.max(2, Math.round(segDur * FPS))
      segDur = frames / FPS
      const transicion = Math.min(fade, Math.max(0.2, segDur * 0.3))
      const total = n * segDur - (n - 1) * transicion

      // Escala a 1.5x del lienzo: el zoompan reduce desde ahí y mantiene nitidez.
      const SW = Math.round(W * 1.5 / 2) * 2
      const SH = Math.round(H * 1.5 / 2) * 2

      const filtros = []
      for (let i = 0; i < n; i++) {
        const zoomIn = i % 2 === 0
        const z = !opciones.zoom
          ? '1'
          : zoomIn
            ? `1+0.10*on/${frames - 1}`
            : `1.10-0.10*on/${frames - 1}`
        filtros.push(
          `[${i}:v]scale=${SW}:${SH}:force_original_aspect_ratio=increase,` +
          `crop=${SW}:${SH},` +
          `zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':` +
          `d=${frames}:s=${W}x${H}:fps=${FPS},setsar=1,format=yuv420p[v${i}]`
        )
      }

      let ultimo = 'v0'
      for (let i = 1; i < n; i++) {
        const offset = (segDur * i) - (transicion * i)
        const etiqueta = i === n - 1 ? 'vunido' : `x${i}`
        filtros.push(
          `[${ultimo}][v${i}]xfade=transition=${opciones.transicion}:` +
          `duration=${transicion.toFixed(3)}:offset=${offset.toFixed(3)}[${etiqueta}]`
        )
        ultimo = etiqueta
      }

      const inicioFadeOut = Math.max(0, total - 0.5)
      filtros.push(
        `[${ultimo}]fade=t=in:st=0:d=0.3,` +
        `fade=t=out:st=${inicioFadeOut.toFixed(3)}:d=0.5[vout]`
      )

      const args = ['-y', '-nostdin', '-hide_banner', '-loglevel', 'error']
      for (const ruta of rutas) args.push('-i', ruta)
      if (rutaAudio) args.push('-i', rutaAudio)

      if (rutaAudio) {
        filtros.push(
          `[${n}:a]aresample=44100,apad,` +
          `afade=t=in:st=0:d=0.15,` +
          `afade=t=out:st=${Math.max(0, total - 0.35).toFixed(3)}:d=0.35[aout]`
        )
      }

      args.push('-filter_complex', filtros.join(';'), '-map', '[vout]')
      if (rutaAudio) args.push('-map', '[aout]')
      args.push(
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '23',
        '-pix_fmt', 'yuv420p',
        '-r', String(FPS),
        '-movflags', '+faststart',
        '-t', total.toFixed(3)
      )
      if (rutaAudio) args.push('-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2')
      args.push(salida)

      const proceso = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] })
      let error = ''
      proceso.stderr.on('data', (d) => { error += d.toString() })

      proceso.on('error', (err) => finalizar(null, err.message))
      proceso.on('close', (codigo) => {
        let buffer = null
        try {
          if (codigo === 0 && fs.existsSync(salida) && fs.statSync(salida).size > 0) {
            buffer = fs.readFileSync(salida)
          }
        } catch {}
        finalizar(buffer, codigo === 0 ? '' : (error.trim().split('\n').slice(-3).join('\n') || `FFmpeg salió con código ${codigo}`))
      })

      function finalizar(buffer, mensajeError) {
        try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
        resolve({ buffer, error: mensajeError, duracion: total })
      }
    } catch (err) {
      try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
      resolve({ buffer: null, error: err.message || String(err) })
    }
  })
}

export async function ejecutar(sock, msg) {
  return ejecutarConOpciones(sock, msg)
}

/** Variante estática: mismas fuentes y opciones, pero sin efecto Ken Burns. */
export async function ejecutarEstatico(sock, msg) {
  return ejecutarConOpciones(sock, msg, { zoom: false, comando: 'videoestatico' })
}

async function ejecutarConOpciones(sock, msg, base = {}) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const { comando = 'slideshow', ...baseOpciones } = base
  const opciones = { ...parsearArgumentos(msg, p), ...baseOpciones }

  if (opciones.textoFish === '' && /\b(--decir|--texto|--fish|--tts|--narracion|--narración)\b/i.test(textoDe(msg))) {
    // Permite responder a un texto con "$slideshow --decir" para narrarlo.
    opciones.textoFish = textoCitado(msg).trim()
  }

  let estado = null
  const progreso = async (texto) => {
    if (!estado) estado = await crearEstado(sock, jid, texto, msg)
    else await estado.editar(texto)
  }

  try {
    const entradas = recolectarImagenes(msg, opciones)
    if (!entradas.length) {
      return sock.sendMessage(jid, {
        text: `⚠️ No encontré imágenes para el video.\n\n` +
          `Envía fotos (o un álbum) y luego *${p}${comando}*. ` +
          `También puedes responder a una foto con *${p}${comando}*.\n\n${ayuda(p, comando)}`
      }, { quoted: msg })
    }

    await progreso(`🖼️ Preparando ${entradas.length} imagen(es)...`)
    const buffers = await descargarImagenes(entradas, sock, jid, (listas, total) => {
      progreso(`⬇️ Descargando imágenes... (${listas}/${total})`).catch(() => {})
    })

    const imagenes = []
    for (let i = 0; i < entradas.length; i++) {
      const media = imagenDeMedia(entradas[i].message)
      if (!buffers[i]?.length) continue
      imagenes.push({
        buffer: buffers[i],
        mimetype: media?.mimetype || 'image/jpeg'
      })
    }

    if (!imagenes.length) {
      return progreso('❌ No pude descargar las imágenes. Inténtalo de nuevo.')
    }

    // Audio: narración de Fish o audio citado/último.
    let audio = null
    let duracionAudio = 0
    let origenAudio = ''

    if (opciones.textoFish) {
      const cfgFish = await cargarFish()
      const max = cfgFish.maxCaracteres || 1000
      if (opciones.textoFish.length > max) {
        return progreso(
          `❌ El texto para la voz es muy largo (${opciones.textoFish.length}/${max} caracteres). ` +
          `Acórtalo un poco.`
        )
      }

      await progreso('🐟 Generando la voz con Fish Audio...')

      let voz
      let nombreVoz = ''
      if (opciones.vozFish) {
        const identificador = opciones.vozFish.toLowerCase()
        if (['default', 'predeterminada', 'reset', 'ninguna'].includes(identificador)) {
          // Fuerza la voz por defecto de Fish para este video.
          voz = ''
        } else {
          const modelo = await obtenerModelo(opciones.vozFish, cfgFish)
          if (!modelo) {
            return progreso(
              `❌ No existe una voz de Fish con el ID *${opciones.vozFish}*.\n\n` +
              `Busca voces con *${p}fish buscar <nombre>* y copia su ID.`
            )
          }
          voz = modelo.id
          nombreVoz = modelo.titulo ? ` · ${modelo.titulo}` : ''
        }
      } else {
        voz = (await vozDelChat(jid)) ?? cfgFish.voz
      }

      let mp3
      try {
        mp3 = await sintetizar(opciones.textoFish, { voz, cfg: cfgFish })
      } catch (err) {
        return progreso(`❌ No pude generar la voz con Fish Audio.\n${err.message || err}`)
      }

      audio = { buffer: mp3 }
      duracionAudio = await duracionDeBuffer(mp3)
      origenAudio = `Fish Audio${nombreVoz}`
    } else {
      const fuente = objetivoAudio(msg, opciones)
      if (fuente) {
        await progreso('🎵 Descargando el audio...')
        try {
          const buffer = await descargarMediaConRespaldo(fuente.target, jid, sock)
          if (buffer?.length) {
            audio = { buffer }
            duracionAudio = await duracionDeBuffer(buffer)
            origenAudio = fuente.tipo === 'video' ? 'audio del video' : 'audio'
          }
        } catch {}
        if (!audio) {
          await progreso('⚠️ No pude descargar el audio; el video será sin sonido.')
        }
      }
    }

    const duracionTexto = audio && duracionAudio > 0
      ? `~${Math.round(duracionAudio)}s`
      : ''
    await progreso(
      `🎬 Creando el video con ${imagenes.length} imagen(es)` +
      (duracionTexto ? ` y ${duracionTexto} de audio` : '') + '...'
    )

    const resultado = await crearVideo({
      imagenes,
      audio,
      duracionAudio,
      opciones
    })

    if (!resultado.buffer?.length) {
      return progreso(`❌ No pude crear el video.\n${resultado.error || ''}`.trim())
    }

    const detalles = [
      `🎬 *Video creado*`,
      `• ${imagenes.length} imagen(es)`,
      `• ${resultado.duracion ? `${resultado.duracion.toFixed(1)}s` : ''}`.replace(/•\s*$/, ''),
      origenAudio ? `• Voz: *${origenAudio}*` : ''
    ].filter(Boolean).join('\n')

    await estado?.eliminar()
    return sock.sendMessage(jid, {
      video: resultado.buffer,
      mimetype: 'video/mp4',
      caption: detalles,
      gifPlayback: false
    }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando slideshow:', err)
    return progreso(`❌ Error al crear el video.\n${err.message || err}`)
  }
}
