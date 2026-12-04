// Detecta si el bot corre dentro de Termux (Android) y utilidades de entorno.
//
// En Termux no hay binarios Android de Chromium/Playwright, así que gflow-cli
// y Furryzone (Playwright) no pueden usarse directamente. Los comandos de
// generación consultan `esTermux()` para preferir el respaldo HTTP.
import fs from 'node:fs'

let cacheTermux = null

export function esTermux() {
  if (cacheTermux !== null) return cacheTermux
  cacheTermux = Boolean(
    process.platform === 'android' ||
    process.env.TERMUX_VERSION ||
    (process.env.PREFIX || '').includes('com.termux') ||
    fs.existsSync('/data/data/com.termux/files/usr')
  )
  return cacheTermux
}
