import config from '../config.js'

export const nombre = ['help', 'menu', 'ayuda', 'comandos']

export async function ejecutar(sock, msg) {
  const jid = msg.key.remoteJid
  const p = config.prefijo

  const logo = [
    '```',
    '╔══════════════════════╗',
    '║      CITEVA-BOT      ║',
    '╚══════════════════════╝',
    '```'
  ].join('\n')

  const texto = `${logo}
╭━━━〔 *BOT DE WHATSAPP* 〕━━━╮
┃
┃ 🤖 *COMANDOS DISPONIBLES*
┃
┣━━〔 🏷️ *Stickers* 〕━━
┃
┃ • *${p}s* ó *${p}sticker*
┃   Convierte imagen, video o GIF a sticker.
┃   _Uso: ${p}s (aspecto natural) o ${p}s crop (recorte 1:1)._
┃
┃ • *${p}mix* ó *${p}sa*
┃   Crea un sticker animado *con sonido* (Sound Sticker).
┃   _Uso: ${p}mix (aspecto natural) o ${p}mix crop (recorte 1:1)._
┃
┃ • *${p}mixsplit* ó *${p}mix2* ó *${p}partir*
┃   Parte un video a la mitad en 2 stickers animados con sonido (Parte 1 y 2).
┃   _Uso: Responde a un video con ${p}mixsplit (o ${p}mixsplit crop)._
┃
┃ • *${p}mixlr* ó *${p}mixh* ó *${p}partirlr*
┃   Parte un video horizontalmente en 2 stickers [Izquierda ◀ | ▶ Derecha] con sonido.
┃   _Uso: Responde a un video con ${p}mixlr. Al juntarse forman el video original._
┃
┃ • *${p}mixcolor* ó *${p}mixc*
┃   Crea un Sound Sticker con ecualizador multicolor sincronizado al audio.
┃   _Uso: Responde a un video con audio usando ${p}mixcolor._
┃
┃ • *${p}mixlink* ó *${p}mixurl*
┃   Crea un Sound Sticker a partir de un enlace de video (YouTube, TikTok, etc.).
┃   _Uso: ${p}mixlink <link> (opciones: crop, full, aspect)._
┃
┃ • *${p}remix* ó *${p}reemplazar*
┃   Crea un sticker con el audio de TikTok u otra red, o reemplaza el audio de un sticker.
┃   _Uso: ${p}remix <enlace>, o responde a un sticker con ${p}remix <enlace>._
┃   _Conserva la imagen o animación y usa el nuevo audio._
┃
┃ • *${p}ssa*
┃   Guarda un sticker o una imagen y luego lo fusiona con el audio de un audio o video citado.
┃   _Uso: 1) cita un sticker o imagen con ${p}ssa. 2) responde a un audio/video con ${p}ssa._
┃   _Si el sticker dura más que el audio, se recorta a la duración del audio._
┃   _La caché se limpia al crear el sound sticker para poder empezar otro._
┃
┃ • *${p}calidad* ó *${p}hd* ó *${p}nitido*
┃   Mejora la calidad de un sticker: re-codifica en alta calidad, escala hasta 512 px y conserva
┃   transparencia, animación y audio si es un Sound Sticker.
┃   _Uso: Responde a un sticker, imagen o video con ${p}hd, ${p}nitido, ${p}calidad suave o ${p}calidad fuerte._
┃
┃ • *${p}pack* ó *${p}packn*
┃   Crea un pack de hasta 15 stickers *sin audio* desde enlaces separados por "-".
┃   _Uso: ${p}packn enlace1-enlace2-enlace3_
┃
┃ • *${p}packa*
┃   Crea hasta 15 stickers *con audio* extrayendo el sonido de los videos.
┃   _Uso: ${p}packa enlace1-enlace2-enlace3_
┃   _Usa la misma duración que ${p}mix: video hasta ${config.maxSegundos || 300} s y audio hasta ${config.audioStickerSegundos || 300} s._
┃   _WhatsApp no permite audio en un pack nativo: se envían como sound stickers._
┃   _Acepta imágenes y videos de YouTube, TikTok, Instagram, etc._
┃
┣━━〔 📥 *Descargas y Medios* 〕━━
┃
┃ • *${p}audio* ó *${p}mp3*
┃   1) Extrae el audio en MP3 de cualquier video.
┃   2) Descarga audio de enlaces (YouTube, TikTok, Instagram, Facebook, etc.).
┃   3) Busca por nombre y descarga el primer resultado.
┃   _Uso: ${p}audio <link>, ${p}audio <nombre> o ${p}audio <número>_
┃
┃ • *${p}video* ó *${p}v* ó *${p}mp4*
┃   1) Descarga video en MP4 desde enlaces (YouTube, TikTok, Instagram, Facebook, etc.).
┃   2) Convierte stickers animados a video MP4 normal.
┃   3) Busca por nombre y descarga el primer resultado.
┃   _Uso: ${p}video <link>, ${p}video <nombre> o ${p}video <número>_
┃
┃ • *${p}x* ó *${p}tweet* ó *${p}post*
┃   Descarga todas las imágenes y videos de una publicación de X/Twitter.
┃   _Uso: ${p}x <enlace> (máx. 10 archivos por publicación)._
┃
┃ • *${p}anime* ó *${p}animeflv*
┃   Busca animes y muestra enlaces para ver o descargar episodios.
┃   _Uso: ${p}anime <texto>, ${p}anime info <slug|url>, ${p}anime ep <slug|url> <n>_
┃
┃ • *${p}buscar* ó *${p}search*
┃   Muestra las 5 primeras recomendaciones de YouTube para una búsqueda.
┃   _Uso: ${p}buscar <texto> y luego ${p}mp3 <1-5> o ${p}mp4 <1-5>._
┃
┃ • *${p}mute* ó *${p}silenciar*
┃   Elimina por completo el audio de un video.
┃   _Uso: Responde a un video con ${p}mute_
┃
┃ • *${p}separar* ó *${p}split*
┃   Separa un video en video mudo (MP4) y audio (MP3).
┃   _Uso: Responde a un video con ${p}separar_
┃
┃ • *${p}cv* ó *${p}velocidad*
┃   Acelera el video y su audio entre 1.0x y 3.0x.
┃   _Uso: Responde a un video con ${p}cv 1.2, ${p}cv 1.5, ${p}cv 2.0_
┃
┃ • *${p}cortar* ó *${p}trim*
┃   Recorta un video entre un segundo inicial y uno final.
┃   _Uso: ${p}cortar <inicio> <fin> — ej: ${p}cortar 5 15, ${p}cortar 10, ${p}cortar 1:30 2:00_
┃
┃ • *${p}dividir* ó *${p}partes*
┃   Divide un video en partes iguales (2 a 10).
┃   _Uso: ${p}dividir 3 — envía el video con el comando o respóndelo._
┃
┃ • *${p}girar* ó *${p}rotar*
┃   Gira o voltea un video: 90, 180, 270, espejo o vertical.
┃   _Uso: ${p}girar 90, ${p}girar 270, ${p}girar espejo_
┃
┃ • *${p}vimg* ó *${p}imgvideo*
┃   Crea un video MP4 combinando una imagen y un audio.
┃   _Uso: Envía imagen con ${p}vimg respondiendo a un audio, o ${p}vimg <enlace>_
┃
┃ • *${p}vaudio* ó *${p}merge*
┃   Fusiona o reemplaza el audio de un video (soporta URLs y mezclar).
┃   _Uso: Envía video con ${p}vaudio respondiendo a un audio, o ${p}vaudio mix_
┃
┃ • *${p}adub* ó *${p}insertaraudio*
┃   Inserta un segundo audio en un segundo o rango específico del video.
┃   _Uso: Envía video con ${p}adub 5 (en seg 5) o ${p}adub 5-15 (rango 5 a 15s)_
┃
┃ • *${p}vs* ó *${p}vsa*
┃   Extrae el video y el audio original de un sticker con sonido (Sound Sticker).
┃   _Uso: Responde a un sticker con audio con ${p}vs_
┃
┃ • *${p}toimg* ó *${p}toimage*
┃   Convierte un sticker en imagen PNG (primer fotograma si es animado).
┃   _Uso: Responde a un sticker con ${p}toimg_
┃
┃ • *${p}tovideo* ó *${p}tomp4*
┃   Convierte un sticker en video MP4 (incluye el audio si es Sound Sticker).
┃   _Uso: Responde a un sticker con ${p}tovideo_
┃
┃ • *${p}showme* ó *${p}veruna*
┃   Recupera una imagen, video o audio de una sola visualización.
┃   _Uso: Responde al contenido con ${p}showme_
┃
┣━━〔 🎨 *Imágenes con Google Flow* 〕━━
┃
┃ • *${p}img* ó *${p}imagen*
┃   Genera imágenes desde un texto con Google Flow (gflow-cli).
┃   _Uso: ${p}img un gato astronauta kawaii, --aspecto 16:9, -n 2_
┃
┃ • *${p}editar* ó *${p}i2i*
┃   Edita o transforma una imagen citada con una instrucción.
┃   _Uso: Responde a una imagen con ${p}editar cambia solo el fondo por una playa_
┃
┃ • *${p}gflow credits*
┃   Muestra los créditos de Google Flow de tus cuentas.
┃   _También: ${p}gflow cuentas, ${p}gflow cuenta <nombre>, ${p}gflow estado._
┃   _Configuración: ${p}ajustes gflow (cuenta, modelo, aspecto, cantidad)._
┃
┣━━〔 🧠 *IA / Voz* 〕━━
┃
┃ • *${p}chat* ó *${p}asistente*
┃   Conversa con el modelo local de Ollama. Mantiene un historial corto por chat.
┃   _Uso: ${p}chat <texto>, ${p}chat nuevo, ${p}chat estado._
┃
┃ • *${p}ollama* ó *${p}llm*
┃   Controla el servidor de Ollama y sus modelos (iniciar, detener, instalar, usar).
┃   _Uso: ${p}ollama estado, ${p}ollama iniciar, ${p}ollama instalar qwen2.5:0.5b._
┃   _En Termux: pkg install ollama_
┃
┃ • *${p}preguntar* ó *${p}vozia*
┃   Pregunta a Ollama y recibe la respuesta como nota de voz con Fish Audio.
┃   _Uso: ${p}preguntar ¿Por qué el cielo es azul?_
┃   _También puedes responder a un texto con ${p}preguntar._
┃
┃ • *${p}auto* ó *${p}autorespuesta*
┃   Activa respuestas automáticas cuando mencionan o citan al bot (solo el propietario).
┃   _Uso: ${p}auto on, ${p}auto on texto, ${p}auto modo voz, ${p}auto off._
┃
┃ • *${p}voz* ó *${p}stt*
┃   Transcribe notas de voz, audios o videos con Hugging Face.
┃   _Uso: Responde al audio con ${p}voz._
┃
┃ • *${p}voz limpio | resumen | pregunta <texto>*
┃   Procesa la transcripción con un modelo pequeño de Ollama.
┃
┃ • *${p}voz estado*
┃   Muestra el estado de Hugging Face y Ollama.
┃
┃ • *${p}decir* ó *${p}tts*
┃   Genera una nota de voz a partir de texto (TTS).
┃   _Uso: ${p}decir Hola, ¿cómo estás?_
┃
┃ • *${p}vld* ó *${p}vocaloid*
┃   Genera una nota de voz con un perfil de personaje (Miku, Teto).
┃   _Uso: ${p}vld miku Hola, soy Miku._
┃
┃ • *${p}fish* ó *${p}fa*
┃   Genera una nota de voz con Fish Audio (Voice Library).
┃   _Uso: ${p}fish <texto>, ${p}fish buscar <nombre>, ${p}fish voz <id>._
┃
┃ • *${p}traducir* ó *${p}tr*
┃   Traduce texto entre español e inglés automáticamente.
┃   _Uso: ${p}tr <texto>, ${p}tr en <texto> (a inglés) o ${p}tr es <texto> (a español)._
┃
┣━━〔 🎮 *Juegos* 〕━━
┃
┃ • *${p}dado* ó *${p}dice* [n]
┃   Lanza 1 a 10 dados y suma el resultado.
┃   _Uso: ${p}dado o ${p}dado 3_
┃
┃ • *${p}moneda* ó *${p}coin* [cara|cruz]
┃   Lanza una moneda; opcionalmente apuesta cara o cruz.
┃   _Uso: ${p}moneda o ${p}moneda cara_
┃
┃ • *${p}ppt* ó *${p}rps* [piedra|papel|tijera]
┃   Juega piedra, papel o tijera contra el bot.
┃   _Uso: ${p}ppt o ${p}ppt tijera_
┃
┃ • *${p}rom* ó *${p}gameboy*
┃   Busca juegos homebrew/open source de Game Boy y analiza ROMs .gb/.gbc.
┃   _Uso: ${p}rom buscar <juego>, ${p}rom fuentes o ${p}rom archivo (citando una ROM)._
┃   _Solo fuentes legales: no descarga ROMs comerciales._
┃
┣━━〔 👥 *Acceso en grupos* 〕━━
┃
┃ • *${p}add_user @usuario*
┃   Autoriza a un miembro de forma permanente solo en este grupo.
┃
┃ • *${p}delete_user @usuario*
┃   Retira el acceso del miembro solo en este grupo.
┃   _En un chat privado usa ${p}add_user / ${p}delete_user sin mención._
┃   _El acceso no caduca; solo el propietario puede otorgarlo o retirarlo._
┃
┃ • *${p}kick @usuario*
┃   Abre una encuesta (Sí/No) para expulsar a un miembro.
┃   _El bot debe ser administrador. Al llegar al límite de votos "Sí" se expulsa._
┃   _Solo puede haber una encuesta abierta por grupo._
┃
┃ • *${p}autorizar @usuario*
┃   Abre una encuesta (Sí/No) para dar acceso a los comandos del bot.
┃   _Al llegar al límite de votos "Sí" el usuario queda autorizado._
┃
┃ • *${p}revision*
┃   Elige al azar una solicitud pendiente y abre una encuesta (Sí/No) para aceptarla.
┃   _Duración configurable entre 1 y 15 minutos._
┃
┃ • *${p}grant_top*
┃   Elige al azar uno de los 5 con más likes y abre la encuesta .autorizar.
┃
┃ • *${p}cerrar*
┃   Cierra manualmente la encuesta abierta en el grupo.
┃   _Solo el propietario o un administrador._
┃ • *${p}top* ó *${p}likes*
┃   Muestra el top 5 de miembros con más likes (reacciones recibidas).
┃
┃ • *${p}ajustes*
┃   Configura encuestas, IA, Fish y el atajo del bot.
┃   _En privado configura los valores globales._
┃   • ${p}ajustes votos <1-100>
┃   • ${p}ajustes minutos <0-1440m|15-86400s>  (0 = sin límite)
┃   • ${p}ajustes avisos <si|no>
┃   • ${p}ajustes fish_key <key|list|reset>
┃   • ${p}ajustes fish_modelo <modelo|ver|reset>
┃   • ${p}ajustes acceso_minutos <0-1440>  (0 = sin límite)
┃   • ${p}ajustes revision_minutos <1-15>
┃   • ${p}ajustes atajo <símbolo>  (global)
┃   • ${p}ajustes ia  (prompt, palabras, contexto, hilos, memoria)
┃   • ${p}ajustes ia_prompt <texto>  (solo propietario)
┃   • ${p}ajustes ia_palabras <5-200>
┃   • ${p}ajustes ia_contexto <256-8192>
┃   • ${p}ajustes ia_hilos <1-16>
┃   • ${p}ajustes ia_keep_alive <0-60>
┃   • ${p}ajustes gflow  (cuentas, créditos, modelo, aspecto)
┃   • ${p}ajustes reset
┃
┣━━〔 ℹ️ *Información* 〕━━
┃
┃ • *${p}help* ó *${p}menu*
┃   Muestra esta lista de comandos.
┃
┃ 🔒 *Acceso:* por defecto solo el propietario usa el bot
┃    en grupos. Autoriza usuarios por chat con ${p}add_user.
┃
╰━━━━━━━━━━━━━━━━━━━━╯`

  await sock.sendMessage(jid, { text: texto }, { quoted: msg })
}
