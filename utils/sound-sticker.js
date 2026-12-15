// Soporte para "sound stickers" de WhatsApp (sticker con audio).
//
// WhatsApp transporta el audio dentro del propio sticker:
//   Message.134 { 1: Message { 26: StickerMessage { 26: AudioMessage } } }
//
// WAProto (Baileys 7.0.0-rc14) todavía no conoce el campo 134 ni el campo 26
// del sticker, así que agregamos esa compatibilidad en tiempo de ejecución: al
// recibir (decode) y al enviar (encode). El campo 24/25 (versión/emoji) se lee
// al recibir por compatibilidad, pero NO se escribe: el formato probado solo
// lleva el audio en el campo 26.
import { proto, downloadMediaMessage, getMediaKeys } from '@whiskeysockets/baileys'
import $protobuf from 'protobufjs/minimal.js'
import { createCipheriv, createHash, createHmac, timingSafeEqual } from 'node:crypto'

const $Reader = $protobuf.Reader
const AUDIO = Symbol('wa.soundStickerAudio')

let parcheInstalado = false

// Caché en memoria para audios de sound stickers por fileSha256 o por messageId
const cacheAudios = new Map()

export function guardarAudioEnCache(clave, audio) {
  if (!clave || !audio) return
  const id = typeof clave === 'string' ? clave : Buffer.from(clave).toString('base64')
  cacheAudios.set(id, audio)
  if (cacheAudios.size > 500) {
    cacheAudios.delete(cacheAudios.keys().next().value)
  }
}

export function obtenerAudioDeCache(clave) {
  if (!clave) return null
  const id = typeof clave === 'string' ? clave : Buffer.from(clave).toString('base64')
  return cacheAudios.get(id) || null
}

/** Lee un campo desconocido y deja el reader listo para el siguiente. */
function saltarCampo(reader, wireType) {
  // Los varint de 64 bits (timestamps, tamaños) no se pueden leer con
  // uint32(): hay que consumir el varint completo sin truncarlo.
  if (wireType === 0) reader.skip()
  else if (wireType === 1) reader.skip(8)
  else if (wireType === 2) reader.skip(reader.uint32())
  else if (wireType === 5) reader.skip(4)
  else throw new Error(`wireType no soportado: ${wireType}`)
}

/**
 * Busca el campo 134 en el mensaje y devuelve
 * { sticker: StickerMessage, audio: AudioMessage } o null.
 */
function leerSoundSticker(bytes) {
  const reader = new $Reader(bytes)
  let contenido134 = null

  while (reader.pos < reader.len) {
    const tag = reader.uint32()
    if ((tag >>> 3) === 134 && (tag & 7) === 2) {
      contenido134 = reader.bytes()
    } else {
      saltarCampo(reader, tag & 7)
    }
  }
  if (!contenido134) return null

  // 134 { 1: Message { 26: StickerMessage } }
  const envoltorio = new $Reader(contenido134)
  let mensajeInterno = null
  while (envoltorio.pos < envoltorio.len) {
    const tag = envoltorio.uint32()
    if ((tag >>> 3) === 1 && (tag & 7) === 2) mensajeInterno = envoltorio.bytes()
    else saltarCampo(envoltorio, tag & 7)
  }
  if (!mensajeInterno) return null

  const inner = new $Reader(mensajeInterno)
  let stickerBytes = null
  while (inner.pos < inner.len) {
    const tag = inner.uint32()
    if ((tag >>> 3) === 26 && (tag & 7) === 2) stickerBytes = inner.bytes()
    else saltarCampo(inner, tag & 7)
  }
  if (!stickerBytes) return null

  const sticker = proto.Message.StickerMessage.decode(stickerBytes)
  const audio = leerExtrasSticker(sticker, stickerBytes)
  return { sticker, audio }
}

/** Extrae los campos nuevos 24/25/26 del sticker. */
function leerExtrasSticker(sticker, stickerBytes) {
  if (!stickerBytes || stickerBytes.length === 0) return null
  const reader = new $Reader(stickerBytes)
  let audio = null

  while (reader.pos < reader.len) {
    const tag = reader.uint32()
    const campo = tag >>> 3
    const wireType = tag & 7

    if (campo === 24 && wireType === 0) {
      sticker.soundStickerVersion = reader.uint32()
    } else if (campo === 25 && wireType === 2) {
      const bytes = reader.bytes()
      try { sticker.stickerEmoji = Buffer.from(bytes).toString('utf8') } catch {}
    } else if (campo === 26 && wireType === 2) {
      audio = proto.Message.AudioMessage.decode(reader.bytes())
    } else {
      saltarCampo(reader, wireType)
    }
  }

  if (audio) sticker.audio = audio
  return audio
}

