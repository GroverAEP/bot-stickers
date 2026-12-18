#!/usr/bin/env python3
"""
Separa una canción en voz e instrumental (y viceversa) con Demucs.

Salida:
  <salida-dir>/<nombre>_vocals.wav        -> solo la voz
  <salida-dir>/<nombre>_instrumental.wav  -> solo la música

Uso:
  .venv/bin/python separar_audio.py
  .venv/bin/python separar_audio.py --entrada cancion.mp3
  .venv/bin/python separar_audio.py --entrada cancion.mp3 --mp3
"""

import argparse
import importlib.util
import shutil
import subprocess
import sys
from pathlib import Path

from cambiar_voz import RAIZ, log, resolver_device


def main() -> int:
    p = argparse.ArgumentParser(description="Separa voz e instrumental con Demucs.")
    p.add_argument("--entrada", type=Path, default=RAIZ / "cali.mp3",
                   help="Canción o audio a separar (por defecto cali.mp3)")
    p.add_argument("--salida-dir", type=Path, default=RAIZ / "separado")
    p.add_argument("--modelo", default="htdemucs",
                   help="Modelo Demucs: htdemucs (rápido) o htdemucs_ft (mejor)")
    p.add_argument("--device", default="auto", help="auto, cpu:0 o cuda:0")
    p.add_argument("--mp3", action="store_true",
                   help="Exportar también en MP3 en vez de solo WAV")
    args = p.parse_args()

    if importlib.util.find_spec("demucs") is None:
        log("Demucs no está instalado. Ejecuta: .venv/bin/pip install demucs")
        return 1

    if not args.entrada.is_absolute() and not args.entrada.exists():
        alternativa = RAIZ / args.entrada.name
        if alternativa.exists():
            args.entrada = alternativa
    if not args.entrada.exists():
        log(f"No existe la entrada: {args.entrada}")
        return 1

    device = resolver_device(args.device)
    args.salida_dir.mkdir(parents=True, exist_ok=True)

    log(f"Separando «{args.entrada.name}» con {args.modelo}...")
    cmd = [
        sys.executable, "-m", "demucs.separate",
        "-n", args.modelo,
        "--two-stems=vocals",
        "-o", str(args.salida_dir),
        "-d", "cuda" if device.startswith("cuda") else "cpu",
        str(args.entrada),
    ]
    try:
        subprocess.run(cmd, check=True)
    except subprocess.CalledProcessError as exc:
        log(f"Demucs falló (código {exc.returncode})")
        return 1

    base = args.salida_dir / args.modelo / args.entrada.stem
    origen_voz = base / "vocals.wav"
    origen_inst = base / "no_vocals.wav"
    if not origen_voz.exists() or not origen_inst.exists():
        log(f"No encontré las pistas en {base}")
        return 1

    voz = args.salida_dir / f"{args.entrada.stem}_vocals.wav"
    instrumental = args.salida_dir / f"{args.entrada.stem}_instrumental.wav"
    shutil.move(str(origen_voz), voz)
    shutil.move(str(origen_inst), instrumental)

    if args.mp3:
        for wav in (voz, instrumental):
            subprocess.run(
                ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                 "-i", str(wav), "-ac", "2", "-c:a", "libmp3lame",
                 "-b:a", "256k", str(wav.with_suffix(".mp3"))],
                check=True,
            )

    log(f"Voz:         {voz}")
    log(f"Instrumental: {instrumental}")
    log("Para convertir la voz a Miku:")
    log(f"  .venv/bin/python cambiar_voz.py --entrada \"{voz}\" --salida cancion_miku.wav")
    return 0


if __name__ == "__main__":
    sys.exit(main())
