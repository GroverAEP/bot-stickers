// Generador mínimo de archivos ZIP (método "store", sin compresión).
// Se usa para armar el paquete de stickers que WhatsApp espera dentro de un
// StickerPackMessage. No requiere dependencias externas.
import zlib from 'zlib'

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    tabla[n] = c >>> 0
  }
  return tabla
})()

function crc32(datos) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(datos) >>> 0
  let crc = 0xffffffff
  for (let i = 0; i < datos.length; i++) {
    crc = TABLA_CRC[(crc ^ datos[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

// Fecha/hora fija (1980-01-01) para que el ZIP sea determinista.
const HORA = 0
const FECHA = 0x0021

/**
 * Crea un ZIP en memoria.
 * @param {Array<{nombre: string, datos: Buffer|Uint8Array}>} archivos
 * @returns {Buffer}
 */
export function crearZip(archivos = []) {
  const locales = []
  const centrales = []
  let desplazamiento = 0

  for (const archivo of archivos) {
    const nombre = Buffer.from(String(archivo.nombre), 'utf8')
    const datos = Buffer.isBuffer(archivo.datos)
      ? archivo.datos
      : Buffer.from(archivo.datos)
    const crc = crc32(datos)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)        // versión necesaria
    local.writeUInt16LE(0x0800, 6)    // nombres en UTF-8
    local.writeUInt16LE(0, 8)         // método: store
    local.writeUInt16LE(HORA, 10)
    local.writeUInt16LE(FECHA, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(datos.length, 18)
    local.writeUInt32LE(datos.length, 22)
    local.writeUInt16LE(nombre.length, 26)
    local.writeUInt16LE(0, 28)        // sin extra

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)      // versión creadora
    central.writeUInt16LE(20, 6)      // versión necesaria
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(HORA, 12)
    central.writeUInt16LE(FECHA, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(datos.length, 20)
    central.writeUInt32LE(datos.length, 24)
    central.writeUInt16LE(nombre.length, 28)
    central.writeUInt16LE(0, 30)      // extra
    central.writeUInt16LE(0, 32)      // comentario
    central.writeUInt16LE(0, 34)      // disco
    central.writeUInt16LE(0, 36)      // atributos internos
    central.writeUInt32LE(0, 38)      // atributos externos
    central.writeUInt32LE(desplazamiento, 42)

    locales.push(local, nombre, datos)
    centrales.push(central, nombre)
    desplazamiento += local.length + nombre.length + datos.length
  }

  const directorio = Buffer.concat(centrales)
  const fin = Buffer.alloc(22)
  fin.writeUInt32LE(0x06054b50, 0)
  fin.writeUInt16LE(0, 4)
  fin.writeUInt16LE(0, 6)
  fin.writeUInt16LE(archivos.length, 8)
  fin.writeUInt16LE(archivos.length, 10)
  fin.writeUInt32LE(directorio.length, 12)
  fin.writeUInt32LE(desplazamiento, 16)
  fin.writeUInt16LE(0, 20)

  return Buffer.concat([...locales, directorio, fin])
}
