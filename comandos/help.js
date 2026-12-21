import config from '../config.js'

export const nombre = ['help', 'menu', 'ayuda', 'comandos']

function indice(p) {
  return `╭━━━〔 *CITEVA-BOT* 〕━━━╮\n` +
    `🤖 *COMANDOS POR SECCIONES*\n\n` +
    `🎨 *Imágenes* — ${p}help imagenes\n` +
    `🦊 *Furryzone* — ${p}help furryzone\n` +
    `🏷️ *Stickers* — ${p}help stickers\n` +
    `📥 *Medios y descargas* — ${p}help medios\n` +
    `🧠 *IA y voz* — ${p}help ia\n` +
    `🎮 *Juegos* — ${p}help juegos\n` +
    `👥 *Grupos y acceso* — ${p}help grupos\n` +
    `⚙️ *Ajustes* — ${p}help ajustes\n` +
    `ℹ️ *Información* — ${p}help info\n\n` +
    `_Escribe *${p}help <sección>* para ver sus comandos._\n` +
    `_Ejemplo: *${p}help ia*_\n` +
    `_Lista completa: *${p}help todos*_`
}

function stickers(p) {
  return `🏷️ *STICKERS*\n\n` +
    `• *${p}s* ó *${p}sticker*\n` +
    `  Imagen, video o GIF a sticker.\n` +
    `  _Uso: ${p}s, ${p}s crop, ${p}s full, ${p}s aspect._\n\n` +
    `• *${p}mix* ó *${p}sa*\n` +
    `  Sticker animado con sonido (Sound Sticker) desde video o GIF.\n` +
    `  _Uso: ${p}mix, ${p}mix crop, ${p}mix full._\n` +
    `  _Añade *fps* para conservar los FPS originales: ${p}mix crop fps._\n` +
    `  _Añade *hd* para mejorar la calidad: ${p}mix crop fps hd._\n` +
    `  _Añade un ratio tipo *1:1*, *16:9* o *9:16* para que todo el video quepa completo: ${p}mix 16:9._\n\n` +
    `• *${p}mixsplit* ó *${p}mix2* ó *${p}partir*\n` +
    `  Parte un video en 2 stickers con sonido (Parte 1 y 2).\n\n` +
    `• *${p}mixlr* ó *${p}mixh* ó *${p}partirlr*\n` +
    `  Parte un video horizontalmente en 2 stickers con sonido.\n\n` +
    `• *${p}mixcolor* ó *${p}mixc*\n` +
    `  Sound Sticker con ecualizador multicolor.\n\n` +
    `• *${p}mixlink* ó *${p}mixurl*\n` +
    `  Sound Sticker desde un enlace.\n` +
    `  _Uso: ${p}mixlink <link>_\n\n` +
    `• *${p}remix* ó *${p}reemplazar*\n` +
    `  Cambia el audio de un sticker o crea uno con audio de TikTok.\n` +
    `  _Uso: ${p}remix <enlace> respondiendo a un sticker._\n\n` +
    `• *${p}fishmix* ó *${p}fmix*\n` +
    `  Cambia el audio del sticker/imagen/GIF/video citado por una voz de Fish Audio.\n` +
    `  _Uso: responde con ${p}fishmix <texto>._\n\n` +
    `• *${p}ssa*\n` +
    `  Guarda un sticker/imagen/GIF y lo fusiona con un audio/video citado.\n` +
    `  _Conserva la calidad original y borra los mensajes usados al terminar._\n\n` +
    `• *${p}calidad* ó *${p}hd* ó *${p}nitido*\n` +
    `  Mejora la calidad de un sticker (conserva audio y animación).\n\n` +
    `• *${p}pack* ó *${p}packn*\n` +
    `  Pack de hasta 15 stickers sin audio.\n` +
    `  _Uso: ${p}packn enlace1-enlace2-enlace3_\n\n` +
    `• *${p}packa*\n` +
    `  Pack de hasta 15 stickers con audio.\n` +
    `  _Uso: ${p}packa enlace1-enlace2-enlace3_\n\n` +
    `• *${p}stickerfile* ó *${p}webp*\n` +
    `  Descarga el sticker citado como archivo WebP (animado incluido).\n` +
    `  _Funciona también con stickers de WhatsApp Plus._\n\n` +
    `• *${p}quitarfondo* ó *${p}sinfondo*\n` +
    `  Quita el fondo de una imagen o sticker (modelo Xenova/modnet).\n` +
    `  _Uso: responde a un sticker/imagen/video, opcional: .${p}quitarfondo 10 60 (fps/max frames)._`
}

