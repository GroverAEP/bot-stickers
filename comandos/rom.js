// .rom — Busca juegos homebrew/open source de Game Boy y analiza archivos
// ROM locales. No descarga ROMs comerciales ni scrapea sitios de piratería.
import { downloadMediaMessage } from '@whiskeysockets/baileys'
import crypto from 'node:crypto'
import config from '../config.js'

export const nombre = ['rom', 'roms', 'gameboy', 'gb', 'homebrew']

const FUENTES = [
  {
    id: 'homebrewhub',
    nombre: 'Homebrew Hub',
    url: 'https://hh.gbdev.io/',
    buscar: (q) => `https://hh.gbdev.io/search/?q=${encodeURIComponent(q)}`,
    descripcion: 'Juegos homebrew y open source para Game Boy, con licencias y descargas legales.'
  },
  {
    id: 'itch',
    nombre: 'itch.io · Game Boy',
    url: 'https://itch.io/games/tag-gameboy',
    buscar: (q) => `https://itch.io/search?q=${encodeURIComponent(q)}`,
    descripcion: 'Juegos indie y homebrew; revisa la licencia y el precio de cada proyecto.'
  },
  {
    id: 'pdroms',
    nombre: 'PDRoms',
    url: 'https://pdroms.de/',
    buscar: (q) => `https://pdroms.de/?s=${encodeURIComponent(q)}`,
    descripcion: 'Recopilación de ROMs de dominio público y homebrew para consolas retro.'
  },
  {
    id: 'github',
    nombre: 'GitHub · Game Boy',
    url: 'https://github.com/topics/gameboy',
    buscar: (q) => `https://github.com/search?q=${encodeURIComponent(`${q} gameboy`)}&type=repositories`,
    descripcion: 'Proyectos open source con código y, en algunos casos, ROMs compiladas.'
  },
  {
    id: 'gbstudio',
    nombre: 'GB Studio',
    url: 'https://www.gbstudio.dev/',
    buscar: (q) => `https://www.gbstudio.dev/search?q=${encodeURIComponent(q)}`,
    descripcion: 'Herramienta gratuita para crear y exportar tus propios juegos de Game Boy.'
  }
]

const TIPOS_CARTUCHO = {
  0x00: 'ROM ONLY',
  0x01: 'MBC1',
  0x02: 'MBC1 + RAM',
  0x03: 'MBC1 + RAM + BATTERY',
  0x05: 'MBC2',
  0x06: 'MBC2 + BATTERY',
  0x08: 'ROM + RAM',
  0x09: 'ROM + RAM + BATTERY',
  0x0b: 'MMM01',
  0x0c: 'MMM01 + RAM',
  0x0d: 'MMM01 + RAM + BATTERY',
  0x0f: 'MBC3 + TIMER + BATTERY',
  0x10: 'MBC3 + TIMER + RAM + BATTERY',
  0x11: 'MBC3',
  0x12: 'MBC3 + RAM',
  0x13: 'MBC3 + RAM + BATTERY',
  0x19: 'MBC5',
  0x1a: 'MBC5 + RAM',
  0x1b: 'MBC5 + RAM + BATTERY',
  0x1c: 'MBC5 + RUMBLE',
  0x1d: 'MBC5 + RUMBLE + RAM',
  0x1e: 'MBC5 + RUMBLE + RAM + BATTERY',
  0x20: 'MBC6',
  0x22: 'MBC7 + SENSOR + RUMBLE + RAM + BATTERY',
  0xfc: 'POCKET CAMERA',
  0xfd: 'BANDAI TAMA5',
  0xfe: 'HuC3',
  0xff: 'HuC1 + RAM + BATTERY'
}

const TAMANOS_ROM = {
  0x00: '32 KiB',
  0x01: '64 KiB',
  0x02: '128 KiB',
  0x03: '256 KiB',
  0x04: '512 KiB',
  0x05: '1 MiB',
  0x06: '2 MiB',
  0x07: '4 MiB',
  0x08: '8 MiB',
  0x52: '1.1 MiB',
  0x53: '1.2 MiB',
  0x54: '1.5 MiB'
}

function textoDe(msg = {}) {
  const m = msg.message || {}
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || ''
}

function argumentos(msg, prefijo) {
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(prefijo) ? texto.slice(prefijo.length).trim() : texto
  return sinPrefijo.split(/\s+/).filter(Boolean).slice(1)
}

function contextoDe(message = {}) {
  return message.extendedTextMessage?.contextInfo
    || message.documentMessage?.contextInfo
    || message.imageMessage?.contextInfo
    || message.videoMessage?.contextInfo
}

function documentoDe(msg) {
  const propio = msg.message?.documentMessage
  if (propio) return { target: msg, documento: propio }

  const ctx = contextoDe(msg.message)
  const citado = ctx?.quotedMessage?.documentMessage
  if (citado) {
    return {
      target: {
        key: {
          remoteJid: msg.key.remoteJid,
          id: ctx.stanzaId,
          participant: ctx.participant
        },
        message: ctx.quotedMessage
      },
      documento: citado
    }
  }
  return null
}

