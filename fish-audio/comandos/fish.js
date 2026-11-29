// comandos/fish.js — .fish: genera notas de voz con la API de Fish Audio.
//
//   .fish <texto>              genera la nota de voz (o responde a un texto con .fish)
//   .fish buscar <nombre>      busca voces en la Voice Library de Fish Audio
//   .fish voz <id>             fija la voz de este chat (se valida contra la API)
//   .fish voz                  muestra la voz actual   |  .fish voz reset  → vuelve a la por defecto
import {
  cargarConfig, sintetizar, buscarVoces, obtenerModelo,
  aOggOpus, vozDelChat, guardarVozDelChat
} from '../utils/fishaudio.js'

const AYUDA = `🐟 *Fish Audio*
• .fish <texto> — genera una nota de voz
• .fish buscar <nombre> — busca voces
• .fish voz <id> — fija la voz de este chat
• .fish voz reset — vuelve a la voz por defecto`

function textoCitado(msg) {
  const m = msg.message ?? {}
  const ctx = (m.extendedTextMessage ?? m.imageMessage ?? m.videoMessage)?.contextInfo
  const q = ctx?.quotedMessage
  return q?.conversation ?? q?.extendedTextMessage?.text ??
         q?.imageMessage?.caption ?? q?.videoMessage?.caption ?? ''
}

export default {
  nombre: 'fish',
  alias: ['fishaudio', 'fa'],
  descripcion: 'Genera una nota de voz con Fish Audio (modelos de la Voice Library).',

  // Firma asumida: (sock, msg, args). Si tu handler pasa otros parámetros,
  // ajusta SOLO estas dos líneas (chatId y partes).
  async ejecutar(sock, msg, args = []) {
    const chatId = msg.key.remoteJid
    const partes = Array.isArray(args) ? args : String(args ?? '').split(/\s+/).filter(Boolean)
    const responder = texto => sock.sendMessage(chatId, { text: texto }, { quoted: msg })
    const cfg = await cargarConfig()

    try {
      const sub = (partes[0] ?? '').toLowerCase()

      // ── .fish buscar <nombre> ──
      if (sub === 'buscar') {
        const consulta = partes.slice(1).join(' ')
        const voces = await buscarVoces(consulta, { cfg })
        if (!voces.length) return responder('No encontré voces con ese nombre.')
        const lista = voces.map((v, i) =>
          `${i + 1}. *${v.titulo}*${v.idiomas.length ? ` (${v.idiomas.join(', ')})` : ''}\n   ${v.id}`
        ).join('\n')
        return responder(`🎙️ Voces${consulta ? ` para "${consulta}"` : ' populares'}:\n\n${lista}\n\nUsa: .fish voz <id>`)
      }

      // ── .fish voz [id|reset] ──
      if (sub === 'voz') {
        const id = partes[1]
        if (!id) {
          const actual = (await vozDelChat(chatId)) ?? cfg.voz
          return responder(actual ? `Voz actual: ${actual}` : 'Usando la voz por defecto de Fish Audio.')
        }
        if (id === 'reset') {
          await guardarVozDelChat(chatId, null)
          return responder('✅ Voz restablecida a la por defecto.')
        }
        const modelo = await obtenerModelo(id, cfg)
        if (!modelo) return responder('❌ No existe una voz con ese ID.')
        await guardarVozDelChat(chatId, id)
        return responder(`✅ Voz fijada: *${modelo.titulo}*`)
      }

      // ── .fish <texto> (o respondiendo a un texto) ──
      const texto = (partes.join(' ').trim() || textoCitado(msg)).trim()
      if (!texto) return responder(AYUDA)
      if (texto.length > cfg.maxCaracteres) {
        return responder(`❌ Texto muy largo (${texto.length}/${cfg.maxCaracteres} caracteres).`)
      }

      await sock.sendPresenceUpdate?.('recording', chatId).catch(() => {})
      const voz = (await vozDelChat(chatId)) ?? cfg.voz
      const mp3 = await sintetizar(texto, { voz, cfg })

      try {
        const ogg = await aOggOpus(mp3)
        await sock.sendMessage(chatId,
          { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: cfg.ptt }, { quoted: msg })
      } catch {
        // Sin FFmpeg/libopus: se envía el MP3 tal cual.
        await sock.sendMessage(chatId, { audio: mp3, mimetype: 'audio/mpeg', ptt: false }, { quoted: msg })
      }
    } catch (e) {
      await responder(`❌ ${e.message}`)
    }
  }
}
