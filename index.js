import './setup.js'
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  Browsers,
  normalizeMessageContent
} from '@whiskeysockets/baileys'
import pino from 'pino'
import qrcode from 'qrcode-terminal'
import { createInterface } from 'node:readline/promises'
import fs from 'node:fs'
import path from 'node:path'
import config from './config.js'
import * as sticker from './comandos/sticker.js'
import * as mix from './comandos/mix.js'
import * as mixsplit from './comandos/mixsplit.js'
import * as mixlr from './comandos/mixlr.js'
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
import { guardarViewOnce } from './comandos/showme.js'
import * as traducir from './comandos/traducir.js'
import * as dado from './comandos/dado.js'
import * as moneda from './comandos/moneda.js'
import * as ppt from './comandos/ppt.js'
import * as kick from './comandos/kick.js'
import * as ajustes from './comandos/ajustes.js'
import * as autorizar from './comandos/autorizar.js'
import * as revision from './comandos/revision.js'
import * as grantTop from './comandos/grant-top.js'
import * as cerrarEncuestaCmd from './comandos/cerrar-encuesta.js'
import * as ssa from './comandos/ssa.js'
import * as pack from './comandos/pack.js'
import * as cortar from './comandos/cortar.js'
import * as dividir from './comandos/dividir.js'
import * as girar from './comandos/girar.js'
import * as top from './comandos/top.js'
import * as buscar from './comandos/buscar.js'
import * as fish from './comandos/fish.js'
import * as fishper from './comandos/fishper.js'
import * as vozGrupo from './comandos/voz-grupo.js'
import * as fishmix from './comandos/fishmix.js'
import * as quitarTodos from './comandos/quitar-todos.js'
import * as accesoGrupo from './comandos/acceso-grupo.js'
import * as rom from './comandos/rom.js'
import * as calidad from './comandos/calidad.js'
import * as ollama from './comandos/ollama.js'
import * as chat from './comandos/chat.js'
import * as preguntar from './comandos/preguntar.js'
import * as auto from './comandos/auto.js'
import * as x from './comandos/x.js'
import * as anime from './comandos/anime.js'
import * as remix from './comandos/remix.js'
import * as imagen from './comandos/imagen.js'
import * as editarImagen from './comandos/editar-imagen.js'
import * as flowVideo from './comandos/flow-video.js'
import * as gflow from './comandos/gflow.js'
import * as cortarAudio from './comandos/cortar-audio.js'
import * as frame from './comandos/frame.js'
import * as slideshow from './comandos/slideshow.js'
import * as videoEstatico from './comandos/video-estatico.js'
import * as fusionarVideos from './comandos/fusionar-videos.js'
import * as fusionarAudios from './comandos/fusionar-audios.js'
import * as unirAudios from './comandos/unir-audios.js'
import * as separarMusica from './comandos/separar-musica.js'
import * as cambiarVoz from './comandos/cambiar-voz.js'
import * as voces from './comandos/voces.js'
import * as stickerArchivo from './comandos/sticker-archivo.js'
import * as furryzone from './comandos/furryzone.js'
import * as furryzoneEstilos from './comandos/furryzone-estilos.js'
import * as quitarFondo from './comandos/quitar-fondo.js'
import * as pdfVideo from './comandos/pdf-video.js'
import * as desactivarGrupo from './comandos/desactivar-grupo.js'
import * as activarGrupo from './comandos/activar-grupo.js'
import * as cancelar from './comandos/cancelar.js'
import { instalarParcheStickerConAudio } from './utils/sound-sticker.js'
import { MARCA_BOT } from './utils/branding.js'
import { permitirComando, usuarioPermitidoEnChat } from './utils/acceso.js'
import { configurarCola, crearContexto, encolar } from './utils/cola.js'
import { obtenerAjustes } from './utils/ajustes.js'
import { registrarMedia } from './utils/ultimo-media.js'
import { procesarVotoEncuesta } from './utils/encuestas.js'
import { procesarRespuestaSelectorFish, procesarSeleccionPorIndiceFish } from './utils/fish-selector.js'
import { estaDesactivado, esComandoDeReactivacion } from './utils/grupos-desactivados.js'
import { procesarReaccionLikes } from './utils/likes.js'
import {
  logBanner,
  logConectado,
  logDesconectado,
  logComando,
  logMensajeDebug,
  logError
} from './utils/logger.js'
import { crearServidorLocal } from './utils/local-api.js'
import { procesarAutoRespuesta } from './utils/auto-respuesta.js'