/** Escribe un varint protobuf (soporta los tamaños que usamos aquí). */
function varint(valor) {
  const bytes = []
  do {
    let byte = valor % 128
    valor = Math.floor(valor / 128)
    if (valor) byte |= 0x80
    bytes.push(byte)
  } while (valor)
  return Buffer.from(bytes)
}

/** Campo protobuf "length-delimited" (wire type 2). */
function campoBytes(campo, payload) {
  const datos = Buffer.from(payload)
  return Buffer.concat([varint(campo * 8 + 2), varint(datos.length), datos])
}

/**
 * Encode: si el sticker tiene audio, lo mueve al campo 134 con la estructura
 * que espera WhatsApp (y quita el stickerMessage de nivel superior).
 *
 *   Message.134 { 1: Message { 26: StickerMessage { 26: AudioMessage } } }
 *
 * Solo se anexa el campo 26 (audio) al sticker. Los campos 24/25 (versión y
 * emoji) NO forman parte del formato probado: agregarlos puede hacer que el
 * cliente muestre la imagen pero no reproduzca el sonido.
 */
function escribirSoundSticker(message) {
  const audio = message?.[AUDIO] || message?.stickerMessage?.audio
  if (!audio || !message.stickerMessage) return null

  // Sticker normal + audio al final (campo 26 del StickerMessage).
  const stickerBytes = proto.Message.StickerMessage.encode(message.stickerMessage).finish()
  const stickerConAudio = Buffer.concat([
    Buffer.from(stickerBytes),
    campoBytes(26, proto.Message.AudioMessage.encode(audio).finish())
  ])

  // 134 { 1: { 26: <sticker con audio> } }: devolvemos el contenido del
  // campo 134 (FutureProofMessage); el encode le pone la etiqueta.
  return campoBytes(1, campoBytes(26, stickerConAudio))
}

export function instalarParcheStickerConAudio() {
  if (parcheInstalado) return
  parcheInstalado = true

  // --- 1. Decode a nivel Message (reconoce campo 134) ---
  const decodeOriginal = proto.Message.decode
  proto.Message.decode = function decode(reader, length) {
    if (!(reader instanceof $Reader)) reader = $Reader.create(reader)
    const inicio = reader.pos
    const fin = length != null ? reader.pos + length : reader.len

    const resultado = decodeOriginal.call(this, reader, length)

    try {
      const sound = leerSoundSticker(reader.buf.subarray(inicio, fin))
      if (sound) {
        resultado.stickerMessage = sound.sticker
        if (sound.audio) {
          resultado.stickerMessage.audio = sound.audio
          if (sound.sticker?.fileSha256) {
            guardarAudioEnCache(sound.sticker.fileSha256, sound.audio)
          }
        }
      }
    } catch (err) {
      if (process.env.CITEVA_DEBUG_SOUND) console.error('sound-sticker decode:', err)
    }

    return resultado
  }

  // --- 2. Decode a nivel StickerMessage (reconoce campo 26 en citas y stickers normales) ---
  const decodeStickerOriginal = proto.Message.StickerMessage.decode
  proto.Message.StickerMessage.decode = function decode(reader, length) {
    if (!(reader instanceof $Reader)) reader = $Reader.create(reader)
    const inicio = reader.pos
    const fin = length != null ? reader.pos + length : reader.len

    const sticker = decodeStickerOriginal.call(this, reader, length)

    try {
      const audio = leerExtrasSticker(sticker, reader.buf.subarray(inicio, fin))
      if (audio && sticker?.fileSha256) {
        guardarAudioEnCache(sticker.fileSha256, audio)
      }
    } catch (err) {
      if (process.env.CITEVA_DEBUG_SOUND) console.error('sound-sticker sticker decode:', err)
    }

    return sticker
  }

  // --- 3. Encode: enviar stickers con audio ---
  const encodeOriginal = proto.Message.encode
  proto.Message.encode = function encode(message, writer) {
    const envoltorio = escribirSoundSticker(message)
    if (!envoltorio) return encodeOriginal.call(this, message, writer)

    // `stickerMessage` se conserva en el objeto para que Baileys detecte el
    // mediatype "sticker", pero al protobuf solo se escriben los demás campos
    // más el envoltorio 134.
    const { stickerMessage, ...resto } = message
    const salida = encodeOriginal.call(this, resto, writer)
    salida.uint32(134 * 8 + 2).bytes(envoltorio)
    return salida
  }
}

