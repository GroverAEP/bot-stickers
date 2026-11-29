# 🐟 Módulo Fish Audio para el bot (`.fish`)

Genera notas de voz con la API de Fish Audio usando un modelo de voz (`reference_id`).

## Instalación

1. Copia `comandos/fish.js` y `utils/fishaudio.js` a las mismas carpetas del bot.
   (`package.json` y `probar.js` son solo para probar el módulo suelto; no los copies si ya tienes `package.json`.)
2. Crea una API key en https://fish.audio/app/api-keys y expórtala (recomendado, así no queda en el repo):
   ```bash
   export FISH_API_KEY="tu_key"        # Termux: agrégalo a ~/.bashrc
   ```
3. (Opcional) agrega esto a `config.js`:
   ```js
   fish: {
     apiKey: '',            // mejor usa FISH_API_KEY
     modelo: 's2.1-pro',    // s2.1-pro | s2.1-pro-free (gratis, para pruebas) | s2-pro | drama-3
     voz: '',               // reference_id por defecto
     idioma: '',            // '' = auto. 'es-MX' cambia cómo se leen números/monedas
     latency: 'balanced',   // 'normal' = más estable, algo más lento
     velocidad: 1,          // 0.5 – 2.0
     maxCaracteres: 1000,
     ptt: true              // true = nota de voz
   }
   ```
4. Reinicia el bot.

## Uso

| Comando | Qué hace |
| :--- | :--- |
| `.fish Hola, ¿cómo estás?` | Genera la nota de voz (también respondiendo a un texto con `.fish`). |
| `.fish buscar <nombre>` | Busca voces en la Voice Library (español, ordenadas por popularidad). |
| `.fish voz <id>` | Fija la voz de ese chat (valida el ID con la API). |
| `.fish voz` / `.fish voz reset` | Ver la voz actual / volver a la por defecto. |

Alias: `.fishaudio`, `.fa`. La voz de cada chat se guarda en `data/fish-voz.json`.

## Cómo conseguir el modelo (recomendado)

1. `.fish buscar <nombre>` y elige un ID de la Voice Library: no requiere entrenar ni subir audio.
2. `.fish voz <id>` para dejarla fija en el chat.
3. Si necesitas una voz exacta, clónala una vez en https://fish.audio (con una muestra limpia de 10–30 s) y usa su ID igual.

## Probar sin el bot

```bash
FISH_API_KEY=... node probar.js buscar "nombre"
FISH_API_KEY=... node probar.js "Hola, esto es una prueba" <voice_id>   # crea salida.mp3
```

## Notas

- Requiere Node 18+ y FFmpeg (convierte el MP3 a OGG/Opus para que WhatsApp lo muestre como nota de voz; si falla, envía el MP3).
- El comando asume la firma `ejecutar(sock, msg, args)`. Si tu cargador usa otra, ajusta solo `chatId` y `partes` al inicio de `ejecutar` en `comandos/fish.js`.
