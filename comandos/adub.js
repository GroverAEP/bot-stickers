import { downloadMediaMessage } from '@whiskeysockets/baileys'
import ffmpegPath from 'ffmpeg-static'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'

export const nombre = ['adub', 'insertaraudio', 'iaudio', 'segundoaudio', 'audioen', 'audiorango']

const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg'
const URL_REGEX = /https?:\/\/[^\s]+/i

/**
 * Convierte un formato de tiempo (ej. '15', '01:30', '1:15.5') a segundos en número flotante.
 */
function parsearTiempo(str) {
  if (!str) return null
  const s = str.trim()
  if (s.includes(':')) {
    const partes = s.split(':').map(Number)
    if (partes.some(isNaN)) return null
    if (partes.length === 2) return partes[0] * 60 + partes[1]
    if (partes.length === 3) return partes[0] * 3600 + partes[1] * 60 + partes[2]
  }
  const n = parseFloat(s.replace(/s$/i, ''))
  return !isNaN(n) && n >= 0 ? n : null
}

/**
 * Extrae el segundo inicial y final desde el texto del comando.
 */
function extraerParametrosTiempo(texto) {
  let limpio = texto.replace(URL_REGEX, '').trim()
  const primerEspacio = limpio.indexOf(' ')
  if (primerEspacio !== -1) {
    limpio = limpio.slice(primerEspacio).trim()
  } else {
    limpio = ''
  }

  // 1) Formato 'desde X hasta Y'
  const matchDesdeHasta = limpio.match(/desde\s+([0-9:.]+)\s+hasta\s+([0-9:.]+)/i)
  if (matchDesdeHasta) {
    return {
      inicio: parsearTiempo(matchDesdeHasta[1]),
      fin: parsearTiempo(matchDesdeHasta[2])
    }
  }

  // 2) Formato rango 'X-Y'
  const matchRango = limpio.match(/([0-9:.]+)\s*-\s*([0-9:.]+)/)
  if (matchRango) {
    return {
      inicio: parsearTiempo(matchRango[1]),
      fin: parsearTiempo(matchRango[2])
    }
  }

  // 3) Formato 'X Y' (dos números separados por espacio)
  const matchDos = limpio.match(/([0-9:.]+)\s+([0-9:.]+)/)
  if (matchDos) {
    return {
      inicio: parsearTiempo(matchDos[1]),
      fin: parsearTiempo(matchDos[2])
    }
  }

  // 4) Formato solo inicio 'X'
  const matchUno = limpio.match(/([0-9:.]+)/)
  if (matchUno) {
    return {
      inicio: parsearTiempo(matchUno[1]),
      fin: null
    }
  }

  return { inicio: null, fin: null }
}

/**
 * Descarga audio de un enlace (YouTube, TikTok, etc.) en MP3 usando yt-dlp.
 */
function descargarAudioUrl(url) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const outTemplate = path.join(os.tmpdir(), `ytdl_adub_${id}.%(ext)s`)
    const finalMp3 = path.join(os.tmpdir(), `ytdl_adub_${id}.mp3`)

    const args = [
      '--ffmpeg-location', FFMPEG,
      '-x',
      '--audio-format', 'mp3',
      '--audio-quality', '4',
      '--max-filesize', '60M',
      '--no-playlist',
      '-o', outTemplate,
      url
    ]

    const ytdl = spawn('yt-dlp', args, { stdio: ['ignore', 'ignore', 'ignore'] })

    ytdl.on('error', () => limpiar(null))
    ytdl.on('close', (code) => {
      let result = null
      try {
        if (code === 0 && fs.existsSync(finalMp3) && fs.statSync(finalMp3).size > 0) {
          result = fs.readFileSync(finalMp3)
        }
      } catch {}
      limpiar(result)
    })

    function limpiar(res) {
      try { if (fs.existsSync(finalMp3)) fs.unlinkSync(finalMp3) } catch {}
      resolve(res)
    }
  })
}

/**
 * Detecta si el video contiene una pista de audio.
 */
function tienePistaAudio(videoPath) {
  return new Promise((resolve) => {
    const ff = spawn(FFMPEG, [
      '-nostdin',
      '-i', videoPath
    ], { stdio: ['ignore', 'pipe', 'pipe'] })

    let errLog = ''
    ff.stderr.on('data', (d) => { errLog += d.toString() })
    ff.on('close', () => resolve(/Audio:\s/i.test(errLog)))
    ff.on('error', () => resolve(false))
  })
}

