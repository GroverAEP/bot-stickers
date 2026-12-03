// .furrystyles — Lista los estilos artísticos disponibles en Furryzone.
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import { formatearEstilos, listarEstilosFurryzone } from '../utils/furryzone.js'

export const nombre = [
  'furrystyles',
  'furryestilos',
  'fzestilos',
  'furryzone-estilos',
  'estilosfurry'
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

function ayuda(p) {
  return `🦊 *Estilos de Furryzone*\n\n` +
    `• ${p}furrystyles — muestra los estilos disponibles.\n` +
    `• ${p}furrystyles kawaii — filtra por nombre.\n\n` +
    `_Luego genera con: ${p}furryzone --estilo <nombre> <descripción>_`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(p) ? texto.slice(p.length).trim() : texto
  const partes = sinPrefijo.split(/\s+/).filter(Boolean)
  const filtro = partes.slice(1).join(' ').trim()

  const estado = await crearEstado(sock, jid, '🦊 Consultando estilos de Furryzone...', msg)

  try {
    const estilos = await listarEstilosFurryzone()
    if (!estilos.length) {
      return estado.editar(`⚠️ Furryzone no devolvió estilos.\n\n${ayuda(p)}`)
    }
    return estado.editar(formatearEstilos(estilos, filtro))
  } catch (err) {
    return estado.editar(
      `❌ No pude obtener los estilos.\n${err.message || err}\n\n${ayuda(p)}`
    )
  }
}
