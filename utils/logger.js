/**
 * utils/logger.js
 * Sistema de registro y diseño visual para la consola de Node.js.
 * 100% ANSI nativo, sin dependencias externas, compatible con Linux, Termux y Windows.
 */

const c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  italic: '\x1b[3m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
  bgBlue: '\x1b[44m\x1b[37m',
  bgGreen: '\x1b[42m\x1b[30m',
  bgYellow: '\x1b[43m\x1b[30m',
  bgRed: '\x1b[41m\x1b[37m',
  bgCyan: '\x1b[46m\x1b[30m',
  bgMagenta: '\x1b[45m\x1b[37m'
}

function timestamp() {
  const d = new Date()
  return `${c.gray}[${d.toLocaleTimeString('es-ES', { hour12: false })}]${c.reset}`
}

/**
 * Muestra el banner inicial con la configuración del bot.
 */
export function logBanner({ marca = 'Citeva', prefijo = '.', comandosCount = 28, soloMiChat = true } = {}) {
  console.log(`\n${c.cyan}╭────────────────────────────────────────────────────────╮${c.reset}`)
  console.log(`${c.cyan}│${c.reset}   ${c.bold}${c.white}🤖 ${marca.toUpperCase()} BOT — WHATSAPP MULTIMEDIA & STICKERS${c.reset}     ${c.cyan}│${c.reset}`)
  console.log(`${c.cyan}├────────────────────────────────────────────────────────┤${c.reset}`)
  console.log(`${c.cyan}│${c.reset}  ⚡ ${c.gray}Motor:${c.reset} Baileys v7.0.0-rc14 (ESM)                     ${c.cyan}│${c.reset}`)
  console.log(`${c.cyan}│${c.reset}  🔧 ${c.gray}Prefijo:${c.reset} [ ${c.bold}${c.yellow}${prefijo}${c.reset} ]      📦 ${c.gray}Comandos:${c.reset} ${comandosCount} activos           ${c.cyan}│${c.reset}`)
  const modoStr = soloMiChat
    ? `${c.green}Personal (Solo chat "Tú")${c.reset}      `
    : `${c.yellow}Público (Grupos y Privados)${c.reset}    `
  console.log(`${c.cyan}│${c.reset}  🔒 ${c.gray}Modo:${c.reset} ${modoStr} ${c.cyan}│${c.reset}`)
  console.log(`${c.cyan}╰────────────────────────────────────────────────────────╯${c.reset}\n`)
}

/**
 * Notificación cuando la conexión con WhatsApp se establece.
 */
export function logConectado(numero = '', soloMiChat = true) {
  console.log(`${timestamp()} ${c.bgGreen} CONECTADO ${c.reset} Sesión activa como ${c.bold}${c.green}+${numero}${c.reset}`)
  if (soloMiChat) {
    console.log(`${timestamp()} ${c.cyan}ℹ️  Modo personal:${c.reset} Responde en tu chat "Tú" (mensajes a ti mismo).`)
  } else {
    console.log(`${timestamp()} ${c.yellow}ℹ️  Modo público:${c.reset} Responde en grupos y chats autorizados.`)
  }
}

/**
 * Notificación de desconexión o reconexión.
 */
export function logDesconectado(code, motivo) {
  console.log(`${timestamp()} ${c.bgYellow} DESCONEXIÓN ${c.reset} Código: ${c.yellow}${code ?? 'desconocido'}${c.reset} | Motivo: ${c.red}${motivo}${c.reset}`)
}

/**
 * Log formateado cuando se ejecuta un comando.
 */
export function logComando({ cmd, autor, chat, esGrupo, tiempoMs, error }) {
  const ts = timestamp()
  const tagCmd = `${c.bold}${c.cyan}.${cmd}${c.reset}`
  const user = autor ? `+${autor}` : 'desconocido'
  const origen = esGrupo
    ? `${c.yellow}[Grupo]${c.reset}`
    : `${c.blue}[Privado]${c.reset}`

  if (error) {
    console.log(`${ts} ${c.bgRed} ERROR-CMD ${c.reset} ${tagCmd} | De: ${user} | ${origen} | ${c.red}Falló en ${tiempoMs}ms:${c.reset} ${error.message || error}`)
  } else {
    console.log(`${ts} ${c.bgCyan} COMANDO ${c.reset} ${tagCmd} | De: ${c.white}${user}${c.reset} | ${origen} | ${c.green}✓ ${tiempoMs}ms${c.reset}`)
  }
}

/**
 * Notificación cuando se captura un contenido de visualización única.
 */
export function logViewOnce({ id, tipo, autor }) {
  const ts = timestamp()
  const user = autor ? `+${autor}` : 'desconocido'
  console.log(`${ts} ${c.bgMagenta} VIEW-ONCE ${c.reset} 💾 Guardado | Tipo: ${c.magenta}${tipo}${c.reset} | De: ${c.white}${user}${c.reset} | ID: ${c.gray}${id}${c.reset}`)
}

/**
 * Log depurado de mensajes entrantes (solo si debug = true).
 */
export function logMensajeDebug({ chat, tipo, autor, texto, miChat, esGrupo }) {
  const ts = timestamp()
  const user = autor ? `+${autor}` : 'desconocido'
  const origen = esGrupo
    ? `${c.yellow}Grupo${c.reset}`
    : miChat
      ? `${c.green}Tú${c.reset}`
      : `${c.blue}Privado${c.reset}`

  const preview = texto
    ? `"${c.white}${texto.length > 45 ? texto.slice(0, 42) + '...' : texto}${c.reset}"`
    : `${c.gray}(sin texto)${c.reset}`

  console.log(`${ts} ${c.gray}📩 MSG${c.reset} [${c.cyan}${tipo}${c.reset}] [${origen}] ${user}: ${preview}`)
}

export function logInfo(texto) {
  console.log(`${timestamp()} ${c.blue}ℹ️  ${texto}${c.reset}`)
}

export function logWarn(texto) {
  console.log(`${timestamp()} ${c.yellow}⚠️  ${texto}${c.reset}`)
}

export function logError(titulo, err) {
  console.error(`${timestamp()} ${c.red}❌ ${titulo}:${c.reset}`, err?.message || err)
}
