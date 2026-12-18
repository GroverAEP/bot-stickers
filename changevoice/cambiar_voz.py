#!/usr/bin/env python3
"""
Convierte una voz ya separada (por defecto voz.mp3) a la voz de Hatsune Miku.

Solo procesa la voz: no separa instrumentales ni mezcla nada.

Pipeline:
  voz.mp3 ──RVC v2 + modelo Miku──► voz_miku.mp3

Fish Audio no ofrece conversión de voz sobre audio existente (solo texto→voz),
así que la conversión se hace con RVC, que sí canta y es gratis/local.

Uso:
  .venv/bin/python cambiar_voz.py
  .venv/bin/python cambiar_voz.py --pitch 12         # voz masculina -> Miku
  .venv/bin/python cambiar_voz.py --salida otra.mp3
  .venv/bin/python cambiar_voz.py --afinar-con cali.mp3   # ajusta el tono a la música
"""

import argparse
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
MODELOS = RAIZ / "modelos" / "miku"

# Perfiles de Krumhansl-Kessler para estimar la tonalidad (mayor/menor).
PERFIL_MAYOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
PERFIL_MENOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
NOTAS = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"]

REPO_HF = "binant/Hatsune_Miku__RVC_v2_"
ARCHIVOS = {
    "miku.pth": "model.pth",
    "miku.index": "model.index",
}


def log(msg: str) -> None:
    print(f"\033[1;36m[{time.strftime('%H:%M:%S')}]\033[0m {msg}", flush=True)


def descargar_modelo() -> tuple[Path, Path]:
    """Descarga el modelo RVC de Hatsune Miku (solo la primera vez)."""
    from huggingface_hub import hf_hub_download

    MODELOS.mkdir(parents=True, exist_ok=True)
    rutas = []
    for local, remoto in ARCHIVOS.items():
        destino = MODELOS / local
        if not destino.exists():
            log(f"Descargando {remoto} (~{'55' if local.endswith('pth') else '213'} MB)...")
            hf_hub_download(repo_id=REPO_HF, filename=remoto, local_dir=MODELOS)
            descargado = MODELOS / remoto
            if descargado != destino:
                descargado.rename(destino)
        rutas.append(destino)
    return rutas[0], rutas[1]


def preparar_base_models() -> None:
    """Evita la descarga de RMVPE ONNX, que no usamos (usamos rmvpe.pt)."""
    import rvc_python

    base = Path(rvc_python.__file__).parent / "base_model"
    base.mkdir(parents=True, exist_ok=True)
    (base / "rmvpe.onnx").touch(exist_ok=True)


def resolver_device(pedido: str) -> str:
    """Elige CPU/GPU automáticamente según lo que vea PyTorch."""
    import torch

    if pedido not in ("auto", ""):
        if pedido.startswith("cuda"):
            if not torch.cuda.is_available():
                log("Pediste CUDA pero torch no la detecta; usando CPU.")
                return "cpu:0"
            vram = torch.cuda.get_device_properties(0).total_memory / 1024**3
            if vram < 4:
                log(f"Aviso: la GPU tiene {vram:.1f} GB de VRAM; RVC puede fallar "
                    "o sonar mal. Si pasa, usa --device cpu:0.")
        return pedido

    if torch.cuda.is_available():
        nombre = torch.cuda.get_device_name(0)
        vram = torch.cuda.get_device_properties(0).total_memory / 1024**3
        if vram >= 4:
            log(f"GPU detectada: {nombre} ({vram:.1f} GB); usando cuda:0")
            return "cuda:0"
        log(f"GPU detectada: {nombre}, pero solo tiene {vram:.1f} GB de VRAM "
            "(RVC necesita ~4 GB). Usando CPU; fuerza con --device cuda:0.")
        return "cpu:0"

    if shutil.which("nvidia-smi"):
        log("Hay una GPU NVIDIA, pero torch instalado es CPU. "
            "Reinstala torch CUDA para acelerar (ver README).")
    else:
        log("No hay GPU CUDA; usando CPU (cpu:0)")
    return "cpu:0"


