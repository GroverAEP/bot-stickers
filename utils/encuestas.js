// Encuestas de expulsión (votaciones .kick) administradas por el bot.
//
// Se crea una encuesta nativa de WhatsApp (Sí / No). El bot descifra cada voto
// y, cuando se alcanza el umbral de votos "Sí", expulsa al usuario del grupo.
//
// Solo puede haber una encuesta abierta por grupo. Mientras exista, cualquier
// intento de abrir otra se ignora sin responder.
import {
  decryptPollVote,
  getAggregateVotesInPollMessage,
  jidNormalizedUser,
  normalizeMessageContent,
  updateMessageWithPollUpdate
} from '@whiskeysockets/baileys'
import { normalizarJid, agregarUsuarioPermitido } from './acceso.js'
import { registrarKick } from './kick-contador.js'
import { nombreDeParticipante } from './nombres.js'
import { desactivarGrupo } from './grupos-desactivados.js'

/** Votos "Sí" necesarios para expulsar (límite actual). */
export const UMBRAL_SI = 15

const abiertas = new Map() // jid -> estado

function idUsuario(sock = {}) {
  return jidNormalizedUser(
    sock.user?.id || sock.authState?.creds?.me?.id || ''
  )
}

// Genera las variantes de un JID (con y sin dispositivo, PN y LID) para
// intentar descifrar el voto con la identidad que haya usado WhatsApp.
function candidatos(...jids) {
  const set = new Set()
  for (const jid of jids.flat()) {
    if (!jid) continue
    const texto = String(jid)
    set.add(texto)
    const norm = normalizarJid(texto)
    if (norm) set.add(norm)
    const normal = jidNormalizedUser(texto)
    if (normal) set.add(normal)
  }
  return [...set]
}

/** ¿Hay una encuesta abierta en este grupo? */
export function hayEncuestaAbierta(jid) {
  return abiertas.has(jid)
}

/** Devuelve el estado de la encuesta abierta (o null). */
export function estadoEncuesta(jid) {
  return abiertas.get(jid) || null
}

/** Cierra manualmente la encuesta abierta en un grupo. Devuelve el estado cerrado o null. */
export function cerrarEncuesta(jid) {
  const estado = abiertas.get(jid)
  if (!estado) return null
  detenerTemporizador(estado)
  abiertas.delete(jid)
  return estado
}

/**
 * Crea y envía la encuesta de expulsión. Devuelve el WAMessage enviado o null
 * si ya había una encuesta abierta.
 */
export async function crearEncuesta(sock, msg, {
  objetivo,
  umbral = UMBRAL_SI,
  duracionMin = 0,
  avisos = false,
  tipo = 'kick',
  nombreObjetivo = ''
}) {
  const jid = msg.key.remoteJid
  if (!jid || abiertas.has(jid)) return null

  const numero = objetivo.split('@')[0]

  // El nombre visible se usa en la pregunta de la encuesta. Si el comando no
  // lo proporciona, se consulta el grupo como respaldo.
  let nombre = String(nombreObjetivo || '').replace(/\s+/g, ' ').trim().slice(0, 40)
  if (!nombre) {
    try {
      const meta = await sock.groupMetadata(jid)
      nombre = nombreDeParticipante(meta, objetivo)
    } catch {
      nombre = numero
    }
  }
  nombre = nombre || numero
  const me = sock.authState?.creds?.me || {}
  const estado = {
    jid,
    objetivo,
    nombre,
    umbral,
    duracionMin,
    avisos,
    tipo,
    iniciador: msg.key?.participant || msg.key?.remoteJid,
    votosSi: 0,
    ultimoAviso: -1,
    temporizador: null,
    pollId: '',
    // El grupo puede usar direccionamiento LID: guardamos PN y LID para poder
    // descifrar los votos con cualquiera de las dos identidades.
    creadores: candidatos(me.id, me.lid, sock.user?.id, sock.user?.lid),
    pollCreatorJid: idUsuario(sock),
    pollEncKey: null,
    contenedor: null,
    creadaEn: Date.now(),
    pendiente: true
  }

  // Bloqueo inmediato para que dos .kick simultáneos no creen dos encuestas.
  abiertas.set(jid, estado)

  try {
    const nombreEncuesta = tipo === 'acceso'
      ? `¿Dar acceso a ${nombre} en el grupo?`
      : tipo === 'revision'
        ? `¿Aceptar a ${nombre} en el grupo?`
        : tipo === 'desactivar'
          ? '¿Desactivar el bot en este grupo?'
          : `¿Expulsar a ${nombre} del grupo?`

    const contenidoEncuesta = {
      poll: {
        name: nombreEncuesta,
        values: ['Sí', 'No'],
        selectableCount: 1
      }
    }
    // La desactivación no menciona a ningún usuario.
    if (tipo !== 'desactivar') contenidoEncuesta.mentions = [objetivo]

    const enviado = await sock.sendMessage(jid, contenidoEncuesta, { quoted: msg })

    const pollId = enviado?.key?.id
    const encKey = enviado?.message?.messageContextInfo?.messageSecret

    if (!pollId || !encKey) {
      abiertas.delete(jid)
      return null
    }

    estado.pollId = pollId
    estado.pollEncKey = encKey
    estado.contenedor = { message: enviado.message, pollUpdates: [] }
    estado.pendiente = false

    // Cierre automático por tiempo (0 = sin límite).
    if (duracionMin > 0) {
      estado.temporizador = setTimeout(() => {
        cerrarPorTiempo(sock, jid, estado).catch(console.error)
      }, duracionMin * 60_000)
      estado.temporizador.unref?.()
    }

    return enviado
  } catch (err) {
    abiertas.delete(jid)
    throw err
  }
}

