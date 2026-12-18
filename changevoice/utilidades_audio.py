#!/usr/bin/env python3
"""
Utilidades de audio: fusionar pistas y comprimir a un tamaño máximo.

Ejemplos:
  .venv/bin/python utilidades_audio.py unir salida.mp3 a.mp3 b.mp3
  .venv/bin/python utilidades_audio.py unir salida.mp3 a.mp3 b.mp3 --crossfade 0.5
  .venv/bin/python utilidades_audio.py comprimir cancion.mp3 --max-mb 16
  .venv/bin/python utilidades_audio.py comprimir cancion.mp3 -o ligera.mp3 --max-mb 8
"""

import argparse
import sys
from pathlib import Path

from audio_utils import comprimir_mp3, duracion, unir_audios
from cambiar_voz import RAIZ, log


def _resolver(ruta: Path) -> Path:
    if not ruta.is_absolute() and not ruta.exists():
        alternativa = RAIZ / ruta.name
        if alternativa.exists():
            return alternativa
    return ruta


def cmd_unir(args: argparse.Namespace) -> int:
    entradas = [_resolver(p) for p in args.entradas]
    for p in entradas:
        if not p.exists():
            log(f"No existe: {p}")
            return 1

    salida = _resolver(args.salida)
    log(f"Uniendo {len(entradas)} audios -> {salida.name}")
    unir_audios(entradas, salida, crossfade=args.crossfade)
    log(f"Listo: {salida} ({duracion(salida):.1f} s, "
        f"{salida.stat().st_size / 1024**2:.1f} MB)")
    return 0


def cmd_comprimir(args: argparse.Namespace) -> int:
    entrada = _resolver(args.entrada)
    if not entrada.exists():
        log(f"No existe: {entrada}")
        return 1

    salida = _resolver(args.salida) if args.salida else \
        entrada.with_name(f"{entrada.stem}_{args.max_mb:g}mb.mp3")

    log(f"Comprimiendo a un máximo de {args.max_mb:g} MB...")
    _, kbps = comprimir_mp3(entrada, salida, max_mb=args.max_mb)
    tam = salida.stat().st_size / 1024**2
    log(f"Listo: {salida} ({tam:.2f} MB, {kbps} kbps, {duracion(salida):.1f} s)")
    if tam > args.max_mb:
        log("Aviso: no se pudo bajar del límite (audio demasiado largo).")
    return 0


def main() -> int:
    p = argparse.ArgumentParser(description="Fusionar o comprimir audios.")
    sub = p.add_subparsers(dest="comando", required=True)

    u = sub.add_parser("unir", aliases=["fusionar"], help="Une varios audios en uno")
    u.add_argument("salida", type=Path)
    u.add_argument("entradas", nargs="+", type=Path)
    u.add_argument("--crossfade", type=float, default=0.0,
                   help="Segundos de fundido entre pistas (0 = corte directo)")
    u.set_defaults(func=cmd_unir)

    c = sub.add_parser("comprimir", help="Reduce el peso a un máximo en MB")
    c.add_argument("entrada", type=Path)
    c.add_argument("-o", "--salida", type=Path, default=None)
    c.add_argument("--max-mb", type=float, default=16.0)
    c.set_defaults(func=cmd_comprimir)

    args = p.parse_args()
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
