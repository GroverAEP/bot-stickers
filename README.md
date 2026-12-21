# 🤖 Bot de WhatsApp — Stickers & Multimedia

Bot personal multifuncional para WhatsApp basado en [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys). Diseñado para operar en modo privado (tu chat personal "Tú") o en grupos, con soporte nativo para **stickers con audio (Sound Stickers)**, stickers con relación de aspecto natural, descargas de medios (`yt-dlp`), edición de video y más.

> [!NOTE]
> Compatible con **PC (Linux/macOS/Windows)**, **VPS** y **Termux (Android ARM64)**. El núcleo (stickers y multimedia) funciona solo con Node.js + FFmpeg, sin dependencias nativas. El módulo opcional de IA (`.voz`) usa ONNX/Transformers.js.

---

## ✨ Características Principales

- 🎵 **Sound Stickers** — Crea stickers animados de hasta 5 minutos con audio embebido reproducible en WhatsApp.
- ✂️ **Partir Video en 2 Stickers con Audio** — Divide un video temporalmente (`.mixsplit`) en 2 stickers consecutivos con sus audios sincronizados (Parte 1 y 2).
- 🖼️ **Partir Video Horizontal [Izq / Der]** — Divide un video horizontalmente (`.mixlr`) en 2 stickers [Izquierda ◀ | ▶ Derecha] con audio, formando el video completo al unirse.
- 📐 **Relación de aspecto inteligente** — Modo `aspect` (proporción natural), `crop` (1:1) o `full` (con márgenes).
- 💎 **Mejorar calidad de stickers** — Re-codifica stickers en alta calidad, escala hasta 512 px y conserva animación, transparencia y audio (`.calidad`, `.hd`, `.nitido`).
- 🍪 **Descargas con Cookies de Navegador** — Extrae audio/video desde enlaces de YouTube, TikTok, Instagram con `yt-dlp` usando cookies de tu navegador local o `cookies.txt` para evitar bloqueos.
- 🐦 **Descargas de X/Twitter** — Obtén todas las imágenes y videos de una publicación pública con `.x <enlace>` (hasta 10 archivos por post).
- 🍥 **AnimeFLV** — Busca animes, consulta su ficha y obtén enlaces para ver o descargar episodios con `.anime` (integrado con `scraper.py` y Playwright).
- 🔇 **Silenciar / Separar** — Elimina el audio de un video (`.mute`) o sepáralo en video mudo + MP3 (`.separar`).
- ⚡ **Control de velocidad** — Modifica la velocidad de videos entre 1.0x y 3.0x (`.cv`).
- ✂️ **Edición de video** — Recorta entre segundos (`.cortar`), divide en partes iguales (`.dividir`) y gira o voltea (`.girar`).
- 🖼️ **Foto + Audio → Video** — Une una imagen con un audio para crear un MP4 (`.vimg`).
- 🎞️ **Fusionar audio en video** — Reemplaza o mezcla el audio de un video (`.vaudio`), o inserta un segundo audio en un punto/rango específico (`.adub`).
- 🎧 **Mezclar audios** — Superpone varias notas de voz o archivos de audio en un solo MP3, con la duración del audio más largo (`.audfusi`).
- 🔗 **Unir audios** — Concatena varias notas de voz o archivos de audio en orden (`.unir`).
- 🎼 **Separar voz e instrumental** — Divide una canción en dos pistas con Demucs (`.separarmusica`), y convierte la voz a Miku con RVC (`.cambiarvoz`).
- 📤 **Extraer Sound Sticker** — Convierte un sticker con audio de vuelta a MP4 con sonido (`.vs`).
- 🖼️🎬 **Sticker → Imagen/Video** — Convierte cualquier sticker a PNG (`.toimg`) o a MP4 incluyendo su audio si es Sound Sticker (`.tovideo`).
- 🎙️ **Transcripción de voz con IA** — Transcribe notas de voz, audios o videos con Whisper cuantizado de Hugging Face y procesa el texto con modelos pequeños de Ollama (`.voz`).
- 🧠 **Ollama local en Termux** — Inicia/detiene el servidor, descarga modelos ligeros y conversa con ellos sin depender de la nube (`.ollama`, `.chat`).
- 🔊 **IA que responde con voz** — Pregunta a Ollama y recibe la respuesta como nota de voz generada con Fish Audio (`.preguntar`).
- 🤖 **Respuestas automáticas** — El propietario puede activar por chat respuestas a menciones y citas del bot, en texto o en audio (`.auto`). Solo envía la respuesta final (texto o voz), sin mensajes de carga/progreso intermedios.
- 🪶 **IA ligera y configurable** — Prompt, límite de palabras, contexto, hilos de CPU y tiempo en memoria se ajustan con `.ajustes ia_*` para no saturar Termux.
- 🗣️ **Generación de voz (TTS)** — Convierte texto en notas de voz con un modelo MMS/VITS cuantizado de Hugging Face (`.decir`).
- 👁️ **Ver una vez** — Recupera imágenes, videos y audios de una sola visualización que estén disponibles en el chat (`.showme`).
- 🎵 **Sound Sticker desde enlace** — Descarga un video de YouTube/TikTok/Instagram y lo convierte en sticker con audio (`.mixlink`).
- 🔁 **Remix de audio** — Crea un Sound Sticker con el video y audio de TikTok, YouTube o Instagram, o cambia el sonido de cualquier sticker existente con `.remix <enlace>`.
- 🌐 **Traducción ES ↔ EN** — Traduce texto entre español e inglés, con dirección automática o forzada (`.traducir`).
- 🎮 **Juegos** — Dados, moneda y piedra-papel-tijera (`.dado`, `.moneda`, `.ppt`).
- 👾 **ROMs retro legales** — Busca juegos homebrew/open source de Game Boy y analiza ROMs `.gb`/`.gbc` que tú envíes (`.rom`).
- 🗳️ **Administración de grupos** — Encuestas de expulsión con `.kick` (15 votos "Sí" y una sola encuesta abierta por grupo).
- 🗄️ **Base de datos de usuarios y planes** — Esquema de grafo en Supabase para usuarios, roles, áreas, comandos y planes (ver [`supabase/`](supabase/)).
- 📲 **Compatible con Termux** — El núcleo de stickers usa solo FFmpeg + Node.js; la transcripción con IA es un módulo opcional.
- ✏️ **Progreso sin spam** — Los comandos que buscan, descargan o convierten medios editan un único mensaje de estado en lugar de enviar varios mensajes.
- 📱 **App móvil Flutter** — Prompt y especificación para generar una app de monitoreo y control remoto del bot ([`PROMPT-APP-FLUTTER.md`](PROMPT-APP-FLUTTER.md)).

---

## 📱 App móvil (Flutter)

En [`PROMPT-APP-FLUTTER.md`](PROMPT-APP-FLUTTER.md) está el **prompt completo**
para generar una aplicación Flutter que monitorea y controla el bot:

- Estado de conexión, QR y métricas en tiempo real.
- Consola de comandos con adjuntos de video/imagen/audio.
- Panel **Comandos en ejecución** en Termux: muestra los comandos que lanza la app y permite escribir uno propio para ejecutarlo dentro de la carpeta elegida.
- Bandeja de resultados con previsualización y descarga de medios.
- Administración de accesos y ajustes globales/por chat.
- Visor de logs y diagnóstico.
- Contrato REST/WebSocket, stack recomendado, pantallas y criterios de
  aceptación.

---

## 📖 Comandos

El prefijo por defecto es `.` (configurable en `config.js`).

Cuando el bot recibe un comando válido y autorizado, reacciona con **⏳** al mensaje mientras lo procesa. Al terminar cambia la reacción a **✅** si salió bien o a **❌** si falló.

### 🏷️ Stickers