function medios(p) {
  return `📥 *MEDIOS, AUDIO Y VIDEO*\n\n` +
    `• *${p}audio* ó *${p}mp3*\n` +
    `  Extrae audio de un video o descarga audio de enlaces.\n` +
    `  _Uso: ${p}audio <link|nombre|número> o responde a un video._\n\n` +
    `• *${p}video* ó *${p}v* ó *${p}mp4*\n` +
    `  Descarga video o convierte stickers animados a MP4.\n` +
    `  _Uso: ${p}video <link|nombre|número> o responde a un sticker._\n\n` +
    `• *${p}cortaraudio* ó *${p}trim-audio*\n` +
    `  Recorta un audio o el audio de un video.\n` +
    `  _Uso: ${p}cortaraudio <inicio> [fin] — ej: ${p}cortaraudio 1:20 1:50_\n\n` +
    `• *${p}frame* ó *${p}fotograma*\n` +
    `  Extrae una imagen de un segundo concreto del video.\n` +
    `  _Uso: ${p}frame <segundo> — ej: ${p}frame 5, ${p}frame 1:30_\n\n` +
    `• *${p}pdfvideo* ó *${p}videopdf* ó *${p}pdf*\n` +
    `  Convierte un PDF en un video MP4 (una página por diapositiva).\n` +
    `  _Uso: responde a un PDF con ${p}pdfvideo [--dur 3] [--ancho 1280]._\n` +
    `  _En Termux: pkg install poppler._\n\n` +
    `• *${p}slideshow* ó *${p}videoimagenes*\n` +
    `  Crea un video con varias imágenes, transiciones y efecto Ken Burns.\n` +
    `  _Uso: ${p}slideshow [n] [--decir "texto"] — usa un álbum o las imágenes recientes._\n` +
    `  _Opciones: --dur, --trans fundido|deslizar|zoom, --vertical, --sin-zoom, --voz <id>._\n` +
    `  _Con --decir genera la voz con Fish Audio y ajusta el video a ese audio._\n\n` +
    `• *${p}videoestatico* ó *${p}estatico*\n` +
    `  Igual que slideshow pero sin zoom: imágenes fijas con transiciones.\n` +
    `  _Uso: ${p}videoestatico [n] [--decir "texto"] [--voz <id>]_\n\n` +
    `• *${p}fusionar* ó *${p}vidfusi* ó *${p}unirvideos*\n` +
    `  Une varios videos en uno solo, normalizando formato y audio.\n` +
    `  _Uso: ${p}vidfusi [n] [--recortar] [--silencio]_\n\n` +
    `• *${p}audfusi* ó *${p}fusionaraudios* ó *${p}mezclaraudios*\n` +
    `  Mezcla varios audios en uno solo (suenan al mismo tiempo).\n` +
    `  _Uso: ${p}audfusi [n] — usa los audios recientes o cita uno._\n\n` +
    `• *${p}unir* ó *${p}uniraudios* ó *${p}concatenaraudios*\n` +
    `  Une varios audios en orden, uno después de otro.\n` +
    `  _Uso: ${p}unir [n] — usa los audios recientes o cita uno._\n\n` +
    `• *${p}separarmusica* ó *${p}stems* ó *${p}instrumental*\n` +
    `  Separa una canción en voz e instrumental (Demucs).\n` +
    `  _Uso: responde a un audio con ${p}separarmusica._\n\n` +
    `• *${p}cambiarvoz* ó *${p}changevoice* ó *${p}cvoz*\n` +
    `  Convierte una voz o canción a la voz seleccionada (Miku por defecto).\n` +
    `  _Uso: ${p}cambiarvoz, ${p}cambiarvoz miku, ${p}cambiarvoz 12, ${p}cambiarvoz full._\n` +
    `  _Límite: 2:30 min por conversión._\n\n` +
    `• *${p}cancelar* ó *${p}detener* ó *${p}parar*\n` +
    `  Detiene los comandos activos de este chat (procesos de audio/video incluidos).\n` +
    `  _Uso: ${p}cancelar · ${p}cancelar todo (solo propietario)._\n\n` +
    `• *${p}mute* ó *${p}silenciar*\n` +
    `  Quita el audio de un video.\n\n` +
    `• *${p}separar* ó *${p}split*\n` +
    `  Separa un video en video mudo (MP4) y audio (MP3).\n\n` +
    `• *${p}cv* ó *${p}velocidad*\n` +
    `  Acelera video y audio entre 1.0x y 3.0x.\n\n` +
    `• *${p}cortar* ó *${p}trim*\n` +
    `  Recorta un video entre dos segundos.\n` +
    `  _Uso: ${p}cortar <inicio> [fin]_\n\n` +
    `• *${p}dividir* ó *${p}partes*\n` +
    `  Divide un video en partes iguales (2 a 10).\n\n` +
    `• *${p}girar* ó *${p}rotar*\n` +
    `  Gira o voltea un video: 90, 180, 270, espejo o vertical.\n\n` +
    `• *${p}vimg* ó *${p}imgvideo*\n` +
    `  Crea un MP4 combinando una imagen y un audio.\n\n` +
    `• *${p}vaudio* ó *${p}merge*\n` +
    `  Fusiona o reemplaza el audio de un video.\n\n` +
    `• *${p}adub* ó *${p}insertaraudio*\n` +
    `  Inserta un audio en un segundo o rango del video.\n\n` +
    `• *${p}vs* ó *${p}vsa*\n` +
    `  Extrae video y audio de un Sound Sticker.\n\n` +
    `• *${p}toimg* ó *${p}toimage*\n` +
    `  Convierte un sticker en imagen PNG.\n\n` +
    `• *${p}tovideo* ó *${p}tomp4*\n` +
    `  Convierte un sticker en video MP4.\n\n` +
    `• *${p}showme* ó *${p}veruna*\n` +
    `  Recupera contenido de una sola visualización.\n\n` +
    `• *${p}x* ó *${p}tweet* ó *${p}post*\n` +
    `  Descarga imágenes y videos de una publicación de X.\n\n` +
    `• *${p}anime* ó *${p}animeflv*\n` +
    `  Busca animes y enlaces de episodios.\n\n` +
    `• *${p}buscar* ó *${p}search*\n` +
    `  Muestra recomendaciones de YouTube para una búsqueda.`
}

