import config from '../config.js'
import { normalizarJid } from '../utils/acceso.js'
import {
  guardarAjustes,
  obtenerAjustes,
  restablecerAjustes
} from '../utils/ajustes.js'
import {
  MAXIMO_KEYS,
  agregarKey,
  eliminarKeys,
  enmascarar,
  obtenerKeys
} from '../utils/fish-keys.js'
import { limpiarCache as limpiarCacheFish } from '../utils/fishaudio.js'
import {
  MODELOS_VALIDOS,
  guardarModeloFish,
  obtenerModeloFish,
  restablecerModeloFish
} from '../utils/fish-modelo.js'

export const nombre = ['ajustes', 'config']

function textoDe(msg) {
  return msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || msg.message?.documentMessage?.caption
    || ''
}

function soloNumero(jid = '') {
  return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
}

function esPropietario(msg) {
  if (msg.key?.fromMe) return true
  const numero = soloNumero(config.propietario)
  if (!numero) return false
  return soloNumero(msg.key?.participant || msg.key?.remoteJid) === numero
}

function esAdmin(participante) {
  return participante?.admin === 'admin'
    || participante?.admin === 'superadmin'
    || participante?.isAdmin === true
    || participante?.isSuperAdmin === true
}

function identidades(participante = {}) {
  return [participante.id, participante.lid, participante.phoneNumber]
    .map(normalizarJid)
    .filter(Boolean)
}

function buscarParticipante(meta, jids) {
  const objetivo = new Set(jids.map(normalizarJid).filter(Boolean))
  return meta.participants.find((p) => identidades(p).some((id) => objetivo.has(id)))
}