| Comando | Alias | Descripción |
| :--- | :--- | :--- |
| `.s` | `.sticker` | Convierte imagen, video o GIF a sticker. Modos: `aspect`, `crop`, `full`. |
| `.mix` | `.sa`, `.sticker-audio` | Crea un **Sound Sticker** a partir de un video o GIF. Funciona con el video como pie de foto, citando un video/GIF o enviando el video y luego `.mix` (sin citar). Modos: `aspect`, `crop`, `full` o ratio `1:1`, `16:9`, `9:16`, etc. |
| `.mixsplit` | `.mix2`, `.partir`, `.splitmix` | Divide un video temporalmente a la mitad en **2 stickers animados con audio** (Parte 1 y Parte 2). |
| `.mixlr` | `.mixh`, `.partirlr`, `.mitades` | Divide un video horizontalmente en **2 stickers [Izquierda ◀ \| ▶ Derecha] con sonido**, que al unirse forman el video completo. |
| `.mixlink` | `.mixurl`, `.saurl` | Descarga un video de YouTube/TikTok/Instagram (o usa un video citado) y crea un **Sound Sticker**. |
| `.remix` | `.reemplazar`, `.cambiar-audio`, `.tiktok-audio` | Crea un Sound Sticker con el video/audio de TikTok, YouTube, Instagram u otra red, o reemplaza el audio de un sticker citado conservando su imagen/animación. |
| `.mixcolor` | `.mixc`, `.coloraudio` | Crea un Sound Sticker con un ecualizador multicolor que se anima con el audio. |
| `.fishmix` | `.fmix`, `.stickervoz` | Responde a un sticker, imagen, GIF o video con `.fishmix <texto>` y devuelve ese visual como **Sound Sticker** con una voz generada por Fish Audio. |
| `.ssa` | `.sticker-sound`, `.soundsticker` | Guarda un sticker, imagen o GIF en caché y luego lo fusiona con el audio de un audio o video citado para crear un Sound Sticker. La caché se limpia al enviar el resultado. Si el sticker dura más que el audio, se recorta en alta calidad a la duración del audio. Si es más corto o igual, se envía sin re-codificar (conserva calidad y FPS). No envía mensajes de estado: reacciona con ⚡ al guardar y con ✅ al fusionar. |
| `.quitarfondo` | `.sinfondo`, `.nofondo`, `.removerfondo`, `.bgremove` | Quita el fondo de una imagen o sticker (modelo Xenova/modnet) conservando transparencia y, si existe, el audio. |
| `.calidad` | `.hd`, `.mejorar`, `.upscale`, `.nitido`, `.sharp`, `.enfoque`, `.restaurar` | Mejora un sticker WebP: re-codifica en alta calidad, escala hasta 512 px, conserva transparencia/animación y el audio si es Sound Sticker. Acepta stickers, imágenes y videos. |
| `.pack` / `.packn` | `.stickerpack`, `.spack` | Crea un **pack de stickers sin audio** (hasta 15) a partir de enlaces separados por `-`. Acepta imágenes directas y videos de YouTube, TikTok, Instagram, etc. |
| `.packa` | `.packaudio`, `.packconaudio` | Crea hasta 15 **stickers con audio** extrayendo el sonido de los videos de los enlaces. Se envían como Sound Stickers individuales (WhatsApp no admite audio dentro de un pack nativo). |

#### Uso de `.packn` y `.packa`

```text
.packn https://youtu.be/xxxx-https://tiktok.com/xxxx-https://ejemplo.com/imagen.jpg
.packa https://youtu.be/xxxx-https://tiktok.com/xxxx
```

1. Envía hasta 15 enlaces separados por `-` (también se aceptan espacios o saltos de línea).
2. El bot descarga cada enlace y lo convierte en un sticker de 512 px. En `.packn` los videos se recortan a 5 segundos.
3. `.packn` envía un **pack nativo** de WhatsApp (si falla, manda los stickers individuales).
4. `.packa` usa la misma duración que `.mix`: el video hasta `maxSegundos` (300 s) y el audio hasta `audioStickerSegundos` (300 s). Envía **Sound Stickers** uno por uno, sin citar mensajes. Las imágenes o videos sin audio se envían sin sonido.
5. Los stickers usan la atribución fija **Citeva**.

#### Uso de `.ssa`

```text
.ssa        # respondiendo o citando un sticker, imagen o GIF: lo guarda en caché
.ssa        # respondiendo a un audio o video: crea el sticker con su audio
```

1. Cita o envía un sticker, una imagen o un GIF con `.ssa`; el bot lo guarda durante 30 minutos. Las imágenes se convierten automáticamente en sticker WebP estático y los GIF conservan su animación.
2. Responde a un audio o video con `.ssa`; el bot extrae el audio y lo fusiona con el sticker guardado.
3. Si el sticker animado es más largo que el audio, se recorta en alta calidad a la duración del audio. Si es más corto o igual, se envía **sin re-codificar**, conservando su calidad y FPS originales.
4. Al completarse el sticker se borran los mensajes usados (sticker/imagen, audio/video y comandos) y la caché de ese chat se limpia automáticamente.

#### Uso de `.remix`

```text
.remix https://vm.tiktok.com/XXXXXXX/       # crea el sticker con el video/audio del enlace
.remix crop https://www.tiktok.com/@usuario/video/123456
.remix https://youtu.be/xxxx                 # también acepta YouTube, Instagram, etc.
```

1. Si usas solo el enlace, el bot descarga el video y crea un **Sound Sticker** con su imagen y audio.
2. Si respondes a un **sticker**, imagen o video con `.remix <enlace>`, conserva ese visual y reemplaza su audio.
3. En el modo respuesta, el bot descarga solo el audio del enlace con `yt-dlp` (no el video completo).
4. Si el sticker es animado, el movimiento se repite hasta cubrir la duración del audio.
5. Si respondes a un **Sound Sticker**, su audio anterior se reemplaza por el nuevo.
6. Opciones de aspecto: `aspect` (por defecto), `crop` (1:1) o `full` (con márgenes).

> [!TIP]
> Para TikTok puedes usar el enlace corto (`vm.tiktok.com`) o el enlace completo del video. Si el audio es privado o requiere inicio de sesión, configura `cookies.txt` o `navegadorCookies` como en `.mixlink`.

> [!NOTE]
> Usa este comando solo con audio y contenido que tengas derecho a utilizar.

#### Uso de `.calidad`

```text
.hd                 # recalcula el sticker en alta calidad con enfoque suave
.nitido             # igual que .hd pero con más enfoque
.calidad suave      # solo mejora la codificación, sin enfoque
.calidad fuerte     # enfoque intenso para stickers borrosos
```

- Funciona respondiendo a un sticker, imagen o video.
- Conserva la transparencia y **todos los frames** de la animación (no la convierte en imagen fija).
- Si el sticker es un **Sound Sticker**, mantiene su audio.
- Escala hasta **512 px** (el máximo de WhatsApp). Los stickers estáticos intentan primero compresión sin pérdida; si pesan demasiado, bajan a calidad alta.
- No puede recuperar detalles que el sticker original ya perdió por la compresión de WhatsApp.

#### FPS originales y modo HD en `.mix`

```text
.mix fps             # conserva los FPS originales del video
.mix crop fps        # recorte 1:1 + FPS originales
.mix full fps        # con márgenes + FPS originales
.mix crop fps hd     # todo lo anterior + máxima calidad y enfoque
```

- Añadir la palabra `fps` usa la tasa de cuadros real del video (hasta 30 FPS).
- Añadir la palabra `hd` mantiene 512 px el mayor tiempo posible, sube la calidad de codificación y aplica enfoque para que el sticker se vea más nítido.
- `fps`, `crop` y `hd` se pueden combinar en cualquier orden.
- Si el sticker pesa demasiado, se reduce la resolución para respetar el límite de WhatsApp, pero se mantienen los FPS solicitados.
- El audio del video se conserva en todos los modos (Sound Sticker).
- Añadir un ratio como `1:1`, `16:9` o `9:16` (`.mix 16:9`) ajusta el sticker al cuadro indicado **sin recortar**, manteniendo todo el video visible y con la misma lógica de calidad/FPS.

