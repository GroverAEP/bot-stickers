# Citeva Control (Flutter + Termux Local Engine)

Aplicación móvil en **Flutter 3.x + Dart 3.x** adaptada completamente al [`README.md`](../README.md) principal de **Citeva** para operar localmente en el mismo teléfono usando **Termux**, descargando el repositorio público y arrancando el bot en el puerto local configurado.

---

## ✨ Flujo de inicio y funcionamiento

1. **Primer inicio: carpeta y descarga del repositorio público (`/termux`)**:
   - Al abrir la app por primera vez, pregunta en qué carpeta se instalará el bot dentro de `$HOME` (por defecto `bot-stickers`). El nombre se valida para evitar rutas inválidas.
   - Después de confirmar la carpeta, descarga el repositorio público (`https://github.com/GroverAEP/bot-stickers.git`) y, si Termux y el permiso `RUN_COMMAND` ya están listos, inicia automáticamente la instalación base.
   - No obliga a iniciar sesión en GitHub y **no envía el token de GitHub al repositorio público**; el token solo se usa si configuras un repositorio privado o distinto.
2. **Instalación inicial completa para medios y componentes pesados opcionales**:
   - Por defecto instala la base necesaria para **stickers, descargas y comandos multimedia**: `git`, `nodejs-lts`, `ffmpeg`, `python`, `poppler`, `yt-dlp` y dependencias npm base (`--ignore-scripts --omit=peer --omit=optional`).
   - Antes de instalar módulos pesados (**Ollama**, **Hugging Face ONNX** para `.sclip`/`.sfondo`, **Playwright + Chromium** para `.anime` o el **cambiador de voz RVC + Demucs** para `.cambiarvoz`), la app **pregunta primero** (desmarcados por defecto) y también permite instalarlos después desde **Ajustes → Motor local y componentes pesados opcionales**.
3. **Actualización (`git pull`) y arranque del servidor (`/termux`)**:
   - Usa `com.termux.app.RunCommandService` (`com.termux.permission.RUN_COMMAND`) en la carpeta elegida (`$HOME/<carpeta>`).
   - Ejecuta `git pull` y levanta **Citeva Bot** en el puerto elegido (`PORT=<puerto> CITEVA_API_PORT=<puerto> CITEVA_API_HEADLESS=1 node index.js`).
   - Si Ollama está activado en Ajustes, también inicia `ollama serve` en `127.0.0.1:11434`.
4. **Panel completo alineado al README (`/dashboard`, `/commands`, `/results`, `/access`, `/settings`, `/logs`)**:
   - Vinculación de WhatsApp por **código QR** o **código de 8 dígitos**.
   - Catálogo completo de comandos del README, incluyendo `.mix`, `.mixlink` y `.ssa` con soporte de audio en stickers animados (`audioEnSticker`).
   - Control de servidor Ollama desde Dashboard y edición de ajustes de stickers, Fish Audio, IA y puerto local en **Ajustes**.

---

## 📱 Requisito único en Termux

1. Instala **Termux** desde [F-Droid](https://f-droid.org/packages/com.termux/) o [GitHub Releases](https://github.com/termux/termux-app/releases) (**no** uses Google Play Store).
2. Abre Termux **una sola vez** y ejecuta:

```bash
mkdir -p ~/.termux && grep -q "allow-external-apps" ~/.termux/termux.properties 2>/dev/null || echo "allow-external-apps = true" >> ~/.termux/termux.properties && termux-reload-settings
```

3. Abre **Citeva**, elige la carpeta de instalación, concede el permiso `RUN_COMMAND` y confirma **"Primera vez: Instalar base para medios y arrancar"** (o **"Iniciar Citeva"** si ya está instalado).

---

## 🛠️ Compilación y pruebas

```bash
cd citeva_app
flutter pub get
flutter analyze
flutter test
flutter build apk --release --split-per-abi
```
