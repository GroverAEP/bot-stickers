# Cambiar la voz de una grabación → Hatsune Miku

Convierte una voz ya separada (`voz.mp3`) a la voz de **Hatsune Miku** con un
modelo **RVC v2** local y gratis. **Solo procesa la voz**: no separa
instrumentales ni mezcla con música.

> **¿Y si solo tengo la voz y no la música?** No pasa nada: `--afinar-con` es
> opcional. RVC conserva la melodía y la afinación de la voz original, así que
> el resultado ya está en su tono correcto. Solo usa `--afinar-con` si después
> vas a pegar esa voz sobre una música que esté en otra tonalidad.

> **Por qué no Fish Audio:** su API (incluido el modelo free) solo hace
> texto→voz / clonado de voz. No convierte audio ya grabado ni canta. Para
> cambiar la voz de una grabación cantada se usa RVC, que conserva melodía y
> afinación.

---

## Instalación

```bash
bash setup.sh
```

`setup.sh` detecta si hay GPU NVIDIA e instala torch con CUDA; si no, CPU.
Para forzar CPU: `TORCH_CPU=1 bash setup.sh`.

Instalación manual:

```bash
python3 -m venv .venv
.venv/bin/pip install torch==2.11.0 torchaudio==2.11.0 \
  --index-url https://download.pytorch.org/whl/cpu
.venv/bin/pip install -r requirements.txt
.venv/bin/pip install --no-deps rvc-python==0.1.5
```

`torch` y `torchaudio` deben compartir versión. Para cambiarla sin editar
`setup.sh`, exporta `TORCH_VERSION` antes de ejecutarlo.

El modelo de Miku (`modelos/miku/`) se descarga solo la primera vez (~270 MB).

`fairseq` no compila en Python 3.12, por eso el proyecto incluye un stub en
`fairseq/` que carga el checkpoint HuBERT/ContentVec de RVC
(`base_model/hubert_base.pt`) dentro de `transformers.HubertModel` remapeando
los pesos. Usar el HuBERT genérico de Hugging Face produce voz ininteligible,
así que no se hace.

---

## Uso rápido

### Solo tengo la voz (sin música)

```bash
# voz.mp3 -> voz_miku.mp3
.venv/bin/python cambiar_voz.py

# Otro archivo de voz
.venv/bin/python cambiar_voz.py \
  --entrada voz_crismas_kids.mp3 \
  --salida crismas_kids_miku.mp3
```

Con esto ya está: la melodía y la tonalidad original se conservan. No necesitas
ningún archivo de música.

### Tengo la voz y también la música

Si la música está en la misma tonalidad que la voz (por ejemplo, la voz salió de
esa canción), tampoco necesitas nada especial. Si quieres asegurarte de que la
voz encaje en la tonalidad de una música concreta:

```bash
.venv/bin/python cambiar_voz.py \
  --entrada voz_crismas_kids.mp3 \
  --salida crismas_kids_miku.mp3 \
  --afinar-con tu_musica.mp3
```

El script detecta la tonalidad de ambos audios y aplica los semitonos
necesarios. El log muestra lo que detectó:

```
Tonalidad música: Do mayor (conf. 9.28) | voz: Do menor (conf. 7.05) -> -3 semitonos
```

### Ajustar el tono a mano (sin música)

Si conoces la diferencia de tono, usa `--pitch`:

```bash
# Voz masculina -> Miku: subir 12 semitonos
.venv/bin/python cambiar_voz.py --entrada voz_hombre.mp3 --salida miku.mp3 --pitch 12

# Si suena demasiado aguda/chillona
.venv/bin/python cambiar_voz.py --entrada voz.mp3 --salida miku.mp3 --pitch -2
```

---

## ¿De dónde saco las voces?

Este script usa modelos **RVC** (`.pth` + `.index`). Puedes usar cualquier modelo
RVC v2 de la comunidad, no solo Miku:

| Fuente | Qué encontrarás |
|---|---|
| **weights.gg** (antes voice-models.com) | El repositorio más grande de voces RVC |
| **Hugging Face** (`huggingface.co/models?search=RVC`) | Modelos sueltos, muchos con índice |
| **AI HUB** (Discord) | Canal de modelos de la comunidad |
| **Reddit r/RVC** y hojas de modelos | Enlaces y modelos variados |
| **Tu propio modelo** | Entrena con RVC WebUI o Applio usando 10–30 min de audio limpio |

