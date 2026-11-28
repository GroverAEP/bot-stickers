import config from '../config.js'

export const nombre = ['dado', 'dados', 'dice']

const CARAS = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅']

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption || ''

  const partes = texto.slice(p.length).trim().split(/\s+/)
  const cantidad = Math.min(Math.max(parseInt(partes[1], 10) || 1, 1), 10)

  const tiradas = Array.from({ length: cantidad }, () => 1 + Math.floor(Math.random() * 6))
  const total = tiradas.reduce((a, b) => a + b, 0)

  const lineas = tiradas.map((n) => `${CARAS[n - 1]} *${n}*`).join('\n')

  const encabezado = cantidad > 1
    ? `🎲 *Tirada de ${cantidad} dados*\n\n${lineas}\n\n➕ Total: *${total}*`
    : `🎲 *Tirada de dado*\n\n${lineas}`

  return sock.sendMessage(jid, { text: encabezado }, { quoted: msg })
}
