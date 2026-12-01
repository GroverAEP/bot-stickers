import http from 'node:http'
import express from 'express'
import multer from 'multer'
import { WebSocketServer } from 'ws'

const PORT = Number(process.env.PORT || 3000)
const API_TOKEN = process.env.API_TOKEN || 'citeva-dev-token'

const app = express()
app.use(express.json())

const upload = multer({ storage: multer.memoryStorage() })
const startedAt = Date.now()

let state = {
  connected: true,
  state: 'connected',
  number: '+51928250746',
  version: '2.4.0-mock',
  qr: null,
  settingsGlobal: {
    prefijo: '.',
    atajo: '.',
    soloMiChat: true,
    permitirPropietarioEnOtrosChats: true,
    permitirPropietarioEnGrupos: true,
    enviarAudio: true,
    maxSegundos: 300,
    audioStickerSegundos: 300,
    packSegundos: 5,
    calidadSticker: 40,
    fpsSticker: 12,
    modoAspecto: 'aspect',
    votos: 15,
    minutos: 60,
    accesoMinutos: 60,
    revisionMinutos: 5,
    avisos: false
  },
  settingsGrupos: {},
  accesos: [
    {
      chat: '1234567890-123456@g.us',
      chatName: 'Grupo Citeva Stickers',
      isGroup: true,
      users: [
        {
          jid: '51987654321@s.whatsapp.net',
          name: 'Carlos',
          expiresAt: new Date(Date.now() + 12 * 60 * 1000).toISOString()
        }
      ]
    }
  ],
  results: [],
  logs: [
    {
      id: 'log_init',
      level: 'info',
      message: 'Servidor mock Citeva iniciado correctamente',
      ts: Math.floor(Date.now() / 1000),
      source: 'mock-backend'
    }
  ],
  metrics: {
    messages: 245,
    commands: 42,
    stickers: 18,
    errors: 0,
    cpu: 12.5,
    ram: 340
  }
}

const chats = [
  { jid: '51928250746@s.whatsapp.net', name: 'Tú (Chat personal)', isGroup: false },
  { jid: '1234567890-123456@g.us', name: 'Grupo Citeva Stickers', isGroup: true, participantsCount: 28 },
  { jid: '9876543210-654321@g.us', name: 'Edición y Clips', isGroup: true, participantsCount: 14 }
]

const commands = [
  { name: 's', aliases: ['sticker'], area: 'Stickers', description: 'Convierte imagen o video a sticker.', parameters: '[aspect|crop|full]', example: '.s crop', mediaType: 'image_or_video' },
  { name: 'mix', aliases: ['sa'], area: 'Stickers', description: 'Crea Sound Sticker desde video.', parameters: '[aspect|crop|full]', example: '.mix', mediaType: 'image_or_video' },
  { name: 'cortar', aliases: ['trim'], area: 'Edición', description: 'Recorta un video entre dos tiempos.', parameters: '<inicio> [fin]', example: '.cortar 5 15', mediaType: 'image_or_video', requiresArgs: true },
  { name: 'dividir', aliases: ['partes'], area: 'Edición', description: 'Divide video en 2-10 partes.', parameters: '<2-10>', example: '.dividir 3', mediaType: 'image_or_video', requiresArgs: true },
  { name: 'girar', aliases: ['rotar'], area: 'Edición', description: 'Rota o voltea video.', parameters: '<90|180|270|espejo|vertical>', example: '.girar 90', mediaType: 'image_or_video', requiresArgs: true },
  { name: 'packn', aliases: ['pack'], area: 'Stickers', description: 'Pack sin audio desde enlaces.', parameters: '<url1>-<url2>', example: '.packn https://youtu.be/a-https://youtu.be/b', mediaType: 'links', requiresArgs: true },
  { name: 'packa', aliases: ['packaudio'], area: 'Stickers', description: 'Stickers con audio desde enlaces.', parameters: '<url1>-<url2>', example: '.packa https://youtu.be/a', mediaType: 'links', requiresArgs: true },
  { name: 'voz', aliases: ['stt'], area: 'IA / Voz', description: 'Transcribe audio con Whisper + Ollama.', parameters: '[limpio|resumen|estado]', example: '.voz resumen', mediaType: 'audio' },
  { name: 'help', aliases: ['menu'], area: 'Información', description: 'Muestra los comandos disponibles.', parameters: '', example: '.help' }
]

function authMiddleware(req, res, next) {
  if (!API_TOKEN) return next()
  const auth = req.headers.authorization || ''
  if (auth === `Bearer ${API_TOKEN}`) return next()
  return res.status(401).json({ error: 'Token Bearer inválido o ausente' })
}

app.use('/api', authMiddleware)

function uptimeSec() {
  return Math.floor((Date.now() - startedAt) / 1000)
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    version: state.version,
    uptime: uptimeSec(),
    prefix: state.settingsGlobal.prefijo,
    number: state.number,
    activeCommands: commands.length
  })
})

app.get('/api/status', (_req, res) => {
  res.json({
    connected: state.connected,
    state: state.state,
    number: state.number,
    uptime: uptimeSec(),
    version: state.version,
    prefix: state.settingsGlobal.prefijo,
    activeCommands: commands.length,
    sessionActive: state.connected,
    qr: state.qr,
    metrics: state.metrics,
    disk: { usedPercent: 38.4, freeGb: 26.2 },
    hourlyActivity: [
      { hour: '18h', messages: 32, commands: 8 },
      { hour: '19h', messages: 54, commands: 15 },
      { hour: '20h', messages: 49, commands: 12 },
      { hour: '21h', messages: 71, commands: 21 }
    ],
    services: {
      FFmpeg: { available: true, detail: 'v7.1 listo' },
      'yt-dlp': { available: true, detail: 'Disponible' },
      Ollama: { available: true, detail: 'gemma3:1b' },
      'Hugging Face': { available: true, detail: 'whisper-base q8' }
    }
  })
})

