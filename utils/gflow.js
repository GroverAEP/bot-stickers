// Integración con gflow-cli (Google Flow) para generar y editar imágenes.
//
// gflow-cli es una herramienta NO oficial que automatiza Google Flow. Requiere
// una sesión de Google guardada por perfil:
//   uv tool install gflow-cli
//   uv tool run --from gflow-cli playwright install chromium
//   gflow auth login --profile <nombre> --browser chrome
//
// Las cuentas se eligen desde `.ajustes gflow` o con `--cuenta` en el comando.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { obtenerAjustes } from './ajustes.js'

export const MODELOS = [
  'nano2', 'nano21', 'nano2.1', 'nano-2.1',
  'nano-pro', 'nano2-lite', 'image4', 'imagen4'
]

export const ASPECTOS = ['1:1', '16:9', '9:16', '4:3', '3:4']

// Video con Google Flow: configuración más económica verificada.
// omni-1.2-flash · 4 s · 360p cuesta ~4 créditos; se limita a 5 por seguridad.
export const VIDEO_MODELO = 'omni-1.2-flash'
export const VIDEO_DURACION = 4
export const VIDEO_RESOLUCION = '360p'
export const VIDEO_CREDITOS_MAX = 5
export const VIDEO_ASPECTOS = ['9:16', '16:9']