function ayuda(ajustes, alcance, prefijo) {
  const minutos = ajustes.minutos === 0 ? 'sin límite' : `${ajustes.minutos} min`
  return `⚙️ *Ajustes de .kick* — ${alcance}\n\n` +
    `• Votos "Sí" necesarios: *${ajustes.votos}*\n` +
    `• Cierre automático (.kick): *${minutos}*\n` +
    `• Cierre de .autorizar: *${ajustes.accesoMinutos === 0 ? 'sin límite' : ajustes.accesoMinutos + ' min'}*\n` +
    `• Cierre de .revision: *${ajustes.revisionMinutos} min*\n` +
    `• Atajo de comandos: *${ajustes.atajo || '.'}*\n` +
    `• Avisos de progreso: *${ajustes.avisos ? 'Sí' : 'No'}*\n\n` +
    `*Comandos:*\n` +
    `• ${prefijo}ajustes votos <1-100>\n` +
    `• ${prefijo}ajustes minutos <0-1440>\n` +
    `• ${prefijo}ajustes acceso_minutos <0-1440>\n` +
    `• ${prefijo}ajustes revision_minutos <1-15>\n` +
    `• ${prefijo}ajustes atajo <símbolo>\n` +
    `• ${prefijo}ajustes avisos <si|no>\n` +
    `• ${prefijo}ajustes reset\n\n` +
    `_0 minutos = la encuesta no se cierra automáticamente._`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const enGrupo = jid?.endsWith('@g.us')
  const alcance = enGrupo ? 'este grupo' : 'global (todos los grupos)'

  // Permisos: propietario, o administrador del grupo.
  if (!esPropietario(msg)) {
    if (!enGrupo) {
      return sock.sendMessage(jid, {
        text: '❌ Solo el propietario del bot puede cambiar los ajustes globales.'
      }, { quoted: msg })
    }

    let meta
    try {
      meta = await sock.groupMetadata(jid)
    } catch (err) {
      console.error('Error al leer el grupo para ajustes:', err)
      return sock.sendMessage(jid, { text: '❌ No pude leer la información del grupo.' }, { quoted: msg })
    }

    const remitente = buscarParticipante(meta, [
      msg.key.participant,
      msg.key.participantAlt,
      msg.key.remoteJid,
      msg.key.remoteJidAlt
    ])

    if (!esAdmin(remitente)) {
      return sock.sendMessage(jid, {
        text: '❌ Solo el propietario o un administrador del grupo puede cambiar los ajustes.'
      }, { quoted: msg })
    }
  }

  const partes = textoDe(msg).slice(p.length).trim().split(/\s+/)
  const sub = (partes[1] || '').toLowerCase()
  const valor = partes.slice(2).join(' ').trim()
  const opciones = { global: !enGrupo }

  if (!sub || ['ayuda', 'help', 'ver'].includes(sub)) {
    return sock.sendMessage(jid, {
      text: ayuda(obtenerAjustes(jid), alcance, p)
    }, { quoted: msg })
  }

  if (['reset', 'restablecer', 'default', 'defecto'].includes(sub)) {
    const ajustes = restablecerAjustes(jid, opciones)
    config.prefijo = ajustes.atajo || '.'
    return sock.sendMessage(jid, {
      text: `✅ ${enGrupo
        ? 'Ajustes propios de este grupo eliminados; se usarán los globales.'
        : 'Ajustes globales restablecidos a los valores por defecto.'}\n\n` +
        ayuda(ajustes, alcance, config.prefijo)
    }, { quoted: msg })
  }

  if (['atajo', 'prefijo', 'shortcut'].includes(sub)) {
    if (enGrupo) {
      return sock.sendMessage(jid, {
        text: `❌ El atajo de comandos solo se puede cambiar en un chat privado (ajuste global).`
      }, { quoted: msg })
    }

    const nuevo = valor.trim()
    const caracteres = [...nuevo]
    if (!nuevo || caracteres.length < 1 || caracteres.length > 3 || /[\s\w]/u.test(nuevo)) {
      return sock.sendMessage(jid, {
        text: `❌ Indica un símbolo de 1 a 3 caracteres, sin letras ni números.\n` +
          `Ejemplos: *${p}ajustes atajo !*, *${p}ajustes atajo /*, *${p}ajustes atajo #*`
      }, { quoted: msg })
    }

    const ajustes = guardarAjustes(jid, { atajo: nuevo }, { global: true })
    config.prefijo = ajustes.atajo || '.'
    return sock.sendMessage(jid, {
      text: `✅ Atajo de comandos cambiado a *${config.prefijo}* (global).\n` +
        `Ejemplo: *${config.prefijo}help*\n\n` +
        `Para volver al punto: *${config.prefijo}ajustes atajo .*`
    }, { quoted: msg })
  }

  if (['votos', 'voto', 'umbral'].includes(sub)) {
    const numero = /^\d+$/.test(valor) ? Number(valor) : NaN
    if (!Number.isInteger(numero) || numero < 1 || numero > 100) {
      return sock.sendMessage(jid, {
        text: `❌ Indica un número entero entre *1* y *100*.\nEjemplo: *${p}ajustes votos 20*`
      }, { quoted: msg })
    }

    const ajustes = guardarAjustes(jid, { votos: numero }, opciones)
    return sock.sendMessage(jid, {
      text: `✅ Votos "Sí" necesarios: *${ajustes.votos}* (${alcance}).`
    }, { quoted: msg })
  }

  if (['minutos', 'tiempo', 'duracion', 'duración', 'segundos'].includes(sub)) {
    const match = valor.match(/^(\d+(?:\.\d+)?)(s|m|min)?$/i)
    if (!match) {
      return sock.sendMessage(jid, {
        text: `❌ Formato inválido. Usa minutos o segundos.\n` +
          `Ejemplos: *${p}ajustes minutos 30*, *${p}ajustes minutos 15s*, *${p}ajustes minutos 0* (sin límite)`
      }, { quoted: msg })
    }

    let numero = Number(match[1])
    const unidad = (match[2] || 'm').toLowerCase()
    if (unidad === 's') numero = numero / 60

    if (!Number.isFinite(numero) || numero < 0 || numero > 1440) {
      return sock.sendMessage(jid, {
        text: `❌ El tiempo debe estar entre *0* y *1440 minutos* (o *15* y *86400* segundos).\n` +
          `Ejemplo: *${p}ajustes minutos 15s* (mínimo 15 segundos)`
      }, { quoted: msg })
    }

    if (numero > 0 && numero < 0.25) {
      return sock.sendMessage(jid, {
        text: `❌ El mínimo es *15 segundos* (0.25 minutos).\n` +
          `Ejemplo: *${p}ajustes minutos 15s*`
      }, { quoted: msg })
    }

    const ajustes = guardarAjustes(jid, { minutos: numero }, opciones)
    const segundos = Math.round(ajustes.minutos * 60)
    const texto = ajustes.minutos === 0
      ? 'sin límite'
      : (segundos < 60 ? `${segundos} s` : `${ajustes.minutos} min`)
    return sock.sendMessage(jid, {
      text: `✅ Cierre automático: *${texto}* (${alcance}).`
    }, { quoted: msg })
  }

  if (['acceso_minutos', 'acceso_tiempo', 'acceso_duracion'].includes(sub)) {
    const match = valor.match(/^(\d+(?:\.\d+)?)$/)
    if (!match) {
      return sock.sendMessage(jid, {
        text: `❌ Indica un número entero entre *0* y *1440* minutos.\nEjemplo: *${p}ajustes acceso_minutos 30* (0 = sin límite)`
      }, { quoted: msg })
    }
    const numero = Number(match[1])
    if (!Number.isInteger(numero) || numero < 0 || numero > 1440) {
      return sock.sendMessage(jid, {
        text: `❌ Indica un número entero entre *0* y *1440* minutos.\nEjemplo: *${p}ajustes acceso_minutos 30*`
      }, { quoted: msg })
    }
    const ajustes = guardarAjustes(jid, { accesoMinutos: numero }, opciones)
    const texto = ajustes.accesoMinutos === 0 ? 'sin límite' : `${ajustes.accesoMinutos} min`
    return sock.sendMessage(jid, {
      text: `✅ Cierre de .autorizar: *${texto}* (${alcance}).`
    }, { quoted: msg })
  }

  if (['revision_minutos', 'revision_tiempo', 'revision_duracion'].includes(sub)) {
    if (!/^\d+$/.test(valor)) {
      return sock.sendMessage(jid, {
        text: `❌ Indica un número entero entre *1* y *15* minutos.\nEjemplo: *${p}ajustes revision_minutos 5*`
      }, { quoted: msg })
    }
    const numero = Number(valor)
    if (!Number.isInteger(numero) || numero < 1 || numero > 15) {
      return sock.sendMessage(jid, {
        text: `❌ El tiempo de .revision debe estar entre *1* y *15* minutos.\nEjemplo: *${p}ajustes revision_minutos 5*`
      }, { quoted: msg })
    }
    const ajustes = guardarAjustes(jid, { revisionMinutos: numero }, opciones)
    return sock.sendMessage(jid, {
      text: `✅ Cierre de .revision: *${ajustes.revisionMinutos} min* (${alcance}).`
    }, { quoted: msg })
  }

  if (['avisos', 'aviso', 'progreso'].includes(sub)) {
    const normalizado = valor.toLowerCase()
    const activar = ['si', 'sí', 'on', 'true', '1', 'activar', 'activado'].includes(normalizado)
    const desactivar = ['no', 'off', 'false', '0', 'desactivar', 'desactivado'].includes(normalizado)

    if (!activar && !desactivar) {
      return sock.sendMessage(jid, {
        text: `❌ Indica *si* o *no*.\nEjemplo: *${p}ajustes avisos si*`
      }, { quoted: msg })
    }

    const ajustes = guardarAjustes(jid, { avisos: activar }, opciones)
    return sock.sendMessage(jid, {
      text: `✅ Avisos de progreso: *${ajustes.avisos ? 'Sí' : 'No'}* (${alcance}).`
    }, { quoted: msg })
  }

  if (['fish_key', 'fishkey', 'fish'].includes(sub)) {
    const accion = valor.toLowerCase()

    if (!valor || ['list', 'lista', 'ver'].includes(accion)) {
      const keys = obtenerKeys()
      if (!keys.length) {
        return sock.sendMessage(jid, {
          text: `🐟 No hay API keys de Fish Audio guardadas (máximo ${MAXIMO_KEYS}).\n` +
            `Agrégala con: *${p}ajustes fish_key <tu_key>*`
        }, { quoted: msg })
      }
      const lista = keys.map((k, i) => `${i + 1}. ${enmascarar(k)}`).join('\n')
      return sock.sendMessage(jid, {
        text: `🐟 *API keys de Fish Audio* (${keys.length}/${MAXIMO_KEYS}):\n${lista}\n\n` +
          `Agregar: *${p}ajustes fish_key <key>*\n` +
          `Borrar todas: *${p}ajustes fish_key reset*`
      }, { quoted: msg })
    }

    if (['reset', 'clear', 'borrar', 'limpiar'].includes(accion)) {
      eliminarKeys()
      limpiarCacheFish()
      return sock.sendMessage(jid, {
        text: `✅ Se borraron todas las API keys de Fish Audio.`
      }, { quoted: msg })
    }

    const resultado = agregarKey(valor)
    if (!resultado.ok) {
      if (resultado.motivo === 'lleno') {
        return sock.sendMessage(jid, {
          text: `❌ Ya tienes ${MAXIMO_KEYS} API keys (máximo). Borra alguna con *${p}ajustes fish_key reset* primero.`
        }, { quoted: msg })
      }
      return sock.sendMessage(jid, {
        text: `❌ No se pudo guardar la key.`
      }, { quoted: msg })
    }

    limpiarCacheFish()
    const mensaje = resultado.duplicada
      ? `ℹ️ Esa key ya estaba guardada.`
      : `✅ API key de Fish Audio guardada (${resultado.total}/${MAXIMO_KEYS}).`
    return sock.sendMessage(jid, { text: mensaje }, { quoted: msg })
  }

  if (['fish_modelo', 'fish_model', 'fishmodel', 'modelo_fish'].includes(sub)) {
    const accion = valor.toLowerCase()

    if (!valor || ['ver', 'actual'].includes(accion)) {
      const actual = obtenerModeloFish() || 's2.1-pro (por defecto)'
      return sock.sendMessage(jid, {
        text: `🐟 *Modelo de Fish Audio actual:* *${actual}*\n\n` +
          `Modelos válidos: ${MODELOS_VALIDOS.join(', ')}\n` +
          `Cambiar: *${p}ajustes fish_modelo <modelo>*\n` +
          `Restablecer: *${p}ajustes fish_modelo reset*`
      }, { quoted: msg })
    }

    if (['reset', 'default', 'defecto'].includes(accion)) {
      restablecerModeloFish()
      limpiarCacheFish()
      return sock.sendMessage(jid, {
        text: `✅ Modelo de Fish Audio restablecido al por defecto (s2.1-pro).`
      }, { quoted: msg })
    }

    if (!MODELOS_VALIDOS.includes(valor)) {
      return sock.sendMessage(jid, {
        text: `❌ Modelo no válido. Opciones: ${MODELOS_VALIDOS.join(', ')}`
      }, { quoted: msg })
    }

    guardarModeloFish(valor)
    limpiarCacheFish()
    return sock.sendMessage(jid, {
      text: `✅ Modelo de Fish Audio cambiado a *${valor}*.`
    }, { quoted: msg })
  }

  return sock.sendMessage(jid, {
    text: `❌ Opción desconocida: *${sub}*\n\n` +
      ayuda(obtenerAjustes(jid), alcance, p)
  }, { quoted: msg })
}