Archivos que necesitas:

- **`.pth`** → obligatorio, es la voz.
- **`.index`** (a veces `added_*.index`) → opcional, mejora el parecido. Sin
  índice funciona igual, solo un poco menos fiel.

También puedes instalarlos desde la app en **Ajustes → Modelos RVC para
.cambiarvoz**, indicando un nombre y subiendo un ZIP con esta estructura:

```text
mi_voz.zip
└─ mi_voz/
   ├─ mi_voz.pth     (obligatorio)
   └─ mi_voz.index   (opcional)
```

El bot extrae el `.pth` y el `.index` en `modelos/<nombre>/` aunque estén dentro
de una carpeta. Luego se usa con `.voces <nombre>` o `.cambiarvoz <nombre>`.

Guárdalos manualmente, por ejemplo, en `modelos/mi_voz/` y usa:

```bash
# --modelo apuntando a la carpeta detecta .pth y .index automáticamente
.venv/bin/python cambiar_voz.py \
  --modelo modelos/mi_voz \
  --entrada voz.mp3 \
  --salida salida_mi_voz.mp3

# O indicando los archivos exactos
.venv/bin/python cambiar_voz.py \
  --modelo modelos/mi_voz/mi_voz.pth \
  --indice modelos/mi_voz/added_xxx.index \
  --entrada voz.mp3 --salida salida.mp3
```

> ⚠️ Muchos modelos están entrenados con voces de artistas reales. Úsalos solo
> para pruebas personales y respeta derechos de autor y de imagen.

---

## Separar voz e instrumental

`separar_audio.py` usa **Demucs** para dividir una canción en dos pistas:

```bash
.venv/bin/python separar_audio.py --entrada cancion.mp3
```

Genera:

```
separado/cancion_vocals.wav        # solo la voz
separado/cancion_instrumental.wav  # solo la música
```

Opciones:

| Opción | Para qué |
|---|---|
| `--entrada` | Canción a separar (por defecto `cali.mp3`) |
| `--salida-dir` | Carpeta de salida (por defecto `separado/`) |
| `--mp3` | Genera también versiones MP3 |
| `--modelo` | `htdemucs` (rápido) o `htdemucs_ft` (mejor calidad) |
| `--device` | `auto`, `cpu:0` o `cuda:0` |

Flujo completo: canción → separar → convertir solo la voz → (si quieres) mezclar con el instrumental por tu cuenta.

```bash
# 1) separar
.venv/bin/python separar_audio.py --entrada cancion.mp3

# 2) convertir la voz
.venv/bin/python cambiar_voz.py \
  --entrada separado/cancion_vocals.wav \
  --salida cancion_miku.wav
```

---

## Fusionar y comprimir audio

`utilidades_audio.py` une pistas y reduce el peso de los archivos.

### Unir audios

```bash
# En orden: primero la salida, luego las pistas
.venv/bin/python utilidades_audio.py unir cancion_completa.mp3 parte1.mp3 parte2.mp3

# Con fundido de 0.5 s entre pistas
.venv/bin/python utilidades_audio.py unir mezcla.mp3 a.mp3 b.mp3 c.mp3 --crossfade 0.5

# Salida WAV (sin compresión)
.venv/bin/python utilidades_audio.py unir mezcla.wav a.mp3 b.mp3
```

### Comprimir a un máximo de MB

```bash
# Por defecto apunta a 16 MB
.venv/bin/python utilidades_audio.py comprimir cancion.mp3

# Límite y nombre personalizados
.venv/bin/python utilidades_audio.py comprimir cancion.mp3 -o ligera.mp3 --max-mb 8
```

Ajusta el bitrate según la duración para no pasarse del límite (máx. 320 kbps).
Si un audio es demasiado largo, avisa cuando no puede bajar de ese tamaño.

### Convertir a Miku y limitar el peso en un solo paso

```bash
.venv/bin/python cambiar_voz.py \
  --entrada voz.mp3 \
  --salida voz_miku_16mb.mp3 \
  --max-mb 16
```

---

## Opciones

