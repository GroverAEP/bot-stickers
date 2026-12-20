// Cola de ejecución de comandos.
//
// Cada mensaje que ejecuta un comando entra en una cola FIFO. Se procesa como
// máximo un comando por chat a la vez y hay un límite global de ejecuciones
// simultáneas para que los comandos pesados (RVC, Demucs, FFmpeg…) no saturen
// la CPU. Los comandos marcados como `inmediata` (p. ej. .cancelar) no pasan
// por la cola.
//
// Además mantiene los procesos hijos (Python/FFmpeg) de cada ejecución para
// poder cancelarlos con AbortSignal.
import { AsyncLocalStorage } from 'node:async_hooks'

const almacen = new AsyncLocalStorage()
const pendientes = []
const activos = new Set()
const activosPorChat = new Map()
let activosGlobal = 0
let maximo = 2

/** Ajusta el número máximo de comandos simultáneos (mínimo 1). */
export function configurarCola({ maxConcurrentes } = {}) {
  const valor = Number(maxConcurrentes)
  if (Number.isFinite(valor) && valor >= 1) maximo = Math.floor(valor)
}

/** Contexto de la ejecución actual (dentro de la cola), o null. */
export function contextoActual() {
  return almacen.getStore() || null
}

/** Ejecuta una función dentro de un contexto de cancelación dado. */
export function ejecutarEnContexto(contexto, fn) {
  return almacen.run(contexto, fn)
}

/** Crea el contexto de una ejecución: chat, comando, señal de cancelación. */
export function crearContexto({ jid = '', comando = '', msg = null } = {}) {
  const control = new AbortController()
  return {
    jid,
    comando,
    msg,
    control,
    signal: control.signal,
    inicio: Date.now(),
    hijos: new Set(),
    cancelado: false
  }
}

/** Error estándar para una ejecución cancelada. */
export function errorCancelado() {
  const err = new Error('Comando cancelado.')
  err.cancelado = true
  return err
}

/** Lanza `errorCancelado()` si el contexto ya fue cancelado. */
export function verificarCancelado(contexto = contextoActual()) {
  if (contexto?.signal?.aborted) throw errorCancelado()
}

/**
 * Asocia un proceso hijo al contexto actual para que se mate al cancelar.
 * Devuelve el mismo proceso.
 */
export function registrarHijo(proceso, contexto = contextoActual()) {
  if (!proceso || !contexto) return proceso

  if (contexto.signal.aborted) {
    try { proceso.kill('SIGKILL') } catch {}
    return proceso
  }

  contexto.hijos.add(proceso)
  const olvidar = () => contexto.hijos.delete(proceso)
  proceso.once?.('close', olvidar)
  proceso.once?.('error', olvidar)
  contexto.signal.addEventListener(
    'abort',
    () => { try { proceso.kill('SIGKILL') } catch {} },
    { once: true }
  )
  return proceso
}

/**
 * Encola una tarea y resuelve cuando termina (o cuando se cancela).
 * La tarea es responsable de manejar sus propios errores.
 */
export function encolar(tarea, contexto) {
  if (!contexto) contexto = crearContexto()

  return new Promise((resolve) => {
    if (contexto.signal.aborted) {
      resolve({ cancelado: true })
      return
    }
    pendientes.push({ tarea, contexto, resolve })
    drenar()
  })
}

function drenar() {
  for (let i = 0; i < pendientes.length && activosGlobal < maximo;) {
    const item = pendientes[i]
    const clave = item.contexto.jid || ''
    if ((activosPorChat.get(clave) || 0) >= 1) {
      i++
      continue
    }
    pendientes.splice(i, 1)
    iniciar(item)
  }
}

function iniciar(item) {
  const { tarea, contexto, resolve } = item
  const clave = contexto.jid || ''

  if (contexto.signal.aborted) {
    resolve({ cancelado: true })
    drenar()
    return
  }

  activosGlobal++
  activosPorChat.set(clave, (activosPorChat.get(clave) || 0) + 1)
  activos.add(contexto)

  almacen.run(contexto, async () => {
    let resultado
    try {
      const cancelacion = new Promise((res) => {
        if (contexto.signal.aborted) return res({ cancelado: true })
        contexto.signal.addEventListener(
          'abort',
          () => res({ cancelado: true }),
          { once: true }
        )
      })
      resultado = await Promise.race([tarea(contexto), cancelacion])
    } catch (err) {
      // La tarea no debería rechazar (cada comando maneja sus errores), pero
      // si pasa, se resuelve la cola para no bloquear el siguiente mensaje.
      resultado = { error: err }
    } finally {
      activos.delete(contexto)
      activosGlobal--
      const n = (activosPorChat.get(clave) || 1) - 1
      if (n <= 0) activosPorChat.delete(clave)
      else activosPorChat.set(clave, n)
      resolve(resultado)
      drenar()
    }
  })
}

/**
 * Cancela ejecuciones activas y/o pendientes.
 * - `jid`: limita la cancelación a ese chat.
 * - `todo`: cancela todas las ejecuciones (solo para el propietario).
 */
export function abortarEjecuciones({ jid = '', todo = false } = {}) {
  const coincide = (contexto) => todo || !jid || contexto.jid === jid
  let canceladas = 0

  for (let i = pendientes.length - 1; i >= 0; i--) {
    const item = pendientes[i]
    if (!coincide(item.contexto)) continue
    pendientes.splice(i, 1)
    item.contexto.cancelado = true
    item.contexto.control.abort()
    item.resolve({ cancelado: true })
    canceladas++
  }

  for (const contexto of activos) {
    if (!coincide(contexto)) continue
    contexto.cancelado = true
    contexto.control.abort()
    canceladas++
  }

  return {
    canceladas,
    activas: activos.size,
    pendientes: pendientes.length
  }
}

/** Estado actual de la cola (para diagnósticos). */
export function estadoCola() {
  return {
    activas: activos.size,
    pendientes: pendientes.length,
    maximo,
    chatsActivos: activosPorChat.size
  }
}