function limpiarTitulo(buffer) {
  return buffer
    .toString('ascii')
    .replace(/\0/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
}

/**
 * Analiza una ROM de Game Boy/Game Boy Color en memoria.
 * Devuelve null si no parece una ROM válida.
 */
export function analizarRom(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 0x150) return null

  const plataforma = [0x80, 0xc0].includes(buffer[0x0143])
    ? 'Game Boy Color'
    : 'Game Boy'

  const titulo = limpiarTitulo(buffer.subarray(0x0134, 0x0144)) || 'Sin título'
  const tipoByte = buffer[0x0147]
  const tamanoByte = buffer[0x0148]

  let checksum = 0
  for (let i = 0x0134; i <= 0x014c; i++) {
    checksum = (checksum - buffer[i] - 1) & 0xff
  }
  const checksumValido = checksum === buffer[0x014d]

  return {
    titulo,
    plataforma,
    tipoCartucho: TIPOS_CARTUCHO[tipoByte] || `Desconocido (0x${tipoByte.toString(16).padStart(2, '0')})`,
    tamanoDeclarado: TAMANOS_ROM[tamanoByte] || `Desconocido (0x${tamanoByte.toString(16).padStart(2, '0')})`,
    checksumValido,
    bytes: buffer.length,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex')
  }
}

function formatearBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${bytes} B`
}

function ayuda(p) {
  return `🎮 *${p}rom* — Juegos retro legales y análisis de ROMs\n\n` +
    `• *${p}rom buscar <juego>* — enlaces de búsqueda en fuentes legales\n` +
    `• *${p}rom fuentes* — lista de fuentes homebrew/open source\n` +
    `• *${p}rom archivo* — analiza una ROM .gb/.gbc que envíes o cites\n` +
    `• *${p}rom <juego>* — atajo para buscar\n\n` +
    `_Solo se enlazan juegos homebrew, open source o de dominio público._\n` +
    `_No se descargan ROMs comerciales ni se scrapean sitios de piratería._`
}

function mensajeBusqueda(p, consulta) {
  const lineas = FUENTES.map((f) => {
    const enlace = f.buscar(consulta)
    return `• *${f.nombre}*\n  ${enlace}`
  })
  return `🎮 *Búsqueda legal de ROMs:* ${consulta}\n\n` +
    lineas.join('\n\n') +
    `\n\n_Revisa la licencia de cada juego antes de descargarlo. Los juegos comerciales no se distribuyen aquí._`
}

function mensajeFuentes(p) {
  const lineas = FUENTES.map((f) => `• *${f.nombre}* — ${f.descripcion}\n  ${f.url}`)
  return `🎮 *Fuentes legales de ROMs*\n\n` +
    lineas.join('\n\n') +
    `\n\n_Usa *${p}rom buscar <juego>* para abrir la búsqueda en cada fuente._`
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const args = argumentos(msg, p)
  const sub = (args[0] || '').toLowerCase()

  if (!args.length || ['ayuda', 'help', 'menu', 'menú'].includes(sub)) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  if (['fuentes', 'sources', 'lista', 'listar'].includes(sub)) {
    return sock.sendMessage(jid, { text: mensajeFuentes(p) }, { quoted: msg })
  }

  if (['archivo', 'file', 'analizar', 'info', 'ficha'].includes(sub)) {
    const encontrado = documentoDe(msg)
    if (!encontrado) {
      return sock.sendMessage(jid, {
        text: `📄 Envía o cita un archivo *.gb* o *.gbc* con *${p}rom archivo* para analizarlo.\n\n` +
          `_El bot no descarga ROMs: solo lee el archivo que tú proporcionas._`
      }, { quoted: msg })
    }

    try {
      await sock.sendMessage(jid, { text: '🔍 Analizando ROM...' }, { quoted: msg })
      const buffer = await downloadMediaMessage(encontrado.target, 'buffer', {})
      const info = analizarRom(buffer)

      if (!info) {
        return sock.sendMessage(jid, {
          text: '❌ El archivo no parece una ROM válida de Game Boy o Game Boy Color.'
        }, { quoted: msg })
      }

      const nombre = encontrado.documento.fileName || 'archivo'
      const checksum = info.checksumValido ? '✅ válido' : '⚠️ no coincide'

      return sock.sendMessage(jid, {
        text: `🎮 *${info.titulo}*\n\n` +
          `• *Archivo:* ${nombre}\n` +
          `• *Plataforma:* ${info.plataforma}\n` +
          `• *Cartucho:* ${info.tipoCartucho}\n` +
          `• *Tamaño:* ${formatearBytes(info.bytes)} (declarado: ${info.tamanoDeclarado})\n` +
          `• *Checksum de cabecera:* ${checksum}\n` +
          `• *SHA-256:* \`${info.sha256}\`\n\n` +
          `_Análisis local: el archivo no se reenvía ni se sube a ningún servidor._`
      }, { quoted: msg })
    } catch (err) {
      console.error('Error al analizar ROM:', err)
      return sock.sendMessage(jid, {
        text: '❌ No pude leer el archivo. Asegúrate de que sea una ROM .gb o .gbc.'
      }, { quoted: msg })
    }
  }

  const consulta = ['buscar', 'search', 'b', 'find'].includes(sub)
    ? args.slice(1).join(' ').trim()
    : args.join(' ').trim()

  if (!consulta) {
    return sock.sendMessage(jid, { text: ayuda(p) }, { quoted: msg })
  }

  return sock.sendMessage(jid, {
    text: mensajeBusqueda(p, consulta)
  }, { quoted: msg })
}