#### Quitar fondo (`.quitarfondo`)

- Remueve el fondo usando el modelo de detección de fondo transparente.
- Funciona con imágenes y stickers (animados o estáticos).
- Los stickers animados se procesan por frames (por defecto 10 FPS / 60 frames).
- Si el origen es un Sound Sticker, conserva el audio adjunto.

### 📥 Descargas y Edición

| Comando | Alias | Descripción |
| :--- | :--- | :--- |
| `.audio` | `.mp3`, `.tomp3` | Extrae audio MP3 de un video o descarga desde un enlace. |
| `.video` | `.v`, `.mp4` | Descarga video desde URL sin límite de descarga o convierte sticker animado a MP4. Si WhatsApp rechaza el original, lo optimiza y reintenta. |
| `.x` | `.post`, `.tweet`, `.twitter` | Descarga todas las imágenes y videos de una publicación pública de X/Twitter (hasta 10 archivos). Ej: `.x https://x.com/usuario/status/1234567890`. |
| `.anime` | `.animeflv`, `.animes` | Busca anime, muestra su ficha y obtiene enlaces para ver o descargar episodios desde AnimeFLV. |
| `.mute` | `.silenciar`, `.sin-audio` | Elimina la pista de audio de un video. |
| `.separar` | `.split` | Separa un video en video mudo (MP4) + pista de audio (MP3). |
| `.cv` | `.velocidad`, `.speed` | Cambia la velocidad del video y su audio (1.0x – 3.0x). |
| `.cortar` | `.trim`, `.clip` | Recorta un video entre dos segundos. Ej: `.cortar 5 15`, `.cortar 10` (hasta el final) o `.cortar 1:30 2:00`. |
| `.dividir` | `.partes`, `.splitvideo` | Divide un video en 2–10 partes iguales. Ej: `.dividir 3`. |
| `.girar` | `.rotar`, `.voltear`, `.flip` | Gira o voltea un video: 90°, 180°, 270°, espejo o vertical. Ej: `.girar 270`, `.girar espejo`. |
| `.vimg` | `.imgvideo`, `.fotoaudio` | Une una foto y un audio para crear un video MP4. |
| `.vaudio` | `.merge`, `.fusionar` | Fusiona o reemplaza el audio de un video. Usa `.vaudio mix` para mezclar. |
| `.adub` | `.insertaraudio`, `.iaudio` | Inserta un segundo audio en un punto o rango del video. Ej: `.adub 5` o `.adub 5-15`. |
| `.audfusi` | `.audfusion`, `.audiofusi`, `.fusionaraudios`, `.fusionar-audios`, `.mezclaraudios`, `.superponeraudios`, `.mergeaudios` | Mezcla varios audios en un solo MP3: todos suenan al mismo tiempo y el resultado dura lo que el audio más largo. Usa los audios recientes del chat o cita uno. Ej: `.audfusi`, `.audfusi 2`. |
| `.unir` | `.uniraudio`, `.uniraudios`, `.juntar`, `.juntaraudios`, `.concatenaraudios`, `.pegaraudios` | Une varios audios en orden, uno después de otro (no los superpone). Ej: `.unir`, `.unir 2`. |
| `.separarmusica` | `.sepmusica`, `.stems`, `.vozinstrumental`, `.instrumental`, `.separarvoz`, `.separarvoces`, `.separarcancion` | Separa una canción o audio en dos pistas: voz e instrumental (Demucs). |
| `.cambiarvoz` | `.changevoice`, `.cvoz`, `.rvoz`, `.vozcambio`, `.vozcambiar` | Convierte una voz o canción al modelo RVC seleccionado (Miku por defecto). Límite: 2:30 min por conversión. Usa `.cambiarvoz full` para separar, convertir la voz y mezclarla con el instrumental. |
| `.cancelar` | `.cancel`, `.detener`, `.parar`, `.abortar`, `.stop` | Detiene los comandos activos de este chat, incluidos los procesos de audio/video. `.cancelar todo` detiene todas las ejecuciones (solo propietario). |
| `.vs` | `.vsa`, `.desmix`, `.stickervideo` | Extrae un Sound Sticker a MP4 con audio. |
| `.toimg` | `.toimage`, `.stickerimg` | Convierte un sticker WebP a imagen PNG (primer fotograma si es animado). |
| `.tovideo` | `.tomp4`, `.tovid` | Convierte un sticker WebP a video MP4; incluye el audio si es Sound Sticker. |
| `.showme` | `.veruna`, `.veronce`, `.viewonce` | Recupera una imagen, video o audio de una sola visualización citado. |
| `.kick @usuario` | `.expulsar`, `.ban` | Abre una encuesta (Sí/No) para expulsar a un miembro. Requiere que el bot sea administrador; con 15 votos "Sí" se expulsa. |
| `.autorizar @usuario` | `.grant`, `.votar_add` | Abre una encuesta (Sí/No) para dar acceso a los comandos del bot en el grupo. |
| `.revision` | `.revisar`, `.solicitud` | Elige una solicitud pendiente al azar y abre una encuesta para aceptarla en el grupo. |
| `.grant_top` | `.grant_random`, `.grant_likes`, `.top_grant` | Elige al azar uno de los 5 con más likes y ejecuta `.autorizar` para ese usuario. |
| `.cerrar` | `.cerrar_encuesta`, `.close_poll`, `.cancelar_encuesta` | Cierra manualmente la encuesta abierta en el grupo (sin realizar acciones). |
| `.top` | `.likes`, `.ranking`, `.top5` | Muestra el top 5 de miembros con más likes (reacciones recibidas) en el grupo. |

### 👁️ Uso de `.showme` y stickers desde citas

1. En WhatsApp, **responde** a la imagen, video o audio de una sola visualización con `.showme`.
2. El bot volverá a enviar el medio como archivo normal en el mismo chat.
3. Para crear un sticker desde una imagen o video citado —incluido un medio de una sola visualización que aún esté disponible— responde con `.s`, `.s crop` o `.s full`.

> [!IMPORTANT]
> El bot solo puede recuperar medios que WhatsApp aún permita descargar desde la conversación. No puede restaurar contenido que ya no esté disponible en los servidores de WhatsApp.

### 🍥 Anime (`.anime`)

Busca animes y consulta sus episodios usando `scraper.py` (Playwright). El bot devuelve la ficha y los enlaces de los servidores; **no reenvía el video completo** por WhatsApp.

```text
.anime dark machine                        # busca animes por nombre
.anime info dark-machine-the-animation     # ficha, sinopsis y episodios
.anime info https://animeflv.or.at/anime/dark-machine-the-animation/
.anime ep dark-machine-the-animation 1     # servidores y descargas del episodio 1
.anime ep https://animeflv.or.at/2026/10/13/dark-machine-the-animation-episodio-1/
.anime poster dark-machine-the-animation   # envía la portada
```

- `info` muestra título, sinopsis, rango de episodios y la portada del anime.
- `ep` muestra enlaces para ver online y para descargar (TransferIt, MEGA, 1fichier, MP4Upload).
- `poster` envía la imagen de portada.
- También puedes usar `.animeflv` o `.animes` como alias.

**Requisitos del scraper:**

```bash
pip install -r requirements-anime.txt
playwright install chromium
```

- Si usas Termux, Playwright/Chromium puede requerir `proot-distro` o ejecutar el bot desde una PC; el resto de comandos funciona sin Python.
- Puedes indicar otro intérprete con la variable `PYTHON_BIN` (por ejemplo, `PYTHON_BIN=python`).
- Los enlaces y el contenido pertenecen a AnimeFLV y a sus servidores externos; úsalos solo para contenido al que tengas derecho de acceso.

