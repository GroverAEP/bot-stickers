# 🤖 Bot de WhatsApp — Stickers & Multimedia

Bot personal multifuncional para WhatsApp basado en [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys). Diseñado para operar en modo privado (tu chat personal "Tú") o en grupos, con soporte nativo para **stickers con audio (Sound Stickers)**, stickers con relación de aspecto natural, descargas de medios (`yt-dlp`), edición de video y más.

> [!NOTE]
> Compatible con **PC (Linux/macOS/Windows)**, **VPS** y **Termux (Android ARM64)** sin dependencias nativas de C++.

---

## ✨ Características Principales

- 🎵 **Sound Stickers** — Crea stickers animados de hasta 5 minutos con audio embebido reproducible en WhatsApp.
- 📐 **Relación de aspecto inteligente** — Modo `aspect` (proporción natural), `crop` (1:1) o `full` (con márgenes).
- 📥 **Descargas multimedia** — Extrae MP3 de videos o descarga audio/video desde enlaces (YouTube, TikTok, Instagram, etc.) vía `yt-dlp`.
- 🔇 **Silenciar / Separar** — Elimina el audio de un video (`.mute`) o sepáralo en video mudo + MP3 (`.separar`).
- ⚡ **Control de velocidad** — Modifica la velocidad de videos entre 1.0x y 3.0x (`.cv`).
- 🖼️ **Foto + Audio → Video** — Une una imagen con un audio para crear un MP4 (`.vimg`).
- 🎞️ **Fusionar audio en video** — Reemplaza o mezcla el audio de un video (`.vaudio`), o inserta un segundo audio en un punto/rango específico (`.adub`).
- 📤 **Extraer Sound Sticker** — Convierte un sticker con audio de vuelta a MP4 con sonido (`.vs`).
- 📲 **Compatible con Termux** — Sin `sharp` ni módulos nativos. Solo FFmpeg + Node.js.

---

## 📖 Comandos

El prefijo por defecto es `.` (configurable en `config.js`).

### 🏷️ Stickers

| Comando | Alias | Descripción |
| :--- | :--- | :--- |
| `.s` | `.sticker` | Convierte imagen, video o GIF a sticker. Modos: `aspect`, `crop`, `full`. |
| `.mix` | `.sa`, `.sticker-audio` | Crea un **Sound Sticker** (sticker animado con sonido) a partir de un video. |
| `.mixcolor` | `.mixc`, `.coloraudio` | Crea un Sound Sticker con un ecualizador multicolor que se anima con el audio. |

### 📥 Descargas y Edición

| Comando | Alias | Descripción |
| :--- | :--- | :--- |
| `.audio` | `.mp3`, `.tomp3` | Extrae audio MP3 de un video o descarga desde un enlace. |
| `.video` | `.v` | Descarga video desde URL o convierte sticker animado a MP4. |
| `.mute` | `.silenciar`, `.sin-audio` | Elimina la pista de audio de un video. |
| `.separar` | `.split` | Separa un video en video mudo (MP4) + pista de audio (MP3). |
| `.cv` | `.velocidad`, `.speed` | Cambia la velocidad del video y su audio (1.0x – 3.0x). |
| `.vimg` | `.imgvideo`, `.fotoaudio` | Une una foto y un audio para crear un video MP4. |
| `.vaudio` | `.merge`, `.fusionar` | Fusiona o reemplaza el audio de un video. Usa `.vaudio mix` para mezclar. |
| `.adub` | `.insertaraudio`, `.iaudio` | Inserta un segundo audio en un punto o rango del video. Ej: `.adub 5` o `.adub 5-15`. |
| `.vs` | `.vsa`, `.desmix`, `.stickervideo` | Extrae un Sound Sticker a MP4 con audio. |

### ℹ️ Información

| Comando | Alias | Descripción |
| :--- | :--- | :--- |
| `.help` | `.menu`, `.ayuda` | Muestra la lista de comandos disponibles en el chat. |

---

## 📱 Instalación en Termux (Android)