// Habilita el soporte de stickers con audio (envío y recepción).
instalarParcheStickerConAudio()

// Carga el atajo/prefijo global guardado en los ajustes.
const ajustesIniciales = obtenerAjustes('')
if (ajustesIniciales.atajo) config.prefijo = ajustesIniciales.atajo

// Límite de comandos simultáneos. Dentro de cada chat se ejecutan de uno en
// uno (FIFO); entre chats distintos se reparte el límite global.
configurarCola({ maxConcurrentes: config.cola?.maxConcurrentes ?? 2 })

const comandos = new Map()
for (const cmd of [sticker, mix, mixsplit, mixlr, mixlink, mixcolor, help, audio, video, mute, separar, cv, vimg, vaudio, adub, vs, voz, decir, toimg, tovideo, vld, showme, traducir, dado, moneda, ppt, kick, autorizar, revision, grantTop, cerrarEncuestaCmd, ssa, pack, cortar, dividir, girar, top, buscar, ajustes, quitarTodos, fish, fishper, vozGrupo, fishmix, accesoGrupo, rom, calidad, ollama, chat, preguntar, auto, x, anime, remix, imagen, editarImagen, flowVideo, gflow, cortarAudio, frame, slideshow, videoEstatico, fusionarVideos, fusionarAudios, unirAudios, separarMusica, cambiarVoz, voces, stickerArchivo, furryzone, furryzoneEstilos, pdfVideo, desactivarGrupo, activarGrupo, quitarFondo, cancelar]) {
  for (const n of cmd.nombre) comandos.set(n, cmd)
}

// Presentación estética inicial en consola
logBanner({
  marca: MARCA_BOT,
  prefijo: config.prefijo,
  comandosCount: new Set(comandos.values()).size,
  soloMiChat: config.soloMiChat
})

const soloNumero = (jid = '') => jid.split('@')[0].split(':')[0]
const procesados = new Set()
// IDs de mensajes que el propio bot envía. Sirve para ignorar sus ecos sin
// bloquear los mensajes que el propietario escribe desde su misma cuenta.
const enviadosPorElBot = new Set()

function recordarEnvio(id) {
  if (!id) return
  enviadosPorElBot.add(id)
  if (enviadosPorElBot.size > 500) {
    enviadosPorElBot.delete(enviadosPorElBot.values().next().value)
  }
}
let sockActual = null
let reconectando = false
let metodoConexion = null
let estadoSocket = 'desconectado'
let esperaQr = null
let codigoPendiente = null
let ultimoCodigo = null
let ultimoCodigoNumero = ''
let ultimoCodigoAt = 0
let watchdogSesion = null
let reinicioProgramado = false
let reconexionSuave = false
let rateLimitCount = 0
const MAX_RATE_LIMITS_SESION = 5

function registrarRateLimit(err) {
  if (reinicioProgramado) return
  rateLimitCount += 1
  const detalle = err?.message || String(err || 'rate-limit')
  console.warn(`⚠️  Rate-limit detectado (${rateLimitCount}/${MAX_RATE_LIMITS_SESION}): ${detalle}`)
  try {
    localApi?.pushLog?.(
      'warn',
      `Rate-limit ${rateLimitCount}/${MAX_RATE_LIMITS_SESION}: ${detalle}`,
      'baileys'
    )
  } catch {}
  if (rateLimitCount >= MAX_RATE_LIMITS_SESION) {
    rateLimitCount = 0
    reiniciarConSesionNueva(
      `Demasiados errores rate-limit (${MAX_RATE_LIMITS_SESION}). Se requiere validar la sesión de WhatsApp nuevamente.`
    )
  }
}

