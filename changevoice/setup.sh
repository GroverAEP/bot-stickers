#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

# Versión de torch/torchaudio a instalar. Deben coincidir entre sí.
TORCH_VERSION="${TORCH_VERSION:-2.11.0}"

# En Android/Termux los wheels de PyTorch para Linux no funcionan: se usan los
# paquetes nativos python-torch/python-torchaudio de Termux y el venv hereda
# esos módulos del sistema (--system-site-packages).
ES_TERMUX=0
if [ -n "${TERMUX_VERSION:-}" ] || [ -d "/data/data/com.termux" ] || uname -o 2>/dev/null | grep -qi android; then
  ES_TERMUX=1
fi

if [ "$ES_TERMUX" = "1" ]; then
  echo "Entorno Termux detectado: instalando PyTorch y torchaudio nativos..."
  pkg install -y python python-pip python-torch python-torchaudio python-numpy ffmpeg || true
  if [ ! -x .venv/bin/python ]; then
    python3 -m venv --system-site-packages .venv
  fi
  .venv/bin/pip install --upgrade pip
  grep -v -E '^(torch|torchaudio|numpy)' requirements.txt > .venv/requirements-termux.txt
  .venv/bin/pip install -r .venv/requirements-termux.txt
  .venv/bin/pip install --no-deps rvc-python==0.1.5
else
  python3 -m venv .venv
  .venv/bin/pip install --upgrade pip

  # Detecta GPU NVIDIA y usa torch con CUDA; si no, CPU.
  if [ "${TORCH_CPU:-0}" != "1" ] && command -v nvidia-smi >/dev/null 2>&1; then
    echo "GPU NVIDIA detectada: instalando torch ${TORCH_VERSION} con CUDA 11.8..."
    .venv/bin/pip install "torch==${TORCH_VERSION}" "torchaudio==${TORCH_VERSION}" --index-url https://download.pytorch.org/whl/cu118
  else
    echo "Instalando torch ${TORCH_VERSION} CPU..."
    .venv/bin/pip install "torch==${TORCH_VERSION}" "torchaudio==${TORCH_VERSION}" --index-url https://download.pytorch.org/whl/cpu
  fi

  .venv/bin/pip install -r requirements.txt
  .venv/bin/pip install --no-deps rvc-python==0.1.5
fi

echo "Listo. Ejecuta: .venv/bin/python cambiar_voz.py"