function detenerTemporizador(estado) {
  if (estado?.temporizador) {
    clearTimeout(estado.temporizador)
    estado.temporizador = null
  }
}

async function cerrarPorTiempo(sock, jid, estado) {
  if (abiertas.get(jid) !== estado) return
  abiertas.delete(jid)
  detenerTemporizador(estado)

  const texto = estado.tipo === 'acceso'
    ? `⏱️ La encuesta para dar acceso a ${estado.nombre} terminó por tiempo ` +
      `(*${estado.votosSi}/${estado.umbral}* votos "Sí"). No se otorgó el acceso.`
    : estado.tipo === 'revision'
      ? `⏱️ La encuesta para aceptar a ${estado.nombre} terminó por tiempo ` +
        `(*${estado.votosSi}/${estado.umbral}* votos "Sí"). La solicitud sigue pendiente.`
      : estado.tipo === 'desactivar'
        ? `⏱️ La encuesta para desactivar el bot terminó por tiempo ` +
          `(*${estado.votosSi}/${estado.umbral}* votos "Sí"). El bot sigue activo.`
        : `⏱️ La encuesta para expulsar a ${estado.nombre} terminó por tiempo ` +
          `(*${estado.votosSi}/${estado.umbral}* votos "Sí"). No se expulsó a nadie.`
  try {
    await sock.sendMessage(jid, {
      text: texto,
      mentions: estado.tipo === 'desactivar' ? [] : [estado.objetivo]
    })
  } catch (err) {
    console.error('No se pudo avisar el cierre de la encuesta:', err)
  }
}

async function anunciarProgreso(sock, jid, estado, votosSi) {
  if (!estado.avisos || votosSi <= 0 || votosSi >= estado.umbral) return
  if (estado.ultimoAviso === votosSi) return

  const falta = estado.umbral - votosSi
  // Avisa cada 5 votos y cuando falta solo 1.
  if (votosSi % 5 !== 0 && falta !== 1) return

  estado.ultimoAviso = votosSi
  try {
    const quien = estado.tipo === 'desactivar'
      ? 'La desactivación'
      : `@${estado.objetivo.split('@')[0]}`
    await sock.sendMessage(jid, {
      text: `🗳️ ${quien} lleva *${votosSi}/${estado.umbral}* votos "Sí".` +
        (falta === 1 ? ' ¡Falta 1 voto!' : ''),
      mentions: estado.tipo === 'desactivar' ? [] : [estado.objetivo]
    })
  } catch (err) {
    console.error('No se pudo enviar el aviso de progreso:', err)
  }
}

/**
 * Procesa un mensaje recibido. Si es un voto de una encuesta de expulsión,
 * actualiza el conteo y expulsa al objetivo al alcanzar el umbral.
 * Devuelve `true` si el mensaje era un voto de encuesta.
 */