def detectar_tonalidad(ruta: Path) -> tuple[int, str, float]:
    """Devuelve (clase de altura 0-11, modo, confianza) de un audio."""
    import librosa
    import numpy as np

    y, sr = librosa.load(str(ruta), sr=22050, mono=True, duration=60)
    y = librosa.effects.harmonic(y)
    cromas = librosa.feature.chroma_cqt(y=y, sr=sr)
    perfil = cromas.mean(axis=1)
    perfil = (perfil - perfil.mean()) / (perfil.std() + 1e-9)

    mejor = (-2.0, 0, "mayor")
    for tonic in range(12):
        for modo, base in (("mayor", PERFIL_MAYOR), ("menor", PERFIL_MENOR)):
            p = np.roll(np.asarray(base, dtype=float), tonic)
            p = (p - p.mean()) / (p.std() + 1e-9)
            score = float(np.dot(perfil, p))
            if score > mejor[0]:
                mejor = (score, tonic, modo)
    return mejor[1], mejor[2], mejor[0]


def calcular_transposicion(musica: Path, voz: Path, pitch_base: int) -> int:
    """Semitonos necesarios para que la voz quede en la tonalidad de la música."""
    t_mus, m_mus, s_mus = detectar_tonalidad(musica)
    t_voz, m_voz, s_voz = detectar_tonalidad(voz)
    salto = ((t_mus - t_voz + 6) % 12) - 6  # rango -6..+5
    log(f"Tonalidad música: {NOTAS[t_mus]} {m_mus} (conf. {s_mus:.2f}) | "
        f"voz: {NOTAS[t_voz]} {m_voz} (conf. {s_voz:.2f}) -> {salto:+d} semitonos")
    if m_mus != m_voz:
        log("Aviso: una es mayor y la otra menor; el ajuste puede no ser exacto.")
    return pitch_base + salto


def convertir_voz(
    entrada: Path,
    salida: Path,
    modelo: Path,
    indice: str,
    device: str,
    pitch: int,
    metodo: str,
    index_rate: float,
    proteccion: float,
) -> None:
    from rvc_python.infer import RVCInference

    log(f"Dispositivo: {device} | pitch: {pitch:+d} semitonos | f0: {metodo}")
    rvc = RVCInference(device=device)
    # En GPU rvc-python usa fp16, que con este checkpoint produce voz
    # ininteligible; forzamos fp32 también en CUDA.
    rvc.config.is_half = False
    rvc.load_model(str(modelo), index_path=indice, version="v2")
    rvc.set_params(
        f0up_key=pitch,
        f0method=metodo,
        index_rate=index_rate,
        protect=proteccion,
        rms_mix_rate=0.25,
        filter_radius=3,
        resample_sr=0,
    )
    rvc.infer_file(str(entrada), str(salida))


def resolver_modelo(modelo: Path | None, indice: Path | None) -> tuple[Path, str, str]:
    """Devuelve (pth, index, etiqueta) del modelo a usar.

    Si no se indica modelo, usa/descarga el de Miku. Si se indica una carpeta,
    busca dentro el .pth y el .index.
    """
    if modelo is None:
        pth, idx = descargar_modelo()
        return pth, str(idx), "Hatsune Miku"

    if not modelo.is_absolute() and not modelo.exists() and (RAIZ / modelo.name).exists():
        modelo = RAIZ / modelo.name
    if indice is not None and not indice.is_absolute() and not indice.exists() \
            and (RAIZ / indice.name).exists():
        indice = RAIZ / indice.name

    if modelo.is_dir():
        pths = sorted(modelo.glob("*.pth"))
        if not pths:
            raise FileNotFoundError(f"No hay ningún .pth en {modelo}")
        pth = pths[0]
        if indice is None:
            idxs = sorted(modelo.glob("*.index"))
            indice = idxs[0] if idxs else None
    else:
        pth = modelo

    if not pth.exists():
        raise FileNotFoundError(f"No existe el modelo: {pth}")
    if indice is not None and not indice.exists():
        raise FileNotFoundError(f"No existe el índice: {indice}")
    return pth, str(indice) if indice else "", pth.stem


