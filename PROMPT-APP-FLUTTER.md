# Prompt para generar la app móvil de Citeva (Flutter)

Copia y pega el bloque de abajo en tu generador de código/IA favorito para
crear la aplicación móvil de monitoreo y control del bot **Citeva**.

---

## Contexto

Citeva es un bot de WhatsApp construido con **Node.js + Baileys**. Hoy se
controla escribiendo comandos en WhatsApp (stickers, edición de video,
descargas, IA, votaciones, administración de acceso, etc.). El bot corre en un
servidor propio (PC, VPS o Termux), guarda la sesión en `sesion/` y la
configuración en `data/ajustes.json`, `data/usuarios-permitidos.json` y
`config.js`.

Se necesita una **aplicación móvil en Flutter** que permita, sin abrir
WhatsApp:

1. **Monitorear** el estado del bot en tiempo real.
2. **Ejecutar comandos** y ver sus resultados.
3. **Enviar/recibir medios** (videos, imágenes, audios, stickers).
4. **Administrar** la configuración y los accesos.
5. **Ver logs** y diagnosticar problemas.

La app **no reemplaza** a WhatsApp: es un panel de control remoto que habla con
el backend del bot.

---

## Objetivo del entregable

Genera un proyecto Flutter completo, compilable y ejecutable en Android e iOS,
con las pantallas, modelos, servicios y manejo de estado descritos en este
documento. Incluye un README de instalación y un archivo de variables de
entorno para apuntar a la URL del bot.

---

## Alcance funcional

### 1. Autenticación y conexión

- Pantalla inicial para configurar la **URL del backend** (ej.
  `https://mi-servidor:3000`) y un **token de acceso** (Bearer token).
- Validación de conexión con `GET /api/health` mostrando versión del bot,
  uptime, prefix actual y número conectado.
- Guardado seguro del token con `flutter_secure_storage`.
- Reconexión automática del WebSocket con backoff exponencial.
- Modo demo/mock para desarrollar sin backend.

### 2. Panel de monitoreo (Dashboard)

Debe mostrar en tiempo real:

- Estado de conexión de WhatsApp: **conectado / desconectado / esperando QR /
  error**, con el número (`+51...`).
- Si no hay sesión: **código QR** renderizado en pantalla y botón
  "Actualizar QR".
- Uptime, versión del bot, prefijo de comandos, cantidad de comandos activos.
- Métricas: mensajes procesados, comandos ejecutados, stickers generados,
  errores recientes, uso de CPU/RAM y disco (si el backend lo expone).
- Mini gráfico de actividad (mensajes/comandos por hora) con `fl_chart`.
- Tarjetas de accesos: usuarios autorizados por chat (acceso permanente).
- Indicador de servicios externos: FFmpeg, yt-dlp, Ollama, Hugging Face.

### 3. Consola de comandos

- Campo de texto con autocompletado de comandos (usa `GET /api/commands`).
- Lista de comandos agrupados por área: Stickers, Edición, Descargas, Juegos,
  IA/Voz, Acceso, Información.
- Cada comando muestra: nombre, alias, descripción, parámetros y ejemplo.
- Selector de **chat destino** (grupo o privado) desde `GET /api/chats`.
- Botones rápidos para los comandos más usados.
- Historial de comandos ejecutados con estado (pendiente, éxito, error) y
  resultado.
- Soporte para **adjuntar medios** antes de ejecutar:
  - video/imagen para `.s`, `.mix`, `.vimg`, `.cortar`, `.dividir`, `.girar`.
  - audio para `.ssa`, `.vimg`, `.vaudio`.
  - enlaces múltiples para `.packn` / `.packa` (constructor de lista con
    separador `-`).
- Validación local de parámetros (ej. `.cortar` requiere enteros/`mm:ss` y
  fin > inicio; `.dividir` entre 2 y 10; `.girar` en `90|180|270|espejo|vertical`).
- Mostrar la ayuda del comando si faltan parámetros.

### 4. Bandeja de resultados y medios

- Lista de respuestas del bot a los comandos ejecutados.
- Previsualización de stickers WebP (animados si es posible), imágenes, videos
  y audios.
- Reproductor de audio/video integrado (`video_player`, `just_audio`).
- Descarga de resultados al dispositivo (fotos, videos, MP3, packs).
- Compartir resultados con el share sheet del sistema.

### 5. Administración de accesos

- Ver usuarios autorizados por chat (`GET /api/access`).
- Añadir usuario a un chat (`POST /api/access`) equivalente a `.add_user`.
- Eliminar usuario (`DELETE /api/access/:chat/:jid`).
- Ver que el acceso es permanente hasta retirarlo (sin caducidad).
- Quitar todos los accesos de un chat.
- Mostrar explicación clara: el propietario siempre puede; un usuario
  autorizado puede usar el bot en su chat privado aunque `soloMiChat` sea
  `true`.