### 🎮 Juegos

| Comando | Alias | Descripción |
| :--- | :--- | :--- |
| `.dado [n]` | `.dice` | Lanza 1 a 10 dados y suma el resultado. |
| `.moneda [cara\|cruz]` | `.coin`, `.caraocruz` | Lanza una moneda; con apuesta opcional. |
| `.ppt [piedra\|papel\|tijera]` | `.rps`, `.piedrapapeltijera` | Juega piedra, papel o tijera contra el bot. |
| `.rom` | `.roms`, `.gameboy`, `.gb`, `.homebrew` | Busca ROMs homebrew/open source de Game Boy y analiza archivos `.gb`/`.gbc`. |

#### Uso de `.rom`

```text
.rom                      # ayuda del comando
.rom buscar tetris        # enlaces a fuentes legales
.rom fuentes              # lista de fuentes homebrew/open source
.rom archivo              # analiza una ROM .gb/.gbc enviada o citada
```

- Solo se enlazan fuentes de **homebrew, open source o dominio público**.
- `.rom archivo` no descarga nada: lee el archivo que tú proporcionas y muestra título, plataforma, tipo de cartucho, tamaño, checksum y SHA-256.
- Los juegos comerciales de Game Boy **no** se descargan ni se distribuyen.

### 🌐 Traducción

| Comando | Alias | Descripción |
| :--- | :--- | :--- |
| `.traducir <texto>` | `.tr`, `.translate` | Detecta el idioma y traduce ES→EN o EN→ES automáticamente. |
| `.traducir en <texto>` | `.tr en …` | Fuerza la traducción al inglés. |
| `.traducir es <texto>` | `.tr es …` | Fuerza la traducción al español. |

> También funciona respondiendo (citando) a un mensaje de texto con `.traducir`.

### 🧠 IA / Voz

| Comando | Alias | Descripción |
| :--- | :--- | :--- |
| `.voz` | `.stt`, `.transcribir`, `.ia` | Transcribe una nota de voz, audio, video o sticker con sonido y envía solo el texto reconocido. |
| `.chat <texto>` | `.asistente`, `.charla` | Conversa con el modelo local de Ollama. Mantiene un historial corto por chat. Usa `.chat nuevo` para reiniciarlo. |
| `.preguntar <pregunta>` | `.vozia`, `.audioia`, `.respuestavoz`, `.pensar` | Pregunta a Ollama y envía la respuesta como nota de voz con Fish Audio. Si Fish falla, responde en texto. |
| `.fishper <pedido>` | — | Ollama actúa como gestor de Fish Audio: quita etiquetas `[emociones]`, decide voz/velocidad/idioma y muestra los comandos equivalentes antes de generar la nota de voz. |
| `.auto on [texto\|voz] [voz]` | `.autorespuesta` | Activa respuestas automáticas a menciones y citas del bot en este chat. Por defecto usa voz con Fish Audio; acepta perfiles locales (`miku`, `teto`) o `fish:<id>`. Ej: `.auto on voz miku`. |
| `.auto modo texto\|voz` | — | Cambia el formato de las respuestas automáticas sin desactivarlas. |
| `.auto voz [perfil\|fish\|fish:<id>\|reset]` | — | Elige la voz del modo automático: perfil local, Fish Audio o un id concreto. `reset` vuelve a Fish Audio. |
| `.auto historial [borrar]` | — | Muestra el historial de conversación guardado del chat o lo borra. |
| `.auto off` | — | Desactiva las respuestas automáticas en este chat. |
| `.auto` | `.auto estado` | Muestra si las respuestas automáticas están activas, el formato, la voz y el historial. |
| `.ollama estado` | `.llm estado` | Muestra si el servidor de Ollama está activo, el modelo seleccionado y los modelos instalados. |
| `.ollama iniciar` | `.ollama start` | Ejecuta `ollama serve` en segundo plano (útil en Termux). |
| `.ollama detener` | `.ollama stop` | Detiene el servidor local de Ollama. |
| `.ollama reiniciar` | `.ollama restart` | Reinicia el servidor de Ollama. |
| `.ollama servidor <url>` | `.ollama url <url>` | Usa un Ollama remoto (por ejemplo, tu PC en la misma red). |
| `.ollama modelos` | `.ollama lista` | Lista los modelos descargados. |
| `.ollama instalar <modelo>` | `.ollama pull <modelo>` | Descarga un modelo y lo selecciona como activo. |
| `.ollama usar <modelo>` | `.ollama set <modelo>` | Cambia el modelo activo sin editar `config.js`. |
| `.ollama borrar <modelo>` | `.ollama rm <modelo>` | Elimina un modelo descargado. |
| `.ollama recomendar` | — | Muestra modelos recomendados según la RAM disponible en Termux. |
| `.ollama probar <texto>` | `.ollama test <texto>` | Prueba rápida del modelo activo. |
| `.voz limpio` | — | Transcribe y corrige puntuación/ortografía con Ollama. |
| `.voz resumen` | — | Transcribe y resume el contenido con Ollama. |
| `.voz pregunta <texto>` | — | Responde una pregunta usando únicamente la transcripción. |
| `.voz estado` | `.voz status`, `.voz motores` | Muestra el estado de Hugging Face y Ollama. |
| `.decir <texto>` | `.tts`, `.hablar`, `.vozgen`, `.generarvoz` | Genera una nota de voz con un modelo TTS cuantizado de Hugging Face. |
| `.vld <voz> <texto>` | `.vocaloid`, `.vozld` | Genera una nota de voz con un perfil de personaje (`miku` o `teto`). |
| `.voces [voz]` | `.vozlist`, `.listavoces`, `.vozsel`, `.setvoz`, `.seleccionarvoz`, `.usarvoz`, `.vozmodelo`, `.vozactual` | Lista o selecciona la voz de `changevoice` para este chat. Por defecto usa `miku`. Ej: `.voces`, `.voces miku`, `.vozsel miku`. |

> Responde al audio/video con el comando. `.voz` devuelve únicamente el texto reconocido. Ejemplo: responde a una nota de voz con `.voz` o `.voz resumen`.
> Para generar voz: `.decir Hola, ¿cómo estás?` o responde a un texto con `.decir`.

#### Cambio de voz y separación de pistas

Los comandos `.cambiarvoz`, `.separarmusica` y `.voces` usan la carpeta
`changevoice/` del proyecto. Instala su entorno una sola vez:

```bash
bash changevoice/setup.sh
```

- Los modelos RVC se leen de `changevoice/modelos/<voz>/` (`.pth` y `.index`).
- Por defecto se usa **Miku**. Puedes cambiar la voz con `.voces <voz>`.
- En CPU la conversión tarda aproximadamente 1–2 minutos por cada 10 s de audio.
- **Límite de 2:30 min** por conversión. Si el audio es más largo se rechaza.
- `.cambiarvoz full` separa la canción, convierte la voz y la mezcla con el
  instrumental automáticamente.
- Cada chat ejecuta un comando a la vez (cola FIFO) y hay un máximo global de
  comandos simultáneos (`config.cola.maxConcurrentes`). Usa `.cancelar` para
  detener una conversión en curso; los procesos de Python/FFmpeg se matan.

#### Ollama local en Termux

Ollama funciona como un **servidor independiente** del bot. En Termux:

```bash
pkg install ollama
```

Luego, desde WhatsApp:

```text
.ollama estado              # comprueba si el servidor responde
.ollama iniciar             # ejecuta "ollama serve" en segundo plano
.ollama recomendar          # modelos ligeros según la RAM
.ollama instalar qwen2.5:0.5b
.chat ¿Qué es Termux?       # conversa con el modelo activo
```