| Opción | Para qué |
|---|---|
| `--entrada` | Audio de voz ya separada (por defecto `voz.mp3`) |
| `--salida` | Resultado `.mp3` o `.wav` (por defecto `voz_miku.mp3`) |
| `--modelo` | RVC `.pth` o carpeta con `.pth`/`.index` (por defecto Miku) |
| `--indice` | `.index` del modelo (opcional) |
| `--device` | `auto` (por defecto), `cpu:0` o `cuda:0` |
| `--pitch` | Semitonos fijos (`+12` voz masculina, `-2` si suena chillón) |
| `--afinar-con` | Música de referencia; ajusta el tono a su tonalidad |
| `--max-mb` | Limita el peso del MP3 final (p. ej. `16`) |
| `--index-rate` | 0–1; más = más parecido a Miku, menos = más natural |
| `--proteccion` | 0–1; protege consonantes y aire de la voz original |
| `--metodo` | `rmvpe` (mejor), `crepe`, `harvest`, `dio`, `pm` |

### Valores recomendados

| Situación | Ajustes |
|---|---|
| Voz femenina en tono normal | `--index-rate 0.75 --proteccion 0.33` |
| Voz masculina | `--pitch 12` |
| Resultado muy agudo/artificial | `--pitch -2 --index-rate 0.6` |
| Más fiel a Miku | `--index-rate 0.85` |
| Más natural / menos robótico | `--index-rate 0.5 --proteccion 0.5` |

---

## Varias canciones de una vez

```bash
for f in voz_*.mp3; do
  .venv/bin/python cambiar_voz.py --entrada "$f" --salida "${f%.mp3}_miku.mp3"
done
```

---

## Si el archivo trae música y no está separado

El script espera **solo la voz**. Usa `separar_audio.py` (ver arriba) para
obtener `vocals.wav` y `no_vocals.wav` con Demucs, y luego convierte el vocal.

---

## GPU

- El script elige GPU automáticamente si torch ve CUDA **y hay VRAM suficiente**
  (≥ 4 GB). Si no, usa CPU.
- Este equipo tiene una **GTX 1050 con ~1.9 GB de VRAM**: se instaló
  `torch 2.7.1+cu118` y CUDA funciona, pero RVC necesita ~4 GB, así que el modo
  `auto` usa CPU para no generar audios rotos o quedarse sin memoria.
- Para forzar la GPU de todos modos:
  ```bash
  .venv/bin/python cambiar_voz.py --device cuda:0
  ```
  Puede fallar con `CUDA out of memory` o sonar mal.
- Si tienes otra GPU con más VRAM, el modo `auto` la usará sin tocar nada.
- Reinstalar torch CUDA manualmente:
  ```bash
  .venv/bin/pip install torch==2.7.1 torchaudio==2.7.1 --index-url https://download.pytorch.org/whl/cu118
  ```
- En CPU tarda ~1–2 min por cada 10 s de audio.

---

## Problemas frecuentes

| Síntoma | Causa / solución |
|---|---|
| “No existe la entrada: …” | Nombre mal escrito. El script sugiere el archivo más parecido. |
| La voz suena a chillido o no se entienden las palabras | El checkpoint HuBERT no es el de RVC. Bórralo de `base_model/` y deja que se descargue otra vez; no uses el HuBERT de Hugging Face. |
| Suena muy aguda | `--pitch -2` o baja `--index-rate` a ~0.6 |
| Suena robótica | Baja `--index-rate` a ~0.5 y sube `--proteccion` a ~0.5 |
| Se corta / va lento | Usa `--device cpu:0` si la GPU no tiene VRAM suficiente |
| La tonalidad detectada no convence | Usa audios largos (≥30 s) o ajusta `--pitch` a mano |

---

## Cómo funciona

```
voz.mp3 (voz separada)
   └─ HuBERT/ContentVec (RVC) ─ rasgos de contenido
      + RMVPE ─ melodía (f0)
      + modelo miku.pth + miku.index
   └─ RVC v2 ─► voz_miku.mp3
```

1. Se normaliza la entrada a WAV mono 44.1 kHz.
2. El codificador de contenido extrae lo que se dice/canta (no el timbre).
3. RMVPE extrae la curva de tono y se aplica el ajuste `--pitch`.
4. El modelo de Miku reconstruye la voz con ese contenido y esa melodía.
5. Se exporta a MP3 256 kbps (o WAV).

---

## Notas

- Uso personal/experimental: respeta los derechos de las grabaciones y de las
  voces clonadas.
- El modelo de Miku es de la comunidad; su calidad depende del dataset con el
  que fue entrenado.