const SESION_DIR = path.resolve('sesion')
const CREDS_PATH = path.join(SESION_DIR, 'creds.json')
// Códigos de WhatsApp que indican que la sesión guardada ya no sirve.
const CODIGOS_SESION_INVALIDA = new Set([
  DisconnectReason.loggedOut,        // 401
  DisconnectReason.forbidden,        // 403
  DisconnectReason.multideviceMismatch, // 411
  DisconnectReason.badSession        // 500
])

function cancelarWatchdog() {
  if (!watchdogSesion) return
  clearTimeout(watchdogSesion)
  watchdogSesion = null
}

// Comprueba que creds.json exista y contenga una sesión registrada completa.
// En Baileys `registered` es un booleano; las claves viven en la raíz de creds.
function sesionValida() {
  try {
    if (!fs.existsSync(CREDS_PATH)) return false
    const datos = JSON.parse(fs.readFileSync(CREDS_PATH, 'utf8'))
    return Boolean(
      datos?.registered === true &&
      datos.me &&
      datos.noiseKey &&
      datos.signedIdentityKey
    )
  } catch {
    return false
  }
}

function limpiarSesion(motivo = '') {
  try { fs.rmSync(SESION_DIR, { recursive: true, force: true }) } catch {}
  metodoConexion = null
  ultimoCodigo = null
  ultimoCodigoNumero = ''
  ultimoCodigoAt = 0
  codigoPendiente = null
  if (motivo) console.log(`\n🧹 ${motivo}\n   Se pedirá vincular WhatsApp de nuevo.\n`)
}

// Borra la sesión inválida y reinicia el flujo de vinculación. No cierra el
// proceso: se pasa directo a QR para no quedarse esperando en el menú.
function reiniciarConSesionNueva(motivo) {
  if (reinicioProgramado) return
  reinicioProgramado = true
  cancelarWatchdog()
  limpiarSesion(motivo)
  // Tras una sesión inválida no se pregunta el método: se muestra un QR
  // nuevo de inmediato. Desde la app todavía se puede pedir código.
  metodoConexion = { tipo: 'qr' }
  reconectando = false
  setTimeout(() => {
    iniciar().catch(err => logError('Reinicio con sesión nueva', err))
  }, 1200)
}

// Una sesión registrada debe abrir conexión. Si tras el margen sigue sin
// abrir (y sin mostrar QR), se considera caducada para no quedarse colgada.
function programarWatchdog(registrada) {
  cancelarWatchdog()
  if (!registrada) return
  watchdogSesion = setTimeout(() => {
    watchdogSesion = null
    if (['abierto', 'esperando_qr', 'cerrado'].includes(estadoSocket)) return
    reiniciarConSesionNueva(
      'La sesión guardada no abrió conexión con WhatsApp.'
    )
  }, 75000)
  watchdogSesion.unref?.()
}

function resolverEsperaQr(qr) {
  if (!esperaQr) return
  const resolver = esperaQr
  esperaQr = null
  resolver(qr)
}