function imagenes(p) {
  return `🎨 *IMÁGENES CON GOOGLE FLOW*\n\n` +
    `• *${p}img* ó *${p}imagen*\n` +
    `  Genera imágenes desde un texto (text-to-image).\n` +
    `  _Uso: ${p}img un gato astronauta kawaii, fondo blanco_\n` +
    `  _Opciones: --aspecto 16:9, --modelo nano-pro, -n 2, --cuenta <perfil>_\n\n` +
    `• *${p}editar* ó *${p}i2i*\n` +
    `  Edita o transforma una imagen citada (image-to-image).\n` +
    `  _Uso: responde a una imagen con ${p}editar cambia solo el fondo por una playa_\n` +
    `  _Opciones: --aspecto, --modelo, -n, --cuenta_\n\n` +
    `• *${p}aivideo* ó *${p}iavideo* ó *${p}flowvideo*\n` +
    `  Genera un video corto con Google Flow (máx. 5 créditos).\n` +
    `  _Uso: ${p}aivideo un gato astronauta --horizontal_\n` +
    `  _Con imagen: responde a una foto con ${p}aivideo movimiento suave de cámara._\n` +
    `  _En Termux se usa el respaldo HTTP de Pollinations (requiere POLLINATIONS_API_KEY)._\n\n` +
    `• *${p}gflow credits*\n` +
    `  Muestra los créditos de Google Flow.\n` +
    `  _También: ${p}creditos_\n\n` +
    `• *${p}gflow cuentas*\n` +
    `  Lista las cuentas de Google guardadas.\n\n` +
    `• *${p}gflow cuenta <nombre>*\n` +
    `  Elige la cuenta que usará el bot.\n\n` +
    `• *${p}gflow estado*\n` +
    `  Instalación, cuenta activa y configuración.\n\n` +
    `• *${p}gflow instalar*\n` +
    `  Instala gflow-cli y Chromium para Playwright.\n` +
    `  _Ejecuta uv tool install gflow-cli y playwright install chromium._\n\n` +
    `• *${p}gflow renovar*\n` +
    `  Renueva las sesiones de Google sin volver a iniciar sesión.\n\n` +
    `_Configuración global: ${p}ajustes gflow_`
}