def main() -> int:
    p = argparse.ArgumentParser(description="Convierte una voz a Hatsune Miku (RVC).")
    p.add_argument("--entrada", type=Path, default=RAIZ / "voz.mp3",
                   help="Voz ya separada (por defecto voz.mp3)")
    p.add_argument("--salida", type=Path, default=RAIZ / "voz_miku.mp3")
    p.add_argument("--modelo", type=Path, default=None,
                   help="RVC .pth (o carpeta con .pth/.index). Por defecto: Miku")
    p.add_argument("--indice", type=Path, default=None,
                   help="Archivo .index del modelo (opcional)")
    p.add_argument("--max-mb", type=float, default=None,
                   help="Limita el peso del MP3 final (p. ej. 16)")
    p.add_argument("--pitch", type=int, default=0,
                   help="Semitonos de ajuste (voz masculina -> Miku: 12)")
    p.add_argument("--metodo", default="rmvpe",
                   choices=["rmvpe", "crepe", "harvest", "dio", "pm"])
    p.add_argument("--index-rate", type=float, default=0.75,
                   help="0-1, más = más parecido a Miku")
    p.add_argument("--proteccion", type=float, default=0.33)
    p.add_argument("--device", default="auto",
                   help="auto (por defecto), cpu:0 o cuda:0")
    p.add_argument("--afinar-con", type=Path, default=None, metavar="MUSICA",
                   help="Audio de la música; ajusta el tono de la voz a su tonalidad")
    args = p.parse_args()

    if str(args.device).lower().startswith("cpu"):
        os.environ["CUDA_VISIBLE_DEVICES"] = ""

    if not args.entrada.is_absolute() and not args.entrada.exists():
        alternativa = RAIZ / args.entrada.name
        if alternativa.exists():
            args.entrada = alternativa
    if not args.entrada.exists():
        log(f"No existe la entrada: {args.entrada}")
        import difflib

        nombres = [p.name for p in RAIZ.iterdir() if p.is_file()]
        parecidos = difflib.get_close_matches(args.entrada.name, nombres, n=3, cutoff=0.6)
        if parecidos:
            log("¿Quisiste decir: " + ", ".join(parecidos) + "?")
        return 1

    if args.afinar_con is not None:
        if not args.afinar_con.is_absolute() and not args.afinar_con.exists():
            alternativa = RAIZ / args.afinar_con.name
            if alternativa.exists():
                args.afinar_con = alternativa
        if not args.afinar_con.exists():
            log(f"No existe la música para afinar: {args.afinar_con}")
            return 1

    device = resolver_device(args.device)
    pitch = args.pitch
    if args.afinar_con is not None:
        pitch = calcular_transposicion(args.afinar_con, args.entrada, args.pitch)

    # Archivos temporales únicos: permiten dos conversiones simultáneas sin
    # pisarse entre sí.
    import tempfile

    fd_wav, ruta_wav = tempfile.mkstemp(prefix=".rvc_tmp_", suffix=".wav", dir=RAIZ)
    os.close(fd_wav)
    fd_out, ruta_out = tempfile.mkstemp(prefix=".rvc_out_", suffix=".wav", dir=RAIZ)
    os.close(fd_out)
    tmp_wav = Path(ruta_wav)
    tmp_out = Path(ruta_out)

    try:
        log("Preparando audio de entrada...")
        subprocess.run(
            ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
             "-i", str(args.entrada), "-ar", "44100", "-ac", "1", str(tmp_wav)],
            check=True,
        )

        try:
            modelo, indice, etiqueta = resolver_modelo(args.modelo, args.indice)
        except FileNotFoundError as exc:
            log(str(exc))
            return 1
        log(f"Modelo: {etiqueta}")
        preparar_base_models()
        convertir_voz(
            tmp_wav, tmp_out, modelo, indice, device,
            pitch, args.metodo, args.index_rate, args.proteccion,
        )

        log("Exportando resultado...")
        formato = args.salida.suffix.lower()
        if formato == ".wav":
            tmp_out.replace(args.salida)
            if args.max_mb:
                log("Aviso: --max-mb solo aplica a salidas .mp3")
        elif args.max_mb:
            from audio_utils import comprimir_mp3

            _, kbps = comprimir_mp3(tmp_out, args.salida, max_mb=args.max_mb)
            log(f"MP3 ajustado a {kbps} kbps (máx. {args.max_mb:g} MB)")
        else:
            subprocess.run(
                ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                 "-i", str(tmp_out), "-ac", "2", "-c:a", "libmp3lame",
                 "-b:a", "256k", str(args.salida)],
                check=True,
            )

        log(f"Listo: {args.salida}")
        return 0
    finally:
        tmp_wav.unlink(missing_ok=True)
        tmp_out.unlink(missing_ok=True)


if __name__ == "__main__":
    sys.exit(main())
