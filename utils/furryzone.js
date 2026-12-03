// Utilidades compartidas de Furryzone (Perchance / Furchance).
// La generación real la hace furryzone_gen.py con Playwright; aquí solo se
// lanza el proceso, se lee su JSON y se guarda una caché de estilos.
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'

const SCRIPT = path.resolve('furryzone_gen.py')
const CACHE_ESTILOS = path.resolve('data/furryzone-estilos.json')
const CACHE_MS = 30 * 24 * 60 * 60 * 1000

function parsearSalida(stdout, stderr, codigo) {
  const lineas = String(stdout || '').trim().split('\n').filter(Boolean)
  for (let i = lineas.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(lineas[i])
    } catch {}
  }
  const detalle = String(stderr || '').trim().split('\n').slice(-6).join('\n')
  return {
    ok: false,
    error: detalle || `El generador terminó con código ${codigo} sin respuesta.`
  }
}

function lanzarPython(payload, comando, timeoutMs) {
  return new Promise((resolve) => {
    let hijo
    try {
      hijo = spawn(comando, [SCRIPT], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: process.env,
        detached: process.platform !== 'win32'
      })
    } catch (err) {
      return resolve({ ok: false, error: err.message, noEncontrado: err.code === 'ENOENT' })
    }

    let stdout = ''
    let stderr = ''
    let terminado = false

    const terminar = (datos, noEncontrado = false) => {
      if (terminado) return
      terminado = true
      clearTimeout(temporizador)
      try { hijo.kill('SIGKILL') } catch {}
      resolve({ ...datos, noEncontrado })
    }

    const temporizador = setTimeout(() => {
      // Mata también a Chromium y demás procesos hijos.
      try { process.kill(-hijo.pid, 'SIGKILL') } catch {}
      terminar({
        ok: false,
        error: `Furryzone tardó más de ${Math.round(timeoutMs / 1000)} s. Intenta de nuevo.`
      })
    }, timeoutMs)

    hijo.stdout.on('data', (d) => { stdout += d.toString() })
    hijo.stderr.on('data', (d) => { stderr += d.toString() })
    hijo.on('error', (err) => {
      terminar({ ok: false, error: err.message }, err.code === 'ENOENT')
    })
    hijo.on('close', (codigo) => {
      terminar(parsearSalida(stdout, stderr, codigo))
    })

    try {
      hijo.stdin.write(JSON.stringify(payload))
      hijo.stdin.end()
    } catch (err) {
      terminar({ ok: false, error: err.message })
    }
  })
}

/**
 * Ejecuta furryzone_gen.py. Devuelve { ok, path, mime, bytes, style } o { ok:false, error }.
 */
export async function ejecutarFurryzone(payload, { timeoutMs = 190000 } = {}) {
  const candidatos = [
    process.env.FURRYZONE_PYTHON,
    'python3',
    'python'
  ].filter(Boolean)

  let ultimoError = ''
  for (let i = 0; i < candidatos.length; i++) {
    const resultado = await lanzarPython(payload, candidatos[i], timeoutMs)
    if (!resultado.noEncontrado) return resultado
    ultimoError = resultado.error
  }

  return {
    ok: false,
    error:
      'No encontré Python para ejecutar Furryzone.\n' +
      'Instala Python 3 y Playwright:\n' +
      '  pip install playwright\n' +
      '  python3 -m playwright install chromium\n' +
      (ultimoError ? `\nDetalle: ${ultimoError}` : '')
  }
}

/** Texto de ayuda con la lista de estilos, filtrable y limitado para WhatsApp. */
export function formatearEstilos(estilos, filtro = '', limite = 90) {
  const consulta = String(filtro || '').trim().toLowerCase()
  const lista = consulta
    ? estilos.filter((e) => e.toLowerCase().includes(consulta))
    : estilos

  if (!lista.length) {
    return `🦊 No encontré estilos que coincidan con *${filtro}*.`
  }

  const mostrados = lista.slice(0, limite)
  return `🦊 *ESTILOS DE FURRYZONE* (${lista.length})\n\n` +
    mostrados.map((e, i) => `${i + 1}. ${e}`).join('\n') +
    (lista.length > mostrados.length
      ? `\n\n_…y ${lista.length - mostrados.length} más. Filtra con .furrystyles <texto>._`
      : '') +
    `\n\n_Uso: .furryzone --estilo <nombre> <descripción>_`
}

/** Lista de estilos, con caché local para no abrir el navegador cada vez. */
export async function listarEstilosFurryzone() {
  try {
    const cache = JSON.parse(fs.readFileSync(CACHE_ESTILOS, 'utf8'))
    if (Array.isArray(cache.styles) && cache.styles.length) {
      if (!cache.ts || Date.now() - cache.ts < CACHE_MS) return cache.styles
    }
  } catch {}

  const resultado = await ejecutarFurryzone({ action: 'styles' }, { timeoutMs: 130000 })
  if (resultado.ok && Array.isArray(resultado.styles) && resultado.styles.length) {
    try {
      fs.mkdirSync(path.dirname(CACHE_ESTILOS), { recursive: true })
      fs.writeFileSync(
        CACHE_ESTILOS,
        JSON.stringify({ ts: Date.now(), styles: resultado.styles }, null, 2)
      )
    } catch {}
    return resultado.styles
  }

  // Si el navegador falla pero hay caché vieja, se usa igualmente.
  try {
    const cache = JSON.parse(fs.readFileSync(CACHE_ESTILOS, 'utf8'))
    if (Array.isArray(cache.styles) && cache.styles.length) return cache.styles
  } catch {}

  throw new Error(resultado.error || 'No pude obtener la lista de estilos.')
}
