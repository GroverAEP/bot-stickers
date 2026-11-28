import config from '../config.js'

export const nombre = ['moneda', 'coin', 'caraocruz']

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const texto = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption || ''

  const eleccion = texto.slice(p.length).trim().split(/\s+/)[1]?.toLowerCase()

  let resultado
  const esCara = /^(cara|aguila|águila|sol|heads?)$/i.test(eleccion || '')
  const esCruz = /^(cruz|sello|escudo|tails?)$/i.test(eleccion || '')

  if (esCara || esCruz) {
    const salioCara = Math.random() < 0.5
    const gano = (salioCara && esCara) || (!salioCara && esCruz)
    resultado = `${salioCara ? '🟡 *CARA*' : '⚪ *CRUZ*'}\n\n${gano ? '✅ ¡Ganaste!' : '❌ Perdiste, inténtalo de nuevo.'}`
  } else {
    const salioCara = Math.random() < 0.5
    resultado = salioCara ? '🟡 *CARA*' : '⚪ *CRUZ*'
  }

  return sock.sendMessage(jid, {
    text: `🪙 *Lanzamiento de moneda*\n\n${resultado}`
  }, { quoted: msg })
}
