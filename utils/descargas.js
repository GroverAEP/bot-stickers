import { FFMPEG_PATH as FFMPEG } from '../setup.js'
import { spawn, execSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import config from '../config.js'

/**
 * Detecta fuentes de cookies para yt-dlp:
 * 1) Archivo cookies.txt en la raíz del bot (útil para Termux / VPS).
 * 2) Navegador configurado en config.navegadorCookies.
 * 3) Navegador detectado automáticamente en el sistema (Firefox, Chrome, Chromium, Brave, Edge).
 */
export function detectarArgumentosCookies() {
  const rutaCookies = path.resolve('cookies.txt')
  if (fs.existsSync(rutaCookies)) {
    return ['--cookies', rutaCookies]
  }

  const navegadorCfg = config.navegadorCookies?.trim()?.toLowerCase()
  if (navegadorCfg) {
    return ['--cookies-from-browser', navegadorCfg]
  }

  // Búsqueda automática de navegadores compatibles instalados
  const navegadores = ['firefox', 'chrome', 'chromium', 'brave', 'edge', 'opera', 'vivaldi']
  for (const nav of navegadores) {
    try {
      const existe = execSync(`which ${nav} 2>/dev/null`).toString().trim()
      if (existe) {
        return ['--cookies-from-browser', nav]
      }
    } catch {}
  }

  return []
}

/**
 * Descarga el video de un enlace con yt-dlp priorizando TikTok, YouTube e
 * Instagram. Intenta primero con cookies del navegador y formato adaptativo.
 */
export async function descargarVideoUrl(url) {
  const cookieArgs = detectarArgumentosCookies()

  // Intentos de descarga: primero con cookies (si están disponibles), luego sin ellas si fallara
  const planes = [
    ...(cookieArgs.length > 0 ? [{ usarCookies: true }] : []),
    { usarCookies: false }
  ]

  const formatos = [
    ['-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b', '--merge-output-format', 'mp4'],
    ['-f', 'bestvideo*+bestaudio/best', '--merge-output-format', 'mp4'],
    ['-f', 'b']
  ]

  for (const plan of planes) {
    for (const formato of formatos) {
      const res = await ejecutarYtDlpVideo(url, formato, plan.usarCookies ? cookieArgs : [])
      if (res && res.length > 0) return res
    }
  }

  return null
}

function ejecutarYtDlpVideo(url, formatoArgs, cookieArgs = []) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)

    const limpiar = (res) => {
      for (const ext of ['mp4', 'mkv', 'webm', 'mp3', 'm4a']) {
        try {
          const f = path.join(os.tmpdir(), `ytdl_vid_${id}.${ext}`)
          if (fs.existsSync(f)) fs.unlinkSync(f)
        } catch {}
      }
      resolve(res)
    }

    const outTemplate = path.join(os.tmpdir(), `ytdl_vid_${id}.%(ext)s`)
    const args = [
      '--ffmpeg-location', FFMPEG,
      '--no-playlist',
      '--no-warnings',
      '--no-check-certificates',
      '--geo-bypass',
      '--retries', '3',
      '--socket-timeout', '20',
      '--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      ...cookieArgs,
      ...formatoArgs,
      '-o', outTemplate,
      url
    ]

    const ytdl = spawn('yt-dlp', args, { stdio: ['ignore', 'ignore', 'ignore'] })

    ytdl.on('error', () => limpiar(null))
    ytdl.on('close', (code) => {
      try {
        if (code === 0) {
          for (const ext of ['mp4', 'mkv', 'webm']) {
            const f = path.join(os.tmpdir(), `ytdl_vid_${id}.${ext}`)
            if (fs.existsSync(f) && fs.statSync(f).size > 0) {
              return limpiar(fs.readFileSync(f))
            }
          }
        }
      } catch {}
      limpiar(null)
    })
  })
}

/**
 * Descarga solo el audio de un enlace con yt-dlp y lo convierte a MP3.
 */
export async function descargarAudioUrl(url, { maxMb = 60 } = {}) {
  const cookieArgs = detectarArgumentosCookies()
  const planes = [
    ...(cookieArgs.length > 0 ? [{ usarCookies: true }] : []),
    { usarCookies: false }
  ]

  const formatos = [
    ['-f', 'ba/b'],
    ['-f', 'b']
  ]

  for (const plan of planes) {
    for (const formato of formatos) {
      const res = await ejecutarYtDlpAudio(url, formato, plan.usarCookies ? cookieArgs : [], maxMb)
      if (res && res.length > 0) return res
    }
  }

  return null
}

function ejecutarYtDlpAudio(url, formatoArgs, cookieArgs = [], maxMb = 60) {
  return new Promise((resolve) => {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    const finalMp3 = path.join(os.tmpdir(), `ytdl_audio_${id}.mp3`)

    const limpiar = (res) => {
      try { if (fs.existsSync(finalMp3)) fs.unlinkSync(finalMp3) } catch {}
      resolve(res)
    }

    const outTemplate = path.join(os.tmpdir(), `ytdl_audio_${id}.%(ext)s`)
    const args = [
      '--ffmpeg-location', FFMPEG,
      '--no-playlist',
      '--no-warnings',
      '--no-check-certificates',
      '--geo-bypass',
      '--retries', '3',
      '--socket-timeout', '20',
      '-x',
      '--audio-format', 'mp3',
      '--audio-quality', '4',
      '--max-filesize', `${maxMb}M`,
      '--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      ...cookieArgs,
      ...formatoArgs,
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
      limpiar(null)
    })
  })
}
