#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

# Versión de torch/torchaudio a instalar. Deben coincidir entre sí.
TORCH_VERSION="${TORCH_VERSION:-2.11.0}"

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

echo "Listo. Ejecuta: .venv/bin/python cambiar_voz.py"