/**
 * Genera el `streamingSidecar` del audio del Sound Sticker.
 *
 * WhatsApp usa este campo para reproducir el audio mientras se descarga. Sin él
 * el sticker llega con imagen pero sin sonido (o el audio no se reproduce).
 * Se re-cifra el audio con la mediaKey del upload y se calcula un HMAC-SHA256
 * truncado a 10 bytes por cada bloque de 64 KiB del archivo cifrado.
 */
export async function agregarStreamingSidecar(audioMessage, audio) {
  try {
    if (!audioMessage?.mediaKey || !audioMessage?.fileEncSha256 || !Buffer.isBuffer(audio)) {
      return audioMessage
    }

    const { iv, cipherKey, macKey } = await getMediaKeys(
      Buffer.from(audioMessage.mediaKey),
      'audio'
    )
    if (!iv || !cipherKey || !macKey) return audioMessage

    const cipher = createCipheriv('aes-256-cbc', cipherKey, iv)
    const cifrado = Buffer.concat([cipher.update(audio), cipher.final()])
    const mac = createHmac('sha256', macKey)
      .update(iv)
      .update(cifrado)
      .digest()
      .subarray(0, 10)

    const hash = createHash('sha256').update(cifrado).update(mac).digest()
    const esperado = Buffer.from(audioMessage.fileEncSha256)
    if (hash.length !== esperado.length || !timingSafeEqual(hash, esperado)) {
      if (process.env.CITEVA_DEBUG_SOUND) {
        console.error('sound-sticker sidecar: el audio cifrado no coincide con fileEncSha256')
      }
      return audioMessage
    }

    const BLOQUE = 64 * 1024
    const partes = []
    for (let inicio = 0; inicio < cifrado.length; inicio += BLOQUE) {
      const previo = inicio === 0 ? iv : cifrado.subarray(inicio - 16, inicio)
      const bloque = cifrado.subarray(inicio, inicio + BLOQUE)
      partes.push(
        createHmac('sha256', macKey)
          .update(previo)
          .update(bloque)
          .digest()
          .subarray(0, 10)
      )
    }

    audioMessage.streamingSidecar = Buffer.concat(partes)
  } catch (err) {
    if (process.env.CITEVA_DEBUG_SOUND) console.error('sound-sticker sidecar:', err)
  }

  return audioMessage
}

/** Marca un proto.Message para que se envíe como sticker con audio. */
export function marcarStickerConAudio(mensaje, audioMessage) {
  if (mensaje?.stickerMessage) {
    mensaje.stickerMessage.audio = audioMessage
  }
  // Enumerable para que sobreviva a los `{ ...message }` que Baileys hace en
  // grupos y reenvíos. El protobuf ignora claves Symbol, así que no se filtra.
  Object.defineProperty(mensaje, AUDIO, {
    value: audioMessage,
    enumerable: true,
    configurable: true
  })
}

/** Devuelve el AudioMessage interno de un sticker con audio (recibido). */
export function audioDeSticker(mensaje) {
  const sticker = mensaje?.stickerMessage || mensaje?.message?.stickerMessage
  return sticker?.audio || null
}

/** Descarga el audio de un sticker con audio recibido. */
export async function descargarAudioDeSticker(msg) {
  const sticker = msg?.stickerMessage || msg?.message?.stickerMessage
  let audio = sticker?.audio || null

  // Si no viene en el stickerMessage, buscar en caché por sha256 o por id del mensaje
  if (!audio && sticker?.fileSha256) {
    audio = obtenerAudioDeCache(sticker.fileSha256)
  }
  if (!audio && msg?.key?.id) {
    audio = obtenerAudioDeCache(msg.key.id)
  }

  if (!audio) return null

  // Si el audio en caché ya es un Buffer directo
  if (Buffer.isBuffer(audio)) return audio

  return downloadMediaMessage(
    { key: msg.key || {}, message: { audioMessage: audio } },
    'buffer',
    {}
  )
}
