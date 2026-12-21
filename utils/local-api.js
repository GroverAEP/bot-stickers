import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, execSync } from 'node:child_process'
import { downloadMediaMessage, prepareWAMessageMedia } from '@whiskeysockets/baileys'
import config from '../config.js'
import { crearContexto, ejecutarEnContexto } from './cola.js'
import {
  agregarUsuarioPermitido,
  eliminarUsuarioPermitido,
  limpiarChatPermitido,
  listarTodosLosAccesos
} from './acceso.js'
import { guardarAjustes, obtenerAjustes } from './ajustes.js'
import {
  MAXIMO_KEYS as MAXIMO_KEYS_FISH,
  agregarKey as agregarKeyFish,
  eliminarKeys as eliminarKeysFish,
  enmascarar as enmascararKeyFish,
  obtenerKeys as obtenerKeysFish
} from './fish-keys.js'
import {
  MODELOS_VALIDOS as MODELOS_FISH,
  guardarModeloFish,
  restablecerModeloFish
} from './fish-modelo.js'
import {
  buscarVoces as buscarVocesFish,
  cargarConfig as cargarFishConfig,
  guardarVozDelChat,
  limpiarCache as limpiarCacheFish,
  vozDelChat
} from './fishaudio.js'
import {
  MAXIMO_VOCES as MAXIMO_VOCES_FISH,
  agregarVozFavorita as agregarVozFavoritaFish,
  listarVocesFavoritas as listarVocesFavoritasFish,
  quitarVozFavorita as quitarVozFavoritaFish
} from './fish-voces.js'
import { DIR_MODELOS, PYTHON as PYTHON_CHANGEVOICE, listarVoces } from './changevoice.js'
import {
  MODELOS_RECOMENDADOS,
  detenerServidor,
  estadoServidor,
  guardarModeloOllama,
  guardarUrlOllama,
  iniciarServidor,
  obtenerConfigOllama
} from './ollama.js'

const MEDIA_DIR = path.join(os.tmpdir(), 'citeva-app-media')
fs.mkdirSync(MEDIA_DIR, { recursive: true })

const VERSION_PKG = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'))
    return pkg.version || '1.0.0'
  } catch {
    return '1.0.0'
  }
})()

// ── WebSocket RFC 6455 minimal (cero dependencias externas) ────────────
const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

function encodeWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length
  let header
  if (len < 126) {
    header = Buffer.alloc(2)
    header[0] = 0x80 | opcode
    header[1] = len
  } else if (len < 65536) {
    header = Buffer.alloc(4)
    header[0] = 0x80 | opcode
    header[1] = 126
    header.writeUInt16BE(len, 2)
  } else {
    header = Buffer.alloc(10)
    header[0] = 0x80 | opcode
    header[1] = 127
    header.writeBigUInt64BE(BigInt(len), 2)
  }
  return Buffer.concat([header, payloadBuf])
}

function decodeWsFrames(buffer) {
  const frames = []
  let offset = 0
  while (offset + 2 <= buffer.length) {
    const first = buffer[offset]
    const second = buffer[offset + 1]
    const opcode = first & 0x0f
    const masked = (second & 0x80) !== 0
    let payloadLen = second & 0x7f
    let pos = offset + 2

    if (payloadLen === 126) {
      if (pos + 2 > buffer.length) break
      payloadLen = buffer.readUInt16BE(pos)
      pos += 2
    } else if (payloadLen === 127) {
      if (pos + 8 > buffer.length) break
      payloadLen = Number(buffer.readBigUInt64BE(pos))
      pos += 8
    }

    const maskOffset = masked ? 4 : 0
    if (pos + maskOffset + payloadLen > buffer.length) break

    let payload = buffer.subarray(pos + maskOffset, pos + maskOffset + payloadLen)
    if (masked) {
      const mask = buffer.subarray(pos, pos + 4)
      const unmasked = Buffer.alloc(payloadLen)
      for (let i = 0; i < payloadLen; i++) {
        unmasked[i] = payload[i] ^ mask[i % 4]
      }
      payload = unmasked
    }

    frames.push({ opcode, payload })
    offset = pos + maskOffset + payloadLen
  }
  return { frames, remaining: buffer.subarray(offset) }
}

// ── Multipart parser sencillo para POST /api/media ─────────────────────
function parseMultipartFile(rawBuffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType || '')
  if (!match) return null
  const boundary = match[1] || match[2]
  const boundaryBuf = Buffer.from(`--${boundary}`)

  let pos = rawBuffer.indexOf(boundaryBuf)
  while (pos !== -1) {
    const start = pos + boundaryBuf.length
    if (rawBuffer.subarray(start, start + 2).toString() === '--') break
    const headerStart = start + 2 // skip \r\n
    const headerEnd = rawBuffer.indexOf(Buffer.from('\r\n\r\n'), headerStart)
    if (headerEnd === -1) break

    const headersText = rawBuffer.subarray(headerStart, headerEnd).toString('utf8')
    const nextBoundary = rawBuffer.indexOf(boundaryBuf, headerEnd + 4)
    if (nextBoundary === -1) break

    const body = rawBuffer.subarray(headerEnd + 4, nextBoundary - 2) // trim trailing \r\n
    const nameMatch = /name="([^"]+)"/i.exec(headersText)
    const fileMatch = /filename="([^"]*)"/i.exec(headersText)
    const mimeMatch = /Content-Type:\s*([^\r\n]+)/i.exec(headersText)

    if (fileMatch || (nameMatch && nameMatch[1] === 'file')) {
      return {
        filename: (fileMatch?.[1] || 'archivo.bin').replace(/[^\w.\-]/g, '_'),
        mimeType: mimeMatch?.[1]?.trim() || 'application/octet-stream',
        buffer: body
      }
    }
    pos = nextBoundary
  }
  return null
}

function checkCmdExists(cmd) {
  try {
    const out = execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'], timeout: 2500 })
    return { available: true, detail: String(out).split('\n')[0].trim().slice(0, 80) }
  } catch {
    return { available: false, detail: 'No detectado en PATH' }
  }
}

function getDiskInfo() {
  try {
    if (typeof fs.statfsSync === 'function') {
      const stat = fs.statfsSync(process.cwd())
      const total = stat.blocks * stat.bsize
      const free = stat.bavail * stat.bsize
      const usedPercent = total > 0 ? ((total - free) / total) * 100 : 0
      return {
        usedPercent: Number(usedPercent.toFixed(1)),
        freeGb: Number((free / (1024 ** 3)).toFixed(2))
      }
    }
  } catch {}
  return { usedPercent: 0, freeGb: 0 }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > 10 * 1024 * 1024) {
        reject(new Error('Payload demasiado grande'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim()
        resolve(raw ? JSON.parse(raw) : {})
      } catch (e) {
        reject(e)
      }
    })
    req.on('error', reject)
  })
}

