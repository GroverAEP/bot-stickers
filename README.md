# 🤖 Bot de WhatsApp (Baileys) - Stickers & Multimedia

Bot personal multifuncional para WhatsApp basado en [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys). Diseñado para operar en modo privado (tu chat personal "Tú") o en grupos, con soporte nativo para **stickers con audio (Sound Stickers)**, stickers con relación de aspecto natural, descargas de medios (`yt-dlp`), edición de video y más.

---

## ✨ Características Principales

- 🎵 **Sound Stickers (Stickers con Sonido):** Crea stickers animados de hasta 300 segundos (5 minutos) con audio embebido reproducible en WhatsApp.
- 📐 **Relación de aspecto inteligente:** Modo `aspect` sin franjas vacías (respeta la proporción natural de la imagen/video), modo `crop` (1:1) o `full`.
- 📥 **Descarga y extracción multimedia:** Extrae MP3 de videos de WhatsApp o descarga audio y video directamente desde enlaces (YouTube, TikTok, Instagram, etc.).
- 🔇 **Silenciar y Separar:** Elimina pistas de audio instantáneamente (`.mute`) o separa un video en video mudo + MP3 (`.separar`).
- ⚡ **Control de Velocidad:** Modifica la velocidad de reproducción de videos y su audio sincronizado entre `1.0x` y `3.0x` (`.cv`).
- 🖼️ **Generador de Video (Foto + Audio):** Une una imagen estática con una nota de voz o enlace de audio para crear un video MP4 (`.vimg`).
- 📲 **Compatible con PC, VPS y Termux (Android).**

---

## 📱 Instalación en Termux (Android)

Puedes ejecutar este bot 24/7 directamente en tu teléfono Android utilizando la aplicación **Termux**.