function furryzone(p) {
  return `🦊 *FURRYZONE — GENERACIÓN DE IA*\n\n` +
    `• *${p}furryzone* ó *${p}furry* ó *${p}fz*\n` +
    `  Genera una imagen furry desde una descripción.\n` +
    `  _Uso: ${p}furryzone un zorro rojo con sombrero de mago._\n\n` +
    `• *${p}furrystyles* ó *${p}fzestilos*\n` +
    `  Lista o filtra los estilos artísticos disponibles.\n` +
    `  _Uso: ${p}furrystyles, ${p}furrystyles kawaii._\n\n` +
    `*Opciones de generación:*\n` +
    `• *--estilo "<nombre>"* — elige un estilo artístico.\n` +
    `• *--neg "<texto>"* — prompt negativo.\n` +
    `• *--n <cantidad>* — genera varias imágenes (1-10).\n` +
    `• *--nsfw* — activa contenido 18+.\n` +
    `_Entrecomilla los valores con espacios._\n\n` +
    `*Ejemplo con cantidad:*\n` +
    `${p}fz un lobo con bufanda --n 4\n\n` +
    `_También puedes responder a un texto con ${p}furryzone._\n` +
    `_Motor: Perchance / Furchance con Chromium (Playwright)._\n` +
    `_En Termux se usa el respaldo HTTP de Pollinations automáticamente._`
}

function ia(p) {
  return `🧠 *IA Y VOZ*\n\n` +
    `• *${p}chat* ó *${p}asistente*\n` +
    `  Conversa con el modelo local de Ollama.\n` +
    `  _Uso: ${p}chat <texto>, ${p}chat nuevo, ${p}chat estado._\n\n` +
    `• *${p}ollama* ó *${p}llm*\n` +
    `  Controla Ollama y sus modelos.\n` +
    `  _Uso: ${p}ollama estado, ${p}ollama iniciar, ${p}ollama instalar <modelo>._\n\n` +
    `• *${p}preguntar* ó *${p}vozia*\n` +
    `  Pregunta a Ollama y responde con nota de voz (Fish Audio).\n\n` +
    `• *${p}auto* ó *${p}autorespuesta*\n` +
    `  Respuestas automáticas al mencionar o citar al bot (solo propietario).\n` +
    `  _Uso: ${p}auto on, ${p}auto on voz miku, ${p}auto voz fish, ${p}auto historial, ${p}auto off._\n\n` +
    `• *${p}voz* ó *${p}stt*\n` +
    `  Transcribe audios y videos.\n` +
    `  _Uso: responde al audio con ${p}voz._\n\n` +
    `• *${p}voz limpio | resumen | pregunta <texto>*\n` +
    `  Procesa la última transcripción con Ollama.\n\n` +
    `• *${p}voz estado*\n` +
    `  Estado de Hugging Face y Ollama.\n\n` +
    `• *${p}decir* ó *${p}tts*\n` +
    `  Genera una nota de voz desde texto.\n\n` +
    `• *${p}vld* ó *${p}vocaloid*\n` +
    `  Nota de voz con perfil de personaje (Miku, Teto).\n\n` +
    `• *${p}voces* ó *${p}vozsel*\n` +
    `  Lista o selecciona la voz de changevoice para este chat.\n` +
    `  _Uso: ${p}voces, ${p}voces miku, ${p}vozsel <voz>._\n` +
    `  _Por defecto: miku._\n\n` +
    `• *${p}fish* ó *${p}fa*\n` +
    `  Nota de voz con Fish Audio.\n` +
    `  _Uso: ${p}fish <texto>, ${p}fish buscar <nombre> (elige con número o botón), ${p}fish voz <id|número>._\n\n` +
    `• *${p}fishper* [pedido]\n` +
    `  Ollama interpreta el pedido como gestor de Fish Audio, quita etiquetas [emociones] y decide voz/velocidad antes de generar la nota de voz.\n` +
    `  _Uso: ${p}fishper [feliz] Di hola con voz de Miku más lento._\n\n` +
    `• *${p}vozgrupo* ó *${p}vozfish*\n` +
    `  Cambia la voz de Fish Audio para este grupo de forma sencilla.\n` +
    `  _Uso: ${p}vozgrupo (muestra voces), ${p}vozgrupo <nombre> (busca), ${p}vozgrupo <número>, ${p}vozgrupo ver, ${p}vozgrupo reset._\n` +
    `  _Las voces elegidas también quedan cargadas en Ajustes → Fish Audio._\n\n` +
    `• *${p}traducir* ó *${p}tr*\n` +
    `  Traduce texto entre español e inglés.\n` +
    `  _Uso: ${p}tr <texto>, ${p}tr en <texto>, ${p}tr es <texto>._`
}