- El modelo y la URL se guardan en `data/ollama-modelo.txt` y `data/ollama-url.txt`, así que puedes cambiarlos sin editar `config.js` ni reiniciar el bot.
- `.ollama servidor http://192.168.1.50:11434` permite usar el Ollama de tu PC desde el teléfono.
- Si usas un servidor remoto, en el equipo que lo ejecuta debes iniciarlo con `OLLAMA_HOST=0.0.0.0:11434 ollama serve`.
- Los modelos recomendados para empezar son `qwen2.5:0.5b` (~400 MB) o `gemma3:270m` (~300 MB). En teléfonos con 4 GB o más de RAM libre puedes probar `gemma3:1b`.
- El historial de `.chat` es por chat y vive en memoria; `.chat nuevo` lo reinicia.
- Los comandos de administración (`iniciar`, `detener`, `instalar`, `usar`, `borrar`) solo los puede ejecutar el propietario.
- Al iniciar Ollama desde el bot se fuerza `OLLAMA_NUM_PARALLEL=1` y `OLLAMA_MAX_LOADED_MODELS=1` para reducir el consumo de RAM/CPU. Si quieres otros valores, expórtalos en el entorno antes de arrancar.

#### Respuestas con voz y automáticas

`.preguntar` une Ollama y Fish Audio: el modelo local redacta la respuesta y Fish la convierte en nota de voz.

```text
.preguntar ¿Por qué el cielo es azul?
.preguntar ¿Qué es Termux?
```

- Si no hay API key de Fish Audio o la síntesis falla, la respuesta se envía como texto.
- La voz usada es la del chat (`fish voz <id>`); si no hay, se usa la voz por defecto de Fish.
- Para que el audio no sea eterno, el modelo responde en una a cuatro frases.

`.fishper` usa Ollama como **gestor de Fish Audio**: interpreta un pedido en lenguaje natural, separa el texto que debe decir Fish Audio (sin etiquetas de emoción como `[feliz]`, `[triste]` o `[susurro]`), elige voz, velocidad, idioma y formato, y muestra los comandos equivalentes (por ejemplo `.fish voz Miku`) antes de generar la nota de voz.

```text
.fishper [feliz] Di hola a todos con voz de Miku más lento
.fishper audio normal: Buenas noches a todos
.fishper [susurro] Lee este mensaje: nos vemos mañana
```

- El prompt de `.fishper` es fijo del comando; no modifica `.ajustes ia_prompt`.
- El modelo preferido para `.fishper` es `qwen2.5:0.5b` (ligero, ~400 MB, soporte de formato JSON); si no está instalado se usa el primer modelo disponible.
- La voz elegida por Ollama se usa solo para ese audio; no cambia la voz guardada del chat.
- Si la voz pedida no se encuentra o falla la búsqueda, se usa la voz actual del chat.
- Si el modelo no devuelve un JSON válido, prueba de nuevo o usa un modelo algo mayor (`qwen2.5:1.5b`); `qwen2.5:0.5b`, `gemma3:270m` y `gemma3:1b` son las opciones ligeras para Termux.
- Opciones cuantizadas de HuggingFace para el mismo trabajo de análisis de texto (en ONNX):
  - `onnx-community/SmolLM2-360M-Instruct-ONNX` (`model_q4f16.onnx` ≈ 260 MB).
  - `onnx-community/Qwen2.5-0.5B-Instruct` (`model_q4f16.onnx` ≈ 460 MB; mejor para español).

`.auto` permite que el bot conteste solo cuando lo mencionan con `@` o cuando citan un mensaje suyo:

```text
.auto on              # respuestas en nota de voz (Fish Audio)
.auto on voz miku     # respuestas con un perfil de voz local
.auto on texto        # respuestas en texto
.auto modo voz        # cambia el formato sin desactivarlo
.auto voz miku        # cambia la voz a Miku (perfil local)
.auto voz fish        # vuelve a Fish Audio (voz de .fish voz)
.auto voz fish:<id>   # usa una voz concreta de Fish Audio
.auto voz reset       # restablece la voz por defecto
.auto historial       # muestra el historial de conversación
.auto historial borrar
.auto off             # desactiva en este chat
.auto                 # muestra estado, voz e historial
```

- La configuración es **por chat**: activarlo en un grupo no afecta a otros chats.
- Solo el propietario puede activarlo, desactivarlo o cambiar el formato/voz.
- El estado se guarda en `data/auto-respuesta.json` y el historial en
  `data/auto-historial.json` (máx. 8 mensajes / 2400 caracteres por chat).
- Las respuestas automáticas no se disparan con mensajes propios ni con comandos, para evitar bucles.
- No usan mensaje de estado intermedio: la respuesta se envía directamente como texto o como nota de voz (`.auto on voz`, por defecto).
- En modo voz, por defecto se usa **Fish Audio**; los perfiles locales (`miku`, `teto`) usan el TTS de Hugging Face. Si la voz falla, la respuesta se envía como texto.
- El prompt del modo automático evita saludos repetitivos y usa el historial del chat para responder con contexto.


> [!NOTE]
> El propietario (la cuenta que ejecuta el bot) puede usar **cualquier comando** en **otros chats privados** y en **grupos**, pero en los grupos **ningún otro miembro** puede ejecutar comandos. Se controla con `permitirPropietarioEnOtrosChats` y `permitirPropietarioEnGrupos` en `config.js` (ambos `true` por defecto). Si los desactivas, los chats correspondientes se ignoran por completo.
>
> `soloMiChat` **no bloquea** a los contactos autorizados con `.add_user`: si un usuario tiene permiso en su chat privado, puede usar el bot ahí aunque `soloMiChat` sea `true`. Los comandos que dependen de medios (`vimg`, `ssa`, `mix`, `cortar`, etc.) funcionan igual en privado y en grupo.

### 👥 Acceso para miembros en grupos

Los permisos empiezan vacíos: por defecto, solo el propietario puede usar el bot. Dentro de un grupo, el propietario puede mencionar o responder a un miembro:

```text
.add_user @usuario
.delete_user @usuario
```

El permiso queda limitado a **ese grupo**; no da acceso en otros grupos. `delete_user` solo retira el permiso en el grupo actual.

Para quitar el acceso a **todos** los usuarios autorizados de un chat:

```text
.quitar_todos
```

(Solo el propietario. Alias: `.clear_users`, `.limpiar_accesos`.)

Para autorizar a una persona en un chat privado, abre el chat con ella y envía tú mismo:

```text
.add_user
```

Para retirarle ese acceso en ese chat privado usa `.delete_user`. La lista se guarda localmente en `data/usuarios-permitidos.json`; no se sube al repositorio.

Una vez autorizado, ese contacto puede usar el bot **en su chat privado** aunque `soloMiChat` esté en `true`. Esto permite usar comandos como `.vimg`, `.ssa` (caché de stickers), `.mix`, `.cortar`, `.dividir` y `.girar` sin necesidad de crear un grupo.

> [!NOTE]
> El acceso otorgado con `.add_user` es **permanente**: no caduca ni tiene límite de tiempo. Se mantiene hasta que el propietario lo retire con `.delete_user` o `.quitar_todos`. La lista se guarda en `data/usuarios-permitidos.json`.

### 🗳️ Expulsión por votación (`.kick`)

Cuando el bot es **administrador** del grupo, puede iniciar una votación para expulsar a un miembro:

```text
.kick @usuario
```

Funcionamiento:

1. El bot crea una **encuesta nativa de WhatsApp** con opciones **Sí** y **No**.
2. Mientras la encuesta siga abierta **no se puede abrir otra** en ese grupo; los intentos se ignoran **sin responder**.
3. Al alcanzar el número de votos "Sí" configurado (por defecto **15**, o el **50% del grupo** si tiene menos miembros), el bot expulsa inmediatamente al usuario y cierra la votación.
4. No se puede votar para expulsar al propio bot ni a otro administrador.
5. Solo funciona en grupos donde el bot tenga permisos de administrador.