function readRawBody(req, maxBytes = 100 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) {
        reject(new Error('Archivo excede el tamaño máximo permitido'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

// ── Modelos RVC para .cambiarvoz ───────────────────────────────────────
const PYTHON_EXTRAER_ZIP = `
import sys, zipfile, os
zip_path, destino = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(zip_path) as z:
    for info in z.infolist():
        nombre = info.filename.replace('\\\\', '/')
        partes = [p for p in nombre.split('/') if p not in ('', '.')]
        if nombre.startswith('/') or '..' in partes:
            raise SystemExit('Entrada insegura dentro del ZIP: ' + info.filename)
    z.extractall(destino)
`

function normalizarNombreRvc(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 42)
}

function buscarArchivosRecursivo(directorio, extension) {
  const encontrados = []
  const pendientes = [directorio]
  while (pendientes.length) {
    const actual = pendientes.pop()
    let entradas = []
    try {
      entradas = fs.readdirSync(actual, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entrada of entradas) {
      const ruta = path.join(actual, entrada.name)
      if (entrada.isDirectory()) pendientes.push(ruta)
      else if (new RegExp(`\\.${extension}$`, 'i').test(entrada.name)) encontrados.push(ruta)
    }
  }
  encontrados.sort()
  return encontrados
}

function resumenModeloRvc(voz) {
  let sizeBytes = 0
  try {
    sizeBytes = fs.statSync(voz.modelo).size
  } catch {}
  return {
    nombre: voz.nombre,
    etiqueta: voz.etiqueta,
    archivo: path.basename(voz.modelo),
    indice: voz.indice ? path.basename(voz.indice) : '',
    indexDisponible: Boolean(voz.indice),
    sizeBytes,
    predeterminado: voz.nombre === 'miku'
  }
}

function respuestaModelosRvc() {
  return {
    models: listarVoces().map(resumenModeloRvc),
    total: listarVoces().length
  }
}

// Catálogo descriptivo para el panel móvil
const METADATA_COMANDOS = {
  s: { area: 'Stickers', description: 'Convierte imagen, video o GIF a sticker WebP.', parameters: '[aspect|crop|full]', example: '.s crop', mediaType: 'image_or_video' },
  mix: { area: 'Stickers', description: 'Crea un Sound Sticker animado con audio.', parameters: '[aspect|crop|full|1:1|16:9|9:16]', example: '.mix', mediaType: 'image_or_video' },
  mixsplit: { area: 'Stickers', description: 'Parte un video en 2 stickers con audio.', parameters: '[aspect|crop|full]', example: '.mixsplit', mediaType: 'image_or_video' },
  mixlr: { area: 'Stickers', description: 'Parte un video horizontalmente [Izq | Der] con sonido.', parameters: '[aspect|crop|full]', example: '.mixlr', mediaType: 'image_or_video' },
  mixcolor: { area: 'Stickers', description: 'Sound Sticker con ecualizador multicolor.', parameters: '', example: '.mixcolor', mediaType: 'image_or_video' },
  mixlink: { area: 'Stickers', description: 'Descarga video de URL y crea Sound Sticker.', parameters: '<url> [aspect|crop|full]', example: '.mixlink https://youtu.be/xxx', requiresArgs: true },
  remix: { area: 'Stickers', description: 'Crea un sticker con audio de TikTok u otra red, o reemplaza el audio de un sticker.', parameters: '<url> [aspect|crop|full]', example: '.remix https://vm.tiktok.com/XXXX', requiresArgs: true },
  fishmix: { area: 'Stickers', description: 'Cambia el audio del sticker/imagen/GIF/video citado por una voz de Fish Audio.', parameters: '<texto>', example: '.fishmix Hola, ¿cómo estás?', mediaType: 'sticker', requiresArgs: true },
  ssa: { area: 'Stickers', description: 'Fusiona sticker en caché con audio o video.', parameters: '', example: '.ssa', mediaType: 'audio' },
  calidad: { area: 'Stickers', description: 'Mejora la calidad de un sticker conservando animación y audio.', parameters: '[suave|fuerte]', example: '.hd', mediaType: 'sticker' },
  pack: { area: 'Stickers', description: 'Pack sin audio desde enlaces separados por "-".', parameters: '<url1>-<url2>', example: '.packn url1-url2', mediaType: 'links', requiresArgs: true },
  packn: { area: 'Stickers', description: 'Pack sin audio desde enlaces separados por "-".', parameters: '<url1>-<url2>', example: '.packn url1-url2', mediaType: 'links', requiresArgs: true },
  packa: { area: 'Stickers', description: 'Stickers con audio desde enlaces separados por "-".', parameters: '<url1>-<url2>', example: '.packa url1-url2', mediaType: 'links', requiresArgs: true },
  cortar: { area: 'Edición', description: 'Recorta un video entre dos tiempos.', parameters: '<inicio> [fin]', example: '.cortar 5 15', mediaType: 'image_or_video', requiresArgs: true },
  dividir: { area: 'Edición', description: 'Divide un video en 2-10 partes iguales.', parameters: '<2-10>', example: '.dividir 3', mediaType: 'image_or_video', requiresArgs: true },
  girar: { area: 'Edición', description: 'Gira o voltea un video.', parameters: '<90|180|270|espejo|vertical>', example: '.girar 90', mediaType: 'image_or_video', requiresArgs: true },
  cv: { area: 'Edición', description: 'Cambia velocidad entre 1.0x y 3.0x.', parameters: '<1.0-3.0>', example: '.cv 1.5', mediaType: 'image_or_video', requiresArgs: true },
  mute: { area: 'Edición', description: 'Elimina el audio de un video.', parameters: '', example: '.mute', mediaType: 'image_or_video' },
  separar: { area: 'Edición', description: 'Separa video mudo (MP4) y audio (MP3).', parameters: '', example: '.separar', mediaType: 'image_or_video' },
  vimg: { area: 'Edición', description: 'Une una imagen y un audio en video MP4.', parameters: '[url_audio]', example: '.vimg', mediaType: 'image_or_video' },
  vaudio: { area: 'Utilidad', description: 'Fusiona o reemplaza audio en un video.', parameters: '[mix]', example: '.vaudio mix', mediaType: 'image_or_video' },
  adub: { area: 'Edición', description: 'Inserta un segundo audio en un rango.', parameters: '<inicio|inicio-fin>', example: '.adub 5-15', mediaType: 'image_or_video', requiresArgs: true },
  audfusi: { area: 'Edición', description: 'Mezcla varios audios en uno solo (simultáneos, no concatenados).', parameters: '[cantidad]', example: '.audfusi 2', mediaType: 'audio' },
  vs: { area: 'Edición', description: 'Extrae video y audio de un Sound Sticker.', parameters: '', example: '.vs', mediaType: 'sticker' },
  toimg: { area: 'Edición', description: 'Convierte sticker WebP a PNG.', parameters: '', example: '.toimg', mediaType: 'sticker' },
  tovideo: { area: 'Edición', description: 'Convierte sticker WebP a MP4.', parameters: '', example: '.tovideo', mediaType: 'sticker' },
  video: { area: 'Descargas', description: 'Descarga video MP4 desde URL o búsqueda.', parameters: '<url|nombre>', example: '.video https://youtu.be/xxx', requiresArgs: true },
  audio: { area: 'Descargas', description: 'Extrae o descarga audio MP3.', parameters: '<url|nombre>', example: '.audio https://youtu.be/xxx' },
  buscar: { area: 'Descargas', description: 'Busca videos en YouTube.', parameters: '<texto>', example: '.buscar lofi', requiresArgs: true },
  x: { area: 'Descargas', description: 'Descarga imágenes y videos de una publicación de X/Twitter.', parameters: '<enlace|id>', example: '.x https://x.com/usuario/status/1234567890', requiresArgs: true },
  anime: { area: 'Descargas', description: 'Busca anime y obtiene enlaces para ver o descargar episodios.', parameters: '<texto|info|ep|poster>', example: '.anime busco dark machine', requiresArgs: true },
  showme: { area: 'Descargas', description: 'Recupera medios de una sola visualización.', parameters: '', example: '.showme' },
  voz: { area: 'IA / Voz', description: 'Transcribe audio y procesa con Ollama.', parameters: '[limpio|resumen|pregunta|estado]', example: '.voz resumen', mediaType: 'audio' },
  chat: { area: 'IA / Voz', description: 'Conversa con el modelo local de Ollama.', parameters: '<texto|nuevo|estado|modelo>', example: '.chat ¿Qué es Termux?', requiresArgs: true },
  ollama: { area: 'IA / Voz', description: 'Administra el servidor Ollama y sus modelos.', parameters: '<estado|iniciar|detener|modelos|instalar|usar|recomendar>', example: '.ollama estado' },
  preguntar: { area: 'IA / Voz', description: 'Pregunta a Ollama y responde con una nota de voz de Fish Audio.', parameters: '<pregunta>', example: '.preguntar ¿Por qué el cielo es azul?', requiresArgs: true },
  auto: { area: 'IA / Voz', description: 'Activa respuestas automáticas a menciones y citas del bot.', parameters: '<on [texto|voz]|off|modo texto|voz|estado>', example: '.auto on voz' },
  decir: { area: 'IA / Voz', description: 'Genera nota de voz desde texto.', parameters: '<texto>', example: '.decir Hola', requiresArgs: true },
  vld: { area: 'IA / Voz', description: 'Genera voz de personaje (miku/teto).', parameters: '<miku|teto> <texto>', example: '.vld miku Hola', requiresArgs: true },
  fish: { area: 'IA / Voz', description: 'Genera voz con Fish Audio.', parameters: '<texto|buscar|voz>', example: '.fish Hola', requiresArgs: true },
  fishper: { area: 'IA / Voz', description: 'Ollama interpreta tu pedido para Fish Audio, quita etiquetas [emociones] y genera la nota de voz.', parameters: '<pedido>', example: '.fishper [feliz] Di hola con voz de Miku más lento', requiresArgs: true },
  vozgrupo: { area: 'IA / Voz', description: 'Cambia o muestra la voz de Fish Audio para este grupo de forma sencilla.', parameters: '[nombre|número|ver|reset|lista]', example: '.vozgrupo miku' },
  traducir: { area: 'IA / Voz', description: 'Traduce texto ES <-> EN.', parameters: '[es|en] <texto>', example: '.tr en Hola', requiresArgs: true },
  cambiarvoz: { area: 'Utilidad', description: 'Cambia la voz de un audio o video.', parameters: '<voz>', example: '.cambiarvoz miku', mediaType: 'audio' },
  voces: { area: 'IA / Voz', description: 'Lista las voces disponibles.', parameters: '', example: '.voces' },
  separarmusica: { area: 'Utilidad', description: 'Separa voz e instrumental de un audio/video.', parameters: '', example: '.separarmusica', mediaType: 'audio' },
  uniraudios: { area: 'Utilidad', description: 'Une varios audios en uno solo.', parameters: '', example: '.uniraudios', mediaType: 'audio' },
  cancelar: { area: 'Información', description: 'Cancela la tarea en cola del chat.', parameters: '', example: '.cancelar' },
  furryzone: { area: 'Furryzone', description: 'Genera una o varias imágenes furry desde texto con Perchance/Furchance (incluye NSFW).', parameters: '<descripción> [--n <cantidad>] [--estilo <nombre>] [--neg <texto>] [--nsfw]', example: '.furryzone un zorro rojo --n 4 --nsfw', requiresArgs: true },
  furrystyles: { area: 'Furryzone', description: 'Lista o filtra los estilos artísticos de Furryzone.', parameters: '[texto]', example: '.furrystyles kawaii' },
  pdfvideo: { area: 'Medios', description: 'Convierte un PDF en un video MP4 (una página por diapositiva).', parameters: '[--dur <seg>] [--ancho <px>]', example: '.pdfvideo --dur 3', mediaType: 'document' },
  aivideo: { area: 'IA / Voz', description: 'Genera un video corto con Google Flow (máx. 5 créditos).', parameters: '<descripción> [--horizontal] [--cuenta <perfil>]', example: '.aivideo un gato astronauta', requiresArgs: true },
  dado: { area: 'Juegos', description: 'Lanza 1 a 10 dados.', parameters: '[1-10]', example: '.dado 3' },
  moneda: { area: 'Juegos', description: 'Lanza una moneda.', parameters: '[cara|cruz]', example: '.moneda cara' },
  ppt: { area: 'Juegos', description: 'Piedra, papel o tijera.', parameters: '[piedra|papel|tijera]', example: '.ppt tijera' },
  rom: { area: 'Juegos', description: 'Busca ROMs homebrew/open source y analiza archivos .gb/.gbc.', parameters: '[buscar <juego>|fuentes|archivo]', example: '.rom buscar tetris' },
  add_user: { area: 'Acceso', description: 'Autoriza usuario de forma permanente.', parameters: '[@usuario]', example: '.add_user', ownerOnly: true },
  delete_user: { area: 'Acceso', description: 'Retira acceso de un usuario.', parameters: '[@usuario]', example: '.delete_user', ownerOnly: true },
  quitar_todos: { area: 'Acceso', description: 'Quita todos los accesos del chat.', parameters: '', example: '.quitar_todos', ownerOnly: true },
  kick: { area: 'Acceso', description: 'Encuesta de expulsión.', parameters: '<@usuario>', example: '.kick @usuario', requiresArgs: true },
  desactivargrupo: { area: 'Acceso', description: 'Encuesta para desactivar el bot en el grupo.', parameters: '', example: '.desactivargrupo' },
  activargrupo: { area: 'Acceso', description: 'Reactiva el bot en un grupo desactivado.', parameters: '', example: '.activargrupo' },
  autorizar: { area: 'Acceso', description: 'Encuesta para autorizar acceso.', parameters: '<@usuario>', example: '.autorizar @usuario', requiresArgs: true },
  revision: { area: 'Acceso', description: 'Encuesta para solicitud pendiente.', parameters: '', example: '.revision' },
  grant_top: { area: 'Acceso', description: 'Autoriza al azar del top 5 likes.', parameters: '', example: '.grant_top' },
  cerrar: { area: 'Acceso', description: 'Cierra encuesta abierta.', parameters: '', example: '.cerrar' },
  top: { area: 'Acceso', description: 'Top 5 miembros con más likes.', parameters: '', example: '.top' },
  ajustes: { area: 'Acceso', description: 'Configura encuestas, atajo, IA y Fish.', parameters: '[votos|minutos|atajo|ia|ia_prompt|ia_palabras|ia_contexto|ia_hilos|ia_keep_alive|reset]', example: '.ajustes ia' },
  help: { area: 'Información', description: 'Lista todos los comandos.', parameters: '', example: '.help' },
  quitarfondo: { area: 'Edicion', description: 'Quita el fondo de una imagen o sticker (modelo Xenova/modnet).', parameters: '[fps <10|12>] [maxframes <60>]', example: '.quitarfondo' }
}

export function crearServidorLocal({
  comandos,
  getSock,
  onRestart,
  onLogout,
  onRequestQr,
  onQrRefresh,
  onRequestPairCode,
  onRateLimit
}) {
  const startedAt = Date.now()
  const host = process.env.CITEVA_API_HOST || '127.0.0.1'
  const port = Number(process.env.PORT || process.env.CITEVA_API_PORT || 3000)
  const token = process.env.CITEVA_API_TOKEN || ''

  const wsClients = new Set()
  const uploadedMedia = new Map() // mediaId -> { path, filename, mimeType, sizeBytes }
  const resultMedia = new Map() // mediaId -> { path, filename, mimeType }
  const results = []
  const logs = []
  const knownChats = new Map() // jid -> { jid, name, isGroup }
  // Chats privados donde el propietario ya envió algún mensaje propio,
  // con la marca de tiempo del último mensaje para ordenarlos y limitarlos.
  const ownerPrivateChats = new Map()
  const MAX_PRIVADOS = 25

  function idAlterno(jid) {
    const id = normalizarId(jid)
    if (!id) return ''
    if (id.endsWith('@lid')) return lidToPn.get(id) || ''
    return pnToLid.get(id) || ''
  }

  function esErrorRateLimit(err) {
    if (!err) return false
    const texto = [
      err.message,
      err.output?.payload?.error,
      err.data?.error,
      typeof err === 'string' ? err : ''
    ].filter(Boolean).join(' ').toLowerCase()
    if (err.output?.statusCode === 429 || err.statusCode === 429) return true
    return /rate[-_ ]?overlimit|rate[-_ ]?limit|too many requests|demasiadas peticiones|429/.test(texto)
  }
  const hourlyBuckets = new Map() // '19h' -> { hour, messages, commands }

  // ── Resolución de nombres (contactos, LIDs y grupos) ──────────────────
  // Baileys puede entregar JIDs @lid y @g.us; aquí se mantienen cachés de
  // contactos, grupos y nombres push para mostrar siempre nombres reales.
  const contactCache = new Map() // jid normalizado -> Contact
  const groupCache = new Map() // jid de grupo -> GroupMetadata parcial
  const pushNames = new Map() // jid normalizado -> nombre visible
  const lidToPn = new Map()
  const pnToLid = new Map()

  function normalizarId(jid = '') {
    const texto = String(jid || '').trim()
    if (!texto) return ''
    const [usuario, servidor] = texto.split('@')
    if (!servidor) {
      return /^\d{5,}$/.test(usuario) ? `${usuario}@s.whatsapp.net` : ''
    }
    return `${usuario.split(':')[0]}@${servidor}`
  }

  function limpiarNombre(raw) {
    const texto = String(raw || '').trim()
    if (!texto) return ''
    const lower = texto.toLowerCase()
    if (
      lower.includes('@g.us') ||
      lower.includes('@lid') ||
      lower.endsWith('@s.whatsapp.net') ||
      lower.endsWith('@c.us')
    ) {
      return ''
    }
    return texto
  }

  function registrarPar(a, b) {
    const idA = normalizarId(a)
    const idB = normalizarId(b)
    if (!idA || !idB) return
    if (idA.endsWith('@lid') && idB.endsWith('@s.whatsapp.net')) {
      lidToPn.set(idA, idB)
      pnToLid.set(idB, idA)
    } else if (idB.endsWith('@lid') && idA.endsWith('@s.whatsapp.net')) {
      lidToPn.set(idB, idA)
      pnToLid.set(idA, idB)
    }
  }

  function nombreDeContacto(c) {
    if (!c) return ''
    return limpiarNombre(c.name || c.notify || c.verifiedName || c.username)
  }

  function indexarContacto(contacto) {
    if (!contacto || typeof contacto !== 'object') return
    const ids = [contacto.id, contacto.lid, contacto.phoneNumber]
      .map(normalizarId)
      .filter(Boolean)
    if (!ids.length) return

    const previo = contactCache.get(ids[0]) || {}
    const fusionado = { ...previo }
    for (const campo of ['id', 'lid', 'phoneNumber', 'name', 'notify', 'verifiedName', 'username']) {
      const valor = contacto[campo]
      if (valor !== undefined && valor !== null && String(valor).trim() !== '') {
        fusionado[campo] = valor
      }
    }
    for (const id of ids) contactCache.set(id, fusionado)

    const lid = normalizarId(
      contacto.lid || (String(contacto.id || '').endsWith('@lid') ? contacto.id : '')
    )
    const pn = normalizarId(
      contacto.phoneNumber ||
        (String(contacto.id || '').endsWith('@s.whatsapp.net') ? contacto.id : '')
    )
    if (lid && pn) registrarPar(lid, pn)

    const nombre = nombreDeContacto(fusionado)
    if (nombre) {
      for (const id of ids) pushNames.set(id, nombre)
    }
  }

  function indexarContactosDeSock(sock) {
    const contactos = sock?.store?.contacts
    if (contactos) {
      const valores = contactos instanceof Map ? [...contactos.values()] : Object.values(contactos)
      for (const c of valores) indexarContacto(c)
    }
    const chats = sock?.store?.chats
    if (chats) {
      const valores = chats instanceof Map ? [...chats.values()] : Object.values(chats)
      for (const c of valores) {
        if (!c || typeof c !== 'object') continue
        const id = normalizarId(c.id || c.jid)
        if (!id) continue
        if (id.endsWith('@g.us')) cacheGroup({ id, subject: c.subject || c.name })
        else {
          const nombre = limpiarNombre(c.name || c.subject)
          if (nombre) pushNames.set(id, nombre)
        }
      }
    }
  }

  function cacheGroup(grupo) {
    if (!grupo || typeof grupo !== 'object') return
    const id = normalizarId(grupo.id)
    if (!id) return
    const previo = groupCache.get(id) || {}
    const subject = limpiarNombre(grupo.subject || grupo.name) || previo.subject || ''
    const participantsCount =
      grupo.participants?.length ?? grupo.size ?? previo.participantsCount ?? 0
    groupCache.set(id, { ...previo, id, subject, participantsCount })
    const existente = knownChats.get(id)
    if (existente && subject) existente.name = subject
    for (const participante of grupo.participants || []) indexarContacto(participante)
  }

  function resolverNombreUsuarioSync(jid) {
    const id = normalizarId(jid)
    if (!id) return ''
    let nombre = nombreDeContacto(contactCache.get(id)) || pushNames.get(id) || ''
    if (!nombre) {
      const alterno = id.endsWith('@lid') ? lidToPn.get(id) : pnToLid.get(id)
      if (alterno) {
        nombre =
          nombreDeContacto(contactCache.get(alterno)) ||
          pushNames.get(alterno) ||
          ''
      }
    }
    return limpiarNombre(nombre)
  }

  async function resolverNombreUsuario(sock, jid) {
    const id = normalizarId(jid)
    if (!id) return ''
    indexarContactosDeSock(sock)
    let nombre = resolverNombreUsuarioSync(id)
    if (nombre) return nombre
    const lidMapping = sock?.signalRepository?.lidMapping
    try {
      if (id.endsWith('@lid') && lidMapping?.getPNForLID) {
        const pn = await lidMapping.getPNForLID(id)
        if (pn) {
          registrarPar(id, pn)
          nombre = resolverNombreUsuarioSync(id)
          if (nombre) return nombre
        }
      } else if (id.endsWith('@s.whatsapp.net') && lidMapping?.getLIDForPN) {
        const lid = await lidMapping.getLIDForPN(id)
        if (lid) {
          registrarPar(lid, id)
          nombre = resolverNombreUsuarioSync(id)
          if (nombre) return nombre
        }
      }
    } catch {}
    return ''
  }

  async function obtenerGruposParticipando(sock) {
    const mapa = new Map()
    if (sock && state.connected) {
      try {
        const grupos = await sock.groupFetchAllParticipating()
        for (const g of Object.values(grupos || {})) {
          cacheGroup(g)
          mapa.set(normalizarId(g.id), g)
        }
      } catch {}
    }
    for (const [id, g] of groupCache.entries()) {
      if (!mapa.has(id)) mapa.set(id, g)
    }
    return mapa
  }

  async function resolverNombreGrupo(sock, jid, gruposMap) {
    const id = normalizarId(jid)
    if (!id) return ''
    let grupo = gruposMap?.get(id) || groupCache.get(id)
    if (!grupo && sock && state.connected && sock.groupMetadata) {
      try {
        grupo = await sock.groupMetadata(id)
        cacheGroup(grupo)
      } catch {}
    }
    return limpiarNombre(
      grupo?.subject || grupo?.name || knownChats.get(id)?.name || ''
    )
  }

  async function enriquecerAccesos(sock, accesos) {
    const gruposMap = await obtenerGruposParticipando(sock)
    return Promise.all(
      (accesos || []).map(async (entrada) => {
        const chatJid = entrada.chat
        const esGrupo = chatJid.endsWith('@g.us')
        const chatName = esGrupo
          ? await resolverNombreGrupo(sock, chatJid, gruposMap)
          : await resolverNombreUsuario(sock, chatJid)
        const users = await Promise.all(
          (entrada.users || []).map(async (u) => {
            const nombre = await resolverNombreUsuario(sock, u.jid)
            return {
              ...u,
              name: nombre || undefined
            }
          })
        )
        return {
          ...entrada,
          chatName: chatName || undefined,
          name: chatName || undefined,
          isGroup: esGrupo,
          users
        }
      })
    )
  }

  const state = {
    connectionState: 'disconnected', // connected | disconnected | awaiting_qr | error
    connected: false,
    number: '',
    qr: null,
    pairingCode: null,
    errorMessage: null,
    messagesProcessed: 0,
    commandsExecuted: 0,
    stickersGenerated: 0,
    recentErrors: 0
  }

  function touchHourly(type) {
    const label = `${String(new Date().getHours()).padStart(2, '0')}h`
    const bucket = hourlyBuckets.get(label) || { hour: label, messages: 0, commands: 0 }
    if (type === 'message') bucket.messages += 1
    if (type === 'command') bucket.commands += 1
    hourlyBuckets.set(label, bucket)
    if (hourlyBuckets.size > 12) {
      const oldest = hourlyBuckets.keys().next().value
      hourlyBuckets.delete(oldest)
    }
  }

  function broadcast(type, data) {
    const payload = Buffer.from(JSON.stringify({ type, data }), 'utf8')
    const frame = encodeWsFrame(0x1, payload)
    for (const client of wsClients) {
      if (!client.socket.destroyed) {
        try {
          client.socket.write(frame)
        } catch {}
      }
    }
  }

  // Evita ráfagas de eventos cuando Baileys sincroniza contactos/grupos.
  let chatsUpdatedTimer = null
  function notificarChatsActualizados() {
    if (chatsUpdatedTimer) return
    chatsUpdatedTimer = setTimeout(() => {
      chatsUpdatedTimer = null
      broadcast('chats.updated', {})
    }, 800)
    chatsUpdatedTimer.unref?.()
  }

  function pushLog(level, message, source = 'bot') {
    const entry = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      level,
      message: String(message),
      ts: Math.floor(Date.now() / 1000),
      source
    }
    logs.unshift(entry)
    if (logs.length > 400) logs.length = 400
    broadcast('log', entry)
  }

  function buildCatalog() {
    const seen = new Set()
    const list = []
    for (const mod of comandos.values()) {
      if (seen.has(mod)) continue
      seen.add(mod)
      const names = Array.isArray(mod.nombre) ? mod.nombre : [mod.nombre]
      const primary = names[0]
      const meta = METADATA_COMANDOS[primary] || {}
      list.push({
        name: primary,
        aliases: names.slice(1),
        area: meta.area || 'Información',
        description: meta.description || `Ejecuta .${primary}`,
        parameters: meta.parameters || '',
        example: meta.example || `${config.prefijo}${primary}`,
        mediaType: meta.mediaType || 'none',
        requiresArgs: !!meta.requiresArgs,
        ownerOnly: !!meta.ownerOnly
      })
    }
    return list
  }

  function sendJson(res, status, data) {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
    })
    res.end(JSON.stringify(data))
  }

  function checkAuth(req) {
    if (!token) return true
    const auth = req.headers.authorization || ''
    return auth === `Bearer ${token}`
  }

  function saveResultMedia(buffer, ext, mimeType) {
    const id = `res_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const filename = `${id}.${ext}`
    const filePath = path.join(MEDIA_DIR, filename)
    fs.writeFileSync(filePath, buffer)
    resultMedia.set(id, { path: filePath, filename, mimeType })
    return {
      type: ext === 'webp' ? 'sticker' : mimeType.startsWith('video') ? 'video' : mimeType.startsWith('audio') ? 'audio' : 'image',
      url: `/api/media/${id}`,
      filename,
      mimeType,
      sizeBytes: buffer.length
    }
  }

  function textosDeContenido(content) {
    if (!content || typeof content !== 'object') return []
    if (typeof content.text === 'string' || typeof content.caption === 'string') {
      return [content.text, content.caption]
        .filter((t) => typeof t === 'string' && t.trim())
        .map((t) => t.trim())
    }
    const msg = content.viewOnceMessage?.message
      || content.viewOnceMessageV2?.message
      || content.ephemeralMessage?.message
      || content
    const candidatos = [
      msg.conversation,
      msg.extendedTextMessage?.text,
      msg.interactiveMessage?.body?.text,
      msg.interactiveMessage?.header?.title,
      msg.listMessage?.description,
      msg.buttonsMessage?.contentText,
      msg.templateMessage?.hydratedTemplate?.hydratedContentText
    ]
    return [...new Set(
      candidatos
        .filter((t) => typeof t === 'string' && t.trim())
        .map((t) => t.trim())
    )]
  }

  function capturarBufferMedia(content, capturedMedia) {
    if (!content || typeof content !== 'object') return
    if (Buffer.isBuffer(content.sticker)) {
      capturedMedia.push(saveResultMedia(content.sticker, 'webp', 'image/webp'))
    } else if (Buffer.isBuffer(content.image)) {
      capturedMedia.push(saveResultMedia(content.image, 'png', content.mimetype || 'image/png'))
    } else if (Buffer.isBuffer(content.video)) {
      capturedMedia.push(saveResultMedia(content.video, 'mp4', content.mimetype || 'video/mp4'))
    } else if (Buffer.isBuffer(content.audio)) {
      capturedMedia.push(saveResultMedia(content.audio, 'mp3', content.mimetype || 'audio/mpeg'))
    } else if (Buffer.isBuffer(content.document)) {
      const mime = content.mimetype || 'application/octet-stream'
      const ext = /pdf/i.test(mime) ? 'pdf' : 'bin'
      capturedMedia.push(saveResultMedia(content.document, ext, mime))
    }
  }

  function crearEnvioSimulado(jid, content) {
    const id = `app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const [texto] = textosDeContenido(content)
    let message = {}
    if (texto) {
      message = { conversation: texto }
    } else if (Buffer.isBuffer(content?.image)) {
      message = { imageMessage: { caption: content.caption || '' } }
    } else if (Buffer.isBuffer(content?.video)) {
      message = { videoMessage: { caption: content.caption || '' } }
    } else if (Buffer.isBuffer(content?.sticker)) {
      message = { stickerMessage: {} }
    } else if (Buffer.isBuffer(content?.audio)) {
      message = { audioMessage: {} }
    } else if (Buffer.isBuffer(content?.document)) {
      message = { documentMessage: { caption: content.caption || '' } }
    } else if (content && typeof content === 'object') {
      message = content
    }
    return {
      key: { remoteJid: jid, fromMe: true, id },
      message
    }
  }

  async function capturarMediaRelay(message, jid, runId, capturedMedia) {
    if (!message || typeof message !== 'object') return
    const contenido = message.viewOnceMessage?.message
      || message.viewOnceMessageV2?.message
      || message.ephemeralMessage?.message
      || message
    let tipo = ''
    if (contenido.stickerMessage) tipo = 'sticker'
    else if (contenido.imageMessage) tipo = 'image'
    else if (contenido.videoMessage || contenido.ptvMessage) tipo = 'video'
    else if (contenido.audioMessage) tipo = 'audio'
    else if (contenido.documentMessage) tipo = 'document'
    if (!tipo) return

    try {
      const buffer = await downloadMediaMessage(
        {
          key: { remoteJid: jid, fromMe: true, id: runId },
          message: contenido
        },
        'buffer',
        {}
      )
      if (!buffer?.length) return
      const media = contenido.stickerMessage
        || contenido.imageMessage
        || contenido.videoMessage
        || contenido.ptvMessage
        || contenido.audioMessage
        || contenido.documentMessage
      const mime = media?.mimetype || ''
      if (tipo === 'sticker' || tipo === 'image') {
        const ext = tipo === 'sticker' || /webp/i.test(mime)
          ? 'webp'
          : (/png/i.test(mime) ? 'png' : 'jpg')
        capturedMedia.push(
          saveResultMedia(buffer, ext, mime || (ext === 'webp' ? 'image/webp' : 'image/jpeg'))
        )
      } else if (tipo === 'video') {
        capturedMedia.push(saveResultMedia(buffer, 'mp4', mime || 'video/mp4'))
      } else if (tipo === 'audio') {
        const ext = /ogg|opus/i.test(mime) ? 'ogg' : 'mp3'
        capturedMedia.push(
          saveResultMedia(buffer, ext, mime || (ext === 'ogg' ? 'audio/ogg' : 'audio/mpeg'))
        )
      } else if (tipo === 'document') {
        const ext = /pdf/i.test(mime) ? 'pdf' : 'bin'
        capturedMedia.push(saveResultMedia(buffer, ext, mime || 'application/octet-stream'))
      }
    } catch {
      // Si el medio no se puede descargar, el comando igual conserva su texto.
    }
  }

  const appCommandQueue = []
  let appCommandActive = null

  function drenarColaComandos() {
    if (appCommandActive) return
    while (appCommandQueue.length) {
      const job = appCommandQueue.shift()
      if (job.entry.status !== 'queued') continue
      appCommandActive = job
      ejecutarTrabajoEncolado(job)
      return
    }
  }

  async function ejecutarTrabajoEncolado(job) {
    const { entry, fullText, run } = job
    entry.status = 'running'
    entry.message = 'En proceso...'
    pushLog('process', `PROCESS: comando ${fullText} en proceso`, 'local-api')
    broadcast('command.result', entry)
    try {
      await run()
    } finally {
      // Solo libera la cola si este trabajo sigue siendo el activo; si fue
      // cancelado, la cancelación ya liberó el turno para el siguiente.
      if (appCommandActive === job) {
        appCommandActive = null
        drenarColaComandos()
      }
    }
  }

  function cancelarComandoEnEspera(id) {
    const idx = appCommandQueue.findIndex((job) => job.entry.id === id)
    if (idx < 0) return false
    const [job] = appCommandQueue.splice(idx, 1)
    job.cancelado = true
    job.entry.status = 'error'
    job.entry.message = 'Comando cancelado por el usuario.'
    pushLog('warn', `Comando ${job.fullText} cancelado en espera (WAIT)`, 'local-api')
    broadcast('command.result', job.entry)
    return true
  }

  function cancelarComandoActivo(id) {
    const job = appCommandActive
    if (!job || job.entry.id !== id) return false
    job.cancelado = true
    job.entry.status = 'error'
    job.entry.message = 'Comando cancelado por el usuario.'
    try {
      job.contexto?.control?.abort()
    } catch {}
    pushLog('warn', `Comando ${job.fullText} cancelado en ejecución (PROCESS)`, 'local-api')
    broadcast('command.result', job.entry)
    appCommandActive = null
    drenarColaComandos()
    return true
  }

  function cancelarComando(id) {
    return cancelarComandoEnEspera(id) || cancelarComandoActivo(id)
  }

  async function executeLocalCommand({ chat, command, args = [], mediaIds = [] }) {
    const sock = getSock()
    if (!sock || !state.connected) {
      throw new Error('WhatsApp aún no está conectado. Vincula por QR o código de 8 dígitos.')
    }

    const cleanCmd = String(command).trim().replace(/^[.!/-]+/, '').toLowerCase()
    const mod = comandos.get(cleanCmd)
    if (!mod) {
      throw new Error(`Comando .${cleanCmd} no encontrado.`)
    }

    const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const createdAt = new Date().toISOString()
    const fullText = `${config.prefijo}${cleanCmd}${args.length ? ' ' + args.join(' ') : ''}`
    const entry = {
      id: runId,
      command: cleanCmd,
      chat,
      args,
      status: 'queued',
      createdAt,
      message: 'En espera...',
      media: []
    }
    results.unshift(entry)
    if (results.length > 100) results.length = 100
    pushLog('wait', `WAIT: comando ${fullText} en espera`, 'local-api')
    broadcast('command.result', entry)

    const contexto = crearContexto({ jid: chat, comando: cleanCmd })
    const job = {
      entry,
      fullText,
      contexto,
      cancelado: false,
      run: async () => {
        const capturedTexts = []
        const capturedMedia = []

        const wrappedSock = new Proxy(sock, {
          get(target, prop) {
            if (prop === 'sendMessage') {
              return async (jid, content, options) => {
                // Se envía de verdad al chat destino y también se guarda una
                // copia del texto/medio para mostrarlo en el panel.
                const enviado = await target.sendMessage(jid, content, options)
                capturedTexts.push(...textosDeContenido(content))
                capturarBufferMedia(content, capturedMedia)
                return enviado
              }
            }
            if (prop === 'relayMessage') {
              return async (jid, message, options) => {
                // Los comandos que usan relayMessage (stickers con audio,
                // selectores, etc.) también deben llegar al chat real.
                const resultado = await target.relayMessage(jid, message, options)
                capturedTexts.push(...textosDeContenido(message))
                await capturarMediaRelay(message, jid, runId, capturedMedia)
                return resultado
              }
            }
            if (prop === 'sendPresenceUpdate') {
              return async () => undefined
            }
            const val = target[prop]
            return typeof val === 'function' ? val.bind(target) : val
          }
        })

        try {
          let triggerMsg = {
            key: { remoteJid: chat, fromMe: true, id: runId },
            message: { conversation: fullText }
          }

          if (mediaIds.length > 0 && uploadedMedia.has(mediaIds[0])) {
            const item = uploadedMedia.get(mediaIds[0])
            const buf = fs.readFileSync(item.path)
            const mime = item.mimeType || ''
            const filename = item.filename || ''
            const esVideo = mime.startsWith('video/') || /\.(mp4|mov|mkv|webm)$/i.test(filename)
            const esAudio = mime.startsWith('audio/') || /\.(mp3|ogg|opus|wav|m4a)$/i.test(filename)
            const esSticker = /\.webp$/i.test(filename) || mime === 'image/webp'
            const esPdf = /pdf/i.test(mime) || /\.pdf$/i.test(filename)
            let sendPayload
            if (esVideo) {
              sendPayload = { video: buf, mimetype: mime || 'video/mp4' }
            } else if (esAudio) {
              sendPayload = { audio: buf, mimetype: mime || 'audio/mpeg' }
            } else if (esSticker) {
              sendPayload = { sticker: buf }
            } else if (esPdf) {
              sendPayload = {
                document: buf,
                mimetype: 'application/pdf',
                fileName: filename || 'archivo.pdf'
              }
            } else {
              sendPayload = { image: buf, mimetype: mime || 'image/jpeg' }
            }

            // Se prepara el medio localmente (sin enviarlo al chat) para que los
            // comandos puedan descargarlo desde el mensaje de activación.
            const userJid = sock.authState?.creds?.me?.id || sock.user?.id
            const preparado = await prepareWAMessageMedia(sendPayload, {
              upload: sock.waUploadToServer,
              ...(userJid ? { userJid } : {})
            })
            const contenidoMedia = preparado?.videoMessage
              || preparado?.imageMessage
              || preparado?.documentMessage
            const esSoloAdjunto = esAudio || esSticker
            if (esSoloAdjunto) {
              triggerMsg = {
                key: { remoteJid: chat, fromMe: true, id: runId },
                message: {
                  extendedTextMessage: {
                    text: fullText,
                    contextInfo: {
                      stanzaId: runId,
                      participant: userJid,
                      quotedMessage: preparado
                    }
                  }
                }
              }
            } else {
              if (fullText && contenidoMedia) contenidoMedia.caption = fullText
              triggerMsg = {
                key: { remoteJid: chat, fromMe: true, id: runId },
                message: preparado
              }
            }
          }

          await ejecutarEnContexto(contexto, () => mod.ejecutar(wrappedSock, triggerMsg))
          if (job.cancelado || contexto.signal.aborted) {
            entry.status = 'error'
            entry.message = 'Comando cancelado por el usuario.'
            return
          }
          state.commandsExecuted += 1
          touchHourly('command')

          entry.status = 'success'
          entry.message = [...new Set(capturedTexts)].join('\n').trim()
            || `Comando ${config.prefijo}${cleanCmd} completado.`
          entry.media = capturedMedia
          pushLog('info', `App ejecutó ${fullText} en ${chat}`, 'local-api')
        } catch (err) {
          if (job.cancelado || contexto.signal.aborted || err?.cancelado) {
            entry.status = 'error'
            entry.message = 'Comando cancelado por el usuario.'
            return
          }
          state.recentErrors += 1
          entry.status = 'error'
          entry.message = err?.message || String(err)
          pushLog('error', `Error en ${fullText}: ${entry.message}`, 'local-api')
          if (esErrorRateLimit(err)) onRateLimit?.(err)
        }
        if (job.cancelado || contexto.signal.aborted) return
        broadcast('command.result', entry)
      }
    }

    appCommandQueue.push(job)
    drenarColaComandos()
    return entry
  }

  let servicesCache = null
  let servicesCacheAt = 0
  async function getServicesStatus() {
    if (servicesCache && Date.now() - servicesCacheAt < 10000) return servicesCache
    const ffmpeg = checkCmdExists('ffmpeg -version')
    const ytdlp = checkCmdExists('yt-dlp --version')
    const ollamaBin = checkCmdExists('ollama --version')
    const ollamaState = await estadoServidor({ timeoutMs: 800 })
    let hfOk = false
    try {
      hfOk = fs.existsSync(path.resolve('node_modules/@huggingface/transformers'))
    } catch {}
    servicesCache = {
      FFmpeg: ffmpeg,
      'yt-dlp': ytdlp,
      Ollama: {
        available: ollamaState.disponible,
        detail: ollamaState.disponible
          ? `${ollamaState.modelo} · ${ollamaState.modelos.length} modelo(s) en ${ollamaState.url}`
          : (ollamaBin.available
              ? `Instalado pero detenido (${ollamaState.url})`
              : 'No instalado (pkg install ollama)')
      },
      'Hugging Face': { available: hfOk, detail: hfOk ? 'Instalado' : 'Módulo opcional no instalado' }
    }
    servicesCacheAt = Date.now()
    return servicesCache
  }

  const resumenFish = async (chat = '') => {
    const cfg = await cargarFishConfig()
    const keys = (cfg.apiKeys && cfg.apiKeys.length
      ? cfg.apiKeys
      : (cfg.apiKey ? [cfg.apiKey] : []))
    return {
      keys: keys.map(enmascararKeyFish),
      keysCount: keys.length,
      maxKeys: MAXIMO_KEYS_FISH,
      modelo: cfg.modelo,
      modelos: MODELOS_FISH,
      vozDefault: cfg.voz || '',
      vozChat: chat ? (await vozDelChat(chat)) || '' : '',
      vocesFavoritas: listarVocesFavoritasFish(),
      maxVocesFavoritas: MAXIMO_VOCES_FISH,
      chat: chat || null
    }
  }

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
      })
      return res.end()
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`)
    const pathname = url.pathname

    if (pathname.startsWith('/api/') && !checkAuth(req)) {
      return sendJson(res, 401, { error: 'Token inválido' })
    }

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          version: VERSION_PKG,
          uptime: Math.floor((Date.now() - startedAt) / 1000),
          prefix: config.prefijo,
          number: state.number,
          activeCommands: new Set(comandos.values()).size
        })
      }

      if (req.method === 'GET' && pathname === '/api/status') {
        const memMb = Math.round(process.memoryUsage().rss / (1024 * 1024))
        const cpu = Number((os.loadavg()[0] * 10).toFixed(1))
        return sendJson(res, 200, {
          connected: state.connected,
          state: state.connectionState,
          number: state.number,
          uptime: Math.floor((Date.now() - startedAt) / 1000),
          version: VERSION_PKG,
          prefix: config.prefijo,
          activeCommands: new Set(comandos.values()).size,
          sessionActive: fs.existsSync(path.resolve('sesion/creds.json')),
          qr: state.qr,
          pairingCode: state.pairingCode,
          error: state.errorMessage,
          metrics: {
            messages: state.messagesProcessed,
            commands: state.commandsExecuted,
            stickers: state.stickersGenerated,
            errors: state.recentErrors,
            cpu,
            ram: memMb
          },
          disk: getDiskInfo(),
          hourlyActivity: [...hourlyBuckets.values()],
          services: await getServicesStatus()
        })
      }

      if (req.method === 'GET' && pathname === '/api/ollama/status') {
        const ollamaBin = checkCmdExists('ollama --version')
        const estado = await estadoServidor({ timeoutMs: 1500 })
        return sendJson(res, 200, {
          ...estado,
          installedBinary: ollamaBin.available,
          recommended: MODELOS_RECOMENDADOS
        })
      }

      if (req.method === 'POST' && pathname === '/api/ollama/start') {
        const resStart = await iniciarServidor({ esperarMs: 25000 })
        servicesCacheAt = 0
        pushLog('info', `Servidor Ollama iniciado en ${resStart.url}`, 'ollama')
        return sendJson(res, 200, resStart)
      }

      if (req.method === 'POST' && pathname === '/api/ollama/stop') {
        const resStop = await detenerServidor()
        servicesCacheAt = 0
        pushLog('warn', 'Servidor Ollama detenido desde la app móvil', 'ollama')
        return sendJson(res, 200, resStop)
      }

      if (req.method === 'GET' && pathname === '/api/qr') {
        // `?refresh=1` reinicia la conexión de vinculación y espera un QR
        // nuevo. Sirve cuando el QR mostrado ya caducó o no se escanea.
        if (url.searchParams.get('refresh') === '1' && !state.connected) {
          state.qr = null
          state.errorMessage = null
          if (onQrRefresh) await onQrRefresh()
          else await onRestart?.()
          for (let i = 0; i < 40 && !state.qr; i++) {
            await new Promise(r => setTimeout(r, 250))
          }
        }
        // Sin refresco: si ya hay un QR vigente, se devuelve tal cual.
        if (!state.qr) await onRequestQr?.()
        return sendJson(res, 200, { qr: state.qr })
      }

      if (req.method === 'POST' && pathname === '/api/pair-code') {
        const body = await readJsonBody(req)
        const code = await onRequestPairCode?.(body.phone || body.numero || '')
        state.pairingCode = code
        return sendJson(res, 200, { code })
      }

      if (req.method === 'POST' && pathname === '/api/restart') {
        pushLog('warn', 'Reiniciando conexión WhatsApp desde la app móvil...', 'system')
        await onRestart?.()
        return sendJson(res, 200, { ok: true })
      }

      if (req.method === 'POST' && pathname === '/api/stop') {
        pushLog('warn', `Deteniendo el bot desde la app móvil (puerto ${port})...`, 'system')
        sendJson(res, 200, {
          ok: true,
          port,
          message: `Bot detenido. Puerto ${port} liberado.`
        })
        // Se responde primero y luego se cierra el servidor y el proceso para
        // liberar el puerto desde donde se esté ejecutando el bot.
        setTimeout(() => {
          try {
            for (const client of wsClients) {
              try { client.socket.destroy() } catch {}
            }
            try { server.closeAllConnections?.() } catch {}
            try { server.close() } catch {}
            setTimeout(() => process.exit(0), 50)
          } catch {
            process.exit(0)
          }
        }, 250)
        return
      }

      if (req.method === 'POST' && pathname === '/api/logout') {
        pushLog('warn', 'Cerrando sesión de WhatsApp (eliminando sesion/)...', 'baileys')
        await onLogout?.()
        return sendJson(res, 200, { ok: true })
      }

      if (req.method === 'GET' && pathname === '/api/commands') {
        return sendJson(res, 200, buildCatalog())
      }

      if (req.method === 'GET' && pathname === '/api/chats') {
        const sock = getSock()
        indexarContactosDeSock(sock)
        const list = []
        const agregados = new Set()
        if (sock?.user?.id) {
          const myJid = `${sock.user.id.split(':')[0]}@s.whatsapp.net`
          list.push({
            jid: myJid,
            name: 'Tú (Chat personal)',
            isGroup: false,
            isSelf: true
          })
          agregados.add(myJid)
        }
        const gruposMap = await obtenerGruposParticipando(sock)
        for (const [id, g] of gruposMap.entries()) {
          if (!id || agregados.has(id)) continue
          agregados.add(id)
          list.push({
            jid: id,
            name: limpiarNombre(g.subject || g.name) || '',
            isGroup: true,
            participantsCount: g.participants?.length || g.participantsCount || 0
          })
        }
        const alt = (jid) => idAlterno(jid)
        const esPrivadoDelPropietario = (jid) =>
          ownerPrivateChats.has(jid) || ownerPrivateChats.has(alt(jid))
        const marcaPropietario = (jid) =>
          ownerPrivateChats.get(jid) ?? ownerPrivateChats.get(alt(jid)) ?? 0
        for (const c of knownChats.values()) {
          const jid = normalizarId(c.jid)
          if (!jid || agregados.has(jid)) continue
          const esGrupo = jid.endsWith('@g.us')
          // Los chats privados solo se listan si el propietario ya escribió en ellos.
          if (!esGrupo && !esPrivadoDelPropietario(jid)) continue
          agregados.add(jid)
          let nombre = ''
          if (esGrupo) {
            nombre = await resolverNombreGrupo(sock, jid, gruposMap)
          } else {
            nombre =
              (await resolverNombreUsuario(sock, jid)) ||
              limpiarNombre(c.name)
          }
          list.push({
            jid,
            name: nombre || '',
            isGroup: esGrupo,
            participantsCount: c.participantsCount,
            _ownerAt: esGrupo ? 0 : marcaPropietario(jid)
          })
        }
        // Chats con acceso configurado: los grupos siempre; los privados solo
        // si el propietario ya tiene un mensaje propio ahí.
        for (const acceso of listarTodosLosAccesos()) {
          const jid = normalizarId(acceso.chat)
          if (!jid || agregados.has(jid)) continue
          const esGrupo = jid.endsWith('@g.us')
          if (!esGrupo && !esPrivadoDelPropietario(jid)) continue
          agregados.add(jid)
          const nombre = esGrupo
            ? await resolverNombreGrupo(sock, jid, gruposMap)
            : await resolverNombreUsuario(sock, jid)
          list.push({
            jid,
            name: nombre || '',
            isGroup: esGrupo,
            participantsCount: esGrupo
              ? gruposMap.get(jid)?.participants?.length || 0
              : undefined,
            _ownerAt: esGrupo ? 0 : marcaPropietario(jid)
          })
        }
        // Grupos y luego privados, conservando el chat propio al inicio.
        const propio = list.slice(0, sock?.user?.id ? 1 : 0)
        const resto = list.slice(propio.length)
        const grupos = resto
          .filter((c) => c.isGroup)
          .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'es'))
        const privados = resto
          .filter((c) => !c.isGroup)
          .sort((a, b) => (b._ownerAt || 0) - (a._ownerAt || 0))
          .slice(0, Math.max(0, MAX_PRIVADOS - propio.length))
        const limpiar = ({ _ownerAt, ...c }) => c
        return sendJson(res, 200, [
          ...propio.map(limpiar),
          ...grupos.map(limpiar),
          ...privados.map(limpiar)
        ])
      }

      if (req.method === 'POST' && pathname === '/api/media') {
        const raw = await readRawBody(req)
        const parsed = parseMultipartFile(raw, req.headers['content-type'])
        if (!parsed) {
          return sendJson(res, 400, { error: 'Multipart inválido o archivo ausente' })
        }
        const mediaId = `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
        const dest = path.join(MEDIA_DIR, `${mediaId}_${parsed.filename}`)
        fs.writeFileSync(dest, parsed.buffer)
        uploadedMedia.set(mediaId, {
          path: dest,
          filename: parsed.filename,
          mimeType: parsed.mimeType,
          sizeBytes: parsed.buffer.length
        })
        return sendJson(res, 200, {
          mediaId,
          filename: parsed.filename,
          mimeType: parsed.mimeType,
          sizeBytes: parsed.buffer.length
        })
      }

      if (req.method === 'GET' && pathname.startsWith('/api/media/')) {
        const id = decodeURIComponent(pathname.slice('/api/media/'.length))
        const item = resultMedia.get(id) || uploadedMedia.get(id)
        if (!item || !fs.existsSync(item.path)) {
          return sendJson(res, 404, { error: 'Archivo no encontrado' })
        }
        res.writeHead(200, {
          'Content-Type': item.mimeType || 'application/octet-stream',
          'Content-Disposition': `inline; filename="${item.filename}"`
        })
        return fs.createReadStream(item.path).pipe(res)
      }

      if (req.method === 'POST' && pathname === '/api/commands/cancel') {
        const body = await readJsonBody(req)
        const ok = cancelarComando(String(body.id || ''))
        if (!ok) return sendJson(res, 404, { error: 'Comando no encontrado o ya finalizado' })
        return sendJson(res, 200, { ok: true })
      }

      if (req.method === 'POST' && pathname === '/api/commands/run') {
        const body = await readJsonBody(req)
        const result = await executeLocalCommand({
          chat: body.chat,
          command: body.command,
          args: Array.isArray(body.args) ? body.args : [],
          mediaIds: Array.isArray(body.mediaIds) ? body.mediaIds : []
        })
        return sendJson(res, 200, result)
      }

      if (req.method === 'GET' && pathname === '/api/results') {
        return sendJson(res, 200, results)
      }

      if (req.method === 'GET' && pathname === '/api/access') {
        const sock = getSock()
        indexarContactosDeSock(sock)
        const accesos = await enriquecerAccesos(sock, listarTodosLosAccesos())
        const porChat = new Map(accesos.map((a) => [a.chat, a]))
        const gruposMap = await obtenerGruposParticipando(sock)
        for (const [id, grupo] of gruposMap.entries()) {
          if (!id || !id.endsWith('@g.us') || porChat.has(id)) continue
          const nombre = limpiarNombre(grupo?.subject || grupo?.name || '')
          porChat.set(id, {
            chat: id,
            chatName: nombre || undefined,
            name: nombre || undefined,
            isGroup: true,
            users: []
          })
        }
        const favoritas = listarVocesFavoritasFish()
        const resultado = await Promise.all(
          [...porChat.values()].map(async (entrada) => {
            const voz = (await vozDelChat(entrada.chat)) || ''
            const favorita = favoritas.find((v) => v.id === voz)
            return {
              ...entrada,
              fishVoice: voz,
              fishVoiceTitle: favorita?.titulo || ''
            }
          })
        )
        return sendJson(res, 200, resultado)
      }

      if (req.method === 'POST' && pathname === '/api/access') {
        const body = await readJsonBody(req)
        const ok = agregarUsuarioPermitido(body.chat, body.jid)
        if (!ok) return sendJson(res, 400, { error: 'Chat o JID inválido' })
        broadcast('access.updated', { chat: body.chat, users: [] })
        return sendJson(res, 200, { ok: true })
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/access/')) {
        const parts = pathname.slice('/api/access/'.length).split('/').map(decodeURIComponent)
        if (parts.length === 2) {
          eliminarUsuarioPermitido(parts[0], parts[1])
          broadcast('access.updated', { chat: parts[0], users: [] })
          return sendJson(res, 200, { ok: true })
        }
        if (parts.length === 1 && parts[0]) {
          limpiarChatPermitido(parts[0])
          broadcast('access.updated', { chat: parts[0], users: [] })
          return sendJson(res, 200, { ok: true })
        }
      }

      if (pathname === '/api/fish' || pathname.startsWith('/api/fish/')) {
        const chat = url.searchParams.get('chat') || ''

        if (req.method === 'GET' && pathname === '/api/fish') {
          return sendJson(res, 200, await resumenFish(chat))
        }

        if (req.method === 'GET' && pathname === '/api/fish/voices') {
          try {
            const q = url.searchParams.get('q') || ''
            const cfg = await cargarFishConfig()
            const voces = await buscarVocesFish(q, { cfg, limite: 12 })
            return sendJson(res, 200, {
              voices: voces.map((v) => ({
                id: v.id,
                titulo: v.titulo,
                idiomas: v.idiomas || []
              }))
            })
          } catch (err) {
            return sendJson(res, 400, { error: err?.message || 'No se pudieron buscar voces.' })
          }
        }

        if (req.method === 'POST' && pathname === '/api/fish/keys') {
          const body = await readJsonBody(req)
          const resultado = agregarKeyFish(body.key || '')
          if (!resultado.ok) {
            const error = resultado.motivo === 'lleno'
              ? `Ya hay ${MAXIMO_KEYS_FISH} API keys guardadas. Borra alguna primero.`
              : 'La API key está vacía.'
            return sendJson(res, 400, { error })
          }
          limpiarCacheFish()
          return sendJson(res, 200, await resumenFish(chat))
        }

        if (req.method === 'DELETE' && pathname === '/api/fish/keys') {
          eliminarKeysFish()
          limpiarCacheFish()
          return sendJson(res, 200, await resumenFish(chat))
        }

        if (req.method === 'PUT' && pathname === '/api/fish/model') {
          const body = await readJsonBody(req)
          const modelo = String(body.modelo || '').trim()
          if (!modelo || modelo === 'reset') {
            restablecerModeloFish()
          } else if (!guardarModeloFish(modelo)) {
            return sendJson(res, 400, { error: 'Modelo de Fish no válido.' })
          }
          limpiarCacheFish()
          return sendJson(res, 200, await resumenFish(chat))
        }

        if (req.method === 'PUT' && pathname === '/api/fish/voice') {
          const body = await readJsonBody(req)
          const chatId = String(body.chat || '').trim()
          if (!chatId) return sendJson(res, 400, { error: 'Falta el chat.' })
          const voz = String(body.voz || '').trim()
          await guardarVozDelChat(chatId, voz || null)
          return sendJson(res, 200, { ok: true, chat: chatId, voz })
        }

        return sendJson(res, 404, { error: 'Ruta Fish no encontrada' })
      }

      if (pathname === '/api/rvc' || pathname.startsWith('/api/rvc/')) {
        if (req.method === 'GET' && pathname === '/api/rvc') {
          return sendJson(res, 200, respuestaModelosRvc())
        }

        if (req.method === 'POST' && pathname === '/api/rvc') {
          const nombre = normalizarNombreRvc(url.searchParams.get('nombre') || '')
          if (!nombre) {
            return sendJson(res, 400, {
              error: 'Indica un nombre válido para el modelo (letras, números, guion o guion bajo).'
            })
          }
          if (nombre === 'miku') {
            return sendJson(res, 400, {
              error: 'El modelo "miku" está protegido y no se puede reemplazar desde la app.'
            })
          }

          let raw
          try {
            raw = await readRawBody(req, 700 * 1024 * 1024)
          } catch {
            return sendJson(res, 413, {
              error: 'El ZIP supera el tamaño máximo permitido (700 MB).'
            })
          }

          const parsed = parseMultipartFile(raw, req.headers['content-type'])
          if (!parsed) {
            return sendJson(res, 400, { error: 'Multipart inválido o ZIP ausente.' })
          }
          if (!/\.zip$/i.test(parsed.filename)) {
            return sendJson(res, 400, { error: 'El archivo debe ser un ZIP (.zip).' })
          }

          const sobrescribir = ['1', 'true', 'si', 'sí'].includes(
            String(url.searchParams.get('sobrescribir') || '').toLowerCase()
          )
          const destino = path.join(DIR_MODELOS, nombre)
          if (fs.existsSync(destino) && !sobrescribir) {
            return sendJson(res, 409, {
              error: `El modelo "${nombre}" ya existe. Elimínalo primero o confirma que deseas reemplazarlo.`,
              existe: true,
              nombre
            })
          }

          const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'citeva-rvc-'))
          const zipPath = path.join(tmp, 'modelo.zip')
          const extraido = path.join(tmp, 'contenido')
          try {
            fs.writeFileSync(zipPath, parsed.buffer)
            fs.mkdirSync(extraido, { recursive: true })
            try {
              execFileSync(PYTHON_CHANGEVOICE, ['-c', PYTHON_EXTRAER_ZIP, zipPath, extraido], {
                timeout: 180000,
                stdio: ['ignore', 'pipe', 'pipe']
              })
            } catch (err) {
              const detalle = String(err?.stderr || err?.message || '').trim()
              return sendJson(res, 400, {
                error: `No se pudo leer el ZIP. ${detalle.slice(0, 180)}`.trim()
              })
            }

            const pths = buscarArchivosRecursivo(extraido, 'pth')
            if (!pths.length) {
              return sendJson(res, 400, {
                error: 'El ZIP no contiene ningún archivo .pth (modelo RVC).'
              })
            }
            if (pths.length > 1) {
              return sendJson(res, 400, {
                error: 'El ZIP contiene varios archivos .pth. Incluye un solo modelo por ZIP.'
              })
            }
            const pth = pths[0]
            const indices = buscarArchivosRecursivo(extraido, 'index')
            const indice = indices[0] || null

            if (fs.existsSync(destino)) fs.rmSync(destino, { recursive: true, force: true })
            fs.mkdirSync(destino, { recursive: true })
            fs.copyFileSync(pth, path.join(destino, path.basename(pth)))
            if (indice) fs.copyFileSync(indice, path.join(destino, path.basename(indice)))

            const modelo = listarVoces().find((v) => v.nombre === nombre)
            broadcast('rvc.updated', { nombre })
            return sendJson(res, 200, {
              ok: true,
              model: modelo ? resumenModeloRvc(modelo) : null,
              message: `Modelo "${nombre}" instalado. Úsalo con .voces ${nombre} o .cambiarvoz ${nombre}.`
            })
          } catch (err) {
            return sendJson(res, 500, {
              error: `No se pudo instalar el modelo: ${err?.message || 'error desconocido'}`
            })
          } finally {
            try {
              fs.rmSync(tmp, { recursive: true, force: true })
            } catch {}
          }
        }

        if (req.method === 'DELETE' && pathname.startsWith('/api/rvc/')) {
          const nombre = normalizarNombreRvc(
            decodeURIComponent(pathname.slice('/api/rvc/'.length))
          )
          if (!nombre) return sendJson(res, 400, { error: 'Nombre de modelo inválido.' })
          if (nombre === 'miku') {
            return sendJson(res, 400, {
              error: 'El modelo "miku" es el predeterminado y está protegido.'
            })
          }
          const destino = path.join(DIR_MODELOS, nombre)
          if (!fs.existsSync(destino)) {
            return sendJson(res, 404, { error: `El modelo "${nombre}" no está instalado.` })
          }
          try {
            fs.rmSync(destino, { recursive: true, force: true })
            broadcast('rvc.updated', { nombre, eliminado: true })
            return sendJson(res, 200, { ok: true, message: `Modelo "${nombre}" eliminado.` })
          } catch (err) {
            return sendJson(res, 500, {
              error: `No se pudo eliminar el modelo: ${err?.message || 'error desconocido'}`
            })
          }
        }

        return sendJson(res, 404, { error: 'Ruta de modelos RVC no encontrada.' })
      }

      if (req.method === 'GET' && pathname === '/api/settings') {
        const chat = url.searchParams.get('chat') || ''
        const aj = obtenerAjustes(chat)
        const ollamaCfg = obtenerConfigOllama()
        const fish = await resumenFish(chat)
        let fishVoices
        if (url.searchParams.has('fishVoices')) {
          try {
            const q = url.searchParams.get('fishVoices') || ''
            const cfg = await cargarFishConfig()
            const voces = await buscarVocesFish(q, { cfg, limite: 12 })
            fishVoices = voces.map((v) => ({
              id: v.id,
              titulo: v.titulo,
              idiomas: v.idiomas || []
            }))
          } catch (err) {
            return sendJson(res, 400, { error: err?.message || 'No se pudieron buscar voces.' })
          }
        }
        return sendJson(res, 200, {
          ...aj,
          chat: chat || null,
          prefijo: config.prefijo,
          soloMiChat: config.soloMiChat,
          permitirPropietarioEnOtrosChats: config.permitirPropietarioEnOtrosChats,
          permitirPropietarioEnGrupos: config.permitirPropietarioEnGrupos,
          enviarAudio: config.enviarAudio,
          maxSegundos: config.maxSegundos,
          audioStickerSegundos: config.audioStickerSegundos,
          packSegundos: config.packSegundos,
          calidadSticker: config.calidadSticker,
          fpsSticker: config.fpsSticker,
          modoAspecto: config.modoAspecto,
          ollamaUrl: ollamaCfg.url,
          ollamaModelo: ollamaCfg.modelo,
          fish,
          ...(fishVoices !== undefined ? { fishVoices } : {})
        })
      }

      if (req.method === 'PUT' && pathname === '/api/settings') {
        const chat = url.searchParams.get('chat') || ''
        const body = await readJsonBody(req)
        const isGlobal = !chat
        const cambiosAjustes = {}
        if (body.votos !== undefined) cambiosAjustes.votos = Number(body.votos)
        if (body.minutos !== undefined) cambiosAjustes.minutos = Number(body.minutos)
        if (body.accesoMinutos !== undefined) cambiosAjustes.accesoMinutos = Number(body.accesoMinutos)
        if (body.revisionMinutos !== undefined) cambiosAjustes.revisionMinutos = Number(body.revisionMinutos)
        if (body.avisos !== undefined) cambiosAjustes.avisos = Boolean(body.avisos)
        if (isGlobal && body.prefijo) {
          config.prefijo = String(body.prefijo)
          cambiosAjustes.atajo = config.prefijo
        }
        if (isGlobal) {
          if (body.soloMiChat !== undefined) config.soloMiChat = Boolean(body.soloMiChat)
          if (body.permitirPropietarioEnOtrosChats !== undefined) {
            config.permitirPropietarioEnOtrosChats = Boolean(body.permitirPropietarioEnOtrosChats)
          }
          if (body.permitirPropietarioEnGrupos !== undefined) {
            config.permitirPropietarioEnGrupos = Boolean(body.permitirPropietarioEnGrupos)
          }
          if (body.enviarAudio !== undefined) config.enviarAudio = Boolean(body.enviarAudio)
          if (body.maxSegundos !== undefined) config.maxSegundos = Number(body.maxSegundos)
          if (body.audioStickerSegundos !== undefined) config.audioStickerSegundos = Number(body.audioStickerSegundos)
          if (body.packSegundos !== undefined) config.packSegundos = Number(body.packSegundos)
          if (body.calidadSticker !== undefined) config.calidadSticker = Number(body.calidadSticker)
          if (body.fpsSticker !== undefined) config.fpsSticker = Number(body.fpsSticker)
          if (body.modoAspecto) config.modoAspecto = String(body.modoAspecto)
          if (body.iaPrompt !== undefined) cambiosAjustes.iaPrompt = String(body.iaPrompt)
          if (body.iaMaxPalabras !== undefined) cambiosAjustes.iaMaxPalabras = Number(body.iaMaxPalabras)
          if (body.iaNumCtx !== undefined) cambiosAjustes.iaNumCtx = Number(body.iaNumCtx)
          if (body.iaNumThread !== undefined) cambiosAjustes.iaNumThread = Number(body.iaNumThread)
          if (body.iaKeepAlive !== undefined) cambiosAjustes.iaKeepAlive = String(body.iaKeepAlive)
          if (body.ollamaUrl) guardarUrlOllama(String(body.ollamaUrl))
          if (body.ollamaModelo) guardarModeloOllama(String(body.ollamaModelo))
        }
        const chatFish = chat || String(body.chat || '').trim()
        if (body.fishAddKey !== undefined) {
          const resultado = agregarKeyFish(body.fishAddKey)
          if (!resultado.ok) {
            const error = resultado.motivo === 'lleno'
              ? `Ya hay ${MAXIMO_KEYS_FISH} API keys guardadas. Borra alguna primero.`
              : 'La API key está vacía.'
            return sendJson(res, 400, { error })
          }
          limpiarCacheFish()
        }
        if (body.fishClearKeys) {
          eliminarKeysFish()
          limpiarCacheFish()
        }
        if (body.fishModelo !== undefined) {
          const modelo = String(body.fishModelo || '').trim()
          if (!modelo || modelo === 'reset') {
            restablecerModeloFish()
          } else if (!guardarModeloFish(modelo)) {
            return sendJson(res, 400, { error: 'Modelo de Fish no válido.' })
          }
          limpiarCacheFish()
        }
        if (body.fishVoz !== undefined) {
          if (!chatFish) return sendJson(res, 400, { error: 'Falta el chat.' })
          const voz = String(body.fishVoz || '').trim()
          await guardarVozDelChat(chatFish, voz || null)
        }
        if (body.fishFavoriteVoice !== undefined) {
          const resultado = agregarVozFavoritaFish(body.fishFavoriteVoice)
          if (!resultado.ok) {
            const error = resultado.motivo === 'lleno'
              ? `Ya hay ${MAXIMO_VOCES_FISH} voces cargadas. Quita alguna primero.`
              : 'La voz está vacía.'
            return sendJson(res, 400, { error })
          }
        }
        if (body.fishRemoveVoice !== undefined) {
          quitarVozFavoritaFish(body.fishRemoveVoice)
        }
        const saved = guardarAjustes(chat, cambiosAjustes, { global: isGlobal })
        const ollamaCfg = obtenerConfigOllama()
        const fish = await resumenFish(chatFish || chat)
        servicesCacheAt = 0
        return sendJson(res, 200, {
          ...saved,
          chat: chat || null,
          prefijo: config.prefijo,
          soloMiChat: config.soloMiChat,
          permitirPropietarioEnOtrosChats: config.permitirPropietarioEnOtrosChats,
          permitirPropietarioEnGrupos: config.permitirPropietarioEnGrupos,
          enviarAudio: config.enviarAudio,
          maxSegundos: config.maxSegundos,
          audioStickerSegundos: config.audioStickerSegundos,
          packSegundos: config.packSegundos,
          calidadSticker: config.calidadSticker,
          fpsSticker: config.fpsSticker,
          modoAspecto: config.modoAspecto,
          ollamaUrl: ollamaCfg.url,
          ollamaModelo: ollamaCfg.modelo,
          fish
        })
      }

      if (req.method === 'GET' && pathname === '/api/logs') {
        const level = url.searchParams.get('level')
        const since = Number(url.searchParams.get('since') || 0)
        const filtered = logs.filter((l) => {
          if (level && l.level !== level) return false
          if (since && l.ts < since) return false
          return true
        })
        return sendJson(res, 200, filtered)
      }

      return sendJson(res, 404, { error: 'Ruta no encontrada' })
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Error interno' })
    }
  })

  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    if (url.pathname !== '/ws') {
      socket.destroy()
      return
    }
    if (token) {
      const qToken = url.searchParams.get('token') || ''
      const auth = req.headers.authorization || ''
      if (qToken !== token && auth !== `Bearer ${token}`) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
        socket.destroy()
        return
      }
    }

    const key = req.headers['sec-websocket-key']
    if (!key) {
      socket.destroy()
      return
    }
    const accept = crypto.createHash('sha1').update(key + WS_MAGIC).digest('base64')
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    )

    const client = { socket, buffer: Buffer.alloc(0) }
    wsClients.add(client)

    socket.on('data', (chunk) => {
      client.buffer = Buffer.concat([client.buffer, chunk])
      const { frames, remaining } = decodeWsFrames(client.buffer)
      client.buffer = remaining
      for (const f of frames) {
        if (f.opcode === 0x8) {
          socket.end()
          wsClients.delete(client)
          return
        }
        if (f.opcode === 0x9) {
          socket.write(encodeWsFrame(0xA, f.payload))
          continue
        }
        if (f.opcode === 0x1) {
          try {
            const msg = JSON.parse(f.payload.toString('utf8'))
            if (msg.type === 'ping') {
              socket.write(encodeWsFrame(0x1, Buffer.from('{"type":"pong"}')))
            }
          } catch {}
        }
      }
    })

    socket.on('close', () => wsClients.delete(client))
    socket.on('error', () => wsClients.delete(client))
  })

  const metricsTimer = setInterval(() => {
    const memMb = Math.round(process.memoryUsage().rss / (1024 * 1024))
    const cpu = Number((os.loadavg()[0] * 10).toFixed(1))
    broadcast('metrics', {
      cpu,
      ram: memMb,
      commands: state.commandsExecuted,
      stickers: state.stickersGenerated,
      messages: state.messagesProcessed
    })
  }, 8000)
  metricsTimer.unref()

  server.listen(port, host, () => {
    pushLog('info', `API local Citeva escuchando en http://${host}:${port}`, 'local-api')
  })

  return {
    onQr(qr) {
      state.connected = false
      state.connectionState = 'awaiting_qr'
      state.qr = qr
      state.errorMessage = null
      broadcast('qr', { qr })
      pushLog('info', 'Nuevo código QR generado para vincular WhatsApp', 'baileys')
    },
    onPairingCode(code) {
      state.pairingCode = code
      pushLog('info', `Código de vinculación generado: ${code}`, 'baileys')
    },
    onConnected(number) {
      state.connected = true
      state.connectionState = 'connected'
      state.number = number ? `+${number}` : ''
      state.qr = null
      state.pairingCode = null
      state.errorMessage = null
      broadcast('status', {
        connected: true,
        state: 'connected',
        number: state.number,
        uptime: Math.floor((Date.now() - startedAt) / 1000)
      })
      pushLog('info', `Sesión WhatsApp conectada (${state.number})`, 'baileys')
      notificarChatsActualizados()
    },
    onDisconnected(code, motivo) {
      // 515 es una reconexión pedida por WhatsApp tras vincular; no debe
      // mostrarse como error en el panel.
      if (code === 515) {
        state.connectionState = 'connecting'
        state.errorMessage = null
        state.qr = null
        state.pairingCode = null
        broadcast('status', {
          connected: false,
          state: 'connecting',
          number: state.number,
          uptime: Math.floor((Date.now() - startedAt) / 1000)
        })
        return
      }
      state.connected = false
      state.connectionState = 'disconnected'
      state.qr = null
      state.pairingCode = null
      state.errorMessage = motivo ? `Código ${code ?? '?'}: ${motivo}` : null
      broadcast('status', {
        connected: false,
        state: 'disconnected',
        number: state.number,
        uptime: Math.floor((Date.now() - startedAt) / 1000)
      })
      pushLog('warn', `Desconexión (${code ?? '?'}): ${motivo || 'sin detalle'}`, 'baileys')
    },
    onContactsUpdated(contacts) {
      const lista = Array.isArray(contacts) ? contacts : [contacts]
      for (const c of lista) indexarContacto(c)
      notificarChatsActualizados()
    },
    onGroupsUpdated(groups) {
      const lista = Array.isArray(groups) ? groups : [groups]
      for (const g of lista) cacheGroup(g)
      notificarChatsActualizados()
    },
    onChatsUpdated(chats) {
      const lista = Array.isArray(chats) ? chats : [chats]
      for (const c of lista) {
        if (!c || typeof c !== 'object') continue
        const id = normalizarId(c.id || c.jid)
        if (!id) continue
        if (id.endsWith('@g.us')) cacheGroup({ id, subject: c.subject || c.name })
        else {
          const nombre = limpiarNombre(c.name || c.subject)
          if (nombre) pushNames.set(id, nombre)
        }
      }
      notificarChatsActualizados()
    },
    onLidMappings(mappings) {
      const lista = Array.isArray(mappings) ? mappings : [mappings]
      for (const m of lista) {
        if (m) registrarPar(m.lid, m.pn)
      }
    },
    onMessageSeen(msg) {
      state.messagesProcessed += 1
      touchHourly('message')
      const jid = normalizarId(msg?.key?.remoteJid)
      const jidAlt = normalizarId(msg?.key?.remoteJidAlt)
      const participant = normalizarId(msg?.key?.participant)
      const participantAlt = normalizarId(msg?.key?.participantAlt)
      const esGrupo = jid.endsWith('@g.us')

      registrarPar(jid, jidAlt)
      registrarPar(participant, participantAlt)
      const pushName = limpiarNombre(msg?.pushName)
      if (pushName) {
        const remitente = esGrupo
          ? participant || participantAlt || jidAlt
          : jid || jidAlt
        const remitenteAlt = esGrupo
          ? participantAlt || participant
          : jidAlt || jid
        if (remitente) pushNames.set(remitente, pushName)
        if (remitenteAlt) pushNames.set(remitenteAlt, pushName)
        const alterno =
          lidToPn.get(remitente) || pnToLid.get(remitente) ||
          lidToPn.get(remitenteAlt) || pnToLid.get(remitenteAlt)
        if (alterno) pushNames.set(alterno, pushName)
      }

      if (jid) {
        if (!esGrupo && msg?.key?.fromMe) {
          const marca = Date.now()
          ownerPrivateChats.set(jid, marca)
          if (jidAlt) ownerPrivateChats.set(jidAlt, marca)
        }
        const existente = knownChats.get(jid)
        if (!existente) {
          const nombre = esGrupo
            ? groupCache.get(jid)?.subject || ''
            : resolverNombreUsuarioSync(jid)
          knownChats.set(jid, {
            jid,
            name: nombre || '',
            isGroup: esGrupo
          })
        } else if (!existente.name) {
          const nombre = esGrupo
            ? groupCache.get(jid)?.subject || ''
            : resolverNombreUsuarioSync(jid)
          if (nombre) existente.name = nombre
        }
      }
    },
    onCommandExecuted({ cmd, duracion, error }) {
      if (error) {
        state.recentErrors += 1
        pushLog('error', `Comando .${cmd} falló (${duracion}ms): ${error?.message || error}`, 'commands')
        if (esErrorRateLimit(error)) onRateLimit?.(error)
      } else {
        state.commandsExecuted += 1
        touchHourly('command')
        if (cmd === 's' || cmd.startsWith('mix') || cmd === 'ssa') {
          state.stickersGenerated += 1
        }
        pushLog('info', `Comando .${cmd} completado en ${duracion}ms`, 'commands')
      }
    },
    pushLog
  }
}