function juegos(p) {
  return `🎮 *JUEGOS*\n\n` +
    `• *${p}dado* ó *${p}dice* [n]\n` +
    `  Lanza de 1 a 10 dados y suma el resultado.\n\n` +
    `• *${p}moneda* ó *${p}coin* [cara|cruz]\n` +
    `  Lanza una moneda; opcionalmente apuesta cara o cruz.\n\n` +
    `• *${p}ppt* ó *${p}rps* [piedra|papel|tijera]\n` +
    `  Juega piedra, papel o tijera contra el bot.\n\n` +
    `• *${p}rom* ó *${p}gameboy*\n` +
    `  Busca juegos homebrew/open source y analiza ROMs .gb/.gbc.\n` +
    `  _Solo fuentes legales: no descarga ROMs comerciales._`
}

function grupos(p) {
  return `👥 *GRUPOS Y ACCESO*\n\n` +
    `• *${p}add_user @usuario* / *${p}delete_user @usuario*\n` +
    `  Autoriza o retira el acceso de un miembro en este grupo.\n` +
    `  _En privado se usan sin mención._\n\n` +
    `• *${p}kick @usuario*\n` +
    `  Encuesta (Sí/No) para expulsar a un miembro.\n\n` +
    `• *${p}desactivargrupo*\n` +
    `  Encuesta (Sí/No) para apagar el bot en este grupo.\n\n` +
    `• *${p}activargrupo*\n` +
    `  Reactiva el bot y abre su uso a todos los miembros del grupo\n` +
    `  (propietario o administrador).\n\n` +
    `• *${p}autorizar @usuario*\n` +
    `  Encuesta para dar acceso a los comandos del bot.\n\n` +
    `• *${p}revision*\n` +
    `  Elige una solicitud pendiente y abre la encuesta de acceso.\n\n` +
    `• *${p}grant_top*\n` +
    `  Elige al azar uno de los 5 con más likes y abre la encuesta.\n\n` +
    `• *${p}cerrar*\n` +
    `  Cierra manualmente la encuesta abierta.\n\n` +
    `• *${p}top* ó *${p}likes*\n` +
    `  Top 5 de miembros con más likes.\n\n` +
    `🔒 En grupos, el propietario y los usuarios autorizados pueden usar el bot.\n` +
    `   Tras *${p}activargrupo*, todos los miembros de ese grupo pueden usarlo.`
}

