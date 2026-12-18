"""Utilidades de audio: unir pistas y comprimir a un tamaño máximo."""

import subprocess
from pathlib import Path


def duracion(ruta: Path) -> float:
    salida = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", str(ruta)],
        capture_output=True, text=True, check=True,
    ).stdout.strip()
    return float(salida)


def comprimir_mp3(entrada: Path, salida: Path, max_mb: float = 16.0,
                  sample_rate: int = 44100) -> tuple[Path, int]:
    """Reencoda a MP3 ajustando el bitrate para no superar max_mb."""
    limite = max_mb * 1024 * 1024
    dur = duracion(entrada)
    if dur <= 0:
        raise ValueError("No se pudo leer la duración del audio")

    kbps = int(limite * 8 / dur / 1000 * 0.95)
    kbps = max(24, min(kbps, 320))

    for _ in range(3):
        subprocess.run(
            ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
             "-i", str(entrada), "-ac", "2", "-ar", str(sample_rate),
             "-c:a", "libmp3lame", "-b:a", f"{kbps}k", str(salida)],
            check=True,
        )
        tam = salida.stat().st_size
        if tam <= limite:
            return salida, kbps
        kbps = max(16, int(kbps * limite / tam * 0.95))

    return salida, kbps


def unir_audios(entradas: list[Path], salida: Path,
                crossfade: float = 0.0) -> Path:
    """Concatena varios audios (opcionalmente con crossfade) en uno solo."""
    if len(entradas) < 2:
        raise ValueError("Necesitas al menos dos audios para unir")

    partes = []
    for i in range(len(entradas)):
        partes.append(
            f"[{i}:a]aformat=sample_fmts=fltp:sample_rates=48000:"
            f"channel_layouts=stereo[a{i}]"
        )

    if crossfade > 0:
        actual = "a0"
        for i in range(1, len(entradas)):
            etiqueta = f"mix{i}"
            partes.append(
                f"[{actual}][a{i}]acrossfade=d={crossfade}:c1=tri:c2=tri[{etiqueta}]"
            )
            actual = etiqueta
        etiqueta_final = actual
    else:
        etiquetas = "".join(f"[a{i}]" for i in range(len(entradas)))
        partes.append(f"{etiquetas}concat=n={len(entradas)}:v=0:a=1[out]")
        etiqueta_final = "out"

    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
    for e in entradas:
        cmd += ["-i", str(e)]
    cmd += ["-filter_complex", ";".join(partes), "-map", f"[{etiqueta_final}]"]

    sufijo = salida.suffix.lower()
    if sufijo == ".wav":
        cmd += ["-c:a", "pcm_s16le"]
    else:
        cmd += ["-ac", "2", "-ar", "48000", "-c:a", "libmp3lame", "-b:a", "256k"]
    cmd.append(str(salida))
    subprocess.run(cmd, check=True)
    return salida