> [!NOTE]
> El límite actual es de **15 votos "Sí"** (configurable con `.ajustes` o en `utils/encuestas.js` mediante `UMBRAL_SI`). El estado de las encuestas vive en memoria, por lo que se reinicia al reiniciar el bot.

### ⚙️ Ajustes de `.kick` (`.ajustes`)

Los valores se guardan por grupo en `data/ajustes.json` (en un chat privado configuran los valores globales):

```text
.ajustes                # Ver ajustes actuales
.ajustes votos 20       # Votos "Sí" necesarios (1-100)
.ajustes minutos 30     # Cierre automático en minutos (0 = sin límite)
.ajustes minutos 15s    # O en segundos (mínimo 15)
.ajustes avisos si      # Anunciar progreso de la votación
.ajustes acceso_minutos 30  # Cierre de .autorizar (0 = sin límite)
.ajustes revision_minutos 5 # Cierre de .revision (1-15 minutos)
.ajustes atajo !        # Cambia el atajo/prefijo global de comandos
.ajustes reset          # Restablecer valores por defecto
```

- `minutos` cierra la encuesta automáticamente si no se alcanza el umbral.
- `revision_minutos` cierra la encuesta de `.revision` entre 1 y 15 minutos.
- `atajo` cambia el símbolo para ejecutar comandos en todos los chats (solo desde un chat privado).
- `avisos` anuncia el progreso cada 5 votos y cuando falta 1 voto.
- Solo el propietario o un administrador del grupo puede cambiar los ajustes.

### 🧠 Ajustes de IA (`.ajustes ia`)

El prompt, el límite de palabras y el consumo de Ollama se configuran **globalmente** desde un chat privado con el propietario:

```text
.ajustes ia                 # Ver prompt, palabras, contexto, hilos y keep_alive
.ajustes ia_prompt <texto>  # Cambiar la personalidad de Cite
.ajustes ia_palabras 25     # Máximo de palabras por respuesta (5-200)
.ajustes ia_contexto 1024   # Contexto de Ollama en tokens (256-8192)
.ajustes ia_hilos 2         # Hilos de CPU para Ollama (1-16)
.ajustes ia_keep_alive 2    # Minutos que el modelo sigue en RAM (0 = descargar)
.ajustes ia_reset           # Restablecer los valores de IA
```

Prompt por defecto:

> Eres Cite, un personaje neutral, alegre y carismático, siempre entusiasmado. Responde de forma natural y limita cada respuesta a un máximo de 25 palabras.

- `ia_contexto` bajo (512–1024) reduce mucho la memoria usada por el modelo.
- `ia_hilos` en 1 o 2 evita saturar la CPU en Termux y equipos modestos.
- `ia_keep_alive` controla cuánto tiempo el modelo permanece cargado; `0` libera la RAM al terminar, pero la siguiente respuesta tarda más.
- El límite de palabras se aplica a `.chat`, `.preguntar`, `.auto` y `.ollama probar`; las tareas de transcripción (`.voz limpio/resumen`) mantienen su propio formato.
- Estos ajustes son globales y solo puede cambiarlos el propietario desde un chat privado.

### 📝 Revisión de solicitudes (`.revision`)

Cuando el grupo tiene solicitudes pendientes para unirse, el bot puede elegir una al azar y abrir una encuesta para aceptarla:

```text
.revision
```

1. El bot lee la lista de solicitudes pendientes del grupo.
2. Elige **una al azar** y abre una encuesta nativa con opciones **Sí** y **No**.
3. Al alcanzar los votos "Sí" configurados, aprueba únicamente a ese usuario.
4. Si el tiempo termina sin alcanzar el umbral, la solicitud sigue pendiente.
5. Solo puede haber una encuesta abierta por grupo y requiere que el bot sea administrador.

### 🏆 Top 5 de likes (`.top`)

WhatsApp no tiene "me gusta" propios, así que el bot usa las **reacciones** a los mensajes como likes:

```text
.top
```

1. Cada vez que alguien reacciona con cualquier emoji al mensaje de un miembro, ese miembro suma un like.
2. Si la persona retira su reacción, el like se descuenta.
3. No se cuentan las reacciones a los mensajes del propio bot.
4. El comando muestra los **5 miembros con más likes** del grupo.
5. El conteo se guarda en `data/likes.json` y empieza desde que el bot está activo con esta función.

> [!NOTE]
> Las reacciones anteriores a la activación de esta función no se pueden recuperar. El conteo solo incluye las reacciones que el bot reciba desde ese momento.

> [!IMPORTANT]
> El **propietario** puede usar `.kick` en cualquier grupo (según `permitirPropietarioEnGrupos`). Si el bot corre con una cuenta distinta a la del dueño, configura `propietario` en `config.js` con su número para que sea reconocido. En todos los casos, el bot **debe ser administrador** del grupo para poder expulsar.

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
pkg install git nodejs-lts ffmpeg python poppler -y
pip install -U yt-dlp
```

> [!NOTE]
> `ffmpeg` se instala desde los repos de Termux. El bot lo detecta automáticamente. `yt-dlp` es opcional (solo necesario para descargas desde enlaces). `poppler` aporta `pdftoppm` para convertir PDF a video (`.pdfvideo` / `.videopdf`).

> [!NOTE]
> **Generación con IA en Termux:** `.img` y `.furryzone` usan automáticamente un respaldo HTTP de Pollinations (sin Chromium). `.aivideo` usa ese mismo respaldo, pero el video requiere una clave gratuita de Pollinations:
>
> ```bash
> export POLLINATIONS_API_KEY="tu_clave"
> npm start
> ```
>
> Crea la clave en <https://enter.pollinations.ai/keys>. En PC puedes seguir usando Google Flow (gflow-cli) sin clave. `.pdfvideo` funciona con `poppler`, `mupdf` o `ghostscript`; el bot prueba los tres automáticamente.

> [!NOTE]
> La instalación omite los *peer dependencies* opcionales de Baileys, incluido `sharp`, que no tiene binario compatible con Android/Termux ARM64. También evita scripts de terceros: el bot no los necesita.

> [!NOTE]
> El comando `.voz` usa `@huggingface/transformers`, instalado como **dependencia opcional**. En Termux/ARM64 puede no existir binario de ONNX Runtime y npm la omitirá sin afectar al resto del bot. Para usar solo Ollama, apunta `ia.ollamaUrl` a un servidor Ollama accesible; la transcripción de voz requiere Hugging Face.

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
- [Ollama](https://ollama.com/) (opcional, para `.voz limpio`, `.voz resumen` y `.voz pregunta`)

### Pasos

```bash
git clone https://github.com/GroverAEP/bot-stickers.git
cd bot-stickers
npm ci --ignore-scripts --omit=peer
npm start
```

> El motor de transcripción (`@huggingface/transformers`) se instala como dependencia opcional. Si usas `--omit=optional` y quieres el comando `.voz`, instálalo con `npm install @huggingface/transformers`. La primera transcripción descarga el modelo Whisper cuantizado (~77 MB para `whisper-base` q8) y la primera generación de voz descarga el modelo TTS (~37 MB para `mms-tts-spa` q8) en `~/.cache/bot-stickers/transformers`.
>
> Para Ollama: `ollama pull gemma3:1b` (o el modelo que configures en `ia.ollamaModelo`) y asegúrate de que `ollama serve` esté corriendo.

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
  soloMiChat: true,           // true = solo responde en tu chat personal (los autorizados con .add_user siguen funcionando en privado)
  permitirPropietarioEnOtrosChats: true, // el dueño puede usar comandos en privados
  permitirPropietarioEnGrupos: true,     // el dueño puede usar comandos en grupos (nadie más)
  numeroParaCodigo: '',       // Número para vincular por código (ej: '51999999999')
  propietario: '',            // Número del dueño si el bot usa otra cuenta (ej: '51999999999')
  debug: false,               // Logs detallados en consola
  enviarAudio: true,          // Enviar audio del video después del sticker (.s)
  maxSegundos: 300,           // Duración máxima de video (segundos)
  maxVideoWhatsAppMb: 1900,   // Límite usado solo al optimizar un video rechazado
  audioStickerSegundos: 300,  // Máximo de audio en Sound Stickers (segundos)
  calidadSticker: 40,         // Calidad WebP (0-100, menor = más liviano)
  fpsSticker: 12,             // FPS fijo de stickers animados (1-30)
  modoAspecto: 'aspect',      // 'aspect' | 'crop' | 'full'
  navegadorCookies: '',       // 'firefox' | 'chrome' | '' (vacío = auto-detectar o usar cookies.txt)

  // Módulo de IA de audio/voz (.voz)
  ia: {
    hfModelo: 'Xenova/whisper-base', // Whisper cuantizado de Hugging Face
    hfCuantizacion: 'q8',            // 'q8' | 'fp16' | 'fp32' | 'int8'
    hfIdioma: 'es',                  // 'auto' para detectar el idioma
    maxSegundos: 60,                 // Audio máximo que se procesa (1-600)
    ollamaUrl: 'http://127.0.0.1:11434',
    ollamaModelo: 'gemma3:1b',       // Modelo GGUF pequeño de Ollama (Q4_K_M)
    ollamaTimeoutMs: 90000,           // Modelo/URL se pueden cambiar con .ollama
    // Prompt, palabras por respuesta, contexto, hilos y keep_alive se
    // configuran en caliente con .ajustes ia_* (data/ajustes.json).
    ttsModelo: 'Xenova/mms-tts-spa', // Voz (TTS) cuantizada de Hugging Face
    ttsCuantizacion: 'q8',
    ttsMaxCaracteres: 600,
    ttsPtt: true,                    // true = nota de voz (PTT)
    cacheDir: ''                     // Vacío = ~/.cache/bot-stickers/transformers
  }
}
```

