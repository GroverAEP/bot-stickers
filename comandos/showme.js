import {
  normalizeMessageContent,
  downloadMediaMessage
} from '@whiskeysockets/baileys'
import { logViewOnce } from '../utils/logger.js'

export const nombre = ['showme', 'veruna', 'veronce', 'viewonce']

// ---------- Caché de mensajes ver una vez ----------
const cacheVO = new Map() // id del mensaje -> datos
const TTL = 60 * 60 * 1000 // 1 hora
const noopLogger = { info() {}, error() {}, warn() {}, debug() {}, trace() {}, child() { return noopLogger } }

/**
 * Se llama desde index.js por CADA mensaje que entra, antes de procesar comandos.
 */
export async function guardarViewOnce(sock, msg) {
  try {
    if (!msg?.message) return


      // 👇 PEGA AQUÍ el bloque de depuración
    const verInfo = (obj) => JSON.stringify(obj, (k, v) => {
      if (v?.type === 'Buffer' || v instanceof Uint8Array) return `[bytes:${v.length ?? v.data?.length}]`
      if (typeof v === 'string' && v.length > 120) return v.slice(0, 120) + '…'
      return v
    }, 2)

    const tipos = Object.keys(msg.message)
    if (tipos.some(t => /viewOnce/i.test(t)) || JSON.stringify(msg.message).includes('"viewOnce":true')) {
      console.log('🔎 LLEGÓ UN VER UNA VEZ')
      console.log('key:', verInfo(msg.key))
      console.log('message:', verInfo(msg.message))
    }




    const raw = msg.message
    const esVO = Boolean(
      raw.viewOnceMessage ||
      raw.viewOnceMessageV2 ||
      raw.viewOnceMessageV2Extension ||
      raw.ephemeralMessage?.message?.viewOnceMessage ||
      raw.ephemeralMessage?.message?.viewOnceMessageV2 ||
      raw.ephemeralMessage?.message?.viewOnceMessageV2Extension
    )

    //console.log(raw)
    //console.log(esVO)

    const c = normalizeMessageContent(raw)
    const media = c?.imageMessage || c?.videoMessage || c?.audioMessage
    if (!esVO && !media?.viewOnce) return

    const kind = c?.imageMessage ? 'image' : c?.videoMessage ? 'video' : 'audio'
    const buffer = await downloadMediaMessage(msg, 'buffer', {}, {
      reuploadRequest: m => sock.updateMediaMessage(m),
      logger: noopLogger
    })
    if (!buffer?.length) return

    const senderJid = msg.key.participantAlt || msg.key.remoteJidAlt || msg.key.participant || msg.key.remoteJid || ''
    cacheVO.set(id, {
      buffer,
      kind,
      caption: (media?.caption || '').trim(),
      mimetype: media?.mimetype,
      ptt: Boolean(media?.ptt),
      sender: senderJid,
      timestamp: Number(msg.messageTimestamp) || Math.floor(Date.now() / 1000)
    })
    setTimeout(() => cacheVO.delete(id), TTL)
    logViewOnce({ id, tipo: kind, autor: senderJid.split('@')[0].split(':')[0] })
  } catch (e) {
    console.error('No se pudo guardar el ver una vez:', e.message)
  }
}

// ---------- Comando .showme ----------
export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const msgContent = normalizeMessageContent(msg.message)
  const contextInfo = msgContent?.extendedTextMessage?.contextInfo
    || msgContent?.imageMessage?.contextInfo
    || msgContent?.videoMessage?.contextInfo
    

    
    console.log('vi:', contextInfo)

    console.log('🔎 stanzaId:', contextInfo?.stanzaId)
    console.log('🔎 quotedMessage:', JSON.stringify(contextInfo?.quotedMessage, (k, v) =>
      (v?.type === 'Buffer' ? `[bytes:${v.data?.length}]` : v), 2))
    console.log('🔎 en caché:', cacheVO.has(contextInfo?.stanzaId), 'ids:', [...cacheVO.keys()])


}
