# Citeva Control (Flutter)

Aplicación móvil y de escritorio en **Flutter 3.x + Dart 3.x** para monitorear y controlar de forma remota el bot de WhatsApp **Citeva** (`Node.js + Baileys`).

---

## ✨ Funcionalidades implementadas

- **Autenticación y conexión (`/connect`)**:
  - Configuración de URL del backend y Bearer token almacenado con `flutter_secure_storage`.
  - Validación de conexión con `GET /api/health` (versión, uptime, prefijo, número y comandos activos).
  - **Modo Demo** integrado para navegar y probar toda la app sin servidor.
  - WebSocket (`/ws`) con reconexión automática por backoff exponencial, suscripción de tópicos y respuesta `ping`/`pong`.
- **Panel de monitoreo / Dashboard (`/dashboard`)**:
  - Estado de WhatsApp (`conectado`, `desconectado`, `esperando QR`, `error`) y renderizado de código QR (data URL o texto QR con `qr_flutter`) + botón **Actualizar QR**.
  - Métricas en vivo (mensajes, comandos, stickers, errores, CPU/RAM, disco) y gráfico horario con `fl_chart`.
  - Resumen de accesos activos e indicadores de FFmpeg, yt-dlp, Ollama y Hugging Face.
- **Consola y catálogo de comandos (`/commands` y `/commands/run`)**:
  - Catálogo agrupado por área (Stickers, Edición, Descargas, IA / Voz, Juegos, Acceso, Información) con búsqueda, autocompletado y favoritos persistentes.
  - Selector de chat destino (`GET /api/chats`).
  - Adjuntos multimedia con barra de progreso y cancelación (`POST /api/media`).
  - Constructor de enlaces con separador `-` para `.packn` y `.packa`.
  - Validadores locales para `.cortar`, `.dividir`, `.girar`, `.cv`, `.adub`, `.dado`, `.moneda`, `.ppt`, `.s`/`.mix` y `.vld`.
- **Bandeja de resultados y medios (`/results`)**:
  - Historial y actualizaciones en tiempo real (`command.result`).
  - Previsualización de stickers/imágenes, reproductor de video (`video_player`) y audio (`just_audio`), descarga local y compartir (`share_plus`).
- **Administración de accesos (`/access`)**:
  - Listado por chat, añadir usuario (`POST /api/access`), retirar usuario (`DELETE /api/access/:chat/:jid`), limpiar chat (`DELETE /api/access/:chat`) y contador en vivo del acceso temporal de 15 minutos.
- **Ajustes (`/settings`)**:
  - Configuración global y overrides por grupo (`GET/PUT /api/settings`).
  - Cambio de tema claro/oscuro e idioma (`ES` / `EN`).
  - Reinicio del bot (`POST /api/restart`) y cierre de sesión WhatsApp (`POST /api/logout`) con doble confirmación.
- **Logs y diagnóstico (`/logs`, `/diagnostics`)**:
  - Visor en vivo vía WebSocket, filtros por nivel (`INFO`, `WARN`, `ERROR`, `DEBUG`), búsqueda, copiar y exportar logs.
  - Pantalla de diagnóstico con latencia REST, estado WebSocket, sesión, disco y dependencias del servidor.

---

## ⚙️ Variables de entorno

Copia `.env.example` a `.env` (incluido como asset) o pásalas con `--dart-define`:

```env
CITEVA_API_URL=http://10.0.2.2:3000
CITEVA_API_TOKEN=citeva-dev-token
CITEVA_DEMO_MODE=false
```

> Nota: en emulador Android, `10.0.2.2` apunta al `localhost` de tu PC; en dispositivo físico usa la IP local o dominio de tu servidor (ej. `https://mi-servidor:3000`).

---

## 🚀 Instalación y ejecución

```bash
cd citeva_app
flutter pub get
flutter test
flutter run
```

Con variables por línea de comandos:

```bash
flutter run \
  --dart-define=CITEVA_API_URL=http://192.168.1.50:3000 \
  --dart-define=CITEVA_API_TOKEN=tu-token \
  --dart-define=CITEVA_DEMO_MODE=false
```

Compilación para Android / iOS:

```bash
flutter build apk --release
# En macOS para iOS:
flutter build ios --release
```

---

## 🐳 Backend de ejemplo (Mock REST + WebSocket)

Se incluye un servidor Node.js de ejemplo en [`mock-backend/`](mock-backend/) que implementa el contrato completo REST + `/ws`.

Con Docker Compose:

```bash
cd citeva_app
docker compose up --build
```

O directamente con Node.js 20+:

```bash
cd citeva_app/mock-backend
npm install
npm start
```

---

## 🖼️ Pantallas incluidas

| Pantalla | Ruta | Descripción |
| :--- | :--- | :--- |
| Splash | `/splash` | Verifica credenciales guardadas o Modo Demo. |
| Conectar | `/connect` | URL, token seguro, prueba `/api/health` y Modo Demo. |
| Dashboard | `/dashboard` | Estado en tiempo real, QR, métricas, gráfico horario y servicios. |
| Comandos | `/commands` | Consola con autocompletado, áreas, favoritos e historial. |
| Ejecutar | `/commands/run` | Chat destino, validadores, constructor de packs y subida con progreso. |
| Resultados | `/results` | Bandeja con vista previa de stickers/video/audio, descarga y compartir. |
| Accesos | `/access` | Usuarios autorizados por chat y tiempo restante de 15 minutos. |
| Ajustes | `/settings` | Parámetros globales/por grupo, tema y acciones críticas con doble confirmación. |
| Logs | `/logs` | Logs en vivo vía WS, filtros, búsqueda, copia y exportación. |
| Diagnóstico | `/diagnostics` | Verificación de `/api/health`, WS, sesión, disco, FFmpeg, yt-dlp, Ollama y HF. |