export async function procesarVotoEncuesta(sock, msg) {
  const contenido = normalizeMessageContent(msg.message)
  const pollUpdate = contenido?.pollUpdateMessage
  if (!pollUpdate) return false

  const jid = msg.key?.remoteJid
  const estado = abiertas.get(jid)
  if (!estado || estado.pendiente) return true

  const creationKey = pollUpdate.pollCreationMessageKey
  if (!creationKey || creationKey.id !== estado.pollId) return true

  const meId = idUsuario(sock)
  const votantes = candidatos(
    msg.key?.participant,
    msg.key?.participantAlt,
    msg.key?.remoteJidAlt,
    msg.key?.remoteJid,
    meId
  )

  try {
    // Prueba las combinaciones creador/votante hasta que una descifre el voto.
    let vote = null
    for (const pollCreatorJid of estado.creadores) {
      for (const voterJid of votantes) {
        try {
          vote = decryptPollVote(pollUpdate.vote, {
            pollEncKey: estado.pollEncKey,
            pollCreatorJid,
            pollMsgId: estado.pollId,
            voterJid
          })
          break
        } catch {
          // Combinación incorrecta; se prueba la siguiente.
        }
      }
      if (vote) break
    }

    if (!vote) throw new Error('No se pudo descifrar el voto con ninguna identidad')

    updateMessageWithPollUpdate(estado.contenedor, {
      pollUpdateMessageKey: msg.key,
      vote,
      senderTimestampMs: Number(pollUpdate.senderTimestampMs || Date.now())
    })

    const agregados = getAggregateVotesInPollMessage(estado.contenedor, meId)
    const votosSi = agregados.find((opcion) => opcion.name === 'Sí')?.voters.length || 0
    estado.votosSi = votosSi

    if (votosSi >= estado.umbral) {
      detenerTemporizador(estado)
      abiertas.delete(jid)

      if (estado.tipo === 'revision') {
        try {
          const res = await sock.groupRequestParticipantsUpdate(jid, [estado.objetivo], 'approve')
          const aprobado = !Array.isArray(res) || res.length === 0 || res.some((r) => r.status === '200')
          if (!aprobado) throw new Error('La solicitud no se pudo aprobar')
          await sock.sendMessage(jid, {
            text: `✅ Se alcanzaron *${estado.umbral}* votos "Sí". ${estado.nombre} fue aceptado en el grupo.`,
            mentions: [estado.objetivo]
          })
        } catch (err) {
          console.error('Error al aprobar solicitud tras la encuesta:', err)
          await sock.sendMessage(jid, {
            text: `⚠️ La encuesta alcanzó *${estado.umbral}* votos "Sí", pero no pude aceptar a ${estado.nombre}. ¿Sigo siendo administrador?`,
            mentions: [estado.objetivo]
          }).catch(() => {})
        }
      } else if (estado.tipo === 'acceso') {
        try {
          agregarUsuarioPermitido(jid, estado.objetivo)
          await sock.sendMessage(jid, {
            text: `✅ Se alcanzaron *${estado.umbral}* votos "Sí". ${estado.nombre} ahora puede usar los comandos del bot en este grupo.`,
            mentions: [estado.objetivo]
          })
        } catch (err) {
          console.error('Error al otorgar acceso tras la encuesta:', err)
          await sock.sendMessage(jid, {
            text: `⚠️ La encuesta alcanzó *${estado.umbral}* votos "Sí", pero no pude otorgar el acceso a ${estado.nombre}.`,
            mentions: [estado.objetivo]
          }).catch(() => {})
        }
      } else if (estado.tipo === 'desactivar') {
        try {
          desactivarGrupo(jid, {
            votos: estado.umbral,
            iniciador: estado.iniciador
          })
          await sock.sendMessage(jid, {
            text: `🔌 Se alcanzaron *${estado.umbral}* votos "Sí". El bot quedó *desactivado* en este grupo.\n\n` +
              `_El propietario o un administrador puede reactivarlo con .activargrupo._`
          })
        } catch (err) {
          console.error('Error al desactivar el grupo tras la encuesta:', err)
          await sock.sendMessage(jid, {
            text: `⚠️ La encuesta alcanzó *${estado.umbral}* votos "Sí", pero no pude desactivar el bot.`
          }).catch(() => {})
        }
      } else {
        try {
          await sock.groupParticipantsUpdate(jid, [estado.objetivo], 'remove')
          // Contador oculto: registra la expulsión para el usuario que inició la encuesta.
          registrarKick(jid, estado.iniciador)
          await sock.sendMessage(jid, {
            text: `✅ Se alcanzaron *${estado.umbral}* votos "Sí". ${estado.nombre} fue eliminado del grupo.`,
            mentions: [estado.objetivo]
          })
        } catch (err) {
          console.error('Error al expulsar usuario tras la encuesta:', err)
          await sock.sendMessage(jid, {
            text: `⚠️ La encuesta alcanzó *${estado.umbral}* votos "Sí", pero no pude expulsar a ${estado.nombre}. ¿Sigo siendo administrador?`,
            mentions: [estado.objetivo]
          }).catch(() => {})
        }
      }
    } else {
      await anunciarProgreso(sock, jid, estado, votosSi)
    }
  } catch (err) {
    console.error('No se pudo procesar el voto de la encuesta:', err)
  }

  return true
}
