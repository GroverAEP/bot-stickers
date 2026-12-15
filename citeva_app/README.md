# Citeva Control (Flutter + GitHub Access + Termux + Ollama)

Aplicación móvil en **Flutter 3.x + Dart 3.x** adaptada completamente al [`README.md`](../README.md) principal de **Citeva** para operar localmente en el mismo teléfono usando **Termux**, con validación previa mediante cuenta de **GitHub** y arranque automático de **Ollama** y **Citeva Bot**.

---

## ✨ Flujo de inicio y funcionamiento

1. **Inicio de sesión con GitHub (`/github-login`)**:
   - Al abrir la app, valida la sesión de GitHub (con **Personal Access Token** o **OAuth Device Flow**).
   - Comprueba mediante la API de GitHub que la cuenta tenga acceso al repositorio configurado (por defecto `GroverAEP/bot-stickers`) y opcionalmente contra `GITHUB_ALLOWED_USERS`.
2. **Actualización (`git pull`) y arranque de servidores (`/termux`)**:
   - Usa `com.termux.app.RunCommandService` (`com.termux.permission.RUN_COMMAND`) en la carpeta del proyecto (`$HOME/bot-stickers`).
   - Ejecuta `git pull` (autenticado con la cuenta GitHub si aplica) en esa carpeta.
   - Levanta automáticamente:
     - **Servidor Ollama** (`127.0.0.1:11434` con `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_MAX_LOADED_MODELS=1`).
     - **Servidor Citeva Bot** (`127.0.0.1:3000` con `CITEVA_API_HEADLESS=1 node index.js`).
3. **Panel completo alineado al README (`/dashboard`, `/commands`, `/results`, `/access`, `/settings`, `/logs`)**:
   - Vinculación de WhatsApp por **código QR** o **código de 8 dígitos**.
   - Catálogo completo de comandos del README: `.s`, `.mix`, `.mixsplit`, `.mixlr`, `.mixlink`, `.remix`, `.mixcolor`, `.ssa`, `.calidad`/`.hd`/`.nitido`, `.packn`, `.packa`, `.audio`, `.video`, `.x`, `.anime`, `.buscar`, `.mute`, `.separar`, `.cv`, `.cortar`, `.dividir`, `.girar`, `.vimg`, `.vaudio`, `.adub`, `.vs`, `.toimg`, `.tovideo`, `.showme`, `.chat`, `.ollama`, `.preguntar`, `.auto`, `.voz`, `.decir`, `.vld`, `.fish`, `.traducir`, `.dado`, `.moneda`, `.ppt`, `.rom`, `.add_user` (acceso permanente), `.delete_user`, `.quitar_todos`, `.kick`, `.autorizar`, `.revision`, `.grant_top`, `.cerrar`, `.top`, `.ajustes`, `.help`.
   - Control de servidor Ollama desde Dashboard (Iniciar/Detener) y edición de ajustes `ia_prompt`, `ia_palabras`, `ia_contexto`, `ia_hilos`, `ia_keep_alive`, `ollamaUrl` y `ollamaModelo` en Ajustes.

---

## 📱 Requisito único en Termux

1. Instala **Termux** desde [F-Droid](https://f-droid.org/packages/com.termux/) o [GitHub Releases](https://github.com/termux/termux-app/releases) (**no** uses Google Play Store).
2. Abre Termux **una sola vez** y ejecuta:

```bash
mkdir -p ~/.termux && grep -q "allow-external-apps" ~/.termux/termux.properties 2>/dev/null || echo "allow-external-apps = true" >> ~/.termux/termux.properties && termux-reload-settings
```

3. Abre **Citeva**, inicia sesión con tu cuenta de GitHub, concede el permiso `RUN_COMMAND` y toca **"Primera vez: Instalar todo (Node, FFmpeg, Ollama)"** o **"Git pull e Iniciar Servidores"**.

---

## 🛠️ Compilación y pruebas

```bash
cd citeva_app
flutter pub get
flutter analyze
flutter test
flutter build apk --release --split-per-abi
```