app.get('/api/qr', (_req, res) => {
  state.connected = false
  state.state = 'awaiting_qr'
  state.qr = `CITEVA-MOCK-QR-${Date.now()}`
  broadcast('qr', { qr: state.qr })
  res.json({ qr: state.qr })
})

app.post('/api/restart', (_req, res) => {
  state.connected = true
  state.state = 'connected'
  state.qr = null
  broadcast('status', { connected: true, number: state.number, uptime: uptimeSec() })
  pushLog('warn', 'Proceso reiniciado vía API', 'system')
  res.json({ ok: true })
})

app.post('/api/logout', (_req, res) => {
  state.connected = false
  state.state = 'awaiting_qr'
  state.qr = `CITEVA-NEW-QR-${Date.now()}`
  broadcast('qr', { qr: state.qr })
  pushLog('warn', 'Sesión WhatsApp cerrada vía API', 'baileys')
  res.json({ ok: true })
})

app.get('/api/commands', (_req, res) => res.json(commands))
app.get('/api/chats', (_req, res) => res.json(chats))

app.post('/api/media', upload.single('file'), (req, res) => {
  const id = `media_${Date.now()}`
  res.json({
    mediaId: id,
    filename: req.file?.originalname || 'archivo',
    mimeType: req.file?.mimetype || 'application/octet-stream',
    sizeBytes: req.file?.size || 0
  })
})

app.post('/api/commands/run', (req, res) => {
  const { chat, command, args = [] } = req.body || {}
  const id = `run_${Date.now()}`
  const createdAt = new Date().toISOString()
  const queued = { id, status: 'queued', command, chat, args, createdAt }
  state.results.unshift(queued)
  state.metrics.commands += 1

  setTimeout(() => {
    const done = {
      ...queued,
      status: 'success',
      message: `Comando .${command} ejecutado en servidor mock.`,
      media: []
    }
    const idx = state.results.findIndex((r) => r.id === id)
    if (idx !== -1) state.results[idx] = done
    broadcast('command.result', done)
    pushLog('info', `Ejecutado .${command} ${args.join(' ')} en ${chat}`, 'commands')
  }, 500)

  res.json(queued)
})

app.get('/api/results', (_req, res) => res.json(state.results))
app.get('/api/access', (_req, res) => res.json(state.accesos))

app.post('/api/access', (req, res) => {
  const { chat, jid } = req.body || {}
  let group = state.accesos.find((a) => a.chat === chat)
  if (!group) {
    group = { chat, chatName: chat, isGroup: String(chat).endsWith('@g.us'), users: [] }
    state.accesos.push(group)
  }
  group.users = group.users.filter((u) => u.jid !== jid)
  group.users.push({ jid, expiresAt: null })
  broadcast('access.updated', { chat, users: group.users })
  res.json({ ok: true })
})

app.delete('/api/access/:chat/:jid', (req, res) => {
  const { chat, jid } = req.params
  state.accesos = state.accesos
    .map((a) => (a.chat === chat ? { ...a, users: a.users.filter((u) => u.jid !== jid) } : a))
    .filter((a) => a.users.length > 0)
  broadcast('access.updated', { chat, users: [] })
  res.json({ ok: true })
})

app.delete('/api/access/:chat', (req, res) => {
  const { chat } = req.params
  state.accesos = state.accesos.filter((a) => a.chat !== chat)
  broadcast('access.updated', { chat, users: [] })
  res.json({ ok: true })
})

app.get('/api/settings', (req, res) => {
  const chat = req.query.chat
  if (!chat) return res.json(state.settingsGlobal)
  return res.json({ ...state.settingsGlobal, ...(state.settingsGrupos[chat] || {}), chat })
})

app.put('/api/settings', (req, res) => {
  const chat = req.query.chat || req.body?.chat
  if (!chat) {
    state.settingsGlobal = { ...state.settingsGlobal, ...req.body }
    return res.json(state.settingsGlobal)
  }
  state.settingsGrupos[chat] = { ...(state.settingsGrupos[chat] || {}), ...req.body, chat }
  return res.json({ ...state.settingsGlobal, ...state.settingsGrupos[chat] })
})

app.get('/api/logs', (req, res) => {
  const { level, since } = req.query
  const filtered = state.logs.filter((l) => {
    if (level && l.level !== level) return false
    if (since && l.ts < Number(since)) return false
    return true
  })
  res.json(filtered)
})

const server = http.createServer(app)
const wss = new WebSocketServer({ server, path: '/ws' })

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'status', data: { connected: state.connected, number: state.number, uptime: uptimeSec() } }))
  ws.on('message', (msg) => {
    try {
      const parsed = JSON.parse(String(msg))
      if (parsed.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong' }))
      }
    } catch {}
  })
})

function broadcast(type, data) {
  const payload = JSON.stringify({ type, data })
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(payload)
  }
}

function pushLog(level, message, source) {
  const entry = {
    id: `log_${Date.now()}`,
    level,
    message,
    ts: Math.floor(Date.now() / 1000),
    source
  }
  state.logs.unshift(entry)
  if (state.logs.length > 200) state.logs.length = 200
  broadcast('log', entry)
}

setInterval(() => {
  state.metrics.cpu = Number((10 + Math.random() * 8).toFixed(1))
  broadcast('metrics', state.metrics)
}, 10000)

server.listen(PORT, () => {
  console.log(`Citeva mock backend escuchando en http://0.0.0.0:${PORT}`)
})
