import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'

/**
 * Descarga el video de un enlace con yt-dlp priorizando TikTok, YouTube e
 * Instagram. Prueba varias combinaciones de formato para que el enlace se
 * resuelva aunque el sitio solo exponga una pista combinada.
 */
export function descargarVideoUrl(url) {
  const intentos = [
    // Preferimos MP4 (TikTok/Instagram suelen entregarlo directo).
    ['-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b', '--merge-output-format', 'mp4'],
    // Sin forzar extensión: deja que yt-dlp elija y mezcle lo mejor.
    ['-f', 'bestvideo*+bestaudio/best', '--merge-output-format', 'mp4'],
    // Último recurso: un único archivo disponible.
    ['-f', 'b']
  ]

  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const finalMp4 = () => path.join(os.tmpdir(), `ytdl_vid_${id}.mp4`)

    const limpiar = (res) => {
      for (const ext of ['mp4', 'mkv', 'webm', 'mp3', 'm4a']) {
        try {
          const f = path.join(os.tmpdir(), `ytdl_vid_${id}.${ext}`)
          if (fs.existsSync(f)) fs.unlinkSync(f)
        } catch {}
      }
      resolve(res)
    }

    const probar = (indice) => {
      if (indice >= intentos.length) return limpiar(null)

      const outTemplate = path.join(os.tmpdir(), `ytdl_vid_${id}.%(ext)s`)
      const args = [
        '--ffmpeg-location', FFMPEG,
        '--no-playlist',
        '--no-warnings',
        '--retries', '3',
        '--socket-timeout', '20',
        '--merge-output-format', 'mp4',
        ...intentos[indice],
        '-o', outTemplate,
        url
      ]

      const ytdl = spawn('yt-dlp', args, { stdio: ['ignore', 'ignore', 'ignore'] })

      ytdl.on('error', () => limpiar(null))
      ytdl.on('close', (code) => {
        try {
          if (code === 0) {
            // yt-dlp puede haber creado mp4/mkv/webm: tomamos el que exista.
            for (const ext of ['mp4', 'mkv', 'webm']) {
              const f = path.join(os.tmpdir(), `ytdl_vid_${id}.${ext}`)
              if (fs.existsSync(f) && fs.statSync(f).size > 0) {
                return limpiar(fs.readFileSync(f))
              }
            }
          }
        } catch {}
        // Reintenta con el siguiente formato.
        probar(indice + 1)
      })
    }

    probar(0)
  })
}

/**
 * Descarga solo el audio de un enlace con yt-dlp y lo convierte a MP3.
 * Funciona con YouTube, TikTok, Instagram y la mayoría de sitios.
 */
export function descargarAudioUrl(url, { maxMb = 60 } = {}) {
  const intentos = [
    ['-f', 'ba/b'],
    ['-f', 'b']
  ]

  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const finalMp3 = path.join(os.tmpdir(), `ytdl_audio_${id}.mp3`)

    const limpiar = (res) => {
      try { if (fs.existsSync(finalMp3)) fs.unlinkSync(finalMp3) } catch {}
      resolve(res)
    }

    const probar = (indice) => {
      if (indice >= intentos.length) return limpiar(null)

      const outTemplate = path.join(os.tmpdir(), `ytdl_audio_${id}.%(ext)s`)
      const args = [
        '--ffmpeg-location', FFMPEG,
        '--no-playlist',
        '--no-warnings',
        '--retries', '3',
        '--socket-timeout', '20',
        '-x',
        '--audio-format', 'mp3',
        '--audio-quality', '4',
        '--max-filesize', `${maxMb}M`,
        ...intentos[indice],
        '-o', outTemplate,
        url
      ]

      const ytdl = spawn('yt-dlp', args, { stdio: ['ignore', 'ignore', 'ignore'] })

      ytdl.on('error', () => limpiar(null))
      ytdl.on('close', (code) => {
        try {
          if (code === 0 && fs.existsSync(finalMp3) && fs.statSync(finalMp3).size > 0) {
            return limpiar(fs.readFileSync(finalMp3))
          }
        } catch {}
        probar(indice + 1)
      })
    }

    probar(0)
  })
}