> [!IMPORTANT]
> Descarga Termux desde [F-Droid](https://f-droid.org/packages/com.termux/) o su [repositorio oficial de GitHub](https://github.com/termux/termux-app/releases). **NO uses la versión de Google Play Store**, está desactualizada.

### 1. Actualizar paquetes

```bash
pkg update && pkg upgrade -y
```

### 2. Otorgar permisos de almacenamiento (opcional)

```bash
termux-setup-storage
```

### 3. Instalar dependencias

```bash
pkg install git nodejs-lts ffmpeg python -y
pip install -U yt-dlp
```

> [!NOTE]
> `ffmpeg` se instala desde los repos de Termux. El bot lo detecta automáticamente. `yt-dlp` es opcional (solo necesario para descargas desde enlaces).

> [!NOTE]
> La instalación omite los *peer dependencies* opcionales de Baileys, incluido `sharp`, que no tiene binario compatible con Android/Termux ARM64. También evita scripts de terceros: el bot no los necesita.

### 4. Clonar e instalar

```bash
git clone https://github.com/GroverAEP/bot-stickers.git
cd bot-stickers
npm ci --ignore-scripts --omit=peer
```

### 5. Configurar (opcional)

```bash
nano config.js
```

- Para vincular por **código de 8 dígitos** en lugar de QR, escribe tu número en `numeroParaCodigo` (ej: `'51999999999'`).
- Guarda con `Ctrl + O` → `Enter` → `Ctrl + X`.

### 6. Iniciar el bot

```bash
npm start
```

Al iniciar, `##Citeva~Bot##` te pedirá elegir entre QR o número telefónico. Si eliges número, ingrésalo con código de país, sin `+` ni espacios (ej.: `51999999999`). WhatsApp mostrará la opción para ingresar el código de vinculación.

> [!TIP]
> **Evitar que Android cierre Termux:** ejecuta `termux-wake-lock` y desactiva la optimización de batería para Termux en los ajustes del teléfono.

---

## 💻 Instalación en Linux / macOS / Windows

### Requisitos

- [Node.js](https://nodejs.org/) v20+
- [Git](https://git-scm.com/)
- [FFmpeg](https://ffmpeg.org/) instalado en el sistema
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) (opcional, para descargas desde enlaces)

### Pasos

```bash
git clone https://github.com/GroverAEP/bot-stickers.git
cd bot-stickers
npm ci --ignore-scripts --omit=peer
npm start
```

Para limpiar la sesión y reconectar:

```bash
npm run reset
npm start
```

---

## ⚙️ Configuración

Edita `config.js` para personalizar el bot:

```javascript
export default {
  prefijo: '.',               // Prefijo de comandos
  pack: 'Citeva',             // Nombre del paquete de stickers
  autor: 'Citeva',            // Autor del sticker
  soloMiChat: true,           // true = solo responde en tu chat personal
  numeroParaCodigo: '',       // Número para vincular por código (ej: '51999999999')
  debug: false,               // Logs detallados en consola
  enviarAudio: true,          // Enviar audio del video después del sticker (.s)
  maxSegundos: 300,           // Duración máxima de video (segundos)
  audioStickerSegundos: 300,  // Máximo de audio en Sound Stickers (segundos)
  calidadSticker: 40,         // Calidad WebP (0-100, menor = más liviano)
  fpsSticker: 12,             // FPS fijo de stickers animados (1-30)
  modoAspecto: 'aspect'       // 'aspect' | 'crop' | 'full'
}
```

> [!NOTE]
> Los metadatos de cada sticker (paquete y autor) están fijados como **Citeva** dentro del bot, por lo que no se modifican desde `config.js`.

---

## 🏗️ Estructura del Proyecto

```
bot-stickers/
├── index.js              # Punto de entrada, conexión con Baileys
├── config.js             # Configuración del bot
├── setup.js              # Verificación de FFmpeg del sistema
├── comandos/
│   ├── sticker.js        # .s — crear stickers
│   ├── mix.js            # .mix — Sound Stickers
│   ├── mixcolor.js       # .mixcolor — Sound Sticker con ecualizador
│   ├── audio.js          # .audio — extraer/descargar audio
│   ├── video.js          # .video — descargar/convertir video
│   ├── mute.js           # .mute — silenciar video
│   ├── separar.js        # .separar — separar video y audio
│   ├── cv.js             # .cv — cambiar velocidad
│   ├── vimg.js           # .vimg — foto + audio → video
│   ├── vaudio.js         # .vaudio — fusionar audio en video
│   ├── adub.js           # .adub — insertar audio en punto/rango
│   ├── vs.js             # .vs — extraer Sound Sticker a MP4
│   └── help.js           # .help — menú de ayuda
└── utils/
    ├── sticker-maker.js  # Creador de stickers (node-webpmux + FFmpeg)
    └── sound-sticker.js  # Protocolo Sound Sticker (campo 26/134)
```

---

## 🧩 Notas Técnicas

- **Sin dependencias nativas:** Se eliminaron `sharp` y `wa-sticker-formatter` para garantizar compatibilidad con Termux ARM64. Los stickers se crean con FFmpeg + `node-webpmux` (100% JavaScript puro).
- **Sound Stickers:** Baileys no decodifica el campo 26 (`AudioMessage`) de `StickerMessage` ni el campo 134 de `Message`. El módulo `utils/sound-sticker.js` parchea `StickerMessage.decode` para extraer y cachear el audio automáticamente.
- **FFmpeg:** el bot usa exclusivamente el FFmpeg del sistema (`ffmpeg` en PATH). En Termux, instálalo con `pkg install ffmpeg`; esto evita binarios precompilados incompatibles con Android ARM64.

---

## 📄 Licencia

Este proyecto está bajo la licencia [MIT](LICENSE).
