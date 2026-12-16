import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execSync } from 'node:child_process'
import config from '../config.js'
import {
  agregarUsuarioPermitido,
  eliminarUsuarioPermitido,
  limpiarChatPermitido,
  listarTodosLosAccesos
} from './acceso.js'
import { guardarAjustes, obtenerAjustes } from './ajustes.js'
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
    return pkg.version || '2.2.0'
  } catch {
    return '2.2.0'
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
  vaudio: { area: 'Edición', description: 'Fusiona o reemplaza audio en un video.', parameters: '[mix]', example: '.vaudio mix', mediaType: 'image_or_video' },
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
  traducir: { area: 'IA / Voz', description: 'Traduce texto ES <-> EN.', parameters: '[es|en] <texto>', example: '.tr en Hola', requiresArgs: true },
  cambiarvoz: { area: 'IA / Voz', description: 'Cambia la voz de un audio o video.', parameters: '<voz>', example: '.cambiarvoz miku', mediaType: 'audio' },
  voces: { area: 'IA / Voz', description: 'Lista las voces disponibles.', parameters: '', example: '.voces' },
  separarmusica: { area: 'Edición', description: 'Separa voz e instrumental de un audio/video.', parameters: '', example: '.separarmusica', mediaType: 'audio' },
  uniraudios: { area: 'Edición', description: 'Une varios audios en uno solo.', parameters: '', example: '.uniraudios', mediaType: 'audio' },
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
  onRequestPairCode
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
  const hourlyBuckets = new Map() // '19h' -> { hour, messages, commands }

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

    const runId = `run_${Date.now()}`
    const createdAt = new Date().toISOString()
    const fullText = `${config.prefijo}${cleanCmd}${args.length ? ' ' + args.join(' ') : ''}`
    const entry = {
      id: runId,
      command: cleanCmd,
      chat,
      args,
      status: 'running',
      createdAt,
      message: 'Ejecutando comando...',
      media: []
    }
    results.unshift(entry)
    if (results.length > 100) results.length = 100

    // Ejecuta en segundo plano y emite el resultado final por WS
    ;(async () => {
      const capturedTexts = []
      const capturedMedia = []

      const wrappedSock = new Proxy(sock, {
        get(target, prop) {
          if (prop === 'sendMessage') {
            return async (jid, content, opts) => {
              if (content?.text) capturedTexts.push(content.text)
              if (content?.caption) capturedTexts.push(content.caption)
              if (Buffer.isBuffer(content?.sticker)) {
                capturedMedia.push(saveResultMedia(content.sticker, 'webp', 'image/webp'))
              } else if (Buffer.isBuffer(content?.image)) {
                capturedMedia.push(saveResultMedia(content.image, 'png', content.mimetype || 'image/png'))
              } else if (Buffer.isBuffer(content?.video)) {
                capturedMedia.push(saveResultMedia(content.video, 'mp4', content.mimetype || 'video/mp4'))
              } else if (Buffer.isBuffer(content?.audio)) {
                capturedMedia.push(saveResultMedia(content.audio, 'mp3', content.mimetype || 'audio/mpeg'))
              }
              return target.sendMessage(jid, content, opts)
            }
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
          let sendPayload
          if (item.mimeType.startsWith('video/') || /\.(mp4|mov|mkv|webm)$/i.test(item.filename)) {
            // Se envía SIN caption: el texto del comando se agrega después al
            // contenido enviado para que la ejecución interna lo detecte.
            sendPayload = { video: buf, mimetype: item.mimeType || 'video/mp4' }
          } else if (item.mimeType.startsWith('audio/') || /\.(mp3|ogg|opus|wav|m4a)$/i.test(item.filename)) {
            sendPayload = { audio: buf, mimetype: item.mimeType || 'audio/mpeg' }
          } else if (/\.webp$/i.test(item.filename)) {
            sendPayload = { sticker: buf }
          } else if (/pdf/i.test(item.mimeType || '') || /\.pdf$/i.test(item.filename || '')) {
            sendPayload = {
              document: buf,
              mimetype: 'application/pdf',
              fileName: item.filename || 'archivo.pdf'
            }
          } else {
            sendPayload = { image: buf, mimetype: item.mimeType || 'image/jpeg' }
          }

          const sent = await sock.sendMessage(chat, sendPayload)
          if (sent?.message) {
            // El caption (texto del comando) se agrega DESPUÉS de enviar el
            // media, así el comando solo lo ejecuta la ruta interna y el eco
            // del propio envío no vuelve a dispararlo.
            const contenidoMedia = sent.message?.videoMessage
              || sent.message?.imageMessage
              || sent.message?.documentMessage
            if (fullText && contenidoMedia) contenidoMedia.caption = fullText
            triggerMsg = sendPayload.audio || sendPayload.sticker
              ? {
                  key: { remoteJid: chat, fromMe: true, id: runId },
                  message: {
                    extendedTextMessage: {
                      text: fullText,
                      contextInfo: {
                        stanzaId: sent.key.id,
                        participant: sent.key.participant || sock.user?.id,
                        quotedMessage: sent.message
                      }
                    }
                  }
                }
              : sent
          }
        }

        await mod.ejecutar(wrappedSock, triggerMsg)
        state.commandsExecuted += 1
        touchHourly('command')

        entry.status = 'success'
        entry.message = capturedTexts.join('\n').trim() || `Comando ${config.prefijo}${cleanCmd} completado.`
        entry.media = capturedMedia
        pushLog('info', `App ejecutó ${fullText} en ${chat}`, 'local-api')
      } catch (err) {
        state.recentErrors += 1
        entry.status = 'error'
        entry.message = err?.message || String(err)
        pushLog('error', `Error en ${fullText}: ${entry.message}`, 'local-api')
      }
      broadcast('command.result', entry)
    })()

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
        // Si ya hay un QR vigente, se devuelve tal cual. Pedir uno nuevo
        // invalidaría el que el usuario está escaneando.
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
        const list = []
        if (sock?.user?.id) {
          const myJid = `${sock.user.id.split(':')[0]}@s.whatsapp.net`
          list.push({ jid: myJid, name: 'Tú (Chat personal)', isGroup: false })
        }
        if (sock && state.connected) {
          try {
            const groups = await sock.groupFetchAllParticipating()
            for (const g of Object.values(groups || {})) {
              list.push({
                jid: g.id,
                name: g.subject || g.id,
                isGroup: true,
                participantsCount: g.participants?.length || 0
              })
            }
          } catch {}
        }
        for (const c of knownChats.values()) {
          if (!list.some((x) => x.jid === c.jid)) list.push(c)
        }
        return sendJson(res, 200, list)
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
        return sendJson(res, 200, listarTodosLosAccesos())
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

      if (req.method === 'GET' && pathname === '/api/settings') {
        const chat = url.searchParams.get('chat') || ''
        const aj = obtenerAjustes(chat)
        const ollamaCfg = obtenerConfigOllama()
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
          ollamaModelo: ollamaCfg.modelo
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
        const saved = guardarAjustes(chat, cambiosAjustes, { global: isGlobal })
        const ollamaCfg = obtenerConfigOllama()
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
          ollamaModelo: ollamaCfg.modelo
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
    },
    onDisconnected(code, motivo) {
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
    onMessageSeen(msg) {
      state.messagesProcessed += 1
      touchHourly('message')
      const jid = msg?.key?.remoteJid
      if (jid && !knownChats.has(jid)) {
        knownChats.set(jid, {
          jid,
          name: msg.pushName ? `${msg.pushName} (${jid.split('@')[0]})` : jid,
          isGroup: jid.endsWith('@g.us')
        })
      }
    },
    onCommandExecuted({ cmd, duracion, error }) {
      if (error) {
        state.recentErrors += 1
        pushLog('error', `Comando .${cmd} falló (${duracion}ms): ${error?.message || error}`, 'commands')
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
