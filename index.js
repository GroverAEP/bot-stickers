import './setup.js'
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  normalizeMessageContent
} from '@whiskeysockets/baileys'
import pino from 'pino'
import qrcode from 'qrcode-terminal'
import { createInterface } from 'node:readline/promises'
import config from './config.js'
import * as sticker from './comandos/sticker.js'
import * as mix from './comandos/mix.js'
import * as mixlink from './comandos/mixlink.js'
import * as mixcolor from './comandos/mixcolor.js'
import * as help from './comandos/help.js'
import * as audio from './comandos/audio.js'
import * as video from './comandos/video.js'
import * as mute from './comandos/mute.js'
import * as separar from './comandos/separar.js'
import * as cv from './comandos/cv.js'
import * as vimg from './comandos/vimg.js'
import * as vaudio from './comandos/vaudio.js'
import * as adub from './comandos/adub.js'
import * as vs from './comandos/vs.js'
import * as voz from './comandos/voz.js'
import * as decir from './comandos/decir.js'
import * as toimg from './comandos/toimg.js'
import * as tovideo from './comandos/tovideo.js'
import * as vld from './comandos/vld.js'
import * as showme from './comandos/showme.js'
import * as traducir from './comandos/traducir.js'
import * as dado from './comandos/dado.js'
import * as moneda from './comandos/moneda.js'
import * as ppt from './comandos/ppt.js'
import * as kick from './comandos/kick.js'
import * as ajustes from './comandos/ajustes.js'
import * as quitarTodos from './comandos/quitar-todos.js'
import * as accesoGrupo from './comandos/acceso-grupo.js'
import { instalarParcheStickerConAudio } from './utils/sound-sticker.js'
import { MARCA_BOT } from './utils/branding.js'
import { permitirComando, usuarioPermitidoEnChat } from './utils/acceso.js'
import { registrarMedia } from './utils/ultimo-media.js'
import { procesarVotoEncuesta } from './utils/encuestas.js'

// Habilita el soporte de stickers con audio (envío y recepción).
instalarParcheStickerConAudio()

const comandos = new Map()
for (const cmd of [sticker, mix, mixlink, mixcolor, help, audio, video, mute, separar, cv, vimg, vaudio, adub, vs, voz, decir, toimg, tovideo, vld, showme, traducir, dado, moneda, ppt, kick, ajustes, quitarTodos, accesoGrupo]) {
  for (const n of cmd.nombre) comandos.set(n, cmd)
}

const soloNumero = (jid = '') => jid.split('@')[0].split(':')[0]
const procesados = new Set()
let sockActual = null
let reconectando = false
let metodoConexion = null

function normalizarNumero(numero = '') {
  const limpio = numero.replace(/\D/g, '')
  return /^\d{8,15}$/.test(limpio) ? limpio : null
}

// Reconoce al propietario por mensajes propios (fromMe) o por el número
// configurado en `config.propietario` (útil cuando el bot usa otra cuenta).
function esPropietarioDelBot(msg = {}) {
  if (msg.key?.fromMe) return true
  const propio = normalizarNumero(config.propietario)
  if (!propio) return false
  const remitente = msg.key?.participant || msg.key?.remoteJid || ''
  return soloNumero(remitente) === propio
}

async function elegirMetodoConexion(estaRegistrado) {
  if (estaRegistrado) return { tipo: 'sesion' }

  // Conserva la compatibilidad con ejecuciones no interactivas (por ejemplo,
  // servicios) que ya configuren numeroParaCodigo.
  if (!process.stdin.isTTY) {
    const numero = normalizarNumero(config.numeroParaCodigo)
    return numero ? { tipo: 'codigo', numero } : { tipo: 'qr' }
  }

  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  try {
    console.log(`\n##${MARCA_BOT}~Bot##`)
    console.log('Elige cómo vincular WhatsApp:')
    console.log('  1) Escanear código QR')
    console.log('  2) Vincular con número de teléfono')

    while (true) {
      const opcion = (await terminal.question('Opción [1]: ')).trim() || '1'
      if (opcion === '1') return { tipo: 'qr' }
      if (opcion === '2') {
        const entrada = await terminal.question('Número con código de país, sin + (ej. 51999999999): ')
        const numero = normalizarNumero(entrada)
        if (numero) return { tipo: 'codigo', numero }
        console.log('Número no válido. Debe tener entre 8 y 15 dígitos.')
        continue
      }
      console.log('Elige 1 o 2.')
    }
  } finally {
    terminal.close()
  }
}

// ¿El mensaje es del chat personal (chat contigo mismo)?
// En cuentas nuevas el chat "Tú" llega con un JID tipo @lid, no con tu número.
function esMiChat(sock, msg) {
  const me = sock.authState?.creds?.me || {}
  const yo = new Set(
    [me.id, me.lid, sock.user?.id, sock.user?.lid].map(soloNumero).filter(Boolean)
  )
  return yo.has(soloNumero(msg.key.remoteJid))
}