### 6. Ajustes

- Prefijo/atajo de comandos (equivale a `.ajustes atajo`).
- `soloMiChat`, `permitirPropietarioEnOtrosChats`,
  `permitirPropietarioEnGrupos`.
- `maxSegundos`, `audioStickerSegundos`, `packSegundos`, `calidadSticker`,
  `modoAspecto`.
- Ajustes de `.kick` (umbral de votos, duración de encuesta).
- Ajustes por chat (`GET/PUT /api/settings?chat=...`).
- Botones para reiniciar el bot y cerrar la sesión de WhatsApp (con
  confirmación doble).

### 7. Logs y diagnóstico

- Visor de logs en vivo vía WebSocket o `GET /api/logs?since=...`.
- Filtros por nivel (info/warn/error/debug) y búsqueda.
- Copiar y exportar logs.
- Pantalla de diagnóstico: prueba de backend, FFmpeg, yt-dlp, espacio en disco
  y estado de la sesión.

---

## Contrato de API esperado

La app debe implementar estos endpoints. El backend del bot puede exponerlos
con Express/Fastify y autenticación Bearer.

### REST

| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Estado, versión, uptime, prefijo, número, comandos activos. |
| `GET` | `/api/status` | Estado detallado de conexión y métricas. |
| `GET` | `/api/qr` | QR vigente como data URL o evento WebSocket si no hay. |
| `POST` | `/api/restart` | Reinicia el proceso del bot. |
| `POST` | `/api/logout` | Cierra la sesión de WhatsApp (borra `sesion/`). |
| `GET` | `/api/commands` | Lista de comandos con área, alias, descripción y ejemplos. |
| `GET` | `/api/chats` | Chats/grupos disponibles. |
| `POST` | `/api/commands/run` | Ejecuta un comando (ver payload abajo). |
| `GET` | `/api/results` | Resultados recientes de comandos. |
| `GET` | `/api/access` | Accesos por chat. |
| `POST` | `/api/access` | Añade acceso. |
| `DELETE` | `/api/access/:chat/:jid` | Quita acceso. |
| `DELETE` | `/api/access/:chat` | Quita todos los accesos del chat. |
| `GET` | `/api/settings` | Ajustes globales. |
| `GET` | `/api/settings?chat=ID` | Ajustes de un chat. |
| `PUT` | `/api/settings` | Actualiza ajustes. |
| `GET` | `/api/logs?level=&since=` | Logs paginados. |
| `POST` | `/api/media` | Sube un archivo y devuelve un `mediaId`. |

### Payload para ejecutar comandos

`POST /api/commands/run` como `multipart/form-data` o JSON con URLs:

```json
{
  "chat": "1234567890-123456@g.us",
  "command": "cortar",
  "args": ["5", "15"],
  "mediaIds": ["media_abc123"],
  "replyTo": null
}
```

Respuesta:

```json
{
  "id": "run_123",
  "status": "queued",
  "command": "cortar",
  "chat": "1234567890-123456@g.us",
  "createdAt": "2026-11-30T22:00:00Z"
}
```

### WebSocket (`/ws`)

Eventos emitidos por el servidor:

```json
{ "type": "status", "data": { "connected": true, "number": "+51928250746", "uptime": 3600 } }
{ "type": "qr", "data": { "qr": "data:image/png;base64,..." } }
{ "type": "command.result", "data": { "id": "run_123", "status": "success", "message": "Video cortado", "media": [{ "type": "video", "url": "/media/out.mp4" }] } }
{ "type": "log", "data": { "level": "info", "message": "...", "ts": 1733000000 } }
{ "type": "metrics", "data": { "cpu": 12.5, "ram": 340, "commands": 42 } }
{ "type": "access.updated", "data": { "chat": "...", "users": [] } }
```

La app envía `{ "type": "subscribe", "topics": ["status", "qr", "logs", "metrics", "command.result"] }`
tras conectar y responde a `ping` con `pong`.

---

## Stack técnico recomendado

- **Flutter 3.x / Dart 3.x**.
- **State management:** Riverpod (`flutter_riverpod`) o Bloc; elige uno y
  mantenlo consistente.
