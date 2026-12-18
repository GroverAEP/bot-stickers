// Cambia de forma sencilla la voz de Fish Audio para el grupo/chat actual:
//   .vozgrupo                  → muestra voces cargadas (o populares) para elegir
//   .vozgrupo <nombre>         → busca voces por nombre y elige con número/botón
//   .vozgrupo <número>         → usa la voz número N de la última lista
//   .vozgrupo ver              → muestra la voz actual
//   .vozgrupo reset            → vuelve a la voz por defecto
import config from '../config.js'
import {
  buscarVoces,
  cargarConfig,
  guardarVozDelChat,
  obtenerModelo,
  vozDelChat
} from '../utils/fishaudio.js'
import { enviarSelectorVoces, vozPorIndice } from '../utils/fish-selector.js'
import {
  agregarVozFavorita,
  listarVocesFavoritas
} from '../utils/fish-voces.js'

export const nombre = [
  'vozgrupo',
  'voz_grupo',
  'voz-grupo',
  'vozfish',
  'fishvoz',
  'vozfisch'
]

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

async function mostrarVoces(sock, chatId, msg, voces, consulta, p, actual) {
  if (!voces.length) {
    return sock.sendMessage(chatId, {
      text: consulta
        ? `❌ No encontré voces con "${consulta}". Prueba con otro nombre.`
        : '❌ No hay voces disponibles en este momento. Prueba: ' + `${p}vozgrupo <nombre>`
    }, { quoted: msg })
  }

  const lista = voces.map((v, i) =>
    `${i + 1}. *${v.titulo}*${v.idiomas?.length ? ` (${v.idiomas.join(', ')})` : ''}\n   ${v.id}`
  ).join('\n')

  await sock.sendMessage(chatId, {
    text: `🎙️ *Voces para este chat*${consulta ? ` (${consulta})` : ''}:\n\n` +
      `${lista}\n\n` +
      `Responde con el *número* (ej: 1) o toca el botón para fijarla.\n` +
      `Voz actual: *${actual || 'por defecto'}*`
  }, { quoted: msg })

  await enviarSelectorVoces(sock, chatId, voces, {
    consulta,
    prefijo: p
  })
}

export async function ejecutar(sock, msg) {
  const chatId = msg.key.remoteJid
  const p = config.prefijo
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(p) ? texto.slice(p.length).trim() : texto
  const partes = sinPrefijo.split(/\s+/).filter(Boolean).slice(1)
  const responder = (t) => sock.sendMessage(chatId, { text: t }, { quoted: msg })

  const cfg = await cargarConfig()
  const actual = (await vozDelChat(chatId)) ?? cfg.voz

  try {
    const sub = (partes[0] || '').toLowerCase()
    const resto = partes.slice(1).join(' ').trim()

    if (['ver', 'actual', 'estado', 'info'].includes(sub)) {
      return responder(
        `🎙️ Voz de este chat: *${actual || 'por defecto'}*\n\n` +
        `Cambiar: *${p}vozgrupo <nombre>* · Restablecer: *${p}vozgrupo reset*`
      )
    }

    if (['reset', 'defecto', 'default', 'limpiar', 'quitar'].includes(sub)) {
      await guardarVozDelChat(chatId, null)
      return responder('✅ Voz restablecida a la de por defecto.')
    }

    if (/^\d{1,2}$/.test(sub)) {
      const voz = vozPorIndice(chatId, sub)
      if (!voz) {
        return responder(
          `❌ No hay una voz número ${sub} en la última lista.\n` +
          `Usa *${p}vozgrupo* o *${p}vozgrupo <nombre>* primero.`
        )
      }
      await guardarVozDelChat(chatId, voz.id)
      agregarVozFavorita(voz)
      return responder(`✅ Voz fijada para este chat: *${voz.titulo}*\n${voz.id}`)
    }

    // .vozgrupo lista  → muestra las voces ya cargadas
    if (['lista', 'listar', 'cargadas', 'favoritas'].includes(sub)) {
      const favoritas = listarVocesFavoritas()
      if (!favoritas.length) {
        return responder(
          `📭 Aún no hay voces cargadas.\n` +
          `Busca una con *${p}vozgrupo <nombre>* y elígela para guardarla.`
        )
      }
      return mostrarVoces(sock, chatId, msg, favoritas, '', p, actual)
    }

    // Si se indica un ID directo (largo, no texto normal) se fija tal cual.
    if (partes.length === 1 && /^[a-f0-9]{24,}$/i.test(sub)) {
      const modelo = await obtenerModelo(sub, cfg)
      const voz = { id: sub, titulo: modelo?.titulo || sub, idiomas: [] }
      await guardarVozDelChat(chatId, sub)
      agregarVozFavorita(voz)
      return responder(`✅ Voz fijada para este chat: *${voz.titulo}*\n${sub}`)
    }

    // Sin argumentos: muestra las voces cargadas o populares de Fish.
    if (!partes.length) {
      let voces = listarVocesFavoritas()
      if (!voces.length) {
        try {
          voces = await buscarVoces('', { cfg, limite: 8 })
        } catch (e) {
          return responder(`❌ No se pudieron cargar las voces: ${e.message}`)
        }
      }
      return mostrarVoces(sock, chatId, msg, voces, '', p, actual)
    }

    // Buscar por nombre (se ignora la palabra "buscar" si se incluyó).
    const consulta = ['buscar', 'busca'].includes(sub) ? resto : partes.join(' ').trim()
    if (!consulta) {
      return responder(`Uso: *${p}vozgrupo <nombre de la voz>*`)
    }
    let voces
    try {
      voces = await buscarVoces(consulta, { cfg, limite: 8 })
    } catch (e) {
      return responder(`❌ No se pudieron buscar voces: ${e.message}`)
    }
    return mostrarVoces(sock, chatId, msg, voces, consulta, p, actual)
  } catch (e) {
    return responder(`❌ ${e.message}`)
  }
}