> [!IMPORTANT]
> Descarga Termux desde [F-Droid](https://f-droid.org/packages/com.termux/) o su repositorio oficial de GitHub. **NO utilices la versión de Google Play Store**, ya que está desactualizada y no permite instalar paquetes.

### Paso 1: Actualizar paquetes del sistema
Abre Termux y ejecuta:
```bash
pkg update && pkg upgrade -y
```

### Paso 2: Otorgar permisos de almacenamiento (opcional)
```bash
termux-setup-storage
```

### Paso 3: Instalar dependencias necesarias (Node.js, Git, FFmpeg y Python)
```bash
pkg install git nodejs-lts ffmpeg python -y
pip install -U yt-dlp
```

### Paso 4: Clonar el repositorio
```bash
git clone https://github.com/GroverAEP/bot-stickers.git
cd bot-stickers
```

### Paso 5: Instalar dependencias de Node.js
```bash
npm install
```

### Paso 6: Configuración
Edita el archivo `config.js` si deseas vincular mediante código de 8 dígitos en lugar del código QR:
```bash
nano config.js
```
- Para vincular por código, coloca tu número telefónico en `numeroParaCodigo` (ejemplo: `'51999999999'`).
- Presiona `Ctrl + O` luego `Enter` para guardar, y `Ctrl + X` para salir de nano.

### Paso 7: Iniciar el bot
```bash
npm start
```
Escanea el código QR en **WhatsApp > Dispositivos vinculados > Vincular un dispositivo**, o ingresa el código de 8 dígitos en las notificaciones de WhatsApp.

> [!TIP]
> **Evitar que Android cierre Termux en segundo plano:**
> Ejecuta en Termux `termux-wake-lock` y asegúrate de desactivar la "Optimización de batería" para la app Termux en los ajustes de tu teléfono.

---

## 💻 Instalación en Linux / macOS / Windows (VPS o PC)

### Requisitos previos
- [Node.js](https://nodejs.org/) v18 o superior.
- [Git](https://git-scm.com/).
- [FFmpeg](https://ffmpeg.org/) (incluido automáticamente vía `ffmpeg-static` o del sistema).
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) (opcional, para descargas desde enlaces).

### Pasos de ejecución:
```bash
# 1. Clonar el repositorio
git clone https://github.com/GroverAEP/bot-stickers.git
cd bot-stickers

# 2. Instalar dependencias
npm install

# 3. Iniciar el bot
npm start
```

Si necesitas limpiar la sesión para reconectar o solucionar errores de sesión:
```bash
npm run reset
npm start
```

---

## 📖 Comandos Disponibles

El prefijo por defecto es `.` (configurable en `config.js`).

### 🏷️ Stickers
| Comando | Alias | Descripción | Ejemplo de Uso |
| :--- | :--- | :--- | :--- |
| `.s` | `.sticker` | Convierte imagen, video o GIF a sticker. | Envía o cita una imagen con `.s` (aspecto natural), `.s crop` (cuadrado 1:1) o `.s full`. |
| `.mix` | `.sa`, `.sticker-audio` | Crea un **Sound Sticker** (sticker animado con sonido). | Responde a un video con `.mix` o envía un video con `.mix` como pie de foto. |

### 📥 Descargas y Multimedia
| Comando | Alias | Descripción | Ejemplo de Uso |
| :--- | :--- | :--- | :--- |
| `.audio` | `.mp3`, `.tomp3` | Extrae audio a MP3 de un video o descarga de enlace. | Responde a un video con `.audio` o escribe `.audio <enlace>` |
| `.video` | `.v` | Descarga video desde URL o convierte stickers animados a MP4. | Responde a un sticker con `.video` o escribe `.video <enlace>` |
| `.mute` | `.silenciar`, `.sin-audio` | Elimina completamente la pista de audio de un video. | Responde a cualquier video con `.mute` |
| `.separar` | `.split` | Separa un video en video mudo (MP4) y pista de audio (MP3). | Responde a cualquier video con `.separar` |
| `.cv` | `.velocidad`, `.speed` | Modifica la velocidad del video y su audio (1.0x a 3.0x). | Responde a un video con `.cv 1.2`, `.cv 1.5`, `.cv 2.0`, `.cv 3.0` |
| `.vimg` | `.imgvideo`, `.fotoaudio` | Une una foto y un audio creando un video con la duración del audio. | Envía una foto con `.vimg` citando un audio, o cita una foto con `.vimg <enlace>` |
| `.vaudio` | `.merge`, `.fusionar` | Fusiona o reemplaza el audio de un video (soporta enlaces y mezclar). | Envía un video con `.vaudio` citando un audio, o `.vaudio mix` |
| `.adub` | `.insertaraudio`, `.iaudio` | Inserta un segundo audio en un segundo o rango específico del video. | Envía un video con `.adub 5` (desde seg 5) o `.adub 5-15` (rango 5s a 15s) |
| `.vs` | `.vsa`, `.desmix`, `.stickervideo` | Extrae el video y audio de un Sound Sticker a MP4 con sonido. | Responde a un sticker con audio con `.vs` |

### ℹ️ Información
| Comando | Alias | Descripción |
| :--- | :--- | :--- |
| `.help` | `.menu`, `.ayuda` | Muestra la lista interactiva de comandos en el chat. |

---

## ⚙️ Configuración (`config.js`)

```javascript
export default {
  prefijo: '.',                 // Prefijo de comandos (ej: '.')
  pack: 'Citeva',               // Nombre del paquete de stickers
  autor: 'Citeva',              // Autor del sticker
  soloMiChat: true,             // true = solo responde en tu propio chat ("Tú")
  numeroParaCodigo: '',         // Número para vinculación por código (ej: '51999999999')
  debug: false,                 // Mostrar logs detallados en consola
  maxSegundos: 300,             // Duración máxima de video para stickers estándar
  audioStickerSegundos: 300,    // Segundos de audio incluidos en stickers con sonido
  calidadSticker: 40,           // Calidad de compresión WebP
  modoAspecto: 'aspect'         // 'aspect' (natural), 'crop' (1:1), 'full' (con márgenes)
}
```

---

## 🧩 Compatibilidad con Baileys

Actualmente, Baileys está actualizado a **7.0.0-rc14**. El módulo `utils/sound-sticker.js` provee la capa de protocolo para la codificación y decodificación de mensajes `Message.134` (Sound Stickers de WhatsApp), permitiendo enviar y reproducir audio sincronizado en clientes oficiales de Android e iOS.

---

## 📄 Licencia

Este proyecto está bajo la licencia [MIT](LICENSE).