async function iniciar() {
  // Cierra cualquier socket anterior (evita 2 sockets a la vez => Bad MAC)
  if (sockActual) {
    try { sockActual.ev.removeAllListeners() } catch {}
    try { sockActual.end(undefined) } catch {}
    sockActual = null
  }

  const { state, saveCreds } = await useMultiFileAuthState('./sesion')
  if (!metodoConexion) metodoConexion = await elegirMetodoConexion(state.creds.registered)
  const { version } = await fetchLatestBaileysVersion()

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false,
    syncFullHistory: false
  })
  sockActual = sock

  if (!sock.authState.creds.registered && metodoConexion.tipo === 'codigo') {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(metodoConexion.numero)
        console.log('\n🔑 Código de vinculación:', code, '\n')
      } catch (e) { console.error('No se pudo pedir el código:', e.message) }
    }, 3000)
  }

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr && metodoConexion.tipo === 'qr') {
      console.log('\nEscanea este QR en WhatsApp > Dispositivos vinculados:\n')
      qrcode.generate(qr, { small: true })
    }
    if (connection === 'open') {
      reconectando = false
      console.log(`✅ ${MARCA_BOT} Bot conectado como`, soloNumero(sock.user?.id))
      console.log(config.soloMiChat
        ? '👤 Modo personal: escribe .s en tu chat "Tú" (mensajes a ti mismo).'
        : '🌐 Responde en todos los chats.')
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode
      const motivo = lastDisconnect?.error?.message || 'sin detalle'
      if (code === DisconnectReason.loggedOut) {
        console.log('Sesión cerrada. Ejecuta: npm run reset  y luego  npm start')
        process.exit(0)
      }
      if (reconectando) return
      reconectando = true
      console.log(`Conexión cerrada (código: ${code ?? 'desconocido'}; motivo: ${motivo}). Reconectando...`)
      setTimeout(() => iniciar().catch(console.error), 2000)
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify' && type !== 'append') return
    for (const msg of messages) {
      if (!msg?.message || !msg.key?.remoteJid) continue
      if (msg.key.remoteJid === 'status@broadcast') continue
      msg.message = normalizeMessageContent(msg.message) || msg.message

      // Ignora mensajes viejos (historial) y repetidos
      const ts = Number(msg.messageTimestamp || 0)
      if (ts && Date.now() / 1000 - ts > 60) continue
      if (procesados.has(msg.key.id)) continue
      procesados.add(msg.key.id)
      if (procesados.size > 500) procesados.delete(procesados.values().next().value)

      // Recuerda el último video/imagen del chat para comandos sin cita.
      registrarMedia(msg)

      // Procesa votos de encuestas de expulsión (no dependen del control de acceso).
      if (await procesarVotoEncuesta(sock, msg).catch(() => false)) continue

      const textoDebug =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        msg.message.imageMessage?.caption ||
        msg.message.videoMessage?.caption || ''
      if (config.debug) {
        console.log(`📩 chat=${msg.key.remoteJid} fromMe=${!!msg.key.fromMe} tipo=${Object.keys(msg.message)[0]} texto="${textoDebug.slice(0, 40)}" miChat=${esMiChat(sock, msg)}`)
      }

      // Control de acceso.
      // - `soloMiChat`: solo tu chat personal ("Tú").
      // - `permitirPropietarioEnOtrosChats`: el propietario puede usar
      //   cualquier comando en otros chats privados.
      // - `permitirPropietarioEnGrupos`: el propietario puede usar comandos
      //   en grupos; ningún otro miembro puede hacerlo.
      const texto =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        msg.message.imageMessage?.caption ||
        msg.message.videoMessage?.caption ||
        msg.message.documentMessage?.caption || ''

      const textoComando = texto.trim()
      const empiezaComando = textoComando.startsWith(config.prefijo)
      const nombreCmd = empiezaComando
        ? textoComando.slice(config.prefijo.length).trim().split(/\s+/)[0].toLowerCase()
        : ''
      const cmd = empiezaComando ? comandos.get(nombreCmd) : null

      const esPropio = esMiChat(sock, msg)
      const esGrupo = msg.key.remoteJid.endsWith('@g.us')
      const esPrivado = msg.key.remoteJid.endsWith('@s.whatsapp.net')
        || msg.key.remoteJid.endsWith('@lid')
      const esPropietario = esPropietarioDelBot(msg)
      const remitente = msg.key.participant || msg.key.remoteJid

      const permitido = permitirComando({
        soloMiChat: config.soloMiChat,
        permitirPropietarioEnOtrosChats: config.permitirPropietarioEnOtrosChats,
        permitirPropietarioEnGrupos: config.permitirPropietarioEnGrupos,
        esPropio,
        esGrupo,
        esPrivado,
        esPropietario,
        esUsuarioPermitido: (esGrupo || esPrivado) && usuarioPermitidoEnChat(msg.key.remoteJid, remitente)
      })
      if (!permitido) continue

      if (!cmd) continue
      await cmd.ejecutar(sock, msg).catch(console.error)
    }
  })
}

iniciar().catch(console.error)