- **Navegación:** `go_router`.
- **HTTP:** `dio` con interceptores para token, reintentos y logging.
- **WebSocket:** `web_socket_channel` con reconexión.
- **Modelos:** `freezed` + `json_serializable` o `equatable` + `fromJson`.
- **Almacenamiento seguro:** `flutter_secure_storage`.
- **Preferencias:** `shared_preferences`.
- **Medios:** `image`, `video_player`, `just_audio`, `cached_network_image`,
  `file_picker`, `share_plus`, `path_provider`.
- **QR:** `qr_flutter` (o renderizar el data URL con `Image.memory`).
- **Gráficos:** `fl_chart`.
- **UI:** Material 3, tema claro/oscuro, colores de marca de Citeva,
  tipografía legible y diseño responsive para teléfono y tablet.
- **Localización:** español por defecto; estructura preparada para i18n.

---

## Estructura de carpetas sugerida

```text
lib/
├── main.dart
├── app.dart
├── core/
│   ├── api/            # dio client, endpoints
│   ├── ws/             # websocket service
│   ├── storage/        # secure storage y preferencias
│   ├── theme/          # colores, tipografía, tema
│   └── utils/          # validadores, formatters, parsers de tiempo
├── features/
│   ├── auth/           # configuración de servidor y token
│   ├── dashboard/      # estado, QR, métricas
│   ├── commands/       # consola, catálogo, ejecución
│   ├── results/        # resultados y previsualización de medios
│   ├── access/         # administración de usuarios
│   ├── settings/       # ajustes globales y por chat
│   └── logs/           # visor de logs y diagnóstico
└── shared/
    ├── models/
    └── widgets/
```

---

## Pantallas mínimas

1. **Splash / Configuración de servidor** — URL + token + probar conexión.
2. **Dashboard** — estado, QR, métricas, accesos y servicios.
3. **Comandos** — catálogo, búsqueda, favoritos y formulario dinámico.
4. **Ejecutar comando** — chat destino, argumentos, adjuntos, vista previa y
   confirmación.
5. **Resultados** — historial con medios y estados.
6. **Accesos** — lista por chat, añadir/eliminar, acceso permanente.
7. **Ajustes** — globales y por chat.
8. **Logs** — visor en vivo con filtros.
9. **Diagnóstico** — pruebas de servicios y sesión.

---

## Reglas de UX importantes

- Toda acción destructiva (reiniciar, cerrar sesión, quitar accesos) pide
  confirmación explícita.
- Mostrar estados de carga, vacío y error en cada pantalla.
- Si el WebSocket cae, indicar "reconectando" sin bloquear la UI.
- Validar los argumentos antes de enviar y explicar el formato esperado.
- Los medios pesados se suben con progreso y cancelación.
- Accesibilidad: tamaños táctiles ≥ 48 dp, contraste adecuado, textos
  escalables.
- Manejo de errores del backend con mensajes claros y opción de reintentar.

---

## Criterios de aceptación

- [ ] La app compila y corre en Android e iOS sin errores.
- [ ] Se puede configurar URL y token, y validar la conexión.
- [ ] El dashboard refleja estado, QR y métricas en tiempo real.
- [ ] Se pueden listar y buscar comandos, y ejecutar comandos de texto.
- [ ] Se pueden adjuntar video/imagen/audio y ejecutar `.s`, `.mix`, `.vimg`,
      `.cortar`, `.dividir`, `.girar`, `.ssa`, `.packn` y `.packa`.
- [ ] Los resultados y medios se previsualizan, descargan y comparten.
- [ ] Se pueden listar, añadir y eliminar accesos por chat.
- [ ] Se pueden editar los ajustes globales y por chat.
- [ ] Los logs se ven en vivo y se pueden filtrar/exportar.
- [ ] La reconexión del WebSocket funciona con backoff.
- [ ] Tema claro/oscuro y diseño responsive.
- [ ] Código limpio, con modelos tipados, sin `dynamic` innecesario y con
      manejo de errores centralizado.
- [ ] README con pasos de instalación, variables de entorno y capturas.

---

## Fuera de alcance

- Implementar el backend del bot (se asume existente o se documenta como
  contrato).
- Reemplazar WhatsApp o enviar mensajes fuera de los comandos del bot.
- Edición avanzada de video dentro de la app (el procesamiento ocurre en el
  servidor del bot).

---

## Notas para el generador

- Usa **Material 3** y un diseño moderno, limpio y oscuro por defecto.
- No inventes endpoints fuera del contrato; si falta uno, déjalo documentado
  como TODO.
- Incluye datos mock para que la app sea navegable sin backend.
- Escribe pruebas unitarias para los validadores de argumentos y el parser de
  tiempos (`mm:ss`, `hh:mm:ss`, `5`, `15`).
- Entrega también un `docker-compose` o instrucciones para levantar un backend
  de ejemplo que cumpla el contrato.
