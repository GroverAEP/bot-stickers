// Modelo de Fish Audio seleccionado desde el bot (persistente).
// Se guarda en `data/fish-modelo.txt` (no se sube al repositorio).
import fs from 'node:fs'
import path from 'node:path'

const RUTA = path.resolve('data', 'fish-modelo.txt')

export const MODELOS_VALIDOS = ['s2.1-pro', 's2.1-pro-free', 's2-pro', 'drama-3']

export function obtenerModeloFish() {
  try {
    const v = fs.readFileSync(RUTA, 'utf8').trim()
    return MODELOS_VALIDOS.includes(v) ? v : null
  } catch {
    return null
  }
}

export function guardarModeloFish(modelo) {
  if (!MODELOS_VALIDOS.includes(modelo)) return false
  fs.mkdirSync(path.dirname(RUTA), { recursive: true })
  fs.writeFileSync(RUTA, modelo + '\n')
  return true
}

export function restablecerModeloFish() {
  try { fs.unlinkSync(RUTA) } catch {}
  return true
}