const ANSI = /\x1b\[[0-9;]*m/g

function limpiarSalida(texto = '') {
  return String(texto).replace(ANSI, '').trim()
}

function resumen(resultado) {
  const salida = limpiarSalida(resultado?.stderr) || limpiarSalida(resultado?.stdout)
  if (!salida) return 'gflow no devolvió detalles del error.'
  // gflow imprime eventos JSON; para el mensaje genérico preferimos el texto
  // legible y, si no hay, conservamos las últimas líneas.
  const visible = salida
    .split('\n')
    .filter((linea) => !linea.trim().startsWith('{'))
    .join('\n')
    .trim()
  if (visible) return visible.split('\n').slice(-8).join('\n').slice(0, 1200)
  return salida.split('\n').slice(-8).join('\n').slice(0, 1200)
}

/** Extrae los eventos JSON que gflow escribe en stdout/stderr. */
function eventosJson(texto = '') {
  const limpio = limpiarSalida(texto)
  const eventos = []

  for (const linea of limpio.split('\n')) {
    const t = linea.trim()
    if (!t.startsWith('{') || !t.endsWith('}')) continue
    try { eventos.push(JSON.parse(t)) } catch {}
  }

  if (!eventos.length) {
    try {
      const datos = JSON.parse(limpio)
      if (Array.isArray(datos)) eventos.push(...datos)
      else if (datos && typeof datos === 'object') eventos.push(datos)
    } catch {}
  }

  return eventos
}

/**
 * Traduce los errores JSON de gflow a un mensaje claro para WhatsApp.
 * En especial ContentPolicyError, que es el rechazo por políticas de Google.
 */
export function describirErrorGflow(resultado, prefijo = '.') {
  const salida = `${resultado?.stderr || ''}\n${resultado?.stdout || ''}`
  const eventos = eventosJson(salida)
  const errorEvento = [...eventos]
    .reverse()
    .find((e) => e?.problem || e?.error_class || e?.level === 'error')

  const problema = errorEvento?.problem || {}
  const clase = String(errorEvento?.error_class || problema.error_class || '')
  const tipo = String(problema.type || '')
  const detalle = String(problema.detail || errorEvento?.detail || '')
  const cobro = String(problema.charged || '')
  const id = errorEvento?.correlation_id
  const texto = `${clase} ${tipo} ${detalle}`

  if (/ContentPolicy|content-policy|UNSAFE_GENERATION/i.test(texto)) {
    return `🚫 *Google Flow rechazó el prompt por políticas de contenido.*\n\n` +
      (detalle ? `Detalle: _${detalle}_\n\n` : '') +
      `Prueba con:\n` +
      `• Un prompt más corto y directo.\n` +
      `• Describir una sola persona o escena.\n` +
      `• Evitar contenido sensible, violento o ambiguo.\n` +
      `\n${cobro === 'yes'
        ? '_Se descontó un crédito._'
        : cobro === 'maybe'
          ? '_Puede que se haya descontado un crédito._'
          : '_No se generó ningún resultado._'}` +
      (id ? `\n\nID: ${id}` : '')
  }

  if (/CreditCapExceeded|credit.?cap|exceeds.*(cap|max)|supera.*crédito|límite.*crédito/i.test(texto)) {
    return `💳 *Google Flow rechazó la operación por el límite de créditos.*\n\n` +
      `Este comando permite como máximo *${VIDEO_CREDITOS_MAX} créditos*. ` +
      `Flow indicó que el costo superaba ese límite, así que no se generó nada.\n\n` +
      `Prueba de nuevo más tarde o usa otra cuenta con más créditos.` +
      (id ? `\n\nID: ${id}` : '')
  }

  if (/auth|session|login|token|cookie|unauthor|sign.?in|401|403/i.test(texto)) {
    return `🔐 *Google Flow rechazó la sesión de la cuenta.*\n\n` +
      `Prueba a renovarla:\n` +
      `• *${prefijo}gflow renovar*\n` +
      `• *${prefijo}gflow cuentas* para revisar la sesión\n` +
      `• *${prefijo}ajustes gflow cuenta <nombre>* para cambiar de cuenta\n\n` +
      `_Si la sesión fue revocada, vuelve a iniciar sesión en Termux con:_\n` +
      `\`gflow auth login --profile <nombre> --browser chrome\`` +
      (id ? `\n\nID: ${id}` : '')
  }

  if (/Tiempo de espera agotado|timeout/i.test(salida)) {
    return `⏱️ *Google Flow tardó demasiado en responder.*\n\n` +
      `• Inténtalo de nuevo.\n` +
      `• Si se repite, sube el límite con *${prefijo}ajustes gflow espera 600*.`
  }

  if (/not installed|No se encontró el ejecutable/i.test(salida)) {
    return `⚙️ *gflow no está instalado.*\n\n` +
      `Instálalo con *${prefijo}ajustes gflow instalar* o desde Termux:\n` +
      `\`uv tool install gflow-cli\`\n` +
      `\`uv tool run --from gflow-cli playwright install chromium\``
  }

  return `❌ *Google Flow devolvió un error.*\n\n${resumen(resultado)}`
}

function extraerJson(texto = '') {
  const limpio = limpiarSalida(texto)
  const inicio = limpio.search(/[\[{]/)
  if (inicio === -1) throw new Error('La salida de gflow no contiene JSON.')
  return JSON.parse(limpio.slice(inicio))
}

function ejecutarBin(bin, args, { timeoutMs = 180000, env = {} } = {}) {
  return new Promise((resolve) => {
    let hijo
    try {
      hijo = spawn(bin, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        // Evita que la comprobación de actualizaciones de gflow bloquee o
        // ensucie la salida en cada comando.
        env: { GFLOW_CLI_UPDATE_CHECK: '0', ...process.env, ...env }
      })
    } catch (err) {
      resolve({ ok: false, code: null, stdout: '', stderr: err.message })
      return
    }

    let stdout = ''
    let stderr = ''
    let finalizado = false

    const terminar = (resultado) => {
      if (finalizado) return
      finalizado = true
      clearTimeout(temporizador)
      resolve(resultado)
    }

    const temporizador = setTimeout(() => {
      try { hijo.kill('SIGKILL') } catch {}
      terminar({
        ok: false,
        code: null,
        stdout,
        stderr: `${stderr}\nTiempo de espera agotado (${Math.round(timeoutMs / 1000)} s).`
      })
    }, timeoutMs)

    hijo.stdout?.on('data', (d) => { stdout += d.toString() })
    hijo.stderr?.on('data', (d) => { stderr += d.toString() })

    hijo.on('error', (err) => {
      terminar({
        ok: false,
        code: null,
        stdout,
        stderr: err?.code === 'ENOENT'
          ? `No se encontró el ejecutable "${bin}". Instálalo desde Termux.`
          : err.message
      })
    })

    hijo.on('close', (code) => {
      terminar({ ok: code === 0, code, stdout, stderr })
    })
  })
}

export function gflow(args, opciones) {
  return ejecutarBin('gflow', args, opciones)
}

/** Configuración efectiva de gflow guardada en `.ajustes`. */
export function ajustesGflow() {
  const a = obtenerAjustes('')
  const cantidad = Number(a.gflowCantidad)
  const espera = Number(a.gflowEspera)
  return {
    cuenta: String(a.gflowCuenta || '').trim(),
    aspecto: ASPECTOS.includes(a.gflowAspecto) ? a.gflowAspecto : '1:1',
    modelo: MODELOS.includes(a.gflowModelo) ? a.gflowModelo : 'nano2',
    cantidad: Number.isInteger(cantidad) ? Math.min(4, Math.max(1, cantidad)) : 1,
    esperaSegundos: Number.isFinite(espera) ? Math.min(900, Math.max(60, espera)) : 300
  }
}

/** ¿gflow está instalado y responde? */
export async function estadoInstalacion() {
  const r = await gflow(['--version'], { timeoutMs: 20000 })
  if (!r.ok) return { instalado: false, version: null, error: resumen(r) }
  const version = limpiarSalida(r.stdout).split('\n').pop() || ''
  return { instalado: true, version, error: null }
}

let cacheGflowDisponible = null

/** Comprobación rápida y cacheada para decidir si usar gflow o el respaldo HTTP. */
export async function gflowDisponible() {
  if (cacheGflowDisponible !== null) return cacheGflowDisponible
  const estado = await estadoInstalacion()
  cacheGflowDisponible = estado.instalado
  return cacheGflowDisponible
}

/** Olvida el resultado cacheado (tras instalar gflow desde el bot). */
export function olvidarGflowDisponible() {
  cacheGflowDisponible = null
}

/**
 * Instala gflow-cli y Chromium para Playwright.
 * Es la misma secuencia que se usa en Termux.
 */
export async function instalarGflow() {
  const pasos = []

  const instalar = await ejecutarBin(
    'uv',
    ['tool', 'install', 'gflow-cli'],
    { timeoutMs: 600000 }
  )
  pasos.push({
    nombre: 'uv tool install gflow-cli',
    ok: instalar.ok,
    detalle: instalar.ok ? '' : resumen(instalar)
  })

  const chromium = await ejecutarBin(
    'uv',
    ['tool', 'run', '--from', 'gflow-cli', 'playwright', 'install', 'chromium'],
    { timeoutMs: 900000 }
  )
  pasos.push({
    nombre: 'playwright install chromium',
    ok: chromium.ok,
    detalle: chromium.ok ? '' : resumen(chromium)
  })

  const estado = await estadoInstalacion()
  olvidarGflowDisponible()
  cacheGflowDisponible = estado.instalado
  return { ok: pasos.every((p) => p.ok) && estado.instalado, pasos, estado }
}

/** Lista los perfiles/cuentas de Google guardados en gflow. */
export async function listarCuentas() {
  const r = await gflow(['auth', 'list', '--json'], { timeoutMs: 30000 })
  if (!r.ok) return { ok: false, cuentas: [], error: resumen(r) }
  try {
    const datos = extraerJson(r.stdout)
    const cuentas = (Array.isArray(datos) ? datos : []).map((c) => ({
      nombre: c.name || '',
      email: c.google_account || '',
      predeterminada: !!c.is_default,
      sesion: !!c.cookies_present,
      ultimoUso: c.last_used_at || null
    }))
    return { ok: true, cuentas, error: null }
  } catch (err) {
    return { ok: false, cuentas: [], error: err.message }
  }
}

/** Marca un perfil como predeterminado en gflow. */
export async function usarCuenta(nombre) {
  const r = await gflow(['auth', 'use', nombre], { timeoutMs: 30000 })
  return { ok: r.ok, error: r.ok ? null : resumen(r) }
}

/** Renueva las sesiones guardadas sin volver a iniciar sesión. */
export async function renovarSesion({ cuenta = '', todas = false } = {}) {
  const args = ['auth', 'renew', '--json']
  if (todas) args.push('--all')
  else if (cuenta) args.push('--profile', cuenta)
  const r = await gflow(args, { timeoutMs: 180000 })
  return { ok: r.ok, salida: limpiarSalida(r.stdout) || resumen(r), error: r.ok ? null : resumen(r) }
}

/** Consulta los créditos de Flow de todas las cuentas (o de una). */
export async function consultarCreditos({ cuenta = '', refrescar = false } = {}) {
  const args = cuenta ? ['credits', 'user', '--profile', cuenta] : ['credits', 'list']
  args.push('--json')
  if (refrescar) args.push('--refresh')

  const r = await gflow(args, { timeoutMs: 180000 })
  if (!r.ok) return { ok: false, perfiles: [], total: null, error: resumen(r) }

  try {
    const datos = extraerJson(r.stdout)
    const lista = Array.isArray(datos) ? datos : (datos.profiles || [datos])
    const perfiles = lista
      .filter((p) => p && (p.profile || p.email))
      .map((p) => ({
        perfil: p.profile || '',
        email: p.email || '',
        predeterminada: !!p.is_default,
        creditos: typeof p.credits === 'number' ? p.credits : null,
        estado: p.status || (p.authenticated ? 'ok' : 'unknown')
      }))
    const total = typeof datos.total_credits === 'number'
      ? datos.total_credits
      : perfiles.reduce((suma, p) => suma + (p.creditos || 0), 0)
    return { ok: true, perfiles, total, error: null }
  } catch (err) {
    return { ok: false, perfiles: [], total: null, error: err.message }
  }
}

function mimetypeDeArchivo(nombre = '') {
  const ext = path.extname(nombre).toLowerCase()
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.webp') return 'image/webp'
  return 'image/png'
}

// Evita lanzar dos generaciones a la vez sobre el mismo perfil de gflow.
let colaGeneracion = Promise.resolve()

function enColaGeneracion(tarea) {
  const siguiente = colaGeneracion.then(tarea, tarea)
  colaGeneracion = siguiente.then(() => {}, () => {})
  return siguiente
}

async function ejecutarGeneracion(subcomando, {
  prompt,
  referencias = [],
  aspecto,
  modelo,
  cantidad,
  cuenta,
  timeoutMs,
  prefijo = '.',
  onImagen = null
}) {
  const instalacion = await estadoInstalacion()
  if (!instalacion.instalado) {
    return {
      ok: false,
      imagenes: [],
      error: `⚙️ gflow no está instalado.\nUsa *${prefijo}ajustes gflow instalar* desde un chat privado.\n${instalacion.error || ''}`.trim()
    }
  }

  const temporal = fs.mkdtempSync(path.join(os.tmpdir(), 'gflow_'))
  const args = [
    'image', subcomando, prompt,
    '--aspect', aspecto,
    '--model', modelo,
    '-n', String(cantidad),
    '--out', temporal
  ]
  for (const ref of referencias) args.push('--ref', ref)
  if (cuenta) args.push('--profile', cuenta)

  // gflow escribe cada imagen en disco en cuanto está lista. Se entregan en
  // cuanto aparecen para que la primera llegue sin esperar a las demás.
  const recolectadas = new Map()
  const tamanos = new Map()
  let escaneando = false

  async function escanear(forzar = false) {
    if (!fs.existsSync(temporal)) return
    let archivos = []
    try {
      archivos = fs.readdirSync(temporal)
        .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
        .sort()
    } catch {
      return
    }

    for (const nombre of archivos) {
      if (recolectadas.has(nombre)) continue
      const ruta = path.join(temporal, nombre)
      let info
      try { info = fs.statSync(ruta) } catch { continue }
      if (!info.size) continue

      // Espera a que el archivo deje de crecer para no leer una imagen a medias.
      const previo = tamanos.get(nombre)
      if (!forzar && previo !== info.size) {
        tamanos.set(nombre, info.size)
        continue
      }

      let buffer
      try { buffer = fs.readFileSync(ruta) } catch { continue }
      const imagen = { nombre, mimetype: mimetypeDeArchivo(nombre), buffer }
      recolectadas.set(nombre, imagen)

      if (typeof onImagen === 'function') {
        try {
          await onImagen(imagen, recolectadas.size)
        } catch (err) {
          console.error('Error al entregar una imagen de gflow:', err?.message || err)
        }
      }
    }
  }

  async function escanearSeguro(forzar = false) {
    if (escaneando) return
    escaneando = true
    try {
      await escanear(forzar)
    } finally {
      escaneando = false
    }
  }

  const intervalo = setInterval(() => { escanearSeguro(false) }, 500)

  let resultado
  try {
    resultado = await gflow(args, { timeoutMs })
  } finally {
    clearInterval(intervalo)
    while (escaneando) await new Promise((r) => setTimeout(r, 100))
    await escanearSeguro(true)
    try { fs.rmSync(temporal, { recursive: true, force: true }) } catch {}
  }

  const imagenes = [...recolectadas.values()]

  if (!resultado?.ok && !imagenes.length) {
    return { ok: false, imagenes: [], error: describirErrorGflow(resultado, prefijo) }
  }
  if (!imagenes.length) {
    return {
      ok: false,
      imagenes: [],
      error: `gflow terminó pero no generó imágenes.\n${resumen(resultado)}`.trim()
    }
  }

  return {
    ok: true,
    imagenes,
    error: null,
    aviso: resultado?.ok ? null : describirErrorGflow(resultado, prefijo)
  }
}

/** Genera imagen(es) desde un prompt de texto (text-to-image). */
export function generarImagen(opciones) {
  return enColaGeneracion(() => ejecutarGeneracion('t2i', opciones))
}

/** Edita/genera una imagen a partir de una referencia local (image-to-image). */
export function editarImagen({ referencia, ...opciones }) {
  return enColaGeneracion(() =>
    ejecutarGeneracion('i2i', { ...opciones, referencias: [referencia] })
  )
}

function buscarVideoGenerado(carpeta) {
  try {
    const archivos = fs.readdirSync(carpeta)
      .filter((nombre) => /\.(mp4|mov|webm)$/i.test(nombre))
      .map((nombre) => path.join(carpeta, nombre))
      .filter((ruta) => {
        try { return fs.statSync(ruta).isFile() } catch { return false }
      })
    if (!archivos.length) return null
    archivos.sort((a, b) => {
      try { return fs.statSync(b).size - fs.statSync(a).size } catch { return 0 }
    })
    return archivos[0]
  } catch {
    return null
  }
}

function creditosDelResultado(resultado) {
  const eventos = eventosJson(`${resultado?.stdout || ''}\n${resultado?.stderr || ''}`)
  for (const evento of [...eventos].reverse()) {
    const valor = evento?.credits_spent ?? evento?.quoted_credits
    if (typeof valor === 'number') return valor
  }
  return null
}

/**
 * Genera un video corto (text-to-video) con Google Flow.
 *
 * Usa la configuración más económica verificada (omni-1.2-flash, 4 s, 360p)
 * y un tope duro de 5 créditos: gflow se niega a enviar la generación si el
 * presupuesto indicado por Flow supera ese límite, sin gastar créditos.
 */
export function generarVideo({
  prompt,
  aspecto = '9:16',
  cuenta = '',
  referencia = '',
  modo = 'auto',
  timeoutMs = 600000,
  prefijo = '.'
} = {}) {
  return enColaGeneracion(async () => {
    const instalacion = await estadoInstalacion()
    if (!instalacion.instalado) {
      return {
        ok: false,
        video: null,
        creditos: null,
        error: `⚙️ gflow no está instalado.\n` +
          `Usa *${prefijo}ajustes gflow instalar* desde un chat privado.\n` +
          `${instalacion.error || ''}`.trim()
      }
    }

    const ratio = VIDEO_ASPECTOS.includes(aspecto) ? aspecto : '9:16'
    const temporal = fs.mkdtempSync(path.join(os.tmpdir(), 'gflow_video_'))

    // t2v = solo texto · i2v = anima una imagen inicial · r2v = imagen de
    // referencia/ingrediente. Con imagen y sin modo explícito, animamos.
    const modoFinal = modo === 'r2v' && referencia
      ? 'r2v'
      : (referencia ? 'i2v' : 't2v')

    const args = modoFinal === 'i2v'
      ? ['video', 'i2v', '--initial-frame', referencia, prompt]
      : modoFinal === 'r2v'
        ? ['video', 'r2v', prompt, '--ref', referencia]
        : ['video', 't2v', prompt]

    args.push(
      '--aspect', ratio,
      '--model', VIDEO_MODELO,
      '--duration', String(VIDEO_DURACION),
      '--resolution', VIDEO_RESOLUCION,
      '--count', '1',
      '--max-credits', String(VIDEO_CREDITOS_MAX),
      '--out-dir', temporal,
      '--json'
    )
    if (cuenta) args.push('--profile', cuenta)

    try {
      const resultado = await gflow(args, {
        timeoutMs,
        env: { GFLOW_CLI_UPDATE_CHECK: '0' }
      })

      const archivo = buscarVideoGenerado(temporal)
      if (!archivo) {
        return {
          ok: false,
          video: null,
          creditos: null,
          error: describirErrorGflow(resultado, prefijo)
        }
      }

      let buffer
      try {
        buffer = fs.readFileSync(archivo)
      } catch (err) {
        return {
          ok: false,
          video: null,
          creditos: null,
          error: `❌ No pude leer el video generado.\n${err.message || err}`
        }
      }

      if (!buffer?.length) {
        return {
          ok: false,
          video: null,
          creditos: null,
          error: '❌ gflow terminó pero el video quedó vacío.'
        }
      }

      return {
        ok: true,
        video: {
          nombre: path.basename(archivo),
          mimetype: 'video/mp4',
          buffer
        },
        creditos: creditosDelResultado(resultado),
        error: null
      }
    } catch (err) {
      return {
        ok: false,
        video: null,
        creditos: null,
        error: `❌ Error al generar el video.\n${err.message || err}`
      }
    } finally {
      try { fs.rmSync(temporal, { recursive: true, force: true }) } catch {}
    }
  })
}

function listaCuentasTexto(cuentas = []) {
  if (!cuentas.length) {
    return 'No hay cuentas de Google guardadas.\n' +
      'Agrega una desde Termux con:\n' +
      '`gflow auth login --profile <nombre> --browser chrome`'
  }
  return cuentas.map((c) => {
    const marca = c.predeterminada ? '⭐ ' : '• '
    const sesion = c.sesion ? '' : ' _(sin sesión)_'
    const email = c.email ? ` — ${c.email}` : ''
    return `${marca}*${c.nombre}*${email}${sesion}`
  }).join('\n')
}

/** Texto listo para WhatsApp con las cuentas de gflow. */
export function formatearCuentas(resultado) {
  if (!resultado.ok) {
    return `❌ No pude leer las cuentas de gflow.\n${resultado.error || ''}`.trim()
  }
  return `👤 *Cuentas de Google Flow*\n\n${listaCuentasTexto(resultado.cuentas)}\n\n` +
    `_Cambiar la cuenta del bot: ajustes gflow cuenta <nombre>_`
}

/** Texto listo para WhatsApp con los créditos de Flow. */
export function formatearCreditos(resultado) {
  if (!resultado.ok) {
    return `❌ No pude consultar los créditos.\n${resultado.error || ''}`.trim()
  }
  if (!resultado.perfiles.length) {
    return '💳 No hay cuentas con sesión para consultar créditos.'
  }
  const lineas = resultado.perfiles.map((p) => {
    const marca = p.predeterminada ? '⭐ ' : '• '
    const email = p.email ? ` (${p.email})` : ''
    const creditos = p.creditos == null ? 'sin datos' : `*${p.creditos}*`
    return `${marca}*${p.perfil}*${email}: ${creditos} créditos`
  })
  return `💳 *Créditos de Google Flow*\n\n${lineas.join('\n')}\n\n` +
    `Total: *${resultado.total ?? 0}* créditos`
}

/** Estado resumido de gflow para `.ajustes gflow`. */
export async function estadoGflow() {
  const instalacion = await estadoInstalacion()
  const cuentas = instalacion.instalado ? await listarCuentas() : { ok: false, cuentas: [] }
  const cfg = ajustesGflow()
  return { instalacion, cuentas, cfg }
}

/** Texto listo para WhatsApp con el estado de gflow y su configuración. */
export function formatearEstadoGflow({ instalacion, cuentas, cfg }) {
  const gflowEstado = instalacion.instalado
    ? `✅ ${instalacion.version || 'instalado'}`
    : '❌ no instalado'

  let lista = 'sin cuentas'
  if (cuentas.ok && cuentas.cuentas.length) {
    lista = cuentas.cuentas.map((c) => {
      const marca = c.predeterminada ? '⭐ ' : '• '
      return `${marca}${c.nombre}${c.email ? ` (${c.email})` : ''}`
    }).join('\n')
  } else if (cuentas.error) {
    lista = `error: ${cuentas.error}`
  }

  return `🎨 *Google Flow*\n\n` +
    `• gflow: ${gflowEstado}\n` +
    `• Cuenta del bot: *${cfg.cuenta || 'la predeterminada de gflow'}*\n` +
    `• Modelo: *${cfg.modelo}* · Aspecto: *${cfg.aspecto}* · Cantidad: *${cfg.cantidad}*\n` +
    `• Espera máxima: *${cfg.esperaSegundos} s*\n\n` +
    `*Cuentas guardadas:*\n${lista}`
}