async function esperarWebSocketAbierto(sock, timeoutMs = 15000) {
  const inicio = Date.now()
  while (Date.now() - inicio < timeoutMs) {
    if (sock?.ws?.isOpen) return true
    if (estadoSocket === 'cerrado') return false
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  return false
}

// Solicita un código de vinculación una sola vez. Evita que el pedido
// automático del arranque y el de la app generen dos códigos distintos:
// el segundo invalidaría el que el usuario está viendo.
async function solicitarCodigo(sock, numero) {
  const ahora = Date.now()
  if (
    ultimoCodigo &&
    ultimoCodigoNumero === numero &&
    ahora - ultimoCodigoAt < 60000
  ) {
    return ultimoCodigo
  }

  if (codigoPendiente) return codigoPendiente

  codigoPendiente = (async () => {
    const abierto = await esperarWebSocketAbierto(sock)
    if (!abierto) throw new Error('La conexión con WhatsApp aún no está lista.')

    const code = await sock.requestPairingCode(numero)
    ultimoCodigo = code
    ultimoCodigoNumero = numero
    ultimoCodigoAt = Date.now()
    localApi.onPairingCode(code)
    console.log('\n🔑 Código de vinculación:', code, '\n')
    return code
  })()

  try {
    return await codigoPendiente
  } finally {
    codigoPendiente = null
  }
}

const localApi = crearServidorLocal({
  comandos,
  getSock: () => sockActual,
  onRestart: async () => {
    reconectando = false
    if (!sockActual?.authState?.creds?.registered) {
      metodoConexion = { tipo: 'qr' }
    }
    await iniciar()
  },
  onRateLimit: (err) => registrarRateLimit(err),
  onQrRefresh: async () => {
    // El usuario pidió un QR nuevo desde la app: se descarta cualquier
    // sesión parcial/caducada y se fuerza el método QR para mostrar uno fresco.
    reconectando = false
    reinicioProgramado = false
    cancelarWatchdog()
    limpiarSesion()
    metodoConexion = { tipo: 'qr' }
    await iniciar()
  },
  onLogout: async () => {
    try { await sockActual?.logout() } catch {}
    cancelarWatchdog()
    limpiarSesion()
    metodoConexion = { tipo: 'qr' }
    reconectando = false
    await iniciar()
  },
  onRequestQr: async () => {
    if (sockActual?.authState?.creds?.registered) return

    // Si ya hay un socket trabajando en la vinculación, no lo reiniciamos:
    // eso invalidaría el QR que el usuario está escaneando.
    const inactivo = !sockActual
      || ['cerrado', 'desconectado', 'error'].includes(estadoSocket)
    if (!inactivo) return

    metodoConexion = { tipo: 'qr' }
    const espera = new Promise((resolve) => {
      const temporizador = setTimeout(() => {
        if (esperaQr === resolver) esperaQr = null
        resolve(null)
      }, 12000)
      const resolver = (qr) => {
        clearTimeout(temporizador)
        resolve(qr)
      }
      esperaQr = resolver
    })

    await iniciar()
    await espera
  },
  onRequestPairCode: async (telefono) => {
    const numero = normalizarNumero(telefono)
    if (!numero) throw new Error('Número inválido. Usa código de país sin + (ej. 51999999999).')
    if (sockActual?.authState?.creds?.registered) {
      throw new Error('La sesión ya está vinculada.')
    }

    metodoConexion = { tipo: 'codigo', numero }
    const inactivo = !sockActual
      || ['cerrado', 'desconectado', 'error'].includes(estadoSocket)
    if (inactivo) await iniciar()

    return solicitarCodigo(sockActual, numero)
  }
})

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

  // Conserva la compatibilidad con ejecuciones no interactivas o lanzadas desde la app móvil.
  if (!process.stdin.isTTY || process.env.CITEVA_API_HEADLESS === '1') {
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
  reinicioProgramado = false
  cancelarWatchdog()

  // Cierra cualquier socket anterior (evita 2 sockets a la vez => Bad MAC)
  if (sockActual) {
    try { sockActual.ev.removeAllListeners() } catch {}
    try { sockActual.end(undefined) } catch {}
    sockActual = null
  }

  estadoSocket = 'iniciando'
  ultimoCodigo = null
  ultimoCodigoNumero = ''
  ultimoCodigoAt = 0

  // Si la carpeta existe pero creds.json falta o está corrupto, se elimina
  // para no reutilizar claves viejas que impiden cargar mensajes.
  if (!reconexionSuave && fs.existsSync(SESION_DIR) && !sesionValida()) {
    limpiarSesion('La sesión guardada está incompleta o dañada.')
  }
  reconexionSuave = false

  let auth
  try {
    auth = await useMultiFileAuthState('./sesion')
  } catch (err) {
    limpiarSesion(`No pude leer la sesión guardada (${err.message}).`)
    auth = await useMultiFileAuthState('./sesion')
  }

  const { state, saveCreds } = auth
  if (!metodoConexion) metodoConexion = await elegirMetodoConexion(state.creds.registered)
  // La versión de Baileys puede quedar desfasada respecto a WhatsApp Web y
  // provocar el error 405 "Connection Failure" antes de mostrar el QR.
  // Se prioriza la versión real de WhatsApp Web y se usa Baileys como respaldo.
  let version
  try {
    ({ version } = await fetchLatestWaWebVersion())
  } catch {
    ({ version } = await fetchLatestBaileysVersion())
  }

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false,
    syncFullHistory: false
  })
  sockActual = sock

  // Registra los IDs de los mensajes enviados por el bot para poder
  // distinguir sus ecos de los mensajes reales del propietario.
  const enviarOriginal = sock.sendMessage.bind(sock)
  sock.sendMessage = async (...args) => {
    const enviado = await enviarOriginal(...args)
    recordarEnvio(enviado?.key?.id)
    return enviado
  }
  const relayOriginal = sock.relayMessage.bind(sock)
  sock.relayMessage = async (...args) => {
    const resultado = await relayOriginal(...args)
    recordarEnvio(args[2]?.messageId || resultado?.key?.id)
    return resultado
  }

  if (!sock.authState.creds.registered && metodoConexion.tipo === 'codigo') {
    setTimeout(async () => {
      try {
        await solicitarCodigo(sock, metodoConexion.numero)
      } catch (e) { console.error('No se pudo pedir el código:', e.message) }
    }, 3000)
  }

  sock.ev.on('creds.update', saveCreds)

  // Alimenta las cachés de nombres del API local (contactos, LIDs y grupos).
  sock.ev.on('contacts.upsert', (contacts) => localApi.onContactsUpdated?.(contacts))
  sock.ev.on('contacts.update', (contacts) => localApi.onContactsUpdated?.(contacts))
  sock.ev.on('groups.upsert', (groups) => localApi.onGroupsUpdated?.(groups))
  sock.ev.on('groups.update', (groups) => localApi.onGroupsUpdated?.(groups))
  sock.ev.on('lid-mapping.update', (mapping) => localApi.onLidMappings?.([mapping]))
  sock.ev.on('messaging-history.set', ({ contacts, chats, lidPnMappings }) => {
    localApi.onContactsUpdated?.(contacts)
    localApi.onChatsUpdated?.(chats)
    localApi.onLidMappings?.(lidPnMappings)
  })

  // Si la sesión está registrada, vigila que llegue a abrir conexión.
  programarWatchdog(state.creds.registered)

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      cancelarWatchdog()
      estadoSocket = 'esperando_qr'
      localApi.onQr(qr)
      resolverEsperaQr(qr)
      if (metodoConexion.tipo === 'qr') {
        console.log('\nEscanea este código QR en WhatsApp > Dispositivos vinculados:\n')
        // Se usa el QR grande: el modo "small" (medios bloques) no se
        // escanea bien en todos los terminales.
        qrcode.generate(qr, { small: false })
      }
    }
    if (connection === 'open') {
      cancelarWatchdog()
      estadoSocket = 'abierto'
      reconectando = false
      rateLimitCount = 0
      const num = soloNumero(sock.user?.id)
      localApi.onConnected(num)
      logConectado(num, config.soloMiChat)
    }
    if (connection === 'close') {
      cancelarWatchdog()
      estadoSocket = 'cerrado'
      const code = lastDisconnect?.error?.output?.statusCode
      const motivo = lastDisconnect?.error?.message || 'sin detalle'

      // 515 = "restart required": WhatsApp pide reconectar justo después de
      // vincular. No es un error real; se reconecta conservando la sesión.
      if (code === DisconnectReason.restartRequired) {
        estadoSocket = 'reiniciando'
        reconectando = false
        cancelarWatchdog()
        reconexionSuave = true
        // Asegura que creds.json quede guardado antes de reconectar tras vincular.
        setTimeout(async () => {
          try { await saveCreds() } catch {}
          try { await iniciar() } catch (err) { logError('Reconexión 515', err) }
        }, 1200)
        return
      }

      localApi.onDisconnected(code, motivo)

      // Logout, sesión prohibida, multidispositivo desincronizado o sesión
      // dañada: la sesión guardada ya no sirve. Se borra y se vuelve a pedir
      // la vinculación (QR o código) sin cerrar el proceso.
      if (CODIGOS_SESION_INVALIDA.has(code)) {
        reiniciarConSesionNueva(
          `Sesión de WhatsApp inválida (${DisconnectReason[code] || code}).`
        )
        return
      }

      // El QR caducó sin escanearse: se genera uno nuevo automáticamente.
      if (code === DisconnectReason.timedOut && /QR refs/i.test(motivo)) {
        console.log('\n⏱️  El código QR caducó. Generando uno nuevo...\n')
      }

      if (reconectando) return
      reconectando = true
      logDesconectado(code, motivo)
      setTimeout(() => iniciar().catch(err => logError('Reconexión', err)), 2000)
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify' && type !== 'append') return
    for (const msg of messages) {
      if (!msg?.message || !msg.key?.remoteJid) continue
      if (msg.key.remoteJid === 'status@broadcast') continue

      // Guarda los mensajes de "ver una vez" en caché al instante antes de que expiren
      guardarViewOnce(sock, msg).catch(err => {
        if (config.debug) logError('Guardar View-Once', err)
      })

      msg.message = normalizeMessageContent(msg.message) || msg.message

      // Ignora mensajes viejos (historial) y repetidos
      const ts = Number(msg.messageTimestamp || 0)
      if (ts && Date.now() / 1000 - ts > 60) continue
      if (procesados.has(msg.key.id)) continue
      procesados.add(msg.key.id)
      if (procesados.size > 500) procesados.delete(procesados.values().next().value)

      // Recuerda el último video/imagen del chat para comandos sin cita.
      registrarMedia(msg)
      localApi.onMessageSeen(msg)

      // Cuenta las reacciones de los mensajes del grupo como "likes".
      if (procesarReaccionLikes(msg)) continue

      // Procesa votos de encuestas de expulsión (no dependen del control de acceso).
      if (await procesarVotoEncuesta(sock, msg).catch(() => false)) continue

      // Procesa la selección de voz desde el botón/lista de Fish Audio.
      if (await procesarRespuestaSelectorFish(sock, msg).catch(() => false)) continue

      const textoDebug =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        msg.message.imageMessage?.caption ||
        msg.message.videoMessage?.caption || ''

      const esPropio = esMiChat(sock, msg)
      const esGrupo = msg.key.remoteJid.endsWith('@g.us')
      const esPrivado = msg.key.remoteJid.endsWith('@s.whatsapp.net')
        || msg.key.remoteJid.endsWith('@lid')
      const esPropietario = esPropietarioDelBot(msg)
      const remitente = msg.key.participantAlt || msg.key.participant || msg.key.remoteJid
      const identidadesRemitente = [
        msg.key.participantAlt,
        msg.key.participant,
        msg.key.remoteJidAlt,
        msg.key.remoteJid
      ].filter(Boolean)

      if (config.debug) {
        const tipoMsg = Object.keys(msg.message || {})[0] || 'desconocido'
        logMensajeDebug({
          chat: msg.key.remoteJid,
          tipo: tipoMsg,
          autor: soloNumero(remitente),
          texto: textoDebug,
          miChat: esPropio,
          esGrupo
        })
      }

      // Ignora únicamente los ecos de mensajes que el propio bot envió, para
      // evitar bucles. Los comandos que el propietario escribe en grupos o
      // chats privados llegan con fromMe=true pero NO están en este set.
      if (msg.key.fromMe && enviadosPorElBot.has(msg.key.id)) continue

      // Control de acceso.
      // Nota: no se descartan los mensajes con fromMe. El bot suele correr con
      // la cuenta del propietario, así que sus comandos en grupos y chats
      // privados también llegan con fromMe=true y deben ejecutarse.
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

      // En grupos desactivados por votación solo se permite reactivar el bot.
      if (esGrupo && estaDesactivado(msg.key.remoteJid) && !esComandoDeReactivacion(nombreCmd)) {
        continue
      }

      // .activargrupo se deja pasar incluso si el usuario aún no está
      // autorizado: el propio comando verifica que sea propietario o admin.
      // Así un administrador puede abrir el acceso a todo el grupo.
      const esReactivacion = esGrupo && esComandoDeReactivacion(nombreCmd)

      const permitido = esReactivacion || permitirComando({
        soloMiChat: config.soloMiChat,
        permitirPropietarioEnOtrosChats: config.permitirPropietarioEnOtrosChats,
        permitirPropietarioEnGrupos: config.permitirPropietarioEnGrupos,
        esPropio,
        esGrupo,
        esPrivado,
        esPropietario,
        esUsuarioPermitido: (esGrupo || esPrivado) && usuarioPermitidoEnChat(msg.key.remoteJid, identidadesRemitente)
      })

      // Tras `.fish buscar`, se puede elegir la voz respondiendo solo con su
      // número (1, 2, ...). Solo aplica si hay una búsqueda reciente.
      if (!empiezaComando && permitido) {
        if (await procesarSeleccionPorIndiceFish(sock, msg).catch(() => false)) continue
      }

      if (cmd) {
        if (!permitido) continue

        // Reacción de espera mientras el comando se ejecuta. Al terminar se
        // cambia a ✅ si salió bien o a ❌ si falló.
        const reaccionarComando = async (emoji) => {
          if (cmd.sinReaccion) return
          try {
            await sock.sendMessage(msg.key.remoteJid, {
              react: { text: emoji, key: msg.key }
            })
          } catch {}
        }
        await reaccionarComando('⏳')

        const ejecutarComando = async () => {
          const tInicio = Date.now()
          const autorNumero = soloNumero(remitente)

          try {
            await cmd.ejecutar(sock, msg)
            await reaccionarComando('✅')
            const duracion = Date.now() - tInicio
            localApi.onCommandExecuted({ cmd: nombreCmd, duracion })
            logComando({
              cmd: nombreCmd,
              autor: autorNumero,
              chat: msg.key.remoteJid,
              esGrupo,
              tiempoMs: duracion
            })
          } catch (errCmd) {
            if (errCmd?.cancelado) {
              await reaccionarComando('🛑')
              return
            }
            await reaccionarComando('❌')
            const duracion = Date.now() - tInicio
            localApi.onCommandExecuted({ cmd: nombreCmd, duracion, error: errCmd })
            logComando({
              cmd: nombreCmd,
              autor: autorNumero,
              chat: msg.key.remoteJid,
              esGrupo,
              tiempoMs: duracion,
              error: errCmd
            })
          }
        }

        // Los comandos inmediatos (.cancelar) se ejecutan sin cola para poder
        // detener justo el comando pesado que está ocupando la CPU.
        if (cmd.inmediata) {
          await ejecutarComando()
          continue
        }

        const contexto = crearContexto({
          jid: msg.key.remoteJid,
          comando: nombreCmd,
          msg
        })

        // Cola FIFO: un comando por chat a la vez y un límite global para no
        // saturar el procesador con conversiones simultáneas.
        encolar(ejecutarComando, contexto).then((resultado) => {
          if (resultado?.cancelado) reaccionarComando('🛑')
        })
        continue
      }

      // Respuestas automáticas solo para texto que no sea un comando. El
      // propietario las activa por chat con `.auto`.
      if (!empiezaComando) {
        await procesarAutoRespuesta(sock, msg, { prefijo: config.prefijo }).catch((err) => {
          if (config.debug) logError('Respuesta automática', err)
        })
      }
    }
  })
}

iniciar().catch(console.error)