> [!NOTE]
> Los metadatos de cada sticker (paquete y autor) están fijados como **Citeva** dentro del bot, por lo que no se modifican desde `config.js`.

---

## 🗄️ Base de datos (Supabase)

El proyecto incluye un esquema listo para **Supabase (PostgreSQL)** que administra **usuarios, roles, áreas de comandos y planes** con una estructura de **grafo**.

### Archivos

| Archivo | Contenido |
| :--- | :--- |
| `supabase/schema.sql` | Tablas, aristas del grafo, funciones de validación, vistas y RLS. |
| `supabase/seed.sql` | Áreas, comandos, roles, planes y aristas iniciales (idempotente). |

### Cómo subirla a Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. Abre **SQL Editor** y ejecuta, en este orden:
   1. `supabase/schema.sql`
   2. `supabase/seed.sql`
3. O usa la CLI:

```bash
supabase link --project-ref <tu-project-ref>
supabase db push
```

### Modelo de grafo

**Nodos:** `user`, `role`, `area`, `command`, `plan`.

**Aristas** (`graph_edges`):

| Relación | Desde → Hacia | Uso |
| :--- | :--- | :--- |
| `has_role` | `user → role` | Rol asignado al usuario. |
| `subscribed_to` | `user → plan` | Plan activo del usuario. |
| `grants_area` | `role → area` | Áreas que concede un rol. |
| `grants_command` | `role → command` | Comando puntual concedido a un rol. |
| `includes_role` | `plan → role` | Rol incluido por un plan. |
| `includes_area` | `plan → area` | Área incluida por un plan. |
| `includes_command` | `plan → command` | Comando puntual incluido por un plan. |
| `contains` | `area → command` | Comandos que pertenecen a un área. |

```
user ──has_role──▶ role ──grants_area──▶ area ──contains──▶ command
  │                                        ▲
  └──subscribed_to──▶ plan ──includes_area─┘
```

### Tablas principales

- **`areas`** — áreas de comandos (stickers, descargas, juegos, IA, traducción, acceso, info).
- **`commands`** — comando (`code`, alias, área, `requires_media`, `owner_only`, `min_plan`).
- **`roles`** — owner, admin, member, guest (con `priority`).
- **`plans`** — free, pro, premium (con `rank`, `limits` y `validations` en JSONB).
- **`app_users`** — usuarios vinculados a Supabase Auth (`auth_user_id`) o por teléfono.
- **`graph_edges`** — todas las relaciones del grafo.

### Validación de permisos

```sql
-- ¿Puede el usuario ejecutar `.mix`?
select fn_user_can_run_command('<uuid-usuario>', 'mix');

-- Todos los comandos disponibles para el usuario
select * from fn_user_commands('<uuid-usuario>');

-- Plan activo y un límite concreto
select * from fn_user_plan('<uuid-usuario>');
select fn_plan_limit('<uuid-usuario>', 'max_sticker_seconds');
```

Reglas aplicadas por `fn_user_can_run_command`:

1. El comando debe estar `enabled`.
2. Si es `owner_only`, el usuario necesita rol `owner` o `admin`.
3. Si tiene `min_plan`, el `rank` del plan del usuario debe ser suficiente.
4. Debe existir un camino en el grafo usuario → rol/plan → área/comando.

### Planes y validaciones

Los planes guardan `limits` (por ejemplo `max_sticker_seconds`, `max_downloads_day`) y `validations` (por ejemplo `require_active_subscription`) en JSONB, para que puedas agregar reglas sin cambiar el esquema.

> [!NOTE]
> Esta base de datos es una capa de administración independiente. El bot actual sigue usando `config.js` y `data/usuarios-permitidos.json` para el control de acceso local; puedes conectar Supabase más adelante sin cambiar los comandos.

---

## 🏗️ Estructura del Proyecto

