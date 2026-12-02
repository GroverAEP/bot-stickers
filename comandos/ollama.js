// .ollama — Controla el servidor local de Ollama y sus modelos.
//
// Ollama corre como servidor aparte (`ollama serve`). Estos comandos permiten
// iniciarlo/detenerlo, instalar modelos pequeños para Termux, elegir el modelo
// activo y probarlo sin editar config.js.
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import {
  MODELOS_RECOMENDADOS,
  URL_POR_DEFECTO,
  detenerServidor,
  eliminarModelo,
  esServidorLocal,
  estadoServidor,
  generarTexto,
  guardarModeloOllama,
  guardarUrlOllama,
  iniciarServidor,
  instalarModelo,
  leerLogOllama,
  obtenerConfigOllama,
  obtenerModeloOllama,
  obtenerUrlOllama,
  restablecerModeloOllama,
  restablecerUrlOllama,
  resumenModelo
} from '../utils/ollama.js'

export const nombre = ['ollama', 'llm', 'modelo']

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || ''
}

function argumentos(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  return sinPrefijo.split(/\s+/).filter(Boolean)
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

function ayuda(p) {
  return `🧠 *${p}ollama* — Modelo local de IA\n\n` +
    `*Servidor:*\n` +
    `• *${p}ollama estado* — Estado del servidor y del modelo activo.\n` +
    `• *${p}ollama iniciar* — Ejecuta \`ollama serve\` en segundo plano.\n` +
    `• *${p}ollama detener* — Detiene el servidor local.\n` +
    `• *${p}ollama reiniciar* — Reinicia el servidor.\n` +
    `• *${p}ollama servidor <url>* — Usa un servidor remoto (ej. tu PC).\n` +
    `• *${p}ollama servidor reset* — Vuelve a 127.0.0.1:11434.\n\n` +
    `*Modelos:*\n` +
    `• *${p}ollama modelos* — Lista los modelos instalados.\n` +
    `• *${p}ollama instalar <modelo>* — Descarga un modelo (ej. qwen2.5:0.5b).\n` +
    `• *${p}ollama usar <modelo>* — Selecciona el modelo activo.\n` +
    `• *${p}ollama borrar <modelo>* — Elimina un modelo descargado.\n` +
    `• *${p}ollama recomendar* — Modelos recomendados para Termux.\n` +
    `• *${p}ollama probar <texto>* — Prueba el modelo activo.\n` +
    `• *${p}ollama logs* — Últimas líneas del servidor.\n\n` +
    `_Para conversar usa *${p}chat <texto>*._\n` +
    `_Consumo y prompt: *${p}ajustes ia*._\n` +
    `_En Termux: pkg install ollama && ${p}ollama iniciar_`
}

function estadoTexto(estado) {
  const cfg = obtenerConfigOllama()
  const servidor = estado.disponible
    ? `🟢 En línea — ${estado.url}`
    : `🔴 Sin conexión — ${estado.url}`
  const modelos = estado.disponible
    ? `${estado.modelos.length} instalado(s)`
    : '—'
  const activo = estado.modeloInstalado
    ? `✅ ${estado.modelo}`
    : `⚠️ ${estado.modelo} (no instalado)`

  const lineas = [
    '🧠 *Estado de Ollama*',
    '',
    `• *Servidor:* ${servidor}`,
    `• *Modelo activo:* ${activo}`,
    `• *Modelos instalados:* ${modelos}`,
    `• *Recursos:* contexto ${cfg.numCtx} · hilos ${cfg.numThread} · keep_alive ${cfg.keepAlive}`,
    `• *Respuestas:* máximo ${cfg.maxPalabras} palabras`
  ]

  if (estado.disponible && estado.modelos.length) {
    lineas.push('', '📦 *Disponibles:*')
    for (const modelo of estado.modelos.slice(0, 12)) {
      lineas.push(`• ${resumenModelo(modelo)}`)
    }
    if (estado.modelos.length > 12) {
      lineas.push(`_…y ${estado.modelos.length - 12} más._`)
    }
  }

  if (!estado.disponible) {
    lineas.push(
      '',
      `⚠️ ${estado.error || 'El servidor no responde.'}`,
      '',
      `• Inicia el servidor: *${config.prefijo}ollama iniciar*`,
      `• Si no está instalado: \`pkg install ollama\``,
      `• Si el modelo no está: *${config.prefijo}ollama instalar ${cfg.modelo}*`
    )
  } else if (!estado.modeloInstalado) {
    lineas.push(
      '',
      `⚠️ El modelo activo no está descargado.`,
      `• *${config.prefijo}ollama instalar ${cfg.modelo}*`,
      `• O elige otro: *${config.prefijo}ollama usar <modelo>*`
    )
  }

  return lineas.join('\n')
}

function modelosTexto(estado) {
  if (!estado.disponible) {
    return `🔴 Ollama no responde en ${estado.url}.\n\n` +
      `• Inícialo con *${config.prefijo}ollama iniciar*.\n` +
      `• En Termux: \`pkg install ollama\``
  }
  if (!estado.modelos.length) {
    return `📭 No hay modelos instalados.\n\n` +
      `• *${config.prefijo}ollama recomendar* para ver opciones para Termux.\n` +
      `• *${config.prefijo}ollama instalar qwen2.5:0.5b* para empezar.`
  }

  const lineas = ['📦 *Modelos instalados en Ollama*', '']
  for (const modelo of estado.modelos) {
    const activo = modelo.nombre === estado.modelo ? ' ← activo' : ''
    lineas.push(`• ${resumenModelo(modelo)}${activo}`)
  }
  lineas.push('', `_Modelo activo: ${estado.modelo}_`)
  return lineas.join('\n')
}

function recomendadosTexto(p) {
  const lineas = [
    '📋 *Modelos recomendados para Termux*',
    '',
    ...MODELOS_RECOMENDADOS.map((m) =>
      `• *${m.nombre}* — ${m.tamano} · RAM: ${m.ram}\n  ${m.nota}`
    ),
    '',
    `_Instala con *${p}ollama instalar <modelo>*._`,
    `_Empieza por *qwen2.5:0.5b* si tu teléfono tiene 2-3 GB de RAM libre._`
  ]
  return lineas.join('\n')
}

function progresoPull(info) {
  const estado = String(info.status || 'Descargando').replace(/^pulling /, '')
  if (info.total > 0 && info.porcentaje != null) {
    const completado = (info.completado / 1024 ** 2).toFixed(0)
    const total = (info.total / 1024 ** 2).toFixed(0)
    return `⏳ ${estado}: *${info.porcentaje}%* (${completado}/${total} MB)`
  }
  return `⏳ ${estado}...`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const args = argumentos(msg, p)
  const sub = (args[1] || '').toLowerCase()
  const resto = args.slice(2).join(' ').trim()

  let estadoMensaje = null
  const progreso = async (texto) => {
    if (!estadoMensaje) estadoMensaje = await crearEstado(sock, jid, texto, msg)
    else await estadoMensaje.editar(texto)
  }

  if (!sub || ['ayuda', 'help', 'menu', 'menú'].includes(sub)) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  const soloLectura = ['estado', 'status', 'info', 'modelos', 'lista', 'list', 'recomendar', 'recomendados', 'recomendaciones', 'logs', 'log']
  if (!soloLectura.includes(sub) && !esPropietario(msg)) {
    return sock.sendMessage(jid, {
      text: '❌ Solo el propietario del bot puede administrar el servidor de Ollama.'
    }, { quoted: msg })
  }

  try {
    if (['estado', 'status', 'info'].includes(sub)) {
      const estado = await estadoServidor()
      return sock.sendMessage(jid, { text: estadoTexto(estado) }, { quoted: msg })
    }

    if (['modelos', 'lista', 'list'].includes(sub)) {
      const estado = await estadoServidor()
      return sock.sendMessage(jid, { text: modelosTexto(estado) }, { quoted: msg })
    }

    if (['recomendar', 'recomendados', 'recomendaciones'].includes(sub)) {
      return sock.sendMessage(jid, { text: recomendadosTexto(p) }, { quoted: msg })
    }

    if (['logs', 'log'].includes(sub)) {
      const logs = leerLogOllama(25)
      return sock.sendMessage(jid, {
        text: logs
          ? `📜 *Últimas líneas de Ollama*\n\n\`\`\`\n${logs.slice(-3500)}\n\`\`\``
          : '📭 Todavía no hay logs del servidor. Inícialo con *' + p + 'ollama iniciar*.'
      }, { quoted: msg })
    }

    if (['iniciar', 'start', 'levantar'].includes(sub)) {
      await progreso('⏳ Iniciando servidor de Ollama...')
      const resultado = await iniciarServidor()
      return progreso(resultado.yaEstaba
        ? `✅ Ollama ya estaba en línea en ${resultado.url}.`
        : `✅ Ollama iniciado en ${resultado.url} (PID ${resultado.pid}).`)
    }

    if (['detener', 'stop', 'parar'].includes(sub)) {
      await progreso('⏳ Deteniendo servidor de Ollama...')
      const resultado = await detenerServidor()
      return progreso(resultado.detenido
        ? '✅ Servidor de Ollama detenido.'
        : '⚠️ No pude confirmar que Ollama se haya detenido.')
    }

    if (['reiniciar', 'restart'].includes(sub)) {
      await progreso('⏳ Reiniciando servidor de Ollama...')
      await detenerServidor()
      const resultado = await iniciarServidor()
      return progreso(`✅ Ollama reiniciado en ${resultado.url}.`)
    }

    if (['servidor', 'url', 'host'].includes(sub)) {
      if (!resto || ['reset', 'restablecer', 'default'].includes(resto.toLowerCase())) {
        if (resto) {
          restablecerUrlOllama()
          return sock.sendMessage(jid, {
            text: `✅ Servidor restablecido a *${URL_POR_DEFECTO}*.`
          }, { quoted: msg })
        }
        const cfg = obtenerConfigOllama()
        return sock.sendMessage(jid, {
          text: `🌐 *Servidor de Ollama actual*\n\n${cfg.url}\n` +
            (obtenerUrlOllama() ? '_Configurado con .ollama servidor_' : '_Valor de config.js_') +
            `\n\n_Cambia con *${p}ollama servidor <url>*. Ej: http://192.168.1.50:11434_`
        }, { quoted: msg })
      }

      const url = resto.split(/\s+/)[0]
      if (!guardarUrlOllama(url)) {
        return sock.sendMessage(jid, {
          text: '❌ URL inválida. Usa algo como http://127.0.0.1:11434 o http://192.168.1.50:11434'
        }, { quoted: msg })
      }
      const estado = await estadoServidor()
      return sock.sendMessage(jid, {
        text: (estado.disponible
          ? `✅ Servidor guardado y en línea: *${estado.url}*`
          : `⚠️ Servidor guardado en *${url}*, pero no responde.\n_Verifica que Ollama esté corriendo allí con OLLAMA_HOST=0.0.0.0:11434._`)
      }, { quoted: msg })
    }

    if (['usar', 'set', 'seleccionar', 'activar'].includes(sub)) {
      if (!resto) {
        return sock.sendMessage(jid, {
          text: `📌 Modelo activo: *${obtenerConfigOllama().modelo}*\n\n` +
            `_Cámbialo con *${p}ollama usar <modelo>*._`
        }, { quoted: msg })
      }
      const modelo = resto.split(/\s+/)[0]
      if (!guardarModeloOllama(modelo)) {
        return sock.sendMessage(jid, { text: '❌ Nombre de modelo inválido.' }, { quoted: msg })
      }
      const estado = await estadoServidor()
      return sock.sendMessage(jid, {
        text: estado.modeloInstalado
          ? `✅ Modelo activo: *${modelo}*`
          : `⚠️ Guardé *${modelo}* como modelo activo, pero todavía no está instalado.\n` +
            `_Instálalo con *${p}ollama instalar ${modelo}*._`
      }, { quoted: msg })
    }

    if (['instalar', 'pull', 'descargar'].includes(sub)) {
      if (!resto) {
        return sock.sendMessage(jid, {
          text: `📦 Indica el modelo a instalar.\n\nEj: *${p}ollama instalar qwen2.5:0.5b*\n` +
            `_Consulta *${p}ollama recomendar* para ver opciones para Termux._`
        }, { quoted: msg })
      }
      const modelo = resto.split(/\s+/)[0]

      let servidor = await estadoServidor({ timeoutMs: 1500 })
      if (!servidor.disponible) {
        await progreso('⏳ Ollama no responde. Iniciando servidor...')
        servidor = await iniciarServidor()
      }

      await progreso(`⏳ Descargando *${modelo}*...`)
      let ultimo = ''
      let ultimoCambio = Date.now()

      const estado = await instalarModelo(modelo, (info) => {
        const texto = progresoPull(info)
        const ahora = Date.now()
        // Evita editar el mensaje en cada línea del stream.
        if (texto !== ultimo && ahora - ultimoCambio > 1200) {
          ultimo = texto
          ultimoCambio = ahora
          progreso(texto).catch(() => {})
        }
      })

      guardarModeloOllama(modelo)
      return progreso(`✅ Modelo *${modelo}* instalado y seleccionado.\n` +
        `_Modelos disponibles: ${estado.modelos.length}._`)
    }

    if (['borrar', 'eliminar', 'rm', 'remove'].includes(sub)) {
      if (!resto) {
        return sock.sendMessage(jid, {
          text: `🗑️ Indica el modelo a borrar. Ej: *${p}ollama borrar qwen2.5:0.5b*`
        }, { quoted: msg })
      }
      const modelo = resto.split(/\s+/)[0]
      await progreso(`⏳ Borrando modelo *${modelo}*...`)
      const estado = await eliminarModelo(modelo)

      if (obtenerConfigOllama().modelo === modelo) {
        restablecerModeloOllama()
      }

      return progreso(`✅ Modelo *${modelo}* eliminado.\n` +
        `_Quedan ${estado.modelos.length} modelo(s)._`)
    }

    if (['probar', 'test', 'preguntar'].includes(sub)) {
      if (!resto) {
        return sock.sendMessage(jid, {
          text: `🧪 Escribe una prueba. Ej: *${p}ollama probar ¿Qué es Termux?*`
        }, { quoted: msg })
      }

      const estado = await estadoServidor()
      if (!estado.disponible) {
        return sock.sendMessage(jid, {
          text: `🔴 Ollama no responde. Usa *${p}ollama iniciar* o configura un servidor remoto.`
        }, { quoted: msg })
      }
      if (!estado.modeloInstalado) {
        return sock.sendMessage(jid, {
          text: `⚠️ El modelo *${estado.modelo}* no está instalado.\n` +
            `Usa *${p}ollama instalar ${estado.modelo}* o elige otro con *${p}ollama usar <modelo>*.`
        }, { quoted: msg })
      }

      await progreso(`⏳ Probando *${estado.modelo}*...`)
      const salida = await generarTexto([
        { role: 'user', content: resto }
      ])

      return progreso(`🧪 *${salida.modelo}*\n\n${salida.texto || '(sin respuesta)'}`)
    }

    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  } catch (err) {
    console.error('Error en comando ollama:', err)
    return progreso(`❌ ${err?.message || 'Ocurrió un error al usar Ollama.'}`)
  }
}
