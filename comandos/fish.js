import config from '../config.js'
import {
  cargarConfig, sintetizar, buscarVoces, obtenerModelo,
  aOggOpus, vozDelChat, guardarVozDelChat
} from '../utils/fishaudio.js'
import { enviarSelectorVoces, vozPorIndice } from '../utils/fish-selector.js'
import { agregarVozFavorita } from '../utils/fish-voces.js'

export const nombre = ['fish', 'fishaudio', 'fa']

const AYUDA = `🐟 *Fish Audio*
• .fish <texto> — genera una nota de voz
• .fish buscar <nombre> — busca voces y elige con un número o botón
• .fish voz <id|número> — fija la voz de este chat
• .fish voz reset — vuelve a la voz por defecto
• .fish info — muestra el modelo y la configuración actual`

function textoDe(msg) {
  return msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || msg.message?.documentMessage?.caption
    || ''
}

function textoCitado(msg) {
  const m = msg.message ?? {}
  const ctx = (m.extendedTextMessage ?? m.imageMessage ?? m.videoMessage)?.contextInfo
  const q = ctx?.quotedMessage
  return q?.conversation ?? q?.extendedTextMessage?.text ??
         q?.imageMessage?.caption ?? q?.videoMessage?.caption ?? ''
}

export async function ejecutar(sock, msg) {
  const chatId = msg.key.remoteJid
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(config.prefijo) ? texto.slice(config.prefijo.length).trim() : texto
  const partes = sinPrefijo.split(/\s+/).filter(Boolean).slice(1)
  const responder = (t) => sock.sendMessage(chatId, { text: t }, { quoted: msg })

  const cfg = await cargarConfig()

  try {
    const sub = (partes[0] ?? '').toLowerCase()

    if (sub === 'buscar') {
      const consulta = partes.slice(1).join(' ').trim()
      const voces = await buscarVoces(consulta, { cfg, limite: 8 })

      if (!voces.length) {
        return responder(
          consulta
            ? `No encontré voces con el nombre "${consulta}". Prueba con otra palabra.`
            : 'No encontré voces populares en este momento.'
        )
      }

      // La lista en texto se envía siempre para que la respuesta sea visible
      // aunque el cliente no renderice mensajes interactivos.
      const lista = voces.map((v, i) =>
        `${i + 1}. *${v.titulo}*${v.idiomas.length ? ` (${v.idiomas.join(', ')})` : ''}\n   ${v.id}`
      ).join('\n')

      await responder(
        `🎙️ Voces${consulta ? ` para "${consulta}"` : ' populares'}:\n\n` +
        `${lista}\n\n` +
        `Responde con el *número* de la voz (ej: 1) o usa: ${config.prefijo}fish voz 1`
      )

      // Selector dinámico adicional: lista con botón para fijar la voz.
      await enviarSelectorVoces(sock, chatId, voces, {
        consulta,
        prefijo: config.prefijo
      })

      return
    }

    if (['info', 'modelo', 'estado', 'status'].includes(sub)) {
      const vozActual = (await vozDelChat(chatId)) ?? cfg.voz
      return responder(
        `🐟 *Fish Audio — configuración*\n\n` +
        `• Modelo: *${cfg.modelo}*\n` +
        `• Voz: *${vozActual || 'por defecto'}*\n` +
        `• Idioma: *${cfg.idioma || 'auto'}*\n` +
        `• Latencia: *${cfg.latency}*\n` +
        `• Velocidad: *${cfg.velocidad}*\n` +
        `• Máx. caracteres: *${cfg.maxCaracteres}*\n` +
        `• API keys activas: *${cfg.apiKeys?.length || 0}*`
      )
    }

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

      // Si se indica un número, se toma de la última búsqueda del chat.
      if (/^\d{1,2}$/.test(id)) {
        const voz = vozPorIndice(chatId, id)
        if (!voz) {
          return responder(
            `❌ No hay una voz número ${id} en la última búsqueda.\n` +
            `Usa *${config.prefijo}fish buscar <nombre>* y elige un número de la lista.`
          )
        }
        await guardarVozDelChat(chatId, voz.id)
        agregarVozFavorita(voz)
        return responder(`✅ Voz fijada: *${voz.titulo}*\n${voz.id}`)
      }

      const modelo = await obtenerModelo(id, cfg)
      if (!modelo) return responder('❌ No existe una voz con ese ID.')
      await guardarVozDelChat(chatId, id)
      agregarVozFavorita({ id, titulo: modelo.titulo })
      return responder(`✅ Voz fijada: *${modelo.titulo}*`)
    }

    const textoFinal = (partes.join(' ').trim() || textoCitado(msg)).trim()
    if (!textoFinal) return responder(AYUDA)
    if (textoFinal.length > cfg.maxCaracteres) {
      return responder(`❌ Texto muy largo (${textoFinal.length}/${cfg.maxCaracteres} caracteres).`)
    }

    await sock.sendPresenceUpdate?.('recording', chatId).catch(() => {})
    const voz = (await vozDelChat(chatId)) ?? cfg.voz
    const mp3 = await sintetizar(textoFinal, { voz, cfg })

    try {
      const ogg = await aOggOpus(mp3)
      await sock.sendMessage(chatId,
        { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: cfg.ptt }, { quoted: msg })
    } catch {
      await sock.sendMessage(chatId, { audio: mp3, mimetype: 'audio/mpeg', ptt: false }, { quoted: msg })
    }
  } catch (e) {
    await responder(`❌ ${e.message}`)
  }
}
