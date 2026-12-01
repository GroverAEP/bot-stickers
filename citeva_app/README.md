# Citeva Control (Flutter + Termux local)

Aplicación móvil en **Flutter 3.x + Dart 3.x** que controla y ejecuta el bot **Citeva** (`Node.js + Baileys`) directamente en el mismo teléfono usando **Termux** en segundo plano, sin necesidad de un servidor backend externo.

---

## ✨ Cómo funciona (sin servidor externo)

1. La app se comunica con **Termux** mediante el servicio oficial `com.termux.app.RunCommandService` (`com.termux.permission.RUN_COMMAND`).
2. Con un toque desde la pantalla **Motor Termux Local**:
   - Instala automáticamente `git`, `nodejs-lts`, `ffmpeg`, `python`, `yt-dlp` y las dependencias de `bot-stickers` si faltan.
   - Activa `termux-wake-lock` y arranca `node index.js` (`CITEVA_API_HEADLESS=1`) en `127.0.0.1:3000`.
3. Desde el **Dashboard** de la app puedes:
   - Vincular WhatsApp escaneando el **código QR** o generando el **código de 8 dígitos** por número telefónico.
   - Monitorear el estado, métricas, gráfico horario y dependencias (`FFmpeg`, `yt-dlp`, `Ollama`, `Hugging Face`).
   - Ejecutar comandos (`.s`, `.mix`, `.cortar`, `.dividir`, `.girar`, `.packn`, `.packa`, `.voz`, `.decir`, etc.), previsualizar resultados, administrar accesos y editar ajustes.

---

## 📱 Requisito único en Termux

1. Instala **Termux** desde [F-Droid](https://f-droid.org/packages/com.termux/) o [GitHub Releases](https://github.com/termux/termux-app/releases) (**no** uses Google Play Store).
2. Abre Termux **una sola vez** y pega este comando para permitir que la app Citeva ejecute comandos en Termux (también puedes copiarlo con un botón dentro de la app):

```bash
mkdir -p ~/.termux && grep -q "allow-external-apps" ~/.termux/termux.properties 2>/dev/null || echo "allow-external-apps = true" >> ~/.termux/termux.properties && termux-reload-settings
```

3. Luego abre **Citeva**, concede el permiso `RUN_COMMAND` cuando te lo pida y toca **"Primera vez: Instalar dependencias e iniciar"** (o **"Iniciar Citeva en Termux"** si ya lo tienes clonado en `~/bot-stickers`).

---

## 🛠️ Compilación y pruebas

```bash
cd citeva_app
flutter pub get
flutter analyze
flutter test
flutter build apk --release --split-per-abi
```

En la raíz del repositorio (`bot-stickers`):

```bash
node --check index.js
node --check utils/local-api.js
```