function ajustes(p) {
  return `⚙️ *AJUSTES*\n\n` +
    `• *${p}ajustes* — ver la configuración actual.\n` +
    `• *${p}ajustes votos <1-100>*\n` +
    `• *${p}ajustes minutos <0-1440m|15-86400s>*\n` +
    `• *${p}ajustes acceso_minutos <0-1440>*\n` +
    `• *${p}ajustes revision_minutos <1-15>*\n` +
    `• *${p}ajustes avisos <si|no>*\n` +
    `• *${p}ajustes atajo <símbolo>* (global)\n` +
    `• *${p}ajustes ia* — prompt, palabras, contexto, hilos y memoria.\n` +
    `• *${p}ajustes fish_key <key|list|reset>*\n` +
    `• *${p}ajustes fish_modelo <modelo|ver|reset>*\n` +
    `• *${p}ajustes gflow* — cuentas, créditos, modelo, aspecto e instalación.\n` +
    `  _Subcomandos: cuentas, cuenta <nombre>, creditos, modelo, aspecto, cantidad, espera, instalar, renovar._\n` +
    `• *${p}ajustes reset*\n\n` +
    `_En privado se configuran los valores globales; en un grupo, los del grupo._`
}

function info(p) {
  return `ℹ️ *INFORMACIÓN*\n\n` +
    `• *${p}help* ó *${p}menu*\n` +
    `  Muestra este índice de secciones.\n\n` +
    `• *${p}help <sección>*\n` +
    `  Muestra los comandos de una sección.\n` +
    `  _Secciones: imagenes, furryzone, stickers, medios, ia, juegos, grupos, ajustes, info._\n\n` +
    `• *${p}help todos*\n` +
    `  Muestra todas las secciones juntas.\n\n` +
    `🔒 *Acceso:* por defecto solo el propietario usa el bot.\n` +
    `Autoriza usuarios por chat con *${p}add_user*.\n\n` +
    `Prefijo actual: *${p}*`
}

const SECCIONES = {
  stickers,
  medios,
  imagenes,
  furryzone,
  ia,
  juegos,
  grupos,
  ajustes,
  info
}

const ALIAS = {
  sticker: 'stickers',
  s: 'stickers',
  media: 'medios',
  descargas: 'medios',
  descarga: 'medios',
  audio: 'medios',
  video: 'medios',
  videos: 'medios',
  audios: 'medios',
  img: 'imagenes',
  imagen: 'imagenes',
  imágenes: 'imagenes',
  flow: 'imagenes',
  gflow: 'imagenes',
  furry: 'furryzone',
  fz: 'furryzone',
  furryzone: 'furryzone',
  furchance: 'furryzone',
  perchance: 'furryzone',
  inteligencia: 'ia',
  voz: 'ia',
  ia: 'ia',
  juego: 'juegos',
  grupo: 'grupos',
  acceso: 'grupos',
  admin: 'grupos',
  config: 'ajustes',
  configuracion: 'ajustes',
  configuración: 'ajustes',
  informacion: 'info',
  información: 'info',
  ayuda: 'info'
}

function textoDe(msg) {
  return msg.message?.conversation
    || msg.message?.extendedTextMessage?.text
    || msg.message?.imageMessage?.caption
    || msg.message?.videoMessage?.caption
    || ''
}

function todos(p) {
  return [stickers, medios, imagenes, furryzone, ia, juegos, grupos, ajustes, info]
    .map((fn) => fn(p))
    .join('\n\n━━━━━━━━━━━━━━━━━━━━\n\n')
}

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo
  const texto = textoDe(msg).trim()
  const sinPrefijo = texto.startsWith(p) ? texto.slice(p.length).trim() : texto
  const partes = sinPrefijo.split(/\s+/).filter(Boolean)
  const arg = (partes[1] || '').toLowerCase()

  if (!arg) {
    return sock.sendMessage(jid, { text: indice(p) }, { quoted: msg })
  }

  if (['todos', 'all', 'completo', 'completa'].includes(arg)) {
    return sock.sendMessage(jid, { text: todos(p) }, { quoted: msg })
  }

  const clave = SECCIONES[arg] ? arg : ALIAS[arg]
  if (clave && SECCIONES[clave]) {
    return sock.sendMessage(jid, { text: SECCIONES[clave](p) }, { quoted: msg })
  }

  return sock.sendMessage(jid, {
    text: `❌ Sección desconocida: *${arg}*\n\n${indice(p)}`
  }, { quoted: msg })
}
