// .gflow — Administra Google Flow (gflow-cli): cuentas, créditos e instalación.
import config from '../config.js'
import { crearEstado } from '../utils/estado.js'
import { guardarAjustes } from '../utils/ajustes.js'
import {
  ajustesGflow,
  consultarCreditos,
  estadoGflow,
  formatearCreditos,
  formatearCuentas,
  formatearEstadoGflow,
  instalarGflow,
  listarCuentas,
  renovarSesion,
  usarCuenta
} from '../utils/gflow.js'

export const nombre = ['gflow', 'flow', 'creditos', 'credits']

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

function ayuda(p) {
  return `🎨 *Google Flow (gflow-cli)*\n\n` +
    `*Cuentas y créditos:*\n` +
    `• ${p}gflow credits — ver créditos de todas las cuentas\n` +
    `• ${p}gflow cuentas — listar cuentas guardadas\n` +
    `• ${p}gflow cuenta <nombre> — elegir cuenta del bot\n` +
    `• ${p}gflow renovar — renovar sesiones\n` +
    `• ${p}gflow estado — ver instalación y configuración\n\n` +
    `*Instalación (Termux):*\n` +
    `• ${p}gflow instalar\n` +
    `  Ejecuta uv tool install gflow-cli y\n` +
    `  uv tool run --from gflow-cli playwright install chromium\n\n` +
    `*Generar y editar:*\n` +
    `• ${p}img <texto> — generar imagen\n` +
    `• ${p}editar <texto> — editar una imagen citada\n` +
    `• ${p}aivideo <texto> — video corto (máx. 5 créditos)\n\n` +
    `_También disponible en ${p}ajustes gflow._`
}

function textoEstado(datos) {
  return formatearEstadoGflow(datos)
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  if (!esPropietario(msg)) {
    return sock.sendMessage(jid, {
      text: '❌ Solo el propietario puede administrar Google Flow.'
    }, { quoted: msg })
  }

  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(p) ? texto.slice(p.length).trim() : texto
  const partes = sinPrefijo.split(/\s+/).filter(Boolean)
  const usado = (partes[0] || '').toLowerCase()
  const atajoCreditos = ['creditos', 'credits'].includes(usado)
  const sub = atajoCreditos ? 'creditos' : (partes[1] || '').toLowerCase()
  const valor = atajoCreditos ? partes.slice(1).join(' ').trim() : partes.slice(2).join(' ').trim()
  const cfg = ajustesGflow()

  if (!sub || ['ayuda', 'help'].includes(sub)) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  if (['creditos', 'credits', 'saldo', 'balance'].includes(sub)) {
    const estado = await crearEstado(sock, jid, '💳 Consultando créditos de Google Flow...', msg)
    const refrescar = ['refresh', 'refrescar'].includes(valor.toLowerCase())
    const resultado = await consultarCreditos({
      cuenta: refrescar ? cfg.cuenta : (valor || cfg.cuenta),
      refrescar
    })
    return estado.editar(formatearCreditos(resultado))
  }

  if (['cuentas', 'lista', 'list', 'perfiles'].includes(sub)) {
    const resultado = await listarCuentas()
    return sock.sendMessage(jid, { text: formatearCuentas(resultado) }, { quoted: msg })
  }

  if (['cuenta', 'usar', 'use', 'perfil'].includes(sub)) {
    if (!valor) {
      const resultado = await listarCuentas()
      return sock.sendMessage(jid, {
        text: `${formatearCuentas(resultado)}\n\n` +
          `*Cuenta actual del bot:* ${cfg.cuenta || 'la predeterminada de gflow'}\n` +
          `Elige una con *${p}gflow cuenta <nombre>*.`
      }, { quoted: msg })
    }

    if (['auto', 'default', 'predeterminada', 'ninguna'].includes(valor.toLowerCase())) {
      guardarAjustes(jid, { gflowCuenta: '' }, { global: true })
      return sock.sendMessage(jid, {
        text: '✅ El bot usará la cuenta predeterminada de gflow.'
      }, { quoted: msg })
    }

    const lista = await listarCuentas()
    if (!lista.ok) {
      return sock.sendMessage(jid, { text: formatearCuentas(lista) }, { quoted: msg })
    }

    const cuenta = lista.cuentas.find((c) => c.nombre.toLowerCase() === valor.toLowerCase())
    if (!cuenta) {
      return sock.sendMessage(jid, {
        text: `❌ No existe la cuenta *${valor}*.\n\n${formatearCuentas(lista)}`
      }, { quoted: msg })
    }

    const cambio = await usarCuenta(cuenta.nombre)
    if (!cambio.ok) {
      return sock.sendMessage(jid, {
        text: `❌ No pude activar la cuenta *${cuenta.nombre}*.\n${cambio.error || ''}`.trim()
      }, { quoted: msg })
    }

    guardarAjustes(jid, { gflowCuenta: cuenta.nombre }, { global: true })
    return sock.sendMessage(jid, {
      text: `✅ Cuenta de Flow activa: *${cuenta.nombre}*` +
        (cuenta.email ? ` (${cuenta.email})` : '')
    }, { quoted: msg })
  }

  if (['estado', 'status', 'ver'].includes(sub)) {
    const datos = await estadoGflow()
    return sock.sendMessage(jid, { text: textoEstado(datos) }, { quoted: msg })
  }

  if (['instalar', 'install', 'setup'].includes(sub)) {
    const estado = await crearEstado(
      sock, jid,
      '⬇️ Instalando gflow-cli y Chromium...\n\n_Puede tardar varios minutos._',
      msg
    )
    const resultado = await instalarGflow()
    const lineas = resultado.pasos.map((paso) =>
      `${paso.ok ? '✅' : '❌'} ${paso.nombre}${paso.detalle ? `\n${paso.detalle}` : ''}`
    )
    return estado.editar(
      `${resultado.ok ? '✅ Instalación completada' : '⚠️ Instalación con errores'}\n\n` +
      `${lineas.join('\n')}\n\n` +
      (resultado.estado.instalado
        ? `gflow: ${resultado.estado.version || 'instalado'}`
        : 'Ejecuta de nuevo el comando o revisa Termux.')
    )
  }

  if (['renovar', 'renew', 'refrescar'].includes(sub)) {
    const estado = await crearEstado(sock, jid, '🔄 Renovando sesiones de Google Flow...', msg)
    const todas = ['todas', 'all', '--all'].includes(valor.toLowerCase())
    const resultado = await renovarSesion({
      cuenta: todas ? '' : (valor || cfg.cuenta),
      todas
    })
    return estado.editar(
      `${resultado.ok ? '✅ Sesiones renovadas' : '⚠️ No se pudieron renovar todas'}\n\n` +
      `${resultado.salida || resultado.error || ''}`.trim()
    )
  }

  return sock.sendMessage(jid, {
    text: `❌ Opción desconocida: *${sub}*\n\n${ayuda(p)}`
  }, { quoted: msg })
}