```
bot-stickers/
├── index.js              # Punto de entrada, conexión con Baileys
├── config.js             # Configuración del bot
├── setup.js              # Verificación de FFmpeg del sistema
├── scraper.py            # Scraper de AnimeFLV usado por .anime
├── requirements-anime.txt # Dependencias Python del scraper
├── README.md             # Documentación principal
├── PROMPT-APP-FLUTTER.md # Prompt/especificación de la app móvil Flutter
├── comandos/
│   ├── sticker.js        # .s — crear stickers
│   ├── mix.js            # .mix — Sound Stickers (con o sin cita)
│   ├── mixsplit.js       # .mixsplit — partir video por tiempo en 2 stickers con audio
│   ├── mixlr.js          # .mixlr — partir video horizontalmente [Izq / Der] con audio
│   ├── mixlink.js        # .mixlink — Sound Sticker desde enlace/video
│   ├── remix.js          # .remix — cambiar el audio de un sticker desde una URL
│   ├── mixcolor.js       # .mixcolor — Sound Sticker con ecualizador
│   ├── ssa.js            # .ssa — guarda sticker/imagen y lo fusiona con audio
│   ├── calidad.js        # .calidad/.hd/.nitido — mejora stickers WebP
│   ├── pack.js           # .packn/.packa — packs con y sin audio desde enlaces
│   ├── audio.js          # .audio — extraer/descargar audio
│   ├── video.js          # .video — descargar/convertir video
│   ├── x.js              # .x — descargar imágenes/videos de X/Twitter
│   ├── anime.js          # .anime — buscar anime y enlaces de episodios (AnimeFLV)
│   ├── mute.js           # .mute — silenciar video
│   ├── separar.js        # .separar — separar video y audio
│   ├── cv.js             # .cv — cambiar velocidad
│   ├── cortar.js         # .cortar — recortar video entre segundos
│   ├── dividir.js        # .dividir — dividir video en partes iguales
│   ├── girar.js          # .girar — rotar o voltear video
│   ├── vimg.js           # .vimg — foto + audio → video
│   ├── vaudio.js         # .vaudio — fusionar audio en video
│   ├── adub.js           # .adub — insertar audio en punto/rango
│   ├── vs.js             # .vs — extraer Sound Sticker a MP4
│   ├── toimg.js          # .toimg — sticker → imagen PNG
│   ├── tovideo.js        # .tovideo — sticker → video MP4 (con audio)
│   ├── traducir.js       # .traducir — traducción ES ↔ EN
│   ├── dado.js           # .dado — dados
│   ├── moneda.js         # .moneda — moneda
│   ├── ppt.js            # .ppt — piedra, papel o tijera
│   ├── rom.js            # .rom — fuentes homebrew y análisis de ROMs .gb/.gbc
│   ├── kick.js           # .kick — encuesta para expulsar del grupo
│   ├── revision.js       # .revision — encuesta para aceptar solicitudes pendientes
│   ├── top.js            # .top — top 5 de likes por reacciones
│   ├── ajustes.js        # .ajustes — configuración de .kick, IA y Fish
│   ├── quitar-todos.js   # .quitar_todos — quita todos los accesos
│   ├── voz.js            # .voz — transcripción y procesamiento con IA
│   ├── ollama.js         # .ollama — servidor y modelos locales de Ollama
│   ├── chat.js           # .chat — conversación con el modelo local
│   ├── preguntar.js      # .preguntar — Ollama + Fish Audio en nota de voz
│   ├── auto.js           # .auto — respuestas automáticas a menciones y citas
│   ├── decir.js          # .decir — generación de voz (TTS)
│   ├── vld.js            # .vld — voces de personajes (Miku, Teto)
│   ├── voces.js          # .voces — listar/seleccionar voz de changevoice
│   ├── cambiar-voz.js    # .cambiarvoz — RVC (Miku) sobre una voz/canción
│   ├── separar-musica.js # .separarmusica — voz e instrumental (Demucs)
│   ├── unir-audios.js    # .unir — concatenar audios en orden
│   ├── cancelar.js       # .cancelar — detener ejecuciones activas
│   ├── showme.js         # .showme — recuperar medios de una sola visualización
│   └── help.js           # .help — menú de ayuda
└── utils/
    ├── sticker-maker.js  # Creador de stickers (node-webpmux + FFmpeg)
    ├── sticker-mejorar.js # Mejora de calidad de stickers WebP
    ├── sound-sticker.js  # Protocolo Sound Sticker (campo 26/134)
    ├── sticker-convert.js # Conversión WebP → PNG/MP4
    ├── logger.js         # Consola visual estética ANSI en tiempo real
    ├── ia-audio.js       # Hugging Face (Whisper/TTS) + Ollama
    ├── cola.js           # Cola de comandos, límite de concurrencia y cancelación
    ├── changevoice.js    # RVC (cambiar voz), Demucs y unión de audios
    ├── ollama.js         # Servidor Ollama, modelos y chat (/api/*)
    ├── auto-respuesta.js # Detección de menciones/citas y respuesta automática
    ├── estado.js         # Edición de un único mensaje de progreso
    ├── descargas.js      # Descarga robusta con yt-dlp (YouTube/TikTok/IG)
    ├── x-post.js         # Metadatos y media de publicaciones de X/Twitter
    ├── media-message.js  # Citas y contenido multimedia normalizado
    ├── ultimo-media.js   # Caché del último video/imagen por chat
    ├── edicion-video.js  # Video objetivo, duración y FFmpeg para .cortar/.dividir/.girar
    ├── encuestas.js      # Encuestas de expulsión (.kick) y conteo de votos
    ├── ajustes.js        # Ajustes persistentes de .kick, IA y Fish
    └── acceso.js         # Reglas de acceso por propietario/chat/grupo
└── supabase/
    ├── schema.sql        # Esquema de grafo (usuarios, roles, áreas, comandos, planes)
    └── seed.sql          # Datos iniciales (áreas, comandos, roles, planes, aristas)
```

---

## 🧩 Notas Técnicas

- **Sin dependencias nativas (núcleo):** Se eliminaron `sharp` y `wa-sticker-formatter` para garantizar compatibilidad con Termux ARM64. Los stickers se crean con FFmpeg + `node-webpmux` (100% JavaScript puro). El módulo opcional `.voz` sí usa ONNX Runtime a través de `@huggingface/transformers`.
- **Sound Stickers:** Baileys no decodifica el campo 26 (`AudioMessage`) de `StickerMessage` ni el campo 134 de `Message`. El módulo `utils/sound-sticker.js` parchea `StickerMessage.decode` para extraer y cachear el audio automáticamente.
- **Remix de audio:** `comandos/remix.js` descarga solo el audio del enlace con `yt-dlp`, lo convierte a Opus y reutiliza el WebP del sticker. Si es animado, lo pasa por `stickerAVideo` y `convertirVideoAStickerWebp` para repetir el movimiento durante el audio; si es estático o una imagen, conserva el fotograma y añade el sonido.
- **IA de audio/voz:** `utils/ia-audio.js` convierte el audio a PCM 16 kHz con FFmpeg, transcribe localmente con Whisper cuantizado (ONNX q8) de Hugging Face y envía el texto a Ollama (`/api/chat`) para limpiarlo, resumirlo o responder preguntas. Los modelos se descargan una sola vez y quedan cacheados.
- **Ollama independiente:** `utils/ollama.js` administra `ollama serve` como proceso aparte (inicio, parada, logs y PID), descarga/elimina modelos vía `/api/pull` y `/api/delete`, y guarda el modelo/URL elegidos en `data/ollama-modelo.txt` y `data/ollama-url.txt`. Los comandos `.ollama` y `.chat` usan ese módulo; los cambios de modelo o servidor se aplican sin reiniciar el bot. Las llamadas limitan `num_ctx`, `num_thread`, `num_batch`, `num_predict` y `keep_alive` con los valores de `.ajustes ia_*` para reducir el consumo.
- **Scraper de anime:** `comandos/anime.js` ejecuta `scraper.py` con Python/Playwright en una carpeta temporal, lee los JSON de salida y los formatea para WhatsApp. Las búsquedas y fichas usan Playwright en modo headless; si Python o el navegador no están instalados, el comando responde con instrucciones en lugar de afectar al resto del bot.
- **Respuestas automáticas:** `utils/auto-respuesta.js` detecta menciones (`mentionedJid`) y citas cuyo autor es el bot, consulta a Ollama con el historial del chat y responde en texto o con voz. La voz se elige por chat con `.auto voz` (perfiles locales como `miku`/`teto` o Fish Audio). El prompt evita saludos repetitivos. El envío de la respuesta no usa mensajes de progreso: solo la respuesta final (texto o nota de voz), o un único mensaje de error si falla. El estado por chat vive en `data/auto-respuesta.json`, el historial en `data/auto-historial.json` y solo lo modifica el propietario.
- **Generación de voz:** `.decir` usa un modelo TTS MMS/VITS cuantizado (`Xenova/mms-tts-spa`, ~37 MB) para crear el audio y FFmpeg lo convierte a OGG/Opus. Whisper solo se usa para transcribir, no para generar voz.
- **Acceso en otros chats:** si `permitirPropietarioEnOtrosChats` es `true`, la cuenta propietaria puede usar cualquier comando en chats privados (`@s.whatsapp.net` o `@lid`). Si `permitirPropietarioEnGrupos` es `true`, puede usarlos también en grupos (`@g.us`), pero **solo el propietario**: los mensajes de otros miembros se ignoran. Además, un contacto autorizado con `.add_user` puede usar el bot en **su chat privado** aunque `soloMiChat` sea `true`; el permiso se evalúa antes que esa opción. La lógica está centralizada en `utils/acceso.js`.
- **FFmpeg:** el bot usa exclusivamente el FFmpeg del sistema (`ffmpeg` en PATH). En Termux, instálalo con `pkg install ffmpeg`; esto evita binarios precompilados incompatibles con Android ARM64.

---

## 📄 Licencia

Este proyecto está bajo la licencia [MIT](LICENSE).
