// utils/fish-selector.js — selector interactivo de voces de Fish Audio.
// Envía una lista con botón (native flow single_select) y procesa la respuesta
// para fijar la voz del chat sin tener que escribir el ID.
import {
  generateWAMessageFromContent,
  normalizeMessageContent
} from '@whiskeysockets/baileys'
import { guardarVozDelChat, obtenerModelo } from './fishaudio.js'
import { agregarVozFavorita } from './fish-voces.js'

const PREFIJO_ID = 'fishvoz:'
const VIGENCIA_MS = 15 * 60 * 1000

// Últimas voces mostradas por chat, para poder resolver respuestas que solo
// incluyen el título de la voz en lugar del ID.
const ultimasVoces = new Map()

function normalizar(texto = '') {
  return String(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function recortar(texto, maximo) {
  const valor = String(texto || '').trim()
  if (valor.length <= maximo) return valor
  return `${valor.slice(0, maximo - 1).trimEnd()}…`
}

/** Guarda en memoria las voces mostradas en un chat (con caducidad). */
export function recordarVoces(chatId, voces) {
  ultimasVoces.set(chatId, { voces, expira: Date.now() + VIGENCIA_MS })
}

function vocesRecordadas(chatId) {
  const guardado = ultimasVoces.get(chatId)
  if (!guardado) return []
  if (guardado.expira < Date.now()) {
    ultimasVoces.delete(chatId)
    return []
  }
  return guardado.voces
}

/** Devuelve la voz de la última búsqueda según su número (1, 2, ...). */
export function vozPorIndice(chatId, indice) {
  const numero = Number.parseInt(String(indice).trim(), 10)
  if (!Number.isInteger(numero) || numero < 1) return null
  return vocesRecordadas(chatId)[numero - 1] || null
}

/** Indica si hay una búsqueda reciente de voces en este chat. */
export function hayBusquedaVoces(chatId) {
  return vocesRecordadas(chatId).length > 0
}

/**
 * Permite elegir una voz respondiendo solo con su número después de
 * `.fish buscar`. Devuelve true si el mensaje era un número válido.
 */
export async function procesarSeleccionPorIndiceFish(sock, msg) {
  const chatId = msg.key.remoteJid
  const texto = (msg.message?.conversation || msg.message?.extendedTextMessage?.text || '').trim()
  if (!/^\d{1,2}$/.test(texto)) return false

  const voz = vozPorIndice(chatId, texto)
  if (!voz) return false

  await guardarVozDelChat(chatId, voz.id)
  agregarVozFavorita(voz)
  await sock.sendMessage(chatId, {
    text: `✅ Voz fijada: *${voz.titulo}*\n${voz.id}`
  }, { quoted: msg }).catch(() => {})
  return true
}

function filaDeVoz(voz) {
  const detalles = [
    voz.idiomas?.length ? voz.idiomas.join(', ') : '',
    voz.descripcion || ''
  ].filter(Boolean).join(' · ')

  return {
    title: recortar(voz.titulo || 'Voz sin nombre', 24),
    description: recortar(detalles || 'Toca para usar esta voz', 72),
    id: `${PREFIJO_ID}${voz.id}`
  }
}

/**
 * Envía el selector de voces. Devuelve el WAMessage enviado o null si no se
 * pudo enviar (para que el comando muestre la lista de texto como respaldo).
 */
export async function enviarSelectorVoces(sock, jid, voces, { consulta = '', prefijo = '.' } = {}) {
  const lista = (voces || []).filter((v) => v?.id).slice(0, 10)
  if (!lista.length) return null

  recordarVoces(jid, lista)

  const filas = lista.map(filaDeVoz)
  if (filas.length < 10) {
    filas.push({
      title: 'Voz por defecto',
      description: 'Quitar la voz fijada en este chat',
      id: `${PREFIJO_ID}reset`
    })
  }

  const cuerpo = consulta
    ? `Voces para "${consulta}". Toca el botón y elige una.`
    : 'Voces populares de Fish Audio. Toca el botón y elige una.'

  const contenido = {
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2
        },
        interactiveMessage: {
          header: {
            title: '🐟 Fish Audio',
            hasMediaAttachment: false
          },
          body: { text: cuerpo },
          footer: { text: `También puedes usar ${prefijo}fish voz <id>` },
          nativeFlowMessage: {
            buttons: [{
              name: 'single_select',
              buttonParamsJson: JSON.stringify({
                title: 'Elegir voz',
                sections: [{
                  title: 'Voces disponibles',
                  rows: filas
                }]
              })
            }],
            messageParamsJson: ''
          }
        }
      }
    }
  }

  try {
    const userJid = sock.authState?.creds?.me?.id || sock.user?.id
    const waMsg = generateWAMessageFromContent(jid, contenido, { userJid })
    await sock.relayMessage(jid, waMsg.message, { messageId: waMsg.key.id })
    return waMsg
  } catch (err) {
    console.error('No pude enviar el selector de voces de Fish:', err?.message || err)
    return null
  }
}

function idDeRespuesta(contenido = {}, chatId = '') {
  const interactiva = contenido.interactiveResponseMessage
  if (interactiva) {
    const params = interactiva.nativeFlowResponseMessage?.paramsJson
    try {
      const datos = JSON.parse(params || '{}')
      const id = datos.id || datos.selectedId || datos.selectedRowId || datos.selected_id
      if (id) return String(id)
    } catch { /* paramsJson inválido */ }

    // Algunos clientes solo devuelven el texto elegido; se busca en la última
    // lista mostrada en el chat.
    const elegido = normalizar(interactiva.body?.text || '')
    if (elegido) {
      const encontrada = vocesRecordadas(chatId)
        .find((voz) => normalizar(voz.titulo) === elegido)
      if (encontrada) return `${PREFIJO_ID}${encontrada.id}`
    }
  }

  const lista = contenido.listResponseMessage
  if (lista?.singleSelectReply?.selectedRowId) {
    return String(lista.singleSelectReply.selectedRowId)
  }

  if (contenido.buttonsResponseMessage?.selectedButtonId) {
    return String(contenido.buttonsResponseMessage.selectedButtonId)
  }

  if (contenido.templateButtonReplyMessage?.selectedId) {
    return String(contenido.templateButtonReplyMessage.selectedId)
  }

  return ''
}

/**
 * Procesa la respuesta del selector. Devuelve true si el mensaje era una
 * selección de voz de Fish y ya fue atendido.
 */
export async function procesarRespuestaSelectorFish(sock, msg) {
  const contenido = normalizeMessageContent(msg.message) || msg.message || {}
  const chatId = msg.key.remoteJid
  const id = idDeRespuesta(contenido, chatId)
  if (!id.startsWith(PREFIJO_ID)) return false

  const vozId = id.slice(PREFIJO_ID.length).trim()
  if (!vozId) return false

  if (vozId === 'reset') {
    await guardarVozDelChat(chatId, null)
    await sock.sendMessage(chatId, {
      text: '✅ Voz restablecida a la de por defecto.'
    }, { quoted: msg }).catch(() => {})
    return true
  }

  let titulo = vozId
  try {
    const modelo = await obtenerModelo(vozId)
    if (modelo?.titulo) titulo = modelo.titulo
  } catch { /* si falla la consulta, se guarda igual el ID elegido */ }

  await guardarVozDelChat(chatId, vozId)
  agregarVozFavorita({ id: vozId, titulo })
  await sock.sendMessage(chatId, {
    text: `✅ Voz fijada: *${titulo}*`
  }, { quoted: msg }).catch(() => {})
  return true
}
