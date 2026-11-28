import config from '../config.js'

export const nombre = ['ppt', 'rps', 'piedrapapeltijera']

const OPCIONES = ['piedra', 'papel', 'tijera']
const EMOJIS = { piedra: '✊', papel: '✋', tijera: '✌️' }
const ALIAS = {
  piedra: 'piedra', piedras: 'piedra', p: 'piedra', roca: 'piedra',
  papel: 'papel', pa: 'papel',
  tijera: 'tijera', tijeras: 'tijera', t: 'tijera'
}

function normalizar(entrada = '') {
  return ALIAS[entrada.toLowerCase()] || null
}

/** Devuelve 1 si gana `a`, -1 si gana `b`, 0 si empatan. */
function comparar(a, b) {
  if (a === b) return 0
  if (
    (a === 'piedra' && b === 'tijera') ||
    (a === 'tijera' && b === 'papel') ||
    (a === 'papel' && b === 'piedra')
  ) return 1
  return -1
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption || ''

  const partes = texto.slice(p.length).trim().split(/\s+/)
  const entrada = partes[1] || ''
  const jugador = normalizar(entrada) || OPCIONES[Math.floor(Math.random() * OPCIONES.length)]
  const bot = OPCIONES[Math.floor(Math.random() * OPCIONES.length)]

  const resultado = comparar(jugador, bot)
  const veredicto = resultado === 1
    ? '🎉 *¡Ganaste!*'
    : resultado === -1
      ? '🤖 *Ganó el bot.*'
      : '🤝 *¡Empate!*'

  const aviso = entrada && !normalizar(entrada)
    ? `\n\n_Tu opción no era válida; elegí al azar._`
    : ''

  return sock.sendMessage(jid, {
    text: `✊✋✌️ *Piedra, Papel o Tijera*\n\n` +
      `👤 Tú: ${EMOJIS[jugador]} *${jugador}*\n` +
      `🤖 Bot: ${EMOJIS[bot]} *${bot}*\n\n` +
      veredicto + aviso
  }, { quoted: msg })
}