/**
 * Inserta un segundo audio en el video a partir de un segundo específico o dentro de un rango determinado.
 */
function insertarAudioEnVideo(videoBuffer, audioBuffer, inicio, fin = null) {
  return new Promise(async (resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const inpVid = path.join(os.tmpdir(), `adub_v_${id}.mp4`)
    const inpAud = path.join(os.tmpdir(), `adub_a_${id}.bin`)
    const outVid = path.join(os.tmpdir(), `adub_out_${id}.mp4`)

    fs.writeFileSync(inpVid, videoBuffer)
    fs.writeFileSync(inpAud, audioBuffer)

    const tieneAudioOriginal = await tienePistaAudio(inpVid)
    const delayMs = Math.round(inicio * 1000)

    let trimPart = 'asetpts=PTS-STARTPTS,'
    if (fin !== null && fin > inicio) {
      const duracionSegmento = (fin - inicio).toFixed(3)
      trimPart = `atrim=0:${duracionSegmento},asetpts=PTS-STARTPTS,`
    }

    let filter = ''
    if (tieneAudioOriginal) {
      // Si el video tiene audio, mezcla el audio existente con el segundo audio retardado
      filter = `[1:a]${trimPart}adelay=${delayMs}|${delayMs}:all=1[a2];[0:a][a2]amix=inputs=2:duration=first:dropout_transition=0[aout]`
    } else {
      // Si el video es mudo, retarda el audio agregando silencio al inicio
      filter = `[1:a]${trimPart}adelay=${delayMs}|${delayMs}:all=1[aout]`
    }

    const args = [
      '-y', '-nostdin',
      '-avoid_negative_ts', 'make_zero',
      '-i', inpVid,
      '-i', inpAud,
      '-filter_complex', filter,
      '-map', '0:v:0',
      '-map', '[aout]',
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      outVid
    ]

    const ejecutarFfmpeg = (argumentos) => new Promise((res) => {
      const ff = spawn(FFMPEG, argumentos, { stdio: ['ignore', 'ignore', 'ignore'] })
      ff.on('error', () => res(false))
      ff.on('close', (code) => {
        res(code === 0 && fs.existsSync(outVid) && fs.statSync(outVid).size > 0)
      })
    })

    let exito = await ejecutarFfmpeg(args)

    // Fallback: si '-c:v copy' falla, re-codificar el video a H.264
    if (!exito) {
      const argsFallback = args.map(arg => arg === 'copy' ? 'libx264' : arg)
      argsFallback.splice(argsFallback.indexOf('libx264') + 1, 0, '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p')
      exito = await ejecutarFfmpeg(argsFallback)
    }

    let resultado = null
    try {
      if (exito && fs.existsSync(outVid) && fs.statSync(outVid).size > 0) {
        resultado = fs.readFileSync(outVid)
      }
    } catch {}

    for (const f of [inpVid, inpAud, outVid]) {
      try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch {}
    }
    resolve(resultado)
  })
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const textoPropio = msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.videoMessage?.caption
    || msg.message?.audioMessage?.caption || ''

  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.videoMessage?.contextInfo
    || msg.message?.audioMessage?.contextInfo
  const quoted = ctx?.quotedMessage

  const textoCitado = quoted?.conversation
    || quoted?.extendedTextMessage?.text
    || quoted?.videoMessage?.caption || ''

  const textoCompleto = textoPropio || textoCitado
  const { inicio, fin } = extraerParametrosTiempo(textoCompleto)

  // 1. Identificar Video
  let vidTarget = null
  if (msg.message?.videoMessage) {
    vidTarget = msg
  } else if (quoted?.videoMessage) {
    vidTarget = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
  }

  // 2. Identificar Audio (enlace URL o archivo de audio/voz)
  const matchUrl = textoPropio.match(URL_REGEX) || textoCitado.match(URL_REGEX)
  let audioUrl = matchUrl ? matchUrl[0] : null
  let audTarget = null

  if (!audioUrl) {
    if (msg.message?.audioMessage) {
      audTarget = msg
    } else if (quoted?.audioMessage) {
      audTarget = { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant }, message: quoted }
    }
  }

  // Verificaciones de parámetros
  if (!vidTarget && !audTarget && !audioUrl) {
    return sock.sendMessage(jid, {
      text: `⏱️🎵 *Insertar Segundo Audio en Video (Por Segundo o Rango)*\n\n` +
        `Permite agregar un segundo audio al video a partir de un segundo específico o en un rango determinado.\n\n` +
        `*Formas de usarlo:*\n` +
        `• *Desde un segundo específico:* Envía o cita el video con *${p}adub <segundo>*\n` +
        `  _Ejemplo: ${p}adub 5 (inserta el audio a partir del segundo 5)_\n` +
        `• *En un rango determinado:* Envía o cita el video con *${p}adub <inicio-fin>*\n` +
        `  _Ejemplo: ${p}adub 5-15 (inserta el audio del segundo 5 al 15)_\n` +
        `• *Formato minutos:segundos:* *${p}adub 0:10-0:25*\n` +
        `• *Con enlace:* Responde al video con *${p}adub 5 <enlace_de_audio>*`
    }, { quoted: msg })
  }

  if (inicio === null) {
    return sock.sendMessage(jid, {
      text: `⚠️ *Debes indicar desde qué segundo agregar el segundo audio.*\n\n` +
        `*Ejemplos:*\n` +
        `• *${p}adub 5* (inicia en el segundo 5)\n` +
        `• *${p}adub 5-15* (rango del segundo 5 al 15)\n` +
        `• *${p}adub 0:10-0:30* (formato minutos:segundos)`
    }, { quoted: msg })
  }

  if (fin !== null && fin <= inicio) {
    return sock.sendMessage(jid, {
      text: `❌ El segundo final (${fin}s) debe ser mayor que el segundo inicial (${inicio}s).`
    }, { quoted: msg })
  }

  if (!vidTarget) {
    return sock.sendMessage(jid, {
      text: `⚠️ *Falta el video.* Envía un video con *${p}adub ${inicio}${fin ? '-' + fin : ''}* respondiendo a un audio, o responde a un video con el audio.`
    }, { quoted: msg })
  }

  if (!audTarget && !audioUrl) {
    return sock.sendMessage(jid, {
      text: `⚠️ *Falta el audio.*\n` +
        `• Responde al video con *${p}adub ${inicio}${fin ? '-' + fin : ''} <enlace_de_audio>*, o\n` +
        `• Envía el video respondiendo a una nota de voz o pista de audio con *${p}adub ${inicio}${fin ? '-' + fin : ''}*.`
    }, { quoted: msg })
  }

  const detalleTiempo = fin !== null
    ? `en el rango de ${inicio}s a ${fin}s`
    : `a partir del segundo ${inicio}s`

  await sock.sendMessage(jid, {
    text: `⏳ Agregando segundo audio al video ${detalleTiempo}...`
  }, { quoted: msg })

  try {
    const videoBuffer = await downloadMediaMessage(vidTarget, 'buffer', {})
    if (!videoBuffer) {
      return sock.sendMessage(jid, { text: '❌ No se pudo descargar el video.' }, { quoted: msg })
    }

    let audioBuffer = null
    if (audioUrl) {
      audioBuffer = await descargarAudioUrl(audioUrl)
      if (!audioBuffer) {
        return sock.sendMessage(jid, {
          text: '❌ No se pudo descargar el audio del enlace proporcionado.'
        }, { quoted: msg })
      }
    } else {
      audioBuffer = await downloadMediaMessage(audTarget, 'buffer', {})
      if (!audioBuffer) {
        return sock.sendMessage(jid, { text: '❌ No se pudo descargar el audio.' }, { quoted: msg })
      }
    }

    const resultadoVideo = await insertarAudioEnVideo(videoBuffer, audioBuffer, inicio, fin)
    if (!resultadoVideo) {
      return sock.sendMessage(jid, { text: '❌ Ocurrió un error al insertar el segundo audio en el video.' }, { quoted: msg })
    }

    await sock.sendMessage(jid, {
      video: resultadoVideo,
      mimetype: 'video/mp4',
      caption: `🎬 *Segundo audio agregado con éxito* (${detalleTiempo})`
    }, { quoted: msg })

  } catch (err) {
    console.error('Error en comando adub:', err)
    await sock.sendMessage(jid, { text: '❌ Ocurrió un error inesperado al procesar el video.' }, { quoted: msg })
  }
}
